import { homedir } from 'os';
import { join } from 'path';
import * as vscode from 'vscode';

export async function ensureAnaguWorkspace(prompt: string, preferredFolders: readonly string[] = []): Promise<void> {
	const currentFolders = vscode.workspace.workspaceFolders ?? [];
	if (currentFolders.length) {
		return;
	}

	const preferred = preferredFolders.find(Boolean);
	const projectPath = preferred ?? createProjectPath(prompt);
	const projectUri = vscode.Uri.file(projectPath);
	await vscode.workspace.fs.createDirectory(projectUri);

	const updated = vscode.workspace.updateWorkspaceFolders(0, 0, {
		uri: projectUri,
		name: projectUri.path.split('/').filter(Boolean).at(-1),
	});
	if (!updated) {
		throw new Error(`Não foi possível abrir o projeto ${projectPath}.`);
	}
}

function createProjectPath(prompt: string): string {
	const configuredRoot = vscode.workspace.getConfiguration('anagu.projects').get<string>('directory')?.trim();
	const baseDirectory = configuredRoot || join(homedir(), 'Anagu IA', 'Projetos');
	const slug = prompt
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLocaleLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
		.slice(0, 48) || 'novo-projeto';
	const timestamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');
	return join(baseDirectory, `${slug}-${timestamp}`);
}
