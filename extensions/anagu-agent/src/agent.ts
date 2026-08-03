import { isAbsolute, relative, resolve, sep } from 'path';
import * as vscode from 'vscode';
import { AnaguContextStore, AnaguStoredContext } from './contextStore';
import { ensureAnaguWorkspace } from './projectWorkspace';

const MAX_TOOL_ROUNDS = 20;
const MAX_EMPTY_RESPONSE_RETRIES = 2;
const MAX_ACTION_RESPONSE_RETRIES = 2;
const MAX_TRANSIENT_MODEL_RETRIES = 2;
const MAX_MODEL_TIMEOUT_RETRIES = 1;
const MODEL_STAGE_TIMEOUT_MS = 75_000;
const MODEL_STAGE_DETAIL_DELAY_MS = 25_000;
const FILE_GENERATION_TIMEOUT_MS = 75_000;
const FILE_GENERATION_MAX_ATTEMPTS = 2;
const FILE_GENERATION_SYSTEM_CONTEXT_CHARS = 3_000;
const FILE_GENERATION_PROJECT_CONTEXT_CHARS = 6_000;
const FILE_GENERATION_EXISTING_CONTENT_CHARS = 12_000;
const INSPECTION_TOOL_NAMES = new Set(['anagu_listar_arquivos', 'anagu_ler_arquivo', 'anagu_buscar_texto']);
const SPRING_BOOT_PROJECT_TOOL_NAME = 'anagu_configurar_spring_boot';
const PLAN_TOOL_NAME = 'anagu_planejar_tarefa';
const PROJECT_ACTION_TOOL_NAMES = new Set(['anagu_gravar_arquivos', 'anagu_editar_arquivo', 'anagu_executar_comando', SPRING_BOOT_PROJECT_TOOL_NAME]);
const DOCUMENTATION_TOOL_NAME = 'anagu_consultar_documentacao';
const CHANGE_DIRECTORY_TOOL_NAME = 'anagu_alterar_diretorio';
const CONTEXT_ID_PATTERN = 'anagu_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const CONTINUE_CONTEXT_PATTERN = new RegExp(`^anagu\\s+continue\\s+(${CONTEXT_ID_PATTERN})\\s*$`, 'i');

