import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Filter, Loader2, Save, Sparkles, Trash2, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import JurimetriaPagination, { usePagedRows } from '@/components/organization/jurimetria/JurimetriaPagination';
import { labAcervo, labPastas } from '@/services/laboratorioService';
import { MAX_PEDIDO, PRIORIDADES, andamentoIA, classificar, facetas, itensDoPedido, paraAnalisar, regrasCompletas, tamanhoLegivel } from '@/lib/organizarPasta';

/**
 * Organizar com IA (docs/LABORATORIO.md, seções 6.55 e 6.57). A análise do acervo (classificação e ementa) propõe a
 * subpasta (o tipo) e o nome de cada arquivo. Filtros, prioridade e limite escolhem o que entra neste pedido; as
 * regras de descarte mandam o que não serve para a subpasta de descartados (o acervo não a lê; nada é apagado do
 * disco). Quem cura revisa a ação de cada arquivo e aplica; o computador da pasta move.
 */

const SEL = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-white';
const ROT = 'text-xs font-medium text-slate-700 dark:text-slate-200';
const ACOES = { organizar: 'Organizar', manter: 'Manter onde está', descartar: 'Descartar' };
const COR = {
    organizar: 'text-emerald-700 dark:text-emerald-400', descartar: 'text-red-700 dark:text-red-400',
    manter: 'text-slate-600 dark:text-slate-300', nenhuma: 'text-amber-700 dark:text-amber-400',
};
const dataHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
const dataCurta = (d) => (d ? d.split('-').reverse().join('/') : 'sem data');

function Lotes({ organization, pasta }) {
    const q = useQuery({ queryKey: ['labOrganizarLotes', pasta.id], queryFn: () => labPastas(organization.id, 'organizar_lotes', { id: pasta.id }), refetchInterval: 15_000 });
    const [ocupado, setOcupado] = useState(null);
    const desfazer = async (lote) => {
        setOcupado(lote);
        try {
            const r = await labPastas(organization.id, 'organizar_desfazer', { id: pasta.id, lote });
            toast.success(`${r.agendados} arquivo(s) voltam ao lugar de antes na próxima leitura do computador.`);
            await q.refetch();
        } catch (e) { toast.error(e?.message || 'Não foi possível desfazer'); } finally { setOcupado(null); }
    };
    if (q.isLoading) return <p role="status" className="text-sm text-slate-600 dark:text-slate-300"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" aria-hidden />Carregando…</p>;
    if (q.isError) return <p role="alert" className="text-sm text-red-700 dark:text-red-400">{q.error?.message || 'Não foi possível carregar os pedidos.'}</p>;
    if (!q.data.lotes.length) return <p className="text-sm text-slate-600 dark:text-slate-300">Nenhuma organização pedida nesta pasta.</p>;
    return (
        <ul className="space-y-2" aria-label="Organizações pedidas">
            {q.data.lotes.map((l) => (
                <li key={l.lote} data-lote={l.lote} className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-slate-200 p-2 text-sm dark:border-slate-700">
                    <div className="space-y-0.5">
                        <p className="text-slate-900 dark:text-white">{l.desfaz ? 'Desfazer' : 'Organização'} de {dataHora(l.em)} por {l.por}</p>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                            {l.total} arquivo(s): {l.feitos} movido(s){l.pendentes ? `, ${l.pendentes} aguardando o computador` : ''}{l.erros ? `, ${l.erros} com erro` : ''}{l.desfeitos ? `, ${l.desfeitos} desfeito(s)` : ''}
                        </p>
                        {l.falhas.map((f) => <p key={f.de} className="text-xs text-red-700 dark:text-red-400">{f.de}: {f.erro}</p>)}
                    </div>
                    {!l.desfaz && l.feitos > l.desfeitos && (
                        <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => desfazer(l.lote)}>
                            {ocupado === l.lote ? <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden /> : <Undo2 className="mr-1 h-4 w-4" aria-hidden />}Desfazer
                        </Button>
                    )}
                </li>
            ))}
        </ul>
    );
}

