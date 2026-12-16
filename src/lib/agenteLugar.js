/**
 * Lugar do Agente na tela (docs/LABORATORIO.md 6.11): onde a pessoa deixou o personagem e a janela.
 *
 * Guardado por pessoa em userPreferences/{uid}.agente_tela_lugar (vale em qualquer computador) e,
 * como cópia rápida, no localStorage. As posições são FRAÇÕES (0 a 1) do espaço livre da tela, não
 * pixels: numa tela menor ou com a janela do navegador redimensionada, o personagem continua no mesmo
 * ponto relativo (encostado à direita segue à direita) e nunca fica fora da tela.
 *
 *   { px, py }       personagem (canto de cima à esquerda) dentro de (largura - lado) x (altura - lado)
 *   { jx, jy }       janela aberta, dentro de (largura - w) x (altura - h); null = abre junto do personagem
 *   { w, h }         tamanho da janela em px
 *
 * A janela abre por cima do personagem, presa ao canto dele que fica do lado da borda mais próxima;
 * arrastada, o personagem passa para o canto correspondente da janela. Assim abre e fecha no mesmo lugar.
 */
export const MARGEM = 8;
export const CANTO = 24;
export const JANELA_PADRAO = { w: 420, h: 600 };
const JANELA_MIN = { w: 320, h: 360 };

const fracao = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : null);
const medida = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(v, 4000) : null);
const prender = (v, min, max) => Math.max(min, Math.min(v, max));
const livre = (total, tamanho) => Math.max(0, total - tamanho - 2 * MARGEM);

/** Lugar válido ou null (dado vindo do servidor ou do navegador não é confiável). */
export function normalizarLugar(l) {
    if (!l || typeof l !== 'object') return null;
    const px = fracao(l.px); const py = fracao(l.py);
    const jx = fracao(l.jx); const jy = fracao(l.jy);
    const w = medida(l.w); const h = medida(l.h);
    if (px === null && py === null && w === null && h === null) return null;
    return {
        px, py,
        jx: jx !== null && jy !== null ? jx : null,
        jy: jx !== null && jy !== null ? jy : null,
        w, h,
    };
}

/** Tamanho da janela que cabe na tela. */
export function tamanhoJanela(lugar, tela) {
    return {
        w: Math.round(prender(lugar?.w || JANELA_PADRAO.w, Math.min(JANELA_MIN.w, tela.w - 2 * MARGEM), tela.w - 2 * MARGEM)),
        h: Math.round(prender(lugar?.h || JANELA_PADRAO.h, Math.min(JANELA_MIN.h, tela.h - 2 * MARGEM), tela.h - 2 * MARGEM)),
    };
}

/** Ponto (px) do personagem: o guardado ou o canto escolhido pelo órgão. */
export function pontoPersonagem(lugar, tela, lado, esquerda) {
    if (lugar?.px !== null && lugar?.px !== undefined && lugar?.py !== null && lugar?.py !== undefined) {
        return { left: Math.round(MARGEM + lugar.px * livre(tela.w, lado)), top: Math.round(MARGEM + lugar.py * livre(tela.h, lado)) };
    }
    return { left: esquerda ? CANTO : Math.max(MARGEM, tela.w - lado - CANTO), top: Math.max(MARGEM, tela.h - lado - CANTO) };
}

/** Prende um ponto (px) de uma caixa dentro da tela. */
export function dentroDaTela(p, w, h, tela) {
    return {
        left: Math.round(prender(p.left, MARGEM, Math.max(MARGEM, tela.w - w - MARGEM))),
        top: Math.round(prender(p.top, MARGEM, Math.max(MARGEM, tela.h - h - MARGEM))),
    };
}

/** Janela presa ao personagem, pelo canto dele do lado da borda mais próxima. */
export function janelaDoPersonagem(p, lado, tam, tela) {
    const direita = p.left + lado / 2 > tela.w / 2;
    const baixo = p.top + lado / 2 > tela.h / 2;
    return dentroDaTela({ left: direita ? p.left + lado - tam.w : p.left, top: baixo ? p.top + lado - tam.h : p.top }, tam.w, tam.h, tela);
}

/** Personagem no canto da janela do lado da borda mais próxima (ao fechar fica onde a janela estava). */
export function personagemDaJanela(j, tam, lado, tela) {
    const direita = j.left + tam.w / 2 > tela.w / 2;
    const baixo = j.top + tam.h / 2 > tela.h / 2;
    return dentroDaTela({ left: direita ? j.left + tam.w - lado : j.left, top: baixo ? j.top + tam.h - lado : j.top }, lado, lado, tela);
}

/** Ponto (px) da janela: o guardado ou junto do personagem. */
export function pontoJanela(lugar, tela, tam, personagem, lado) {
    if (lugar?.jx !== null && lugar?.jx !== undefined) {
        return { left: Math.round(MARGEM + lugar.jx * livre(tela.w, tam.w)), top: Math.round(MARGEM + lugar.jy * livre(tela.h, tam.h)) };
    }
    return janelaDoPersonagem(personagem, lado, tam, tela);
}

const fr = (pos, total, tamanho) => { const l = livre(total, tamanho); return l ? Math.round(((pos - MARGEM) / l) * 10000) / 10000 : 0; };

/** Lugar depois de soltar o personagem: a janela volta a abrir junto dele. */
export function lugarDoPersonagem(p, lado, tam, tela) {
    const q = dentroDaTela(p, lado, lado, tela);
    return normalizarLugar({ px: fr(q.left, tela.w, lado), py: fr(q.top, tela.h, lado), jx: null, jy: null, w: tam.w, h: tam.h });
}

/** Lugar depois de mover ou redimensionar a janela: guarda a janela e leva o personagem ao canto dela. */
export function lugarDaJanela(j, tam, lado, tela) {
    const q = dentroDaTela(j, tam.w, tam.h, tela);
    const p = personagemDaJanela(q, tam, lado, tela);
    return normalizarLugar({ px: fr(p.left, tela.w, lado), py: fr(p.top, tela.h, lado), jx: fr(q.left, tela.w, tam.w), jy: fr(q.top, tela.h, tam.h), w: tam.w, h: tam.h });
}

/** Personagem perto do pé da tela: a página ganha respiro embaixo para o fim da lista rolar para fora dele. */
export const pertoDoPe = (p, lado, tela) => p.top + lado >= tela.h - lado - 48;
