import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { History, KeyRound, Loader2, OctagonX, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { labAutomacoes } from '@/services/laboratorioService';
import { BotoesExecutar, Execucoes, SEL, SituacaoAuto, brl, dataHora, descreverGatilho } from './Automacao';

/**
 * Painel Administrativo › Laboratório › Automação (etapa 14, docs/LABORATORIO.md 6.17):
 * parada de emergência, ações automáticas (criar, simular, rodar, histórico, retomar),
 * cofre de credenciais dos scripts e o Conector de PC (liga e revoga computadores).
 * Scripts se escrevem em Laboratório › Automação › Scripts.
 */

const cartao = 'rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900';
const titulo = 'font-semibold text-slate-900 dark:text-white';
const ajuda = 'text-sm text-slate-600 dark:text-slate-300';
const carregando = <div role="status" className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</div>;
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const NOVA = {
    id: '', nome: '', finalidade: '', ativa: false, gatilho: { tipo: 'agenda', dias: [1, 2, 3, 4, 5], hora: '08:00', evento: 'pe_autuado' }, pedido: '', perfil: '', esforco: 'padrao',
    modo: 'propor', justificativa: '', responsavel: '', disparam: [], script: '', limites: { teto_execucao_brl: 1, teto_mes_brl: 20, max_itens: 10 },
};

function useChamar(orgId) {
    const [ocupado, setOcupado] = useState('');
    const chamar = async (chave, action, extra, ok) => {
        setOcupado(chave);
        try {
            const r = await labAutomacoes(orgId, action, extra);
            if (ok) toast.success(ok);
            return r;
        } catch (e) {
            toast.error(e?.message || 'Não foi possível concluir.');
            return null;
        } finally { setOcupado(''); }
    };
    return { ocupado, chamar };
}

function Emergencia({ orgId, estado, recarregar }) {
    const [motivo, setMotivo] = useState('');
    const [confirmar, setConfirmar] = useState(false);
    const { ocupado, chamar } = useChamar(orgId);
    const em = estado.emergencia;
    return (
        <section className={`${cartao} space-y-2 ${em ? 'border-red-300 dark:border-red-800' : ''}`} aria-labelledby="auto-emerg">
            <h3 id="auto-emerg" className={titulo}>Parada de emergência</h3>
            {em ? (
                <>
                    <p className="text-sm font-medium text-red-800 dark:text-red-300">Tudo o que age sozinho está parado no órgão: {em.motivo}{em.por ? ` (por ${em.por})` : ''}.</p>
                    <Button variant="outline" disabled={!!ocupado} onClick={async () => { if (await chamar('e', 'emergencia', { ativa: false }, 'Ações automáticas retomadas.')) recarregar(); }}>Retomar</Button>
                </>
            ) : (
                <>
                    <p className={ajuda}>Para na hora as ações automáticas, os scripts e o Conector de PC, e faz o modo automático das conversas só propor. Nada é apagado.</p>
                    <Button variant="destructive" className="gap-1.5" onClick={() => setConfirmar(true)}><OctagonX className="h-4 w-4" aria-hidden /> Parar tudo</Button>
                </>
            )}
            {estado.parado && !em && <Alert><AlertDescription>{estado.parado}</AlertDescription></Alert>}
            <Dialog open={confirmar} onOpenChange={setConfirmar}>
                <DialogContent>
                    <DialogHeader><DialogTitle>Parar tudo o que age sozinho?</DialogTitle><DialogDescription>As pessoas responsáveis veem o motivo. Você retoma quando quiser.</DialogDescription></DialogHeader>
                    <label htmlFor="emerg-motivo" className="text-sm font-medium text-slate-900 dark:text-white">Motivo
                        <Input id="emerg-motivo" className="mt-1" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                    </label>
                    <DialogFooter>
                        <Button variant="ghost" onClick={() => setConfirmar(false)}>Cancelar</Button>
                        <Button variant="destructive" disabled={!motivo.trim() || !!ocupado} onClick={async () => { if (await chamar('e', 'emergencia', { ativa: true, motivo }, 'Tudo parado.')) { setConfirmar(false); setMotivo(''); recarregar(); } }}>Parar tudo</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </section>
    );
}

function EditorAuto({ orgId, inicial, meta, irreversiveis, fechar, salvo }) {
    const [a, setA] = useState(inicial);
    const [busca, setBusca] = useState('');
    const { ocupado, chamar } = useChamar(orgId);
    const g = a.gatilho;
    const mudarG = (patch) => setA({ ...a, gatilho: { ...g, ...patch } });
    const mudarL = (k, v) => setA({ ...a, limites: { ...a.limites, [k]: v } });
    // 6.78: relatório agendado (sem IA) no lugar do pedido ao assistente.
    const rel = a.relatorio;
    const mudarR = (patch) => setA({ ...a, relatorio: { ...rel, ...patch } });
    const mudarS = (patch) => mudarR({ spec: { ...rel.spec, ...patch } });
    const comRelatorio = (sim) => setA({
        ...a, relatorio: sim ? { spec: { sobre: 'consultas', texto: '', situacao: '', responsavel: '', agrupar: '' }, periodo_dias: 0, entrega: 'notificacao' } : null,
        gatilho: sim && g.tipo === 'evento' ? { ...g, tipo: 'agenda' } : g,
    });
    const salvar = async () => {
        const r = await chamar('salvar', 'auto_salvar', { automacao: { ...a, limites: Object.fromEntries(Object.entries(a.limites).map(([k, v]) => [k, Number(v)])) } }, 'Ação automática salva.');
        if (r) { setA({ ...a, id: r.automacao.id }); salvo(); }
    };
    const pessoasF = meta.pessoas.filter((p) => !busca || p.nome.toLowerCase().includes(busca.toLowerCase()));
    return (
        <section className={`${cartao} space-y-4`} aria-labelledby="auto-editor">
            <h3 id="auto-editor" className={titulo}>{inicial.id ? `Editar: ${inicial.nome}` : 'Nova ação automática'}</h3>
            <div className="grid gap-3 md:grid-cols-2">
                <label htmlFor="auto-nome" className="text-sm font-medium text-slate-900 dark:text-white">Nome
                    <Input id="auto-nome" className="mt-1" value={a.nome} onChange={(e) => setA({ ...a, nome: e.target.value })} />
                </label>
                <div className="flex items-end gap-2 pb-1">
                    <Switch id="auto-ativa" checked={a.ativa} onCheckedChange={(v) => setA({ ...a, ativa: v })} />
                    <label htmlFor="auto-ativa" className="text-sm font-medium text-slate-900 dark:text-white">Ligada</label>
                </div>
                <label htmlFor="auto-fin" className="text-sm font-medium text-slate-900 dark:text-white md:col-span-2">Finalidade (aparece para as pessoas)
                    <Input id="auto-fin" className="mt-1" value={a.finalidade} onChange={(e) => setA({ ...a, finalidade: e.target.value })} />
                </label>
            </div>

            <fieldset className="space-y-2">
                <legend className="text-sm font-semibold text-slate-900 dark:text-white">Quando roda</legend>
                <select aria-label="Gatilho" className={`${SEL} max-w-md`} value={g.tipo} onChange={(e) => mudarG({ tipo: e.target.value })}>
                    {meta.gatilhos.filter((x) => !rel || x.id !== 'evento').map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                </select>
                {g.tipo === 'agenda' && (
                    <div className="flex flex-wrap items-center gap-3">
                        {DIAS.map((d, i) => (
                            <label key={d} className="flex items-center gap-1 text-sm text-slate-800 dark:text-slate-100">
                                <Checkbox checked={g.dias.includes(i)} onCheckedChange={(v) => mudarG({ dias: v ? [...g.dias, i].sort() : g.dias.filter((x) => x !== i) })} /> {d}
                            </label>
                        ))}
                        <label htmlFor="auto-hora" className="flex items-center gap-1 text-sm text-slate-800 dark:text-slate-100">às <Input id="auto-hora" type="time" className="h-8 w-28" value={g.hora} onChange={(e) => mudarG({ hora: e.target.value })} /></label>
                        <span className="text-xs text-slate-500 dark:text-slate-400">horário de Brasília; a rotina passa a cada 5 minutos</span>
                    </div>
                )}
                {g.tipo === 'evento' && (
                    <div className="space-y-1">
                        <select aria-label="Evento" className={`${SEL} max-w-md`} value={g.evento} onChange={(e) => mudarG({ evento: e.target.value })}>
                            {meta.eventos.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                        </select>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Vale para registros criados depois de ligar. A rotina olha a cada 5 minutos e junta os novos numa execução.</p>
                    </div>
                )}
            </fieldset>

            <fieldset className="space-y-2">
                <legend className="text-sm font-semibold text-slate-900 dark:text-white">O que roda</legend>
                <label className="flex items-start gap-2 text-sm text-slate-800 dark:text-slate-100">
                    <input type="radio" name="auto-oque" className="mt-1" checked={!rel} onChange={() => comRelatorio(false)} /> Pedido ao assistente (usa IA e pode propor ações)
                </label>
                <label className="flex items-start gap-2 text-sm text-slate-800 dark:text-slate-100">
                    <input type="radio" name="auto-oque" className="mt-1" checked={!!rel} onChange={() => comRelatorio(true)} /> Relatório do órgão (sem IA e sem custo: totais, agrupamentos e planilha para baixar)
                </label>
            </fieldset>

            {rel && (
                <fieldset className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700" data-auto-relatorio>
                    <legend className="px-1 text-sm font-semibold text-slate-900 dark:text-white">Relatório</legend>
                    <div className="grid gap-3 md:grid-cols-3">
                        <label htmlFor="rel-sobre" className="text-sm font-medium text-slate-900 dark:text-white">Sobre
                            <select id="rel-sobre" className={`${SEL} mt-1`} value={rel.spec.sobre} onChange={(e) => mudarS({ sobre: e.target.value })}>
                                {meta.temas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                            </select>
                        </label>
                        <label htmlFor="rel-periodo" className="text-sm font-medium text-slate-900 dark:text-white">Período
                            <select id="rel-periodo" className={`${SEL} mt-1`} value={rel.periodo_dias} onChange={(e) => mudarR({ periodo_dias: Number(e.target.value) })}>
                                <option value={0}>Tudo</option><option value={1}>Último dia</option><option value={7}>Últimos 7 dias</option><option value={30}>Últimos 30 dias</option><option value={90}>Últimos 90 dias</option><option value={365}>Últimos 12 meses</option>
                                {![0, 1, 7, 30, 90, 365].includes(rel.periodo_dias) && <option value={rel.periodo_dias}>Últimos {rel.periodo_dias} dias</option>}
                            </select>
                        </label>
                        <label htmlFor="rel-entrega" className="text-sm font-medium text-slate-900 dark:text-white">Entrega
                            <select id="rel-entrega" className={`${SEL} mt-1`} value={rel.entrega} onChange={(e) => mudarR({ entrega: e.target.value })}>
                                {meta.entregas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                            </select>
                        </label>
                        <label htmlFor="rel-situacao" className="text-sm text-slate-800 dark:text-slate-100">Só a situação (opcional)
                            <Input id="rel-situacao" className="mt-1" value={rel.spec.situacao} onChange={(e) => mudarS({ situacao: e.target.value })} />
                        </label>
                        <label htmlFor="rel-resp" className="text-sm text-slate-800 dark:text-slate-100">Só o responsável (opcional)
                            <Input id="rel-resp" className="mt-1" value={rel.spec.responsavel} onChange={(e) => mudarS({ responsavel: e.target.value })} />
                        </label>
                        <label htmlFor="rel-texto" className="text-sm text-slate-800 dark:text-slate-100">Só com as palavras (opcional)
                            <Input id="rel-texto" className="mt-1" value={rel.spec.texto} onChange={(e) => mudarS({ texto: e.target.value })} />
                        </label>
                        <label htmlFor="rel-agrupar" className="text-sm text-slate-800 dark:text-slate-100">Agrupar também por (nome de uma coluna, opcional)
                            <Input id="rel-agrupar" className="mt-1" placeholder="Ex.: Tipo" value={rel.spec.agrupar} onChange={(e) => mudarS({ agrupar: e.target.value })} />
                        </label>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                        O relatório é montado com o acesso da pessoa responsável e entregue só a ela, numa conversa do Assistente com os botões Excel, CSV, Word e PDF.
                        O período conta sobre a data do tema (entrada, autuação). O e-mail leva o total e os agrupamentos, nunca os registros.
                    </p>
                </fieldset>
            )}

            {!rel && (<>
            <label htmlFor="auto-pedido" className="block text-sm font-medium text-slate-900 dark:text-white">O que o assistente deve fazer
                <Textarea id="auto-pedido" rows={4} className="mt-1" placeholder="Ex.: Para cada processo novo, marque urgência se o assunto envolver prazo judicial e explique o motivo." value={a.pedido} onChange={(e) => setA({ ...a, pedido: e.target.value })} />
            </label>

            <div className="grid gap-3 md:grid-cols-3">
                <label htmlFor="auto-perfil" className="text-sm font-medium text-slate-900 dark:text-white">Perfil
                    <select id="auto-perfil" className={`${SEL} mt-1`} value={a.perfil} onChange={(e) => setA({ ...a, perfil: e.target.value })}>
                        <option value="">Padrão do órgão</option>
                        {meta.perfis.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                    </select>
                </label>
                <label htmlFor="auto-esforco" className="text-sm font-medium text-slate-900 dark:text-white">Esforço
                    <select id="auto-esforco" className={`${SEL} mt-1`} value={a.esforco} onChange={(e) => setA({ ...a, esforco: e.target.value })}>
                        <option value="rapido">Rápido</option><option value="padrao">Padrão</option><option value="profundo">Profundo</option>
                    </select>
                </label>
                <label htmlFor="auto-script" className="text-sm font-medium text-slate-900 dark:text-white">Script antes (opcional)
                    <select id="auto-script" className={`${SEL} mt-1`} value={a.script} onChange={(e) => setA({ ...a, script: e.target.value })}>
                        <option value="">Nenhum</option>
                        {meta.scripts.map((s) => <option key={s.id} value={s.id}>{s.nome} ({s.tipo === 'pc' ? 'PC' : 'web'})</option>)}
                    </select>
                </label>
            </div>

            <fieldset className="space-y-2">
                <legend className="text-sm font-semibold text-slate-900 dark:text-white">O que roda sozinho</legend>
                {meta.modos.map((m) => (
                    <label key={m.id} className="flex items-start gap-2 text-sm text-slate-800 dark:text-slate-100">
                        <input type="radio" name="auto-modo" className="mt-1" checked={a.modo === m.id} onChange={() => setA({ ...a, modo: m.id })} /> {m.nome}
                    </label>
                ))}
                {a.modo === 'tudo' && (
                    <>
                        <label htmlFor="auto-just" className="block text-sm font-medium text-slate-900 dark:text-white">Justificativa (obrigatória; fica na auditoria)
                            <Textarea id="auto-just" rows={2} className="mt-1" value={a.justificativa} onChange={(e) => setA({ ...a, justificativa: e.target.value })} />
                        </label>
                        {!irreversiveis && <Alert><AlertDescription>A administração da plataforma não liberou ações irreversíveis em ações automáticas: só as reversíveis rodarão sozinhas; as irreversíveis ficam como propostas.</AlertDescription></Alert>}
                    </>
                )}
            </fieldset>
            </>)}

            <div className="grid gap-3 md:grid-cols-2">
                <label htmlFor="auto-resp" className="text-sm font-medium text-slate-900 dark:text-white">{rel ? 'Pessoa responsável (recebe o relatório, com o acesso dela)' : 'Pessoa responsável (age em nome dela, com o acesso e as ações dela)'}
                    <select id="auto-resp" className={`${SEL} mt-1`} value={a.responsavel} onChange={(e) => setA({ ...a, responsavel: e.target.value })}>
                        <option value="">Escolha…</option>
                        {meta.pessoas.map((p) => <option key={p.uid} value={p.uid}>{p.nome}</option>)}
                    </select>
                </label>
                <fieldset>
                    <legend className="text-sm font-medium text-slate-900 dark:text-white">Também podem disparar (Rodar agora)</legend>
                    <Input aria-label="Filtrar pessoas" placeholder="Filtrar…" className="mt-1 h-8 text-sm" value={busca} onChange={(e) => setBusca(e.target.value)} />
                    <div className="mt-1 max-h-32 overflow-auto rounded-md border border-slate-200 p-2 dark:border-slate-700">
                        {pessoasF.map((p) => (
                            <label key={p.uid} className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100">
                                <Checkbox checked={a.disparam.includes(p.uid)} onCheckedChange={(v) => setA({ ...a, disparam: v ? [...a.disparam, p.uid] : a.disparam.filter((x) => x !== p.uid) })} /> {p.nome}
                            </label>
                        ))}
                    </div>
                </fieldset>
            </div>

            <fieldset className={rel ? 'hidden' : 'grid gap-3 md:grid-cols-3'}>
                <legend className="mb-1 text-sm font-semibold text-slate-900 dark:text-white">Limites (passou, pausa e avisa)</legend>
                <label htmlFor="auto-teto" className="text-sm text-slate-800 dark:text-slate-100">Teto por execução (R$)<Input id="auto-teto" type="number" min="0.05" step="0.05" className="mt-1" value={a.limites.teto_execucao_brl} onChange={(e) => mudarL('teto_execucao_brl', e.target.value)} /></label>
                <label htmlFor="auto-mes" className="text-sm text-slate-800 dark:text-slate-100">Teto do mês (R$)<Input id="auto-mes" type="number" min="0.1" step="1" className="mt-1" value={a.limites.teto_mes_brl} onChange={(e) => mudarL('teto_mes_brl', e.target.value)} /></label>
                <label htmlFor="auto-itens" className="text-sm text-slate-800 dark:text-slate-100">Registros por execução<Input id="auto-itens" type="number" min="1" max="50" className="mt-1" value={a.limites.max_itens} onChange={(e) => mudarL('max_itens', e.target.value)} /></label>
            </fieldset>
            <p className="text-xs text-slate-500 dark:text-slate-400">Pausa sozinha depois de 3 falhas seguidas ou ao passar de um teto. Cada execução vira uma conversa da pessoa responsável, com a trilha completa.</p>

            <div className="flex flex-wrap gap-2">
                <Button disabled={!!ocupado} onClick={salvar}>{ocupado === 'salvar' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}Salvar</Button>
                <Button variant="ghost" onClick={fechar}>Fechar</Button>
            </div>
        </section>
    );
}

function Automacoes({ orgId, estado }) {
    const qc = useQueryClient();
    const q = useQuery({ queryKey: ['lab-auto-lista', orgId], queryFn: () => labAutomacoes(orgId, 'auto_listar'), retry: false });
    const [editando, setEditando] = useState(null);
    const [aberta, setAberta] = useState('');
    const [excluir, setExcluir] = useState(null);
    const { ocupado, chamar } = useChamar(orgId);
    if (q.isLoading) return carregando;
    if (q.isError) return <ErroQuery q={q} />;
    const m = q.data;
    const recarregar = () => { q.refetch(); qc.invalidateQueries({ queryKey: ['lab-auto-minhas', orgId] }); };
    if (editando) return <EditorAuto orgId={orgId} inicial={editando} meta={m} irreversiveis={estado.irreversiveis_plataforma} fechar={() => setEditando(null)} salvo={recarregar} />;
    return (
        <section className={`${cartao} space-y-3`} aria-labelledby="auto-lista">
            <div className="flex flex-wrap items-center gap-2">
                <h3 id="auto-lista" className={titulo}>Ações automáticas</h3>
                <Button size="sm" className="ml-auto gap-1.5" disabled={!m.pessoas.length} onClick={() => setEditando(structuredClone(NOVA))}><Plus className="h-4 w-4" aria-hidden /> Nova ação automática</Button>
            </div>
            <p className={ajuda}>O assistente faz um pedido fixo, por agenda, quando entram registros novos ou pelo botão, em nome de uma pessoa responsável. Comece em "Só propor" e use Simular antes de ligar.</p>
            {!m.automacoes.length ? <p className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">Nenhuma ação automática. Crie a primeira em Nova ação automática.</p> : (
                <ul className="space-y-3">
                    {m.automacoes.map((a) => (
                        <li key={a.id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                            <div className="flex flex-wrap items-baseline gap-2">
                                <h4 className="font-semibold text-slate-900 dark:text-white">{a.nome}</h4>
                                <SituacaoAuto a={a} />
                            </div>
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                                {descreverGatilho(a.gatilho)} · {a.relatorio
                                    ? `Relatório sem IA: ${m.temas.find((x) => x.id === a.relatorio.spec.sobre)?.nome || a.relatorio.spec.sobre} · ${m.entregas.find((x) => x.id === a.relatorio.entrega)?.nome || ''} · para: ${a.responsavel_nome || '—'}`
                                    : `${m.modos.find((x) => x.id === a.modo)?.nome.split(' (')[0]} · responsável: ${a.responsavel_nome || '—'} · mês: ${brl(a.gasto_mes)} de ${brl(a.limites.teto_mes_brl)}`}{a.ultima ? ` · última: ${dataHora(a.ultima.em)}` : ''}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-2">
                                <BotoesExecutar orgId={orgId} a={a} ocupado={ocupado} chamar={chamar} depois={recarregar} />
                                <Button size="sm" variant="outline" onClick={() => setEditando(structuredClone(a))}>Editar</Button>
                                {a.pausada && <Button size="sm" variant="outline" disabled={!!ocupado} onClick={async () => { if (await chamar('ret', 'auto_retomar', { id: a.id }, 'Retomada.')) recarregar(); }}>Retomar</Button>}
                                <Button size="sm" variant="ghost" className="gap-1.5" aria-expanded={aberta === a.id} onClick={() => setAberta(aberta === a.id ? '' : a.id)}><History className="h-3.5 w-3.5" aria-hidden /> Histórico</Button>
                                <Button size="sm" variant="ghost" className="text-red-700 dark:text-red-300" onClick={() => setExcluir(a)}>Excluir</Button>
                            </div>
                            {aberta === a.id && <div className="mt-3"><Execucoes orgId={orgId} id={a.id} /></div>}
                        </li>
                    ))}
                </ul>
            )}
            <Dialog open={!!excluir} onOpenChange={(o) => !o && setExcluir(null)}>
                <DialogContent>
                    <DialogHeader><DialogTitle>Excluir "{excluir?.nome}"?</DialogTitle><DialogDescription>Ela para de rodar e some da lista. As conversas das execuções continuam com a pessoa responsável e a auditoria fica.</DialogDescription></DialogHeader>
                    <DialogFooter>
                        <Button variant="ghost" onClick={() => setExcluir(null)}>Cancelar</Button>
                        <Button variant="destructive" disabled={!!ocupado} onClick={async () => { if (await chamar('x', 'auto_excluir', { id: excluir.id }, 'Excluída.')) { setExcluir(null); recarregar(); } }}>Excluir</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </section>
    );
}

function Cofre({ orgId }) {
    const q = useQuery({ queryKey: ['lab-cofre', orgId], queryFn: () => labAutomacoes(orgId, 'cofre_obter'), retry: false });
    const [nome, setNome] = useState('');
    const [valor, setValor] = useState('');
    const { ocupado, chamar } = useChamar(orgId);
    const guardar = async (n, v) => { if (await chamar(`c-${n}`, 'cofre_guardar', { nome: n, valor: v }, v ? 'Credencial guardada.' : 'Credencial removida.')) { setNome(''); setValor(''); q.refetch(); } };
    return (
        <section className={`${cartao} space-y-3`} aria-labelledby="auto-cofre">
            <h3 id="auto-cofre" className={titulo}>Cofre de credenciais</h3>
            <p className={ajuda}>Usuários e senhas que scripts de web usam para entrar em sites ({'{{cofre.nome}}'} no endereço ou nos campos). Ficam cifrados; a tela vê só o fim; nunca vão à IA nem ao resultado do script.</p>
            {q.isLoading ? carregando : q.isError ? <ErroQuery q={q} /> : (
                q.data.itens.length ? (
                    <ul className="divide-y divide-slate-200 text-sm dark:divide-slate-700">
                        {q.data.itens.map((x) => (
                            <li key={x.nome} className="flex flex-wrap items-center gap-2 py-2">
                                <code className="font-mono text-slate-900 dark:text-white">{x.nome}</code>
                                <span className="text-slate-600 dark:text-slate-300">termina em <span className="font-mono">{x.final}</span> · {x.por} · {dataHora(x.em)}</span>
                                <Button size="sm" variant="ghost" className="ml-auto" disabled={!!ocupado} onClick={() => guardar(x.nome, '')}>Remover</Button>
                            </li>
                        ))}
                    </ul>
                ) : <p className="text-sm text-slate-600 dark:text-slate-300">Nenhuma credencial guardada.</p>
            )}
            <div className="flex flex-wrap items-end gap-2">
                <label htmlFor="cofre-nome" className="text-xs font-medium text-slate-700 dark:text-slate-200">Nome (minúsculas, números e _)<Input id="cofre-nome" className="mt-1 h-8 w-48 font-mono text-sm" value={nome} onChange={(e) => setNome(e.target.value.toLowerCase())} /></label>
                <label htmlFor="cofre-valor" className="text-xs font-medium text-slate-700 dark:text-slate-200">Valor<Input id="cofre-valor" type="password" autoComplete="off" className="mt-1 h-8 w-56 text-sm" value={valor} onChange={(e) => setValor(e.target.value)} /></label>
                <Button size="sm" className="gap-1.5" disabled={!nome || !valor || !!ocupado} onClick={() => guardar(nome, valor)}><KeyRound className="h-3.5 w-3.5" aria-hidden /> Guardar</Button>
            </div>
        </section>
    );
}

function ConectorPC({ orgId, estado, recarregar }) {
    const q = useQuery({ queryKey: ['lab-pc-orgao', orgId], queryFn: () => labAutomacoes(orgId, 'pc_orgao'), retry: false });
    const { ocupado, chamar } = useChamar(orgId);
    return (
        <section className={`${cartao} space-y-3`} aria-labelledby="auto-pc">
            <div className="flex flex-wrap items-center gap-3">
                <h3 id="auto-pc" className={titulo}>Conector de PC</h3>
                <Switch id="pc-ligado" checked={estado.pc_ligado} disabled={!!ocupado} onCheckedChange={async (v) => { if (await chamar('pc', 'pc_config', { ligado: v }, v ? 'Conector de PC ligado.' : 'Conector de PC desligado.')) recarregar(); }} />
                <label htmlFor="pc-ligado" className="text-sm text-slate-800 dark:text-slate-100">{estado.pc_ligado ? 'Ligado' : 'Desligado'}</label>
            </div>
            <p className={ajuda}>Programa que a pessoa instala no próprio computador para rodar scripts de PC nas pastas que ela autorizar (ler, listar, criar pasta, mover, renomear; nada é apagado). Cada um pareia em Laboratório › Automação › Meus computadores. Instruções para a TI: tools/conector-pc/README.md no repositório.</p>
            {q.isLoading ? carregando : q.isError ? <ErroQuery q={q} /> : (
                q.data.dispositivos.length ? (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="text-xs uppercase text-slate-500 dark:text-slate-400"><tr><th className="py-1 pr-3">Pessoa</th><th className="py-1 pr-3">Computador</th><th className="py-1 pr-3">Situação</th><th className="py-1 pr-3">Último contato</th><th /></tr></thead>
                            <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                                {q.data.dispositivos.map((d) => (
                                    <tr key={d.id}>
                                        <td className="py-2 pr-3 text-slate-900 dark:text-white">{d.pessoa}</td>
                                        <td className="py-2 pr-3 text-slate-700 dark:text-slate-200">{d.nome}{d.sistema ? ` (${d.sistema})` : ''}</td>
                                        <td className="py-2 pr-3">{!d.ativo ? <span className="text-slate-500">Revogado</span> : d.online ? <span className="text-emerald-700 dark:text-emerald-300">Conectado</span> : <span className="text-slate-700 dark:text-slate-200">Pareado</span>}</td>
                                        <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">{dataHora(d.ultimo_contato)}</td>
                                        <td className="py-2 text-right">{d.ativo && <Button size="sm" variant="ghost" className="text-red-700 dark:text-red-300" disabled={!!ocupado} onClick={async () => { if (await chamar(`r-${d.id}`, 'pc_revogar', { dispositivo: d.id }, 'Computador revogado.')) q.refetch(); }}>Revogar</Button>}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : <p className="text-sm text-slate-600 dark:text-slate-300">Nenhum computador pareado no órgão.</p>
            )}
        </section>
    );
}

export function ConfigAutomacao({ organization }) {
    const orgId = organization.id;
    const q = useQuery({ queryKey: ['lab-auto-estado', orgId], queryFn: () => labAutomacoes(orgId, 'estado'), retry: false });
    if (q.isLoading) return carregando;
    if (q.isError) return <ErroQuery q={q} />;
    const recarregar = () => q.refetch();
    return (
        <div className="space-y-4">
            {q.data.bloqueio && <Alert><AlertDescription>{q.data.bloqueio}</AlertDescription></Alert>}
            <Emergencia orgId={orgId} estado={q.data} recarregar={recarregar} />
            <Automacoes orgId={orgId} estado={q.data} />
            <Cofre orgId={orgId} />
            <ConectorPC orgId={orgId} estado={q.data} recarregar={recarregar} />
            <p className={ajuda}>Scripts se escrevem e publicam em Laboratório › Automação › Scripts.</p>
        </div>
    );
}
