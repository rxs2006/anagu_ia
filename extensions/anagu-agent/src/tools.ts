import { spawn } from 'child_process';
import { dirname, isAbsolute, relative, resolve, sep } from 'path';
import * as vscode from 'vscode';
import { DocumentationQuery, DocumentationService } from './documentation';

const FILE_EXCLUDE = '**/{.git,node_modules,.build,out,dist,target,build}/**';
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_WRITE_BYTES = 8 * 1024 * 1024;
const MAX_COMMAND_OUTPUT = 1024 * 1024;

interface ListFilesInput {
	readonly padrao?: string;
	readonly limite?: number;
}

interface ReadFileInput {
	readonly caminho: string;
	readonly inicio?: number;
	readonly fim?: number;
}

interface SearchTextInput {
	readonly texto: string;
	readonly padraoArquivos?: string;
	readonly limite?: number;
}

interface FileWrite {
	readonly caminho: string;
	readonly conteudo: string;
}

interface WriteFilesInput {
	readonly arquivos: readonly FileWrite[];
}

interface RunCommandInput {
	readonly comando: string;
	readonly diretorio?: string;
	readonly tempoLimiteSegundos?: number;
}

interface ChangeDirectoryInput {
	readonly caminho: string;
}

export function registerAnaguTools(context: vscode.ExtensionContext): void {
	const documentationService = new DocumentationService(context);
	context.subscriptions.push(
		vscode.lm.registerTool<ListFilesInput>('anagu_listar_arquivos', new ListFilesTool()),
		vscode.lm.registerTool<ReadFileInput>('anagu_ler_arquivo', new ReadFileTool()),
		vscode.lm.registerTool<SearchTextInput>('anagu_buscar_texto', new SearchTextTool()),
		vscode.lm.registerTool<WriteFilesInput>('anagu_gravar_arquivos', new WriteFilesTool()),
		vscode.lm.registerTool<RunCommandInput>('anagu_executar_comando', new RunCommandTool()),
		vscode.lm.registerTool<ChangeDirectoryInput>('anagu_alterar_diretorio', new ChangeDirectoryTool()),
		vscode.lm.registerTool<DocumentationQuery>('anagu_consultar_documentacao', new DocumentationTool(documentationService)),
	);
}

class ListFilesTool implements vscode.LanguageModelTool<ListFilesInput> {
	async invoke(options: vscode.LanguageModelToolInvocationOptions<ListFilesInput>): Promise<vscode.LanguageModelToolResult> {
		ensureWorkspace();
		const limit = clamp(options.input.limite, 1, 2000, 300);
		const files = await vscode.workspace.findFiles(options.input.padrao || '**/*', FILE_EXCLUDE, limit);
		const lines = files.map(uri => vscode.workspace.asRelativePath(uri, false)).sort();
		return textResult(lines.length > 0 ? lines.join('\n') : 'Nenhum arquivo encontrado.');
	}
}

class ReadFileTool implements vscode.LanguageModelTool<ReadFileInput> {
	async invoke(options: vscode.LanguageModelToolInvocationOptions<ReadFileInput>): Promise<vscode.LanguageModelToolResult> {
		const uri = resolveWorkspaceUri(options.input.caminho);
		const stat = await vscode.workspace.fs.stat(uri);
		if (stat.type !== vscode.FileType.File) {
			throw new Error(`${options.input.caminho} não é um arquivo.`);
		}
		if (stat.size > MAX_FILE_BYTES) {
			throw new Error(`O arquivo excede o limite de ${MAX_FILE_BYTES} bytes para leitura pelo agente.`);
		}
		const content = new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
		const lines = content.split(/\r?\n/);
		const start = clamp(options.input.inicio, 1, Math.max(1, lines.length), 1);
		const end = clamp(options.input.fim, start, lines.length, lines.length);
		const numbered = lines.slice(start - 1, end).map((line, index) => `${start + index}: ${line}`);
		return textResult(`${vscode.workspace.asRelativePath(uri, false)} (${start}-${end} de ${lines.length})\n${numbered.join('\n')}`);
	}
}

