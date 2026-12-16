// Conector de PC do Laboratório do SIGO (docs/LABORATORIO.md 6.17 e 6.46; instalação em tools/conector-pc/README.md).
// Fonte: tools/conector-pc/conector.mjs. O build.mjs empacota este arquivo com o extrator de texto do
// servidor em public/laboratorio/conector-pc.mjs (um arquivo só, sem dependências; Node.js 18 ou mais novo).
// O conector PUXA comandos do SIGO por HTTPS (nada entra no computador por fora) e só mexe nas pastas
// que a própria pessoa autorizou aqui.
//
//   node conector-pc.mjs parear CODIGO --servidor URL [--nome "PC da sala"] [--proxy URL|nenhum]
//   node conector-pc.mjs pastas                    (lista as autorizadas)
//   node conector-pc.mjs pastas adicionar CAMINHO  (a primeira é a pasta principal)
//   node conector-pc.mjs pastas remover CAMINHO
//   node conector-pc.mjs [rodar] [--intervalo 10] [--intervalo-acervo 15] [--uma-vez]
//   node conector-pc.mjs acervo                    (varre agora as pastas da rede que o SIGO deu a este computador)
//   node conector-pc.mjs navegador [CAMINHO]       (Edge/Chrome usado na leitura do eproc; sem caminho, mostra o atual)
//   --config ARQUIVO troca o arquivo de configuração (padrão: ~/.sigo-conector/config.json)

import { spawn } from 'node:child_process';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { promises as fs, constants } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { extrair, mimeDoNome } from './extrair.ts';
import { ocr } from './ocr.mjs';
import { NavegadorConector, lerFilaTribunal, acharNavegador } from './tribunal.mjs';
import { atenderSim } from './sim.mjs';

const VERSAO = '1.10.1';
const args = process.argv.slice(2);
const opcao = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const posicionais = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--') && !['--uma-vez'].includes(args[i - 1])));
const ARQ = path.resolve(opcao('config') || path.join(os.homedir(), '.sigo-conector', 'config.json'));
const MAX_LER = 1024 * 1024;
const MAX_SAIDA = 45_000;

// Caminhos e arquivos que o conector nunca toca, mesmo dentro de uma pasta autorizada.
const PROIBIDOS = [/^\/(etc|bin|sbin|usr|boot|dev|proc|sys|var|root)(\/|$)/i, /^[a-z]:\\(windows|program files|program files \(x86\)|programdata)(\\|$)/i];
/** Organizar com IA (6.57): subpasta da raiz para onde vão os descartados; o acervo não a lê. */
const DESCARTE = '_Descartados SIGO';
const PARTES_PROIBIDAS =new Set(['.ssh', '.gnupg', '.aws', '.azure', '.kube', '.git', '.sigo-conector', 'appdata']);
const SENSIVEIS = [/^\.env(\..*)?$/i, /\.(pem|key|p12|pfx|kdbx|keystore|jks|ovpn)$/i, /^id_(rsa|dsa|ecdsa|ed25519)/i, /^(credentials|secrets?)(\..*)?$/i, /^\.(npmrc|netrc|pgpass)$/i];

const log = (...m) => console.log(new Date().toLocaleString('pt-BR'), ...m);
const lerConfig = async () => { try { return JSON.parse(await fs.readFile(ARQ, 'utf8')); } catch { return { pastas: [] }; } };
const salvarConfig = async (c) => {
    await fs.mkdir(path.dirname(ARQ), { recursive: true, mode: 0o700 });
    await fs.writeFile(ARQ, JSON.stringify(c, null, 2), { mode: 0o600 });
};

// Rede com proxy que pede login (ex.: McAfee Web Gateway, erro 407): o Node não faz o login do Windows no proxy,
// então a chamada vai pelo curl do sistema, que entra no proxy com a conta já logada (NTLM/Kerberos, "-U :").
// O instalador do Windows descobre o proxy do sistema e o grava aqui (--proxy no parear).
function viaCurl(cfg, corpo, espera) {
    return new Promise((ok, erro) => {
        const p = spawn(process.platform === 'win32' ? 'curl.exe' : 'curl', ['-sS', '--proxy', cfg.proxy, '--proxy-anyauth', '--proxy-user', ':',
            '--max-time', String(Math.ceil(espera / 1000)), '-X', 'POST', '-H', 'Content-Type: application/json', '--data-binary', '@-',
            '-w', '\n%{http_code}', cfg.servidor], { windowsHide: true });
        const saida = []; let errTxt = '';
        p.stdout.on('data', (d) => saida.push(d));
        p.stderr.on('data', (d) => { errTxt += d; });
        p.on('error', (e) => erro(new Error(`Não deu para usar o curl do sistema com o proxy: ${e.message}`)));
        p.on('close', (c) => {
            if (c) return erro(new Error(`Proxy da rede (${cfg.proxy}): ${errTxt.trim() || `curl saiu com ${c}`}`));
            const t = Buffer.concat(saida).toString('utf8'); const i = t.lastIndexOf('\n');
            ok({ status: Number(t.slice(i + 1)), texto: t.slice(0, i) });
        });
        p.stdin.end(corpo);
    });
}

