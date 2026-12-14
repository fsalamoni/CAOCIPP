// Entrada do SIM pelo Conector de PC (docs/ENTRADA_SIM.md): a mesma leitura da extensão do navegador
// (tools/extensao-eproc/sim.mjs), feita na janela própria do conector (o mesmo perfil do eproc).
//
// A tela do SIGO põe um pedido na fila do servidor para ESTE computador (lista de Tarefas, página de um
// PGEA ou um documento); o conector lê com o login que a pessoa fez no SIM nessa janela e devolve o TEXTO.
// Quem entende o texto é o servidor (shared/simEntrada.ts). Só consulta, só o endereço do SIM pedido.
// PDF sem texto passa pelo OCR do computador, quando ele tem (ocr.mjs).

import { textoDePdf } from './tribunal.mjs';

const ESPERA = 60_000;
const MAX_DOC = 30 * 1024 * 1024;
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const NUMERO = '/\\b\\d{3,5}\\.\\d{3}\\.\\d{3}\\/\\d{4}\\b/g';

/** Só https de órgão público (.gov.br ou .mp.br), como na extensão. */
export function origemDoSim(url) {
    let u;
    try { u = new URL(String(url)); } catch { return null; }
    return u.protocol === 'https:' && /(^|\.)(gov\.br|mp\.br)$/.test(u.hostname) ? u.origin : null;
}

let aba = null;
let abaOrigem = '';

async function abaDoSim(nav, base) {
    const origem = origemDoSim(base);
    if (aba && aba.ws.readyState === 1 && abaOrigem === origem) return aba;
    aba = await nav.abaEm(base, 'SIM');
    abaOrigem = origem;
    return aba;
}

/** Vai ao endereço e espera um documento NOVO e completo. */
async function navegar(a, url) {
    const antes = await a.avaliar('performance.timeOrigin').catch(() => 0);
    await a.enviar('Page.navigate', { url });
    const fim = Date.now() + ESPERA;
    for (;;) {
        await espera(700);
        const st = await a.avaliar('({ t: performance.timeOrigin, pronto: document.readyState })').catch(() => null);
        if (st && st.t !== antes && st.pronto === 'complete') return;
        if (Date.now() > fim) throw new Error('O SIM não abriu a página em 60 segundos.');
    }
}

const semLogin = (a) => a.avaliar('!!document.querySelector(\'input[type="password"]\')').catch(() => true);

async function pedirLogin(a) {
    await a.enviar('Page.bringToFront').catch(() => null);
    return { problema: 'login', mensagem: 'Entre no SIM com o seu login na janela do navegador que o Conector de PC abriu (é a mesma do eproc).' };
}

// Roda na página de Tarefas: procura o quadro da lista (mesmo endereço), rola até carregar tudo e devolve o texto.
const LER_LISTA = `(async () => {
    const docs = () => [document, ...[...document.querySelectorAll('iframe')].map((f) => { try { return f.contentDocument; } catch { return null; } })].filter((d) => d && d.body);
    const conta = (d) => (d.body.innerText.match(${NUMERO}) || []).length;
    const melhor = () => docs().reduce((m, d) => (conta(d) > (m ? conta(m) : -1) ? d : m), null);
    const fim = Date.now() + ${ESPERA};
    while (Date.now() < fim && !(melhor() && conta(melhor()) > 0)) await new Promise((ok) => setTimeout(ok, 1000));
    let antes = -1; let iguais = 0;
    for (let i = 0; i < 60 && iguais < 3; i++) {
        for (const d of docs()) {
            const w = d.defaultView;
            for (const el of [d.scrollingElement, ...d.querySelectorAll('*')]) {
                if (el && el.scrollHeight > el.clientHeight + 20 && (el === d.scrollingElement || /(auto|scroll)/.test(w.getComputedStyle(el).overflowY))) el.scrollTop = el.scrollHeight;
            }
        }
        await new Promise((ok) => setTimeout(ok, 700));
        const d = melhor(); const n = d ? conta(d) : 0;
        iguais = n === antes ? iguais + 1 : 0; antes = n;
    }
    const d = melhor();
    return d ? { texto: d.body.innerText.slice(0, 400000), n: conta(d) } : { texto: '', n: 0 };
})()`;

async function lerLista(a, url) {
    await navegar(a, url);
    if (await semLogin(a)) return pedirLogin(a);
    const r = await a.avaliar(LER_LISTA, 180_000);
    if (!r?.n) return { problema: 'vazia', mensagem: 'A lista de tarefas do SIM veio vazia (ou não carregou em 60 segundos).' };
    return r;
}

