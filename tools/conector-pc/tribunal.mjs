// Fechamento do mês pelo eproc logado (docs/AUTOMACOES_TRIBUNAL.md), lado do Conector de PC.
//
// O conector abre o Edge ou o Chrome num PERFIL PRÓPRIO (pasta navegador-eproc ao lado da configuração),
// com a depuração remota só em 127.0.0.1 e numa porta escolhida pelo próprio navegador. A pessoa entra no
// eproc nessa janela, com o login dela; o conector nunca vê nem guarda a senha. Depois ele pesquisa um
// processo por vez pelo campo de pesquisa rápida, lê a página e os documentos com a sessão dela (só
// consulta, só endereços do próprio eproc) e devolve ao SIGO os campos e trechos curtos.
// Precisa de Node.js 22 ou mais novo (WebSocket nativo).

import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lerJuri, ErroLeitura } from '../../functions-v2/src/shared/tribunal/lerJuri';
import { extrair, paraTexto } from './extrair.ts';
import { ocr } from './ocr.mjs';

const MAX_DOC = 30 * 1024 * 1024;
const ESPERA_PAGINA = 60_000;

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Edge ou Chrome instalados (ou o caminho dado em --navegador / config.navegador). */
export async function acharNavegador(cfg) {
    const local = process.env.LOCALAPPDATA || '';
    const pf = process.env.ProgramFiles || 'C:\\Program Files';
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const candidatos = cfg.navegador ? [cfg.navegador] : process.platform === 'win32' ? [
        path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ] : process.platform === 'darwin' ? [
        '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ] : ['/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
    for (const c of candidatos) {
        if (await fs.access(c).then(() => true, () => false)) return c;
    }
    throw new Error('Não achei o Edge nem o Chrome neste computador. Informe o caminho: node conector-pc.mjs navegador "CAMINHO"');
}

/** Cliente mínimo do protocolo de depuração do navegador (uma aba). */
class Aba {
    constructor(ws) {
        this.ws = ws; this.n = 0; this.pend = new Map();
        ws.addEventListener('message', (ev) => {
            const m = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
            const p = m.id && this.pend.get(m.id);
            if (!p) return;
            this.pend.delete(m.id);
            if (m.error) p.erro(new Error(m.error.message)); else p.ok(m.result);
        });
        ws.addEventListener('close', () => { for (const p of this.pend.values()) p.erro(new Error('A janela do navegador foi fechada.')); this.pend.clear(); });
    }

    static async abrir(url) {
        if (typeof WebSocket !== 'function') throw new Error('A leitura do eproc precisa do Node.js 22 ou mais novo. Rode o instalador do conector de novo.');
        const ws = new WebSocket(url);
        await new Promise((ok, erro) => { ws.addEventListener('open', ok, { once: true }); ws.addEventListener('error', () => erro(new Error('Não conectei ao navegador.')), { once: true }); });
        return new Aba(ws);
    }

    enviar(method, params = {}, tempo = 30_000) {
        const id = ++this.n;
        return new Promise((ok, erro) => {
            const t = setTimeout(() => { this.pend.delete(id); erro(new Error(`O navegador não respondeu (${method}).`)); }, tempo);
            this.pend.set(id, { ok: (r) => { clearTimeout(t); ok(r); }, erro: (e) => { clearTimeout(t); erro(e); } });
            this.ws.send(JSON.stringify({ id, method, params }));
        });
    }

    /** Roda uma expressão na página e devolve o valor (Promise esperada). */
    async avaliar(expressao, tempo = 30_000) {
        const r = await this.enviar('Runtime.evaluate', { expression: expressao, returnByValue: true, awaitPromise: true }, tempo);
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description?.split('\n')[0] || r.exceptionDetails.text || 'Erro na página.');
        return r.result?.value;
    }

    fechar() { try { this.ws.close(); } catch { /* já fechada */ } }
}

/** Navegador do eproc: reaproveita a janela aberta (porta em DevToolsActivePort) ou abre uma nova. */
export class NavegadorConector {
    constructor(cfg, dirConfig, log) {
        this.cfg = cfg; this.dir = path.join(dirConfig, 'navegador-eproc'); this.log = log; this.aba = null; this.origem = null;
    }

    async porta() {
        const t = await fs.readFile(path.join(this.dir, 'DevToolsActivePort'), 'utf8').catch(() => '');
        const porta = Number(t.split('\n')[0]);
        if (!porta) return null;
        const ok = await fetch(`http://127.0.0.1:${porta}/json/version`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false);
        return ok ? porta : null;
    }

