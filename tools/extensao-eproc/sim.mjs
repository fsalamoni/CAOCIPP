// Leitura do SIM (MPRS) pela extensão: Entrada do SIM (docs/ENTRADA_SIM.md).
//
// Como no eproc, quem conduz é a tela do SIGO; aqui só se lê, com o login da pessoa, numa aba própria do
// robô no endereço do SIM configurado no órgão, e se devolve TEXTO (a lista de tarefas, o HTML da página do
// PGEA, o texto dos documentos baixados). Quem entende o texto é o servidor do SIGO (shared/simEntrada.ts):
// mudar a regra de leitura não exige versão nova da extensão.
// Conferido numa página real (14/12/2026): a lista de tarefas é um quadro (iframe "vueLista", endereço
// /lista-tarefas/, que só abre por dentro da página de Tarefas, com token) carregado aos poucos ao rolar; os
// documentos de cada evento baixam de /sim-adm/download?docId=… no mesmo endereço do SIM.

const ESPERA = 60_000;
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Origem do SIM configurado: só https de órgão público (.gov.br ou .mp.br). */
export function origemDoSim(url, dev = false) {
    let u;
    try { u = new URL(String(url)); } catch { return null; }
    if (u.protocol === 'https:' && /(^|\.)(gov\.br|mp\.br)$/.test(u.hostname)) return u.origin;
    if (dev && u.protocol === 'http:' && u.hostname === '127.0.0.1') return u.origin;
    return null;
}

async function rodar(tabId, func, args = [], allFrames = false) {
    const r = await chrome.scripting.executeScript({ target: { tabId, allFrames }, func, args });
    return allFrames ? r.map((x) => x.result) : r[0]?.result;
}

/** Aba do robô (uma por sessão do navegador), aberta sem tirar a pessoa do que está fazendo. */
async function abaDoRobo(origem, url) {
    const { simAba } = await chrome.storage.session.get('simAba');
    if (simAba) {
        const aba = await chrome.tabs.get(simAba).catch(() => null);
        if (aba && aba.url && new URL(aba.url).origin === origem) return aba;
    }
    const aba = await chrome.tabs.create({ url, active: false });
    await chrome.storage.session.set({ simAba: aba.id });
    const fim = Date.now() + ESPERA;
    while (Date.now() < fim && (await rodar(aba.id, () => document.readyState).catch(() => '')) !== 'complete') await espera(600);
    return aba;
}

/** Abre o endereço na aba do robô e espera um documento NOVO e completo. */
async function abrir(tabId, url) {
    const antes = await rodar(tabId, () => performance.timeOrigin).catch(() => 0);
    await chrome.tabs.update(tabId, { url });
    const fim = Date.now() + ESPERA;
    for (;;) {
        await espera(600);
        const st = await rodar(tabId, () => ({ t: performance.timeOrigin, pronto: document.readyState })).catch(() => null);
        if (st && st.t !== antes && st.pronto === 'complete') return;
        if (Date.now() > fim) throw new Error('O SIM não abriu a página em 60 segundos.');
    }
}

/** Tela de entrada do SIM (campo de senha) = sem login. */
const naPaginaDeLogin = (tabId) => rodar(tabId, () => !!document.querySelector('input[type="password"]')).catch(() => true);

/** Permissão, aba e login. Devolve { aba } ou { problema, mensagem }. */
export async function conferirSim(url, dev) {
    const origem = origemDoSim(url, dev);
    if (!origem) return { problema: 'endereco', mensagem: 'O endereço do SIM configurado no SIGO não é de um órgão público (https e .gov.br ou .mp.br).' };
    if (!(await chrome.permissions.contains({ origins: [`${origem}/*`] }))) {
        await chrome.storage.session.set({ pedirPermissao: origem });
        return { problema: 'permissao', origem, mensagem: `A extensão ainda não pode abrir ${origem}. Clique no ícone da extensão SIGO e em “Permitir”.` };
    }
    const aba = await abaDoRobo(origem, url);
    await espera(300);
    if (await naPaginaDeLogin(aba.id)) {
        await chrome.tabs.update(aba.id, { active: true });
        return { problema: 'login', mensagem: 'Entre no SIM com o seu login na aba que a extensão abriu (depois volte a esta tela).' };
    }
    return { aba };
}

// ---- roda DENTRO de cada quadro da página de Tarefas: rola a lista até o fim e devolve o texto.
async function lerQuadroDaLista() {
    const conta = () => (document.body?.innerText.match(/\b\d{3,5}\.\d{3}\.\d{3}\/\d{4}\b/g) || []).length;
    if (!document.body) return { texto: '', n: 0 };
    // Lista do Vue carrega mais ao chegar no fim: rola todo elemento rolável até parar de crescer.
    let antes = -1; let iguais = 0;
    for (let i = 0; i < 60 && iguais < 3; i++) {
        const rolaveis = [document.scrollingElement, ...document.querySelectorAll('*')]
            .filter((el) => el && el.scrollHeight > el.clientHeight + 20 && /(auto|scroll)/.test(getComputedStyle(el).overflowY + (el === document.scrollingElement ? 'auto' : '')));
        for (const el of rolaveis) el.scrollTop = el.scrollHeight;
        window.scrollTo(0, document.body.scrollHeight);
        await new Promise((ok) => setTimeout(ok, 700));
        const n = conta();
        iguais = n === antes ? iguais + 1 : 0;
        antes = n;
    }
    return { texto: document.body.innerText, n: conta(), url: location.href };
}

