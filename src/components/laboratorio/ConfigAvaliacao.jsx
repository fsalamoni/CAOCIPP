import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FlaskConical, Loader2, Plus, Search, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { labAcervo, labConversa } from '@/services/laboratorioService';
import { brl } from './Automacao';
import { SeletorModelo, TipoIndicado } from './EscolhaModelo';
import { TAREFAS } from '@/lib/labModelos';

const SEL = 'block w-full rounded-md border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white';
const CAIXA = 'space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900';
const ROT = 'text-sm font-medium text-slate-900 dark:text-white';
const AJUDA = 'text-xs text-slate-600 dark:text-slate-300';
const ESFORCOS = [['rapido', 'Rápido'], ['medio', 'Médio'], ['profundo', 'Profundo'], ['pesquisa', 'Pesquisa profunda']];
const dataHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
const num = (v, casas = 1) => (typeof v === 'number' ? v.toFixed(casas).replace('.', ',') : '—');
const pct = (v) => (typeof v === 'number' ? `${Math.round(v * 100)}%` : '—');
const SITUACAO = { rodando: 'Em andamento', concluida: 'Concluída', parada: 'Parada' };

// 6.80: o caminho de cada candidata (os nomes de NOME_ESTRATEGIA, em shared/labAvaliacao.ts).
const CAMINHO = { corrigir: 'Corrigir os erros', enxugar: 'Enxugar', explicitar: 'Regras explícitas', combinar: 'Combinar as duas melhores' };

/** 6.80: antes e depois caso a caso da melhor versão. O que piorou vem primeiro, para ninguém aplicar sem ver. */
function AntesDepois({ c }) {
    if (!c?.casos?.length) return null;
    return (
        <div className="space-y-1" data-antes-depois>
            <p className="text-sm text-slate-800 dark:text-slate-100">Caso a caso, diante das instruções atuais: <strong>{c.melhorou}</strong> melhoraram, <strong>{c.piorou}</strong> pioraram, <strong>{c.igual}</strong> ficaram iguais.</p>
            {c.piorou > 0 && <p className="rounded-md bg-amber-50 px-2 py-1.5 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">A média subiu, mas {c.piorou} caso(s) pioraram. Confira-os antes de aplicar.</p>}
            <div className="max-h-56 overflow-auto">
                <table className="w-full text-left text-sm">
                    <thead className="text-slate-600 dark:text-slate-300"><tr><th className="p-2">Caso</th><th className="p-2">Antes</th><th className="p-2">Depois</th></tr></thead>
                    <tbody>{c.casos.map((x) => (
                        <tr key={x.caso_id} className="border-t border-slate-200 text-slate-800 dark:border-slate-700 dark:text-slate-100">
                            <td className="p-2">{x.pergunta}</td>
                            <td className="p-2">{num(x.antes)}</td>
                            <td className={`p-2 font-semibold ${x.depois < x.antes ? 'text-red-700 dark:text-red-300' : x.depois > x.antes ? 'text-emerald-700 dark:text-emerald-300' : ''}`}>{num(x.depois)}{x.depois < x.antes ? ' (piorou)' : x.depois > x.antes ? ' (melhorou)' : ''}</td>
                        </tr>
                    ))}</tbody>
                </table>
            </div>
        </div>
    );
}