    /** Porta do navegador do conector; abre a janela (perfil próprio) em `url` se ela não está aberta. */
    async abrirNavegador(url, sistema = 'eproc') {
        let porta = await this.porta();
        if (!porta) {
            const exe = await acharNavegador(this.cfg);
            await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
            await fs.rm(path.join(this.dir, 'DevToolsActivePort'), { force: true });
            spawn(exe, [`--user-data-dir=${this.dir}`, '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1',
                '--no-first-run', '--no-default-browser-check', url], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
            this.log(`Abri o navegador do conector (${path.basename(exe)}). Entre no ${sistema} nessa janela com o seu login.`);
            for (let i = 0; i < 60 && !porta; i++) { await espera(500); porta = await this.porta(); }
            if (!porta) throw new Error('O navegador não abriu a porta de controle local.');
        }
        return porta;
    }

    /**
     * Aba própria num endereço (Entrada do SIM, sim.mjs): reaproveita uma aba já nesse endereço ou abre outra.
     * Não mexe na aba do eproc (this.aba).
     */
    async abaEm(url, sistema) {
        const origem = new URL(url).origin;
        const porta = await this.abrirNavegador(url, sistema);
        const lista = await fetch(`http://127.0.0.1:${porta}/json/list`).then((r) => r.json());
        let alvo = lista.find((t) => t.type === 'page' && String(t.url).startsWith(origem));
        if (!alvo) alvo = await fetch(`http://127.0.0.1:${porta}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' }).then((r) => r.json());
        return Aba.abrir(alvo.webSocketDebuggerUrl);
    }

    async garantir(eprocUrl) {
        this.origem = new URL(eprocUrl).origin;
        if (this.aba && this.aba.ws.readyState === 1) return;
        const porta = await this.abrirNavegador(eprocUrl);
        const lista = await fetch(`http://127.0.0.1:${porta}/json/list`).then((r) => r.json());
        let alvo = lista.find((t) => t.type === 'page' && String(t.url).startsWith(this.origem)) || lista.find((t) => t.type === 'page' && /^(about|chrome|edge):/.test(String(t.url))); // não toma a aba do SIM
        if (!alvo) alvo = await fetch(`http://127.0.0.1:${porta}/json/new?${encodeURIComponent(eprocUrl)}`, { method: 'PUT' }).then((r) => r.json());
        this.aba = await Aba.abrir(alvo.webSocketDebuggerUrl);
    }

    /** A pessoa já entrou no eproc? (o campo de pesquisa rápida está na página) */
    async logado(campo) {
        try {
            const url = await this.aba.avaliar('location.href');
            if (!String(url).startsWith(this.origem)) return false;
            return await this.aba.avaliar(`!!document.getElementById(${JSON.stringify(campo)})`);
        } catch { return false; }
    }

    /** NavegadorEproc da rotina compartilhada (lerJuri). */
    paraLeitura(campo) {
        const aba = this.aba;
        return {
            abrirProcesso: async (numero) => {
                const antes = await aba.avaliar('performance.timeOrigin');
                const enviou = await aba.avaliar(`(() => {
                    const el = document.getElementById(${JSON.stringify(campo)});
                    if (!el) return false;
                    el.focus(); el.value = ${JSON.stringify(numero)};
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                    if (el.form) { el.form.requestSubmit ? el.form.requestSubmit() : el.form.submit(); }
                    else el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true }));
                    return true;
                })()`);
                if (!enviou) throw new ErroLeitura('O campo de pesquisa rápida não está na página (o login no eproc caiu?).');
                // Só vale um DOCUMENTO NOVO, completo: evita ler a página anterior ("leitura fantasma").
                const fim = Date.now() + ESPERA_PAGINA;
                for (;;) {
                    await espera(700);
                    const st = await aba.avaliar('({ t: performance.timeOrigin, pronto: document.readyState })').catch(() => null);
                    if (st && st.t !== antes && st.pronto === 'complete') break;
                    if (Date.now() > fim) throw new ErroLeitura('O eproc não abriu o processo em 60 segundos.');
                }
                await espera(500);
                return aba.avaliar('document.documentElement.outerHTML');
            },
            baixar: async (href, campos) => {
                const r = await aba.avaliar(`(async () => {
                    const campos = ${JSON.stringify(campos || null)};
                    const u = new URL(${JSON.stringify(href)}, location.href);
                    if (u.origin !== location.origin) throw new Error('Documento fora do eproc: não baixo.');
                    const resp = await fetch(u, campos
                        ? { credentials: 'include', method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(campos).toString() }
                        : { credentials: 'include' });
                    if (!resp.ok) throw new Error('O eproc respondeu ' + resp.status + ' ao documento.');
                    const ct = resp.headers.get('content-type') || '';
                    const b = new Uint8Array(await resp.arrayBuffer());
                    if (b.length > ${MAX_DOC}) throw new Error('Documento grande demais (mais de 30 MB).');
                    const pdf = /pdf/i.test(ct) || (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46);
                    if (!pdf && /html|text/i.test(ct)) {
                        const cs = (/charset=([\\w-]+)/i.exec(ct) || [])[1];
                        let texto;
                        try { texto = new TextDecoder(cs || 'utf-8', { fatal: !cs }).decode(b); } catch { texto = new TextDecoder('windows-1252').decode(b); }
                        return { tipo: 'html', texto, url: resp.url || u.href };
                    }
                    let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
                    return { tipo: pdf ? 'pdf' : 'outro', base64: btoa(s), contentType: ct };
                })()`, 120_000);
                if (r.tipo === 'html') return r;
                const bytes = new Uint8Array(Buffer.from(r.base64, 'base64'));
                return r.tipo === 'pdf' ? { tipo: 'pdf', bytes } : { tipo: 'outro', bytes, contentType: r.contentType };
            },
        };
    }
}

/** Texto do PDF no próprio computador: camada de texto, ou OCR se o computador tiver o leitor. */
export async function textoDePdf(bytes) {
    const buf = Buffer.from(bytes);
    const t = await extrair(buf, 'documento.pdf').catch(() => null);
    if (t) return paraTexto(t);
    const tmp = path.join(os.tmpdir(), `sigo-eproc-${process.pid}-${Date.now()}.pdf`);
    try {
        await fs.writeFile(tmp, buf, { mode: 0o600 });
        const r = await ocr(tmp);
        return r.texto ? paraTexto(r.texto) : null;
    } finally {
        await fs.rm(tmp, { force: true });
    }
}

/**
 * Faz as leituras pendentes deste computador, um júri por vez, no ritmo do órgão.
 * Volta quando a fila acaba, quando o login não está feito (tenta de novo na próxima rodada)
 * ou quando o SIGO recusa (pausa, leitura cancelada).
 */
export async function lerFilaTribunal({ cfg, chamar, doDisp, execucoes, nav, log, estado }) {
    for (const execucao of execucoes) {
        // Configuração sem reservar nada: o júri só é reservado com o navegador aberto e o login feito.
        const sonda = await chamar(cfg, doDisp(cfg, { action: 'tribunal_proximo', execucao, sondar: true }))
            .catch((e) => { log('Fechamento do mês:', e.message); return null; });
        if (!sonda) return;
        const { leitor } = sonda;
        for (;;) {
            try {
                await nav.garantir(leitor.eprocUrl);
            } catch (e) { log('Fechamento do mês:', e.message); nav.aba = null; return; }
            if (!(await nav.logado(leitor.campoPesquisa))) {
                if (!estado.avisouLogin) { log('Fechamento do mês: entre no eproc na janela do navegador que o conector abriu. A leitura começa quando o login estiver feito.'); estado.avisouLogin = true; }
                return;
            }
            estado.avisouLogin = false;
            const prox = await chamar(cfg, doDisp(cfg, { action: 'tribunal_proximo', execucao }))
                .catch((e) => { log('Fechamento do mês:', e.message); return null; });
            if (!prox) return;
            const { item } = prox;
            if (!item) break;
            let res;
            try {
                log(`Fechamento do mês: lendo ${item.numero_processo} (júri de ${item.data_juri.split('-').reverse().join('/')})…`);
                res = { proposta: await lerJuri(nav.paraLeitura(leitor.campoPesquisa), item, leitor, textoDePdf) };
            } catch (e) {
                res = { erro: (e instanceof ErroLeitura ? e.message : `Falha na leitura: ${e.message}`).slice(0, 300) };
                if (/janela do navegador foi fechada|não conectei/i.test(e.message)) nav.aba = null;
            }
            log(res.erro ? `Fechamento do mês: ${item.numero_processo}: ${res.erro}` : `Fechamento do mês: ${item.numero_processo} lido (${res.proposta.situacao}).`);
            await chamar(cfg, doDisp(cfg, { action: 'tribunal_receber', execucao, itemId: item.id, ...res }))
                .catch((e) => log('Fechamento do mês (envio):', e.message));
            await espera(Math.max(3, Number(leitor.intervaloSegundos) || 8) * 1000);
        }
    }
}