interface AnaguChatResponseStream extends vscode.ChatResponseStream {
	externalEdit(target: vscode.Uri | vscode.Uri[], callback: () => Thenable<unknown>): Thenable<string>;
}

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
		await ensureAnaguWorkspace(request.prompt, storedContext.workspaceFolders);
		stream.markdown('Contexto Anagu retomado. Você pode continuar a conversa normalmente.');
		return { metadata: { anaguContextId: contextId, resumed: true } };
	}

	await ensureAnaguWorkspace(request.prompt, storedContext?.workspaceFolders);
	const springBootProject = await inferSpringBootProject(request);
	if (springBootProject) {
		stream.progress('Preparando a configuração Maven na raiz do projeto aberto...');
		const toolCall = new vscode.LanguageModelToolCallPart(
			`anagu_spring_boot_${Date.now()}`,
			SPRING_BOOT_PROJECT_TOOL_NAME,
			springBootProject,
		);
		try {
			const result = await invokeToolWithEditTracking(toolCall, request, stream, token);
			const resultText = extractToolResultText(result);
			stream.progress(completedProgressForTool(SPRING_BOOT_PROJECT_TOOL_NAME, resultText));
			const responseText = `Projeto Maven com Spring Boot configurado na pasta aberta.\n\n${resultText}`;
			stream.markdown(responseText);
			await contextStore.append(contextId, request.prompt, responseText);
			return { metadata: { anaguContextId: contextId, directProjectSetup: 'spring-boot' } };
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			return { errorDetails: { message: `Não foi possível configurar o projeto Spring Boot: ${detail}` } };
		}
	}
	const model = await resolveAnaguModel(request);
	if (!model) {
		return {
			errorDetails: {
				message: 'Nenhum modelo foi disponibilizado pela Engine Anagu. Verifique a configuração da Engine.'
			}
		};
	}

	const messages = buildMessages(request, context, storedContext);
	const offerTools = shouldOfferTools(request);
	const requiresProjectAction = shouldRequireProjectAction(request);
	const requiresProjectMutation = shouldRequireProjectMutation(request);
	const requiresDocumentation = requiresProjectMutation && shouldRequireDocumentation(request);
	const explicitProjectFiles = extractExplicitFilePaths(request.prompt);
	const canChangeDirectory = shouldAllowDirectoryChange(request);
	const tools = offerTools ? vscode.lm.tools.filter(tool =>
		tool.name.startsWith('anagu_') && (tool.name !== CHANGE_DIRECTORY_TOOL_NAME || canChangeDirectory)
	).map(tool => ({
		name: tool.name,
		description: tool.description,
		inputSchema: tool.inputSchema,
	})) : [];

	let assistantText = '';
	let emptyResponseRetries = 0;
	let actionResponseRetries = 0;
	let inspectionWasInvoked = false;
	let documentationWasConsulted = false;
	let projectActionWasInvoked = false;
	let planWasCreated = false;
	let pendingPlanFiles: string[] = [];
	if (requiresProjectAction) {
		stream.progress('Analisando a estrutura do projeto aberto...');
		const inspection = await invokePreparationTool('anagu_listar_arquivos', { padrao: '**/*', limite: 300 }, request, token);
		if (!inspection.ok) {
			return { errorDetails: { message: `Não foi possível analisar o projeto aberto: ${inspection.text}` } };
		}
		messages.push(vscode.LanguageModelChatMessage.User(`Inspeção automática do projeto aberto:\n${inspection.text.slice(0, 24_000)}`));
		inspectionWasInvoked = true;
		stream.progress('Estrutura do projeto analisada.');
	}
	if (requiresDocumentation) {
		stream.progress('Consultando a documentação oficial da tecnologia...');
		const documentation = await invokePreparationTool(DOCUMENTATION_TOOL_NAME, {
			consulta: request.prompt,
			tecnologia: inferDocumentationTechnology(request.prompt),
		}, request, token);
		messages.push(vscode.LanguageModelChatMessage.User(documentation.ok
			? `Documentação oficial consultada para esta tarefa:\n${documentation.text.slice(0, 10_000)}`
			: `A documentação oficial não pôde ser consultada nesta tentativa (${documentation.text}). Continue usando o projeto aberto e o conhecimento disponível, sem inventar versões.`));
		documentationWasConsulted = true;
		stream.progress(documentation.ok ? 'Documentação relevante adicionada ao contexto.' : 'Consulta externa indisponível; continuando com o contexto local.');
	}
	if (requiresProjectMutation && explicitProjectFiles.length > 0) {
		planWasCreated = true;
		pendingPlanFiles = [...explicitProjectFiles];
		stream.progress(`Plano definido: ${pendingPlanFiles.join(', ')}.`);
	}

	let transientModelRetries = 0;
	let modelTimeoutRetries = 0;
	const completedActions: string[] = [];
	for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
		if (token.isCancellationRequested) {
			throw new vscode.CancellationError();
		}
		if (requiresProjectMutation && planWasCreated && pendingPlanFiles.length > 0) {
			const nextFile = pendingPlanFiles[0];
			try {
				const result = await generateAndWriteProjectFile(nextFile, request.prompt, messages, model, request, stream, token);
				const resultText = extractToolResultText(result);
				projectActionWasInvoked = true;
				completedActions.push(resultText);
				pendingPlanFiles = removeCompletedPlanFiles(pendingPlanFiles, 'anagu_gravar_arquivos', {
					arquivos: [{ caminho: nextFile }],
				});
				stream.progress(completedProgressForTool('anagu_gravar_arquivos', resultText));
				messages.push(vscode.LanguageModelChatMessage.User(`Alteração confirmada no projeto: ${resultText}`));
			} catch (error) {
				const detail = error instanceof Error ? error.message : String(error);
				return { errorDetails: { message: `Não foi possível gerar ${nextFile}: ${detail}` } };
			}
			if (explicitProjectFiles.length > 0 && pendingPlanFiles.length === 0) {
				const completion = buildCompletedActionsResponse(completedActions);
				stream.markdown(completion);
				assistantText += completion;
				await contextStore.append(contextId, request.prompt, assistantText);
				return { metadata: { model: model.id, rounds: round + 1, anaguContextId: contextId, completedExplicitFiles: explicitProjectFiles.length } };
			}
			continue;
		}

		const needsInspection = requiresProjectAction && !inspectionWasInvoked;
		const needsDocumentation = requiresDocumentation && inspectionWasInvoked && !documentationWasConsulted;
		const needsPlan = requiresProjectMutation && inspectionWasInvoked && (!requiresDocumentation || documentationWasConsulted) && !planWasCreated && !projectActionWasInvoked;
		const needsProjectAction = requiresProjectMutation && (needsPlan || !projectActionWasInvoked || pendingPlanFiles.length > 0);
		const requiresToolNow = needsInspection || needsDocumentation || needsProjectAction;
		const availableTools = needsInspection
			? tools.filter(tool => INSPECTION_TOOL_NAMES.has(tool.name))
			: needsDocumentation
				? tools.filter(tool => tool.name === DOCUMENTATION_TOOL_NAME)
				: needsPlan
					? tools.filter(tool => tool.name === PLAN_TOOL_NAME)
					: needsProjectAction
					? tools.filter(tool => PROJECT_ACTION_TOOL_NAMES.has(tool.name))
					: tools;
		const assistantParts: Array<vscode.LanguageModelTextPart | vscode.LanguageModelToolCallPart> = [];
		const toolCalls: vscode.LanguageModelToolCallPart[] = [];
		let roundText = '';
		const modelStage = startModelStage(
			stream,
			needsPlan ? 'plan' : needsProjectAction ? 'action' : projectActionWasInvoked ? 'validation' : 'response',
			request.prompt,
			pendingPlanFiles[0],
			token,
		);
		try {
			const response = await model.sendRequest(messages, {
				justification: 'Executar o Agente Anagu sobre o projeto aberto.',
				tools: availableTools,
				toolMode: requiresToolNow
					? vscode.LanguageModelChatToolMode.Required
					: vscode.LanguageModelChatToolMode.Auto,
			}, modelStage.token);

			for await (const part of response.stream) {
				if (part instanceof vscode.LanguageModelTextPart) {
					assistantParts.push(part);
					roundText += part.value;
					if (!requiresToolNow) {
						assistantText += part.value;
						stream.markdown(part.value);
					}
				} else if (part instanceof vscode.LanguageModelToolCallPart) {
					assistantParts.push(part);
					toolCalls.push(part);
				}
			}
			transientModelRetries = 0;
			modelTimeoutRetries = 0;
		} catch (error) {
			if (token.isCancellationRequested) {
				throw new vscode.CancellationError();
			}
			if (modelStage.didTimeout()) {
				if ((needsPlan || needsProjectAction) && modelTimeoutRetries < MAX_MODEL_TIMEOUT_RETRIES) {
					modelTimeoutRetries++;
					if (needsPlan) {
						stream.progress('Simplificando o plano para listar somente os arquivos e a validação...');
						messages.push(vscode.LanguageModelChatMessage.User('Liste agora somente os caminhos dos arquivos necessários e a validação em uma chamada de planejamento curta. Não gere código e não explique.'));
					} else {
						const nextFile = pendingPlanFiles[0];
						stream.progress(nextFile
							? `A geração de ${nextFile} excedeu o limite. Tentando novamente somente esse arquivo...`
							: 'A geração da próxima alteração excedeu o limite. Tentando novamente de forma objetiva...');
						messages.push(vscode.LanguageModelChatMessage.User(nextFile
							? `Crie ou edite agora somente ${nextFile} em uma única chamada de ferramenta. Não explique, não altere outro arquivo e não troque de diretório.`
							: 'Execute agora somente uma alteração objetiva em uma chamada de ferramenta. Não explique e não troque de diretório.'));
					}
					continue;
				}
				if (projectActionWasInvoked && completedActions.length > 0) {
					const fallback = buildAppliedActionsFallback(completedActions);
					stream.markdown(fallback);
					assistantText += fallback;
					await contextStore.append(contextId, request.prompt, assistantText);
					return { metadata: { model: model.id, rounds: round + 1, anaguContextId: contextId, timedOutAfterAction: true } };
				}
				return { errorDetails: { message: needsPlan
					? 'A Engine Anagu excedeu o limite ao organizar o plano e foi interrompida antes de modificar arquivos.'
					: `A Engine Anagu excedeu o limite ao gerar ${pendingPlanFiles[0] ?? 'a próxima alteração'} e foi interrompida antes de gravar esse arquivo.` } };
			}
			const detail = error instanceof Error ? error.message : String(error);
			if (isTransientModelError(detail) && transientModelRetries < MAX_TRANSIENT_MODEL_RETRIES) {
				transientModelRetries++;
				stream.progress(`A conexão com o modelo oscilou. Reconectando automaticamente (${transientModelRetries}/${MAX_TRANSIENT_MODEL_RETRIES})...`);
				await delay(750 * transientModelRetries);
				continue;
			}
			return { errorDetails: { message: `A Engine Anagu não conseguiu concluir a geração: ${detail}` } };
		} finally {
			modelStage.dispose();
		}

		if (assistantParts.length > 0) {
			messages.push(vscode.LanguageModelChatMessage.Assistant(assistantParts));
		}
		if (toolCalls.length === 0) {
			if (requiresToolNow) {
				if (actionResponseRetries < MAX_ACTION_RESPONSE_RETRIES) {
					actionResponseRetries++;
					messages.push(vscode.LanguageModelChatMessage.User(needsInspection
						? 'Você ainda não examinou o projeto. Use agora uma ferramenta Anagu de leitura, listagem ou pesquisa; não apenas descreva os passos.'
						: needsDocumentation
							? 'Consulte agora a documentação oficial da tecnologia e versão envolvidas antes de alterar o projeto.'
							: needsPlan
								? 'Crie agora um plano curto listando os caminhos dos arquivos necessários, sem gerar código nesta etapa.'
								: 'Você ainda não executou a alteração solicitada. Crie ou edite agora exatamente um dos arquivos pendentes; não apenas descreva os passos.'));
					continue;
				}
				return {
					errorDetails: {
						message: 'O modelo não iniciou as ações necessárias no projeto. Tente novamente; nenhum arquivo foi alterado nesta tentativa.'
					}
				};
			}
			if (!roundText.trim()) {
				if (emptyResponseRetries < MAX_EMPTY_RESPONSE_RETRIES) {
					emptyResponseRetries++;
					messages.push(vscode.LanguageModelChatMessage.User('A resposta anterior veio vazia. Responda agora ao pedido do usuário com texto útil e completo.'));
					continue;
				}
				return {
					errorDetails: {
						message: 'A Engine Anagu concluiu a solicitação sem gerar uma resposta. Tente novamente; o contexto da conversa foi preservado.'
					}
				};
			}
			await contextStore.append(contextId, request.prompt, assistantText);
			return { metadata: { model: model.id, rounds: round + 1, anaguContextId: contextId } };
		}

		const results: vscode.LanguageModelToolResultPart[] = [];
		for (const toolCall of toolCalls) {
			const constrainedToolCall = constrainProjectToolCall(toolCall, pendingPlanFiles[0], request.prompt);
			stream.progress(progressForTool(constrainedToolCall.name, constrainedToolCall.input));
			try {
				const result = await invokeToolWithEditTracking(constrainedToolCall, request, stream, token);
				const resultText = extractToolResultText(result);
				inspectionWasInvoked ||= INSPECTION_TOOL_NAMES.has(constrainedToolCall.name);
				documentationWasConsulted ||= constrainedToolCall.name === DOCUMENTATION_TOOL_NAME;
				if (constrainedToolCall.name === PLAN_TOOL_NAME) {
					planWasCreated = true;
					pendingPlanFiles = mergeExplicitProjectFiles(getPlanFiles(constrainedToolCall.input), explicitProjectFiles);
				}
				if (PROJECT_ACTION_TOOL_NAMES.has(constrainedToolCall.name)) {
					projectActionWasInvoked = true;
					completedActions.push(resultText);
					pendingPlanFiles = removeCompletedPlanFiles(pendingPlanFiles, constrainedToolCall.name, constrainedToolCall.input);
				}
				stream.progress(completedProgressForTool(constrainedToolCall.name, resultText));
				results.push(new vscode.LanguageModelToolResultPart(toolCall.callId, result.content));
			} catch (error) {
				const detail = error instanceof Error ? error.message : String(error);
				results.push(new vscode.LanguageModelToolResultPart(toolCall.callId, [
					new vscode.LanguageModelTextPart(`A ferramenta não foi executada: ${detail}`),
				]));
			}
		}
		actionResponseRetries = 0;
		if (explicitProjectFiles.length > 0 && projectActionWasInvoked && pendingPlanFiles.length === 0) {
			const completion = buildCompletedActionsResponse(completedActions);
			stream.markdown(completion);
			assistantText += completion;
			await contextStore.append(contextId, request.prompt, assistantText);
			return { metadata: { model: model.id, rounds: round + 1, anaguContextId: contextId, completedExplicitFiles: explicitProjectFiles.length } };
		}
		const continuation = pendingPlanFiles.length > 0
			? `O próximo arquivo obrigatório é ${pendingPlanFiles[0]}. Crie ou edite exclusivamente esse arquivo em uma única chamada. Não inclua nenhum outro arquivo. Depois continuaremos com: ${pendingPlanFiles.slice(1).join(', ') || '(nenhum)'}.`
			: projectActionWasInvoked
				? 'As ações planejadas foram executadas. Valide com um comando compatível quando necessário ou responda com um resumo objetivo de no máximo cinco linhas.'
			: 'Continue a tarefa usando o resultado das ferramentas acima.';
		messages.push(vscode.LanguageModelChatMessage.User([...results, new vscode.LanguageModelTextPart(continuation)]));
	}

	return {
		errorDetails: {
			message: 'O Agente Anagu atingiu o limite de etapas desta solicitação. Revise o resultado e continue em uma nova mensagem.'
		}
	};
}

