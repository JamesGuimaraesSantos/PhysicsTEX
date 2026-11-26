// Gera web/vendor/ a partir do node_modules: rode `npm install && npm run construir` aqui.
// O resultado fica no repositório, então quem só usa o PhysicsTEX não precisa de Node.
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const vendor = join(aqui, '..', '..', 'web', 'vendor');
const nm = join(aqui, 'node_modules');
rmSync(vendor, { recursive: true, force: true });
mkdirSync(join(vendor, 'pdfjs'), { recursive: true });
mkdirSync(join(vendor, 'fontes'), { recursive: true });

await build({
  entryPoints: [join(aqui, 'entrada.js')],
  bundle: true, minify: true, format: 'iife', globalName: 'CM',
  target: ['safari15', 'chrome100'], outfile: join(vendor, 'codemirror.js'), legalComments: 'none',
});

// pdf.js: a versão "legacy" roda também em WebKitGTK mais antigos (Ubuntu/Debian).
for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs']) cpSync(join(nm, 'pdfjs-dist/legacy/build', f), join(vendor, 'pdfjs', f));

const fontes = [
  ['@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2', 'jetbrains-mono-400.woff2'],
  ['@fontsource/jetbrains-mono/files/jetbrains-mono-latin-ext-400-normal.woff2', 'jetbrains-mono-ext-400.woff2'],
  ['@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2', 'jetbrains-mono-700.woff2'],
  ['@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-italic.woff2', 'jetbrains-mono-400-italic.woff2'],
  ['@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'inter.woff2'],
  ['@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2', 'inter-ext.woff2'],
];
for (const [de, para] of fontes) cpSync(join(nm, de), join(vendor, 'fontes', para));

const versao = (p) => JSON.parse(readFileSync(join(nm, p, 'package.json'), 'utf8')).version;
const licencas = [
  `CodeMirror ${versao('@codemirror/view')} — MIT — https://codemirror.net`,
  `pdf.js (pdfjs-dist ${versao('pdfjs-dist')}) — Apache-2.0 — https://mozilla.github.io/pdf.js`,
  `JetBrains Mono ${versao('@fontsource/jetbrains-mono')} — SIL Open Font License 1.1`,
  `Inter ${versao('@fontsource-variable/inter')} — SIL Open Font License 1.1`,
];
writeFileSync(join(vendor, 'LICENCAS.txt'), 'Bibliotecas de terceiros incluídas em web/vendor:\n\n' + licencas.join('\n') + '\n');
console.log('web/vendor pronto:\n' + licencas.join('\n'));