export async function lerLista(url, dev) {
    const c = await conferirSim(url, dev);
    if (c.problema) return c;
    await abrir(c.aba.id, url);
    if (await naPaginaDeLogin(c.aba.id)) return { problema: 'login', mensagem: 'O login no SIM caiu: entre de novo na aba do SIM.' };
    // O quadro da lista carrega depois da página: espera aparecer algum nº de PGEA (ou a lista vazia).
    const fim = Date.now() + ESPERA;
    let melhor = { texto: '', n: 0 };
    for (;;) {
        const quadros = (await rodar(c.aba.id, () => ({ n: (document.body?.innerText.match(/\b\d{3,5}\.\d{3}\.\d{3}\/\d{4}\b/g) || []).length }), [], true).catch(() => [])) || [];
        if (quadros.some((q) => q && q.n > 0) || Date.now() > fim) break;
        await espera(1000);
    }
    const lidos = (await rodar(c.aba.id, lerQuadroDaLista, [], true).catch(() => [])) || [];
    for (const q of lidos) if (q && q.n > melhor.n) melhor = q;
    if (!melhor.n) return { problema: 'vazia', mensagem: 'A lista de tarefas do SIM veio vazia (ou não carregou em 60 segundos).' };
    return { texto: melhor.texto.slice(0, 400_000), n: melhor.n };
}

/** HTML da página de um PGEA (eventos, documentos e sujeitos são lidos no servidor do SIGO). */
export async function lerPagina(url, base, dev) {
    const c = await conferirSim(base, dev);
    if (c.problema) return c;
    const origem = origemDoSim(base, dev);
    if (origemDoSim(url, dev) !== origem) return { erro: 'Endereço fora do SIM configurado.' };
    await abrir(c.aba.id, url);
    if (await naPaginaDeLogin(c.aba.id)) return { problema: 'login', mensagem: 'O login no SIM caiu: entre de novo na aba do SIM.' };
    // A tabela de eventos vem com a página; dá um respiro para o PrimeFaces terminar.
    const fim = Date.now() + 20_000;
    while (Date.now() < fim && !(await rodar(c.aba.id, () => !!document.querySelector('[id*="eventoTable"]')).catch(() => false))) await espera(700);
    const html = await rodar(c.aba.id, () => document.documentElement.outerHTML);
    return { html: String(html || '').slice(0, 3_000_000) };
}

/** Baixa um documento do mesmo endereço do SIM, com a sessão da pessoa (roda na aba do robô). */
async function baixarNaPagina(href, max) {
    try {
        const u = new URL(href, location.href);
        if (u.origin !== location.origin) return { erro: 'Documento fora do SIM: não baixo.' };
        const resp = await fetch(u, { credentials: 'include' });
        if (!resp.ok) return { erro: `O SIM respondeu ${resp.status} ao documento.` };
        const ct = resp.headers.get('content-type') || '';
        const b = new Uint8Array(await resp.arrayBuffer());
        if (b.length > max) return { erro: 'Documento grande demais (mais de 30 MB).' };
        const pdf = /pdf/i.test(ct) || (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46);
        if (!pdf && /html|text|xml/i.test(ct)) {
            // Sistemas JSF antigos ainda servem ISO-8859-1/windows-1252: respeita o charset do cabeçalho ou do <meta>.
            const charset = (ct.match(/charset=([\w-]+)/i) || new TextDecoder('latin1').decode(b.subarray(0, 2048)).match(/charset=["']?([\w-]+)/i) || [])[1] || 'utf-8';
            let t;
            try { t = new TextDecoder(charset).decode(b); } catch { t = new TextDecoder('utf-8').decode(b); }
            const d = new DOMParser().parseFromString(t, 'text/html');
            return { tipo: 'texto', texto: (d.body?.innerText || d.body?.textContent || '').slice(0, 400_000) };
        }
        if (!pdf) return { erro: `Formato não lido (${ct || 'desconhecido'}).` };
        let s = '';
        for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
        return { tipo: 'pdf', base64: btoa(s) };
    } catch (e) {
        return { erro: String((e && e.message) || e) };
    }
}

export async function baixar(href, base, maxPaginas, textoDePdf, dev) {
    const c = await conferirSim(base, dev);
    if (c.problema) return c;
    if (origemDoSim(href, dev) !== origemDoSim(base, dev)) return { erro: 'Documento fora do SIM configurado.' };
    const r = await rodar(c.aba.id, baixarNaPagina, [String(href), 30 * 1024 * 1024]);
    if (!r || r.erro) return { erro: r?.erro || 'O documento não veio.' };
    if (r.tipo === 'texto') return { texto: r.texto };
    const bytes = Uint8Array.from(atob(r.base64), (ch) => ch.charCodeAt(0));
    const texto = await textoDePdf(bytes, maxPaginas);
    return texto ? { texto } : { texto: '', aviso: 'PDF sem texto (digitalizado): a extensão não faz OCR.' };
}
