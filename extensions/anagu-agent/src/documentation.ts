import { createHash } from 'crypto';
import * as vscode from 'vscode';

const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const MAX_DOCUMENT_CHARACTERS = 500_000;
const MAX_SOURCE_COUNT = 4;
const MAX_RESULT_COUNT = 6;

export interface DocumentationQuery {
	readonly consulta: string;
	readonly tecnologia?: string;
	readonly versao?: string;
}

interface DocumentationSource {
	readonly technology: string;
	readonly title: string;
	readonly url: string;
	readonly keywords: readonly string[];
}

interface CachedDocument {
	readonly fetchedAt: number;
	readonly title: string;
	readonly url: string;
	readonly text: string;
}

interface RankedChunk {
	readonly source: DocumentationSource;
	readonly text: string;
	readonly score: number;
}

const DOCUMENTATION_SOURCES: readonly DocumentationSource[] = [
	{ technology: 'java', title: 'Java - documentação e aprendizado', url: 'https://dev.java/learn/', keywords: ['java', 'jdk', 'jvm', 'classe', 'record', 'stream'] },
	{ technology: 'java', title: 'Java - especificações', url: 'https://docs.oracle.com/javase/specs/', keywords: ['java', 'jdk', 'linguagem', 'especificacao'] },
	{ technology: 'maven', title: 'Apache Maven - guia inicial', url: 'https://maven.apache.org/guides/getting-started/', keywords: ['maven', 'pom', 'dependencia', 'plugin', 'build'] },
	{ technology: 'maven', title: 'Apache Maven - referência do POM', url: 'https://maven.apache.org/pom.html', keywords: ['maven', 'pom', 'dependency', 'plugin', 'profiles'] },
	{ technology: 'gradle', title: 'Gradle - guia do usuário', url: 'https://docs.gradle.org/current/userguide/userguide.html', keywords: ['gradle', 'build.gradle', 'kotlin dsl', 'groovy'] },
	{ technology: 'spring-boot', title: 'Spring Boot - referência', url: 'https://docs.spring.io/spring-boot/reference/', keywords: ['spring', 'spring boot', 'java', 'maven', 'gradle', 'starter'] },
	{ technology: 'spring-boot', title: 'Spring Boot - primeira aplicação', url: 'https://docs.spring.io/spring-boot/tutorial/first-application/index.html', keywords: ['spring', 'spring boot', 'primeira aplicacao', 'maven', 'main'] },
	{ technology: 'spring-boot', title: 'Spring Boot Maven Plugin', url: 'https://docs.spring.io/spring-boot/maven-plugin/index.html', keywords: ['spring', 'spring boot', 'maven', 'plugin', 'pom', 'package'] },
	{ technology: 'spring-security', title: 'Spring Security - referência', url: 'https://docs.spring.io/spring-security/reference/', keywords: ['spring security', 'seguranca', 'authentication', 'authorization', 'jwt'] },
	{ technology: 'spring-data', title: 'Spring Data JPA - referência', url: 'https://docs.spring.io/spring-data/jpa/reference/', keywords: ['spring data', 'jpa', 'hibernate', 'repository', 'database'] },
	{ technology: 'react', title: 'React - aprendizado', url: 'https://react.dev/learn', keywords: ['react', 'jsx', 'componente', 'hook', 'state', 'effect'] },
	{ technology: 'react', title: 'React - referência da API', url: 'https://react.dev/reference/react', keywords: ['react', 'api', 'hook', 'component', 'useeffect', 'usestate'] },
	{ technology: 'react', title: 'React - instalação e projetos', url: 'https://react.dev/learn/installation', keywords: ['react', 'instalacao', 'projeto', 'vite', 'framework'] },
	{ technology: 'typescript', title: 'TypeScript - handbook', url: 'https://www.typescriptlang.org/docs/handbook/intro.html', keywords: ['typescript', 'javascript', 'tipo', 'interface', 'generics'] },
	{ technology: 'vite', title: 'Vite - guia', url: 'https://vite.dev/guide/', keywords: ['vite', 'react', 'frontend', 'build', 'dev server'] },
	{ technology: 'nextjs', title: 'Next.js - documentação', url: 'https://nextjs.org/docs', keywords: ['next', 'nextjs', 'react', 'app router', 'server component'] },
];

export class DocumentationService {
	constructor(private readonly context: vscode.ExtensionContext) { }

