import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Background, Controls, Handle, MarkerType, Position, ReactFlow, applyEdgeChanges, applyNodeChanges } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { LayoutGrid } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ehEspera, seguintes } from '@/lib/secretariaRito';
import { desenharFluxo, rotuloSaida } from '@/lib/fluxoBpmn';

// Edição do rito no desenho (onda 5 da pesquisa de repositórios, React Flow/xyflow, MIT):
// arrastar da bolinha à direita de uma fase até outra liga as duas; selecionar uma seta e
// apertar Delete (ou Backspace) desliga. As posições vêm do mesmo arranjo do desenho de
// leitura (desenharFluxo: uma raia por unidade, da esquerda para a direita), refeito a
// cada mudança; arrastar uma fase só muda a vista, e "Arrumar" volta ao arranjo e ao zoom inicial. Clicar
// numa fase abre o cartão dela na lista. O resto (condição de cada saída, ações, prazos)
// continua no cartão: o desenho só liga e desliga.

function NoFase({ data, selected }) {
    return (
        <div className={`h-full w-full rounded-lg border-[1.5px] px-2 py-1.5 text-center text-[11px] leading-tight shadow-sm ${data.espera ? 'border-dashed' : ''} ${selected || data.atual ? 'border-indigo-600 ring-2 ring-indigo-300 dark:border-indigo-400 dark:ring-indigo-800' : 'border-[#2c6aa8] dark:border-[#7fb2e6]'} ${data.alerta ? 'outline outline-2 outline-offset-2 outline-amber-500' : ''} bg-[#eef5fc] text-slate-900 dark:bg-[#1c2f47] dark:text-slate-50`}>
            <Handle type="target" position={Position.Left} className="!h-3 !w-3 !bg-slate-500" />
            <span className="font-semibold">{data.nome}</span>
            {data.prazo ? <span className="block text-[10px] text-slate-600 dark:text-slate-300">{data.prazo} dias</span> : null}
            {data.final ? <span className="block text-[10px] text-red-700 dark:text-red-300">fim</span> : null}
            {data.espera ? <span className="block text-[10px] text-slate-600 dark:text-slate-300">espera (volta para quem a chamou)</span> : null}
            {!data.espera && <Handle type="source" position={Position.Right} className="!h-3.5 !w-3.5 !bg-indigo-600" title="Arraste até outra fase para ligar" />}
        </div>
    );
}

function NoRaia({ data }) {
    return (
        <div className="h-full w-full rounded border border-slate-300 bg-white/70 dark:border-slate-700 dark:bg-slate-900/60">
            <span className="absolute left-1 top-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{data.nome || 'Sem unidade'}</span>
        </div>
    );
}

const TIPOS = { fase: NoFase, raia: NoRaia };
// Zoom ao abrir e ao arrumar: o rito inteiro se couber, sem ficar ilegível (rito grande se percorre arrastando o fundo).
const AJUSTE = { minZoom: 0.6, maxZoom: 1 };

/** Nós (raias ao fundo e fases) e setas a partir das fases, no arranjo do desenho de leitura. */
export function montarGrafo(fases, atual, alertas) {
    const g = desenharFluxo(fases, (f) => f.raia || '', Infinity, { acoes: false });
    const raias = g.raias.map((r, k) => ({
        id: `raia-${k}`, type: 'raia', position: { x: r.x, y: r.y }, data: { nome: r.nome },
        style: { width: r.largura, height: r.altura }, draggable: false, selectable: false, connectable: false, focusable: false, deletable: false, zIndex: -1,
    }));
    const nos = g.tarefas.map((t) => {
        const f = fases[t.indice];
        return {
            // Fase não se apaga pelo desenho (Delete levaria junto todas as setas dela): remover é no cartão.
            id: f.id, type: 'fase', position: { x: t.x, y: t.y }, style: { width: t.w, height: t.h }, deletable: false,
            data: { nome: f.nome, prazo: f.prazo_dias || null, final: seguintes(fases, t.indice).length === 0, espera: ehEspera(fases, t.indice), atual: atual === f.id, alerta: alertas?.has?.(f.id) },
            ariaLabel: `Fase ${f.nome}`,
        };
    });
    const setas = fases.flatMap((f, i) => seguintes(fases, i).map((para) => {
        const volta = ehEspera(fases, i);
        const rot = volta ? 'volta' : rotuloSaida(f, para, fases);
        return {
            id: `${f.id}->${para}`, source: f.id, target: para, type: 'smoothstep', deletable: !volta,
            label: rot ? (rot.length > 40 ? `${rot.slice(0, 39)}…` : rot) : undefined,
            markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
            style: volta ? { strokeDasharray: '5 4' } : undefined,
            ariaLabel: `Seta de ${f.nome} para ${fases.find((x) => x.id === para)?.nome || ''}${volta ? ' (volta da espera)' : ''}`,
        };
    }));
    return { nos: [...raias, ...nos], setas, largura: g.largura, altura: g.altura };
}

