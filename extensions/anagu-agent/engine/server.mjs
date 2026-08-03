import { createServer } from 'node:http';

const VERSION = '0.1.0';
const PROTOCOL_VERSION = 1;
const host = process.env.ANAGU_HOST || '127.0.0.1';
const port = parseInteger(process.env.ANAGU_PORT, 8765);
const backendEndpoint = (process.env.ANAGU_OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
const defaultModel = process.env.ANAGU_MODEL || 'qwen3:8b';
const focusedModel = process.env.ANAGU_ACTION_MODEL || process.env.ANAGU_PLANNING_MODEL || 'qwen2.5:3b-instruct';
const thinkingEnabled = process.env.ANAGU_THINKING === 'true';
const apiToken = process.env.ANAGU_API_TOKEN || '';
const maxBodyBytes = parseInteger(process.env.ANAGU_MAX_BODY_BYTES, 4 * 1024 * 1024);

const server = createServer(async (request, response) => {
	setCommonHeaders(response);

	if (request.method === 'OPTIONS') {
		response.writeHead(204);
		response.end();
		return;
	}

	if (!isAuthorized(request)) {
		writeJson(response, 401, { error: 'Acesso não autorizado à Engine Anagu.' });
		return;
	}

	try {
		const url = new URL(request.url || '/', `http://${request.headers.host || `${host}:${port}`}`);
		if (request.method === 'GET' && url.pathname === '/v1/health') {
			await handleHealth(response);
			return;
		}
		if (request.method === 'GET' && url.pathname === '/v1/models') {
			await handleModels(response);
			return;
		}
		if (request.method === 'POST' && url.pathname === '/v1/warmup') {
			await handleWarmup(response);
			return;
		}
		if (request.method === 'POST' && url.pathname === '/v1/chat') {
			await handleChat(request, response);
			return;
		}
		if (request.method === 'POST' && url.pathname === '/v1/completions') {
			await handleCompletion(request, response);
			return;
		}
		writeJson(response, 404, { error: 'Rota não encontrada.' });
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		if (!response.headersSent) {
			writeJson(response, 500, { error: message });
		} else if (!response.writableEnded) {
			writeEvent(response, { type: 'error', message });
			response.end();
		}
	}
});

server.listen(port, host, () => {
	process.stdout.write(`[Engine Anagu] ${VERSION} ativa em http://${host}:${port}\n`);
	process.stdout.write(`[Engine Anagu] Backend: ${backendEndpoint}; modelo: ${defaultModel}\n`);
});

server.on('error', error => {
	process.stderr.write(`[Engine Anagu] Falha no servidor: ${error.message}\n`);
	process.exitCode = 1;
});

for (const signal of ['SIGINT', 'SIGTERM']) {
	process.on(signal, () => server.close(() => process.exit(0)));
}

async function handleHealth(response) {
	let reachable = false;
	try {
		const backendResponse = await fetchWithTimeout(`${backendEndpoint}/api/tags`, {}, 2500);
		reachable = backendResponse.ok;
	} catch {
		reachable = false;
	}

	writeJson(response, 200, {
		service: 'anagu-engine',
		version: VERSION,
		protocolVersion: PROTOCOL_VERSION,
		status: reachable ? 'ready' : 'degraded',
		backend: {
			type: 'ollama',
			endpoint: backendEndpoint,
			reachable,
		},
		model: defaultModel,
		thinking: thinkingEnabled,
	});
}

async function handleModels(response) {
	const backendResponse = await fetchWithTimeout(`${backendEndpoint}/api/tags`, {}, 5000);
	if (!backendResponse.ok) {
		throw new Error(`O backend de modelos respondeu com HTTP ${backendResponse.status}.`);
	}
	const body = await backendResponse.json();
	const models = Array.isArray(body.models) ? body.models.map(model => ({
		id: String(model.model || model.name || ''),
		name: String(model.name || model.model || ''),
		family: String(model.details?.family || 'anagu-coder'),
		contextWindow: Number(model.details?.context_length) || 32768,
		capabilities: Array.isArray(model.capabilities) ? model.capabilities.map(String) : ['completion'],
	})).filter(model => model.id) : [];
	writeJson(response, 200, { models });
}

async function handleWarmup(response) {
	const backendResponse = await fetchWithTimeout(`${backendEndpoint}/api/generate`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			model: defaultModel,
			prompt: '',
			stream: false,
			keep_alive: '30m',
			options: {
				num_ctx: parseInteger(process.env.ANAGU_CONTEXT_WINDOW, 16384),
				num_predict: 1,
			},
		}),
	}, 180_000);
	if (!backendResponse.ok) {
		const detail = await safeResponseText(backendResponse);
		writeJson(response, 502, { error: formatBackendError(backendResponse.status, detail, defaultModel) });
		return;
	}
	await backendResponse.arrayBuffer();
	writeJson(response, 200, { ready: true, model: defaultModel });
}

