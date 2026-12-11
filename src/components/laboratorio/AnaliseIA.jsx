import React, { useEffect, useRef, useState } from 'react';
import { BarraSalvar } from './comum';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { toast } from 'sonner';
import { Loader2, Pencil, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { labAcervo } from '@/services/laboratorioService';
import { SeletorModelo, TipoIndicado } from './EscolhaModelo';
import { TAREFAS } from '@/lib/labModelos';
import RegrasAcervo from './RegrasAcervo';

/**
 * IA no acervo (docs/LABORATORIO.md, etapa 4): aba Análise do documento,
 * análise em lote com estimativa, aviso da fila e configuração.
 */

const SEL = 'block w-full rounded-md border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white';
const reais = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 4 });
const dataHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
const ROTULOS_CLASSIF = { tipo: 'Tipo', area: 'Área', assunto: 'Assunto', natureza: 'Natureza' };
const LISTA_DA_CLASSIF = { tipo: 'tipos', area: 'areas', assunto: 'assuntos', natureza: 'naturezas' };
const CAMPOS_EMENTA = [
    ['tipo_documento', 'Tipo de documento'], ['numero', 'Número'], ['data', 'Data'], ['autor', 'Autor'], ['destinatario', 'Destinatário'],
    ['assunto', 'Assunto'], ['sintese', 'Síntese'], ['fundamentacao', 'Fundamentação'], ['conclusao', 'Conclusão'],
];
const LONGOS = new Set(['sintese', 'fundamentacao', 'conclusao']);

/** Selo da situação da IA de um documento. */
export function SeloIA({ ia, situacoes }) {
    const s = ia?.situacao;
    if (!s) return null;
    const cor = s === 'concluido' ? 'text-emerald-700 dark:text-emerald-300' : s === 'erro' ? 'text-red-700 dark:text-red-300' : s === 'na_fila' || s === 'processando' ? 'text-indigo-700 dark:text-indigo-300' : 'text-slate-500 dark:text-slate-400';
    return <span className={`block text-xs ${cor}`} title={ia.erro || ia.motivo || ''}>{situacoes?.[s] || s}</span>;
}

/** Roda a fila do órgão enquanto houver documentos e a tela pedir (a rotina de 5 em 5 minutos cobre o resto). */
export function useProcessarFila(orgId, aoMudar) {
    const rodando = useRef(false);
    const [restantes, setRestantes] = useState(null);
    const processar = async () => {
        if (rodando.current) return;
        rodando.current = true;
        try {
            for (let i = 0; i < 20; i++) {
                const r = await labAcervo(orgId, 'processar_fila');
                setRestantes(r.restantes);
                aoMudar?.();
                if (r.pausa) { toast.error(r.pausa, { duration: 15000 }); break; }
                if (!r.restantes || !r.processados) break;
            }
        } catch (e) {
            toast.error(e?.message || 'A fila da IA parou. Ela segue sozinha em alguns minutos.');
        } finally { rodando.current = false; setRestantes(null); aoMudar?.(); }
    };
    return { processar, restantes };
}