async function chamar(cfg, data, espera = 60_000) {
    const corpo = JSON.stringify({ data });
    let status; let texto;
    if (cfg.proxy) ({ status, texto } = await viaCurl(cfg, corpo, espera));
    else {
        const r = await fetch(cfg.servidor, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corpo, signal: AbortSignal.timeout(espera) });
        status = r.status; texto = await r.text().catch(() => '');
    }
    let j = {}; try { j = JSON.parse(texto); } catch { /* resposta sem JSON */ }
    if (status < 200 || status > 299 || j.error) throw new Error(j.error?.message || `O SIGO respondeu ${status}.`);
    return j.result;
}

// ---------------------------------------------------------------- travas de caminho

/** Caminho real dentro de uma pasta autorizada (ou erro). Relativo = a partir da pasta principal. */
async function seguro(cfg, alvo, { existe = true } = {}) {
    if (!cfg.pastas?.length) throw new Error('Nenhuma pasta autorizada neste computador (use: node conector-pc.mjs pastas adicionar CAMINHO).');
    if (/(^|[\\/])\.\.([\\/]|$)/.test(alvo)) throw new Error(`Caminho com ".." não é aceito: ${alvo}`);
    const bruto = path.resolve(cfg.pastas[0], alvo);
    // O real resolve atalhos (links simbólicos) — um atalho para fora da pasta é recusado.
    const real = existe ? await fs.realpath(bruto).catch(() => { throw new Error(`Não existe: ${alvo}`); })
        : path.join(await fs.realpath(path.dirname(bruto)).catch(() => { throw new Error(`A pasta de ${alvo} não existe.`); }), path.basename(bruto));
    const raizes = await Promise.all(cfg.pastas.map((p) => fs.realpath(p).catch(() => null)));
    const dentro = raizes.some((r) => r && (real === r || real.startsWith(r + path.sep)));
    if (!dentro) throw new Error(`Fora das pastas autorizadas: ${alvo}`);
    if (PROIBIDOS.some((x) => x.test(real)) || real.split(/[\\/]/).some((p) => PARTES_PROIBIDAS.has(p.toLowerCase()))) throw new Error(`Caminho protegido: ${alvo}`);
    if (SENSIVEIS.some((x) => x.test(path.basename(real)))) throw new Error(`Arquivo sensível (chaves, senhas, .env): não mexo em ${path.basename(real)}.`);
    return real;
}
const relativo = (cfg, real) => path.relative(cfg.pastas[0], real) || '.';
const naoExiste = async (p) => { try { await fs.access(p, constants.F_OK); return false; } catch { return true; } };

// ---------------------------------------------------------------- passos