	async search(input: DocumentationQuery, token: vscode.CancellationToken): Promise<string> {
		const query = input.consulta?.trim();
		if (!query) {
			throw new Error('Informe o que deve ser consultado na documentação.');
		}

		const projectHints = await this.detectProjectHints();
		const suppliedVersion = input.versao?.trim().match(/^\d+(?:\.\d+){0,2}$/)?.[0];
		const confirmedVersion = suppliedVersion && (` ${query} `.includes(suppliedVersion) || projectHints.includes(suppliedVersion))
			? suppliedVersion
			: undefined;
		const searchText = normalize(`${input.tecnologia ?? ''} ${confirmedVersion ?? ''} ${query} ${projectHints}`);
		const queryTerms = tokenize(searchText);
		const sources = this.selectSources(searchText, queryTerms, confirmedVersion);
		const documents = await Promise.all(sources.map(source => this.loadDocument(source, token).catch(() => undefined)));
		const chunks: RankedChunk[] = [];
		for (let index = 0; index < sources.length; index++) {
			const document = documents[index];
			if (!document) {
				continue;
			}
			for (const chunk of splitIntoChunks(document.text)) {
				const score = rankText(`${document.title} ${chunk}`, queryTerms);
				if (score > 0) {
					chunks.push({ source: sources[index], text: chunk, score });
				}
			}
		}

		const ranked = chunks.sort((left, right) => right.score - left.score).slice(0, MAX_RESULT_COUNT);
		if (!ranked.length) {
			return [
				'Não foi possível extrair trechos relevantes agora. Consulte as fontes oficiais:',
				...sources.map(source => `- ${source.title}: ${source.url}`),
			].join('\n');
		}

		return [
			`Consulta: ${query}`,
			confirmedVersion ? `Versão confirmada: ${confirmedVersion}` : '',
			projectHints ? `Tecnologias detectadas no projeto: ${projectHints}` : '',
			'',
			...ranked.map((result, index) => [
				`## Trecho ${index + 1} - ${result.source.title}`,
				`Fonte oficial: ${result.source.url}`,
				result.text,
			].join('\n')),
		].filter(Boolean).join('\n\n');
	}

	private selectSources(searchText: string, queryTerms: ReadonlySet<string>, version: string | undefined): DocumentationSource[] {
		const scored = DOCUMENTATION_SOURCES.map(source => ({
			source,
			score: rankText(`${source.technology} ${source.title} ${source.keywords.join(' ')}`, queryTerms)
				+ (searchText.includes(normalize(source.technology)) ? 8 : 0),
		})).sort((left, right) => right.score - left.score);

		const selected = scored.filter(item => item.score > 0).slice(0, MAX_SOURCE_COUNT).map(item => item.source);
		if (!selected.length) {
			selected.push(...DOCUMENTATION_SOURCES.filter(source => ['java', 'spring-boot', 'react'].includes(source.technology)).slice(0, MAX_SOURCE_COUNT));
		}

		const normalizedVersion = version?.trim().match(/^\d+(?:\.\d+){0,2}$/)?.[0];
		if (normalizedVersion && searchText.includes('spring')) {
			selected.unshift({
				technology: 'spring-boot',
				title: `Spring Boot ${normalizedVersion} - referência`,
				url: `https://docs.spring.io/spring-boot/${normalizedVersion}/reference/`,
				keywords: ['spring', 'spring boot', normalizedVersion],
			});
		}
		return uniqueSources(selected).slice(0, MAX_SOURCE_COUNT);
	}

	private async loadDocument(source: DocumentationSource, token: vscode.CancellationToken): Promise<CachedDocument> {
		const cached = await this.readCache(source.url);
		if (cached && Date.now() - cached.fetchedAt < CACHE_MAX_AGE) {
			return cached;
		}

		const controller = new AbortController();
		const cancellation = token.onCancellationRequested(() => controller.abort());
		const timeout = setTimeout(() => controller.abort(), 20_000);
		try {
			const response = await fetch(source.url, {
				headers: { 'user-agent': 'Anagu-IA-Documentation/0.1' },
				signal: controller.signal,
			});
			if (!response.ok) {
				throw new Error(`A fonte ${source.url} respondeu com HTTP ${response.status}.`);
			}
			const html = (await response.text()).slice(0, MAX_DOCUMENT_CHARACTERS);
			const document: CachedDocument = {
				fetchedAt: Date.now(),
				title: source.title,
				url: source.url,
				text: extractText(html),
			};
			await this.writeCache(document);
			return document;
		} finally {
			clearTimeout(timeout);
			cancellation.dispose();
		}
	}