async function invokePreparationTool(
	name: string,
	input: object,
	request: vscode.ChatRequest,
	token: vscode.CancellationToken,
): Promise<{ readonly ok: boolean; readonly text: string }> {
	try {
		const result = await vscode.lm.invokeTool(name, {
			input,
			toolInvocationToken: request.toolInvocationToken,
		}, token);
		const text = result.content.map(part => part instanceof vscode.LanguageModelTextPart ? part.value : '').filter(Boolean).join('\n');
		return { ok: true, text: text || '(a ferramenta não retornou texto)' };
	} catch (error) {
		return { ok: false, text: error instanceof Error ? error.message : String(error) };
	}
}

async function generateAndWriteProjectFile(
	path: string,
	prompt: string,
	contextMessages: readonly vscode.LanguageModelChatMessage[],
	model: vscode.LanguageModelChat,
	request: vscode.ChatRequest,
	stream: vscode.ChatResponseStream,
	token: vscode.CancellationToken,
): Promise<vscode.LanguageModelToolResult> {
	const uri = resolveWorkspaceFile(path);
	let existingContent: string | undefined;
	try {
		const stat = await vscode.workspace.fs.stat(uri);
		if (stat.type !== vscode.FileType.File) {
			throw new Error('o caminho existente não é um arquivo');
		}
		if (stat.size > 1_000_000) {
			throw new Error('o arquivo existente excede 1 MB e não pode ser reescrito com segurança');
		}
		existingContent = new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
		if (existingContent.length > FILE_GENERATION_EXISTING_CONTENT_CHARS) {
			throw new Error('o arquivo existente é grande demais para uma regravação completa segura; solicite uma edição localizada nesse arquivo');
		}
	} catch (error) {
		if (error instanceof Error && !/FileNotFound|ENOENT|não é possível localizar/i.test(error.message)) {
			throw error;
		}
	}

	stream.progress(`${existingContent === undefined ? 'Criando' : 'Atualizando'} ${path}: compondo o conteúdo...`);
	const focusedPrompt = [
		`Solicitação original: ${prompt}`,
		`Arquivo obrigatório desta etapa: ${path}`,
		existingContent === undefined
			? 'O arquivo ainda não existe.'
			: `Conteúdo atual do arquivo:\n--- INÍCIO DO ARQUIVO ---\n${existingContent}\n--- FIM DO ARQUIVO ---`,
		'Retorne somente o conteúdo completo e final desse arquivo, sem explicações, sem marcadores de início/fim e sem chamar ferramentas.',
		'Não deixe o conteúdo vazio. Respeite o formato indicado pela extensão do arquivo e escreva em Português do Brasil quando for documentação.',
	].join('\n\n');
	let generated = '';
	for (let attempt = 0; attempt < FILE_GENERATION_MAX_ATTEMPTS; attempt++) {
		const generationSource = new vscode.CancellationTokenSource();
		let timedOut = false;
		let interrupted = false;
		const cancellation = token.onCancellationRequested(() => generationSource.cancel());
		const timeout = setTimeout(() => {
			timedOut = true;
			generationSource.cancel();
		}, FILE_GENERATION_TIMEOUT_MS);
		let lastReportedLines = 0;
		generated = '';
		try {
			const response = await model.sendRequest(buildFileGenerationMessages(contextMessages, focusedPrompt, attempt === 0), {
				justification: `Gerar o conteúdo de ${path} no projeto aberto.`,
				modelOptions: { anaguPurpose: 'file-generation' },
				tools: [],
			}, generationSource.token);
			for await (const part of response.stream) {
				if (!(part instanceof vscode.LanguageModelTextPart)) {
					continue;
				}
				generated += part.value;
				const lines = generated.split(/\r?\n/).length;
				if (lines >= lastReportedLines + 20) {
					lastReportedLines = lines;
					stream.progress(`${path}: ${lines} linhas geradas; preparando a gravação...`);
				}
			}
		} catch (error) {
			if (token.isCancellationRequested) {
				throw new vscode.CancellationError();
			}
			if (!timedOut && !isCancellationError(error)) {
				throw error;
			}
			interrupted = true;
		} finally {
			clearTimeout(timeout);
			cancellation.dispose();
			generationSource.dispose();
		}
		if (token.isCancellationRequested) {
			throw new vscode.CancellationError();
		}
		if (!timedOut && !interrupted && generated.trim()) {
			break;
		}
		if (attempt + 1 < FILE_GENERATION_MAX_ATTEMPTS) {
			stream.progress(`${path}: a primeira geração não concluiu; retomando com somente o contexto essencial...`);
			continue;
		}
		throw new Error('a Engine local não concluiu o conteúdo após duas tentativas; nenhum arquivo foi gravado');
	}
	const content = normalizeGeneratedFileContent(generated);
	if (!content.trim()) {
		throw new Error('o modelo retornou conteúdo vazio; nenhum arquivo foi criado ou substituído');
	}
	stream.progress(`${path}: conteúdo pronto com ${content.split(/\r?\n/).length} linhas; aguardando a gravação...`);
	return invokeToolWithEditTracking(new vscode.LanguageModelToolCallPart(
		`anagu_write_${Date.now()}`,
		'anagu_gravar_arquivos',
		{ arquivos: [{ caminho: path, conteudo: content }] },
	), request, stream, token);
}