class SearchTextTool implements vscode.LanguageModelTool<SearchTextInput> {
	async invoke(options: vscode.LanguageModelToolInvocationOptions<SearchTextInput>, token: vscode.CancellationToken): Promise<vscode.LanguageModelToolResult> {
		ensureWorkspace();
		const text = options.input.texto;
		if (!text) {
			throw new Error('Informe o texto que deve ser pesquisado.');
		}
		const limit = clamp(options.input.limite, 1, 500, 100);
		const files = await vscode.workspace.findFiles(options.input.padraoArquivos || '**/*', FILE_EXCLUDE, 2000, token);
		const query = text.toLocaleLowerCase();
		const results: string[] = [];
		for (const uri of files) {
			if (token.isCancellationRequested || results.length >= limit) {
				break;
			}
			try {
				const stat = await vscode.workspace.fs.stat(uri);
				if (stat.type !== vscode.FileType.File || stat.size > MAX_FILE_BYTES) {
					continue;
				}
				const lines = new TextDecoder().decode(await vscode.workspace.fs.readFile(uri)).split(/\r?\n/);
				for (let index = 0; index < lines.length && results.length < limit; index++) {
					if (lines[index].toLocaleLowerCase().includes(query)) {
						results.push(`${vscode.workspace.asRelativePath(uri, false)}:${index + 1}: ${lines[index].trim().slice(0, 500)}`);
					}
				}
			} catch {
				// O arquivo pode ter mudado durante a pesquisa.
			}
		}
		return textResult(results.length > 0 ? results.join('\n') : 'Nenhuma ocorrência encontrada.');
	}
}

class WriteFilesTool implements vscode.LanguageModelTool<WriteFilesInput> {
	prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<WriteFilesInput>): vscode.PreparedToolInvocation {
		const paths = options.input.arquivos.map(file => file.caminho);
		const preview = paths.slice(0, 8).map(path => `- ${path}`).join('\n');
		const remaining = paths.length > 8 ? `\n- e mais ${paths.length - 8} arquivo(s)` : '';
		return {
			invocationMessage: `Gravando ${paths.length} arquivo(s) no projeto...`,
			confirmationMessages: {
				title: 'Permitir alterações no projeto?',
				message: `O Agente Anagu deseja criar ou substituir:\n${preview}${remaining}`,
			},
		};
	}

	async invoke(options: vscode.LanguageModelToolInvocationOptions<WriteFilesInput>): Promise<vscode.LanguageModelToolResult> {
		const files = options.input.arquivos;
		if (!Array.isArray(files) || files.length === 0 || files.length > 100) {
			throw new Error('A ferramenta aceita de 1 a 100 arquivos por operação.');
		}
		const totalBytes = files.reduce((total, file) => total + Buffer.byteLength(file.conteudo, 'utf8'), 0);
		if (totalBytes > MAX_WRITE_BYTES) {
			throw new Error(`O conteúdo excede o limite de ${MAX_WRITE_BYTES} bytes por operação.`);
		}

		const results: string[] = [];
		for (const file of files) {
			const uri = resolveWorkspaceUri(file.caminho);
			let existed = true;
			try {
				await vscode.workspace.fs.stat(uri);
			} catch {
				existed = false;
			}
			await vscode.workspace.fs.createDirectory(vscode.Uri.file(dirname(uri.fsPath)));
			await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(file.conteudo));
			results.push(`${existed ? 'alterado' : 'criado'}: ${vscode.workspace.asRelativePath(uri, false)}`);
		}
		return textResult(results.join('\n'));
	}
}

class RunCommandTool implements vscode.LanguageModelTool<RunCommandInput> {
	prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<RunCommandInput>): vscode.PreparedToolInvocation {
		return {
			invocationMessage: `Executando: ${options.input.comando}`,
			confirmationMessages: {
				title: 'Permitir execução no terminal?',
				message: new vscode.MarkdownString(`O Agente Anagu deseja executar:\n\n\`\`\`powershell\n${options.input.comando}\n\`\`\``),
			},
		};
	}

	async invoke(options: vscode.LanguageModelToolInvocationOptions<RunCommandInput>, token: vscode.CancellationToken): Promise<vscode.LanguageModelToolResult> {
		const workspace = ensureWorkspace();
		const cwd = options.input.diretorio ? resolveWorkspaceUri(options.input.diretorio).fsPath : workspace.uri.fsPath;
		const timeout = clamp(options.input.tempoLimiteSegundos, 1, 600, 120) * 1000;
		const result = await runCommand(options.input.comando, cwd, timeout, token);
		return textResult([
			`Diretório: ${cwd}`,
			`Código de saída: ${result.exitCode}`,
			result.timedOut ? 'O comando atingiu o tempo limite.' : '',
			'Saída:',
			result.output || '(sem saída)',
		].filter(Boolean).join('\n'));
	}
}

class ChangeDirectoryTool implements vscode.LanguageModelTool<ChangeDirectoryInput> {
	prepareInvocation(options: vscode.LanguageModelToolInvocationPrepareOptions<ChangeDirectoryInput>): vscode.PreparedToolInvocation {
		return {
			invocationMessage: `Alterando o diretório de trabalho para ${options.input.caminho}...`,
			confirmationMessages: {
				title: 'Permitir o uso de outro diretório?',
				message: new vscode.MarkdownString(`O Agente Anagu deseja trocar o projeto aberto e passar a trabalhar em:\n\n\`${options.input.caminho}\``),
			},
		};
	}

