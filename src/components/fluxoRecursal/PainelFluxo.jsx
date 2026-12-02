import React, { useMemo, useState } from 'react';
import { DndContext, DragOverlay, PointerSensor, KeyboardSensor, useDraggable, useDroppable, useSensor, useSensors, pointerWithin } from '@dnd-kit/core';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, Loader2, Lock, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { secProcesso } from '@/services/secretariaService';
import { campoDoCaso, colunaDaFase, etiquetasDoCaso, prazoDoCaso, temaDaColuna } from '@/lib/fluxoRecursal';
import { Etiqueta, SeloPrazo } from './comum';
import { MarcarProcesso } from '@/components/secretaria/AcoesEmBloco';
import { usePrefetchProcesso } from '@/hooks/usePrefetchProcesso';

// Cartões desenhados por coluna de cada vez: com milhares de casos, desenhar todos travava a tela.
export const CARTOES_POR_VEZ = 40;

const SEM_COLUNA = '__sem_coluna__';

/**
 * Painel (kanban) do Fluxo Recursal: as colunas configuradas pelo órgão, cada
 * uma reunindo fases do rito. Arrastar um cartão só solta nas colunas para onde
 * o rito deixa ir; ao soltar, o servidor confere o que falta (ações obrigatórias,
 * quem pode concluir, condição da saída) e, se faltar algo, a tela diz o quê e
 * oferece abrir o caso.
 */
export default function PainelFluxo({ orgId, cfg, casos, estado, onAbrir, onVer = onAbrir, selecao = null }) {
    const sensores = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));
    const [arrastando, setArrastando] = useState(null);
    const [mover, setMover] = useState(null); // { caso, coluna, destinos }
    const colunas = useMemo(() => {
        const mapa = Object.fromEntries(cfg.colunas.map((c) => [c.id, []]));
        const sem = [];
        for (const c of casos) (c.coluna && mapa[c.coluna] ? mapa[c.coluna] : sem).push(c);
        return [...cfg.colunas.map((c) => ({ ...c, casos: mapa[c.id] })), ...(sem.length ? [{ id: SEM_COLUNA, nome: 'Sem coluna', cor: '#94a3b8', fases: [], casos: sem }] : [])];
    }, [cfg.colunas, casos]);
    const destinosNaColuna = (caso, colunaId) => (caso?.destinos || []).filter((d) => colunaDaFase(cfg.colunas, d) === colunaId);
    const nomes = useMemo(() => Object.fromEntries((estado.membros || []).map((m) => [m.uid, m.nome])), [estado.membros]);
    const unidades = useMemo(() => Object.fromEntries((estado.unidades || []).map((u) => [u.id, u.sigla || u.nome])), [estado.unidades]);

    const aoSoltar = ({ active, over }) => {
        const caso = casos.find((c) => c.id === active.id);
        setArrastando(null);
        if (!caso || !over || over.id === caso.coluna) return;
        const destinos = destinosNaColuna(caso, over.id);
        if (!destinos.length) {
            toast.error(`Pelo rito, ${caso.numero} não vai de ${caso.fase_nome} para ${cfg.colunas.find((c) => c.id === over.id)?.nome || 'essa coluna'}.`);
            return;
        }
        setMover({ caso, coluna: cfg.colunas.find((c) => c.id === over.id), destinos });
    };

    if (!casos.length) {
        return <p className="rounded-lg border border-dashed border-slate-300 dark:border-slate-600 p-6 text-center text-slate-600 dark:text-slate-300">Nenhum caso aqui. Use "Novo caso" ou "Importar", ou limpe os filtros.</p>;
    }

    return (
        <>
            <DndContext sensors={sensores} collisionDetection={pointerWithin}
                onDragStart={({ active }) => setArrastando(casos.find((c) => c.id === active.id) || null)}
                onDragCancel={() => setArrastando(null)} onDragEnd={aoSoltar}>
                <div className="grid gap-3 overflow-x-auto pb-2" style={{ gridTemplateColumns: `repeat(${colunas.length}, minmax(220px, 1fr))` }}>
                    {colunas.map((col) => (
                        <Coluna key={col.id} col={col} cfg={cfg} nomes={nomes} unidades={unidades} onAbrir={onVer} selecao={selecao} orgId={orgId}
                            alvo={arrastando ? (col.id === arrastando.coluna ? 'origem' : destinosNaColuna(arrastando, col.id).length ? 'pode' : 'nao') : null} />
                    ))}
                </div>
                <DragOverlay dropAnimation={null}>{arrastando ? <Cartao caso={arrastando} cfg={cfg} nomes={nomes} unidades={unidades} sobre /> : null}</DragOverlay>
            </DndContext>
            {mover && <MoverCaso orgId={orgId} {...mover} onAbrir={onAbrir} onFechar={() => setMover(null)} />}
        </>
    );
}