function buildFileGenerationMessages(
	contextMessages: readonly vscode.LanguageModelChatMessage[],
	focusedPrompt: string,
	includeProjectContext: boolean,
): vscode.LanguageModelChatMessage[] {
	const systemText = contextMessages
		.filter(message => message.name === 'anagu-system')
		.map(extractMessageText)
		.join('\n')
		.slice(0, FILE_GENERATION_SYSTEM_CONTEXT_CHARS);
	const messages = [vscode.LanguageModelChatMessage.User(systemText || buildSystemPrompt(), 'anagu-system')];
	if (includeProjectContext) {
		const projectContext = contextMessages
			.map(extractMessageText)
			.filter(text => /^(?:Inspeção automática do projeto aberto|Documentação oficial consultada|A documentação oficial não pôde ser consultada)/.test(text))
			.join('\n\n')
			.slice(0, FILE_GENERATION_PROJECT_CONTEXT_CHARS);
		if (projectContext) {
			messages.push(vscode.LanguageModelChatMessage.User(`Contexto essencial do projeto:\n${projectContext}`));
		}
	}
	messages.push(vscode.LanguageModelChatMessage.User(focusedPrompt));
	return messages;
}

function extractMessageText(message: vscode.LanguageModelChatMessage): string {
	return message.content
		.filter((part): part is vscode.LanguageModelTextPart => part instanceof vscode.LanguageModelTextPart)
		.map(part => part.value)
		.join('\n');
}

