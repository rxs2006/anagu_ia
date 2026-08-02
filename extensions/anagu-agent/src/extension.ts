import * as vscode from 'vscode';
import { handleAnaguRequest } from './agent';
import { EngineClient } from './engineClient';
import { AnaguLanguageModelProvider } from './languageModelProvider';
import { registerAnaguInlineCompletions } from './inlineCompletions';
import { registerAnaguTools } from './tools';
import { AnaguContextStore } from './contextStore';

export async function activate(context: vscode.ExtensionContext): Promise<void> {
	if (!vscode.env.appName.toLocaleLowerCase().includes('anagu')) {
		return;
	}

	const output = vscode.window.createOutputChannel('Engine Anagu', { log: true });
	const engineClient = new EngineClient(context, output);
	const modelProvider = new AnaguLanguageModelProvider(engineClient);
	const contextStore = new AnaguContextStore(context);
	const modelRegistration = vscode.lm.registerLanguageModelChatProvider('anagu', modelProvider);
	const participant = vscode.chat.createChatParticipant('anagu.agent', (request, chatContext, stream, token) =>
		handleAnaguRequest(request, chatContext, stream, token, contextStore));
	participant.iconPath = new vscode.ThemeIcon('code');
	registerAnaguTools(context);
	registerAnaguInlineCompletions(context, engineClient);

	context.subscriptions.push(
		output,
		engineClient,
		participant,
		modelRegistration,
		vscode.commands.registerCommand('anagu.context.copyId', async (contextId: string) => {
			await vscode.env.clipboard.writeText(contextId);
			void vscode.window.showInformationMessage(`ID do contexto copiado: ${contextId}`);
		}),
		vscode.commands.registerCommand('anagu.engine.testConnection', async () => {
			await vscode.window.withProgress({
				location: vscode.ProgressLocation.Notification,
				title: 'Testando a Engine Anagu...',
			}, async (_progress, token) => {
				try {
					const health = await engineClient.ensureAvailable(token);
					if (!health.backend.reachable) {
						void vscode.window.showWarningMessage(`A Engine Anagu está ativa, mas o backend de modelos não respondeu em ${health.backend.endpoint}.`);
						return;
					}
					void vscode.window.showInformationMessage(`Engine Anagu conectada. Modelo: ${health.model}.`);
				} catch (error) {
					const detail = error instanceof Error ? error.message : String(error);
					output.appendLine(`[Engine] Falha no teste: ${detail}`);
					output.show(true);
					void vscode.window.showErrorMessage(detail);
				}
			});
		}),
	);

	// Wait for the model catalogue to round-trip through the workbench before
	// completing activation. This prevents the first chat request from racing
	// with model registration and failing while later requests succeed.
	await vscode.lm.selectChatModels({ vendor: 'anagu' });
	if (engineClient.mode === 'local') {
		void engineClient.warmup().then(
			() => output.appendLine(`[Engine] Modelo ${engineClient.model} preparado para uso.`),
			error => output.appendLine(`[Engine] O pré-aquecimento não foi concluído: ${error instanceof Error ? error.message : String(error)}`),
		);
	}
}

export function deactivate(): void { }