async function executar(cfg, cmd) {
    const saida = [];
    const desfazer = [];
    const vars = {};
    const preencher = (t) => String(t || '').replace(/\{\{\s*([a-z][a-z0-9_]*)\s*\}\}/gi, (_, k) => vars[k] ?? '');
    const host = (u) => new URL(u).hostname.toLowerCase();
    const permitido = (h) => cmd.dominios.some((d) => (d.startsWith('*.') ? h.endsWith(d.slice(1)) : h === d || h.endsWith(`.${d}`)));
    for (const p of cmd.passos) {
        if (p.tipo === 'listar') {
            const real = await seguro(cfg, p.pasta);
            const itens = (await fs.readdir(real, { withFileTypes: true })).slice(0, 500);
            const linhas = await Promise.all(itens.map(async (d) => {
                if (d.isDirectory()) return `- ${d.name}/`;
                const st = await fs.stat(path.join(real, d.name)).catch(() => null);
                return `- ${d.name}${st ? ` (${Math.ceil(st.size / 1024)} kB, ${st.mtime.toLocaleDateString('pt-BR')})` : ''}`;
            }));
            saida.push(`## Pasta ${relativo(cfg, real)}\n${linhas.join('\n') || '(vazia)'}`);
        } else if (p.tipo === 'ler') {
            const real = await seguro(cfg, p.arquivo);
            const st = await fs.stat(real);
            if (st.size > MAX_LER) throw new Error(`${p.arquivo} tem mais de 1 MB: não leio.`);
            const buf = await fs.readFile(real);
            if (buf.includes(0)) throw new Error(`${p.arquivo} não é texto (só arquivos de texto são lidos).`);
            saida.push(`## Arquivo ${relativo(cfg, real)}\n${buf.toString('utf8')}`);
        } else if (p.tipo === 'criar_pasta') {
            const real = await seguro(cfg, p.pasta, { existe: false });
            if (!(await naoExiste(real))) { saida.push(`Pasta já existia: ${relativo(cfg, real)}`); continue; }
            await fs.mkdir(real);
            saida.push(`Pasta criada: ${relativo(cfg, real)}`);
        } else if (p.tipo === 'mover') {
            const de = await seguro(cfg, p.de);
            let para = await seguro(cfg, p.para, { existe: false });
            if ((await fs.stat(para).catch(() => null))?.isDirectory()) para = path.join(para, path.basename(de));
            para = await seguro(cfg, path.relative(cfg.pastas[0], para), { existe: false });
            if (!(await naoExiste(para))) throw new Error(`Já existe ${relativo(cfg, para)}: não sobrescrevo.`);
            await fs.rename(de, para);
            desfazer.unshift({ tipo: 'mover', de: relativo(cfg, para), para: relativo(cfg, path.dirname(de)) });
            saida.push(`Movido: ${relativo(cfg, de)} → ${relativo(cfg, para)}`);
        } else if (p.tipo === 'renomear') {
            const de = await seguro(cfg, p.arquivo);
            const para = await seguro(cfg, path.relative(cfg.pastas[0], path.join(path.dirname(de), p.novo_nome)), { existe: false });
            if (!(await naoExiste(para))) throw new Error(`Já existe ${relativo(cfg, para)}: não sobrescrevo.`);
            await fs.rename(de, para);
            desfazer.unshift({ tipo: 'renomear', arquivo: relativo(cfg, para), novo_nome: path.basename(de) });
            saida.push(`Renomeado: ${relativo(cfg, de)} → ${path.basename(para)}`);
        } else if (p.tipo === 'abrir') {
            let url = preencher(p.url);
            const campos = Object.entries(p.campos || {}).map(([k, v]) => [k, preencher(v)]);
            if (p.metodo !== 'POST' && campos.length) url += `${url.includes('?') ? '&' : '?'}${new URLSearchParams(campos)}`;
            if (!permitido(host(url))) throw new Error(`Domínio fora da lista do script: ${host(url)}`);
            let r = await fetch(url, { method: p.metodo === 'POST' ? 'POST' : 'GET', redirect: 'manual', signal: AbortSignal.timeout(15_000),
                ...(p.metodo === 'POST' ? { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(campos).toString() } : {}) });
            for (let i = 0; i < 3 && r.status >= 300 && r.status < 400 && r.headers.get('location'); i++) {
                const prox = new URL(r.headers.get('location'), url).toString();
                if (!permitido(host(prox))) throw new Error(`Redirecionado para fora da lista: ${host(prox)}`);
                r = await fetch(prox, { redirect: 'manual', signal: AbortSignal.timeout(15_000) });
            }
            if (r.status >= 400) throw new Error(`${host(url)} respondeu com erro ${r.status}.`);
            const corpo = (await r.text()).slice(0, 2 * 1024 * 1024);
            vars[p.guardar_em || 'pagina'] = /html/i.test(r.headers.get('content-type') || '')
                ? corpo.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim() : corpo;
        } else if (p.tipo === 'extrair') {
            const texto = vars[p.de || 'pagina'] || '';
            const i = texto.toLowerCase().indexOf(preencher(p.inicio).toLowerCase());
            const ini = i < 0 ? -1 : i + preencher(p.inicio).length;
            const f = ini >= 0 && p.fim ? texto.toLowerCase().indexOf(preencher(p.fim).toLowerCase(), ini) : -1;
            vars[p.guardar_em || 'trecho'] = ini < 0 ? '' : texto.slice(ini, f >= 0 ? f : ini + 2000).trim();
        } else if (p.tipo === 'resultado') {
            saida.push(preencher(p.texto));
        } else throw new Error(`Passo desconhecido: ${p.tipo} (atualize o conector).`);
    }
    if (!saida.length && (vars.trecho || vars.pagina)) saida.push(vars.trecho || vars.pagina);
    return { saida: saida.join('\n\n').slice(0, MAX_SAIDA), desfazer };
}