async function handleChat(request, response) {
	const protocolHeader = Number(request.headers['x-anagu-protocol-version'] || PROTOCOL_VERSION);
	if (protocolHeader !== PROTOCOL_VERSION) {
		writeJson(response, 409, { error: `Versão de protocolo incompatível. Engine: ${PROTOCOL_VERSION}; cliente: ${protocolHeader}.` });
		return;
	}

	const body = await readJsonBody(request);
	validateChatRequest(body);
	const requestedModel = body.model || defaultModel;
	const requiredToolNames = body.toolMode === 'required' && Array.isArray(body.tools)
		? body.tools.map(tool => String(tool?.function?.name || tool?.name || ''))
		: [];
	const isPlanningRequest = requiredToolNames.length === 1 && requiredToolNames[0] === 'anagu_planejar_tarefa';
	const isFileGenerationRequest = body.purpose === 'file-generation';
	let model = isPlanningRequest || isFileGenerationRequest ? focusedModel : requestedModel;
	const messageCharacters = body.messages.reduce((total, message) => total + String(message.content || '').length, 0);
	process.stdout.write(`[Engine Anagu] Chat: ${body.messages.length} mensagens, ${messageCharacters} caracteres, ${body.tools?.length || 0} ferramentas, modelo ${model}.\n`);
	const ollamaMessages = body.messages.map(toOllamaMessage);
	if (body.toolMode === 'required' && Array.isArray(body.tools) && body.tools.length > 0) {
		const lastUserMessage = [...ollamaMessages].reverse().find(message => message.role === 'user');
		if (lastUserMessage) {
			lastUserMessage.content += '\n\nINSTRUÇÃO OBRIGATÓRIA: execute a tarefa usando uma das ferramentas disponíveis nesta resposta. Não responda apenas com explicações e não finalize sem uma chamada de ferramenta.';
		}
	}
	const ollamaRequest = {
		model,
		messages: ollamaMessages,
		stream: true,
		think: thinkingEnabled,
		keep_alive: '30m',
		tools: Array.isArray(body.tools) && body.tools.length > 0 ? body.tools.map(toOllamaTool) : undefined,
		options: {
			num_ctx: body.toolMode === 'required' || isFileGenerationRequest
				? parseInteger(process.env.ANAGU_ACTION_CONTEXT_WINDOW, 8192)
				: parseInteger(process.env.ANAGU_CONTEXT_WINDOW, 16384),
			num_predict: isFileGenerationRequest
				? parseInteger(process.env.ANAGU_FILE_MAX_TOKENS, 3072)
				: body.toolMode === 'required'
				? isPlanningRequest
					? parseInteger(process.env.ANAGU_PLAN_MAX_TOKENS, 512)
					: parseInteger(process.env.ANAGU_ACTION_MAX_TOKENS, 3072)
				: parseInteger(process.env.ANAGU_RESPONSE_MAX_TOKENS, 1024),
			temperature: Number(process.env.ANAGU_TEMPERATURE || 0.2),
		},
	};

	const abortController = new AbortController();
	request.on('aborted', () => abortController.abort());
	response.on('close', () => {
		if (!response.writableEnded) {
			abortController.abort();
		}
	});
	let backendResponse;
	try {
		backendResponse = await fetch(`${backendEndpoint}/api/chat`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(ollamaRequest),
			signal: abortController.signal,
		});
		if (!backendResponse.ok && model !== requestedModel && backendResponse.status === 404) {
			await backendResponse.arrayBuffer();
			model = requestedModel;
			ollamaRequest.model = model;
			process.stdout.write(`[Engine Anagu] Modelo de ações indisponível; usando ${model}.\n`);
			backendResponse = await fetch(`${backendEndpoint}/api/chat`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(ollamaRequest),
				signal: abortController.signal,
			});
		}
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		throw new Error(`A Engine Anagu perdeu a conexão com o modelo local: ${detail}`);
	}
	if (!backendResponse.ok) {
		const detail = await safeResponseText(backendResponse);
		writeJson(response, 502, { error: formatBackendError(backendResponse.status, detail, model) });
		return;
	}
	if (!backendResponse.body) {
		writeJson(response, 502, { error: 'O backend não retornou um fluxo de resposta.' });
		return;
	}

	response.writeHead(200, {
		'content-type': 'application/x-ndjson; charset=utf-8',
		'cache-control': 'no-cache, no-transform',
		'connection': 'keep-alive',
	});

	const reader = backendResponse.body.getReader();
	const decoder = new TextDecoder();
	let buffer = '';
	let toolCallCounter = 0;
	while (true) {
		const { done, value } = await reader.read();
		buffer += decoder.decode(value, { stream: !done });
		let lineEnd;
		while ((lineEnd = buffer.indexOf('\n')) >= 0) {
			const line = buffer.slice(0, lineEnd).trim();
			buffer = buffer.slice(lineEnd + 1);
			if (line) {
				toolCallCounter = processOllamaChunk(response, line, toolCallCounter);
			}
		}
		if (done) {
			break;
		}
	}
	if (buffer.trim()) {
		toolCallCounter = processOllamaChunk(response, buffer, toolCallCounter);
	}
	writeEvent(response, { type: 'done', model });
	response.end();
}