	private async detectProjectHints(): Promise<string> {
		const folder = activeWorkspaceFolder();
		if (!folder) {
			return '';
		}
		const hints = new Set<string>();
		for (const fileName of ['pom.xml', 'build.gradle', 'build.gradle.kts', 'package.json']) {
			try {
				const uri = vscode.Uri.joinPath(folder.uri, fileName);
				const text = new TextDecoder().decode(await vscode.workspace.fs.readFile(uri)).slice(0, 150_000);
				const normalized = normalize(text);
				if (fileName === 'pom.xml') {
					hints.add('Java');
					hints.add('Maven');
					const springBootVersion = text.match(/<spring-boot\.version>\s*([^<\s]+)\s*<\/spring-boot\.version>/i)?.[1]
						?? text.match(/<parent>[\s\S]*?<artifactId>spring-boot-starter-parent<\/artifactId>[\s\S]*?<version>\s*([^<\s]+)\s*<\/version>[\s\S]*?<\/parent>/i)?.[1];
					const javaVersion = text.match(/<java\.version>\s*([^<\s]+)\s*<\/java\.version>/i)?.[1];
					if (springBootVersion) {
						hints.add(`Spring Boot ${springBootVersion}`);
					}
					if (javaVersion) {
						hints.add(`Java ${javaVersion}`);
					}
				}
				if (fileName.startsWith('build.gradle')) {
					hints.add('Java');
					hints.add('Gradle');
				}
				for (const [needle, label] of [['spring-boot', 'Spring Boot'], ['spring-security', 'Spring Security'], ['spring-data', 'Spring Data'], ['react', 'React'], ['typescript', 'TypeScript'], ['vite', 'Vite'], ['next', 'Next.js']] as const) {
					if (normalized.includes(needle)) {
						hints.add(label);
					}
				}
				if (fileName === 'package.json') {
					const manifest = JSON.parse(text) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
					const dependencies = { ...manifest.dependencies, ...manifest.devDependencies };
					for (const [dependency, label] of [['react', 'React'], ['typescript', 'TypeScript'], ['vite', 'Vite'], ['next', 'Next.js']] as const) {
						const version = dependencies[dependency]?.match(/\d+(?:\.\d+){0,2}/)?.[0];
						if (version) {
							hints.add(`${label} ${version}`);
						}
					}
				}
			} catch {
				// O arquivo não existe neste projeto.
			}
		}
		return [...hints].join(', ');
	}

	private async readCache(url: string): Promise<CachedDocument | undefined> {
		try {
			const content = await vscode.workspace.fs.readFile(this.cacheUri(url));
			return JSON.parse(new TextDecoder().decode(content)) as CachedDocument;
		} catch {
			return undefined;
		}
	}

	private async writeCache(document: CachedDocument): Promise<void> {
		const directory = vscode.Uri.joinPath(this.context.globalStorageUri, 'documentation-cache');
		await vscode.workspace.fs.createDirectory(directory);
		await vscode.workspace.fs.writeFile(this.cacheUri(document.url), new TextEncoder().encode(JSON.stringify(document)));
	}

	private cacheUri(url: string): vscode.Uri {
		const key = createHash('sha256').update(url).digest('hex');
		return vscode.Uri.joinPath(this.context.globalStorageUri, 'documentation-cache', `${key}.json`);
	}
}

function activeWorkspaceFolder(): vscode.WorkspaceFolder | undefined {
	const activeUri = vscode.window.activeTextEditor?.document.uri;
	return (activeUri ? vscode.workspace.getWorkspaceFolder(activeUri) : undefined) ?? vscode.workspace.workspaceFolders?.[0];
}

function normalize(value: string): string {
	return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
}

function tokenize(value: string): ReadonlySet<string> {
	return new Set(normalize(value).split(/[^a-z0-9_.-]+/).filter(term => term.length >= 3));
}

function rankText(value: string, terms: ReadonlySet<string>): number {
	const normalized = normalize(value);
	let score = 0;
	for (const term of terms) {
		let position = normalized.indexOf(term);
		while (position >= 0) {
			score += term.length >= 8 ? 3 : 1;
			position = normalized.indexOf(term, position + term.length);
		}
	}
	return score;
}

function extractText(html: string): string {
	return html
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
		.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
		.replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;/gi, ' ')
		.replace(/&amp;/gi, '&')
		.replace(/&lt;/gi, '<')
		.replace(/&gt;/gi, '>')
		.replace(/&quot;/gi, '"')
		.replace(/&#39;|&apos;/gi, "'")
		.replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
		.replace(/\s+/g, ' ')
		.trim();
}

function splitIntoChunks(text: string): string[] {
	const chunks: string[] = [];
	const size = 1800;
	const overlap = 250;
	for (let start = 0; start < text.length; start += size - overlap) {
		chunks.push(text.slice(start, start + size));
		if (start + size >= text.length) {
			break;
		}
	}
	return chunks;
}

function uniqueSources(sources: readonly DocumentationSource[]): DocumentationSource[] {
	const seen = new Set<string>();
	return sources.filter(source => !seen.has(source.url) && Boolean(seen.add(source.url)));
}