// ---------------------------------------------------------------- ciclo

function assinaturaOk(cfg, c) {
    const chave = createHash('sha256').update(cfg.token).digest('hex');
    const esperada = createHmac('sha256', chave).update(JSON.stringify({ id: c.id, passos: c.passos, dominios: c.dominios, expira_em: c.expira_em })).digest('hex');
    return typeof c.assinatura === 'string' && c.assinatura.length === esperada.length && timingSafeEqual(Buffer.from(c.assinatura), Buffer.from(esperada));
}

// ---------------------------------------------------------------- pastas da rede no acervo (6.46)
// O SIGO diz quais pastas este computador lê. O conector varre, extrai o texto AQUI (o original nunca
// sai da rede) e manda só texto e metadados, em lotes. O que já foi mandado fica num arquivo ao lado
// da configuração (acervo-ID.json); sem ele (ou se o SIGO limpou a pasta), a lista vem do SIGO.

const MAX_EXTRAIR = 100 * 1024 * 1024;
const LOTE_ITENS = 40;
const LOTE_BYTES = 4 * 1024 * 1024;
const IGNORAR = /^(~\$|\.|thumbs\.db$|desktop\.ini$)/i;
const arqAcervo = (id) => path.join(path.dirname(ARQ), `acervo-${id}.json`);
const doDisp = (cfg, x) => ({ dispositivo: cfg.dispositivo, token: cfg.token, ...x });

/** Arquivos aceitos pelo acervo dentro da pasta (sem atalhos, ocultos, temporários do Office nem arquivos sensíveis). */
async function varrer(raiz) {
    const achados = new Map();
    const pilha = [''];
    while (pilha.length) {
        const rel = pilha.pop();
        const itens = await fs.readdir(path.join(raiz, rel), { withFileTypes: true }).catch(() => []);
        for (const d of itens) {
            if (IGNORAR.test(d.name) || d.isSymbolicLink()) continue;
            const r = rel ? `${rel}/${d.name}` : d.name;
            if (d.isDirectory()) { if (!PARTES_PROIBIDAS.has(d.name.toLowerCase()) && r !== DESCARTE) pilha.push(r); continue; }
            if (!d.isFile() || !mimeDoNome(d.name) || SENSIVEIS.some((x) => x.test(d.name))) continue;
            const st = await fs.stat(path.join(raiz, r)).catch(() => null);
            if (st) achados.set(r, { ass: `${st.size}:${Math.floor(st.mtimeMs)}`, tamanho: st.size, modificado: Math.floor(st.mtimeMs) });
        }
    }
    return achados;
}

/** Caminho real da pasta da rede, conferido que está dentro de uma pasta autorizada neste computador. */
async function raizAutorizada(cfg, caminho) {
    const real = await fs.realpath(caminho).catch(() => { throw new Error(`Pasta inacessível neste computador: ${caminho}`); });
    const raizes = await Promise.all((cfg.pastas || []).map((p) => fs.realpath(p).catch(() => null)));
    if (!raizes.some((r) => r && (real === r || real.startsWith(r + path.sep)))) {
        throw new Error(`Autorize a pasta neste computador: menu Iniciar › SIGO › "Conector do SIGO - autorizar pasta" (ou: node conector-pc.mjs pastas adicionar "${caminho}")`);
    }
    return real;
}