async function handleCompletion(request, response) {
	const body = await readJsonBody(request);
	if (!isObject(body) || body.protocolVersion !== PROTOCOL_VERSION || typeof body.prefix !== 'string' || typeof body.suffix !== 'string') {
		writeJson(response, 400, { error: 'Solicitação de IntelliSense inválida.' });
		return;
	}
	const model = String(body.model || process.env.ANAGU_COMPLETIONS_MODEL || 'starcoder2:3b');
	const backendResponse = await fetchWithTimeout(`${backendEndpoint}/api/generate`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			model,
			prompt: body.prefix,
			suffix: body.suffix,
			system: `Complete o código ${body.language || ''} do arquivo ${body.filePath || ''}. Retorne somente o código que deve ser inserido na posição atual, sem Markdown nem explicações.`,
			stream: false,
			keep_alive: '10m',
			options: {
				num_ctx: 8192,
				num_predict: 160,
				temperature: 0.1,
				stop: ['```', '<|endoftext|>'],
			},
		}),
	}, 60_000);
	if (!backendResponse.ok) {
		const detail = await safeResponseText(backendResponse);
		writeJson(response, 502, { error: formatBackendError(backendResponse.status, detail, model) });
		return;
	}
	const result = await backendResponse.json();
	writeJson(response, 200, { completion: String(result.response || ''), model });
}

function processOllamaChunk(response, line, toolCallCounter) {
	const chunk = JSON.parse(line);
	if (chunk.error) {
		writeEvent(response, { type: 'error', message: String(chunk.error) });
		return toolCallCounter;
	}
	if (chunk.message?.content) {
		writeEvent(response, { type: 'text', value: String(chunk.message.content) });
	}
	for (const toolCall of chunk.message?.tool_calls || []) {
		const name = toolCall.function?.name;
		if (!name) {
			continue;
		}
		const argumentsValue = isObject(toolCall.function?.arguments) ? toolCall.function.arguments : {};
		const filePaths = Array.isArray(argumentsValue.arquivos)
			? argumentsValue.arquivos
				.map(file => isObject(file) && typeof file.caminho === 'string' ? file.caminho : '')
				.filter(Boolean)
			: [];
		process.stdout.write(`[Engine Anagu] Ferramenta solicitada: ${name}${filePaths.length > 0 ? `; arquivos: ${filePaths.join(', ')}` : ''}.\n`);
		writeEvent(response, {
			type: 'tool_call',
			id: `anagu_tool_${Date.now()}_${toolCallCounter++}`,
			name: String(name),
			arguments: argumentsValue,
		});
	}
	if (chunk.done) {
		const totalSeconds = Number(chunk.total_duration || 0) / 1_000_000_000;
		const promptTokens = Number(chunk.prompt_eval_count || 0);
		const responseTokens = Number(chunk.eval_count || 0);
		process.stdout.write(`[Engine Anagu] Chat concluído em ${totalSeconds.toFixed(1)}s (${promptTokens} tokens de entrada, ${responseTokens} de saída).\n`);
	}
	return toolCallCounter;
}