/** B5: andamento e resultado da otimização automática: cada ciclo com a nota e o custo, o gasto diante do teto. */
function PainelOtimizacao({ o, rodando, parar, revisar }) {
    const comNota = o.candidatas.filter((c) => typeof c.nota_media === 'number');
    const melhor = comNota.reduce((m, c) => (!m || c.nota_media > m.nota_media || (c.nota_media === m.nota_media && (c.recall_medio ?? -1) > (m.recall_medio ?? -1)) ? c : m), null);
    const base = o.candidatas[0];
    const achou = melhor && melhor.rodada !== base.rodada;
    return (
        <div className="space-y-2" data-otimizacao={o.status}>
            <p className="text-sm text-slate-800 dark:text-slate-100">Gasto: <strong>{brl(o.gasto_brl)}</strong> de {brl(o.teto_brl)} · até {o.ciclos} candidata(s)</p>
            <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                    <thead className="text-slate-600 dark:text-slate-300"><tr><th className="p-2">Versão das instruções</th><th className="p-2">Nota média</th><th className="p-2">Custo</th><th className="p-2">O que mudou</th></tr></thead>
                    <tbody>{o.candidatas.map((c, i) => (
                        <tr key={c.rodada} className="border-t border-slate-200 align-top text-slate-800 dark:border-slate-700 dark:text-slate-100">
                            <td className="p-2">{i === 0 ? 'Atuais (base)' : `Candidata ${i}`}{c.estrategia && <span className="block text-xs text-slate-600 dark:text-slate-300">{CAMINHO[c.estrategia] || c.estrategia}</span>}{melhor?.rodada === c.rodada && <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-xs text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200">melhor</span>}</td>
                            <td className="p-2 font-semibold">{o.atual === c.rodada ? 'testando…' : num(c.nota_media)}</td>
                            <td className="whitespace-nowrap p-2">{brl((c.custo_brl || 0) + (c.custo_otimizador || 0))}</td>
                            <td className="p-2 text-xs">{c.mudancas?.length ? c.mudancas.join(' ') : '—'}</td>
                        </tr>
                    ))}</tbody>
                </table>
            </div>
            {rodando && <p role="status" className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />{o.atual === 'gerando' || !o.atual ? 'Escrevendo uma versão nova das instruções a partir dos erros…' : 'Testando a versão nova com todos os casos… (pode levar alguns minutos)'}</p>}
            {o.status !== 'rodando' && <p className="text-sm text-slate-800 dark:text-slate-100" role="status">Terminou: {o.motivo}. {achou ? `A melhor versão (nota ${num(melhor.nota_media)}) superou as atuais (nota ${num(base.nota_media)}).` : 'Nenhuma versão superou as instruções atuais.'}</p>}
            {o.status !== 'rodando' && achou && <AntesDepois c={o.comparacao} />}
            <div className="flex flex-wrap gap-2">
                {o.status === 'rodando' && <Button type="button" variant="outline" onClick={parar}>Parar a otimização</Button>}
                {o.status !== 'rodando' && achou && <Button id="otim-revisar" type="button" onClick={() => revisar(melhor, base)}>Revisar e aplicar a melhor versão</Button>}
            </div>
        </div>
    );
}

/** Fontes esperadas de um caso: busca no acervo (só o que quem configura vê) e chips para remover. */
/** C4: rota esperada do caso — agentes, skills e pipelines que o assistente deveria usar (até 5). */
function RotaCaso({ i, rota, rotas, mudar }) {
    if (!rotas?.length) return null;
    const tem = new Set(rota);
    // ponytail: lista plana de botões; com muitos itens, trocar por busca.
    return (
        <div className="space-y-1">
            <span className={ROT}>Rota esperada (opcional)</span>
            <p className={AJUDA}>Marque o que o assistente deveria usar neste caso; a rodada mostra quanto da rota ele seguiu. Até 5.</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Rota esperada do caso ${i + 1}`}>
                {rotas.map((x) => {
                    const on = tem.has(x.id);
                    return (
                        <button key={x.id} type="button" title={x.id} aria-pressed={on} data-rota={x.id} disabled={!on && rota.length >= 5}
                            onClick={() => mudar(on ? rota.filter((y) => y !== x.id) : [...rota, x.id])}
                            className={`rounded-full border px-2.5 py-0.5 text-xs disabled:opacity-50 ${on ? 'border-blue-700 bg-blue-700 text-white dark:border-blue-400 dark:bg-blue-500' : 'border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800'}`}>
                            {x.tipo}: {x.nome}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

function FontesCaso({ orgId, fontes, nomes, mudar }) {
    const [q, setQ] = useState('');
    const [achados, setAchados] = useState(null);
    const buscar = async () => {
        try { setAchados((await labAcervo(orgId, 'listar', { q })).itens.slice(0, 8).map((x) => ({ id: x.id, titulo: x.titulo }))); } catch (err) { toast.error(err?.message || 'Não foi possível buscar.'); }
    };
    return (
        <div className="space-y-2">
            <span className={ROT}>Fontes esperadas (opcional, até 5)</span>
            <div className="flex flex-wrap gap-1">
                {fontes.map((id) => (
                    <span key={id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-100">
                        {nomes[id] || 'Documento que você não vê'}
                        <button type="button" aria-label={`Tirar ${nomes[id] || id}`} onClick={() => mudar(fontes.filter((x) => x !== id))}><X className="h-3 w-3" aria-hidden /></button>
                    </span>
                ))}
            </div>
            {fontes.length < 5 && (
                <div className="flex gap-2">
                    <Input aria-label="Buscar documento do acervo" placeholder="Buscar documento do acervo" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); buscar(); } }} />
                    <Button type="button" variant="outline" size="sm" onClick={buscar} className="gap-1"><Search className="h-4 w-4" aria-hidden /> Buscar</Button>
                </div>
            )}
            {achados && (achados.length ? (
                <ul className="space-y-1">
                    {achados.filter((a) => !fontes.includes(a.id)).map((a) => (
                        <li key={a.id}><button type="button" className="text-left text-sm text-indigo-700 underline dark:text-indigo-300" onClick={() => { nomes[a.id] = a.titulo; mudar([...fontes, a.id]); setAchados(null); }}>{a.titulo}</button></li>
                    ))}
                </ul>
            ) : <p className={AJUDA}>Nada encontrado.</p>)}
        </div>
    );
}

/** Detalhe de uma rodada: resultado por caso. */
function DetalheRodada({ rodada }) {
    return (
        <ul className="space-y-2">
            {rodada.casos.map((c, i) => (
                <li key={c.caso_id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className={ROT}>Caso {i + 1}: {c.pergunta}</p>
                        <span className={`text-sm font-semibold ${c.nota === null ? 'text-slate-600 dark:text-slate-300' : c.nota >= 7 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                            {c.status === 'pendente' ? 'Na fila' : c.status === 'rodando' ? 'Rodando…' : `Nota ${num(c.nota)}`}
                        </span>
                    </div>
                    {c.status !== 'pendente' && c.status !== 'rodando' && (
                        <>
                            <p className={AJUDA}>Fontes esperadas encontradas: {pct(c.recall)}{typeof c.rota_acerto === 'number' ? ` · Rota seguida: ${pct(c.rota_acerto)}` : ''} · {brl(c.custo_brl)} · {Math.round((c.ms || 0) / 1000)} s</p>
                            {c.problemas?.length > 0 && <p className="text-sm text-slate-800 dark:text-slate-100">Problemas: {c.problemas.join('; ')}</p>}
                            <details className="text-sm">
                                <summary className="cursor-pointer text-indigo-700 dark:text-indigo-300">Ver resposta e gabarito</summary>
                                <div className="mt-2 grid gap-2 md:grid-cols-2">
                                    <div><p className={ROT}>Resposta</p><pre className="whitespace-pre-wrap font-sans text-slate-800 dark:text-slate-100">{c.resposta || c.erro || '—'}</pre></div>
                                    <div><p className={ROT}>Gabarito</p><pre className="whitespace-pre-wrap font-sans text-slate-800 dark:text-slate-100">{c.esperado}</pre></div>
                                </div>
                            </details>
                        </>
                    )}
                </li>
            ))}
        </ul>
    );
}

