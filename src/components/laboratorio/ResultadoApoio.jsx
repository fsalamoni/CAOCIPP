import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, Check, ChevronDown, Copy, Download, ExternalLink, FilePlus2, Loader2, RotateCcw, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { labApoio } from '@/services/laboratorioService';
import { regDocumento } from '@/services/registroDocumentosService';
import { perfilApoio } from './apoioLazy';
import { Observacoes, ResultadoTriagem } from './ResultadoTriagem';
import { separarAvisos } from '@/lib/avisosApoio';

/**
 * Resultado da análise preliminar (etapa 6; docs/ANALISE_PRELIMINAR.md, seção 8). Só leitura do que o servidor
 * entrega em `obter` (que já confere quem vê); as ações (cancelar, retomar, refazer a minuta, levar ao editor)
 * são conferidas de novo no servidor.
 */

export const NOME_STATUS = {
    na_fila: 'na fila', rodando: 'em andamento', parada: 'parada', concluida: 'concluída',
    concluida_aviso: 'concluída com avisos', erro: 'com erro', cancelada: 'cancelada',
};
const ATIVOS = ['na_fila', 'rodando'];
const PRONTAS = ['concluida', 'concluida_aviso'];
const SEMELHANCA = { alta: 'Muito semelhante', media: 'Semelhante', baixa: 'Pouco semelhante' };
const CONVERGEM = { sim: 'As fontes convergem', nao: 'As fontes divergem', parcial: 'Convergência parcial', sem_fontes: 'Sem fontes no acervo' };
const BASE = { acervo: 'Só o acervo do órgão', acervo_geral: 'Acervo e conhecimento geral do modelo', acervo_web: 'Acervo e pesquisa externa' };

const quando = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const linkRegistro = (orgId, modulo, id) => `/Organization?id=${encodeURIComponent(orgId)}&tab=${modulo}&abrir=${encodeURIComponent(id)}`;

/** Fontes na mesma numeração que o motor usa na minuta: as fichas das semelhantes, depois os outros documentos. */
export function fontesDaAnalise(saidas, pf = perfilApoio('processes')) {
    const fichas = saidas?.fichas?.fichas || [];
    const outros = saidas?.outros?.itens || [];
    return [
        ...fichas.map((f, i) => ({ n: i + 1, tipo: 'consulta', titulo: `${pf.Singular} ${f.numero || ''} ${f.titulo || ''}`.trim(), ficha: f })),
        ...outros.map((o, i) => ({ n: fichas.length + i + 1, tipo: 'documento', titulo: o.titulo || 'Documento', trecho: o.trecho, pagina: o.pagina })),
    ];
}

/** Texto com [N] virando botões que acendem a fonte N. */
function ComCitacoes({ texto, onFonte, total }) {
    const partes = String(texto || '').split(/(\[\d{1,3}\])/g);
    return partes.map((p, i) => {
        const m = /^\[(\d{1,3})\]$/.exec(p);
        const n = m ? Number(m[1]) : 0;
        if (!m || n < 1 || n > total) return <React.Fragment key={i}>{p}</React.Fragment>;
        return (
            <button key={i} type="button" className="mx-0.5 rounded bg-indigo-100 px-1 font-mono text-xs text-indigo-900 hover:bg-indigo-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:bg-indigo-900/60 dark:text-indigo-100"
                aria-label={`Fonte ${n}`} onMouseEnter={() => onFonte(n)} onFocus={() => onFonte(n)} onClick={() => onFonte(n, true)}>[{n}]</button>
        );
    });
}