/** Escolha múltipla em botões: nenhum marcado = todos. */
function Chips({ rotulo, opcoes, valor, mudar, vazio = 'Todos' }) {
    if (!opcoes.length) return null;
    const alternar = (v) => mudar(valor.includes(v) ? valor.filter((x) => x !== v) : [...valor, v]);
    return (
        <fieldset className="space-y-1">
            <legend className={ROT}>{rotulo} <span className="font-normal text-slate-500 dark:text-slate-400">({valor.length ? `${valor.length} marcado(s)` : vazio})</span></legend>
            <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                {opcoes.map(({ valor: v, n }) => (
                    <button key={v} type="button" aria-pressed={valor.includes(v)} onClick={() => alternar(v)}
                        className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${valor.includes(v) ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-400 dark:bg-indigo-500' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'}`}>
                        {v} <span className="opacity-75">{n}</span>
                    </button>
                ))}
            </div>
        </fieldset>
    );
}

const Numero = ({ id, rotulo, valor, mudar, sufixo }) => (
    <label htmlFor={id} className={`${ROT} block`}>{rotulo}
        <span className="mt-1 flex items-center gap-1">
            <Input id={id} type="number" min="0" className="h-9 w-28" value={valor ?? ''} onChange={(e) => mudar(e.target.value === '' ? null : Number(e.target.value))} />
            {sufixo && <span className="text-xs text-slate-500 dark:text-slate-400">{sufixo}</span>}
        </span>
    </label>
);

function Regras({ regras, setRegras, fac }) {
    const f = regras.filtros; const d = regras.descarte;
    const filtro = (k, v) => setRegras({ ...regras, filtros: { ...f, [k]: v } });
    const desc = (k, v) => setRegras({ ...regras, descarte: { ...d, [k]: v } });
    return (
        <div className="grid gap-4 lg:grid-cols-2">
            <section aria-labelledby="org-filtros" className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <h4 id="org-filtros" className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white"><Filter className="h-4 w-4" aria-hidden />O que organizar agora</h4>
                <p className="text-xs text-slate-600 dark:text-slate-300">Quem fica fora do filtro é mantido onde está (dá para organizar depois).</p>
                <Chips rotulo="Tipos" opcoes={fac.tipos} valor={f.tipos} mudar={(v) => filtro('tipos', v)} />
                <Chips rotulo="Áreas" opcoes={fac.areas} valor={f.areas} mudar={(v) => filtro('areas', v)} />
                <Chips rotulo="Assuntos da classificação" opcoes={fac.temas} valor={f.temas} mudar={(v) => filtro('temas', v)} />
                <Chips rotulo="Extensões" opcoes={fac.extensoes} valor={f.extensoes} mudar={(v) => filtro('extensoes', v)} vazio="Todas" />
                <div className="flex flex-wrap gap-3">
                    <label htmlFor="org-de" className={ROT}>Data do documento de<Input id="org-de" type="date" className="mt-1 h-9 w-40" value={f.de} onChange={(e) => filtro('de', e.target.value)} /></label>
                    <label htmlFor="org-ate" className={ROT}>até<Input id="org-ate" type="date" className="mt-1 h-9 w-40" value={f.ate} onChange={(e) => filtro('ate', e.target.value)} /></label>
                    <Numero id="org-min" rotulo="Tamanho mínimo" valor={f.min_kb} mudar={(v) => filtro('min_kb', v)} sufixo="KB" />
                    <Numero id="org-max" rotulo="Tamanho máximo" valor={f.max_kb} mudar={(v) => filtro('max_kb', v)} sufixo="KB" />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                    <label htmlFor="org-contem" className={ROT}>Com alguma destas palavras<Input id="org-contem" className="mt-1 h-9" placeholder="licitação, contrato" value={f.contem} onChange={(e) => filtro('contem', e.target.value)} /></label>
                    <label htmlFor="org-nao" className={ROT}>Sem estas palavras<Input id="org-nao" className="mt-1 h-9" placeholder="minuta, modelo" value={f.nao_contem} onChange={(e) => filtro('nao_contem', e.target.value)} /></label>
                </div>
                <div className="flex flex-wrap gap-3">
                    <label htmlFor="org-prioridade" className={ROT}>Prioridade
                        <select id="org-prioridade" className={`${SEL} mt-1 block`} value={regras.prioridade} onChange={(e) => setRegras({ ...regras, prioridade: e.target.value })}>
                            {PRIORIDADES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                        </select>
                    </label>
                    <Numero id="org-limite" rotulo="Quantos neste pedido" valor={regras.limite} mudar={(v) => setRegras({ ...regras, limite: v })} sufixo={`até ${MAX_PEDIDO}`} />
                </div>
            </section>
            <section aria-labelledby="org-descarte" className="space-y-3 rounded-lg border border-red-200 p-3 dark:border-red-900">
                <h4 id="org-descarte" className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white"><Trash2 className="h-4 w-4" aria-hidden />O que descartar</h4>
                <p className="text-xs text-slate-600 dark:text-slate-300">Vai para a subpasta <span className="font-mono">_Descartados SIGO</span> da pasta, que o acervo não lê, e o item vai para a lixeira do acervo. Nada é apagado do disco; Desfazer traz de volta.</p>
                <label className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100"><Checkbox checked={d.duplicados} onCheckedChange={(v) => desc('duplicados', !!v)} />Duplicados prováveis (mesmo texto, ou sem texto com mesmo nome e tamanho; fica o que já está organizado)</label>
                <label className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100"><Checkbox checked={d.sem_texto} onCheckedChange={(v) => desc('sem_texto', !!v)} />Sem texto legível (imagem, PDF digitalizado, arquivo danificado)</label>
                <Numero id="org-menor" rotulo="Menores que" valor={d.menor_kb} mudar={(v) => desc('menor_kb', v)} sufixo="KB" />
                <Chips rotulo="Tipos para descartar" opcoes={fac.tipos} valor={d.tipos} mudar={(v) => desc('tipos', v)} vazio="nenhum" />
                <label htmlFor="org-nomes" className={`${ROT} block`}>Nome do arquivo com alguma destas palavras
                    <Input id="org-nomes" className="mt-1 h-9" placeholder="cópia, rascunho, teste" value={d.nomes} onChange={(e) => desc('nomes', e.target.value)} />
                </label>
            </section>
        </div>
    );
}

function Tabela({ linhas, destinos, setDestinos, manual, setManual, descarte }) {
    const [mostrar, setMostrar] = useState('todos');
    const vistas = useMemo(() => (mostrar === 'todos' ? linhas : linhas.filter((x) => x.acao === mostrar)), [linhas, mostrar]);
    const pager = usePagedRows(vistas, { defaultSize: 50 });
    return (
        <div className="space-y-2">
            <label htmlFor="org-mostrar" className={`${ROT} flex items-center gap-2`}>Mostrar
                <select id="org-mostrar" className={SEL} value={mostrar} onChange={(e) => setMostrar(e.target.value)}>
                    <option value="todos">Todos</option><option value="organizar">Organizar</option><option value="descartar">Descartar</option><option value="manter">Manter</option><option value="nenhuma">Aguardando</option>
                </select>
            </label>
            <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-700">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-left text-xs uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        <tr><th className="w-40 p-2">Ação</th><th className="w-1/3 p-2">Hoje</th><th className="p-2">Vai para</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {pager.pageRows.map((x) => (
                            <tr key={x.doc_id} data-organizar={x.doc_id} data-acao={x.acao} className="align-top">
                                <td className="p-2">
                                    {x.acao === 'nenhuma' ? <span className={`text-xs ${COR.nenhuma}`}>Aguardando</span> : (
                                        <select aria-label={`Ação para ${x.de}`} className={`${SEL} w-full ${COR[x.acao]}`} value={x.acao}
                                            onChange={(e) => setManual((m) => ({ ...m, [x.doc_id]: e.target.value }))}>
                                            {Object.entries(ACOES).filter(([v]) => v !== 'organizar' || x.situacao === 'pronto').map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                                        </select>
                                    )}
                                </td>
                                <td className="p-2">
                                    <span className="block break-all font-mono text-xs text-slate-700 dark:text-slate-200">{x.de}</span>
                                    <span className="text-xs text-slate-500 dark:text-slate-400">{[x.tipo, dataCurta(x.data), tamanhoLegivel(x.tamanho)].filter(Boolean).join(' · ')}</span>
                                </td>
                                <td className="p-2">
                                    {x.acao === 'organizar' && <Input aria-label={`Destino de ${x.de}`} className="font-mono text-xs" value={destinos[x.doc_id] ?? x.para} onChange={(e) => setDestinos((d) => ({ ...d, [x.doc_id]: e.target.value }))} />}
                                    {x.acao === 'descartar' && <span className="block break-all font-mono text-xs text-red-700 dark:text-red-400">{descarte}/{x.de}</span>}
                                    {x.motivo && <span className={`block text-xs ${COR[x.acao]}`}>{manual[x.doc_id] ? 'Escolhido por você' : x.motivo}</span>}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <JurimetriaPagination pager={pager} label="arquivos" sizes={[50, 100, 200]} />
        </div>
    );
}

export default function OrganizarPasta({ organization, pasta, fechar }) {
    const qc = useQueryClient();
    const [origem, setOrigem] = useState('A organizar');
    const [proposta, setProposta] = useState(null);
    const [regras, setRegras] = useState(null);
    const [manual, setManual] = useState({});
    const [destinos, setDestinos] = useState({});
    const [ocupado, setOcupado] = useState(false);
    const [verRegras, setVerRegras] = useState(true);
    const propor = async () => {
        setOcupado(true);
        try {
            const r = await labPastas(organization.id, 'organizar_propor', { id: pasta.id, origem, ...(regras ? { regras } : {}) });
            setProposta(r);
            setEstimativa(null);
            setRegras(regrasCompletas(r.regras));
            setManual({});
            setDestinos({});
        } catch (e) { toast.error(e?.message || 'Não foi possível montar a proposta'); } finally { setOcupado(false); }
    };
    // Extensões contadas na origem toda (o servidor já filtra extensão e tamanho na leitura), para poder trocar o filtro.
    const fac = useMemo(() => {
        const f = facetas(proposta?.itens);
        return proposta?.extensoes_origem ? { ...f, extensoes: proposta.extensoes_origem } : f;
    }, [proposta]);
    const linhas = useMemo(() => {
        if (!proposta || !regras) return [];
        return classificar(proposta.itens, regras).map((x) => (manual[x.doc_id] && x.acao !== 'nenhuma' ? { ...x, acao: manual[x.doc_id] } : x));
    }, [proposta, regras, manual]);
    const conta = (a) => linhas.filter((x) => x.acao === a).length;
    const analisar = useMemo(() => paraAnalisar(linhas, regras), [linhas, regras]);
    const naIA = useMemo(() => andamentoIA(proposta?.itens), [proposta]);
    const [estimativa, setEstimativa] = useState(null);
    useEffect(() => setEstimativa(null), [analisar]);
    const pedirAnalise = async (confirmar) => {
        setOcupado(true);
        try {
            const ids = analisar.map((x) => x.doc_id);
            if (!confirmar) { setEstimativa(await labAcervo(organization.id, 'estimar', { escopo: 'ids', ids })); return; }
            const r = await labAcervo(organization.id, 'enfileirar', { escopo: 'ids', ids });
            toast.success(`${r.na_fila} arquivo(s) na fila da IA. Quando a análise terminar, clique em "Propor de novo".`);
            setEstimativa(null);
        } catch (e) { toast.error(e?.message || 'Não foi possível pedir a análise'); } finally { setOcupado(false); }
    };
    const pedido = itensDoPedido(linhas, destinos);
    const passou = conta('organizar') + conta('descartar') > MAX_PEDIDO;
    const guardar = async () => {
        try { await labPastas(organization.id, 'organizar_regras', { id: pasta.id, regras }); toast.success('Regras guardadas nesta pasta: valem na próxima proposta.'); } catch (e) { toast.error(e?.message || 'Não foi possível guardar'); }
    };
    const aplicar = async () => {
        setOcupado(true);
        try {
            const r = await labPastas(organization.id, 'organizar_aplicar', { id: pasta.id, itens: pedido });
            if (r.recusados.length) toast.error(`${r.recusados.length} não agendado(s): ${r.recusados[0].motivo}.`);
            if (r.agendados) toast.success(`${r.agendados} arquivo(s) agendado(s). O computador move no começo da próxima leitura da pasta, se estiver ligado.`);
            setProposta(null);
            qc.invalidateQueries({ queryKey: ['labOrganizarLotes', pasta.id] });
        } catch (e) { toast.error(e?.message || 'Não foi possível aplicar'); } finally { setOcupado(false); }
    };
    return (
        <Dialog open onOpenChange={(v) => !v && !ocupado && fechar()}>
            <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Organizar com IA: {pasta.nome}</DialogTitle>
                    <DialogDescription>
                        A análise do acervo propõe uma subpasta (o tipo do documento, que vira coleção) e um nome padrão: data, tipo, número e assunto.
                        Filtros e prioridade escolhem o que organizar agora; as regras de descarte separam o que não serve. Você revisa e aplica; o computador da pasta move os arquivos, sem sobrescrever nem apagar.
                    </DialogDescription>
                </DialogHeader>
                <div className="flex flex-wrap items-end gap-2">
                    <label className="min-w-[16rem] flex-1 text-sm font-medium text-slate-900 dark:text-white">Subpasta a organizar (vazio = a pasta toda)
                        <Input id="organizar-origem" className="mt-1" value={origem} onChange={(e) => setOrigem(e.target.value)} placeholder="A organizar" />
                    </label>
                    <Button id="organizar-propor" onClick={propor} disabled={ocupado}>
                        {ocupado && !proposta ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="mr-2 h-4 w-4" aria-hidden />}{proposta ? 'Propor de novo' : 'Propor'}
                    </Button>
                </div>
                {proposta && regras && (
                    <section className="space-y-3" aria-label="Proposta">
                        <div className="flex flex-wrap items-center gap-2">
                            <p id="organizar-resumo" className="text-sm text-slate-700 dark:text-slate-200">
                                <span className={COR.organizar}>{conta('organizar')} organizar</span> · <span className={COR.descartar}>{conta('descartar')} descartar</span> · {conta('manter')} manter · {conta('nenhuma')} aguardando o computador
                                {proposta.limitado ? ' · lidos os primeiros 2.000 arquivos' : ''}
                            </p>
                            <div className="ml-auto flex gap-2">
                                <Button size="sm" variant="outline" aria-expanded={verRegras} onClick={() => setVerRegras(!verRegras)}><Filter className="mr-1 h-4 w-4" aria-hidden />{verRegras ? 'Esconder filtros' : 'Filtros e descarte'}</Button>
                                <Button id="organizar-guardar" size="sm" variant="outline" onClick={guardar}><Save className="mr-1 h-4 w-4" aria-hidden />Guardar regras na pasta</Button>
                            </div>
                        </div>
                        {verRegras && <Regras regras={regras} setRegras={setRegras} fac={fac} />}
                        {!!proposta.resumo.sem_analise && (
                            <Alert>
                                <AlertDescription className="space-y-2">
                                    <p>{proposta.resumo.sem_analise} arquivo(s) sem análise ficam onde estão (salvo se uma regra de descarte os pegar): sem a análise não há tipo, data nem nome para propor. A prioridade e o filtro de tipo, assunto e data só valem depois dela.</p>
                                    {(naIA.na_fila + naIA.processando + naIA.em_lote + naIA.erro) > 0 && (
                                        <p id="organizar-andamento-ia" className="font-medium">
                                            Na IA agora: {naIA.processando} em análise, {naIA.na_fila} na fila
                                            {naIA.em_lote ? `, ${naIA.em_lote} no lote do provedor (mais barato, até 24 h)` : ''}
                                            {naIA.erro ? `, ${naIA.erro} com erro (podem ser pedidos de novo)` : ''}.
                                            {' '}A fila anda a cada 5 minutos, vários por vez; clique em "Propor de novo" para ver o andamento.
                                        </p>
                                    )}
                                    {analisar.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span id="organizar-analisar-info">Analisar primeiro os {analisar.length} que entram no filtro de extensão, tamanho e palavras, na ordem da prioridade.</span>
                                            {estimativa
                                                ? <Button id="organizar-analisar-confirmar" size="sm" disabled={ocupado || !estimativa.documentos} onClick={() => pedirAnalise(true)}>
                                                    Confirmar: {estimativa.documentos} arquivo(s), cerca de {estimativa.estimativa_brl.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}{estimativa.sem_preco ? ' (modelo sem preço cadastrado)' : ''}
                                                </Button>
                                                : <Button id="organizar-analisar" size="sm" variant="outline" disabled={ocupado} onClick={() => pedirAnalise(false)}><Sparkles className="mr-1 h-4 w-4" aria-hidden />Analisar estes com IA</Button>}
                                        </div>
                                    )}
                                </AlertDescription>
                            </Alert>
                        )}
                        {passou && <Alert><AlertDescription>Um pedido leva até {MAX_PEDIDO} arquivos: vão os {MAX_PEDIDO} primeiros da lista; proponha de novo para o resto.</AlertDescription></Alert>}
                        {!proposta.itens.length
                            ? <p className="rounded-md border border-dashed border-slate-300 p-4 text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">Nenhum arquivo nessa subpasta no acervo. Confira o nome e se a pasta já foi lida (Ler agora).</p>
                            : <Tabela linhas={linhas} destinos={destinos} setDestinos={setDestinos} manual={manual} setManual={setManual} descarte={proposta.descarte} />}
                    </section>
                )}
                <section className="space-y-2">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Organizações pedidas</h4>
                    <Lotes organization={organization} pasta={pasta} />
                </section>
                <DialogFooter>
                    <Button variant="outline" onClick={fechar} disabled={ocupado}>Fechar</Button>
                    {proposta && <Button id="organizar-aplicar" onClick={aplicar} disabled={ocupado || !pedido.length}>
                        {ocupado ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
                        Aplicar: mover {pedido.filter((x) => !x.acao).length}, descartar {pedido.filter((x) => x.acao).length}
                    </Button>}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
