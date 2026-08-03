export const ANAGU_ENGINE_PROTOCOL_VERSION = 1;

export type EngineRole = 'system' | 'user' | 'assistant' | 'tool';

export interface EngineToolCall {
	readonly id: string;
	readonly name: string;
	readonly arguments: object;
}

export interface EngineMessage {
	readonly role: EngineRole;
	readonly content: string;
	readonly toolName?: string;
	readonly toolCalls?: readonly EngineToolCall[];
}

export interface EngineTool {
	readonly name: string;
	readonly description: string;
	readonly inputSchema?: object;
}

export interface EngineChatRequest {
	readonly protocolVersion: number;
	readonly model: string;
	readonly purpose?: 'default' | 'planning' | 'file-generation';
	readonly messages: readonly EngineMessage[];
	readonly tools?: readonly EngineTool[];
	readonly toolMode?: 'auto' | 'required';
}

export type EngineChatEvent =
	| { readonly type: 'text'; readonly value: string }
	| { readonly type: 'tool_call'; readonly id: string; readonly name: string; readonly arguments: object }
	| { readonly type: 'done'; readonly model: string }
	| { readonly type: 'error'; readonly message: string };

export interface EngineHealth {
	readonly service: 'anagu-engine';
	readonly version: string;
	readonly protocolVersion: number;
	readonly status: 'ready' | 'degraded';
	readonly backend: {
		readonly type: string;
		readonly endpoint: string;
		readonly reachable: boolean;
	};
	readonly model: string;
	readonly thinking?: boolean;
}

export interface EngineModel {
	readonly id: string;
	readonly name: string;
	readonly family: string;
	readonly contextWindow: number;
	readonly capabilities: readonly string[];
}

export interface EngineModelsResponse {
	readonly models: readonly EngineModel[];
}

export interface EngineCompletionRequest {
	readonly protocolVersion: number;
	readonly model: string;
	readonly language: string;
	readonly filePath: string;
	readonly prefix: string;
	readonly suffix: string;
}

export interface EngineCompletionResponse {
	readonly completion: string;
	readonly model: string;
}
