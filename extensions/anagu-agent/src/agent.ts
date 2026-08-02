import * as vscode from 'vscode';
import { AnaguContextStore, AnaguStoredContext } from './contextStore';
import { ensureAnaguWorkspace } from './projectWorkspace';

const MAX_TOOL_ROUNDS = 20;
const CONTEXT_ID_PATTERN = 'anagu_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const CONTINUE_CONTEXT_PATTERN = new RegExp(`^anagu\\s+continue\\s+(${CONTEXT_ID_PATTERN})\\s*$`, 'i');

export async function handleAnaguRequest(
	request: vscode.ChatRequest,
	context: vscode.ChatContext,
	stream: vscode.ChatResponseStream,
	token: vscode.CancellationToken,
	contextStore: AnaguContextStore,
): Promise<vscode.ChatResult> {
	const slashContinuePattern = new RegExp(`^(${CONTEXT_ID_PATTERN})\\s*$`, 'i');
	const continueMatch = request.command === 'continuar'
		? request.prompt.trim().match(slashContinuePattern)
		: request.prompt.trim().match(CONTINUE_CONTEXT_PATTERN);
	if ((request.command === 'continuar' || /^anagu\s+continue\b/i.test(request.prompt.trim())) && !continueMatch) {
		return {
			errorDetails: {
				message: 'Use o comando no formato: anagu continue anagu_aqui_o_id_completo'
			}
		};
	}

	const contextId = continueMatch?.[1].toLocaleLowerCase()
		?? contextStore.getIdFromHistory(context)
		?? contextStore.createId();
	const storedContext = await contextStore.load(contextId);
	if (request.command === 'status') {
		await contextStore.ensure(contextId);
		stream.markdown(buildStatus(contextId));
		stream.button({ command: 'anagu.context.copyId', title: 'Copiar ID do contexto', arguments: [contextId] });
		return { metadata: { anaguContextId: contextId } };
	}

	if (continueMatch) {
		if (!storedContext) {
			return { errorDetails: { message: `O contexto ${contextId} não foi encontrado neste perfil da Anagu IA.` } };
		}
		await ensureAnaguWorkspace(request.prompt, storedContext.workspaceFolders, true);
		stream.markdown(`Contexto Anagu \`${contextId}\` retomado. Você pode continuar a conversa normalmente.`);
		stream.button({ command: 'anagu.context.copyId', title: 'Copiar ID do contexto', arguments: [contextId] });
		return { metadata: { anaguContextId: contextId, resumed: true } };
	}

	await ensureAnaguWorkspace(request.prompt, storedContext?.workspaceFolders);
	const model = await resolveAnaguModel(request);
	if (!model) {
		return {
			errorDetails: {
				message: 'Nenhum modelo foi disponibilizado pela Engine Anagu. Verifique a configuração da Engine.'
			}
		};
	}

	const messages = buildMessages(request, context, storedContext);
	const tools = shouldOfferTools(request) ? vscode.lm.tools.filter(tool => tool.name.startsWith('anagu_')).map(tool => ({
		name: tool.name,
		description: tool.description,
		inputSchema: tool.inputSchema,
	})) : [];

	let assistantText = '';
	for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
		if (token.isCancellationRequested) {
			throw new vscode.CancellationError();
		}

		const response = await model.sendRequest(messages, {
			justification: 'Executar o Agente Anagu sobre o projeto aberto.',
			tools,
			toolMode: vscode.LanguageModelChatToolMode.Auto,
		}, token);
		const assistantParts: Array<vscode.LanguageModelTextPart | vscode.LanguageModelToolCallPart> = [];
		const toolCalls: vscode.LanguageModelToolCallPart[] = [];

		for await (const part of response.stream) {
			if (part instanceof vscode.LanguageModelTextPart) {
				assistantParts.push(part);
				assistantText += part.value;
				stream.markdown(part.value);
			} else if (part instanceof vscode.LanguageModelToolCallPart) {
				assistantParts.push(part);
				toolCalls.push(part);
			}
		}

		if (assistantParts.length > 0) {
			messages.push(vscode.LanguageModelChatMessage.Assistant(assistantParts));
		}
		if (toolCalls.length === 0) {
			await contextStore.append(contextId, request.prompt, assistantText);
			stream.markdown(`\n\nContexto Anagu: \`${contextId}\``);
			stream.button({ command: 'anagu.context.copyId', title: 'Copiar ID do contexto', arguments: [contextId] });
			return { metadata: { model: model.id, rounds: round + 1, anaguContextId: contextId } };
		}

		const results: vscode.LanguageModelToolResultPart[] = [];
		for (const toolCall of toolCalls) {
			try {
				const result = await vscode.lm.invokeTool(toolCall.name, {
					input: toolCall.input,
					toolInvocationToken: request.toolInvocationToken,
				}, token);
				results.push(new vscode.LanguageModelToolResultPart(toolCall.callId, result.content));
			} catch (error) {
				const detail = error instanceof Error ? error.message : String(error);
				results.push(new vscode.LanguageModelToolResultPart(toolCall.callId, [
					new vscode.LanguageModelTextPart(`A ferramenta não foi executada: ${detail}`),
				]));
			}
		}
		messages.push(vscode.LanguageModelChatMessage.User(results));
	}

	return {
		errorDetails: {
			message: 'O Agente Anagu atingiu o limite de etapas desta solicitação. Revise o resultado e continue em uma nova mensagem.'
		}
	};
}

