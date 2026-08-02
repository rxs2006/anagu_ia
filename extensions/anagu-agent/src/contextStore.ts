import { randomUUID } from 'crypto';
import * as vscode from 'vscode';

export interface AnaguContextMessage {
	readonly role: 'user' | 'assistant';
	readonly content: string;
}

export interface AnaguStoredContext {
	readonly id: string;
	readonly createdAt: string;
	readonly updatedAt: string;
	readonly workspaceFolders: readonly string[];
	readonly messages: readonly AnaguContextMessage[];
}

export class AnaguContextStore {
	constructor(private readonly extensionContext: vscode.ExtensionContext) { }

	createId(): string {
		return `anagu_${randomUUID()}`;
	}

	getIdFromHistory(context: vscode.ChatContext): string | undefined {
		for (let index = context.history.length - 1; index >= 0; index--) {
			const turn = context.history[index];
			if (turn instanceof vscode.ChatResponseTurn) {
				const contextId = turn.result.metadata?.anaguContextId;
				if (typeof contextId === 'string') {
					return contextId;
				}
			}
		}
		return undefined;
	}

	async load(id: string): Promise<AnaguStoredContext | undefined> {
		try {
			const content = await vscode.workspace.fs.readFile(this.contextUri(id));
			const parsed = JSON.parse(new TextDecoder().decode(content)) as AnaguStoredContext;
			return parsed.id === id && Array.isArray(parsed.messages) ? parsed : undefined;
		} catch {
			return undefined;
		}
	}

	async ensure(id: string): Promise<AnaguStoredContext> {
		const previous = await this.load(id);
		if (previous) {
			return previous;
		}

		const now = new Date().toISOString();
		const stored: AnaguStoredContext = {
			id,
			createdAt: now,
			updatedAt: now,
			workspaceFolders: vscode.workspace.workspaceFolders?.map(folder => folder.uri.fsPath) ?? [],
			messages: [],
		};
		await this.write(stored);
		return stored;
	}

	async append(id: string, userMessage: string, assistantMessage: string): Promise<AnaguStoredContext> {
		const previous = await this.load(id);
		const now = new Date().toISOString();
		const workspaceFolders = vscode.workspace.workspaceFolders?.map(folder => folder.uri.fsPath)
			?? previous?.workspaceFolders
			?? [];
		const stored: AnaguStoredContext = {
			id,
			createdAt: previous?.createdAt ?? now,
			updatedAt: now,
			workspaceFolders,
			messages: [
				...(previous?.messages ?? []),
				{ role: 'user', content: userMessage },
				{ role: 'assistant', content: assistantMessage },
			],
		};
		await this.write(stored);
		return stored;
	}

	private async write(stored: AnaguStoredContext): Promise<void> {
		await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(this.extensionContext.globalStorageUri, 'contexts'));
		await vscode.workspace.fs.writeFile(this.contextUri(stored.id), new TextEncoder().encode(JSON.stringify(stored, undefined, 2)));
	}

	private contextUri(id: string): vscode.Uri {
		if (!/^anagu_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)) {
			throw new Error('ID de contexto Anagu inválido.');
		}
		return vscode.Uri.joinPath(this.extensionContext.globalStorageUri, 'contexts', `${id}.json`);
	}
}