async function lerPagina(a, url) {
    await navegar(a, url);
    if (await semLogin(a)) return pedirLogin(a);
    const fim = Date.now() + 20_000;
    while (Date.now() < fim && !(await a.avaliar('!!document.querySelector(\'[id*="eventoTable"]\')').catch(() => false))) await espera(700);
    // Sem scripts e estilos: o servidor lê só os elementos (eventos, sujeitos, título), e a resposta fica menor.
    const html = await a.avaliar('document.documentElement.outerHTML');
    return { html: String(html || '').replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, '').slice(0, 3_000_000) };
}

async function baixar(a, href, maxPaginas) {
    if (await semLogin(a)) return pedirLogin(a);
    const r = await a.avaliar(`(async () => {
        const u = new URL(${JSON.stringify(href)}, location.href);
        if (u.origin !== location.origin) return { erro: 'Documento fora do SIM: não baixo.' };
        const resp = await fetch(u, { credentials: 'include' });
        if (!resp.ok) return { erro: 'O SIM respondeu ' + resp.status + ' ao documento.' };
        const ct = resp.headers.get('content-type') || '';
        const b = new Uint8Array(await resp.arrayBuffer());
        if (b.length > ${MAX_DOC}) return { erro: 'Documento grande demais (mais de 30 MB).' };
        const pdf = /pdf/i.test(ct) || (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46);
        if (!pdf && /html|text|xml/i.test(ct)) {
            const cs = (/charset=([\\w-]+)/i.exec(ct) || /charset=["']?([\\w-]+)/i.exec(new TextDecoder('latin1').decode(b.subarray(0, 2048))) || [])[1] || 'utf-8';
            let t; try { t = new TextDecoder(cs).decode(b); } catch { t = new TextDecoder('utf-8').decode(b); }
            const d = new DOMParser().parseFromString(t, 'text/html');
            return { texto: (d.body && (d.body.innerText || d.body.textContent) || '').slice(0, 400000) };
        }
        if (!pdf) return { erro: 'Formato não lido (' + (ct || 'desconhecido') + ').' };
        let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
        return { base64: btoa(s) };
    })()`, 120_000);
    if (!r || r.erro || r.texto !== undefined) return r || { erro: 'O documento não veio.' };
    const texto = await textoDePdf(new Uint8Array(Buffer.from(r.base64, 'base64')), maxPaginas);
    return texto ? { texto } : { texto: '', aviso: 'PDF sem texto e sem OCR neste computador.' };
}

/** Executa um pedido da tela. Devolve o mesmo formato da extensão (texto, html, problema ou erro). */
export async function executarPedido(nav, p) {
    const d = p.dados || {};
    const base = String(d.base || '');
    const origem = origemDoSim(base);
    if (!origem) return { problema: 'endereco', mensagem: 'O endereço do SIM configurado no SIGO não é de um órgão público (https e .gov.br ou .mp.br).' };
    const alvo = String(p.tipo === 'sim_baixar' ? d.href : d.url || base);
    if (origemDoSim(alvo) !== origem) return { erro: 'Endereço fora do SIM configurado.' };
    const a = await abaDoSim(nav, base);
    if (p.tipo === 'sim_lista') return lerLista(a, alvo);
    if (p.tipo === 'sim_pagina') return lerPagina(a, alvo);
    if (p.tipo === 'sim_baixar') return baixar(a, alvo, Number(d.maxPaginas) || 30);
    return { erro: 'Pedido desconhecido.' };
}

/**
 * Atende os pedidos do SIM deste computador e, enquanto a tela estiver pedindo (um PGEA gera vários
 * pedidos em sequência), confere a fila a cada 1,5 s por até 20 s, sem esperar a rodada de 10 s.
 */
export async function atenderSim({ cfg, chamar, doDisp, pedidos, nav, log }) {
    let fila = pedidos;
    let ocioso = Date.now();
    while (fila.length || Date.now() - ocioso < 20_000) {
        for (const p of fila) {
            let resposta;
            try {
                log(`Entrada do SIM: ${p.tipo === 'sim_lista' ? 'lendo a lista de tarefas' : p.tipo === 'sim_pagina' ? 'abrindo um PGEA' : 'lendo um documento'}…`);
                resposta = await executarPedido(nav, p);
            } catch (e) {
                resposta = { erro: `Falha na leitura: ${e.message}`.slice(0, 300) };
                if (/janela do navegador foi fechada|não conectei/i.test(e.message)) aba = null;
            }
            if (resposta?.problema) log(`Entrada do SIM: ${resposta.mensagem}`);
            await chamar(cfg, doDisp(cfg, { action: 'sim_resposta', pedido: p.id, resposta }), 120_000)
                .catch((e) => log('Entrada do SIM (envio):', e.message));
            ocioso = Date.now();
        }
        await espera(1500);
        fila = (await chamar(cfg, doDisp(cfg, { action: 'sim_pendentes' })).catch(() => null))?.sim || [];
    }
}
