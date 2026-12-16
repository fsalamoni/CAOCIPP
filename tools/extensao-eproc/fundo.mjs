// Fundo da extensão "SIGO — leitor do eproc" (docs/AUTOMACOES_TRIBUNAL.md, modo extensão).
//
// Quem conduz a leitura é a tela do SIGO (Jurimetria › Importação › Fim do mês), com o login da pessoa no
// SIGO: ela reserva um júri, pede à extensão que o leia e entrega o resultado. A extensão não fala com o
// servidor do SIGO e não guarda nada: abre o processo na aba do eproc em que a pessoa já entrou (pesquisa
// rápida), lê os eventos e só os documentos a partir da sessão do júri, com a sessão dela e só endereços do
// próprio eproc, tira o texto aqui (PDF pelo documento fora da tela) e devolve campos e trechos à tela.
// Rotina de leitura: a mesma do Conector de PC (functions-v2/src/shared/tribunal/lerJuri.ts).

import { lerJuri, ErroLeitura } from '../../functions-v2/src/shared/tribunal/lerJuri';
import * as SIM from './sim.mjs';

/* global __DEV__ */
const SIGO = ['https://sigo-caocipp.web.app', 'https://sigo-caocipp.firebaseapp.com'];
const MAX_DOC = 30 * 1024 * 1024;
const ESPERA_PAGINA = 60_000;
// Um evento do service worker não pode passar de 5 minutos: a leitura de um júri para antes.
const PRAZO_LEITURA = 4 * 60_000;

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

function daTelaDoSigo(sender) {
    if (sender.id !== chrome.runtime.id || !sender.tab || !sender.url) return false;
    const origem = new URL(sender.url).origin;
    return SIGO.includes(origem) || (__DEV__ && /^http:\/\/127\.0\.0\.1(:\d+)?$/.test(origem));
}

/** Origem do eproc configurado no SIGO: só https de tribunal (.jus.br). */
function origemDoEproc(eprocUrl) {
    let u;
    try { u = new URL(String(eprocUrl)); } catch { return null; }
    if (u.protocol === 'https:' && /(^|\.)jus\.br$/.test(u.hostname)) return u.origin;
    if (__DEV__ && u.protocol === 'http:' && u.hostname === '127.0.0.1') return u.origin;
    return null;
}

async function rodar(tabId, func, args = []) {
    const [r] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
    return r?.result;
}

async function abaDoEproc(origem) {
    const u = new URL(origem);
    const abas = await chrome.tabs.query({ url: `${u.protocol}//${u.hostname}/*` });
    return abas.filter((a) => a.url && new URL(a.url).origin === origem)
        .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0] || null;
}

/** Permissão, aba do eproc e login feito. Devolve { aba } ou { problema, mensagem }. */
async function conferir(eprocUrl, campo) {
    const origem = origemDoEproc(eprocUrl);
    if (!origem) return { problema: 'endereco', mensagem: 'O endereço do eproc configurado no SIGO não é de um tribunal (https e .jus.br).' };
    if (!/^[\w-]{1,100}$/.test(String(campo))) return { problema: 'endereco', mensagem: 'O identificador do campo de pesquisa rápida configurado no SIGO não é válido.' };
    if (!(await chrome.permissions.contains({ origins: [`${origem}/*`] }))) {
        await chrome.storage.session.set({ pedirPermissao: origem });
        return { problema: 'permissao', origem, mensagem: `A extensão ainda não pode abrir ${origem}. Clique no ícone da extensão SIGO e em “Permitir”.` };
    }
    const aba = await abaDoEproc(origem);
    if (!aba) {
        // Abre o eproc uma vez por sessão do navegador; se a pessoa fechar, não reabre sozinho.
        const { abriu } = await chrome.storage.session.get('abriu');
        if (abriu !== origem) {
            await chrome.storage.session.set({ abriu: origem });
            await chrome.tabs.create({ url: eprocUrl });
        }
        return { problema: 'login', mensagem: 'Abra o eproc numa aba deste navegador e entre com o seu login.' };
    }
    const logado = await rodar(aba.id, (c) => !!document.getElementById(c), [String(campo)]).catch(() => false);
    if (!logado) return { problema: 'login', mensagem: 'Entre no eproc com o seu login na aba do eproc deste navegador (a leitura começa quando a pesquisa rápida aparecer).' };
    return { aba };
}