function Coluna({ col, cfg, nomes, unidades, onAbrir, alvo, selecao, orgId }) {
    // Marcar a coluna inteira: só os casos que a pessoa pode movimentar em bloco.
    const marcaveis = selecao?.ativo ? col.casos.filter(selecao.podeMarcar) : [];
    const todosDaColuna = marcaveis.length > 0 && marcaveis.every((c) => selecao.marcado(c.id));
    const { setNodeRef, isOver } = useDroppable({ id: col.id, disabled: alvo === 'nao' || col.id === SEM_COLUNA });
    const [ate, setAte] = useState(CARTOES_POR_VEZ);
    const resta = col.casos.length - ate;
    return (
        <section ref={setNodeRef} data-coluna={col.id} style={temaDaColuna(col.cor)} aria-label={`${col.nome}: ${col.casos.length} ${col.casos.length === 1 ? 'caso' : 'casos'}`}
            className={`flex flex-col rounded-lg border min-h-[12rem] bg-[var(--fr-fundo)] border-[var(--fr-borda)] dark:bg-[var(--fr-fundo-escuro)] dark:border-[var(--fr-borda-escuro)] transition-opacity
                ${alvo === 'nao' ? 'opacity-50' : ''} ${alvo === 'pode' ? 'ring-2 ring-[var(--fr-cor)]' : ''} ${isOver && alvo === 'pode' ? 'ring-4' : ''}`}>
            <header className="flex items-center gap-2 rounded-t-lg border-b px-3 py-2 bg-[var(--fr-cab)] border-[var(--fr-borda)] text-[var(--fr-texto)] dark:bg-[var(--fr-cab-escuro)] dark:border-[var(--fr-borda-escuro)] dark:text-[var(--fr-texto-escuro)]">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--fr-cor)] shrink-0" aria-hidden />
                <h2 className="text-sm font-semibold truncate" title={col.nome}>{col.nome}</h2>
                <span className="ml-auto text-xs font-medium tabular-nums">{col.casos.length}</span>
                {marcaveis.length > 0 && (
                    <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={todosDaColuna} aria-label={`Selecionar os casos de ${col.nome}`}
                        onChange={() => selecao.marcarVarios(marcaveis, !todosDaColuna)} />
                )}
            </header>
            <div className="flex-1 space-y-2 p-2">
                {col.casos.slice(0, ate).map((c) => <CartaoArrastavel key={c.id} caso={c} cfg={cfg} nomes={nomes} unidades={unidades} onAbrir={onAbrir} selecao={selecao} orgId={orgId} variasFases={(col.fases || []).length > 1} />)}
                {resta > 0 && (
                    <Button type="button" variant="ghost" size="sm" className="w-full text-[var(--fr-texto)] dark:text-[var(--fr-texto-escuro)]" onClick={() => setAte((n) => n + CARTOES_POR_VEZ * 5)}>
                        Mostrar mais {Math.min(resta, CARTOES_POR_VEZ * 5)} de {resta}
                    </Button>
                )}
                {!col.casos.length && <p className="px-1 py-4 text-center text-xs text-slate-600 dark:text-slate-300">Nenhum caso</p>}
            </div>
        </section>
    );
}

function CartaoArrastavel({ caso, onAbrir, ...resto }) {
    const pode = caso.pode_agir && caso.destinos.length > 0;
    const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: caso.id, disabled: !pode });
    return (
        <div ref={setNodeRef} data-caso={caso.id} {...attributes} {...listeners} className={isDragging ? 'opacity-40' : ''}>
            <Cartao caso={caso} onAbrir={onAbrir} travado={!pode} {...resto} />
        </div>
    );
}

