import { ChildProcessWithoutNullStreams, spawn } from 'child_process';
import { join } from 'path';
import * as vscode from 'vscode';
import { ANAGU_ENGINE_PROTOCOL_VERSION, EngineChatEvent, EngineChatRequest, EngineCompletionRequest, EngineCompletionResponse, EngineHealth, EngineModelsResponse } from './protocol';

const CONFIGURATION_SECTION = 'anagu.engine';
const DEFAULT_LOCAL_ENDPOINT = 'http://127.0.0.1:8765';
const DEFAULT_MODEL = 'qwen3:8b';
const DEFAULT_ACTION_MODEL = 'qwen2.5:3b-instruct';

export class EngineClient implements vscode.Disposable {
	private localProcess: ChildProcessWithoutNullStreams | undefined;

	constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly output: vscode.OutputChannel,
	) { }

	dispose(): void {
		if (this.localProcess && !this.localProcess.killed) {
			this.localProcess.kill();
		}
	}

	get mode(): 'local' | 'remote' {
		return vscode.workspace.getConfiguration(CONFIGURATION_SECTION).get<'local' | 'remote'>('mode', 'local');
	}

	get model(): string {
		return vscode.workspace.getConfiguration(CONFIGURATION_SECTION).get<string>('model', DEFAULT_MODEL).trim() || DEFAULT_MODEL;
	}

	get thinking(): boolean {
		return vscode.workspace.getConfiguration(CONFIGURATION_SECTION).get<boolean>('thinking', false);
	}

	get actionModel(): string {
		return vscode.workspace.getConfiguration(CONFIGURATION_SECTION).get<string>('actionModel', DEFAULT_ACTION_MODEL).trim() || DEFAULT_ACTION_MODEL;
	}

	get endpoint(): string {
		const configuration = vscode.workspace.getConfiguration(CONFIGURATION_SECTION);
		const configured = this.mode === 'remote'
			? configuration.get<string>('remoteEndpoint', '')
			: configuration.get<string>('localEndpoint', DEFAULT_LOCAL_ENDPOINT);
		return (configured || DEFAULT_LOCAL_ENDPOINT).trim().replace(/\/+$/, '');
	}

	async ensureAvailable(token?: vscode.CancellationToken): Promise<EngineHealth> {
		try {
			return await this.health(token);
		} catch (error) {
			if (this.mode !== 'local') {
				throw error;
			}
		}

		this.startLocalEngine();
		let lastError: unknown;
		for (let attempt = 0; attempt < 30; attempt++) {
			if (token?.isCancellationRequested) {
				throw new vscode.CancellationError();
			}
			await delay(200);
			try {
				return await this.health(token);
			} catch (error) {
				lastError = error;
			}
		}
		throw lastError instanceof Error ? lastError : new Error('A Engine Anagu não iniciou dentro do tempo esperado.');
	}

	async health(token?: vscode.CancellationToken): Promise<EngineHealth> {
		return this.fetchJson<EngineHealth>('/v1/health', token, 2500);
	}

	async listModels(token?: vscode.CancellationToken): Promise<EngineModelsResponse> {
		await this.ensureAvailable(token);
		return this.fetchJson<EngineModelsResponse>('/v1/models', token, 5000);
	}

	async warmup(): Promise<void> {
		await this.ensureAvailable();
		await this.fetchJson('/v1/warmup', undefined, 180_000, { method: 'POST' });
	}

	async complete(request: EngineCompletionRequest, token: vscode.CancellationToken): Promise<EngineCompletionResponse> {
		await this.ensureAvailable(token);
		return this.fetchJson<EngineCompletionResponse>('/v1/completions', token, 60_000, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				'x-anagu-protocol-version': String(ANAGU_ENGINE_PROTOCOL_VERSION),
			},
			body: JSON.stringify(request),
		});
	}

	async streamChat(
		request: EngineChatRequest,
		onEvent: (event: EngineChatEvent) => void,
		token: vscode.CancellationToken,
	): Promise<void> {
		await this.ensureAvailable(token);
		const controller = new AbortController();
		const cancellation = token.onCancellationRequested(() => controller.abort());
		try {
			const response = await fetch(`${this.endpoint}/v1/chat`, {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					'x-anagu-protocol-version': String(ANAGU_ENGINE_PROTOCOL_VERSION),
				},
				body: JSON.stringify(request),
				signal: controller.signal,
			});
			if (!response.ok) {
				throw new Error(await readError(response));
			}
			if (!response.body) {
				throw new Error('A Engine Anagu não retornou um fluxo de resposta.');
			}

			const reader = response.body.getReader();
			const decoder = new TextDecoder();
			let buffer = '';
			while (true) {
				const { done, value } = await reader.read();
				buffer += decoder.decode(value, { stream: !done });
				let lineEnd: number;
				while ((lineEnd = buffer.indexOf('\n')) >= 0) {
					const line = buffer.slice(0, lineEnd).trim();
					buffer = buffer.slice(lineEnd + 1);
					if (line) {
						onEvent(JSON.parse(line) as EngineChatEvent);
					}
				}
				if (done) {
					break;
				}
			}
			if (buffer.trim()) {
				onEvent(JSON.parse(buffer) as EngineChatEvent);
			}
		} catch (error) {
			if (token.isCancellationRequested) {
				throw new vscode.CancellationError();
			}
			throw error;
		} finally {
			cancellation.dispose();
		}
	}

	private startLocalEngine(): void {
		if (this.localProcess && !this.localProcess.killed) {
			return;
		}

		const endpoint = new URL(this.endpoint);
		if (!['127.0.0.1', 'localhost', '::1'].includes(endpoint.hostname)) {
			throw new Error('A Engine local deve usar um endereço deste computador.');
		}

		const engineScript = join(this.context.extensionPath, 'engine', 'server.mjs');
		this.output.appendLine(`[Engine] Iniciando em ${endpoint.origin} com o modelo ${this.model}.`);
		this.localProcess = spawn(process.execPath, [engineScript], {
			cwd: this.context.extensionPath,
			env: {
				...process.env,
				ELECTRON_RUN_AS_NODE: '1',
				ANAGU_HOST: endpoint.hostname === 'localhost' ? '127.0.0.1' : endpoint.hostname,
				ANAGU_PORT: endpoint.port || '8765',
				ANAGU_MODEL: this.model,
				ANAGU_ACTION_MODEL: this.actionModel,
				ANAGU_THINKING: String(this.thinking),
			},
			windowsHide: true,
		});
		this.localProcess.stdout.on('data', data => this.output.append(data.toString()));
		this.localProcess.stderr.on('data', data => this.output.append(data.toString()));
		this.localProcess.on('exit', (code, signal) => {
			this.output.appendLine(`[Engine] Processo finalizado (código: ${code ?? '-'}, sinal: ${signal ?? '-'}).`);
			this.localProcess = undefined;
		});
	}

	private async fetchJson<T>(path: string, token?: vscode.CancellationToken, timeout = 5000, options: RequestInit = {}): Promise<T> {
		const controller = new AbortController();
		const cancellation = token?.onCancellationRequested(() => controller.abort());
		const timeoutHandle = setTimeout(() => controller.abort(), timeout);
		try {
			const response = await fetch(`${this.endpoint}${path}`, {
				...options,
				headers: { 'x-anagu-protocol-version': String(ANAGU_ENGINE_PROTOCOL_VERSION), ...options.headers },
				signal: controller.signal,
			});
			if (!response.ok) {
				throw new Error(await readError(response));
			}
			return await response.json() as T;
		} catch (error) {
			if (token?.isCancellationRequested) {
				throw new vscode.CancellationError();
			}
			const detail = error instanceof Error ? error.message : String(error);
			throw new Error(`Não foi possível conectar à Engine Anagu em ${this.endpoint}: ${detail}`);
		} finally {
			clearTimeout(timeoutHandle);
			cancellation?.dispose();
		}
	}
}

async function readError(response: Response): Promise<string> {
	try {
		const body = await response.json() as { error?: string; message?: string };
		return body.error || body.message || `Erro HTTP ${response.status}`;
	} catch {
		return `Erro HTTP ${response.status}`;
	}
}

function delay(milliseconds: number): Promise<void> {
	return new Promise(resolve => setTimeout(resolve, milliseconds));
}
