// Monta a extensão "SIGO — leitor do eproc" (MV3, Edge e Chrome).
//   node tools/extensao-eproc/build.mjs              → tools/extensao-eproc/pacote/ e public/laboratorio/sigo-eproc-extensao.zip
//   node tools/extensao-eproc/build.mjs --dev DIR    → só a pasta DIR, aceitando o SIGO e o eproc em http://127.0.0.1 (testes)
// Roda no prebuild/predev, como o Conector de PC. Pasta e .zip são gerados (não vão ao Git).
import { build } from 'esbuild';
import { promises as fs } from 'node:fs';
import { crc32, deflateRawSync, deflateSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = (p) => fileURLToPath(new URL(p, import.meta.url));
const raiz = aqui('../../');
const dev = process.argv.includes('--dev');
const saida = dev ? path.resolve(process.argv[process.argv.indexOf('--dev') + 1] || '') : aqui('./pacote');
if (dev && !process.argv[process.argv.indexOf('--dev') + 1]) throw new Error('Uso: build.mjs --dev PASTA');

await fs.rm(saida, { recursive: true, force: true });
await fs.mkdir(path.join(saida, 'icones'), { recursive: true });

await build({
    entryPoints: { fundo: aqui('./fundo.mjs'), pdf: aqui('./pdf.mjs') },
    outdir: saida,
    bundle: true, format: 'esm', platform: 'browser', target: 'chrome116', minify: !dev, legalComments: 'none', logLevel: 'warning',
    define: { __DEV__: String(dev) },
    nodePaths: [path.join(raiz, 'node_modules')],
});
await fs.copyFile(path.join(raiz, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs'), path.join(saida, 'pdf.worker.min.mjs'));
for (const f of ['ponte.js', 'janela.html', 'janela.js', 'pdf.html']) await fs.copyFile(aqui(`./${f}`), path.join(saida, f));

const manifesto = JSON.parse(await fs.readFile(aqui('./manifest.json'), 'utf8'));
if (dev) {
    manifesto.content_scripts[0].matches.push('http://127.0.0.1/*');
    manifesto.host_permissions.push('http://127.0.0.1/*');
}
await fs.writeFile(path.join(saida, 'manifest.json'), JSON.stringify(manifesto, null, 2));

// ---- ícones: folha branca com três linhas sobre quadrado azul (PNG gerado aqui, sem dependência)
function png(n) {
    const px = Buffer.alloc(n * n * 4);
    const pinta = (x0, y0, x1, y1, [r, g, b]) => {
        for (let y = Math.round(y0 * n); y < Math.round(y1 * n); y++) {
            for (let x = Math.round(x0 * n); x < Math.round(x1 * n); x++) px.set([r, g, b, 255], (y * n + x) * 4);
        }
    };
    const azul = [29, 78, 216];
    pinta(0, 0, 1, 1, azul);
    pinta(0.24, 0.14, 0.76, 0.86, [255, 255, 255]);
    for (const y of [0.32, 0.47, 0.62]) pinta(0.33, y, 0.67, y + Math.max(0.07, 1 / n), azul);
    const linhas = Buffer.alloc(n * (n * 4 + 1));
    for (let y = 0; y < n; y++) px.copy(linhas, y * (n * 4 + 1) + 1, y * n * 4, (y + 1) * n * 4);
    const pedaco = (tipo, dados) => {
        const t = Buffer.concat([Buffer.from(tipo, 'latin1'), dados]);
        const c = Buffer.alloc(4); c.writeUInt32BE(crc32(t));
        const l = Buffer.alloc(4); l.writeUInt32BE(dados.length);
        return Buffer.concat([l, t, c]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(n, 0); ihdr.writeUInt32BE(n, 4); ihdr.set([8, 6, 0, 0, 0], 8);
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pedaco('IHDR', ihdr), pedaco('IDAT', deflateSync(linhas)), pedaco('IEND', Buffer.alloc(0))]);
}
for (const n of [16, 48, 128]) await fs.writeFile(path.join(saida, 'icones', `${n}.png`), png(n));

// ---- .zip para a loja e para a TI (deflate, sem dependência)
async function arquivos(dir, base = '') {
    const r = [];
    for (const e of await fs.readdir(dir, { withFileTypes: true })) {
        const rel = base ? `${base}/${e.name}` : e.name;
        if (e.isDirectory()) r.push(...await arquivos(path.join(dir, e.name), rel));
        else r.push(rel);
    }
    return r.sort();
}
function zip(entradas) {
    const locais = []; const centrais = []; let pos = 0;
    for (const { nome, dados } of entradas) {
        const n = Buffer.from(nome, 'utf8');
        const comp = deflateRawSync(dados);
        const cab = Buffer.alloc(30);
        cab.writeUInt32LE(0x04034b50, 0); cab.writeUInt16LE(20, 4); cab.writeUInt16LE(0x0800, 6); cab.writeUInt16LE(8, 8);
        cab.writeUInt16LE(0, 10); cab.writeUInt16LE(0x21, 12); cab.writeUInt32LE(crc32(dados), 14);
        cab.writeUInt32LE(comp.length, 18); cab.writeUInt32LE(dados.length, 22); cab.writeUInt16LE(n.length, 26);
        const cen = Buffer.alloc(46);
        cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cab.copy(cen, 8, 6, 30);
        cen.writeUInt32LE(pos, 42);
        locais.push(cab, n, comp); centrais.push(cen, n);
        pos += cab.length + n.length + comp.length;
    }
    const central = Buffer.concat(centrais);
    const fim = Buffer.alloc(22);
    fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(entradas.length, 8); fim.writeUInt16LE(entradas.length, 10);
    fim.writeUInt32LE(central.length, 12); fim.writeUInt32LE(pos, 16);
    return Buffer.concat([...locais, central, fim]);
}
if (!dev) {
    const lista = await arquivos(saida);
    const entradas = await Promise.all(lista.map(async (nome) => ({ nome, dados: await fs.readFile(path.join(saida, nome)) })));
    await fs.mkdir(path.join(raiz, 'public/laboratorio'), { recursive: true });
    await fs.writeFile(path.join(raiz, 'public/laboratorio/sigo-eproc-extensao.zip'), zip(entradas));
}