function isCancellationError(error: unknown): boolean {
	return error instanceof vscode.CancellationError
		|| (error instanceof Error && /^(?:Canceled|Cancelled)$/i.test(error.message));
}

function normalizeGeneratedFileContent(value: string): string {
	const trimmed = value.trim();
	const fenced = trimmed.match(/^```[^\r\n]*\r?\n([\s\S]*?)\r?\n```$/);
	return `${(fenced?.[1] ?? trimmed).trimEnd()}\n`;
}

type ModelStage = 'plan' | 'action' | 'validation' | 'response';

function startModelStage(
	stream: vscode.ChatResponseStream,
	stage: ModelStage,
	prompt: string,
	nextFile: string | undefined,
	parentToken: vscode.CancellationToken,
): { readonly token: vscode.CancellationToken; readonly didTimeout: () => boolean; readonly dispose: () => void } {
	const source = new vscode.CancellationTokenSource();
	let timedOut = false;
	const cancellation = parentToken.onCancellationRequested(() => source.cancel());
	const technology = inferDocumentationTechnology(prompt);
	const workspaceName = vscode.workspace.workspaceFolders?.[0]?.name ?? 'projeto aberto';
	const initialMessage = stage === 'plan'
		? technology
			? `Organizando o plano de arquivos de ${technology} em ${workspaceName}...`
			: `Organizando o plano de arquivos em ${workspaceName}...`
		: stage === 'action'
			? nextFile
				? `Preparando o próximo arquivo: ${nextFile}...`
				: 'Preparando a próxima alteração no projeto...'
			: stage === 'validation'
				? 'Verificando as alterações realizadas e preparando a validação...'
				: 'Preparando a resposta com base no contexto analisado...';
	stream.progress(initialMessage);
	const detailHandle = setTimeout(() => {
		stream.progress(stage === 'plan'
			? 'A Engine está definindo somente os caminhos e a validação, sem gerar código nesta etapa.'
			: stage === 'action'
				? nextFile
					? `A Engine está compondo somente ${nextFile}; a gravação começará assim que o conteúdo estiver completo.`
					: 'A Engine está compondo uma única alteração antes de gravá-la no projeto.'
				: stage === 'validation'
					? 'Os arquivos alterados estão preservados; a Engine está preparando a validação ou o resumo final.'
					: 'A Engine está consolidando as informações necessárias para responder.');
	}, MODEL_STAGE_DETAIL_DELAY_MS);
	const timeoutHandle = setTimeout(() => {
		timedOut = true;
		source.cancel();
	}, MODEL_STAGE_TIMEOUT_MS);
	return {
		token: source.token,
		didTimeout: () => timedOut,
		dispose: () => {
			clearTimeout(detailHandle);
			clearTimeout(timeoutHandle);
			cancellation.dispose();
			source.dispose();
		},
	};
}

async function invokeToolWithEditTracking(
	toolCall: vscode.LanguageModelToolCallPart,
	request: vscode.ChatRequest,
	stream: vscode.ChatResponseStream,
	token: vscode.CancellationToken,
): Promise<vscode.LanguageModelToolResult> {
	const invoke = () => vscode.lm.invokeTool(toolCall.name, {
		input: toolCall.input,
		toolInvocationToken: request.toolInvocationToken,
	}, token);
	const targets = toolCall.name === 'anagu_gravar_arquivos'
		? getWriteTargets(toolCall.input)
		: toolCall.name === 'anagu_editar_arquivo'
			? getEditTargets(toolCall.input)
		: toolCall.name === SPRING_BOOT_PROJECT_TOOL_NAME
			? getSpringBootTargets(toolCall.input)
			: [];
	if (targets.length === 0) {
		return invoke();
	}

	let result: vscode.LanguageModelToolResult | undefined;
	await (stream as AnaguChatResponseStream).externalEdit(targets, async () => {
		result = await invoke();
	});
	if (!result) {
		throw new Error('A gravação dos arquivos não retornou um resultado.');
	}
	return result;
}

function progressForTool(name: string, input: unknown): string {
	switch (name) {
		case PLAN_TOOL_NAME: return 'Organizando a sequência de arquivos que serão alterados...';
		case 'anagu_gravar_arquivos': {
			const paths = getWritePaths(input);
			return paths.length > 0
				? `Criando ou atualizando ${paths.length} arquivo(s): ${paths.slice(0, 4).join(', ')}${paths.length > 4 ? '...' : ''}`
				: 'Aplicando as alterações nos arquivos do projeto...';
		}
		case 'anagu_executar_comando': {
			const command = getStringProperty(input, 'comando');
			return command ? `Executando no projeto: ${command}` : 'Executando e validando comandos no projeto...';
		}
		case 'anagu_editar_arquivo': {
			const path = getStringProperty(input, 'caminho');
			return path ? `Aplicando alterações pontuais em ${path}...` : 'Aplicando alterações pontuais no arquivo...';
		}
		case SPRING_BOOT_PROJECT_TOOL_NAME: return 'Criando pom.xml e a estrutura básica do Spring Boot na raiz aberta...';
		case 'anagu_alterar_diretorio': return 'Aguardando autorização para alterar o diretório de trabalho...';
		case DOCUMENTATION_TOOL_NAME: return 'Consultando documentação oficial...';
		default: return 'Lendo informações adicionais do projeto...';
	}
}

