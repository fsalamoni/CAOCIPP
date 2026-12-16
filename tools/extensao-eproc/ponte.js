// Ponte entre a tela do SIGO e a extensão. Roda só nas páginas do SIGO (manifest) e, logo depois de
// instalar ou atualizar a extensão, também nas abas do SIGO que já estavam abertas (fundo.mjs).
// A tela manda { sigoEproc: 'pedido', id, tipo, dados } por window.postMessage; a ponte
// repassa ao fundo da extensão e devolve { sigoEproc: 'resposta', id, resposta }.
// Ao carregar, avisa { sigoEproc: 'pronta', versao } para a tela não depender de um único teste.
// Só aceita mensagens da própria página (mesma janela e mesma origem).
(() => {
    // Uma ponte por página (o mundo isolado é o mesmo para o manifest e para a injeção do fundo).
    if (globalThis.__sigoPonteEproc) return;
    globalThis.__sigoPonteEproc = true;
    const TIPOS = new Set(['versao', 'estado', 'ler', 'sim_estado', 'sim_lista', 'sim_pagina', 'sim_baixar', 'sim_manter']);
    // Ponte de uma extensão recarregada fica órfã (sem chrome.runtime.id) e não pode responder:
    // se respondesse, a tela leria "não respondeu" antes da ponte nova.
    const viva = () => { try { return !!chrome.runtime?.id; } catch { return false; } };

    const ouvir = async (ev) => {
        if (ev.source !== window || ev.origin !== location.origin) return;
        const m = ev.data;
        if (!m || m.sigoEproc !== 'pedido' || typeof m.id !== 'string' || !TIPOS.has(m.tipo)) return;
        if (!viva()) { window.removeEventListener('message', ouvir); return; }
        let resposta;
        try {
            resposta = await chrome.runtime.sendMessage({ tipo: m.tipo, dados: m.dados ?? null });
        } catch {
            if (!viva()) { window.removeEventListener('message', ouvir); return; }
            resposta = { problema: 'recarregar', mensagem: 'A extensão foi atualizada ou reiniciada: recarregue esta página do SIGO.' };
        }
        window.postMessage({ sigoEproc: 'resposta', id: m.id, resposta: resposta ?? { problema: 'recarregar' } }, location.origin);
    };
    window.addEventListener('message', ouvir);
    window.postMessage({ sigoEproc: 'pronta', versao: chrome.runtime.getManifest().version }, location.origin);
})();