/**
 * Painel Administrativo › Qualidade e governança › Avaliação (A8): conjunto de casos com gabarito, rodadas que medem
 * nota, fontes, custo e tempo, comparação A/B (outro redator e/ou outras instruções) e instruções propostas
 * a partir das falhas — que só valem depois de "Aplicar".
 */
export function ConfigAvaliacao({ organization }) {
    const orgId = organization.id;
    const qc = useQueryClient();
    const q = useQuery({ queryKey: ['lab-avaliacao', orgId], queryFn: () => labConversa(orgId, 'aval_obter'), retry: false });
    const est = useQuery({ queryKey: ['lab-assist-estado', orgId], queryFn: () => labConversa(orgId, 'estado'), retry: false });
    const [casos, setCasos] = useState(null);
    const [mudou, setMudou] = useState(false);
    const [ocupado, setOcupado] = useState('');
    const [form, setForm] = useState({ esforco: 'medio', redator: '', nome: '' });
    const [aberta, setAberta] = useState(null); // rodada com casos
    const [proposta, setProposta] = useState(null);
    const [otim, setOtim] = useState(null); // B5: { base, o } da otimização aberta
    const [otimForm, setOtimForm] = useState({ teto: '5', ciclos: '3' });
    const parar = useRef(false);
    const nomes = useRef({}).current;
    useEffect(() => { if (q.data) { setCasos(q.data.casos); Object.assign(nomes, q.data.nomes_docs); setMudou(false); } }, [q.data, nomes]);

    if (q.isLoading || (!casos && !q.isError)) return <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</div>;
    if (q.isError) return <ErroQuery q={q} />;
    const modelos = est.data?.modelos || [];
    const recarregar = () => qc.invalidateQueries({ queryKey: ['lab-avaliacao', orgId] });
    const mudarCaso = (i, campo, valor) => { setCasos(casos.map((c, k) => (k === i ? { ...c, [campo]: valor } : c))); setMudou(true); };

    const salvar = async () => {
        setOcupado('salvar');
        try { await labConversa(orgId, 'aval_casos_salvar', { casos }); toast.success('Casos salvos.'); recarregar(); } catch (err) { toast.error(err?.message || 'Não foi possível salvar.'); } finally { setOcupado(''); }
    };
    const rodar = async (rodadaId) => {
        parar.current = false;
        setOcupado('rodar');
        try {
            let r;
            do {
                r = await labConversa(orgId, 'aval_rodar', { rodada: rodadaId });
                setAberta(r.rodada);
            } while (r.restantes > 0 && !parar.current);
            if (!parar.current) toast.success(`Avaliação concluída: nota média ${num(r.rodada.resumo.nota_media)}.`);
        } catch (err) { toast.error(err?.message || 'A avaliação parou com erro. Você pode continuar depois.'); } finally { setOcupado(''); recarregar(); }
    };
    const iniciar = async (variante = null) => {
        const v = variante || (form.redator ? { redator: { provedor: form.redator.split('::')[0], modelo: form.redator.split('::').slice(1).join('::') } } : {});
        try {
            const r = await labConversa(orgId, 'aval_iniciar', { esforco: form.esforco, nome: form.nome, variante: v });
            await rodar(r.rodada);
        } catch (err) { toast.error(err?.message || 'Não foi possível iniciar.'); }
    };
    const pararRodada = async (id) => {
        parar.current = true;
        try { await labConversa(orgId, 'aval_parar', { rodada: id }); toast.success('Rodada parada.'); } catch (err) { toast.error(err?.message || 'Não foi possível parar.'); }
        recarregar();
    };
    const ver = async (id) => {
        try { setAberta((await labConversa(orgId, 'aval_ver', { rodada: id })).rodada); } catch (err) { toast.error(err?.message || 'Não foi possível abrir.'); }
    };
    const sugerir = async (id) => {
        setOcupado('sugerir');
        try { setProposta({ ...(await labConversa(orgId, 'aval_sugerir', { rodada: id })), rodada: id }); } catch (err) { toast.error(err?.message || 'Não foi possível sugerir.'); } finally { setOcupado(''); }
    };
    const aplicar = async () => {
        setOcupado('aplicar');
        try {
            await labConversa(orgId, 'aval_aplicar', { rodada: proposta.rodada, instrucoes: proposta.instrucoes });
            toast.success('Instruções aplicadas ao assistente.');
            setProposta(null);
            qc.invalidateQueries({ queryKey: ['lab-assist-estado', orgId] });
        } catch (err) { toast.error(err?.message || 'Não foi possível aplicar.'); } finally { setOcupado(''); }
    };
    const emCurso = q.data.rodadas.find((r) => r.status === 'rodando');
    const otimEmCurso = q.data.rodadas.find((r) => r.otimizacao?.status === 'rodando');
    // B5: um passo por chamada (um caso ou a escrita de uma versão nova), até terminar ou a pessoa parar.
    const otimizar = async (base) => {
        parar.current = false;
        setOcupado('otimizar');
        try {
            let r;
            do {
                r = await labConversa(orgId, 'aval_otimizar_passo', { rodada: base });
                setOtim({ base, o: r.otimizacao });
            } while (r.otimizacao?.status === 'rodando' && !parar.current);
            if (!parar.current) toast.success('Otimização concluída.');
        } catch (err) { toast.error(err?.message || 'A otimização parou com erro. Você pode continuar depois.'); } finally { setOcupado(''); recarregar(); }
    };
    const iniciarOtim = async () => {
        try {
            const r = await labConversa(orgId, 'aval_otimizar_iniciar', { rodada: otim.base, teto_brl: Number(String(otimForm.teto).replace(',', '.')), ciclos: Number(otimForm.ciclos) });
            setOtim({ base: otim.base, o: r.otimizacao });
            await otimizar(otim.base);
        } catch (err) { toast.error(err?.message || 'Não foi possível iniciar.'); }
    };
    const pararOtim = async () => {
        parar.current = true;
        try { const r = await labConversa(orgId, 'aval_otimizar_parar', { rodada: otim.base }); setOtim({ base: otim.base, o: r.otimizacao }); toast.success('Otimização parada.'); } catch (err) { toast.error(err?.message || 'Não foi possível parar.'); }
        recarregar();
    };
    const revisar = (melhor, base) => setProposta({ instrucoes: melhor.instrucoes, atuais: base.instrucoes, mudancas: melhor.mudancas || [], rodada: melhor.rodada, casos: null, nota: melhor.nota_media });

    return (
        <div className="space-y-4">
            <Alert><AlertDescription>
                Monte perguntas com a resposta esperada e rode a avaliação: cada pergunta passa pelo assistente de verdade (com o seu acesso ao acervo), e um modelo juiz compara com o gabarito.
                Use para medir a qualidade, comparar outro redator ou outras instruções (A/B) e receber instruções melhores a partir dos erros. Cada rodada gasta do orçamento como conversas normais.
            </AlertDescription></Alert>

            <section className={CAIXA} aria-labelledby="aval-casos-titulo">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 id="aval-casos-titulo" className="font-semibold text-slate-900 dark:text-white">Casos de avaliação ({casos.length} de 30)</h3>
                    <Button type="button" size="sm" variant="outline" className="gap-1" disabled={casos.length >= 30}
                        onClick={() => { setCasos([...casos, { id: `caso-${Date.now()}`, pergunta: '', esperado: '', fontes: [], rota: [] }]); setMudou(true); }}>
                        <Plus className="h-4 w-4" aria-hidden /> Novo caso
                    </Button>
                </div>
                {!casos.length && <p className={AJUDA}>Nenhum caso ainda. Comece com 5 a 10 perguntas reais do órgão, com a resposta que um bom profissional daria.</p>}
                {casos.map((c, i) => (
                    <fieldset key={c.id} className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                        <div className="flex items-center justify-between gap-2">
                            <legend className={ROT}>Caso {i + 1}</legend>
                            <Button type="button" size="sm" variant="ghost" aria-label={`Excluir caso ${i + 1}`} onClick={() => { setCasos(casos.filter((_, k) => k !== i)); setMudou(true); }}><Trash2 className="h-4 w-4" aria-hidden /></Button>
                        </div>
                        <label className="block space-y-1"><span className={ROT}>Pergunta</span>
                            <Textarea id={`aval-pergunta-${i}`} rows={2} maxLength={2000} value={c.pergunta} onChange={(e) => mudarCaso(i, 'pergunta', e.target.value)} />
                        </label>
                        <label className="block space-y-1"><span className={ROT}>Resposta esperada (gabarito)</span>
                            <Textarea id={`aval-esperado-${i}`} rows={3} maxLength={4000} value={c.esperado} onChange={(e) => mudarCaso(i, 'esperado', e.target.value)} />
                        </label>
                        <FontesCaso orgId={orgId} fontes={c.fontes} nomes={nomes} mudar={(f) => mudarCaso(i, 'fontes', f)} />
                        <RotaCaso i={i} rota={c.rota || []} rotas={q.data.rotas} mudar={(x) => mudarCaso(i, 'rota', x)} />
                    </fieldset>
                ))}
                <div className="flex justify-end">
                    <Button id="aval-salvar" type="button" onClick={salvar} disabled={!mudou || !!ocupado}>{ocupado === 'salvar' && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden />}Salvar casos</Button>
                </div>
            </section>

            <section className={CAIXA} aria-labelledby="aval-rodar-titulo">
                <h3 id="aval-rodar-titulo" className="font-semibold text-slate-900 dark:text-white">Rodar avaliação</h3>
                <div className="grid gap-3 md:grid-cols-3">
                    <label className="block space-y-1"><span className={ROT}>Esforço</span>
                        <select id="aval-esforco" className={SEL} value={form.esforco} onChange={(e) => setForm({ ...form, esforco: e.target.value })}>
                            {ESFORCOS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
                        </select>
                    </label>
                    <div className="block space-y-1"><label htmlFor="aval-redator" className={ROT}>Redator (para comparar)</label>
                        <SeletorModelo id="aval-redator" rotulo="Redator da rodada" modelos={modelos} tarefa={TAREFAS.avaliacao} valor={form.redator}
                            onChange={(x) => setForm({ ...form, redator: x })} vazio="O configurado no assistente" />
                    </div>
                    <label className="block space-y-1"><span className={ROT}>Nome da rodada (opcional)</span>
                        <Input id="aval-nome" maxLength={80} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Antes da mudança" />
                    </label>
                </div>
                <TipoIndicado tarefa={TAREFAS.avaliacao} />
                <p className={AJUDA}>Para um A/B, rode uma vez com a configuração atual e outra escolhendo outro redator (ou testando instruções propostas abaixo); compare as notas na lista.</p>
                {mudou && <p className="text-sm text-amber-800 dark:text-amber-300">Salve os casos antes de rodar.</p>}
                <div className="flex flex-wrap gap-2">
                    <Button id="aval-rodar" type="button" className="gap-1" disabled={!!ocupado || mudou || !casos.length || !!emCurso} onClick={() => iniciar()}>
                        {ocupado === 'rodar' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FlaskConical className="h-4 w-4" aria-hidden />} Rodar avaliação
                    </Button>
                    {emCurso && ocupado !== 'rodar' && <Button type="button" variant="outline" onClick={() => rodar(emCurso.id)}>Continuar a rodada em andamento</Button>}
                    {emCurso && <Button type="button" variant="outline" onClick={() => pararRodada(emCurso.id)}>Parar</Button>}
                    {(emCurso || otimEmCurso) && <p id="aval-tela-fechada" className={`w-full ${AJUDA}`}>Pode fechar esta tela: a rodada e a otimização continuam sozinhas no servidor, mais devagar (retomam em até 15 minutos), e o andamento fica na barra de tarefas da IA.</p>}
                </div>
                {ocupado === 'rodar' && aberta && <p role="status" className="text-sm text-slate-700 dark:text-slate-200">Caso {Math.min(aberta.resumo.feitos + 1, aberta.resumo.total)} de {aberta.resumo.total}… (pode levar alguns minutos)</p>}
            </section>

            <section className={CAIXA} aria-labelledby="aval-rodadas-titulo">
                <h3 id="aval-rodadas-titulo" className="font-semibold text-slate-900 dark:text-white">Rodadas (últimas 10)</h3>
                {!q.data.rodadas.length ? <p className={AJUDA}>Nenhuma rodada ainda.</p> : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="text-slate-600 dark:text-slate-300"><tr><th className="p-2">Rodada</th><th className="p-2">Situação</th><th className="p-2">Nota média</th><th className="p-2">Fontes encontradas</th><th className="p-2">Rota seguida</th><th className="p-2">Custo</th><th className="p-2">Tempo</th><th className="p-2"><span className="sr-only">Ações</span></th></tr></thead>
                            <tbody>
                                {q.data.rodadas.map((r) => (
                                    <tr key={r.id} className="border-t border-slate-200 text-slate-800 dark:border-slate-700 dark:text-slate-100">
                                        <td className="p-2">{r.nome}<div className={AJUDA}>{dataHora(r.criada_em)}</div></td>
                                        <td className="p-2">{SITUACAO[r.status] || r.status} ({r.resumo.feitos}/{r.resumo.total})</td>
                                        <td className="p-2 font-semibold">{num(r.resumo.nota_media)}</td>
                                        <td className="p-2">{pct(r.resumo.recall_medio)}</td>
                                        <td className="p-2" data-rota-media>{pct(r.resumo.rota_media)}</td>
                                        <td className="whitespace-nowrap p-2">{brl(r.resumo.custo_brl)}</td>
                                        <td className="p-2">{Math.round(r.resumo.ms / 1000)} s</td>
                                        <td className="p-2">
                                            <div className="flex flex-wrap gap-1">
                                                <Button type="button" size="sm" variant="outline" onClick={() => ver(r.id)}>Ver casos</Button>
                                                {r.otimizacao && <Button type="button" size="sm" variant="outline" onClick={() => setOtim({ base: r.id, o: r.otimizacao })}>Ver otimização</Button>}
                                                {r.status !== 'rodando' && r.resumo.feitos > 0 && !r.de_otimizacao && !r.otimizacao && <Button type="button" size="sm" variant="outline" disabled={!!ocupado || !!emCurso || !!otimEmCurso} onClick={() => setOtim({ base: r.id, o: null })}>Otimizar automaticamente</Button>}
                                                {r.status !== 'rodando' && r.resumo.feitos > 0 && <Button type="button" size="sm" variant="outline" disabled={!!ocupado} onClick={() => sugerir(r.id)}>{ocupado === 'sugerir' && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden />}Sugerir instruções melhores</Button>}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
                {aberta && (
                    <div className="space-y-2" role="region" aria-label={`Casos da rodada ${aberta.nome}`}>
                        <div className="flex items-center justify-between"><p className={ROT}>Casos da rodada "{aberta.nome}"</p><Button type="button" size="sm" variant="ghost" onClick={() => setAberta(null)}>Fechar</Button></div>
                        <DetalheRodada rodada={aberta} />
                    </div>
                )}
            </section>

            {otim && (
                <section className={`${CAIXA} border-indigo-200 dark:border-indigo-800`} role="region" aria-label="Otimização automática">
                    <div className="flex items-center justify-between gap-2">
                        <h3 className="font-semibold text-slate-900 dark:text-white">Otimização automática das instruções</h3>
                        {ocupado !== 'otimizar' && <Button type="button" size="sm" variant="ghost" onClick={() => setOtim(null)}>Fechar</Button>}
                    </div>
                    <p className={AJUDA}>Um modelo lê os casos que ficaram abaixo da nota mínima e escreve candidatas das instruções, cada uma por um caminho: corrigir os erros, enxugar, regras explícitas e combinar as duas melhores. Cada candidata roda todos os casos e recebe nota. Fica a melhor, com o antes e depois caso a caso. Para no teto em reais, no número de candidatas ou quando todos os casos passam. Nada muda no assistente até você aplicar.</p>
                    {!otim.o ? (
                        <div className="flex flex-wrap items-end gap-3">
                            <label className="block space-y-1"><span className={ROT}>Teto de gasto (R$)</span>
                                <Input id="otim-teto" inputMode="decimal" className="w-32" value={otimForm.teto} onChange={(e) => setOtimForm({ ...otimForm, teto: e.target.value })} />
                            </label>
                            <label className="block space-y-1"><span className={ROT}>Candidatas (até 5)</span>
                                <select id="otim-ciclos" className={`${SEL} w-28`} value={otimForm.ciclos} onChange={(e) => setOtimForm({ ...otimForm, ciclos: e.target.value })}>
                                    {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                                </select>
                            </label>
                            <Button id="otim-iniciar" type="button" disabled={!!ocupado || !!emCurso || !!otimEmCurso} onClick={iniciarOtim}>Iniciar a otimização</Button>
                            <p className={`${AJUDA} w-full`}>Cada candidata custa cerca de uma rodada inteira mais a escrita das instruções. O teto vale além do orçamento mensal do órgão, que continua valendo.</p>
                        </div>
                    ) : (
                        <>
                            <PainelOtimizacao o={otim.o} rodando={ocupado === 'otimizar'} parar={pararOtim} revisar={revisar} />
                            {otim.o.status === 'rodando' && ocupado !== 'otimizar' && <Button type="button" variant="outline" onClick={() => otimizar(otim.base)}>Continuar a otimização</Button>}
                        </>
                    )}
                </section>
            )}
            {!otim && otimEmCurso && ocupado !== 'otimizar' && (
                <Alert><AlertDescription className="flex flex-wrap items-center gap-2">Há uma otimização em andamento. <Button type="button" size="sm" variant="outline" onClick={() => setOtim({ base: otimEmCurso.id, o: otimEmCurso.otimizacao })}>Ver e continuar</Button></AlertDescription></Alert>
            )}

            {proposta && (
                <section className={`${CAIXA} border-indigo-200 dark:border-indigo-800`} role="region" aria-label="Instruções propostas">
                    <h3 className="font-semibold text-slate-900 dark:text-white">{proposta.casos === null ? `Melhor versão da otimização (nota ${num(proposta.nota)})` : `Instruções propostas a partir de ${proposta.casos} caso(s) abaixo da nota mínima`}</h3>
                    {proposta.mudancas.length > 0 && <ul className="list-disc pl-5 text-sm text-slate-800 dark:text-slate-100">{proposta.mudancas.map((m, i) => <li key={i}>{m}</li>)}</ul>}
                    <div className="grid gap-3 md:grid-cols-2">
                        <div><p className={ROT}>Atuais</p><pre className="max-h-64 overflow-y-auto whitespace-pre-wrap font-sans rounded-md bg-slate-50 p-2 text-sm text-slate-800 dark:bg-slate-800 dark:text-slate-100">{proposta.atuais || '(nenhuma)'}</pre></div>
                        <label className="block space-y-1"><span className={ROT}>Propostas (pode editar)</span>
                            <Textarea id="aval-proposta" rows={10} maxLength={6000} value={proposta.instrucoes} onChange={(e) => setProposta({ ...proposta, instrucoes: e.target.value })} />
                        </label>
                    </div>
                    <p className={AJUDA}>Nada muda no assistente até você aplicar. Recomendado: teste antes numa rodada (A/B) e compare a nota.</p>
                    <div className="flex flex-wrap gap-2">
                        <Button id="aval-testar" type="button" variant="outline" disabled={!!ocupado || !!emCurso} onClick={() => iniciar({ instrucoes: proposta.instrucoes })}>Testar numa rodada (A/B)</Button>
                        <Button id="aval-aplicar" type="button" disabled={!!ocupado} onClick={aplicar}>{ocupado === 'aplicar' && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden />}Aplicar ao assistente</Button>
                        <Button type="button" variant="ghost" onClick={() => setProposta(null)}>Descartar</Button>
                    </div>
                </section>
            )}
        </div>
    );
}