function completedProgressForTool(name: string, resultText: string): string {
	const summary = resultText.split(/\r?\n/).filter(Boolean).slice(0, 4).join(', ');
	switch (name) {
		case PLAN_TOOL_NAME: return summary ? `Plano definido: ${summary}` : 'Plano de arquivos definido.';
		case 'anagu_gravar_arquivos': return summary ? `Arquivos gravados: ${summary}` : 'Arquivos gravados no projeto.';
		case 'anagu_editar_arquivo': return summary ? `Arquivo atualizado: ${summary}` : 'Arquivo atualizado.';
		case 'anagu_executar_comando': return resultText.includes('Código de saída: 0') ? 'Comando concluído com sucesso.' : 'Comando concluído; analisando a saída.';
		case SPRING_BOOT_PROJECT_TOOL_NAME: return 'Estrutura Maven e Spring Boot criada e registrada para revisão.';
		case 'anagu_alterar_diretorio': return 'Diretório de trabalho alterado com autorização.';
		case DOCUMENTATION_TOOL_NAME: return 'Documentação oficial consultada.';
		default: return 'Leitura concluída.';
	}
}

function extractToolResultText(result: vscode.LanguageModelToolResult): string {
	return result.content
		.map(part => part instanceof vscode.LanguageModelTextPart ? part.value : '')
		.filter(Boolean)
		.join('\n');
}

function constrainProjectToolCall(
	toolCall: vscode.LanguageModelToolCallPart,
	nextFile: string | undefined,
	prompt: string,
): vscode.LanguageModelToolCallPart {
	if (toolCall.name === PLAN_TOOL_NAME) {
		const input = isRecord(toolCall.input) ? toolCall.input : {};
		const summary = getStringProperty(input, 'resumo')?.trim()
			|| `Implementar a solicitação: ${prompt.trim().slice(0, 300)}`;
		return new vscode.LanguageModelToolCallPart(toolCall.callId, toolCall.name, {
			...input,
			resumo: summary,
		});
	}
	if (toolCall.name !== 'anagu_gravar_arquivos' || !isRecord(toolCall.input) || !Array.isArray(toolCall.input.arquivos)) {
		return toolCall;
	}
	const validFiles = toolCall.input.arquivos.filter(file =>
		isRecord(file) && typeof file.caminho === 'string' && typeof file.conteudo === 'string'
	);
	if (validFiles.length === 0) {
		return toolCall;
	}
	const selectedFile = nextFile
		? validFiles.find(file => normalizePlanPath(String(file.caminho)) === normalizePlanPath(nextFile))
			?? validFiles[0]
		: validFiles[0];
	const selectedPath = nextFile ?? String(selectedFile.caminho);
	if (validFiles.length === 1 && normalizePlanPath(String(selectedFile.caminho)) === normalizePlanPath(selectedPath)) {
		return toolCall;
	}
	return new vscode.LanguageModelToolCallPart(toolCall.callId, toolCall.name, {
		...toolCall.input,
		arquivos: [{ ...selectedFile, caminho: selectedPath }],
	});
}

function getWritePaths(input: unknown): string[] {
	if (!isRecord(input) || !Array.isArray(input.arquivos)) {
		return [];
	}
	return input.arquivos
		.map(file => isRecord(file) && typeof file.caminho === 'string' ? file.caminho : '')
		.filter(Boolean);
}

function getWriteTargets(input: unknown): vscode.Uri[] {
	return getWritePaths(input).flatMap(path => {
		try {
			return [resolveWorkspaceFile(path)];
		} catch {
			return [];
		}
	});
}

function resolveWorkspaceFile(path: string): vscode.Uri {
	const folders = vscode.workspace.workspaceFolders;
	if (!folders?.length) {
		throw new Error('Abra uma pasta ou workspace antes de alterar arquivos.');
	}
	const activeUri = vscode.window.activeTextEditor?.document.uri;
	const workingFolder = (activeUri ? vscode.workspace.getWorkspaceFolder(activeUri) : undefined) ?? folders[0];
	const candidate = isAbsolute(path) ? resolve(path) : resolve(workingFolder.uri.fsPath, path);
	if (!folders.some(folder => isPathWithin(folder.uri.fsPath, candidate))) {
		throw new Error(`O caminho ${path} está fora do workspace aberto.`);
	}
	return vscode.Uri.file(candidate);
}

function getEditTargets(input: unknown): vscode.Uri[] {
	const path = getStringProperty(input, 'caminho');
	if (!path) {
		return [];
	}
	const folders = vscode.workspace.workspaceFolders;
	if (!folders?.length) {
		return [];
	}
	const activeUri = vscode.window.activeTextEditor?.document.uri;
	const workingFolder = (activeUri ? vscode.workspace.getWorkspaceFolder(activeUri) : undefined) ?? folders[0];
	const candidate = isAbsolute(path) ? resolve(path) : resolve(workingFolder.uri.fsPath, path);
	return folders.some(folder => isPathWithin(folder.uri.fsPath, candidate)) ? [vscode.Uri.file(candidate)] : [];
}

function getPlanFiles(input: unknown): string[] {
	if (!isRecord(input) || !Array.isArray(input.arquivos)) {
		return [];
	}
	const files: string[] = [];
	for (const path of input.arquivos) {
		if (typeof path !== 'string' || !path.trim()) {
			continue;
		}
		const cleanedPath = cleanPlanPath(path);
		if (!files.some(file => normalizePlanPath(file) === normalizePlanPath(cleanedPath))) {
			files.push(cleanedPath);
		}
	}
	return files.slice(0, 30);
}