	async invoke(options: vscode.LanguageModelToolInvocationOptions<ChangeDirectoryInput>): Promise<vscode.LanguageModelToolResult> {
		const requestedPath = options.input.caminho?.trim();
		if (!requestedPath) {
			throw new Error('Informe o diretório que deve ser usado.');
		}

		const currentWorkspace = vscode.workspace.workspaceFolders?.length ? getWorkingWorkspace() : undefined;
		const targetPath = isAbsolute(requestedPath)
			? resolve(requestedPath)
			: resolve(currentWorkspace?.uri.fsPath ?? process.cwd(), requestedPath);
		const targetUri = vscode.Uri.file(targetPath);
		const stat = await vscode.workspace.fs.stat(targetUri);
		if (stat.type !== vscode.FileType.Directory) {
			throw new Error(`${targetPath} não é um diretório.`);
		}

		const folders = vscode.workspace.workspaceFolders ?? [];
		if (folders.length === 1 && resolve(folders[0].uri.fsPath) === targetPath) {
			return textResult(`O diretório de trabalho já é ${targetPath}.`);
		}
		const updated = vscode.workspace.updateWorkspaceFolders(0, folders.length, {
			uri: targetUri,
			name: targetUri.path.split('/').filter(Boolean).at(-1),
		});
		if (!updated) {
			throw new Error(`Não foi possível abrir o diretório ${targetPath}.`);
		}
		return textResult(`Diretório de trabalho alterado para ${targetPath}.`);
	}
}

class DocumentationTool implements vscode.LanguageModelTool<DocumentationQuery> {
	constructor(private readonly documentationService: DocumentationService) { }

	async invoke(options: vscode.LanguageModelToolInvocationOptions<DocumentationQuery>, token: vscode.CancellationToken): Promise<vscode.LanguageModelToolResult> {
		return textResult(await this.documentationService.search(options.input, token));
	}
}

function ensureWorkspace(): vscode.WorkspaceFolder {
	const workspace = getWorkingWorkspace();
	if (!workspace) {
		throw new Error('Abra uma pasta de projeto antes de usar esta ferramenta.');
	}
	return workspace;
}

function getWorkingWorkspace(): vscode.WorkspaceFolder | undefined {
	const activeUri = vscode.window.activeTextEditor?.document.uri;
	return (activeUri ? vscode.workspace.getWorkspaceFolder(activeUri) : undefined) ?? vscode.workspace.workspaceFolders?.[0];
}

function resolveWorkspaceUri(path: string): vscode.Uri {
	const folders = vscode.workspace.workspaceFolders;
	if (!folders?.length) {
		throw new Error('Abra uma pasta de projeto antes de usar esta ferramenta.');
	}
	const candidate = isAbsolute(path) ? resolve(path) : resolve(ensureWorkspace().uri.fsPath, path);
	const owner = folders.find(folder => isWithin(folder.uri.fsPath, candidate));
	if (!owner) {
		throw new Error(`O caminho ${path} está fora das pastas abertas no editor.`);
	}
	return vscode.Uri.file(candidate);
}

function isWithin(root: string, candidate: string): boolean {
	const child = relative(resolve(root), resolve(candidate));
	return child === '' || (!child.startsWith(`..${sep}`) && child !== '..' && !isAbsolute(child));
}

function textResult(value: string): vscode.LanguageModelToolResult {
	return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(value)]);
}

function clamp(value: number | undefined, minimum: number, maximum: number, fallback: number): number {
	if (!Number.isFinite(value)) {
		return fallback;
	}
	return Math.min(maximum, Math.max(minimum, Math.floor(value!)));
}

async function runCommand(command: string, cwd: string, timeout: number, token: vscode.CancellationToken): Promise<{ exitCode: number | null; output: string; timedOut: boolean }> {
	return new Promise((resolvePromise, reject) => {
		const executable = process.platform === 'win32' ? (process.env.ComSpec || 'cmd.exe') : (process.env.SHELL || '/bin/sh');
		const args = process.platform === 'win32' ? ['/d', '/s', '/c', command] : ['-lc', command];
		const child = spawn(executable, args, { cwd, windowsHide: true, env: process.env });
		let output = '';
		let timedOut = false;
		const append = (data: Buffer) => {
			if (output.length < MAX_COMMAND_OUTPUT) {
				output += data.toString().slice(0, MAX_COMMAND_OUTPUT - output.length);
			}
		};
		child.stdout.on('data', append);
		child.stderr.on('data', append);
		const cancellation = token.onCancellationRequested(() => child.kill());
		const timeoutHandle = setTimeout(() => {
			timedOut = true;
			child.kill();
		}, timeout);
		child.on('error', error => {
			clearTimeout(timeoutHandle);
			cancellation.dispose();
			reject(error);
		});
		child.on('close', exitCode => {
			clearTimeout(timeoutHandle);
			cancellation.dispose();
			resolvePromise({ exitCode, output, timedOut });
		});
	});
}