function Cartao({ caso, cfg, nomes, unidades, onAbrir, sobre = false, travado = false, variasFases = false, selecao = null, orgId }) {
    const antecipar = usePrefetchProcesso(orgId);
    const campos = cfg.cartao.campos.map((id) => campoDoCaso(caso, id)).filter((c) => c && c.texto);
    const etiquetas = etiquetasDoCaso(cfg, caso);
    return (
        <article className={`flex items-start gap-2 rounded-md border bg-card p-2.5 text-sm shadow-sm ${sobre ? 'shadow-lg rotate-1' : 'hover:border-slate-400 dark:hover:border-slate-500'} ${selecao?.marcado(caso.id) ? 'border-indigo-500 ring-1 ring-indigo-500' : 'border-slate-200 dark:border-slate-700'}`}>
            {selecao && !sobre && <MarcarProcesso selecao={selecao} p={caso} className="mt-0.5" />}
            <button type="button" onClick={() => onAbrir?.(caso.id)} {...(sobre ? {} : antecipar(caso.id))} className="block min-w-0 flex-1 text-left rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                <div className="flex items-start gap-1.5">
                    <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 break-all">{caso.numero}</span>
                    {caso.urgente && <AlertTriangle className="w-3.5 h-3.5 text-red-700 dark:text-red-400 shrink-0" aria-label="Urgente" />}
                    {travado && <Lock className="w-3 h-3 ml-auto text-slate-400 shrink-0" aria-label="Você não movimenta este caso agora" />}
                </div>
                {campos.map((c) => <p key={c.id} className="mt-0.5 text-slate-700 dark:text-slate-200 truncate" title={c.texto}>{c.texto}</p>)}
                {!campos.length && caso.assunto && <p className="mt-0.5 text-slate-700 dark:text-slate-200 line-clamp-2">{caso.assunto}</p>}
                {variasFases && <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{caso.fase_nome}</p>}
                {(etiquetas.length > 0 || prazoDoCaso(cfg, caso)) && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                        <SeloPrazo cfg={cfg} caso={caso} />
                        {etiquetas.map((e) => <Etiqueta key={`${e.campo}=${e.valor}`} e={e} />)}
                    </div>
                )}
                <p className="mt-1.5 flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400 truncate">
                    <User className="w-3 h-3 shrink-0" aria-hidden />
                    {caso.responsavel_uid ? nomes[caso.responsavel_uid] || 'Responsável' : 'Sem responsável'} · {unidades[caso.unidade_atual] || ''}
                </p>
            </button>
        </article>
    );
}

/**
 * Confirma a ida para a coluna: escolhe a fase (se a coluna reúne mais de uma
 * para onde o rito deixa ir) e manda ao servidor, que confere tudo. Se o rito
 * pedir motivo (saída contra a condição), pede aqui; se faltar algo na fase,
 * oferece abrir o caso.
 */
function MoverCaso({ orgId, caso, coluna, destinos, onAbrir, onFechar }) {
    const qc = useQueryClient();
    const [fase, setFase] = useState(destinos[0].id);
    const [motivo, setMotivo] = useState('');
    const [pedeMotivo, setPedeMotivo] = useState(false);
    const [erro, setErro] = useState('');
    const [salvando, setSalvando] = useState(false);
    const confirmar = async () => {
        setSalvando(true);
        setErro('');
        try {
            await secProcesso(orgId, 'avancarFase', { id: caso.id, version: caso.version, fase_id: fase, ...(motivo.trim() ? { motivo: motivo.trim() } : {}) });
            toast.success(`${caso.numero} foi para ${destinos.find((d) => d.id === fase)?.nome}`);
            await qc.invalidateQueries({ queryKey: ['sec-processos', orgId] });
            onFechar();
        } catch (e) {
            const msg = e?.message || 'Não foi possível mover';
            if (/Informe o motivo/i.test(msg)) setPedeMotivo(true);
            setErro(msg);
        } finally { setSalvando(false); }
    };
    return (
        <Dialog open onOpenChange={(o) => !o && onFechar()}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle>Levar {caso.numero} para {coluna?.nome}</DialogTitle>
                    <DialogDescription>Hoje em {caso.fase_nome}. O rito confere o que a fase pede antes de seguir; a mudança entra na timeline do processo.</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                    {destinos.length > 1 && (
                        <fieldset className="space-y-1">
                            <legend className="text-sm font-medium">Para qual fase</legend>
                            {destinos.map((d) => (
                                <label key={d.id} className="flex items-center gap-2 text-sm"><input type="radio" name="fase" checked={fase === d.id} onChange={() => setFase(d.id)} /> {d.nome}</label>
                            ))}
                        </fieldset>
                    )}
                    {pedeMotivo && (
                        <div>
                            <Label htmlFor="fr-motivo">Motivo</Label>
                            <Textarea id="fr-motivo" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                        </div>
                    )}
                    {erro && <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">{erro}</p>}
                </div>
                <DialogFooter className="gap-2">
                    {erro && !pedeMotivo && <Button variant="outline" onClick={() => { onFechar(); onAbrir(caso.id); }}>Abrir o caso</Button>}
                    <Button variant="outline" onClick={onFechar}>Cancelar</Button>
                    <Button onClick={confirmar} disabled={salvando || (pedeMotivo && motivo.trim().length < 3)}>{salvando && <Loader2 className="w-4 h-4 animate-spin mr-2" aria-hidden />} Mover</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
