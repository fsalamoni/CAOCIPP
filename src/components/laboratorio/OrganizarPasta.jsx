import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, Filter, FolderSearch, Loader2, RefreshCw, Save, Sparkles, Trash2, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import JurimetriaPagination, { usePagedRows } from '@/components/organization/jurimetria/JurimetriaPagination';
import { labAcervo, labPastas } from '@/services/laboratorioService';
import { useProcessarFila } from './AnaliseIA';
import { AndamentoTarefa, TarefaDetalhe, useAcoesTarefa, useTarefasIA } from './BarraTarefas';
import { MAX_PEDIDO, PRIORIDADES, andamentoIA, classificar, acaoPrincipal, contarRegras, facetas, itensDoPedido, paraAnalisar, regrasCompletas, tamanhoLegivel } from '@/lib/organizarPasta';

/**
 * Organizar com IA (docs/LABORATORIO.md, seções 6.55 e 6.57). A análise do acervo (classificação e ementa) propõe a
 * subpasta (o tipo) e o nome de cada arquivo. Filtros, prioridade e limite escolhem o que entra neste pedido; as
 * regras de descarte mandam o que não serve para a subpasta de descartados (o acervo não a lê; nada é apagado do
 * disco). Quem cura revisa a ação de cada arquivo e aplica; o computador da pasta move.
 * 6.65: a janela segue quatro passos (escolher, analisar, revisar, aplicar), a análise pedida aparece ao vivo dentro
 * dela (labTarefas) e a lista se refaz sozinha quando a análise avança.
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
                        <div className="h-1.5 w-56 max-w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" role="progressbar" aria-valuemin={0} aria-valuemax={l.total} aria-valuenow={l.feitos + l.erros} aria-label="Arquivos já movidos pelo computador">
                            <div className={`h-full rounded-full ${l.erros ? 'bg-amber-500' : l.pendentes ? 'bg-indigo-600' : 'bg-emerald-600'}`} style={{ width: `${l.total ? Math.round(((l.feitos + l.erros) / l.total) * 100) : 100}%` }} />
                        </div>
                        {l.pendentes > 0 && <p className="text-xs text-slate-500 dark:text-slate-400">O computador da pasta move no começo da próxima leitura, se estiver ligado. Esta lista se atualiza sozinha.</p>}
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

const NA_IA_TEXTO = { na_fila: 'Na fila da IA', processando: 'Em análise agora', em_lote: 'No lote do provedor', erro: 'A análise deu erro: peça de novo' };

function Tabela({ linhas, destinos, setDestinos, manual, setManual, descarte, mostrar, setMostrar }) {
    const vistas = useMemo(() => (mostrar === 'todos' ? linhas : linhas.filter((x) => (mostrar === 'sem_analise' ? x.situacao === 'sem_analise' && !x.por_regra : x.acao === mostrar))), [linhas, mostrar]);
    const pager = usePagedRows(vistas, { defaultSize: 50 });
    return (
        <div className="space-y-2">
            <label htmlFor="org-mostrar" className={`${ROT} flex items-center gap-2`}>Mostrar
                <select id="org-mostrar" className={SEL} value={mostrar} onChange={(e) => setMostrar(e.target.value)}>
                    <option value="todos">Todos</option><option value="organizar">Organizar</option><option value="descartar">Descartar</option><option value="manter">Manter</option><option value="sem_analise">Sem análise</option><option value="nenhuma">Aguardando o computador</option>
                </select>
            </label>
            {!vistas.length && <p className="rounded-md border border-dashed border-slate-300 p-3 text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">Nenhum arquivo neste grupo. <button type="button" className="underline" onClick={() => setMostrar('todos')}>Mostrar todos</button></p>}
            <div className={`overflow-x-auto rounded-md border border-slate-200 dark:border-slate-700 ${vistas.length ? '' : 'hidden'}`}>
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
                                            {Object.entries(ACOES).filter(([v]) => v !== 'organizar' || x.situacao === 'pronto' || x.por_regra).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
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
                                    {x.motivo && <span className={`block text-xs ${COR[x.acao]}`}>{manual[x.doc_id] ? 'Escolhido por você' : x.situacao === 'sem_analise' && !x.por_regra && NA_IA_TEXTO[x.ia] ? NA_IA_TEXTO[x.ia] : x.motivo}</span>}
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

const PASSOS = ['Escolher a pasta', 'Analisar com IA', 'Revisar a proposta', 'Aplicar e acompanhar'];

/** Os quatro passos do Organizar, com o atual em destaque. */
function Passos({ atual }) {
    return (
        <ol id="organizar-passos" className="grid gap-2 sm:grid-cols-4" aria-label="Passos do Organizar com IA">
            {PASSOS.map((nome, i) => {
                const feito = i < atual; const agora = i === atual;
                return (
                    <li key={nome} aria-current={agora ? 'step' : undefined}
                        className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${agora ? 'border-indigo-500 bg-indigo-50 text-indigo-900 dark:border-indigo-400 dark:bg-indigo-950 dark:text-indigo-100' : feito ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200' : 'border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400'}`}>
                        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${agora ? 'bg-indigo-600 text-white' : feito ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'}`}>
                            {feito ? <Check className="h-3.5 w-3.5" aria-hidden /> : i + 1}
                        </span>
                        <span className={agora ? 'font-semibold' : ''}>{nome}</span>
                    </li>
                );
            })}
        </ol>
    );
}

/** Número grande e clicável do resumo: filtra a lista de arquivos. */
function Cartao({ chave, n, rotulo, dica, cor, ativo, escolher }) {
    return (
        <button type="button" data-resumo={chave} aria-pressed={ativo} onClick={() => escolher(ativo ? 'todos' : chave)} title={dica}
            className={`rounded-lg border p-3 text-left transition-colors ${ativo ? 'border-indigo-500 bg-indigo-50 dark:border-indigo-400 dark:bg-indigo-950' : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800'}`}>
            <span className={`block text-2xl font-semibold leading-none ${cor}`}>{n}</span>
            <span className="mt-1 block text-sm font-medium text-slate-900 dark:text-white">{rotulo}</span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">{dica}</span>
        </button>
    );
}

const TITULO = 'flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white';
const Num = ({ n }) => <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-800 text-[11px] font-semibold text-white dark:bg-slate-200 dark:text-slate-900">{n}</span>;
const DICA = {
    iniciar: 'Defina os filtros e inicie a análise. Nada é movido ainda.',
    confirmar: 'Confira a quantidade e o custo antes de confirmar.',
    atualizar: 'A IA está analisando. A lista se atualiza sozinha; o botão atualiza na hora.',
    aplicar: 'Confira a lista antes de aplicar. Dá para desfazer depois.',
    fechar: 'Nada a mover: ajuste os filtros ou leia outra subpasta.',
};
const FASES = {
    lendo: ['Pedido recebido', 'Lendo os arquivos da subpasta e o que a IA já analisou. Em pasta grande pode levar até um minuto.'],
    estimando: ['Pedido recebido', 'Calculando quantos arquivos entram e quanto custa. Nada foi enviado à IA ainda.'],
    enfileirando: ['Colocando na fila', 'Colocando os arquivos na fila da IA. O andamento arquivo por arquivo aparece aqui em seguida.'],
};
/** 6.74: o começo do pedido, antes de existir tarefa: o acompanhamento aparece no primeiro clique. */
function Inicio({ fase, n }) {
    const [titulo, texto] = FASES[fase];
    return (
        <div id="organizar-inicio" data-fase={fase} role="status" className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900">
            <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-indigo-600" aria-hidden />
            <p className="text-slate-700 dark:text-slate-200"><span className="font-medium text-slate-900 dark:text-white">{titulo}{n ? ` (${n} arquivo(s))` : ''}.</span> {texto}</p>
        </div>
    );
}

/** De quanto em quanto tempo a lista se refaz sozinha enquanto a IA analisa (cada vez relê a subpasta no servidor). */
const INTERVALO_MS = 20_000;

/** 6.82: lista vazia com o motivo (filtro, subpasta sem arquivo, pasta ainda não lida) e as subpastas que têm arquivo, a um clique. */
function Vazio({ proposta, pasta, outra, ocupado, escolher, abrirFiltros }) {
    const v = proposta.vazio || { filtrados: 0, na_raiz: 0, subpastas: [] };
    const onde = proposta.origem ? `na subpasta "${proposta.origem}"` : `na pasta "${pasta.nome}"`;
    const total = v.na_raiz + v.subpastas.reduce((s, x) => s + x.n, 0);
    return (
        <div id="organizar-vazio" className="space-y-3 rounded-md border border-dashed border-slate-300 p-4 text-sm text-slate-700 dark:border-slate-600 dark:text-slate-200">
            {v.filtrados > 0
                ? <p>Há {v.filtrados} arquivo(s) {onde}, mas os filtros de extensão ou tamanho escondem todos. <button type="button" id="organizar-vazio-filtros" className="font-medium text-indigo-700 underline dark:text-indigo-300" onClick={abrirFiltros}>Abrir os filtros</button></p>
                : total === 0
                    ? <p>O acervo ainda não tem arquivo desta pasta. Ela precisa ser lida pelo computador antes (botão "Ler agora" na pasta); os arquivos aparecem aqui quando a leitura terminar.</p>
                    : <p>Nenhum arquivo {onde} no acervo agora. Confira o nome ou escolha abaixo uma subpasta que tem arquivos. Se você acabou de aplicar uma organização, os arquivos saem daqui conforme o computador move: veja o passo 4.</p>}
            {v.filtrados === 0 && total > 0 && (
                <div className="flex flex-wrap gap-2" aria-label="Subpastas com arquivos">
                    {proposta.origem && <Button size="sm" variant="outline" disabled={ocupado} onClick={() => escolher('')}>A pasta toda ({total})</Button>}
                    {v.subpastas.map((s) => <Button key={s.nome} size="sm" variant="outline" data-subpasta={s.nome} disabled={ocupado} onClick={() => escolher(s.nome)}>{s.nome} ({s.n})</Button>)}
                </div>
            )}
            {outra && <p className="text-xs text-slate-500 dark:text-slate-400">Há uma análise da IA em andamento neste órgão, mas ela é de outros arquivos, não desta lista: acompanhe no botão "IA" do cabeçalho.</p>}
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
    const [atualizando, setAtualizando] = useState(false);
    const [atualizadoEm, setAtualizadoEm] = useState(null);
    const [verRegras, setVerRegras] = useState(false);
    const [mostrar, setMostrar] = useState('todos');
    const [estimativa, setEstimativa] = useState(null);
    const [pedida, setPedida] = useState(null);
    const [ampliada, setAmpliada] = useState(false);
    const [aplicado, setAplicado] = useState(false);
    // 6.74: o que o pedido está fazendo antes de existir tarefa (ler, calcular o custo, pôr na fila), para o acompanhamento começar no primeiro clique.
    const [fase, setFase] = useState(null);
    const regrasAtuais = useRef(null);
    regrasAtuais.current = regras;
    const fila = useProcessarFila(organization.id);
    const { agindo, agir } = useAcoesTarefa();
    // 6.65: a análise pedida aqui (ou uma já em curso neste órgão) aparece ao vivo dentro da janela.
    const analises = useTarefasIA().filter((t) => t.organization_id === organization.id && t.tipo === 'analise');
    // 6.82: a análise que esta janela não pediu só entra aqui se há arquivo desta lista na fila dela; senão a janela
    // mostrava "analisando" sobre uma subpasta vazia (a análise era de outros arquivos e fica só na barra).
    const naIA = useMemo(() => andamentoIA(proposta?.itens), [proposta]);
    const daLista = naIA.na_fila + naIA.processando + naIA.em_lote > 0;
    const tarefa = analises.find((t) => t.id === pedida) || (daLista && analises.find((t) => t.a.faltam > 0 && !t.origem)) || null; // 6.67: as automáticas (envio, pasta, fonte) ficam só na barra
    const outra = !tarefa && analises.some((t) => t.a.faltam > 0);

    const propor = async (silencioso = false, onde = origem) => {
        if (silencioso) setAtualizando(true); else { setOcupado(true); setFase('lendo'); }
        try {
            const r = await labPastas(organization.id, 'organizar_propor', { id: pasta.id, origem: onde, ...(regrasAtuais.current ? { regras: regrasAtuais.current } : {}) });
            setProposta(r);
            setAtualizadoEm(Date.now());
            if (silencioso) return;
            setEstimativa(null);
            setRegras(regrasCompletas(r.regras));
            setManual({});
            setDestinos({});
            setAplicado(false);
        } catch (e) { if (!silencioso) toast.error(e?.message || 'Não foi possível montar a proposta'); } finally { setAtualizando(false); if (!silencioso) { setOcupado(false); setFase(null); } }
    };
    // A lista se refaz sozinha quando a análise avança: na hora ao terminar, e no máximo a cada INTERVALO_MS enquanto
    // anda (ponytail: cada vez relê a subpasta no servidor; se pesar, trocar por atualizar só os arquivos da tarefa).
    const marca = tarefa ? `${tarefa.id}:${tarefa.a.feitos}:${tarefa.a.erros}:${tarefa.a.cancelados}` : '';
    const acabou = !!tarefa && tarefa.a.faltam === 0;
    const vista = useRef('');
    const relogio = useRef(null);
    const refazer = useRef(null);
    refazer.current = () => propor(true);
    useEffect(() => {
        if (!proposta || !marca || marca === vista.current) return;
        const primeira = !vista.current;
        vista.current = marca;
        if (primeira && !pedida) return;
        if (acabou) { clearTimeout(relogio.current); relogio.current = null; refazer.current(); return; }
        if (!relogio.current) relogio.current = setTimeout(() => { relogio.current = null; refazer.current(); }, INTERVALO_MS);
    }, [marca, acabou, proposta, pedida]);
    useEffect(() => () => clearTimeout(relogio.current), []);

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
    // 6.76: os sem análise que a regra reconheceu; com a opção marcada, saem da conta dos sem análise.
    const comRegra = useMemo(() => (proposta?.itens || []).filter((x) => x.situacao === 'sem_analise' && x.para_regra).length, [proposta]);
    const semAnalise = (proposta?.resumo?.sem_analise || 0) - (regras?.usar_regra ? comRegra : 0);
    const chaveAnalisar = analisar.map((x) => x.doc_id).join(',');
    useEffect(() => setEstimativa(null), [chaveAnalisar]);
    const pedirAnalise = async (confirmar) => {
        setOcupado(true);
        try {
            const ids = analisar.map((x) => x.doc_id);
            if (!confirmar) { setFase('estimando'); setEstimativa(await labAcervo(organization.id, 'estimar', { escopo: 'ids', ids })); return; }
            setFase('enfileirando');
            const r = await labAcervo(organization.id, 'enfileirar', { escopo: 'ids', ids });
            setPedida(r.tarefa || null);
            setEstimativa(null);
            toast.success(`${r.na_fila} arquivo(s) na fila da IA. O andamento aparece aqui e a lista se atualiza sozinha.`);
            // Começa já, sem esperar a rotina de 5 minutos; se esta janela fechar, a rotina continua de onde parou.
            fila.processar();
            await propor(true);
        } catch (e) { toast.error(e?.message || 'Não foi possível pedir a análise'); } finally { setOcupado(false); setFase(null); }
    };
    const pedido = itensDoPedido(linhas, destinos);
    const passou = conta('organizar') + conta('descartar') > MAX_PEDIDO;
    const regrasAtivas = regras ? contarRegras(regras) : 0;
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
            setAplicado(true);
            qc.invalidateQueries({ queryKey: ['labOrganizarLotes', pasta.id] });
        } catch (e) { toast.error(e?.message || 'Não foi possível aplicar'); } finally { setOcupado(false); }
    };
    const analisando = !!tarefa && tarefa.a.faltam > 0;
    const passo = aplicado ? 3 : !proposta ? 0 : pedido.length && !analisando ? 2 : semAnalise ? 1 : 2;
    const moeda = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    // 6.74: um botão principal que evolui com o pedido: iniciar a análise, confirmar o custo, atualizar enquanto a IA
    // analisa e, no fim, a ação recomendada (aplicar). Ao lado ficam "Deixar para depois" e, com análise em curso, "Cancelar".
    const principal = acaoPrincipal({ proposta: !!proposta, analisando, paraAnalisar: analisar.length, estimativa: !!estimativa, prontos: pedido.length, acabou });
    const rotuloAplicar = `Aplicar: mover ${pedido.filter((x) => !x.acao).length}, descartar ${pedido.filter((x) => x.acao).length}`;
    return (
        <Dialog open onOpenChange={(v) => !v && !ocupado && fechar()}>
            <DialogContent className="max-h-[92vh] max-w-6xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Organizar com IA: {pasta.nome}</DialogTitle>
                    <DialogDescription>
                        A IA lê cada arquivo e propõe a subpasta (o tipo do documento) e um nome padrão: data, tipo, número e assunto. Você revisa e aplica; o computador da pasta move os arquivos, sem sobrescrever nem apagar.
                    </DialogDescription>
                </DialogHeader>
                <Passos atual={passo} />

                <section aria-labelledby="org-p1" className="space-y-2">
                    <h3 id="org-p1" className={TITULO}><Num n={1} />Qual subpasta organizar</h3>
                    <div className="flex flex-wrap items-end gap-2">
                        <label className="min-w-[16rem] flex-1 text-sm text-slate-700 dark:text-slate-200">Subpasta dentro de "{pasta.nome}" (vazio = a pasta toda)
                            <Input id="organizar-origem" className="mt-1" value={origem} onChange={(e) => setOrigem(e.target.value)} placeholder="A organizar" />
                        </label>
                        <Button id="organizar-propor" onClick={() => propor()} disabled={ocupado}>
                            {ocupado && !proposta ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : proposta ? <RefreshCw className="mr-2 h-4 w-4" aria-hidden /> : <FolderSearch className="mr-2 h-4 w-4" aria-hidden />}{proposta ? 'Ler de novo' : 'Ver os arquivos'}
                        </Button>
                    </div>
                    {!proposta && !aplicado && <p className="text-xs text-slate-500 dark:text-slate-400">Mostra o que há na subpasta e o que a IA já analisou. Nada é movido neste passo.</p>}
                </section>

                {fase === 'lendo' && !proposta && <Inicio fase={fase} />}

                {proposta && regras && (
                    <>
                        <section aria-label="Resumo" className="space-y-2">
                            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                                <Cartao chave="organizar" n={conta('organizar')} rotulo="Organizar" dica="Prontos para ir à subpasta certa, com nome novo" cor={COR.organizar} ativo={mostrar === 'organizar'} escolher={setMostrar} />
                                <Cartao chave="sem_analise" n={semAnalise} rotulo="Sem análise" dica="A IA ainda não leu: peça a análise no passo 2" cor={COR.nenhuma} ativo={mostrar === 'sem_analise'} escolher={setMostrar} />
                                <Cartao chave="descartar" n={conta('descartar')} rotulo="Descartar" dica="Vão para a subpasta de descartados; nada é apagado" cor={COR.descartar} ativo={mostrar === 'descartar'} escolher={setMostrar} />
                                <Cartao chave="manter" n={conta('manter')} rotulo="Manter onde está" dica="Fora do filtro, já no lugar ou sem análise" cor={COR.manter} ativo={mostrar === 'manter'} escolher={setMostrar} />
                            </div>
                            <p id="organizar-resumo" className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400" aria-live="polite">
                                <span>{conta('organizar')} organizar · {conta('descartar')} descartar · {conta('manter')} manter · {conta('nenhuma')} aguardando o computador</span>
                                {proposta.limitado && <span>· lidos os primeiros 2.000 arquivos</span>}
                                {atualizando ? <span data-atualizando><Loader2 className="mr-1 inline h-3 w-3 animate-spin" aria-hidden />atualizando a lista…</span>
                                    : atualizadoEm && <span>· lista de {new Date(atualizadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>}
                            </p>
                        </section>

                        {comRegra > 0 && (
                            <label className="flex items-start gap-2 rounded-lg border border-slate-200 p-3 text-sm text-slate-700 dark:border-slate-700 dark:text-slate-200">
                                <input id="organizar-usar-regra" type="checkbox" className="mt-0.5" checked={!!regras.usar_regra} onChange={(e) => setRegras({ ...regras, usar_regra: e.target.checked })} />
                                <span>Usar a proposta por regra, sem IA e sem custo, em {comRegra} arquivo(s) sem análise em que o tipo foi reconhecido (cabeçalho do documento ou regras de classificação do órgão). O nome sai com data, tipo e número, sem o assunto: confira antes de aplicar.</span>
                            </label>
                        )}
                        {(semAnalise > 0 || tarefa || fase) && (
                            <section aria-labelledby="org-p2" className="space-y-3 rounded-lg border border-indigo-200 bg-indigo-50/50 p-3 dark:border-indigo-900 dark:bg-indigo-950/40">
                                <h3 id="org-p2" className={TITULO}><Num n={2} />Analisar com IA</h3>
                                {semAnalise > 0 && <p className="text-sm text-slate-700 dark:text-slate-200">{semAnalise} arquivo(s) ainda sem análise. Sem ela não há tipo, data nem nome para propor, então eles ficam onde estão. A IA lê o conteúdo e, de uma vez, classifica, faz a ementa e prepara a busca por sentido.</p>}
                                {fase && !tarefa && <Inicio fase={fase} n={analisar.length} />}
                                {tarefa && (
                                    <div id="organizar-tarefa" className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                                        <AndamentoTarefa t={tarefa} agindo={agindo} agir={agir} aoAmpliar={() => setAmpliada(true)} semTirar />
                                        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                                            {analisando ? 'A lista abaixo se atualiza sozinha. Pode fechar esta janela: a análise continua no servidor e fica no botão "IA" do rodapé.' : 'Análise terminada: a lista abaixo já está atualizada.'}
                                        </p>
                                    </div>
                                )}
                                {!tarefa && (naIA.na_fila + naIA.processando + naIA.em_lote + naIA.erro) > 0 && (
                                    <p id="organizar-andamento-ia" className="text-sm font-medium text-slate-800 dark:text-slate-100">
                                        Pedido por outra pessoa ou em outra tela: {naIA.processando} em análise, {naIA.na_fila} na fila
                                        {naIA.em_lote ? `, ${naIA.em_lote} no lote do provedor (mais barato, até 24 h)` : ''}
                                        {naIA.erro ? `, ${naIA.erro} com erro (podem ser pedidos de novo)` : ''}.
                                    </p>
                                )}
                                {analisar.length > 0 && !analisando && (
                                    <p id="organizar-analisar-info" className="text-sm text-slate-700 dark:text-slate-200">
                                        Analisar os {analisar.length} que entram no filtro de extensão, tamanho e palavras, na ordem da prioridade. Ajuste os filtros no passo 3, se quiser, e use o botão <strong>{estimativa ? 'Confirmar' : 'Iniciar análise de organização'}</strong> no rodapé.
                                        {estimativa && ' O custo sai do orçamento do Laboratório, em seu nome.'}
                                    </p>
                                )}
                            </section>
                        )}

                        <section aria-labelledby="org-p3" className="space-y-3">
                            <div className="flex flex-wrap items-center gap-2">
                                <h3 id="org-p3" className={TITULO}><Num n={3} />Revisar a proposta</h3>
                                <div className="ml-auto flex gap-2">
                                    <Button id="organizar-filtros" size="sm" variant="outline" aria-expanded={verRegras} onClick={() => setVerRegras(!verRegras)}>
                                        <Filter className="mr-1 h-4 w-4" aria-hidden />{verRegras ? 'Esconder filtros e descarte' : 'Filtros, prioridade e descarte'}
                                        {!verRegras && regrasAtivas > 0 && <span className="ml-1.5 rounded-full bg-indigo-600 px-1.5 text-[11px] text-white">{regrasAtivas}</span>}
                                    </Button>
                                    <Button id="organizar-guardar" size="sm" variant="outline" onClick={guardar}><Save className="mr-1 h-4 w-4" aria-hidden />Guardar regras na pasta</Button>
                                </div>
                            </div>
                            {verRegras && <Regras regras={regras} setRegras={setRegras} fac={fac} />}
                            {passou && <Alert><AlertDescription>Um pedido leva até {MAX_PEDIDO} arquivos: vão os {MAX_PEDIDO} primeiros da lista; proponha de novo para o resto.</AlertDescription></Alert>}
                            {!proposta.itens.length
                                ? <Vazio proposta={proposta} pasta={pasta} outra={outra} ocupado={ocupado} escolher={(nome) => { setOrigem(nome); propor(false, nome); }} abrirFiltros={() => setVerRegras(true)} />
                                : <Tabela linhas={linhas} destinos={destinos} setDestinos={setDestinos} manual={manual} setManual={setManual} descarte={proposta.descarte} mostrar={mostrar} setMostrar={setMostrar} />}
                        </section>
                    </>
                )}

                <section aria-labelledby="org-p4" className="space-y-2">
                    <h3 id="org-p4" className={TITULO}><Num n={4} />Organizações pedidas</h3>
                    <Lotes organization={organization} pasta={pasta} />
                </section>
                <DialogFooter className="sticky -bottom-6 -mx-6 -mb-6 items-center gap-2 border-t border-slate-200 bg-background px-6 py-3 dark:border-slate-700">
                    {proposta && <span id="organizar-dica" className="mr-auto text-xs text-slate-500 dark:text-slate-400">{DICA[principal]}</span>}
                    {analisando && <Button id="organizar-cancelar" variant="ghost" className="text-red-700 dark:text-red-400" disabled={agindo === tarefa.id} onClick={() => agir(tarefa, 'tarefa_cancelar')}>Cancelar a análise</Button>}
                    <Button id="organizar-depois" variant="outline" onClick={fechar} disabled={ocupado}>{analisando ? 'Deixar para depois (a análise continua)' : proposta && principal !== 'fechar' ? 'Deixar para depois' : 'Fechar'}</Button>
                    {proposta && pedido.length > 0 && principal !== 'aplicar' && <Button id="organizar-aplicar" variant="outline" onClick={aplicar} disabled={ocupado}>{rotuloAplicar}</Button>}
                    {principal === 'aplicar' && analisar.length > 0 && <Button id="organizar-analisar" variant="outline" onClick={() => pedirAnalise(false)} disabled={ocupado}>Analisar os {analisar.length} sem análise</Button>}
                    {principal === 'iniciar' && <Button id="organizar-analisar" data-principal onClick={() => pedirAnalise(false)} disabled={ocupado}>
                        {ocupado ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="mr-2 h-4 w-4" aria-hidden />}Iniciar análise de organização
                    </Button>}
                    {principal === 'confirmar' && <Button id="organizar-analisar-confirmar" data-principal onClick={() => pedirAnalise(true)} disabled={ocupado || !estimativa.documentos}>
                        {ocupado && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}Confirmar: {estimativa.documentos} arquivo(s), cerca de {moeda(estimativa.estimativa_brl)}{estimativa.sem_preco ? ' (modelo sem preço cadastrado)' : ''}
                    </Button>}
                    {principal === 'atualizar' && <Button id="organizar-atualizar" data-principal onClick={() => propor(true)} disabled={atualizando}>
                        {atualizando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="mr-2 h-4 w-4" aria-hidden />}Atualizar
                    </Button>}
                    {principal === 'aplicar' && <Button id="organizar-aplicar" data-principal onClick={aplicar} disabled={ocupado}>
                        {ocupado ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}{rotuloAplicar}
                    </Button>}
                </DialogFooter>
                {ampliada && tarefa && <TarefaDetalhe t={tarefa} fechar={() => setAmpliada(false)} agindo={agindo} agir={agir} />}
            </DialogContent>
        </Dialog>
    );
}
