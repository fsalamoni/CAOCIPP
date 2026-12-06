// ============================================================================
// novaVersao — avisa quando há um SIGO mais novo no ar.
// ----------------------------------------------------------------------------
// O build grava /versao.json com a versão (commit ou hora do build) e a mesma
// versão vai dentro do código. Ao voltar à aba e a cada 10 minutos, a tela
// compara; se mudou, avisa uma vez. Não recarrega sozinha: quem está
// escrevendo escolhe a hora de atualizar.
// ============================================================================

const DEZ_MIN = 10 * 60 * 1000;

/** Versão publicada (ou null se não deu para ler). */
export async function versaoNoAr(buscar = globalThis.fetch) {
    try {
        const r = await buscar('/versao.json', { cache: 'no-store' });
        if (!r.ok) return null;
        const j = await r.json();
        return typeof j?.versao === 'string' && j.versao ? j.versao : null;
    } catch { return null; }
}

/** Confere agora; chama `aoMudar` uma vez só, quando a versão no ar for outra. Devolve o conferidor. */
export function criarConferidor(atual, aoMudar, buscar) {
    let avisado = false;
    return async () => {
        if (avisado || !atual) return false;
        const v = await versaoNoAr(buscar);
        if (v && v !== atual) { avisado = true; aoMudar(v); return true; }
        return false;
    };
}

/** Liga a conferência na volta à aba e a cada 10 minutos (navegador). */
export function iniciarAvisoDeVersao(atual, aoMudar) {
    const conferir = criarConferidor(atual, aoMudar);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') conferir(); });
    setInterval(() => { if (document.visibilityState === 'visible') conferir(); }, DEZ_MIN);
}