function extractExplicitFilePaths(prompt: string): string[] {
	const files: string[] = [];
	const pattern = /(?:^|[\s'"`(])((?:[\w.-]+[\\/])*[\w.-]+\.[a-z0-9]+)(?=$|[\s'"`,;:)])/gi;
	for (const match of prompt.matchAll(pattern)) {
		const path = cleanPlanPath(match[1]);
		if (!files.some(file => normalizePlanPath(file) === normalizePlanPath(path))) {
			files.push(path);
		}
	}
	return files;
}

function mergeExplicitProjectFiles(plannedFiles: readonly string[], explicitFiles: readonly string[]): string[] {
	if (explicitFiles.length === 0) {
		return [...plannedFiles];
	}
	const explicitBaseNames = new Set(explicitFiles.map(file => normalizePlanPath(file).split('/').at(-1)));
	const remainingPlannedFiles = plannedFiles.filter(file => !explicitBaseNames.has(normalizePlanPath(file).split('/').at(-1)));
	return [...explicitFiles, ...remainingPlannedFiles].slice(0, 30);
}

function removeCompletedPlanFiles(pending: readonly string[], toolName: string, input: unknown): string[] {
	const completed = toolName === 'anagu_gravar_arquivos'
		? getWritePaths(input)
		: toolName === 'anagu_editar_arquivo'
			? [getStringProperty(input, 'caminho') ?? '']
			: [];
	const completedPaths = new Set(completed.filter(Boolean).map(normalizePlanPath));
	return pending.filter(path => !completedPaths.has(normalizePlanPath(path)));
}

function normalizePlanPath(path: string): string {
	return cleanPlanPath(path).toLocaleLowerCase();
}

function cleanPlanPath(path: string): string {
	return path.trim().replace(/\\/g, '/').replace(/^\.\//, '');
}

function getSpringBootTargets(input: unknown): vscode.Uri[] {
	const folders = vscode.workspace.workspaceFolders;
	if (!folders?.length || !isRecord(input)) {
		return [];
	}
	const root = folders[0].uri.fsPath;
	const packageName = getStringProperty(input, 'packageName') || 'com.anagu.project';
	const mainClassName = getStringProperty(input, 'mainClassName') || 'AnaguApplication';
	const packagePath = packageName.replace(/\./g, sep);
	return [
		'pom.xml',
		resolve('src', 'main', 'java', packagePath, `${mainClassName}.java`),
		resolve('src', 'main', 'resources', 'application.properties'),
		resolve('src', 'test', 'java', packagePath, `${mainClassName}Tests.java`),
	].map(path => vscode.Uri.file(resolve(root, path)));
}

function isPathWithin(root: string, candidate: string): boolean {
	const child = relative(resolve(root), resolve(candidate));
	return child === '' || (!child.startsWith(`..${sep}`) && child !== '..' && !isAbsolute(child));
}

function getStringProperty(input: unknown, property: string): string | undefined {
	return isRecord(input) && typeof input[property] === 'string' ? input[property] : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}

function buildAppliedActionsFallback(actions: readonly string[]): string {
	const summary = actions.flatMap(action => action.split(/\r?\n/)).filter(Boolean).slice(0, 12);
	return [
		'\n\nAs alterações abaixo foram aplicadas antes de a etapa final atingir o limite:',
		...summary.map(item => `- ${item}`),
		'\nA geração foi encerrada para não permanecer indefinidamente em processamento. A validação pode ser solicitada na próxima mensagem.',
	].join('\n');
}

function buildCompletedActionsResponse(actions: readonly string[]): string {
	const summary = actions.flatMap(action => action.split(/\r?\n/)).filter(Boolean).slice(0, 20);
	return [
		'Arquivos concluídos no projeto aberto:',
		...summary.map(item => `- ${item}`),
	].join('\n');
}

function inferDocumentationTechnology(prompt: string): string | undefined {
	const normalized = prompt.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
	for (const [pattern, technology] of [
		[/spring(?:\s*boot)?/, 'Spring Boot'],
		[/maven/, 'Maven'],
		[/gradle/, 'Gradle'],
		[/react/, 'React'],
		[/typescript/, 'TypeScript'],
		[/vite/, 'Vite'],
		[/next(?:js|\.js)?/, 'Next.js'],
		[/java|jdk|jvm/, 'Java'],
	] as const) {
		if (pattern.test(normalized)) {
			return technology;
		}
	}
	return undefined;
}

function isTransientModelError(detail: string): boolean {
	return /fetch failed|conex[aã]o|econnreset|econnrefused|socket|network|aborted|temporar/i.test(detail);
}

function delay(milliseconds: number): Promise<void> {
	return new Promise(resolve => setTimeout(resolve, milliseconds));
}

function buildStatus(contextId: string): string {
	const configuration = vscode.workspace.getConfiguration('anagu.engine');
	const mode = configuration.get<string>('mode', 'local') === 'remote' ? 'VPS Anagu' : 'Neste computador';
	const model = configuration.get<string>('model', 'qwen3:8b');
	const actionModel = configuration.get<string>('actionModel', 'qwen2.5:3b-instruct');
	const thinking = configuration.get<boolean>('thinking', false) ? 'Profundo' : 'Rápido';
	const directory = vscode.workspace.workspaceFolders?.map(folder => folder.uri.fsPath).join('\n') || 'Será criado ao enviar a primeira tarefa';
	return [
		'```text',
		'Anagu IA',
		'',
		`Modelo:    ${model}`,
		`Ações:     ${actionModel}`,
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

function shouldRequireProjectAction(request: vscode.ChatRequest): boolean {
	if (request.command && ['corrigir', 'testar', 'criar'].includes(request.command)) {
		return true;
	}
	const prompt = request.prompt
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLocaleLowerCase();
	return /\b(?:analise|analisar|configure|configurar|converta|converter|crie|criar|corrija|corrigir|implemente|implementar|instale|instalar|modifique|modificar|ajuste|ajustar|adicione|adicionar|remova|remover|execute|executar|rode|rodar|compile|compilar|teste|testar|valide|validar|escreva|escrever|gere|gerar|migre|migrar|atualize|atualizar)\b/.test(prompt);
}

function shouldRequireProjectMutation(request: vscode.ChatRequest): boolean {
	if (request.command && ['corrigir', 'testar', 'criar'].includes(request.command)) {
		return true;
	}
	const prompt = request.prompt
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLocaleLowerCase();
	return /\b(?:configure|configurar|converta|converter|crie|criar|corrija|corrigir|implemente|implementar|instale|instalar|modifique|modificar|ajuste|ajustar|adicione|adicionar|remova|remover|execute|executar|rode|rodar|compile|compilar|teste|testar|valide|validar|escreva|escrever|gere|gerar|migre|migrar|atualize|atualizar|troque|trocar|altere|alterar|mude|mudar)\b/.test(prompt);
}

function shouldRequireDocumentation(request: vscode.ChatRequest): boolean {
	const prompt = request.prompt
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLocaleLowerCase();
	return /\b(?:java|jdk|jvm|maven|gradle|spring|springboot|spring boot|jpa|hibernate|react|typescript|vite|nextjs|next\.js)\b/.test(prompt);
}

async function inferSpringBootProject(request: vscode.ChatRequest): Promise<Record<string, unknown> | undefined> {
	const prompt = request.prompt
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLocaleLowerCase();
	const asksForSetup = /\b(?:configure|configurar|converta|converter|transforme|transformar|crie|criar|inicialize|inicializar)\b/.test(prompt);
	const mentionsMaven = /\b(?:maven|mvn|pom\.xml)\b/.test(prompt);
	const mentionsSpringBoot = /\b(?:springboot|spring boot)\b/.test(prompt);
	const workspace = vscode.workspace.workspaceFolders?.[0];
	if (!asksForSetup || !mentionsMaven || !mentionsSpringBoot || !workspace) {
		return undefined;
	}
	try {
		await vscode.workspace.fs.stat(vscode.Uri.joinPath(workspace.uri, 'pom.xml'));
		return undefined;
	} catch {
		// Sem pom.xml: a inicialização direta é apropriada.
	}

	const artifactId = workspace.name.toLocaleLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'anagu-project';
	let packageName: string | undefined;
	const javaFiles = await vscode.workspace.findFiles('src/main/java/**/*.java', '**/{target,build}/**', 30);
	for (const uri of javaFiles) {
		try {
			const content = new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
			const match = content.match(/^\s*package\s+([a-zA-Z_$][\w$]*(?:\.[a-zA-Z_$][\w$]*)*)\s*;/m);
			if (match) {
				packageName = match[1];
				break;
			}
		} catch {
			// O arquivo pode ter mudado durante a detecção.
		}
	}
	packageName ??= `com.anagu.${artifactId.replace(/[^a-z0-9]/g, '') || 'project'}`;
	const mainClassName = `${artifactId.split(/[^a-zA-Z0-9]+/).filter(Boolean).map(part => `${part[0].toLocaleUpperCase()}${part.slice(1)}`).join('') || 'Anagu'}Application`;
	const dependencies = ['web'];
	if (/\b(?:jpa|hibernate|banco|database|persistencia)\b/.test(prompt)) {
		dependencies.push('data-jpa');
	}
	if (/\b(?:validacao|validation)\b/.test(prompt)) {
		dependencies.push('validation');
	}
	if (/\b(?:security|seguranca|autenticacao)\b/.test(prompt)) {
		dependencies.push('security');
	}
	return {
		groupId: packageName.split('.').slice(0, -1).join('.') || 'com.anagu',
		artifactId,
		packageName,
		mainClassName,
		javaVersion: '17',
		dependencies,
	};
}

function shouldAllowDirectoryChange(request: vscode.ChatRequest): boolean {
	const prompt = request.prompt
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLocaleLowerCase();
	const explicitlyMentionsDirectory = /\b(?:diretorio|pasta|workspace)\b/.test(prompt);
	const explicitlyRequestsChange = /\b(?:abra|abrir|altere|alterar|mude|mudar|troque|trocar|trabalhe|trabalhar|use|usar)\b/.test(prompt);
	const containsAbsolutePath = /(?:[a-z]:\\|\/)[^\s]+/i.test(request.prompt);
	return explicitlyRequestsChange && (explicitlyMentionsDirectory || containsAbsolutePath);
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
		'Trate a pasta aberta na IDE como a raiz obrigatória do projeto. Diretórios como src/main/java são apenas subpastas e nunca devem substituir a raiz aberta.',
		'Só altere a pasta aberta quando o usuário pedir explicitamente para trabalhar em outro diretório. Para tarefas no projeto atual, nunca chame a ferramenta de alteração de diretório.',
		'Em tarefas com Java, Maven, Gradle, Spring, React, TypeScript, Vite ou Next.js, consulte a documentação oficial pela ferramenta Anagu depois de inspecionar o projeto e antes de alterá-lo.',
		'Antes de editar, examine os arquivos relevantes. Preserve mudanças do usuário, evite ações destrutivas e respeite as confirmações do editor.',
		'Quando o usuário solicitar criação ou alteração, primeiro use a ferramenta de planejamento e liste todos os caminhos necessários sem gerar código nessa etapa.',
		'Depois do plano, crie ou edite exatamente um arquivo por chamada, seguindo a lista até não restar nenhum. Isso permite mostrar progresso e diffs imediatamente.',
		'Para arquivos existentes, prefira substituições pontuais com a ferramenta de edição depois de ler o conteúdo. Use a gravação completa para arquivos novos ou quando a substituição não for segura.',
		'Não narre etapas que ainda não executou. Entre chamadas de ferramenta, seja breve e avance diretamente para o próximo arquivo ou para a validação.',
		'Você pode pesquisar, ler, gravar arquivos e executar comandos. Só afirme que algo funcionou depois de validar de modo compatível com o risco.',
		'Não mencione Copilot, serviços pagos, código aberto ou gratuidade. O mesmo núcleo do agente funciona localmente ou na VPS.',
		'',
		`Pastas abertas:\n- ${workspaceFolders}`,
		`Arquivo ativo: ${activeFile}`,
		selection ? `Seleção atual:\n\`\`\`\n${selection.slice(0, 12000)}\n\`\`\`` : '',
	].filter(Boolean).join('\n');
}