/** Pertinente / não pertinente (etapa 7): vale para todos que veem a análise; clicar de novo desmarca. */
function Marcacao({ marca, onMarcar }) {
    if (!onMarcar) return null;
    const botao = (valor, rotulo) => (
        <Button type="button" size="sm" variant={marca?.valor === valor ? 'default' : 'outline'} className="h-7 px-2 text-xs"
            aria-pressed={marca?.valor === valor} onClick={() => onMarcar(marca?.valor === valor ? null : valor)}>{rotulo}</Button>
    );
    return (
        <div className="mt-2 flex flex-wrap items-center gap-2">
            {botao('sim', 'Pertinente')}
            {botao('nao', 'Não pertinente')}
            {marca && <span className="text-xs text-slate-600 dark:text-slate-400">marcado por {marca.por_nome} em {quando(marca.em)}</span>}
        </div>
    );
}

function Ficha({ f, n, orgId, modulo, ativa, marca, onMarcar, ancora = true }) {
    const pf = perfilApoio(modulo);
    return (
        <article id={ancora ? `apoio-fonte-${n}` : undefined} className={`rounded-md border p-3 text-sm transition-colors ${ativa ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50' : 'border-slate-200 dark:border-slate-700'}`}>
            <header className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">[{n}] {pf.Singular} {f.numero || ''} <span className="font-normal">{f.titulo}</span></h4>
                <span className="text-xs text-slate-600 dark:text-slate-400">{SEMELHANCA[f.semelhanca] || ''}</span>
            </header>
            {f.porque && <p className="mt-1 text-slate-700 dark:text-slate-300"><span className="font-medium">Por que é semelhante:</span> {f.porque}</p>}
            {f.resumo && <p className="mt-1 text-slate-700 dark:text-slate-300"><span className="font-medium">Resumo:</span> {f.resumo}</p>}
            {f.conclusao && <p className="mt-1 text-slate-700 dark:text-slate-300"><span className="font-medium">Conclusão:</span> {f.conclusao}</p>}
            {!!f.pontos?.length && (
                <div className="mt-2">
                    <p className="font-medium text-slate-800 dark:text-slate-200">Pontos pertinentes para {pf.nesta.replace(/^n/, '')}</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700 dark:text-slate-300">
                        {f.pontos.map((p, i) => (
                            <li key={i}>
                                {p.texto}
                                {p.trecho && (
                                    <blockquote className="mt-1 border-l-2 border-slate-300 pl-2 italic dark:border-slate-600">
                                        “{p.trecho}”{p.pagina ? ` (p. ${p.pagina})` : ''}
                                        <span className={`ml-1 not-italic text-xs ${p.literal ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                                            {p.literal ? '· confere com o texto' : '· não achado palavra por palavra'}
                                        </span>
                                    </blockquote>
                                )}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            <a className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-indigo-700 underline-offset-2 hover:underline dark:text-indigo-300" href={linkRegistro(orgId, modulo, f.registro_id)} target="_blank" rel="noreferrer">
                Abrir {pf.nesta.replace(/^nest/, 'est')} <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
            <Marcacao marca={marca} onMarcar={onMarcar} />
        </article>
    );
}

function Outro({ o, ativa, ancora = true }) {
    return (
        <article id={ancora ? `apoio-fonte-${o.n}` : undefined} className={`rounded-md border p-3 text-sm transition-colors ${ativa ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50' : 'border-slate-200 dark:border-slate-700'}`}>
            <h4 className="font-semibold text-slate-900 dark:text-slate-100">[{o.n}] {o.titulo}</h4>
            {o.trecho && <p className="mt-1 whitespace-pre-wrap text-slate-700 dark:text-slate-300">{o.trecho}{o.pagina ? ` (p. ${o.pagina})` : ''}</p>}
        </article>
    );
}

/** Questão: o [N] abre a fonte logo abaixo, sem sair da aba (passar o mouse não muda nada). */
function Questao({ x, i, fontes, orgId, modulo }) {
    const [n, setN] = useState(0);
    const f = fontes.find((y) => y.n === n);
    return (
        <article className="rounded-md border border-slate-200 p-3 text-sm dark:border-slate-700">
            <h4 className="font-semibold text-slate-900 dark:text-slate-100">{i + 1}. {x.questao}</h4>
            <p className="text-xs text-slate-600 dark:text-slate-400">{CONVERGEM[x.convergem] || ''}</p>
            {x.fontes_dizem && <p className="mt-1 whitespace-pre-wrap text-slate-700 dark:text-slate-300"><ComCitacoes texto={x.fontes_dizem} total={fontes.length} onFonte={(k, clique) => { if (clique) setN((v) => (v === k ? 0 : k)); }} /></p>}
            {x.lacunas && <p className="mt-1 text-slate-700 dark:text-slate-300"><span className="font-medium">Lacunas:</span> {x.lacunas}</p>}
            {f && (
                <div className="mt-2">
                    {f.ficha ? <Ficha f={f.ficha} n={f.n} orgId={orgId} modulo={modulo} ativa ancora={false} /> : <Outro o={f} ativa ancora={false} />}
                    <button type="button" className="mt-1 text-xs font-medium text-indigo-700 hover:underline dark:text-indigo-300" onClick={() => setN(0)}>Fechar a fonte [{f.n}]</button>
                </div>
            )}
        </article>
    );
}

function Progresso({ analise }) {
    const passo = Number(analise.passo) || 0;
    return (
        <ol className="grid gap-1 text-sm sm:grid-cols-2" aria-label="Passos da análise">
            {analise.passos.map((p, i) => (
                <li key={p.id} className="flex items-center gap-2">
                    {i < passo ? <Check className="h-4 w-4 text-emerald-600" aria-hidden />
                        : i === passo && ATIVOS.includes(analise.status) ? <Loader2 className="h-4 w-4 animate-spin text-indigo-600" aria-hidden />
                            : <span className="h-4 w-4 rounded-full border border-slate-300 dark:border-slate-600" aria-hidden />}
                    <span className={i < passo ? 'text-slate-900 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'}>{p.nome}</span>
                    <span className="sr-only">{i < passo ? '(feito)' : i === passo ? '(agora)' : '(falta)'}</span>
                </li>
            ))}
        </ol>
    );
}

/** `onComecarParecer(inicial)`: na triagem, abre o pedido do parecer já preenchido com ela (a ficha cuida disso). */
export function ResultadoApoioDialog({ open, onOpenChange, orgId, modulo = 'processes', registro, onComecarParecer, versaoInicial = null }) {
    const pf = perfilApoio(modulo);
    const qc = useQueryClient();
    const [versaoId, setVersaoId] = useState(versaoInicial);
    // Aberta pela barra de tarefas da IA: mostra a análise daquela tarefa (pode não ser a última versão).
    useEffect(() => { if (open && versaoInicial) setVersaoId(versaoInicial); }, [open, versaoInicial]);
    const [ativa, setAtiva] = useState(0);
    const [aba, setAba] = useState('questoes');
    const [desenvolvimento, setDesenvolvimento] = useState(false);
    const [ocupado, setOcupado] = useState('');
    const lista = useRef(null);
    const chave = ['lab-apoio-obter', orgId, registro?.id, versaoId || ''];
    const q = useQuery({
        queryKey: chave,
        queryFn: () => labApoio(orgId, 'obter', { modulo, registroId: registro.id, ...(versaoId ? { id: versaoId } : {}) }),
        enabled: open && !!orgId && !!registro?.id,
        retry: false,
        refetchInterval: (query) => (ATIVOS.includes(query.state.data?.analise?.status) ? 4000 : false),
    });
    const a = q.data?.analise;
    const saidas = a?.saidas || {};
    const fontes = useMemo(() => fontesDaAnalise(saidas, pf), [saidas, pf]);
    const minuta = String(saidas.minuta?.texto || '');
    const pronta = a && PRONTAS.includes(a.status);
    const triagem = a?.tipo === 'triagem';
    const { avisos, obs } = separarAvisos(a);
    // Só observações (pontos de revisão) não fazem da análise "concluída com avisos" (análises de antes da separação).
    const status = a?.status === 'concluida_aviso' && !avisos.length && !a.parcial ? 'concluida' : a?.status;

    const atualizar = () => {
        qc.invalidateQueries({ queryKey: ['lab-apoio-obter', orgId, registro?.id] });
        qc.invalidateQueries({ queryKey: [modulo] });
    };
    const acender = (n, rolar) => {
        setAtiva(n);
        if (rolar) lista.current?.querySelector(`#apoio-fonte-${n}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    const agir = async (nome, fn) => {
        setOcupado(nome);
        try { await fn(); } catch (e) { toast.error(e?.message || 'Não foi possível concluir.'); } finally { setOcupado(''); }
    };
    const cancelar = () => agir('cancelar', async () => {
        const r = await labApoio(orgId, 'cancelar', { modulo, id: a.id });
        toast.success(r?.status === 'cancelada' ? 'Análise cancelada.' : 'A análise para antes do próximo passo.');
        atualizar();
    });
    const retomar = () => agir('retomar', async () => {
        await labApoio(orgId, 'retomar', { modulo, id: a.id });
        labApoio(orgId, 'rodar', { modulo, id: a.id }).catch(() => undefined);
        toast.success('Análise retomada.');
        atualizar();
    });
    const refazer = () => agir('refazer', async () => {
        const r = await labApoio(orgId, 'refazer_minuta', { modulo, id: a.id });
        labApoio(orgId, 'rodar', { modulo, id: r.id }).catch(() => undefined);
        toast.success(`Versão ${r.versao}: a minuta está sendo refeita com a mesma pesquisa.`);
        setVersaoId(r.id);
        atualizar();
    });
    const marcar = (registroId, valor) => agir('marcar', async () => {
        await labApoio(orgId, 'marcar', { modulo, id: a.id, registroId, valor });
        await q.refetch();
    });
    const copiar = () => agir('copiar', async () => {
        await navigator.clipboard.writeText(minuta);
        toast.success('Minuta copiada.');
    });
    const baixar = () => {
        const fontesMd = fontes.map((f) => `[${f.n}] ${f.titulo}`).join('\n');
        const blob = new Blob([`${minuta}\n\n---\nFontes\n${fontesMd}\n`], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const el = document.createElement('a');
        el.href = url;
        el.download = `minuta-preliminar-${pf.numero(registro) || registro?.id}-v${a.versao}.md`.replace(/[^\w.-]+/g, '-');
        el.click();
        URL.revokeObjectURL(url);
    };
    const levar = () => agir('levar', async () => {
        await regDocumento(orgId, { modulo, registroId: registro.id }, 'criarMinuta', {
            titulo: `Minuta preliminar do assistente (versão ${a.versao})`, tipo: pf.tipo, assistente: a.id,
        });
        qc.invalidateQueries({ queryKey: ['reg-docs', orgId, modulo, registro.id] });
        toast.success(`Minuta criada nos documentos ${pf.da}. Abra ${pf.da.replace(/^d/, '')} em Editar › Documentos para revisar.`);
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92vh] w-[calc(100vw-1rem)] max-w-6xl flex-col overflow-hidden sm:w-full">
                <DialogHeader>
                    <DialogTitle>{triagem ? 'Triagem da consulta pelo assistente' : 'Análise preliminar do assistente'}</DialogTitle>
                    <DialogDescription>
                        {triagem
                            ? 'Leitura integral dos documentos, com a página de cada achado. Em destaque o resultado; abra o desenvolvimento completo para conferir a profundidade. Nada aqui foi aprovado.'
                            : `Trabalho inicial para quem vai cuidar ${pf.da}: confira as fontes antes de usar. Nada aqui foi aprovado.`}
                    </DialogDescription>
                </DialogHeader>

                {q.isLoading && <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</p>}
                {q.isError && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{q.error?.message || 'Não foi possível abrir a análise.'}</p>}
                {q.data && !a && <p className="text-sm text-slate-600 dark:text-slate-400">Nenhuma análise que você possa ver {pf.nesta}.</p>}

                {a && (
                    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                            <label htmlFor="apoio-versao" className="font-medium text-slate-800 dark:text-slate-200">Versão</label>
                            <select id="apoio-versao" className="w-full max-w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm sm:w-auto dark:border-slate-600 dark:bg-slate-900"
                                value={a.id} onChange={(e) => setVersaoId(e.target.value)}>
                                {q.data.versoes.map((v) => <option key={v.id} value={v.id}>Versão {v.versao}{v.tipo === 'triagem' ? ' (triagem)' : ''}: {NOME_STATUS[v.status] || v.status} ({quando(v.criado_em)})</option>)}
                            </select>
                            <span className="text-slate-600 dark:text-slate-400">
                                Pedida por {a.por_nome} em {quando(a.criado_em)} · {NOME_STATUS[status] || status} · custo {brl(a.custo_brl)} de {brl(a.teto_brl)}
                            </span>
                        </div>

                        {(a.motivo || a.erro) && <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">{a.motivo || a.erro}</p>}
                        {!!avisos.length && (
                            <ul className="space-y-1 rounded-md border border-amber-200 bg-amber-50/70 p-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
                                {avisos.map((x, i) => <li key={i} className="flex gap-1.5"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{x}</li>)}
                            </ul>
                        )}

                        {!pronta && <Progresso analise={a} />}

                        {triagem && (
                            <>
                                <div className="flex flex-wrap gap-2">
                                    {a.pode_cancelar && <Button size="sm" variant="outline" disabled={!!ocupado} onClick={cancelar}><Square className="mr-1 h-4 w-4" aria-hidden />Cancelar a triagem</Button>}
                                    {a.pode_retomar && <Button size="sm" variant="outline" disabled={!!ocupado} onClick={retomar}><RotateCcw className="mr-1 h-4 w-4" aria-hidden />Retomar</Button>}
                                </div>
                                <ResultadoTriagem a={a} saidas={saidas} obs={obs} versoes={q.data.versoes} onAbrirVersao={setVersaoId} orgId={orgId} modulo={modulo} registro={registro} numero={pf.numero(registro)}
                                    podePedir={q.data.pode_pedir} onAtualizar={() => q.refetch()}
                                    onComecarParecer={onComecarParecer ? (inicial) => { onOpenChange(false); onComecarParecer(inicial); } : null} />
                            </>
                        )}

                        {!triagem && a.pedido?.triagem_de && (
                            <p className="text-sm text-slate-700 dark:text-slate-300">
                                Parecer começado de uma triagem desta {pf.singular}: o relatório e o enquadramento entraram como base.{' '}
                                <button type="button" className="font-medium text-indigo-700 underline-offset-2 hover:underline dark:text-indigo-300" onClick={() => setVersaoId(a.pedido.triagem_de)}>Ver a triagem</button>
                            </p>
                        )}

                        {!triagem && (<>
                        {(a.pode_cancelar || a.pode_retomar) && (
                            <div className="flex flex-wrap gap-2">
                                {a.pode_cancelar && <Button size="sm" variant="outline" disabled={!!ocupado} onClick={cancelar}><Square className="mr-1 h-4 w-4" aria-hidden />Cancelar a análise</Button>}
                                {a.pode_retomar && <Button size="sm" variant="outline" disabled={!!ocupado} onClick={retomar}><RotateCcw className="mr-1 h-4 w-4" aria-hidden />Retomar</Button>}
                            </div>
                        )}

                        {/* Ordem da tela (pedido do Flavio, 14/12/2026): o desenvolvimento realizado e, abaixo, a minuta, que pode ser gerada de novo. */}
                        <section className="rounded-lg border border-slate-200 dark:border-slate-700">
                            <button type="button" className="flex w-full items-center justify-between gap-2 rounded-lg px-4 py-3 text-left text-sm font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-slate-100 dark:hover:bg-slate-800/60"
                                aria-expanded={desenvolvimento} aria-controls="apoio-desenvolvimento" onClick={() => setDesenvolvimento(!desenvolvimento)}>
                                <span>Ver o desenvolvimento realizado
                                    <span className="ml-2 font-normal text-slate-600 dark:text-slate-400">
                                        {saidas.questoes?.questoes?.length || 0} questão(ões) · {saidas.fichas?.fichas?.length || 0} {pf.plural} semelhante(s) · {saidas.outros?.itens?.length || 0} outro(s) documento(s){obs.length ? ` · ${obs.length} ponto(s) para revisar` : ''}
                                    </span>
                                </span>
                                <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${desenvolvimento ? 'rotate-180' : ''}`} aria-hidden />
                            </button>
                            {desenvolvimento && (
                                <div id="apoio-desenvolvimento" className="space-y-3 border-t border-slate-200 p-4 dark:border-slate-700">
                                    <Observacoes itens={obs} />
                                    <Tabs value={aba} onValueChange={setAba}>
                                        <TabsList className="h-auto flex-wrap justify-start">
                                            <TabsTrigger value="questoes">Questões</TabsTrigger>
                                            <TabsTrigger value="semelhantes">{pf.Plural} semelhantes ({saidas.fichas?.fichas?.length || 0})</TabsTrigger>
                                            <TabsTrigger value="outros">Outros documentos ({saidas.outros?.itens?.length || 0})</TabsTrigger>
                                            <TabsTrigger value="conferencia">Conferência</TabsTrigger>
                                            <TabsTrigger value="pedido">Pedido</TabsTrigger>
                                        </TabsList>
                                        <TabsContent value="semelhantes" className="space-y-2">
                                            {!(saidas.fichas?.fichas?.length) && <p className="text-sm text-slate-600 dark:text-slate-400">Nenhum registro semelhante encontrado{ATIVOS.includes(a.status) ? ' até agora' : ''}.</p>}
                                            {pronta && !!saidas.fichas?.fichas?.length && <p className="text-sm text-slate-600 dark:text-slate-400">Marque se cada registro serve mesmo para este caso: a marcação fica para quem continuar e ajuda a medir a busca.</p>}
                                            {(saidas.semelhantes?.reordenada || saidas.semelhantes?.tiradas > 0 || saidas.semelhantes?.fixadas > 0) && (
                                                <p className="text-xs text-slate-600 dark:text-slate-400">
                                                    {saidas.semelhantes.reordenada ? `A busca achou ${saidas.semelhantes.candidatas} candidata(s); o reordenador leu as capas${saidas.semelhantes.descartadas ? ` e tirou ${saidas.semelhantes.descartadas} sem relação com o caso` : ''}. ` : ''}
                                                    {saidas.semelhantes.fixadas > 0 ? `${saidas.semelhantes.fixadas} marcada(s) "pertinente" numa versão anterior vieram primeiro. ` : ''}
                                                    {saidas.semelhantes.tiradas > 0 ? `${saidas.semelhantes.tiradas} marcada(s) "não pertinente" ficaram de fora.` : ''}
                                                </p>
                                            )}
                                            {fontes.filter((f) => f.ficha).map((f) => <Ficha key={f.n} f={f.ficha} n={f.n} orgId={orgId} modulo={modulo} ativa={false}
                                                marca={a.marcas?.[f.ficha.registro_id]} onMarcar={pronta ? (v) => marcar(f.ficha.registro_id, v) : null} />)}
                                        </TabsContent>
            
                                        <TabsContent value="outros" className="space-y-2">
                                            {!(saidas.outros?.itens?.length) && <p className="text-sm text-slate-600 dark:text-slate-400">Nenhum outro documento do acervo.</p>}
                                            {fontes.filter((f) => !f.ficha).map((f) => <Outro key={f.n} o={f} ativa={false} />)}
                                        </TabsContent>
            
                                        <TabsContent value="questoes" className="space-y-2">
                                            {!(saidas.questoes?.questoes?.length) && <p className="text-sm text-slate-600 dark:text-slate-400">Sem análise por questão nesta versão.</p>}
                                            {(saidas.questoes?.questoes || []).map((x, i) => <Questao key={i} x={x} i={i} fontes={fontes} orgId={orgId} modulo={modulo} />)}
                                        </TabsContent>
            
                                        <TabsContent value="conferencia" className="space-y-3 text-sm">
                                            {!saidas.conferencia ? <p className="text-slate-600 dark:text-slate-400">A conferência ainda não rodou.</p> : (
                                                <>
                                                    <p className="text-slate-700 dark:text-slate-300">
                                                        {saidas.conferencia.modo === 'ia' ? 'Conferida por regras e por IA' : 'Conferida por regras'}: {saidas.conferencia.conferidas} de {saidas.conferencia.frases} afirmações com fonte.
                                                        {saidas.conferencia.corrigida ? ' A minuta foi corrigida uma vez na conferência.' : ''}
                                                    </p>
                                                    {saidas.conferencia.problemas?.length ? (
                                                        <ul className="space-y-2">
                                                            {saidas.conferencia.problemas.map((p, i) => (
                                                                <li key={i} className="rounded-md border border-amber-200 p-2 dark:border-amber-800">
                                                                    <p className="italic text-slate-800 dark:text-slate-200">“{p.frase}”</p>
                                                                    <p className="text-slate-700 dark:text-slate-300">{p.motivo}{p.fontes?.length ? ` (fontes ${p.fontes.map((n) => `[${n}]`).join(' ')})` : ''}</p>
                                                                </li>
                                                            ))}
                                                        </ul>
                                                    ) : <p className="text-emerald-800 dark:text-emerald-300">Nenhum ponto a revisar.</p>}
                                                    {saidas.conferencia.transcricao && (
                                                        <div>
                                                            <h4 className="font-semibold text-slate-900 dark:text-slate-100">Transcrições entre aspas</h4>
                                                            <p className="text-slate-700 dark:text-slate-300">
                                                                {saidas.conferencia.transcricao.transcricoes} trecho(s) entre aspas com fonte
                                                                {saidas.conferencia.transcricao_antes ? `; ${saidas.conferencia.transcricao_antes} não conferiam antes da correção` : ''}.
                                                            </p>
                                                            {(saidas.conferencia.transcricao.problemas || []).map((p, i) => (
                                                                <p key={i} className="mt-1 rounded-md border border-amber-200 p-2 dark:border-amber-800">“{p.trecho}”: {p.motivo}</p>
                                                            ))}
                                                        </div>
                                                    )}
                                                    {saidas.conferencia.checagem && (
                                                        <div>
                                                            <h4 className="font-semibold text-slate-900 dark:text-slate-100">Checagem da peça (sem IA)</h4>
                                                            {![...(saidas.conferencia.checagem.falhas || []), ...(saidas.conferencia.checagem.avisos || [])].length
                                                                ? <p className="text-emerald-800 dark:text-emerald-300">A minuta cumpre as regras da peça.</p>
                                                                : (
                                                                    <ul className="list-disc space-y-0.5 pl-5 text-slate-700 dark:text-slate-300">
                                                                        {(saidas.conferencia.checagem.falhas || []).map((x, i) => <li key={`f${i}`}>{x.replace(/ \[skill [^\]]*\]$/, '')}</li>)}
                                                                        {(saidas.conferencia.checagem.avisos || []).map((x, i) => <li key={`a${i}`}>Atenção: {x}.</li>)}
                                                                    </ul>
                                                                )}
                                                        </div>
                                                    )}
                                                </>
                                            )}
                                        </TabsContent>
            
                                        <TabsContent value="pedido" className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
                                            <p className="whitespace-pre-wrap"><span className="font-medium">Contexto:</span> {a.pedido?.contexto}</p>
                                            {!!a.pedido?.questoes?.length && (
                                                <div><span className="font-medium">Questões:</span><ol className="list-decimal pl-5">{a.pedido.questoes.map((x, i) => <li key={i}>{x}</li>)}</ol></div>
                                            )}
                                            <p><span className="font-medium">Base:</span> {BASE[a.pedido?.base] || a.pedido?.base} · <span className="font-medium">Profundidade:</span> {a.pedido?.profundidade}</p>
                                            {!!saidas.preparo?.anexos?.length && <p><span className="font-medium">Anexos lidos:</span> {saidas.preparo.anexos.map((x) => x.titulo).join('; ')}</p>}
                                            {!!saidas.estilo?.modelos?.length && <p><span className="font-medium">Modelos de estilo:</span> {saidas.estilo.modelos.map((x) => x.titulo).join('; ')}</p>}
                                            {a.restrita && <p>Análise restrita: só aparece para quem pediu, para o responsável e para quem configura o Laboratório.</p>}
                                        </TabsContent>
                                    </Tabs>
                                </div>
                            )}
                        </section>

                        <section aria-labelledby="apoio-minuta" className="space-y-2">
                            <h3 id="apoio-minuta" className="text-sm font-semibold text-slate-900 dark:text-slate-100">Minuta</h3>
                                    {!minuta ? <p className="text-sm text-slate-600 dark:text-slate-400">{ATIVOS.includes(a.status) ? 'A minuta aparece aqui quando o assistente chegar a esse passo.' : pronta ? 'A minuta desta versão saiu vazia: o modelo não escreveu o texto (falha corrigida em 14/12/2026; hoje a análise pede de novo com mais espaço ou para com o motivo). Use "Gerar nova minuta".' : 'Esta versão não tem minuta.'}</p> : (
                                        <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                                            <section aria-label="Fontes citadas" ref={lista} className="order-2 max-h-[60vh] space-y-2 overflow-y-auto lg:order-1">
                                                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Fontes ({fontes.length})</h3>
                                                {!fontes.length && <p className="text-sm text-slate-600 dark:text-slate-400">Nenhuma fonte do acervo.</p>}
                                                {fontes.map((f) => (f.ficha ? <Ficha key={f.n} f={f.ficha} n={f.n} orgId={orgId} modulo={modulo} ativa={ativa === f.n} /> : <Outro key={f.n} o={f} ativa={ativa === f.n} />))}
                                            </section>
                                            <section aria-label="Minuta" className="order-1 lg:order-2">
                                                <h3 className="mb-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{pf.Peca}{saidas.minuta?.corrigida ? ' (corrigida na conferência)' : ''}</h3>
                                                <div className="max-h-[60vh] overflow-y-auto whitespace-pre-wrap rounded-md border border-slate-200 bg-white p-3 font-serif text-[15px] leading-relaxed text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                                                    <ComCitacoes texto={minuta} total={fontes.length} onFonte={acender} />
                                                </div>
                                                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">Passe o mouse (ou o foco) num [N] para ver a fonte ao lado; clique para ir até ela.</p>
                                            </section>
                                        </div>
                                    )}
                            <div className="flex flex-wrap gap-2">
                                {pronta && minuta && <Button size="sm" disabled={!!ocupado} onClick={levar}>{ocupado === 'levar' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden /> : <FilePlus2 className="mr-1 h-4 w-4" aria-hidden />}Levar ao editor</Button>}
                                {minuta && <Button size="sm" variant="outline" disabled={!!ocupado} onClick={copiar}><Copy className="mr-1 h-4 w-4" aria-hidden />Copiar a minuta</Button>}
                                {minuta && <Button size="sm" variant="outline" onClick={baixar}><Download className="mr-1 h-4 w-4" aria-hidden />Baixar (.md)</Button>}
                                {pronta && q.data.pode_pedir && <Button size="sm" variant="outline" disabled={!!ocupado} onClick={refazer}>{ocupado === 'refazer' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden /> : <RotateCcw className="mr-1 h-4 w-4" aria-hidden />}Gerar nova minuta</Button>}
                            </div>
                        </section>
                        </>)}
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
