import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import iconGen from 'icon-gen';

const raiz = process.cwd();

const origem = path.join(
raiz,
'anagu',
'branding',
'logo',
'anagu-ia-simbolo.svg'
);

const pastaTemporaria = path.join(
raiz,
'anagu',
'branding',
'icons',
'platform'
);

const pastaDarwin = path.join(
raiz,
'resources',
'darwin'
);

async function executar() {
console.log('Gerando ícone macOS do Anagu IA...');

await fs.access(origem);

await fs.mkdir(pastaTemporaria, {
recursive: true
});

await fs.mkdir(pastaDarwin, {
recursive: true
});

await iconGen(origem, pastaTemporaria, {
report: true,
icns: {
name: 'code',
sizes: [16, 32, 64, 128, 256, 512, 1024]
}
});

const icnsGerado = path.join(
pastaTemporaria,
'code.icns'
);

const icnsDestino = path.join(
pastaDarwin,
'code.icns'
);

await fs.access(icnsGerado);

await fs.copyFile(
icnsGerado,
icnsDestino
);

console.log(`ICNS atualizado: ${icnsDestino}`);
}

executar().catch(erro => {
console.error('');
console.error('Falha ao gerar o ICNS.');
console.error(erro);
process.exitCode = 1;
});