// ---- funções que rodam DENTRO da aba do eproc (mundo isolado da extensão, mesma origem e sessão da página)

function pesquisarNaPagina(campo, numero) {
    const el = document.getElementById(campo);
    if (!el) return false;
    el.focus();
    el.value = numero;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    if (el.form) { if (el.form.requestSubmit) el.form.requestSubmit(); else el.form.submit(); }
    else el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true }));
    return true;
}

async function baixarNaPagina(href, max, campos) {
    try {
        const u = new URL(href, location.href);
        if (u.origin !== location.origin) return { erro: 'Documento fora do eproc: não baixo.' };
        // Com campos: POST de formulário (a paginação dos eventos do próprio eproc).
        const resp = await fetch(u, campos
            ? { credentials: 'include', method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(campos).toString() }
            : { credentials: 'include' });
        if (!resp.ok) return { erro: `O eproc respondeu ${resp.status} ao documento.` };
        const ct = resp.headers.get('content-type') || '';
        const b = new Uint8Array(await resp.arrayBuffer());
        if (b.length > max) return { erro: 'Documento grande demais (mais de 30 MB).' };
        const pdf = /pdf/i.test(ct) || (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46);
        if (!pdf && /html|text/i.test(ct)) {
            const cs = (/charset=([\w-]+)/i.exec(ct) || [])[1];
            let texto;
            try { texto = new TextDecoder(cs || 'utf-8', { fatal: !cs }).decode(b); } catch { texto = new TextDecoder('windows-1252').decode(b); }
            return { tipo: 'html', texto, url: resp.url || u.href };
        }
        let s = '';
        for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
        return { tipo: pdf ? 'pdf' : 'outro', base64: btoa(s), contentType: ct };
    } catch (e) {
        return { erro: String((e && e.message) || e) };
    }
}

// ---- NavegadorEproc da rotina compartilhada, sobre a aba da pessoa

function navegador(tabId, campo, prazo) {
    const noPrazo = () => { if (Date.now() > prazo) throw new ErroLeitura('A leitura deste júri passou de 4 minutos e foi interrompida.'); };
    return {
        abrirProcesso: async (numero) => {
            noPrazo();
            const antes = await rodar(tabId, () => performance.timeOrigin);
            if (!(await rodar(tabId, pesquisarNaPagina, [campo, numero]))) {
                throw new ErroLeitura('O campo de pesquisa rápida não está na página (o login no eproc caiu?).');
            }
            // Só vale um DOCUMENTO NOVO, completo: evita ler a página anterior ("leitura fantasma").
            const fim = Math.min(Date.now() + ESPERA_PAGINA, prazo);
            for (;;) {
                await espera(700);
                const st = await rodar(tabId, () => ({ t: performance.timeOrigin, pronto: document.readyState })).catch(() => null);
                if (st && st.t !== antes && st.pronto === 'complete') break;
                if (Date.now() > fim) throw new ErroLeitura('O eproc não abriu o processo em 60 segundos.');
            }
            await espera(500);
            return rodar(tabId, () => document.documentElement.outerHTML);
        },
        baixar: async (href, campos) => {
            noPrazo();
            const r = await rodar(tabId, baixarNaPagina, [String(href), MAX_DOC, campos || null]);
            if (!r || r.erro) throw new Error(r?.erro || 'O documento não veio.');
            if (r.tipo === 'html') return r;
            const bytes = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0));
            return r.tipo === 'pdf' ? { tipo: 'pdf', bytes } : { tipo: 'outro', bytes, contentType: r.contentType };
        },
    };
}