export default function EditorFluxoRito({ fases, atual, alertas, onLigar, onDesligar, onSelecionar, altura = '62vh' }) {
    const grafo = useMemo(() => montarGrafo(fases, atual, alertas), [fases, atual, alertas]);
    const [nos, setNos] = useState(grafo.nos);
    // O arranjo é refeito a cada mudança nas fases (ligar, desligar, renomear): o desenho "se arruma sozinho".
    // As setas ficam em estado só para a seleção (Delete apaga a selecionada); ligar e desligar passam pelas fases.
    const [setas, setSetas] = useState(grafo.setas);
    const [vista, setVista] = useState(null);
    const arrumar = () => { setNos(grafo.nos); vista?.fitView(AJUSTE); };
    useEffect(() => { setNos(grafo.nos); setSetas(grafo.setas); }, [grafo]);
    const [escuro, setEscuro] = useState(() => typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));
    useEffect(() => {
        const mo = new MutationObserver(() => setEscuro(document.documentElement.classList.contains('dark')));
        mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        return () => mo.disconnect();
    }, []);
    const aoMudarNos = useCallback((m) => setNos((n) => applyNodeChanges(m.filter((x) => x.type === 'position' || x.type === 'select' || x.type === 'dimensions'), n)), []);
    const aoMudarSetas = useCallback((m) => setSetas((e) => applyEdgeChanges(m.filter((x) => x.type === 'select'), e)), []);
    const aoLigar = useCallback((c) => { if (c.source && c.target) onLigar(c.source, c.target); }, [onLigar]);
    const aoApagarSetas = useCallback((ss) => onDesligar(ss.map((s) => [s.source, s.target])), [onDesligar]);
    const ligacaoValida = useCallback((c) => c.source !== c.target && !grafo.setas.some((s) => s.source === c.source && s.target === c.target), [grafo]);

    return (
        <div>
            <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <p className="flex-1 min-w-[14rem]">Arraste da bolinha à direita de uma fase até outra para ligar. Selecione uma seta e aperte <kbd>Delete</kbd> para desligar. Clique numa fase para abrir o cartão dela (condição de cada saída, ações, prazos).</p>
                <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={arrumar}><LayoutGrid className="w-3.5 h-3.5" aria-hidden /> Arrumar</Button>
            </div>
            <div style={{ height: altura }} className="rounded-md border border-slate-200 dark:border-slate-700" data-testid="editor-fluxo">
                <ReactFlow
                    nodes={nos} edges={setas} onEdgesChange={aoMudarSetas} nodeTypes={TIPOS} colorMode={escuro ? 'dark' : 'light'}
                    onNodesChange={aoMudarNos} onConnect={aoLigar} onEdgesDelete={aoApagarSetas} isValidConnection={ligacaoValida}
                    onNodeClick={(_e, n) => n.type === 'fase' && onSelecionar?.(n.id)}
                    deleteKeyCode={['Delete', 'Backspace']} onInit={setVista} fitView fitViewOptions={AJUSTE} minZoom={0.2} maxZoom={2}
                    ariaLabelConfig={{ 'node.a11yDescription.default': 'Fase do rito. Enter seleciona; setas do teclado movem na vista.' }}>
                    <Background gap={16} size={1} />
                    <Controls showInteractive={false} />
                </ReactFlow>
            </div>
        </div>
    );
}