async function sincronizarPasta(cfg, pasta) {
    const real = await raizAutorizada(cfg, pasta.caminho);
    let cache = await fs.readFile(arqAcervo(pasta.id), 'utf8').then(JSON.parse).catch(() => null);
    if (!cache || cache.geracao !== pasta.geracao) {
        cache = { geracao: pasta.geracao, itens: {} };
        for (let apos = null; ;) {
            const r = await chamar(cfg, doDisp(cfg, { action: 'acervo_conhecidos', pasta: pasta.id, apos }));
            r.itens.forEach((x) => { cache.itens[x.rel] = x.ass; });
            if (!(apos = r.proximo)) break;
        }
    }
    const guardar = () => fs.writeFile(arqAcervo(pasta.id), JSON.stringify(cache), { mode: 0o600 });
    const atuais = await varrer(real);
    const mudados = [...atuais].filter(([rel, a]) => cache.itens[rel] !== a.ass);
    const removidos = Object.keys(cache.itens).filter((rel) => !atuais.has(rel));
    log(`Pasta "${pasta.nome}": ${atuais.size} arquivo(s), ${mudados.length} novo(s) ou mudado(s), ${removidos.length} removido(s).`);
    let lote = []; let bytes = 0; let enviados = 0; let semTexto = 0; let comOcr = 0; let semLeitor = false;
    const despachar = async () => {
        if (!lote.length) return;
        const r = await chamar(cfg, doDisp(cfg, { action: 'acervo_enviar', pasta: pasta.id, itens: lote }), 300_000);
        r.gravados.forEach((rel) => { cache.itens[rel] = atuais.get(rel).ass; });
        r.recusados.forEach((x) => log(`Recusado: ${x.rel}: ${x.erro}`));
        enviados += r.gravados.length;
        await guardar();
        lote = []; bytes = 0;
    };
    for (const [rel, a] of mudados) {
        let texto = null; let aviso = null;
        if (a.tamanho > MAX_EXTRAIR) aviso = 'Arquivo grande demais para extrair o texto (mais de 100 MB): entra só pelo nome.';
        else {
            try { texto = await extrair(await fs.readFile(path.join(real, rel)), rel); } catch (e) { aviso = `O computador não conseguiu extrair o texto: ${e.message}`.slice(0, 300); }
        }
        // OCR local (6.77): só se a pasta pede e o arquivo é imagem ou PDF sem texto. O que o leitor não resolve entra só pelo nome.
        let lido = null;
        if (!texto && pasta.ocr && a.tamanho <= MAX_EXTRAIR && /^(image\/|application\/pdf$)/.test(mimeDoNome(rel))) {
            const r = await ocr(path.join(real, rel));
            if (r.texto) { texto = r.texto; aviso = null; lido = { motor: r.motor, paginas: r.texto.paginas.length }; comOcr++; }
            else if (r.motor) { lido = { motor: r.motor, falhou: true }; aviso = r.erro; }
            else if (!semLeitor) { semLeitor = true; log(`Pasta "${pasta.nome}": ${r.erro}`); }
        }
        if (!texto) semTexto++;
        const item = { rel, ass: a.ass, tamanho: a.tamanho, modificado: a.modificado, texto, aviso, ...(lido ? { ocr: lido } : {}) };
        const n = JSON.stringify(item).length;
        if (lote.length && (lote.length >= LOTE_ITENS || bytes + n > LOTE_BYTES)) await despachar();
        lote.push(item); bytes += n;
    }
    await despachar();
    for (let i = 0; i < removidos.length; i += 500) {
        const parte = removidos.slice(i, i + 500);
        await chamar(cfg, doDisp(cfg, { action: 'acervo_remover', pasta: pasta.id, rels: parte }));
        parte.forEach((rel) => delete cache.itens[rel]);
        await guardar();
    }
    await guardar();
    await chamar(cfg, doDisp(cfg, { action: 'acervo_fim', pasta: pasta.id, arquivos: atuais.size, enviados, removidos: removidos.length, sem_texto: semTexto, ocr: comOcr, ocr_sem_leitor: semLeitor }));
}

// "Buscar o original" (6.47): alguém que vê o item pediu o arquivo; ele vai ao SIGO e fica lá por 24 horas.
const MAX_ORIGINAL = 20 * 1024 * 1024;
async function mandarOriginais(cfg) {
    const { originais } = await chamar(cfg, doDisp(cfg, { action: 'acervo_originais' }));
    for (const o of originais) {
        let res;
        try {
            const raiz = await raizAutorizada(cfg, o.caminho);
            if (o.rel.split('/').some((p) => !p || p === '..' || p === '.')) throw new Error('Caminho inválido.');
            const real = await fs.realpath(path.join(raiz, o.rel));
            if (!real.startsWith(raiz + path.sep) || SENSIVEIS.some((x) => x.test(path.basename(real)))) throw new Error('Arquivo fora da pasta ou protegido.');
            const st = await fs.stat(real);
            if (st.size > MAX_ORIGINAL) throw new Error('Arquivo grande demais para buscar pelo SIGO (mais de 20 MB).');
            res = { base64: (await fs.readFile(real)).toString('base64') };
            log(`Original mandado ao SIGO: ${o.rel}`);
        } catch (e) { res = { erro: e.code === 'ENOENT' ? 'O arquivo não está mais na pasta.' : e.message }; log(`Original não mandado (${o.rel}): ${res.erro}`); }
        await chamar(cfg, doDisp(cfg, { action: 'acervo_original', id: o.id, ...res }), 300_000).catch((e) => log('Original:', e.message));
    }
}