/** Texto do PDF pelo documento fora da tela (pdf.html), sem OCR; `maxPaginas` limita as primeiras páginas. */
async function textoDePdf(bytes, maxPaginas) {
    try {
        await chrome.offscreen.createDocument({
            url: 'pdf.html', reasons: ['WORKERS'], justification: 'Tirar o texto dos PDFs do eproc no próprio computador.',
        });
    } catch (e) {
        if (!/single offscreen/i.test(String(e?.message))) throw e;
    }
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    const r = await chrome.runtime.sendMessage({ alvo: 'pdf', base64: btoa(s), maxPaginas: Number(maxPaginas) || undefined });
    return r?.texto || null;
}

const valido = (item) => item && /^[\d.-]{10,30}$/.test(String(item.numero_processo)) && /^\d{4}-\d{2}-\d{2}$/.test(String(item.data_juri));

// ponytail: trava só desta instância do service worker; se ele for encerrado, a leitura em curso morre junto.
let lendo = false;

async function ler(dados) {
    const { item, leitor } = dados || {};
    if (!valido(item) || !leitor || typeof leitor !== 'object' || !leitor.seletores || !leitor.regras) {
        return { erro: 'Pedido de leitura inválido.' };
    }
    if (lendo) return { problema: 'ocupado', mensagem: 'A extensão já está lendo um júri neste navegador.' };
    lendo = true;
    try {
        const c = await conferir(leitor.eprocUrl, leitor.campoPesquisa);
        if (c.problema) return c;
        const nav = navegador(c.aba.id, String(leitor.campoPesquisa), Date.now() + PRAZO_LEITURA);
        return { proposta: await lerJuri(nav, item, leitor, textoDePdf) };
    } catch (e) {
        return { erro: (e instanceof ErroLeitura ? e.message : `Falha na leitura: ${e?.message || e}`).slice(0, 300) };
    } finally {
        lendo = false;
    }
}

// O navegador só põe a ponte nas páginas abertas DEPOIS de instalar: põe também nas abas do SIGO que já
// estavam abertas, para a pessoa não precisar recarregar (nem saber que precisava).
chrome.runtime.onInstalled.addListener(async () => {
    const abas = await chrome.tabs.query({ url: SIGO.map((o) => `${o}/*`) }).catch(() => []);
    for (const aba of abas) {
        await chrome.scripting.executeScript({ target: { tabId: aba.id }, files: ['ponte.js'] }).catch(() => {});
    }
});

chrome.runtime.onMessage.addListener((msg, sender, responder) => {
    if (!msg || msg.alvo || !daTelaDoSigo(sender)) return false;
    (async () => {
        if (msg.tipo === 'versao') return { versao: chrome.runtime.getManifest().version };
        if (msg.tipo === 'estado') {
            const c = await conferir(msg.dados?.eprocUrl, msg.dados?.campo);
            return c.problema ? c : { ok: true };
        }
        if (msg.tipo === 'ler') return ler(msg.dados);
        // Entrada do SIM (sim.mjs): a tela manda o endereço configurado no órgão (base) em cada pedido.
        const d = msg.dados || {};
        if (msg.tipo === 'sim_estado') {
            const c = await SIM.conferirSim(d.base, __DEV__);
            return c.problema ? c : { ok: true };
        }
        if (msg.tipo === 'sim_lista') return SIM.lerLista(d.base, __DEV__, d.espera);
        if (msg.tipo === 'sim_manter') return SIM.manter(d.base, __DEV__);
        if (msg.tipo === 'sim_pagina') return SIM.lerPagina(String(d.url || ''), d.base, __DEV__, d.espera);
        if (msg.tipo === 'sim_baixar') return SIM.baixar(String(d.href || ''), d.base, d.maxPaginas, textoDePdf, __DEV__);
        return { erro: 'Pedido desconhecido.' };
    })().then(responder, (e) => responder({ erro: `Falha na extensão: ${e?.message || e}` }));
    return true;
});
