// ============================================================================
// atalhosTeclado — atalhos que valem em qualquer lista da plataforma.
// ----------------------------------------------------------------------------
//   /     vai para o campo de busca da tela
//   J  K  desce e sobe nas linhas da lista (Enter abre a linha)
// Sem marcação por tela: a busca é o campo marcado com data-atalho-busca, ou o
// primeiro campo de busca visível fora de diálogo; as linhas são as linhas de
// tabela focáveis (tr com tabindex) e os links que abrem um processo
// (a[data-abrir]) ou marcados com data-atalho-linha. O painel "?" fica em
// CommandPalette.jsx.
// ============================================================================

/** Foco em campo de texto: atalhos de uma letra não valem ali. */
export function ehCampo(el) {
    if (!el) return false;
    const tag = el.tagName?.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || !!el.isContentEditable;
}

const visivel = (el) => !!(el.offsetParent || el.getClientRects().length) && !el.closest('[role="dialog"],[aria-hidden="true"]');

const BUSCA = '[data-atalho-busca], input[type="search"], input[placeholder^="Buscar"], input[placeholder^="Procurar"], input[aria-label^="Buscar"]';
const LINHA = 'tr[tabindex="0"], a[data-abrir], [data-atalho-linha]';

/** Leva o foco ao campo de busca da tela. Devolve true se achou. */
export function focarBusca(doc = document) {
    const campo = [...doc.querySelectorAll(BUSCA)].find((el) => visivel(el) && !el.disabled);
    if (!campo) return false;
    campo.focus();
    campo.select?.();
    return true;
}

/** Próximo índice na lista ao andar `passo` (sem foco numa linha, começa da primeira). Pura. */
export function proximoIndice(atual, total, passo) {
    if (total <= 0) return -1;
    if (atual < 0) return passo > 0 ? 0 : total - 1;
    return Math.min(total - 1, Math.max(0, atual + passo));
}

/** Move o foco para a linha seguinte (passo 1) ou anterior (-1). Devolve true se moveu. */
export function moverNaLista(passo, doc = document) {
    const linhas = [...doc.querySelectorAll(LINHA)].filter(visivel);
    const atual = linhas.findIndex((el) => el === doc.activeElement || el.contains(doc.activeElement));
    const i = proximoIndice(atual, linhas.length, passo);
    if (i < 0) return false;
    linhas[i].focus();
    linhas[i].scrollIntoView?.({ block: 'nearest' });
    return true;
}
