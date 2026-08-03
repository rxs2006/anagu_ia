import * as vscode from 'vscode';
import { EngineClient } from './engineClient';
import { ANAGU_ENGINE_PROTOCOL_VERSION, EngineChatRequest, EngineMessage, EngineToolCall } from './protocol';

interface AnaguModelInformation extends vscode.LanguageModelChatInformation {
	readonly isDefault: boolean;
	readonly isUserSelectable: boolean;
}

export class AnaguLanguageModelProvider implements vscode.LanguageModelChatProvider<AnaguModelInformation> {
	constructor(private readonly engineClient: EngineClient) { }

	provideLanguageModelChatInformation(_options: vscode.PrepareLanguageModelChatModelOptions, _token: vscode.CancellationToken): AnaguModelInformation[] {
		// Expose the configured model immediately. Starting the local Engine or
		// querying a remote Engine here can race with the first chat request and
		// make the participant appear unavailable even though the Engine is ready.
		return [fallbackModel(this.engineClient.model)];
	}

	async provideLanguageModelChatResponse(
		model: AnaguModelInformation,
		messages: readonly vscode.LanguageModelChatRequestMessage[],
		options: vscode.ProvideLanguageModelChatResponseOptions,
		progress: vscode.Progress<vscode.LanguageModelResponsePart>,
		token: vscode.CancellationToken,
	): Promise<void> {
		const request: EngineChatRequest = {
			protocolVersion: ANAGU_ENGINE_PROTOCOL_VERSION,
			model: model.id,
			purpose: options.modelOptions?.anaguPurpose === 'file-generation' ? 'file-generation' : 'default',
			messages: convertMessages(messages),
			tools: options.tools?.map(tool => ({
				name: tool.name,
				description: tool.description,
				inputSchema: tool.inputSchema,
			})),
			toolMode: options.toolMode === vscode.LanguageModelChatToolMode.Required ? 'required' : 'auto',
		};

		await this.engineClient.streamChat(request, event => {
			switch (event.type) {
				case 'text':
					progress.report(new vscode.LanguageModelTextPart(event.value));
					break;
				case 'tool_call':
					progress.report(new vscode.LanguageModelToolCallPart(event.id, event.name, event.arguments));
					break;
				case 'error':
					throw new Error(event.message);
			}
		}, token);
	}

	async provideTokenCount(_model: AnaguModelInformation, text: string | vscode.LanguageModelChatRequestMessage): Promise<number> {
		const value = typeof text === 'string' ? text : extractText(text.content);
		return Math.max(1, Math.ceil(value.length / 4));
	}
}

function fallbackModel(model: string): AnaguModelInformation {
	return {
		id: model,
		name: 'Anagu Coder',
		family: 'anagu-coder',
		version: '1',
		maxInputTokens: 16384,
		maxOutputTokens: 8192,
		capabilities: { toolCalling: true },
		isDefault: true,
		isUserSelectable: true,
		tooltip: `Modelo ${model} executado pela Engine Anagu`,
		detail: model,
	};
}

function convertMessages(messages: readonly vscode.LanguageModelChatRequestMessage[]): EngineMessage[] {
	const converted: EngineMessage[] = [];
	for (const message of messages) {
		const text = extractText(message.content);
		const toolCalls = message.content
			.filter((part): part is vscode.LanguageModelToolCallPart => part instanceof vscode.LanguageModelToolCallPart)
			.map<EngineToolCall>(part => ({ id: part.callId, name: part.name, arguments: part.input }));
		const toolResults = message.content
			.filter((part): part is vscode.LanguageModelToolResultPart => part instanceof vscode.LanguageModelToolResultPart);

		if (message.role === vscode.LanguageModelChatMessageRole.Assistant) {
			converted.push({ role: 'assistant', content: text, toolCalls });
			continue;
		}

		if (message.name === 'anagu-system') {
			converted.push({ role: 'system', content: text });
			continue;
		}

		if (text) {
			converted.push({ role: 'user', content: text });
		}
		for (const result of toolResults) {
			converted.push({
				role: 'tool',
				content: extractText(result.content),
				toolName: findToolName(messages, result.callId),
			});
		}
	}
	return converted;
}

function findToolName(messages: readonly vscode.LanguageModelChatRequestMessage[], callId: string): string | undefined {
	for (const message of messages) {
		for (const part of message.content) {
			if (part instanceof vscode.LanguageModelToolCallPart && part.callId === callId) {
				return part.name;
			}
		}
	}
	return undefined;
}

function extractText(parts: readonly unknown[]): string {
	return parts.map(part => {
		if (part instanceof vscode.LanguageModelTextPart) {
			return part.value;
		}
		if (part instanceof vscode.LanguageModelDataPart) {
			return '[conteúdo de dados anexado]';
		}
		if (typeof part === 'string') {
			return part;
		}
		return '';
	}).filter(Boolean).join('\n');
}