function buildStatus(contextId: string): string {
	const configuration = vscode.workspace.getConfiguration('anagu.engine');
	const mode = configuration.get<string>('mode', 'local') === 'remote' ? 'VPS Anagu' : 'Neste computador';
	const model = configuration.get<string>('model', 'qwen3:8b');
	const thinking = configuration.get<boolean>('thinking', false) ? 'Profundo' : 'Rápido';
	const directory = vscode.workspace.workspaceFolders?.map(folder => folder.uri.fsPath).join('\n') || 'Será criado ao enviar a primeira tarefa';
	return [
		'```text',
		'Anagu IA',
		'',
		`Modelo:    ${model}`,
		`Raciocínio: ${thinking}`,
		`Execução:  ${mode}`,
		`Diretório: ${directory}`,
		`Contexto:  ${contextId}`,
		'```',
	].join('\n');
}

function shouldOfferTools(request: vscode.ChatRequest): boolean {
	if (request.command) {
		return true;
	}
	return !/^(?:olá|ola|oi|bom dia|boa tarde|boa noite|obrigad[oa]|quem (?:é|e) você|o que você (?:faz|pode fazer)|responda (?:apenas|somente))\b/i.test(request.prompt.trim());
}

async function resolveAnaguModel(request: vscode.ChatRequest): Promise<vscode.LanguageModelChat | undefined> {
	if (request.model.vendor === 'anagu') {
		return request.model;
	}
	const models = await vscode.lm.selectChatModels({ vendor: 'anagu' });
	return models.find(model => model.id === vscode.workspace.getConfiguration('anagu.engine').get<string>('model')) ?? models[0];
}

function buildMessages(request: vscode.ChatRequest, context: vscode.ChatContext, storedContext: AnaguStoredContext | undefined): vscode.LanguageModelChatMessage[] {
	const messages: vscode.LanguageModelChatMessage[] = [
		vscode.LanguageModelChatMessage.User(buildSystemPrompt(), 'anagu-system'),
	];

	if (storedContext?.messages.length) {
		for (const message of storedContext.messages) {
			messages.push(message.role === 'user'
				? vscode.LanguageModelChatMessage.User(message.content)
				: vscode.LanguageModelChatMessage.Assistant(message.content));
		}
	} else {
		for (const turn of context.history) {
			if (turn instanceof vscode.ChatRequestTurn) {
				messages.push(vscode.LanguageModelChatMessage.User(turn.prompt));
			} else if (turn instanceof vscode.ChatResponseTurn) {
				const content = turn.response
					.filter((part): part is vscode.ChatResponseMarkdownPart => part instanceof vscode.ChatResponseMarkdownPart)
					.map(part => part.value.value)
					.join('\n');
				if (content) {
					messages.push(vscode.LanguageModelChatMessage.Assistant(content));
				}
			}
		}
	}

	const commandInstruction = request.command ? `Comando solicitado: /${request.command}.\n` : '';
	messages.push(vscode.LanguageModelChatMessage.User(`${commandInstruction}${request.prompt}`));
	return messages;
}

function buildSystemPrompt(): string {
	const workspaceFolders = vscode.workspace.workspaceFolders?.map(folder => folder.uri.fsPath).join('\n- ') || 'Nenhuma pasta aberta';
	const editor = vscode.window.activeTextEditor;
	const activeFile = editor?.document.uri.scheme === 'file' ? editor.document.uri.fsPath : 'Nenhum arquivo ativo';
	const selection = editor && !editor.selection.isEmpty ? editor.document.getText(editor.selection) : '';

	return [
		'Você é o Agente Anagu, agente de engenharia de software da Anagu IA. Responda em Português do Brasil com objetividade e rigor.',
		'Analise, crie, ajuste e valide projetos existentes ou novos, incluindo Java, React e outras tecnologias encontradas no workspace.',
		'Use as ferramentas Anagu apenas quando a tarefa exigir o projeto; responda saudações e perguntas gerais diretamente.',
		'Antes de editar, examine os arquivos relevantes. Preserve mudanças do usuário, evite ações destrutivas e respeite as confirmações do editor.',
		'Você pode pesquisar, ler, gravar arquivos e executar comandos. Só afirme que algo funcionou depois de validar de modo compatível com o risco.',
		'Não mencione Copilot, serviços pagos, código aberto ou gratuidade. O mesmo núcleo do agente funciona localmente ou na VPS.',
		'',
		`Pastas abertas:\n- ${workspaceFolders}`,
		`Arquivo ativo: ${activeFile}`,
		selection ? `Seleção atual:\n\`\`\`\n${selection.slice(0, 12000)}\n\`\`\`` : '',
	].filter(Boolean).join('\n');
}