function toOllamaMessage(message) {
	if (message.role === 'tool') {
		return {
			role: 'tool',
			content: String(message.content || ''),
			tool_name: message.toolName || undefined,
		};
	}
	const result = {
		role: message.role,
		content: String(message.content || ''),
	};
	if (message.role === 'assistant' && Array.isArray(message.toolCalls) && message.toolCalls.length > 0) {
		result.tool_calls = message.toolCalls.map(toolCall => ({
			type: 'function',
			function: {
				name: toolCall.name,
				arguments: toolCall.arguments || {},
			},
		}));
	}
	return result;
}

function toOllamaTool(tool) {
	return {
		type: 'function',
		function: {
			name: String(tool.name),
			description: String(tool.description || ''),
			parameters: isObject(tool.inputSchema) ? tool.inputSchema : { type: 'object', properties: {} },
		},
	};
}

function validateChatRequest(body) {
	if (!isObject(body)) {
		throw new Error('Corpo da solicitação inválido.');
	}
	if (body.protocolVersion !== PROTOCOL_VERSION) {
		throw new Error(`Versão de protocolo inválida: ${body.protocolVersion}.`);
	}
	if (!Array.isArray(body.messages) || body.messages.length === 0) {
		throw new Error('A solicitação deve conter ao menos uma mensagem.');
	}
	for (const message of body.messages) {
		if (!isObject(message) || !['system', 'user', 'assistant', 'tool'].includes(message.role)) {
			throw new Error('A solicitação contém uma mensagem inválida.');
		}
	}
}

async function readJsonBody(request) {
	let size = 0;
	const chunks = [];
	for await (const chunk of request) {
		size += chunk.length;
		if (size > maxBodyBytes) {
			throw new Error(`A solicitação excedeu o limite de ${maxBodyBytes} bytes.`);
		}
		chunks.push(chunk);
	}
	try {
		return JSON.parse(Buffer.concat(chunks).toString('utf8'));
	} catch {
		throw new Error('O corpo da solicitação não contém JSON válido.');
	}
}

function isAuthorized(request) {
	if (!apiToken) {
		return true;
	}
	return request.headers.authorization === `Bearer ${apiToken}`;
}

function setCommonHeaders(response) {
	response.setHeader('x-content-type-options', 'nosniff');
	response.setHeader('x-anagu-engine-version', VERSION);
	response.setHeader('x-anagu-protocol-version', String(PROTOCOL_VERSION));
}

function writeJson(response, status, body) {
	response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
	response.end(JSON.stringify(body));
}

function writeEvent(response, event) {
	response.write(`${JSON.stringify(event)}\n`);
}

async function fetchWithTimeout(url, options, timeout) {
	const controller = new AbortController();
	const handle = setTimeout(() => controller.abort(), timeout);
	try {
		return await fetch(url, { ...options, signal: controller.signal });
	} finally {
		clearTimeout(handle);
	}
}

async function safeResponseText(response) {
	try {
		return await response.text();
	} catch {
		return '';
	}
}

function formatBackendError(status, detail, model) {
	if (status === 404 && detail.includes('model')) {
		return `O modelo ${model} não está instalado no backend. Instale-o no Ollama e tente novamente.`;
	}
	return `Falha no backend de modelos (HTTP ${status})${detail ? `: ${detail}` : '.'}`;
}

function parseInteger(value, fallback) {
	const parsed = Number.parseInt(String(value || ''), 10);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function isObject(value) {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