/** Análise em lote: escopo, estimativa de custo, confirmação e progresso. */
export function AnaliseLoteDialog({ orgId, estado, aberto, fechar, aoMudar }) {
    const [escopo, setEscopo] = useState('pendentes');
    const [colecao, setColecao] = useState('');
    const [est, setEst] = useState(null);
    const [erro, setErro] = useState('');
    const [ocupado, setOcupado] = useState(false);
    const { processar, restantes } = useProcessarFila(orgId, aoMudar);

    useEffect(() => {
        if (!aberto || (escopo === 'colecao' && !colecao)) { setEst(null); return; }
        let vivo = true;
        setEst(null); setErro('');
        labAcervo(orgId, 'estimar', { escopo, colecao }).then((r) => vivo && setEst(r)).catch((e) => vivo && setErro(e?.message || 'Não foi possível estimar'));
        return () => { vivo = false; };
    }, [aberto, escopo, colecao, orgId]);

    const confirmar = async () => {
        setOcupado(true);
        try {
            const r = await labAcervo(orgId, 'enfileirar', { escopo, colecao });
            toast.success(`${r.na_fila} documento(s) na fila da IA.`);
            aoMudar?.();
            await processar();
            fechar();
        } catch (e) { toast.error(e?.message || 'Não foi possível pôr na fila'); } finally { setOcupado(false); }
    };

    return (
        <Dialog open={aberto} onOpenChange={(v) => { if (!v && !ocupado) fechar(); }}>
            <DialogContent className="w-[calc(100vw-1rem)] sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Analisar com IA</DialogTitle>
                    <DialogDescription>Leitura de imagens, classificação e ementa com os modelos do órgão. O custo sai do orçamento do Laboratório, em seu nome.</DialogDescription>
                </DialogHeader>
                <label className="block text-sm font-medium text-slate-900 dark:text-white">Quais documentos
                    <select className={`${SEL} mt-1`} value={escopo} onChange={(e) => setEscopo(e.target.value)} disabled={ocupado}>
                        <option value="pendentes">Os ainda não analisados</option>
                        <option value="todos">Todo o acervo (refaz o que não foi revisado por pessoa)</option>
                        <option value="colecao">Uma coleção</option>
                    </select>
                </label>
                {escopo === 'colecao' && (
                    <label className="block text-sm font-medium text-slate-900 dark:text-white">Coleção
                        <select className={`${SEL} mt-1`} value={colecao} onChange={(e) => setColecao(e.target.value)} disabled={ocupado}>
                            <option value="">Escolha</option>
                            {estado.colecoes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                        </select>
                    </label>
                )}
                {erro && <Alert variant="destructive"><AlertDescription>{erro}</AlertDescription></Alert>}
                {!est && !erro && !(escopo === 'colecao' && !colecao) && <p role="status" className="text-sm text-slate-600 dark:text-slate-300"><Loader2 className="mr-2 inline w-4 h-4 animate-spin" aria-hidden />Calculando a estimativa…</p>}
                {est && (
                    <div className="rounded-md border border-slate-200 p-3 text-sm dark:border-slate-700">
                        <p className="text-slate-900 dark:text-white"><strong>{est.documentos}</strong> documento(s). Custo estimado: <strong>{reais(est.estimativa_brl)}</strong>.</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Estimativa pelo tamanho do texto e pelo preço do catálogo; o valor real aparece em Uso.{est.sem_preco ? ' Um dos modelos está sem preço no catálogo: a estimativa sai zero para ele.' : ''}</p>
                    </div>
                )}
                <CamposAntigos orgId={orgId} aoMudar={aoMudar} />
                {restantes !== null && <p role="status" className="text-sm text-indigo-700 dark:text-indigo-300"><Loader2 className="mr-2 inline w-4 h-4 animate-spin" aria-hidden />Analisando… faltam {restantes}. Pode fechar: a fila continua sozinha.</p>}
                <DialogFooter>
                    <Button variant="outline" onClick={fechar}>{ocupado ? 'Fechar' : 'Cancelar'}</Button>
                    <Button disabled={ocupado || !est?.documentos} onClick={confirmar} className="gap-1.5">
                        {ocupado ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Sparkles className="w-4 h-4" aria-hidden />} Analisar
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function Revisado({ v }) {
    if (v?.revisado) return <span className="text-xs text-emerald-700 dark:text-emerald-300">Revisado por {v.revisado.por} em {dataHora(v.revisado.em)}</span>;
    if (v?.por_regra) return <span className="text-xs text-slate-500 dark:text-slate-400">Por regra, sem IA{v.regra?.length ? ` (${v.regra.join(', ')})` : ''}</span>;
    if (v?.modelo) return <span className="text-xs text-slate-500 dark:text-slate-400">Pela IA ({v.modelo}) em {dataHora(v.em)}{v.cortado ? '; só o começo do texto coube no modelo' : ''}{v.tipo_por_regra ? '; o tipo veio do cabeçalho, por regra' : ''}</span>;
    return null;
}

/** 6.75: o que saiu do texto por regra, sem IA (tipo, número, data, processos, CNPJ, valores e normas). */
function CamposPorRegra({ campos: c }) {
    if (!c) return null;
    const linhas = [
        ['Tipo', c.tipo_documento], ['Número', c.numero], ['Data', c.data ? c.data.split('-').reverse().join('/') : ''],
        ['Processos', (c.processos || []).join('; ')], ['CNPJ', (c.cnpjs || []).join('; ')], ['Valores', (c.valores || []).join('; ')], ['Normas citadas', (c.normas || []).join('; ')],
        ['CPF', c.cpfs ? `${c.cpfs} no texto (não são guardados)` : ''],
    ].filter(([, v]) => v);
    return (
        <section data-campos-regra className="rounded-md border border-slate-200 p-3 dark:border-slate-700">
            <div className="flex flex-wrap items-center gap-2">
                <h4 className="font-semibold text-slate-900 dark:text-white">Campos encontrados no texto</h4>
                <span className="text-xs text-slate-500 dark:text-slate-400">Por regra, sem IA e sem custo</span>
            </div>
            {linhas.length ? (
                <dl className="mt-1 grid gap-x-6 gap-y-1 sm:grid-cols-[10rem_1fr]">
                    {linhas.map(([r, v]) => <React.Fragment key={r}><dt className="text-slate-500 dark:text-slate-400">{r}</dt><dd className="break-words text-slate-900 dark:text-white">{v}</dd></React.Fragment>)}
                </dl>
            ) : <p className="mt-1 text-slate-500 dark:text-slate-400">Nenhum campo de padrão fixo (número, data, processo, CNPJ, valor, norma) foi encontrado neste texto.</p>}
        </section>
    );
}

/** 6.75: extrai os campos por regra dos documentos que entraram antes; em partes, até acabar. */
function CamposAntigos({ orgId, aoMudar }) {
    const [andando, setAndando] = useState(null);
    const rodar = async () => {
        let feitos = 0;
        let depois = null;
        setAndando(0);
        try {
            do {
                const r = await labAcervo(orgId, 'campos_regra', { depois });
                feitos += r.feitos;
                depois = r.proximo;
                setAndando(feitos);
            } while (depois);
            toast.success(feitos ? `Campos extraídos de ${feitos} documento(s), sem IA.` : 'Todos os documentos já têm os campos.');
            aoMudar?.();
        } catch (e) { toast.error(e?.message || 'Não foi possível extrair os campos'); } finally { setAndando(null); }
    };
    return (
        <div className="rounded-md border border-slate-200 p-3 text-sm dark:border-slate-700">
            <p className="font-medium text-slate-900 dark:text-white">Sem IA: campos por regra</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Tipo, número, data, processos, CNPJ, valores e normas saem do texto por regra, sem custo. Documento novo já entra com eles; use o botão para os que entraram antes.</p>
            <Button size="sm" variant="outline" className="mt-2" data-campos-antigos disabled={andando !== null} onClick={rodar}>
                {andando !== null && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}{andando !== null ? `Extraindo… ${andando}` : 'Extrair dos documentos antigos'}
            </Button>
        </div>
    );
}

/** Aba Análise do documento aberto. */
export function AbaAnalise({ orgId, estado, doc, aoMudar }) {
    const qc = useQueryClient();
    const a = doc.analise || {};
    const tax = estado.ia.taxonomia;
    const [edicao, setEdicao] = useState(null);
    const [est, setEst] = useState(null);
    const [ocupado, setOcupado] = useState('');
    const { processar } = useProcessarFila(orgId, () => { qc.invalidateQueries({ queryKey: ['lab-acervo-doc', orgId, doc.id] }); aoMudar?.(); });
    const configurado = estado.ia.leitura || estado.ia.analise || estado.vetores?.ativo;
    const situacao = a.ia?.situacao;
    const naFila = situacao === 'na_fila' || situacao === 'processando';

    const estimar = async () => {
        setOcupado('estimar');
        try { setEst(await labAcervo(orgId, 'estimar', { escopo: 'doc', id: doc.id })); } catch (e) { toast.error(e?.message || 'Não foi possível estimar'); } finally { setOcupado(''); }
    };
    const analisar = async () => {
        setOcupado('analisar');
        try { await labAcervo(orgId, 'enfileirar', { escopo: 'doc', id: doc.id }); setEst(null); await processar(); } catch (e) { toast.error(e?.message || 'Não foi possível analisar'); } finally { setOcupado(''); }
    };
    const salvar = async () => {
        setOcupado('salvar');
        try {
            const valor = edicao.tipo === 'ementa' ? { ...edicao.valor, palavras_chave: String(edicao.valor.palavras_chave || '').split(',').map((x) => x.trim()).filter(Boolean) } : edicao.valor;
            await labAcervo(orgId, 'revisar', { id: doc.id, tipo: edicao.tipo, valor });
            toast.success('Revisão salva. A IA não muda mais esta parte.');
            setEdicao(null);
            await qc.invalidateQueries({ queryKey: ['lab-acervo-doc', orgId, doc.id] });
            aoMudar?.();
        } catch (e) { toast.error(e?.message || 'Não foi possível salvar'); } finally { setOcupado(''); }
    };

    const c = a.classificacao;
    const e = a.ementa;
    const p = a.pontos;
    return (
        <div className="space-y-4 text-sm">
            <section className="rounded-md border border-slate-200 p-3 dark:border-slate-700">
                <p className="font-medium text-slate-900 dark:text-white">{situacao ? estado.ia.situacoes[situacao] : 'Ainda não passou pela IA'}</p>
                {a.ia?.erro && <p className="text-red-700 dark:text-red-300">{a.ia.erro}</p>}
                {a.ia?.motivo && <p className="text-slate-600 dark:text-slate-300">{a.ia.motivo}</p>}
                {Object.values(a.ia?.passos || {}).filter((x) => x.situacao !== 'feito').map((x, i) => <p key={i} className="text-slate-600 dark:text-slate-300">{x.motivo}</p>)}
                {a.ia?.atualizado_em && <p className="text-xs text-slate-500 dark:text-slate-400">Última análise em {dataHora(a.ia.atualizado_em)}{a.ia.pedido_por ? `, pedida por ${a.ia.pedido_por}` : ''}; custo {reais(a.ia.custo_brl)}.</p>}
                {doc.sem_ia && <p className="text-slate-600 dark:text-slate-300">Este documento está marcado para não ir à IA.</p>}
                {!configurado && <p className="text-slate-600 dark:text-slate-300">O órgão ainda não escolheu os modelos da IA do acervo (Painel Administrativo › Laboratório › IA do acervo). Sem isso, nada é analisado.</p>}
                {doc.pode_editar && configurado && !doc.sem_ia && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                        {est ? (
                            <>
                                <span className="text-slate-700 dark:text-slate-200">Custo estimado: {reais(est.estimativa_brl)}</span>
                                <Button size="sm" disabled={!!ocupado} onClick={analisar}>{ocupado === 'analisar' && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Confirmar</Button>
                                <Button size="sm" variant="outline" onClick={() => setEst(null)}>Cancelar</Button>
                            </>
                        ) : (
                            <Button size="sm" variant="outline" className="gap-1.5" disabled={!!ocupado || naFila} onClick={estimar}>
                                {ocupado === 'estimar' || naFila ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Sparkles className="w-4 h-4" aria-hidden />}
                                {naFila ? 'Em análise…' : situacao === 'concluido' ? 'Analisar de novo' : 'Analisar agora'}
                            </Button>
                        )}
                    </div>
                )}
            </section>

            <CamposPorRegra campos={doc.campos} />

            {edicao ? (
                <section className="space-y-3 rounded-md border border-indigo-200 p-3 dark:border-indigo-800">
                    <h4 className="font-semibold text-slate-900 dark:text-white">Revisar {edicao.tipo === 'classificacao' ? 'classificação' : 'ementa'}</h4>
                    {edicao.tipo === 'classificacao' ? (
                        <div className="grid gap-3 sm:grid-cols-2">
                            {Object.entries(ROTULOS_CLASSIF).map(([k, r]) => (
                                <label key={k} className="text-sm font-medium text-slate-900 dark:text-white">{r}
                                    <select className={`${SEL} mt-1`} value={edicao.valor[k] || ''} onChange={(ev) => setEdicao({ ...edicao, valor: { ...edicao.valor, [k]: ev.target.value } })}>
                                        <option value="">Sem</option>
                                        {tax[LISTA_DA_CLASSIF[k]].map((x) => <option key={x} value={x}>{x}</option>)}
                                    </select>
                                </label>
                            ))}
                        </div>
                    ) : (
                        <div className="grid gap-3 sm:grid-cols-2">
                            {CAMPOS_EMENTA.map(([k, r]) => (
                                <label key={k} className={`text-sm font-medium text-slate-900 dark:text-white ${LONGOS.has(k) ? 'sm:col-span-2' : ''}`}>{r}
                                    {LONGOS.has(k)
                                        ? <Textarea className="mt-1" rows={3} value={edicao.valor[k] || ''} onChange={(ev) => setEdicao({ ...edicao, valor: { ...edicao.valor, [k]: ev.target.value } })} />
                                        : <Input className="mt-1" type={k === 'data' ? 'date' : 'text'} value={edicao.valor[k] || ''} onChange={(ev) => setEdicao({ ...edicao, valor: { ...edicao.valor, [k]: ev.target.value } })} />}
                                </label>
                            ))}
                            <label className="sm:col-span-2 text-sm font-medium text-slate-900 dark:text-white">Palavras-chave (separe por vírgula)
                                <Input className="mt-1" value={edicao.valor.palavras_chave || ''} onChange={(ev) => setEdicao({ ...edicao, valor: { ...edicao.valor, palavras_chave: ev.target.value } })} />
                            </label>
                        </div>
                    )}
                    <div className="flex gap-2">
                        <Button variant="outline" onClick={() => setEdicao(null)}>Cancelar</Button>
                        <Button disabled={!!ocupado} onClick={salvar}>{ocupado === 'salvar' && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Salvar revisão</Button>
                    </div>
                </section>
            ) : (
                <>
                    <section>
                        <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-semibold text-slate-900 dark:text-white">Classificação</h4>
                            <Revisado v={c} />
                            {doc.pode_revisar && <Button size="sm" variant="ghost" className="ml-auto gap-1" onClick={() => setEdicao({ tipo: 'classificacao', valor: { tipo: c?.tipo || '', area: c?.area || '', assunto: c?.assunto || '', natureza: c?.natureza || '' } })}><Pencil className="w-4 h-4" aria-hidden /> Revisar</Button>}
                        </div>
                        {c ? (
                            <dl className="mt-1 grid gap-x-6 gap-y-1 sm:grid-cols-[10rem_1fr]">
                                {Object.entries(ROTULOS_CLASSIF).map(([k, r]) => <React.Fragment key={k}><dt className="text-slate-500 dark:text-slate-400">{r}</dt><dd className="text-slate-900 dark:text-white">{c[k] || '—'}</dd></React.Fragment>)}
                            </dl>
                        ) : <p className="text-slate-500 dark:text-slate-400">Sem classificação.</p>}
                    </section>
                    <section>
                        <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-semibold text-slate-900 dark:text-white">Ementa</h4>
                            <Revisado v={e} />
                            {doc.pode_revisar && <Button size="sm" variant="ghost" className="ml-auto gap-1" onClick={() => setEdicao({ tipo: 'ementa', valor: { ...Object.fromEntries(CAMPOS_EMENTA.map(([k]) => [k, e?.[k] || ''])), palavras_chave: (e?.palavras_chave || []).join(', ') } })}><Pencil className="w-4 h-4" aria-hidden /> Revisar</Button>}
                        </div>
                        {e ? (
                            <dl className="mt-1 grid gap-x-6 gap-y-1 sm:grid-cols-[10rem_1fr]">
                                {CAMPOS_EMENTA.filter(([k]) => e[k]).map(([k, r]) => <React.Fragment key={k}><dt className="text-slate-500 dark:text-slate-400">{r}</dt><dd className="whitespace-pre-wrap text-slate-900 dark:text-white">{k === 'data' ? e[k].split('-').reverse().join('/') : e[k]}</dd></React.Fragment>)}
                                {e.palavras_chave?.length > 0 && <><dt className="text-slate-500 dark:text-slate-400">Palavras-chave</dt><dd className="text-slate-900 dark:text-white">{e.palavras_chave.join(', ')}</dd></>}
                            </dl>
                        ) : <p className="text-slate-500 dark:text-slate-400">Sem ementa.</p>}
                    </section>
                    {p && (
                        <section>
                            <div className="flex flex-wrap items-center gap-2"><h4 className="font-semibold text-slate-900 dark:text-white">Pontos relevantes</h4><Revisado v={p} /></div>
                            {p.pessoas?.length > 0 && <p className="mt-1 text-slate-700 dark:text-slate-200"><span className="text-slate-500 dark:text-slate-400">Pessoas: </span>{p.pessoas.map((x) => `${x.nome}${x.papel ? ` (${x.papel})` : ''}`).join('; ')}</p>}
                            {p.citacoes?.length > 0 && <p className="mt-1 text-slate-700 dark:text-slate-200"><span className="text-slate-500 dark:text-slate-400">Citações: </span>{p.citacoes.join('; ')}</p>}
                            {p.pontos?.length > 0 && <ul className="mt-1 list-disc pl-5 text-slate-700 dark:text-slate-200">{p.pontos.map((x, i) => <li key={i}><strong>{x.ponto}</strong>{x.tratamento ? `: ${x.tratamento}` : ''}</li>)}</ul>}
                        </section>
                    )}
                </>
            )}
        </div>
    );
}

/** Painel Administrativo › Laboratório › IA do acervo: modelos, pontos, automático e taxonomia. */
export function ConfigIAAcervo({ organization }) {
    const qc = useQueryClient();
    const q = useQuery({ queryKey: ['lab-acervo-estado', organization.id], queryFn: () => labAcervo(organization.id, 'estado'), retry: false });
    const [form, setForm] = useState(null);
    const [salvando, setSalvando] = useState(false);
    if (q.isLoading) return <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</div>;
    if (q.isError) return <ErroQuery q={q} />;
    const estado = q.data;
    const ia = estado.ia;
    const recarregar = () => qc.invalidateQueries({ queryKey: ['lab-acervo-estado', organization.id] });
    const chave = (e) => (e ? `${e.provedor}::${e.modelo}` : '');
    const v = form || {
        leitura: ia.leitura ? `${ia.leitura.provedor}::${ia.leitura.modelo}` : '',
        analise: ia.analise ? `${ia.analise.provedor}::${ia.analise.modelo}` : '',
        pontos: ia.pontos, automatico: ia.automatico, lote: !!ia.lote,
        // 6.64: reservas do leitor e do analista (até 2 cada), na ordem em que entram.
        ...Object.fromEntries(['leitura', 'analise'].flatMap((k) => [0, 1].map((i) => [`${k}_r${i}`, chave(ia[`${k}_reservas`]?.[i])]))),
        ...Object.fromEntries(Object.entries(ia.taxonomia).map(([k, l]) => [k, l.join('\n')])),
    };
    const set = (k, x) => setForm({ ...v, [k]: x });
    const modelos = estado.modelos || [];
    const escolha = (s) => (s ? { provedor: s.split('::')[0], modelo: s.split('::').slice(1).join('::') } : null);
    const salvar = async () => {
        setSalvando(true);
        try {
            await labAcervo(organization.id, 'ia_salvar', {
                ia: { leitura: escolha(v.leitura), analise: escolha(v.analise), leitura_reservas: [v.leitura_r0, v.leitura_r1].map(escolha).filter(Boolean), analise_reservas: [v.analise_r0, v.analise_r1].map(escolha).filter(Boolean), pontos: v.pontos, automatico: v.automatico, lote: !!v.lote },
                taxonomia: Object.fromEntries(['tipos', 'areas', 'assuntos', 'naturezas'].map((k) => [k, v[k].split('\n')])),
            });
            setForm(null);
            await recarregar();
            toast.success('IA do acervo salva.');
        } catch (e) { toast.error(e?.message || 'Não foi possível salvar'); } finally { setSalvando(false); }
    };
    // 6.64: modelos reserva, usados na ordem quando o anterior falha (fora do ar, sem crédito, modelo recusado).
    const reservas = (k, rotulo, tarefa) => v[k] && (
        <div data-reservas={k} className="mt-2 space-y-1 border-l-2 border-slate-200 pl-3 dark:border-slate-700">
            <p className="text-xs text-slate-600 dark:text-slate-300">Reservas (opcional): entram, nesta ordem, se o modelo acima falhar. De preferência, de outro provedor.</p>
            <div className="grid gap-2 md:grid-cols-2">
                {[0, 1].map((i) => (
                    <SeletorModelo key={i} id={`ia-${k}-r${i}`} rotulo={`${rotulo}: reserva ${i + 1}`} modelos={modelos} tarefa={tarefa} valor={v[`${k}_r${i}`]} onChange={(x) => set(`${k}_r${i}`, x)} vazio={`Sem reserva ${i + 1}`} />
                ))}
            </div>
        </div>
    );
    return (
        <div className="max-w-4xl space-y-4">
            {!modelos.length && <Alert><AlertDescription>Nenhum modelo no catálogo do órgão. Configure um provedor e marque modelos em Painel Administrativo › Inteligência artificial (Provedores e chaves e Modelos).</AlertDescription></Alert>}
            <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                <h4 className="font-semibold text-slate-900 dark:text-white">Modelos</h4>
                <p className="text-sm text-slate-600 dark:text-slate-300">Sem modelo escolhido, o passo não acontece: nada é preenchido por adivinhação. A busca por sentido não tem reserva: os vetores precisam vir sempre do mesmo modelo.</p>
                <div className="space-y-1">
                    <label htmlFor="ia-leitura" className="block text-sm font-medium text-slate-900 dark:text-white">Leitor de imagens (imagens e PDF digitalizado)</label>
                    <TipoIndicado tarefa={TAREFAS.leitura} />
                    <SeletorModelo id="ia-leitura" rotulo="Leitor de imagens" modelos={modelos} tarefa={TAREFAS.leitura} valor={v.leitura} onChange={(x) => set('leitura', x)} vazio="Nenhum (imagens ficam sem texto)" />
                    {reservas('leitura', 'Leitor de imagens', TAREFAS.leitura)}
                </div>
                <div className="space-y-1">
                    <label htmlFor="ia-analise" className="block text-sm font-medium text-slate-900 dark:text-white">Analista (classificação e ementa)</label>
                    <TipoIndicado tarefa={TAREFAS.analise} />
                    <SeletorModelo id="ia-analise" rotulo="Analista do acervo" modelos={modelos} tarefa={TAREFAS.analise} valor={v.analise} onChange={(x) => set('analise', x)} vazio="Nenhum (sem classificação nem ementa automáticas)" />
                    {reservas('analise', 'Analista do acervo', TAREFAS.analise)}
                </div>
                <label className="flex items-start gap-3 text-sm text-slate-900 dark:text-white">
                    <Switch checked={v.pontos} onCheckedChange={(x) => set('pontos', x)} aria-label="Pontos relevantes" />
                    <span>Pontos relevantes (pessoas e cargos, citações, pontos tratados)<span className="block text-xs text-slate-500 dark:text-slate-400">Contém dados pessoais. Ligue só se o órgão precisar; o RIPD deve prever.</span></span>
                </label>
                <label className="flex items-start gap-3 text-sm text-slate-900 dark:text-white">
                    <Switch checked={v.automatico} onCheckedChange={(x) => set('automatico', x)} aria-label="Analisar ao enviar" />
                    <span>Analisar sozinho o que for enviado<span className="block text-xs text-slate-500 dark:text-slate-400">O custo sai do orçamento, em nome de quem enviou. Desligado, a análise é pedida na tela.</span></span>
                </label>
                <label className="flex items-start gap-3 text-sm text-slate-900 dark:text-white">
                    <Switch checked={!!v.lote} onCheckedChange={(x) => set('lote', x)} aria-label="Análise em lote" />
                    <span>Análise em lote: metade do preço, pronta em até 24 horas<span className="block text-xs text-slate-500 dark:text-slate-400">Vale para a análise automática, as fontes e a análise por coleção, pendentes ou todos, com analista da Anthropic ou da OpenAI. O botão Analisar de um documento segue na hora. Leitura de imagens e busca por sentido não esperam o lote.</span></span>
                </label>
            </section>
            <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                <h4 className="font-semibold text-slate-900 dark:text-white">Taxonomia do órgão</h4>
                <p className="text-sm text-slate-600 dark:text-slate-300">Um item por linha. A IA só escolhe valores destas listas; a curadoria também.</p>
                <div className="grid gap-3 md:grid-cols-2">
                    {[['tipos', 'Tipos de documento'], ['areas', 'Áreas'], ['assuntos', 'Assuntos'], ['naturezas', 'Naturezas']].map(([k, r]) => (
                        <label key={k} className="text-sm font-medium text-slate-900 dark:text-white">{r}
                            <Textarea id={`tax-${k}`} className="mt-1 font-mono text-xs" rows={8} value={v[k]} onChange={(e) => set(k, e.target.value)} />
                        </label>
                    ))}
                </div>
            </section>
            <BarraSalvar sujo={!!form}><Button disabled={!form || salvando} onClick={salvar}>{salvando && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Salvar</Button></BarraSalvar>
            <RegrasAcervo organization={organization} estado={estado} recarregar={recarregar} />
            <ConfigBuscaSentido organization={organization} estado={estado} recarregar={recarregar} />
        </div>
    );
}

const VETOR_LOCAL = {
    provedor: 'sigo', id: 'multilingual-e5-small', nome: 'multilingual-e5-small (IA local do SIGO: sem custo, o texto não sai do projeto)',
    provedor_nome: 'SIGO', capacidades: ['embedding'], entrada: 0, saida: 0, contexto: 512,
};

const nomeModelo = (modelos, e) => {
    if (!e) return '';
    const m = modelos.find((x) => x.provedor === e.provedor && x.id === e.modelo);
    return m ? `${m.provedor_nome}: ${m.nome || m.id}` : e.modelo;
};

/** Busca por sentido (etapa 5): modelo dos vetores, pesos da busca híbrida e troca de modelo com estimativa. */
function ConfigBuscaSentido({ organization, estado, recarregar }) {
    const vt = estado.vetores;
    // IA local do SIGO (docs/SERVICOS_DOCUMENTOS.md): aparece como opção quando o serviço está no ar.
    const catalogo = [...(vt.local_no_ar ? [VETOR_LOCAL] : []), ...(estado.modelos || [])];
    const modelos = catalogo.filter((m) => (m.capacidades || []).includes('embedding') || /embed/i.test(m.id));
    const textos = (estado.modelos || []).filter((m) => (m.capacidades || ['texto']).includes('texto'));
    const inicial = { modelo: vt.ativo ? `${(vt.alvo || vt.ativo).provedor}::${(vt.alvo || vt.ativo).modelo}` : '', peso_palavras: String(vt.peso_palavras), peso_sentido: String(vt.peso_sentido), reordenar: vt.reordenar ? `${vt.reordenar.provedor}::${vt.reordenar.modelo}` : '', contexto: !!vt.contexto };
    const [form, setForm] = useState(null);
    const [est, setEst] = useState(null);
    const [ocupado, setOcupado] = useState(false);
    const { processar, restantes } = useProcessarFila(organization.id, recarregar);
    const v = form || inicial;
    const escolha = (x) => (x ? { provedor: x.split('::')[0], modelo: x.split('::').slice(1).join('::') } : null);
    const pedido = () => ({
        modelo: escolha(v.modelo), reordenar: escolha(v.reordenar),
        peso_palavras: Number(v.peso_palavras), peso_sentido: Number(v.peso_sentido), contexto: !!v.contexto,
    });
    const estimar = async () => {
        setOcupado(true);
        try { setEst(await labAcervo(organization.id, 'vetores_estimar', pedido())); } catch (e) { toast.error(e?.message || 'Não foi possível estimar'); } finally { setOcupado(false); }
    };
    const salvar = async () => {
        setOcupado(true);
        try {
            const r = await labAcervo(organization.id, 'vetores_salvar', pedido());
            toast.success(r.na_fila ? `Salvo. ${r.na_fila} documento(s) na fila para a busca por sentido.` : 'Salvo.');
            setForm(null); setEst(null);
            await recarregar();
            if (r.na_fila) processar();
        } catch (e) { toast.error(e?.message || 'Não foi possível salvar'); } finally { setOcupado(false); }
    };
    return (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
            <h4 className="font-semibold text-slate-900 dark:text-white">Busca por sentido</h4>
            <p className="text-sm text-slate-600 dark:text-slate-300">
                Com um modelo de busca, o acervo encontra documentos pelo assunto, mesmo com outras palavras. Sem ele, a busca é só por palavras.
            </p>
            <p className="text-sm text-slate-900 dark:text-white">
                {vt.ativo ? <>Em uso: <strong>{nomeModelo([VETOR_LOCAL, ...catalogo], vt.ativo)}</strong>.</> : 'Desligada.'}
                {vt.alvo && <> Trocando para <strong>{nomeModelo([VETOR_LOCAL, ...catalogo], vt.alvo)}</strong>: faltam {vt.faltam_troca} documento(s). A busca segue no modelo anterior até terminar.</>}
            </p>
            {!modelos.length && <Alert><AlertDescription>Nenhum modelo de busca (embedding) no catálogo do órgão. Marque um na aba Modelos (por exemplo, text-embedding-3-small da OpenAI).</AlertDescription></Alert>}
            <div className="space-y-1">
                <label htmlFor="busca-modelo" className="block text-sm font-medium text-slate-900 dark:text-white">Modelo de busca</label>
                <TipoIndicado tarefa={TAREFAS.vetores} />
                <SeletorModelo id="busca-modelo" rotulo="Modelo de busca (vetores)" modelos={modelos} tarefa={TAREFAS.vetores} valor={v.modelo}
                    onChange={(x) => { setForm({ ...v, modelo: x }); setEst(null); }} vazio="Nenhum (busca só por palavras)" />
                <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">Trocar de modelo refaz os vetores de todo o acervo (com custo). O mesmo modelo serve para guardar e para buscar.</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-medium text-slate-900 dark:text-white">Peso das palavras (0 a 10)
                    <Input id="busca-peso-palavras" type="number" min={0} max={10} step={0.5} className="mt-1 w-32" value={v.peso_palavras} onChange={(e) => setForm({ ...v, peso_palavras: e.target.value })} />
                </label>
                <label className="text-sm font-medium text-slate-900 dark:text-white">Peso do sentido (0 a 10)
                    <Input id="busca-peso-sentido" type="number" min={0} max={10} step={0.5} className="mt-1 w-32" value={v.peso_sentido} onChange={(e) => setForm({ ...v, peso_sentido: e.target.value })} />
                </label>
            </div>
            <div className="space-y-1">
                <label htmlFor="busca-reordenar" className="block text-sm font-medium text-slate-900 dark:text-white">Reordenar os primeiros resultados</label>
                <TipoIndicado tarefa={TAREFAS.reordenar} />
                <SeletorModelo id="busca-reordenar" rotulo="Reordenar resultados" modelos={textos} tarefa={TAREFAS.reordenar} valor={v.reordenar}
                    onChange={(x) => { setForm({ ...v, reordenar: x }); setEst(null); }} vazio="Não reordenar" />
                <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">Um modelo de texto lê os 20 primeiros resultados e os põe em ordem de relevância. Melhora a busca e as respostas do assistente; custa uma chamada pequena por busca.</span>
            </div>
            <label className="flex items-start gap-2 text-sm font-medium text-slate-900 dark:text-white">
                <input id="busca-contexto" type="checkbox" className="mt-1 h-4 w-4" checked={!!v.contexto} onChange={(e) => { setForm({ ...v, contexto: e.target.checked }); setEst(null); }} />
                <span>Incluir o resumo do documento em cada trecho
                    <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">A classificação e a ementa da análise acompanham cada trecho na busca por sentido, e um trecho solto passa a ser achado pelo assunto do documento. Vale para documentos já analisados. Ligar refaz os vetores desses documentos (custo estimado antes de salvar) e gasta cerca de 15% a mais em cada vetorização.</span>
                </span>
            </label>
            {est && (
                <div className="rounded-md border border-slate-200 p-3 text-sm dark:border-slate-700">
                    <p className="text-slate-900 dark:text-white">{est.documentos ? <><strong>{est.documentos}</strong> documento(s) vão receber vetores do modelo. Custo estimado: <strong>{reais(est.estimativa_brl)}</strong>.</> : 'Nenhum documento precisa de vetores novos.'}</p>
                    {est.troca && <p className="text-xs text-slate-500 dark:text-slate-400">É uma troca de modelo: a busca segue no modelo atual até todos os documentos terem os vetores novos.</p>}
                    {est.sem_preco && <p className="text-xs text-slate-500 dark:text-slate-400">O modelo está sem preço no catálogo: a estimativa sai zero.</p>}
                </div>
            )}
            {restantes !== null && <p role="status" className="text-sm text-indigo-700 dark:text-indigo-300"><Loader2 className="mr-2 inline w-4 h-4 animate-spin" aria-hidden />Preparando a busca… faltam {restantes}. Pode sair: a fila continua sozinha.</p>}
            <div className="flex flex-wrap gap-2">
                {est
                    ? <><Button variant="outline" onClick={() => setEst(null)}>Cancelar</Button><Button disabled={ocupado} onClick={salvar}>{ocupado && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Confirmar e salvar</Button></>
                    : <Button disabled={!form || ocupado} onClick={estimar}>{ocupado && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Salvar busca por sentido</Button>}
            </div>
        </section>
    );
}