// "Entrada SIGO" (6.50): o que alguém enviou pelo acervo para esta pasta é gravado na subpasta Entrada SIGO.
// Só cria arquivo novo (nunca sobrescreve nem apaga), só tipos do acervo, conferido pelo SHA-256; depois a varredura o lê.
async function gravarEntradas(cfg) {
    const { entradas } = await chamar(cfg, doDisp(cfg, { action: 'acervo_entradas' }));
    for (const e of entradas) {
        let res;
        try {
            const raiz = await raizAutorizada(cfg, e.caminho);
            const nome = path.basename(String(e.nome));
            if (nome !== e.nome || IGNORAR.test(nome) || !mimeDoNome(nome) || SENSIVEIS.some((x) => x.test(nome))) throw new Error('Nome de arquivo não aceito.');
            const dir = path.join(raiz, e.subpasta);
            await fs.mkdir(dir, { recursive: true });
            const igual = (a, b) => (process.platform === 'linux' ? a === b : a.toLowerCase() === b.toLowerCase());
            if (!igual(await fs.realpath(dir), dir)) throw new Error('A subpasta de entrada aponta para fora da pasta.');
            const partes = [];
            for (let i = 0; i < e.partes; i++) partes.push(Buffer.from((await chamar(cfg, doDisp(cfg, { action: 'acervo_entrada', id: e.id, parte: i }), 300_000)).base64, 'base64'));
            const buf = Buffer.concat(partes);
            if (createHash('sha256').update(buf).digest('hex') !== e.sha256) throw new Error('O arquivo chegou incompleto: tente de novo.');
            const ext = path.extname(nome); const base = nome.slice(0, nome.length - ext.length);
            for (let n = 1; ; n++) {
                const alvo = n === 1 ? nome : `${base} (${n})${ext}`;
                try { await fs.writeFile(path.join(dir, alvo), buf, { flag: 'wx' }); res = { rel: `${e.subpasta}/${alvo}` }; break; } catch (x) { if (x.code !== 'EEXIST' || n > 99) throw x; }
            }
            log(`Gravado na pasta: ${res.rel}`);
        } catch (x) { res = { erro: x.message }; log(`Não gravado (${e.nome}): ${x.message}`); }
        await chamar(cfg, doDisp(cfg, { action: 'acervo_entrada_fim', id: e.id, ...res })).catch((x) => log('Entrada:', x.message));
    }
}

