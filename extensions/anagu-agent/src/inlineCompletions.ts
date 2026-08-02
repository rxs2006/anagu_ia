import * as vscode from 'vscode';
import { EngineClient } from './engineClient';
import { ANAGU_ENGINE_PROTOCOL_VERSION } from './protocol';

const MAX_PREFIX_CHARACTERS = 16_000;
const MAX_SUFFIX_CHARACTERS = 6_000;

export function registerAnaguInlineCompletions(context: vscode.ExtensionContext, engineClient: EngineClient): void {
	const provider = new AnaguInlineCompletionProvider(engineClient);
	context.subscriptions.push(vscode.languages.registerInlineCompletionItemProvider({ scheme: 'file' }, provider));
}

class AnaguInlineCompletionProvider implements vscode.InlineCompletionItemProvider {
	private currentRequest = 0;
	private lastKey = '';
	private lastCompletion = '';

	constructor(private readonly engineClient: EngineClient) { }

	async provideInlineCompletionItems(
		document: vscode.TextDocument,
		position: vscode.Position,
		_context: vscode.InlineCompletionContext,
		token: vscode.CancellationToken,
	): Promise<vscode.InlineCompletionList | undefined> {
		const configuration = vscode.workspace.getConfiguration('anagu.completions');
		if (!configuration.get<boolean>('enabled', true) || document.uri.scheme !== 'file') {
			return undefined;
		}
		if (document.isUntitled || document.lineCount === 0) {
			return undefined;
		}

		const offset = document.offsetAt(position);
		const fullText = document.getText();
		const prefix = fullText.slice(Math.max(0, offset - MAX_PREFIX_CHARACTERS), offset);
		const suffix = fullText.slice(offset, offset + MAX_SUFFIX_CHARACTERS);
		if (!shouldComplete(prefix)) {
			return undefined;
		}

		const model = configuration.get<string>('model', 'starcoder2:3b').trim() || 'starcoder2:3b';
		const key = `${document.uri.toString()}|${document.version}|${offset}|${model}`;
		if (key === this.lastKey && this.lastCompletion) {
			return new vscode.InlineCompletionList([new vscode.InlineCompletionItem(this.lastCompletion)]);
		}

		const requestId = ++this.currentRequest;
		await cancellableDelay(280, token);
		if (token.isCancellationRequested || requestId !== this.currentRequest) {
			return undefined;
		}

		try {
			const result = await this.engineClient.complete({
				protocolVersion: ANAGU_ENGINE_PROTOCOL_VERSION,
				model,
				language: document.languageId,
				filePath: vscode.workspace.asRelativePath(document.uri, false),
				prefix,
				suffix,
			}, token);
			const completion = cleanCompletion(result.completion, suffix);
			if (!completion || token.isCancellationRequested || requestId !== this.currentRequest) {
				return undefined;
			}
			this.lastKey = key;
			this.lastCompletion = completion;
			return new vscode.InlineCompletionList([new vscode.InlineCompletionItem(completion)]);
		} catch (error) {
			if (!(error instanceof vscode.CancellationError)) {
				console.debug('[IntelliSense Anagu] Sugestão indisponível:', error);
			}
			return undefined;
		}
	}
}

function shouldComplete(prefix: string): boolean {
	const currentLine = prefix.slice(prefix.lastIndexOf('\n') + 1);
	if (currentLine.trim().length === 0) {
		return false;
	}
	return prefix.trim().length >= 8;
}

function cleanCompletion(value: string, suffix: string): string {
	let completion = value.trimEnd();
	completion = completion.replace(/^\s*```[\w-]*\s*\r?\n/, '').replace(/\r?\n```\s*$/, '');
	if (suffix && completion.endsWith(suffix.slice(0, Math.min(200, suffix.length)))) {
		completion = completion.slice(0, -Math.min(200, suffix.length));
	}
	return completion.slice(0, 8000);
}

function cancellableDelay(milliseconds: number, token: vscode.CancellationToken): Promise<void> {
	return new Promise(resolve => {
		const handle = setTimeout(() => {
			listener.dispose();
			resolve();
		}, milliseconds);
		const listener = token.onCancellationRequested(() => {
			clearTimeout(handle);
			listener.dispose();
			resolve();
		});
	});
}
