// Ponte entre a tela do SIGO e a extensão. Roda só nas páginas do SIGO (manifest).
// A tela manda { sigoEproc: 'pedido', id, tipo, dados } por window.postMessage; a ponte
// repassa ao fundo da extensão e devolve { sigoEproc: 'resposta', id, resposta }.
// Só aceita mensagens da própria página (mesma janela e mesma origem).
const TIPOS = new Set(['versao', 'estado', 'ler']);

window.addEventListener('message', async (ev) => {
    if (ev.source !== window || ev.origin !== location.origin) return;
    const m = ev.data;
    if (!m || m.sigoEproc !== 'pedido' || typeof m.id !== 'string' || !TIPOS.has(m.tipo)) return;
    let resposta;
    try {
        resposta = await chrome.runtime.sendMessage({ tipo: m.tipo, dados: m.dados ?? null });
    } catch {
        resposta = { problema: 'recarregar', mensagem: 'A extensão foi atualizada ou reiniciada: recarregue esta página do SIGO.' };
    }
    window.postMessage({ sigoEproc: 'resposta', id: m.id, resposta: resposta ?? { problema: 'recarregar' } }, location.origin);
});
