import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import sharp from 'sharp';
import toIco from 'to-ico';

const raizProjeto = process.cwd();

const origemSvg = path.join(
raizProjeto,
'anagu',
'branding',
'logo',
'anagu-ia-simbolo.svg'
);

const pastaGerados = path.join(
raizProjeto,
'anagu',
'branding',
'icons',
'generated'
);

const pastaWindows = path.join(raizProjeto, 'resources', 'win32');
const pastaLinux = path.join(raizProjeto, 'resources', 'linux');
const pastaServer = path.join(raizProjeto, 'resources', 'server');

const tamanhos = [
16,
24,
32,
48,
64,
70,
128,
150,
192,
256,
512
];

async function garantirPasta(pasta) {
await fs.mkdir(pasta, { recursive: true });
}

async function gerarPng(tamanho) {
const destino = path.join(
pastaGerados,
`anagu-ia-${tamanho}x${tamanho}.png`
);

await sharp(origemSvg, {
density: 1024
})
.resize(tamanho, tamanho, {
fit: 'contain'
})
.png()
.toFile(destino);

console.log(`PNG gerado: ${destino}`);

return destino;
}

async function copiarArquivo(origem, destino) {
await fs.copyFile(origem, destino);
console.log(`Arquivo atualizado: ${destino}`);
}

async function gerarIco(arquivosPng, destino) {
const buffers = await Promise.all(
arquivosPng.map(arquivo => fs.readFile(arquivo))
);

const ico = await toIco(buffers);

await fs.writeFile(destino, ico);

console.log(`ICO gerado: ${destino}`);
}

async function executar() {
console.log('Gerando ícones do Anagu IA...');

await fs.access(origemSvg);

await garantirPasta(pastaGerados);
await garantirPasta(pastaWindows);
await garantirPasta(pastaLinux);
await garantirPasta(pastaServer);

const pngs = new Map();

for (const tamanho of tamanhos) {
const arquivo = await gerarPng(tamanho);
pngs.set(tamanho, arquivo);
}

await copiarArquivo(
pngs.get(70),
path.join(pastaWindows, 'code_70x70.png')
);

await copiarArquivo(
pngs.get(150),
path.join(pastaWindows, 'code_150x150.png')
);

await copiarArquivo(
pngs.get(512),
path.join(pastaLinux, 'code.png')
);

await copiarArquivo(
pngs.get(192),
path.join(pastaServer, 'code-192.png')
);

await copiarArquivo(
pngs.get(512),
path.join(pastaServer, 'code-512.png')
);

const pngsWindows = [
pngs.get(16),
pngs.get(24),
pngs.get(32),
pngs.get(48),
pngs.get(64),
pngs.get(128),
pngs.get(256)
];

await gerarIco(
pngsWindows,
path.join(pastaWindows, 'code.ico')
);

await gerarIco(
[
pngs.get(16),
pngs.get(32),
pngs.get(48),
pngs.get(64)
],
path.join(pastaServer, 'favicon.ico')
);

console.log('');
console.log('Ícones do Anagu IA gerados com sucesso.');
}

executar().catch(erro => {
console.error('');
console.error('Falha ao gerar os ícones do Anagu IA.');
console.error(erro);
process.exitCode = 1;
});
