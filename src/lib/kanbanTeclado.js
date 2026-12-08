// Arrastar cartão do Kanban pelo teclado (dnd-kit): Espaço pega e solta,
// setas esquerda/direita levam à coluna vizinha, Esc cancela.
import { closestCorners, pointerWithin } from '@dnd-kit/core';

/** Coluna = área de soltar que não é cartão ordenável. */
const ehColuna = (c) => !c.data.current?.sortable;

/** Para o KeyboardSensor: seta lateral salta para o topo da coluna vizinha. */
export function colunaVizinha(event, { context: { droppableContainers, droppableRects, collisionRect } }) {
    const dir = event.code === 'ArrowRight' ? 1 : event.code === 'ArrowLeft' ? -1 : 0;
    if (!dir || !collisionRect) return undefined;
    event.preventDefault();
    const centro = collisionRect.left + collisionRect.width / 2;
    const alvo = droppableContainers.getEnabled()
        .filter(ehColuna)
        .map((c) => droppableRects.get(c.id))
        .filter((r) => r && (dir > 0 ? r.left > centro : r.right < centro))
        .sort((a, b) => (dir > 0 ? a.left - b.left : b.left - a.left))[0];
    if (!alvo) return undefined;
    return { x: alvo.left + (alvo.width - collisionRect.width) / 2, y: alvo.top + 8 };
}

/** Só Espaço pega e solta: Enter continua abrindo o cartão. */
export const opcoesTeclado = {
    coordinateGetter: colunaVizinha,
    keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space'] },
};

/**
 * Ponteiro dentro da coluna; sem ponteiro (teclado), a coluna que contém o
 * centro do cartão (o canto mais próximo escolheria o próprio cartão, que é
 * pequeno e está perto, em vez da coluna alta).
 */
export function colisaoKanban(args) {
    const p = pointerWithin(args);
    if (p.length) return p;
    const { collisionRect: r, droppableContainers, droppableRects } = args;
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const dentro = droppableContainers.filter(ehColuna).filter((c) => {
        const d = droppableRects.get(c.id);
        return d && x >= d.left && x <= d.right && y >= d.top && y <= d.bottom;
    });
    return dentro.length ? dentro.map((c) => ({ id: c.id, data: { droppableContainer: c, value: 0 } })) : closestCorners(args);
}

/** Textos do leitor de tela em português (o padrão do dnd-kit é em inglês). */
export const acessibilidadeKanban = {
    screenReaderInstructions: {
        draggable: 'Para mover o cartão, pressione Espaço, use as setas esquerda e direita para escolher a coluna e Espaço de novo para soltar. Esc cancela.',
    },
    announcements: {
        onDragStart: () => 'Cartão selecionado para mover.',
        onDragOver: ({ over }) => (over ? `Sobre a coluna ${over.data.current?.columnId ?? over.id}.` : 'Fora de qualquer coluna.'),
        onDragEnd: ({ over }) => (over ? `Cartão solto na coluna ${over.data.current?.columnId ?? over.id}.` : 'Cartão solto fora de qualquer coluna.'),
        onDragCancel: () => 'Movimento cancelado.',
    },
};