// "Organizar com IA" (6.55): quem cura revisou a proposta no SIGO; aqui o arquivo é MOVIDO dentro da mesma pasta.
// Nunca sobrescreve (o nome ocupado ganha " (2)"), nunca apaga, não sai da pasta; a lista local acompanha o nome novo.
async function moverOrganizados(cfg) {
    const { movimentos } = await chamar(cfg, doDisp(cfg, { action: 'acervo_movimentos' }));
    const caches = new Map();
    for (const m of movimentos) {
        let res;
        try {
            const raiz = await raizAutorizada(cfg, m.caminho);
            const ok = (rel) => typeof rel === 'string' && rel.split('/').every((p) => p && p !== '..' && p !== '.' && !/[\\:*?"<>|\u0000-\u001f]/.test(p));
            if (!ok(m.de) || !ok(m.para) || !mimeDoNome(m.para) || SENSIVEIS.some((x) => x.test(path.basename(m.para)))) throw new Error('Caminho inválido.');
            const origem = await fs.realpath(path.join(raiz, m.de)).catch(() => { throw new Error('O arquivo não está mais na pasta.'); });
            if (!origem.startsWith(raiz + path.sep)) throw new Error('Arquivo fora da pasta.');
            const dir = path.join(raiz, path.dirname(m.para));
            await fs.mkdir(dir, { recursive: true });
            const dirReal = await fs.realpath(dir);
            if (dirReal !== raiz && !dirReal.startsWith(raiz + path.sep)) throw new Error('O destino aponta para fora da pasta.');
            const nome = path.basename(m.para); const ext = path.extname(nome); const base = nome.slice(0, nome.length - ext.length);
            for (let n = 1; ; n++) {
                if (n > 99) throw new Error('Nomes ocupados demais no destino.');
                const alvo = n === 1 ? nome : `${base} (${n})${ext}`;
                if (await fs.lstat(path.join(dirReal, alvo)).then(() => true, () => false)) continue;
                await fs.rename(origem, path.join(dirReal, alvo));
                res = { rel: path.posix.join(path.posix.dirname(m.para), alvo) };
                break;
            }
            if (!caches.has(m.pasta)) caches.set(m.pasta, await fs.readFile(arqAcervo(m.pasta), 'utf8').then(JSON.parse).catch(() => null));
            const cache = caches.get(m.pasta);
            // Descartado (6.57): sai da lista local, porque a subpasta de descartados não é lida.
            if (cache?.itens?.[m.de] !== undefined) { if (!res.rel.startsWith(`${DESCARTE}/`)) cache.itens[res.rel] = cache.itens[m.de]; delete cache.itens[m.de]; }
            log(`Movido: ${m.de} -> ${res.rel}`);
        } catch (x) { res = { erro: x.message }; log(`Não movido (${m.de}): ${x.message}`); }
        await chamar(cfg, doDisp(cfg, { action: 'acervo_movido', id: m.id, ...res })).catch((x) => log('Organizar:', x.message));
    }
    for (const [id, cache] of caches) if (cache) await fs.writeFile(arqAcervo(id), JSON.stringify(cache), { mode: 0o600 });
}

async function sincronizarAcervo(cfg) {
    await gravarEntradas(cfg).catch((e) => log('Entrada SIGO:', e.message));
    await moverOrganizados(cfg).catch((e) => log('Organizar:', e.message));
    const { pastas } = await chamar(cfg, doDisp(cfg, { action: 'acervo_pastas' }));
    for (const pasta of pastas) {
        try { await sincronizarPasta(cfg, pasta); } catch (e) {
            log(`Pasta "${pasta.nome}": ${e.message}`);
            await chamar(cfg, doDisp(cfg, { action: 'acervo_fim', pasta: pasta.id, erro: e.message })).catch(() => undefined);
        }
    }
}

async function rodada(cfg) {
    const r = await chamar(cfg, { action: 'buscar', dispositivo: cfg.dispositivo, token: cfg.token, versao: VERSAO });
    if (r.pausa) { log('Em pausa:', r.pausa); return r; }
    for (const c of r.comandos) {
        let res;
        if (!assinaturaOk(cfg, c)) res = { ok: false, erro: 'Assinatura do comando não confere: recusado.' };
        else if (c.expira_em < Date.now()) res = { ok: false, erro: 'Comando vencido: recusado.' };
        else {
            log(`Executando "${c.script_nome}" (${c.passos.length} passo(s))…`);
            try { res = { ok: true, ...(await executar(cfg, c)) }; } catch (e) { res = { ok: false, erro: e.message }; }
        }
        log(res.ok ? 'Concluído.' : `Falhou: ${res.erro}`);
        await chamar(cfg, { action: 'resultado', dispositivo: cfg.dispositivo, token: cfg.token, comando: c.id, ok: res.ok, saida: res.saida || '', erro: res.erro || '', desfazer: res.desfazer || [] });
    }
    return r;
}

async function principal() {
    const [cmd = 'rodar', sub, alvo] = posicionais;
    const cfg = await lerConfig();
    if (cmd === 'parear') {
        const servidor = opcao('servidor') || cfg.servidor;
        if (!sub || !servidor) throw new Error('Use: node conector-pc.mjs parear CODIGO --servidor URL (os dois aparecem em Meus computadores).');
        const px = opcao('proxy');
        const proxy = px === undefined ? cfg.proxy : (/^https?:\/\/[^\s"']+$/i.test(px) ? px : undefined);
        const r = await chamar({ servidor, proxy }, { action: 'parear', codigo: sub, nome: opcao('nome') || os.hostname(), sistema: `${os.type()} ${os.release()}`, versao: VERSAO });
        await salvarConfig({ ...cfg, servidor, proxy, dispositivo: r.dispositivo, token: r.token, nome: r.nome });
        log(`Pareado como "${r.nome}". Agora autorize as pastas (node conector-pc.mjs pastas adicionar CAMINHO) e rode: node conector-pc.mjs`);
        return;
    }
    if (cmd === 'pastas') {
        // Pastas da rede que o SIGO deu a este computador e ainda não foram autorizadas aqui (o instalador pergunta uma a uma).
        if (sub === 'pedidas') {
            if (!cfg.token) return;
            const r = await chamar(cfg, { action: 'acervo_pastas', dispositivo: cfg.dispositivo, token: cfg.token });
            const raizes = await Promise.all((cfg.pastas || []).map((p) => fs.realpath(p).catch(() => null)));
            for (const p of r?.pastas || []) {
                const real = await fs.realpath(p.caminho).catch(() => p.caminho);
                if (!raizes.some((x) => x && (real === x || real.startsWith(x + path.sep)))) console.log(p.caminho);
            }
            return;
        }
        if (sub === 'adicionar' || sub === 'remover') {
            const real = await fs.realpath(path.resolve(alvo || '')).catch(() => null);
            if (!real || !(await fs.stat(real)).isDirectory()) throw new Error(`Pasta não encontrada: ${alvo}`);
            if (PROIBIDOS.some((x) => x.test(real)) || real === path.parse(real).root || real === os.homedir()) throw new Error('Essa pasta é ampla ou protegida demais: autorize uma pasta de trabalho específica.');
            cfg.pastas = sub === 'adicionar' ? [...new Set([...(cfg.pastas || []), real])] : (cfg.pastas || []).filter((p) => p !== real);
            await salvarConfig(cfg);
        }
        console.log(cfg.pastas?.length ? cfg.pastas.map((p, i) => `${i ? '  ' : '* '}${p}`).join('\n') : 'Nenhuma pasta autorizada.');
        return;
    }
    if (cmd === 'navegador') {
        // Fechamento do mês (eproc): Edge ou Chrome usado, num perfil próprio do conector.
        if (sub) {
            const real = await fs.realpath(path.resolve(sub)).catch(() => null);
            if (!real || !(await fs.stat(real)).isFile()) throw new Error(`Programa não encontrado: ${sub}`);
            cfg.navegador = real;
            await salvarConfig(cfg);
        }
        console.log(await acharNavegador(cfg).catch((e) => e.message));
        return;
    }
    if (cmd !== 'rodar' && cmd !== 'acervo') throw new Error(`Comando desconhecido: ${cmd}`);
    if (!cfg.token) throw new Error('Este computador ainda não foi pareado (node conector-pc.mjs parear CODIGO --servidor URL).');
    if (cmd === 'acervo') { await sincronizarAcervo(cfg); return mandarOriginais(cfg); }
    const intervalo = Math.max(5, Number(opcao('intervalo')) || 10) * 1000;
    const intervaloAcervo = Math.max(1, Number(opcao('intervalo-acervo')) || 15) * 60_000;
    log(`Conector de PC ${VERSAO} ligado como "${cfg.nome}". Pastas: ${(cfg.pastas || []).join(', ') || 'nenhuma'}. Ctrl+C para parar.`);
    // A varredura do acervo roda ao lado dos comandos (não os atrasa): ao ligar, a cada intervalo e quando o SIGO pede.
    let ultimoAcervo = 0; let pedidoVisto = 0; let varrendo = null; let originalVisto = 0; let mandando = null;
    // Fechamento do mês pelo eproc (tribunal.mjs): roda ao lado, um júri por vez.
    const nav = new NavegadorConector(cfg, path.dirname(ARQ), log); const estadoTribunal = {}; let lendo = null;
    // Entrada do SIM (sim.mjs): pedidos da tela, atendidos na mesma janela do navegador do conector.
    let atendendoSim = null;
    for (;;) {
        try {
            // Pasta autorizada depois de ligar (instalador, "Autorizar pasta") vale sem reiniciar.
            cfg.pastas = (await lerConfig()).pastas || [];
            const r = await rodada(cfg);
            const pedido = Number(r?.acervo_pedido_em) || 0;
            const original = Number(r?.original_pedido_em) || 0;
            if (!r?.pausa && !mandando && original > originalVisto) {
                originalVisto = original;
                mandando = mandarOriginais(cfg).catch((e) => log('Original:', e.message)).finally(() => { mandando = null; });
            }
            if (!r?.pausa && !lendo && r?.tribunal?.length) {
                lendo = lerFilaTribunal({ cfg, chamar, doDisp, execucoes: r.tribunal, nav, log, estado: estadoTribunal })
                    .catch((e) => log('Fechamento do mês:', e.message)).finally(() => { lendo = null; });
            }
            if (!r?.pausa && !atendendoSim && r?.sim?.length) {
                atendendoSim = atenderSim({ cfg, chamar, doDisp, pedidos: r.sim, nav, log })
                    .catch((e) => log('Entrada do SIM:', e.message)).finally(() => { atendendoSim = null; });
            }
            if (!r?.pausa && !varrendo && (Date.now() - ultimoAcervo >= intervaloAcervo || pedido > pedidoVisto)) {
                ultimoAcervo = Date.now(); pedidoVisto = Math.max(pedido, pedidoVisto);
                varrendo = sincronizarAcervo(cfg).catch((e) => log('Acervo:', e.message)).finally(() => { varrendo = null; });
            }
        } catch (e) {
            log('Erro:', e.message);
            if (/não pareado ou revogado/.test(e.message)) process.exit(2);
        }
        if (args.includes('--uma-vez')) { await varrendo; await mandando; await lendo; await atendendoSim; nav.aba?.fechar(); return; }
        await new Promise((ok) => setTimeout(ok, intervalo));
    }
}

principal().catch((e) => { console.error(e.message); process.exit(1); });
