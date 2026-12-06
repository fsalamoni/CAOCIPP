// ============================================================================
// telaRegistro — erros e rapidez das telas, contados ao servidor (telaRegistro).
// ----------------------------------------------------------------------------
// Erro que ninguém tratou (a tela "Ops! Algo deu errado", promessa rejeitada
// solta) vira ocorrência da plataforma; os tempos do web-vitals da abertura de
// cada página somam no Diagnóstico e saúde. Só com a pessoa logada, só em
// produção (ou com VITE_RELATAR_TELA=true, para os e2e), sem conteúdo de
// processo: o servidor ainda mascara e-mails e números e guarda só a página.
// As funções puras ficam no topo, testadas em telaRegistro.test.js.
// ============================================================================

/** Erros que não são do SIGO ou não dizem nada: extensão, script de outro site, ruído do navegador. */
const RUIDO = [/ResizeObserver loop/i, /^Script error\.?$/i, /Non-Error promise rejection captured/i, /AbortError/i, /The user aborted a request/i];

/** Vale relatar este erro? Pura. */
export function deveRelatar({ mensagem, pilha, online = true }) {
    const m = String(mensagem || '');
    if (!m) return false;
    if (RUIDO.some((r) => r.test(m))) return false;
    if (/chrome-extension:|moz-extension:|safari-extension:/.test(String(pilha || ''))) return false;
    if (!online && /fetch|network|rede|Failed to load/i.test(m)) return false;
    return true;
}

/** "Chrome 131 · Windows" a partir do userAgent, sem o resto. Pura. */
export function resumoNavegador(ua) {
    const s = String(ua || '');
    const nav = (/Edg\/(\d+)/.exec(s) && `Edge ${/Edg\/(\d+)/.exec(s)[1]}`)
        || (/Firefox\/(\d+)/.exec(s) && `Firefox ${/Firefox\/(\d+)/.exec(s)[1]}`)
        || (/Chrome\/(\d+)/.exec(s) && `Chrome ${/Chrome\/(\d+)/.exec(s)[1]}`)
        || (/Version\/(\d+).*Safari/.exec(s) && `Safari ${/Version\/(\d+)/.exec(s)[1]}`)
        || 'Outro navegador';
    const so = /Windows/.test(s) ? 'Windows' : /Android/.test(s) ? 'Android' : /iPhone|iPad/.test(s) ? 'iOS' : /Mac OS/.test(s) ? 'macOS' : /Linux/.test(s) ? 'Linux' : '';
    return so ? `${nav} · ${so}` : nav;
}

const MAX_POR_SESSAO = 10;
const ativo = () => import.meta.env.PROD || import.meta.env.VITE_RELATAR_TELA === 'true';
const enviados = new Set();

async function chamar(dados) {
    const { auth, functions } = await import('@/config/firebase');
    if (!auth.currentUser) return;
    const { httpsCallable } = await import('firebase/functions');
    await httpsCallable(functions, 'telaRegistro')(dados);
}

/** Conta ao servidor um erro de tela. `origem`: 'tela' (a tela parou) ou 'solto'. Nunca lança. */
export function relatarErroTela(erro, origem = 'solto') {
    try {
        if (!ativo()) return;
        const mensagem = String(erro?.message || erro || '').slice(0, 500);
        const pilha = String(erro?.stack || '').slice(0, 4000);
        if (!deveRelatar({ mensagem, pilha, online: navigator.onLine !== false })) return;
        const chave = `${mensagem.slice(0, 120)}|${pilha.split('\n')[1] || ''}`;
        if (enviados.has(chave) || enviados.size >= MAX_POR_SESSAO) return;
        enviados.add(chave);
        chamar({
            action: 'erro', origem, mensagem, pilha,
            pagina: window.location.pathname,
            navegador: resumoNavegador(navigator.userAgent),
            versao: import.meta.env.VITE_SIGO_COMMIT ? String(import.meta.env.VITE_SIGO_COMMIT).slice(0, 7) : '',
        }).catch(() => { /* sem rede ou sem conta: fica só no console */ });
    } catch { /* relatar nunca pode quebrar a tela */ }
}

/** Liga o relato de erros soltos e a medição de rapidez da página. Chamado uma vez em main.jsx. */
export function iniciarRegistroTela() {
    if (!ativo() || typeof window === 'undefined') return;
    window.addEventListener('error', (e) => relatarErroTela(e.error || e.message));
    window.addEventListener('unhandledrejection', (e) => relatarErroTela(e.reason));

    // Rapidez: o web-vitals mede a abertura desta página (LCP, FCP, TTFB) e a
    // resposta aos cliques (INP) e a estabilidade (CLS) até a aba sair da
    // frente. Manda tudo uma vez, quando a aba fica oculta pela primeira vez.
    const medidas = new Map();
    let pagina = window.location.pathname;
    const guardar = (m) => medidas.set(m.name, { nome: m.name, valor: m.value, nota: m.rating });
    import('web-vitals').then(({ onLCP, onFCP, onTTFB, onINP, onCLS }) => {
        [onLCP, onFCP, onTTFB, onINP, onCLS].forEach((f) => f(guardar));
        const enviar = () => {
            if (document.visibilityState !== 'hidden' || !medidas.size) return;
            document.removeEventListener('visibilitychange', enviar);
            chamar({ action: 'desempenho', pagina, largura: window.innerWidth, medidas: [...medidas.values()] }).catch(() => {});
        };
        // Registrado depois do web-vitals: roda depois dele entregar INP e CLS.
        document.addEventListener('visibilitychange', enviar);
    }).catch(() => { /* sem o pedaço do web-vitals: só não mede */ });
}
