import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
    ArrowDown, ArrowUp, Check, ChevronDown, ChevronRight, Copy, Download, FlaskConical, History, Laptop, Loader2, Play, Plus, Trash2, Undo2, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { labAutomacoes } from '@/services/laboratorioService';
import { createPageUrl } from '@/utils';
import { sistemaDoNavegador, linhaUnix, arquivoWindows } from '@/lib/instaladorConector';

/**
 * Laboratório › Automação (etapa 14, docs/LABORATORIO.md 6.17): as ações automáticas da pessoa
 * (responsável ou autorizada a disparar), os scripts do órgão (quem escreve edita, testa e vê
 * versões; quem configura publica) e os computadores pareados pelo Conector de PC.
 * A configuração das ações automáticas, do cofre e da emergência fica no Painel Administrativo.
 */

export const SEL = 'block w-full rounded-md border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white';
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const NOME_EVENTO = { pe_autuado: 'Processo eletrônico autuado', consulta_criada: 'Consulta criada', expediente_criado: 'Expediente criado', parceria_criada: 'Parceria criada' };
export const descreverGatilho = (g) => (g?.tipo === 'agenda' ? `Agenda: ${(g.dias || []).map((d) => DIAS[d]).join(', ')} às ${g.hora}`
    : g?.tipo === 'evento' ? `Evento: ${NOME_EVENTO[g.evento] || g.evento}` : 'Comando: só pelo botão Rodar agora');
export const STATUS_EXEC = {
    preparando: 'Preparando', rodando: 'Rodando', aguardando_pc: 'Aguardando o computador', aguardando_aprovacao: 'Aguarda aprovação',
    concluido: 'Concluída', erro: 'Erro', parado: 'Parada',
};
const COR_EXEC = { concluido: 'text-emerald-700 dark:text-emerald-300', erro: 'text-red-700 dark:text-red-300', aguardando_aprovacao: 'text-amber-700 dark:text-amber-300' };
export const dataHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
export const brl = (v) => `R$ ${Number(v || 0).toFixed(2).replace('.', ',')}`;
const carregando = <div role="status" className="flex items-center gap-2 py-3 text-sm text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</div>;
const vazio = (t) => <p className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">{t}</p>;
const cartao = 'rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900';

/** Executa uma chamada com estado de ocupado e toast; devolve o resultado ou null. */
function useChamar(orgId) {
    const [ocupado, setOcupado] = useState('');
    const chamar = async (chave, action, extra, ok) => {
        setOcupado(chave);
        try {
            const r = await labAutomacoes(orgId, action, extra);
            if (ok) toast.success(typeof ok === 'function' ? ok(r) : ok);
            return r;
        } catch (e) {
            toast.error(e?.message || 'Não foi possível concluir.');
            return null;
        } finally { setOcupado(''); }
    };
    return { ocupado, chamar };
}

/** Histórico de execuções de uma ação automática (abre a conversa quando é da pessoa). */
export function Execucoes({ orgId, id }) {
    const navigate = useNavigate();
    const q = useQuery({ queryKey: ['lab-auto-exec', orgId, id], queryFn: () => labAutomacoes(orgId, 'auto_execucoes', { id }), refetchInterval: (qq) => ((qq.state.data?.execucoes || []).some((e) => ['preparando', 'rodando', 'aguardando_pc'].includes(e.status)) ? 5000 : false) });
    if (q.isLoading) return carregando;
    if (q.isError) return <ErroQuery q={q} />;
    const lista = q.data.execucoes;
    if (!lista.length) return vazio('Nenhuma execução ainda. Use Simular para ver o que ela faria sem executar nada.');
    return (
        <ol className="space-y-2" aria-label="Execuções">
            {lista.map((e) => (
                <li key={e.id} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="font-medium text-slate-900 dark:text-white">{dataHora(e.em)}</span>
                        <span className={`font-medium ${COR_EXEC[e.status] || 'text-slate-700 dark:text-slate-200'}`}>{STATUS_EXEC[e.status] || e.status}</span>
                        <span className="text-slate-600 dark:text-slate-300">{e.simulacao ? 'Simulação' : { agenda: 'Pela agenda', evento: 'Por evento', comando: 'Rodar agora' }[e.gatilho] || e.gatilho}{e.por ? ` · ${e.por}` : ''}</span>
                        <span className="text-slate-600 dark:text-slate-300">{brl(e.custo_brl)}</span>
                        {e.conversa && <Button size="sm" variant="link" className="h-auto p-0" onClick={() => navigate(`${createPageUrl('Organization')}?id=${encodeURIComponent(orgId)}&tab=laboratorio&conversa=${encodeURIComponent(e.conversa)}`)}>Abrir a conversa</Button>}
                    </div>
                    {e.erro && <p className="mt-1 text-red-700 dark:text-red-300">{e.erro}</p>}
                    {e.script?.nome && <p className="mt-1 text-slate-600 dark:text-slate-300">Script: {e.script.nome} (versão {e.script.versao}){e.script.trilha?.length ? ` · ${e.script.trilha.join(' · ')}` : ''}</p>}
                    {(e.acoes || []).length > 0 && (
                        <ul className="mt-1 list-disc pl-5 text-slate-700 dark:text-slate-200">
                            {e.acoes.map((a, i) => <li key={i}>{a.nome}: {a.situacao === 'simulada' ? `faria em ${a.itens} registro(s)` : a.situacao === 'pendente' ? `aguarda aprovação (${a.itens})` : `${a.feitos} de ${a.itens} feito(s)${a.automatica ? ', sozinha' : ''}`}</li>)}
                        </ul>
                    )}
                    {e.resumo && <details className="mt-1"><summary className="cursor-pointer text-slate-600 dark:text-slate-300">Resposta</summary><p className="mt-1 whitespace-pre-wrap text-slate-700 dark:text-slate-200">{e.resumo}</p></details>}
                </li>
            ))}
        </ol>
    );
}

/** Botões Rodar agora / Simular, com o resultado em toast e o histórico atualizado. */
export function BotoesExecutar({ orgId, a, ocupado, chamar, depois }) {
    const qc = useQueryClient();
    const executar = async (acao) => {
        const r = await chamar(`${acao}-${a.id}`, acao, { id: a.id });
        if (!r) return;
        qc.invalidateQueries({ queryKey: ['lab-auto-exec', orgId, a.id] });
        depois?.();
        const msg = r.status === 'erro' ? `Terminou com erro: ${r.erro}` : r.status === 'aguardando_pc' ? 'Enviado ao computador da pessoa responsável.'
            : r.status === 'aguardando_aprovacao' ? 'Pronto: há ações aguardando aprovação da pessoa responsável.' : `${acao === 'auto_simular' ? 'Simulação concluída' : 'Concluída'} (${brl(r.custo_brl)}).`;
        (r.status === 'erro' ? toast.error : toast.success)(msg);
    };
    return (
        <>
            <Button size="sm" className="gap-1.5" disabled={!!ocupado || !a.ativa || !!a.pausada} title={!a.ativa ? 'Ligue a ação automática para rodar' : a.pausada ? 'Está pausada' : undefined} onClick={() => executar('auto_rodar')}>
                {ocupado === `auto_rodar-${a.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Play className="h-3.5 w-3.5" aria-hidden />} Rodar agora
            </Button>
            <Button size="sm" variant="outline" className="gap-1.5" disabled={!!ocupado} onClick={() => executar('auto_simular')}>
                {ocupado === `auto_simular-${a.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <FlaskConical className="h-3.5 w-3.5" aria-hidden />} Simular
            </Button>
        </>
    );
}

export function SituacaoAuto({ a }) {
    if (a.pausada) return <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">Pausada: {a.pausada.motivo}</span>;
    if (!a.ativa) return <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Desligada</span>;
    return <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Ligada{a.proxima_em ? ` · próxima ${dataHora(a.proxima_em)}` : ''}</span>;
}

// ---------------------------------------------------------------- minhas ações automáticas

function MinhasAutomacoes({ orgId }) {
    const q = useQuery({ queryKey: ['lab-auto-minhas', orgId], queryFn: () => labAutomacoes(orgId, 'auto_minhas'), retry: false });
    const { ocupado, chamar } = useChamar(orgId);
    const [aberta, setAberta] = useState('');
    if (q.isLoading) return carregando;
    if (q.isError) return <ErroQuery q={q} />;
    const lista = q.data.automacoes;
    if (!lista.length) return vazio('Você não é responsável por nenhuma ação automática nem foi autorizada a disparar alguma. Quem configura o Laboratório cria as ações automáticas no Painel Administrativo.');
    return (
        <ul className="space-y-3">
            {lista.map((a) => (
                <li key={a.id} className={cartao}>
                    <div className="flex flex-wrap items-baseline gap-2">
                        <h4 className="font-semibold text-slate-900 dark:text-white">{a.nome}</h4>
                        <SituacaoAuto a={a} />
                        {a.sou_responsavel && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">Você é a responsável</span>}
                    </div>
                    {a.finalidade && <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">{a.finalidade}</p>}
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{descreverGatilho(a.gatilho)} · {a.relatorio ? 'relatório sem IA, entregue à pessoa responsável' : `gasto no mês ${brl(a.gasto_mes)} de ${brl(a.limites.teto_mes_brl)}`}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                        <BotoesExecutar orgId={orgId} a={a} ocupado={ocupado} chamar={chamar} depois={() => q.refetch()} />
                        <Button size="sm" variant="ghost" className="gap-1.5" aria-expanded={aberta === a.id} onClick={() => setAberta(aberta === a.id ? '' : a.id)}>
                            <History className="h-3.5 w-3.5" aria-hidden /> Histórico
                        </Button>
                    </div>
                    {aberta === a.id && <div className="mt-3"><Execucoes orgId={orgId} id={a.id} /></div>}
                </li>
            ))}
        </ul>
    );
}

// ---------------------------------------------------------------- scripts

const PASSO_NOVO = {
    abrir: { tipo: 'abrir', url: 'https://', metodo: 'GET', campos: {}, guardar_em: 'pagina' }, extrair: { tipo: 'extrair', de: 'pagina', inicio: '', fim: '', guardar_em: 'trecho' },
    resultado: { tipo: 'resultado', texto: '{{trecho}}' }, listar: { tipo: 'listar', pasta: '.' }, ler: { tipo: 'ler', arquivo: '' }, criar_pasta: { tipo: 'criar_pasta', pasta: '' },
    mover: { tipo: 'mover', de: '', para: '' }, renomear: { tipo: 'renomear', arquivo: '', novo_nome: '' },
};
const CAMPOS_PASSO = {
    abrir: [['url', 'Endereço (https://…; use {{variável}} e, em script de web, {{cofre.nome}})']],
    extrair: [['de', 'Ler da variável'], ['inicio', 'Texto que vem antes do trecho'], ['fim', 'Texto que vem depois (opcional)'], ['guardar_em', 'Guardar o trecho em']],
    resultado: [['texto', 'Texto do resultado (use {{variável}}; nunca credenciais)', true]],
    listar: [['pasta', 'Pasta (relativa à pasta principal autorizada no computador)']], ler: [['arquivo', 'Arquivo de texto']], criar_pasta: [['pasta', 'Nova pasta']],
    mover: [['de', 'Arquivo'], ['para', 'Pasta de destino']], renomear: [['arquivo', 'Arquivo'], ['novo_nome', 'Novo nome (sem barra)']],
};
const camposTexto = (c) => Object.entries(c || {}).map(([k, v]) => `${k}=${v}`).join('\n');
const textoCampos = (t) => Object.fromEntries(t.split('\n').map((l) => l.split('=')).filter((x) => x[0]?.trim()).map(([k, ...v]) => [k.trim(), v.join('=').trim()]));

function EditorPasso({ p, i, total, tipos, mudar, mover, remover }) {
    const id = (k) => `passo-${i}-${k}`;
    return (
        <li className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
            <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Passo {i + 1}</span>
                <label className="sr-only" htmlFor={id('tipo')}>Tipo do passo {i + 1}</label>
                <select id={id('tipo')} className={`${SEL} w-auto`} value={p.tipo} onChange={(e) => mudar({ ...PASSO_NOVO[e.target.value] })}>
                    {tipos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                </select>
                <span className="ml-auto flex gap-1">
                    <Button size="icon" variant="ghost" className="h-7 w-7" disabled={i === 0} onClick={() => mover(-1)} aria-label={`Subir o passo ${i + 1}`}><ArrowUp className="h-3.5 w-3.5" aria-hidden /></Button>
                    <Button size="icon" variant="ghost" className="h-7 w-7" disabled={i === total - 1} onClick={() => mover(1)} aria-label={`Descer o passo ${i + 1}`}><ArrowDown className="h-3.5 w-3.5" aria-hidden /></Button>
                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={remover} aria-label={`Remover o passo ${i + 1}`}><Trash2 className="h-3.5 w-3.5" aria-hidden /></Button>
                </span>
            </div>
            <div className="mt-2 grid gap-2 md:grid-cols-2">
                {(CAMPOS_PASSO[p.tipo] || []).map(([k, rot, longo]) => (
                    <label key={k} htmlFor={id(k)} className={`text-xs font-medium text-slate-700 dark:text-slate-200 ${longo || k === 'url' ? 'md:col-span-2' : ''}`}>{rot}
                        {longo ? <Textarea id={id(k)} rows={3} className="mt-1 text-sm" value={p[k] || ''} onChange={(e) => mudar({ ...p, [k]: e.target.value })} />
                            : <Input id={id(k)} className="mt-1 h-8 text-sm" value={p[k] || ''} onChange={(e) => mudar({ ...p, [k]: e.target.value })} />}
                    </label>
                ))}
                {p.tipo === 'abrir' && (
                    <>
                        <label htmlFor={id('metodo')} className="text-xs font-medium text-slate-700 dark:text-slate-200">Método
                            <select id={id('metodo')} className={`${SEL} mt-1`} value={p.metodo} onChange={(e) => mudar({ ...p, metodo: e.target.value })}>
                                <option value="GET">GET (abrir a página; campos vão no endereço)</option>
                                <option value="POST">POST (enviar formulário)</option>
                            </select>
                        </label>
                        <label htmlFor={id('guardar')} className="text-xs font-medium text-slate-700 dark:text-slate-200">Guardar o texto da página em
                            <Input id={id('guardar')} className="mt-1 h-8 text-sm" value={p.guardar_em || ''} onChange={(e) => mudar({ ...p, guardar_em: e.target.value })} />
                        </label>
                        <label htmlFor={id('campos')} className="text-xs font-medium text-slate-700 dark:text-slate-200 md:col-span-2">Campos (um por linha: nome=valor)
                            <Textarea id={id('campos')} rows={2} className="mt-1 font-mono text-xs" value={p._campos ?? camposTexto(p.campos)} onChange={(e) => mudar({ ...p, _campos: e.target.value, campos: textoCampos(e.target.value) })} />
                        </label>
                    </>
                )}
            </div>
        </li>
    );
}

const scriptVazio = (tipo = 'web') => ({ id: '', nome: '', descricao: '', versao: { tipo, dominios: [], entradas: [], passos: tipo === 'web' ? [PASSO_NOVO.abrir, PASSO_NOVO.extrair, PASSO_NOVO.resultado] : [PASSO_NOVO.listar] } });

function EditorScript({ orgId, inicial, meta, podePublicar, fechar, salvo }) {
    const [s, setS] = useState(inicial);
    const [dominios, setDominios] = useState(inicial.versao.dominios.join('\n'));
    const { ocupado, chamar } = useChamar(orgId);
    const v = s.versao;
    const mudarV = (patch) => setS((x) => ({ ...x, versao: { ...x.versao, ...patch } }));
    const passos = v.passos;
    const limpar = () => ({ ...v, dominios: dominios.split('\n').map((x) => x.trim()).filter(Boolean), passos: passos.map(({ _campos, ...p }) => p) });
    const salvar = async () => {
        const r = await chamar('salvar', 'script_salvar', { id: s.id || undefined, nome: s.nome, descricao: s.descricao, versao: limpar() }, 'Rascunho salvo.');
        if (r) { setS((x) => ({ ...x, id: r.script.id })); salvo(); }
        return r;
    };
    const publicar = async () => {
        const salvoAgora = await salvar();
        if (!salvoAgora) return;
        const r = await chamar('publicar', 'script_publicar', { id: salvoAgora.script.id }, (x) => `Versão ${x.versao} publicada.`);
        if (r) { salvo(); fechar(); }
    };
    return (
        <section className={`${cartao} space-y-3`} aria-labelledby="editor-script">
            <h4 id="editor-script" className="font-semibold text-slate-900 dark:text-white">{s.id ? `Editar: ${inicial.nome}` : 'Novo script'}</h4>
            <div className="grid gap-3 md:grid-cols-2">
                <label htmlFor="script-nome" className="text-sm font-medium text-slate-900 dark:text-white">Nome
                    <Input id="script-nome" className="mt-1" value={s.nome} onChange={(e) => setS({ ...s, nome: e.target.value })} />
                </label>
                <label htmlFor="script-tipo" className="text-sm font-medium text-slate-900 dark:text-white">Onde roda
                    <select id="script-tipo" className={`${SEL} mt-1`} value={v.tipo} onChange={(e) => mudarV({ tipo: e.target.value, passos: scriptVazio(e.target.value).versao.passos })}>
                        {meta.tipos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                    </select>
                </label>
                <label htmlFor="script-desc" className="text-sm font-medium text-slate-900 dark:text-white md:col-span-2">Para que serve
                    <Textarea id="script-desc" rows={2} className="mt-1" value={s.descricao} onChange={(e) => setS({ ...s, descricao: e.target.value })} />
                </label>
                {passos.some((p) => p.tipo === 'abrir') && (
                    <label htmlFor="script-dominios" className="text-sm font-medium text-slate-900 dark:text-white md:col-span-2">Domínios que o script pode abrir (um por linha)
                        <Textarea id="script-dominios" rows={2} className="mt-1 font-mono text-xs" value={dominios} onChange={(e) => setDominios(e.target.value)} />
                    </label>
                )}
            </div>
            <fieldset className="space-y-2">
                <legend className="text-sm font-medium text-slate-900 dark:text-white">Entradas (o que se pergunta ao rodar; viram {'{{nome}}'})</legend>
                {v.entradas.map((e, i) => (
                    <div key={i} className="flex flex-wrap items-end gap-2">
                        <label className="text-xs text-slate-700 dark:text-slate-200">Nome<Input className="mt-1 h-8 w-36 font-mono text-xs" value={e.nome} onChange={(x) => mudarV({ entradas: v.entradas.map((y, j) => (j === i ? { ...y, nome: x.target.value } : y)) })} /></label>
                        <label className="text-xs text-slate-700 dark:text-slate-200">Rótulo<Input className="mt-1 h-8 w-48 text-sm" value={e.rotulo} onChange={(x) => mudarV({ entradas: v.entradas.map((y, j) => (j === i ? { ...y, rotulo: x.target.value } : y)) })} /></label>
                        <label className="text-xs text-slate-700 dark:text-slate-200">Valor padrão<Input className="mt-1 h-8 w-40 text-sm" value={e.padrao} onChange={(x) => mudarV({ entradas: v.entradas.map((y, j) => (j === i ? { ...y, padrao: x.target.value } : y)) })} /></label>
                        <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Remover a entrada ${e.nome || i + 1}`} onClick={() => mudarV({ entradas: v.entradas.filter((_, j) => j !== i) })}><X className="h-3.5 w-3.5" aria-hidden /></Button>
                    </div>
                ))}
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => mudarV({ entradas: [...v.entradas, { nome: '', rotulo: '', padrao: '' }] })}><Plus className="h-3.5 w-3.5" aria-hidden /> Entrada</Button>
            </fieldset>
            <div className="space-y-2">
                <h5 className="text-sm font-medium text-slate-900 dark:text-white">Passos</h5>
                <ol className="space-y-2">
                    {passos.map((p, i) => (
                        <EditorPasso key={i} p={p} i={i} total={passos.length} tipos={meta.passos[v.tipo]}
                            mudar={(n) => mudarV({ passos: passos.map((x, j) => (j === i ? n : x)) })}
                            mover={(d) => { const l = [...passos]; [l[i], l[i + d]] = [l[i + d], l[i]]; mudarV({ passos: l }); }}
                            remover={() => mudarV({ passos: passos.filter((_, j) => j !== i) })} />
                    ))}
                </ol>
                <Button size="sm" variant="outline" className="gap-1.5" disabled={passos.length >= 20} onClick={() => mudarV({ passos: [...passos, { ...PASSO_NOVO[v.tipo === 'web' ? 'extrair' : 'listar'] }] })}><Plus className="h-3.5 w-3.5" aria-hidden /> Passo</Button>
                {v.tipo === 'web' && meta.cofre.length > 0 && <p className="text-xs text-slate-600 dark:text-slate-300">Credenciais no cofre do órgão: {meta.cofre.map((c) => <code key={c} className="mx-0.5">{`{{cofre.${c}}}`}</code>)}</p>}
                {v.tipo === 'pc' && <p className="text-xs text-slate-600 dark:text-slate-300">Roda no Conector de PC de quem executa, só nas pastas que essa pessoa autorizou no computador. Criar pasta, mover e renomear pedem aprovação dela; nada é apagado nem sobrescrito.</p>}
            </div>
            <div className="flex flex-wrap gap-2">
                <Button disabled={!!ocupado || !s.nome.trim()} onClick={salvar}>{ocupado === 'salvar' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}Salvar rascunho</Button>
                {podePublicar && <Button variant="outline" disabled={!!ocupado || !s.nome.trim()} onClick={publicar}>{ocupado === 'publicar' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}Salvar e publicar</Button>}
                <Button variant="ghost" onClick={fechar}>Fechar</Button>
            </div>
            {!podePublicar && <p className="text-xs text-slate-600 dark:text-slate-300">Quem configura o Laboratório revisa e publica. Só a versão publicada roda nas ações automáticas e para as outras pessoas.</p>}
        </section>
    );
}

/** Diálogo para rodar (publicado) ou testar (rascunho): pede as entradas e mostra o resultado. */
function RodarScript({ orgId, alvo, fechar }) {
    const qc = useQueryClient();
    const { ocupado, chamar } = useChamar(orgId);
    const v = alvo ? (alvo.testar ? alvo.s.rascunho : alvo.s.atual) : null;
    const [entradas, setEntradas] = useState({});
    const [r, setR] = useState(null);
    useEffect(() => { setR(null); setEntradas(Object.fromEntries((v?.entradas || []).map((e) => [e.nome, e.padrao || '']))); }, [alvo]);
    if (!alvo) return null;
    const rodar = async () => {
        const x = await chamar('rodar', alvo.testar ? 'script_testar' : 'script_rodar', { id: alvo.s.id, entradas });
        if (!x) return;
        setR(x);
        if (x.pc) { qc.invalidateQueries({ queryKey: ['lab-pc', orgId] }); toast.success(x.situacao === 'aguardando' ? `Enviado a "${x.dispositivo}": aprove em Meus computadores.` : `Enviado a "${x.dispositivo}".`); }
    };
    return (
        <Dialog open onOpenChange={(o) => !o && fechar()}>
            <DialogContent className="max-w-2xl">
                <DialogHeader>
                    <DialogTitle>{alvo.testar ? 'Testar o rascunho' : 'Rodar'}: {alvo.s.nome}</DialogTitle>
                    <DialogDescription>{v?.tipo === 'pc' ? 'Vai ao seu computador pareado; o resultado aparece em Meus computadores.' : 'Roda no servidor do SIGO, só nos domínios da lista do script.'}</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                    {(v?.entradas || []).map((e) => (
                        <label key={e.nome} htmlFor={`ent-${e.nome}`} className="block text-sm font-medium text-slate-900 dark:text-white">{e.rotulo}
                            <Input id={`ent-${e.nome}`} className="mt-1" value={entradas[e.nome] ?? ''} onChange={(x) => setEntradas({ ...entradas, [e.nome]: x.target.value })} />
                        </label>
                    ))}
                    {r && !r.pc && (
                        <div role="status" className="space-y-2">
                            <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-sm text-slate-800 dark:bg-slate-800 dark:text-slate-100">{r.texto || '(sem texto)'}</pre>
                            <ul className="text-xs text-slate-600 dark:text-slate-300">{r.trilha.map((t, i) => <li key={i}>{t}</li>)}</ul>
                        </div>
                    )}
                </div>
                <DialogFooter>
                    <Button variant="ghost" onClick={fechar}>Fechar</Button>
                    <Button className="gap-1.5" disabled={!!ocupado} onClick={rodar}>{ocupado ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />} {alvo.testar ? 'Testar' : 'Rodar'}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function Versoes({ orgId, id, restaurado }) {
    const q = useQuery({ queryKey: ['lab-script-versoes', orgId, id], queryFn: () => labAutomacoes(orgId, 'script_versoes', { id }) });
    const { ocupado, chamar } = useChamar(orgId);
    if (q.isLoading) return carregando;
    if (q.isError) return <ErroQuery q={q} />;
    if (!q.data.versoes.length) return vazio('Nenhuma versão publicada ainda.');
    return (
        <ul className="space-y-1 text-sm">
            {q.data.versoes.map((x) => (
                <li key={x.n} className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-900 dark:text-white">Versão {x.n}</span>
                    <span className="text-slate-600 dark:text-slate-300">{dataHora(x.em)} · publicada por {x.por}{x.autor && x.autor !== x.por ? ` · escrita por ${x.autor}` : ''} · {x.versao.passos.length} passo(s)</span>
                    <Button size="sm" variant="link" className="h-auto p-0" disabled={!!ocupado} onClick={async () => { if (await chamar('r', 'script_restaurar', { id, n: x.n }, `Versão ${x.n} copiada para o rascunho.`)) restaurado(); }}>Usar como rascunho</Button>
                </li>
            ))}
        </ul>
    );
}

function Scripts({ orgId, pode }) {
    const q = useQuery({ queryKey: ['lab-scripts', orgId], queryFn: () => labAutomacoes(orgId, 'scripts_listar'), retry: false });
    const [editando, setEditando] = useState(null);
    const [rodando, setRodando] = useState(null);
    const [versoes, setVersoes] = useState('');
    const [excluir, setExcluir] = useState(null);
    const { ocupado, chamar } = useChamar(orgId);
    if (q.isLoading) return carregando;
    if (q.isError) return <ErroQuery q={q} />;
    const { scripts } = q.data;
    const editor = pode.editar_scripts;
    if (editando) return <EditorScript orgId={orgId} inicial={editando} meta={q.data} podePublicar={pode.configurar} fechar={() => setEditando(null)} salvo={() => q.refetch()} />;
    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm text-slate-600 dark:text-slate-300">Scripts são receitas de passos fixos (sem código livre) que buscam dados num site ou mexem em arquivos do seu computador. Ações automáticas podem usá-los.</p>
                {editor && <Button size="sm" className="ml-auto gap-1.5" onClick={() => setEditando(scriptVazio())}><Plus className="h-4 w-4" aria-hidden /> Novo script</Button>}
            </div>
            {!scripts.length ? vazio(editor ? 'Nenhum script ainda. Crie o primeiro com Novo script.' : 'Nenhum script publicado no órgão.') : (
                <ul className="space-y-3">
                    {scripts.map((s) => (
                        <li key={s.id} className={cartao}>
                            <div className="flex flex-wrap items-baseline gap-2">
                                <h4 className="font-semibold text-slate-900 dark:text-white">{s.nome}</h4>
                                <span className="text-xs text-slate-600 dark:text-slate-300">{s.tipo === 'pc' ? 'PC' : 'Web'} · {s.publicada ? `versão ${s.publicada} publicada ${dataHora(s.publicada_em)}` : 'não publicado'}</span>
                                {s.pendente && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">Rascunho a publicar ({s.rascunho_por})</span>}
                            </div>
                            {s.descricao && <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">{s.descricao}</p>}
                            <div className="mt-3 flex flex-wrap gap-2">
                                {s.atual && <Button size="sm" className="gap-1.5" onClick={() => setRodando({ s })}><Play className="h-3.5 w-3.5" aria-hidden /> Rodar</Button>}
                                {editor && s.rascunho && <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setRodando({ s, testar: true })}><FlaskConical className="h-3.5 w-3.5" aria-hidden /> Testar rascunho</Button>}
                                {editor && <Button size="sm" variant="outline" onClick={() => setEditando({ id: s.id, nome: s.nome, descricao: s.descricao, versao: { entradas: [], dominios: [], ...(s.rascunho || s.atual) } })}>Editar</Button>}
                                {pode.configurar && s.pendente && <Button size="sm" variant="outline" disabled={!!ocupado} onClick={async () => { if (await chamar('pub', 'script_publicar', { id: s.id }, (x) => `Versão ${x.versao} publicada.`)) q.refetch(); }}>Publicar rascunho</Button>}
                                {editor && <Button size="sm" variant="ghost" aria-expanded={versoes === s.id} onClick={() => setVersoes(versoes === s.id ? '' : s.id)}>Versões</Button>}
                                {pode.configurar && <Button size="sm" variant="ghost" className="text-red-700 dark:text-red-300" onClick={() => setExcluir(s)}>Excluir</Button>}
                            </div>
                            {versoes === s.id && <div className="mt-3"><Versoes orgId={orgId} id={s.id} restaurado={() => q.refetch()} /></div>}
                        </li>
                    ))}
                </ul>
            )}
            <RodarScript orgId={orgId} alvo={rodando} fechar={() => setRodando(null)} />
            <Dialog open={!!excluir} onOpenChange={(o) => !o && setExcluir(null)}>
                <DialogContent>
                    <DialogHeader><DialogTitle>Excluir o script "{excluir?.nome}"?</DialogTitle><DialogDescription>Ações automáticas que o usam passam a falhar até você trocar o script nelas. As versões ficam no histórico de auditoria.</DialogDescription></DialogHeader>
                    <DialogFooter>
                        <Button variant="ghost" onClick={() => setExcluir(null)}>Cancelar</Button>
                        <Button variant="destructive" disabled={!!ocupado} onClick={async () => { if (await chamar('x', 'script_excluir', { id: excluir.id }, 'Script excluído.')) { setExcluir(null); q.refetch(); } }}>Excluir</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

// ---------------------------------------------------------------- meus computadores

const SIT_CMD = { aguardando: 'Aguarda sua aprovação', na_fila: 'Na fila (o computador busca em até 10 s)', executando: 'Executando', concluido: 'Concluído', falhou: 'Falhou', cancelado: 'Cancelado', recusado: 'Recusado' };
const COR_CMD = { aguardando: 'text-amber-800 dark:text-amber-300', concluido: 'text-emerald-700 dark:text-emerald-300', falhou: 'text-red-700 dark:text-red-300' };
const NOME_POL = { criar_pasta: 'Criar pasta', mover: 'Mover arquivo', renomear: 'Renomear arquivo' };
const resumoPasso = (p) => ({
    listar: `listar ${p.pasta}`, ler: `ler ${p.arquivo}`, criar_pasta: `criar a pasta ${p.pasta}`, mover: `mover ${p.de} para ${p.para}`,
    renomear: `renomear ${p.arquivo} para ${p.novo_nome}`, abrir: `abrir ${p.url}`, extrair: 'extrair um trecho', resultado: 'montar o resultado',
}[p.tipo] || p.tipo);

function Copiar({ texto, rotulo }) {
    return <Button size="sm" variant="ghost" className="h-7 gap-1 px-2" onClick={() => navigator.clipboard?.writeText(texto).then(() => toast.success('Copiado.'), () => toast.error('Não deu para copiar.'))} aria-label={`Copiar ${rotulo}`}><Copy className="h-3.5 w-3.5" aria-hidden /> Copiar</Button>;
}

function Pareamento({ orgId, fechar }) {
    const { ocupado, chamar } = useChamar(orgId);
    const [c, setC] = useState(null);
    useEffect(() => { chamar('cod', 'pc_codigo', {}).then((r) => (r ? setC(r) : fechar())); }, []);
    const [so, setSo] = useState(() => sistemaDoNavegador(navigator.userAgent, navigator.platform));
    const dados = c ? { site: window.location.origin, codigo: c.codigo, servidor: c.endereco } : null;
    const cmd = c ? `node conector-pc.mjs parear ${c.codigo} --servidor ${c.endereco}` : '';
    const baixarWindows = () => {
        const url = URL.createObjectURL(new Blob([arquivoWindows(dados)], { type: 'application/octet-stream' }));
        const a = Object.assign(document.createElement('a'), { href: url, download: 'Instalar Conector do SIGO.cmd' });
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
    };
    const SO_NOME = { windows: 'Windows', mac: 'Mac', linux: 'Linux' };
    return (
        <Dialog open onOpenChange={(o) => !o && fechar()}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Instalar o conector neste computador</DialogTitle>
                    <DialogDescription>Não precisa de administrador. O instalador já leva o código deste computador, que vale 10 minutos e uma vez só. O conector só mexe nas pastas que você autorizar nele.</DialogDescription>
                </DialogHeader>
                {!c || ocupado ? carregando : (
                    <div className="space-y-4 text-sm text-slate-800 dark:text-slate-100">
                        <div role="group" aria-label="Sistema do computador" className="flex flex-wrap gap-2">
                            {Object.entries(SO_NOME).map(([k, n]) => (
                                <Button key={k} id={`pc-so-${k}`} size="sm" variant={so === k ? 'default' : 'outline'} aria-pressed={so === k} onClick={() => setSo(k)}>{n}</Button>
                            ))}
                        </div>
                        {so === 'windows' ? (
                            <ol className="list-decimal space-y-3 pl-5">
                                <li>
                                    <Button id="pc-baixar-instalador" className="gap-1.5" onClick={baixarWindows}><Download className="h-4 w-4" aria-hidden /> Baixar o instalador</Button>
                                </li>
                                <li>Abra o arquivo <strong>Instalar Conector do SIGO</strong> (na barra de downloads ou na pasta Downloads). Se o Windows avisar, clique em <em>Mais informações › Executar assim mesmo</em> ou <em>Executar</em>.</li>
                                <li>Escolha a pasta de trabalho na janela que abrir (ou cancele para pular). Pronto: o conector fica ligado e volta sozinho quando você entra no Windows.</li>
                            </ol>
                        ) : (
                            <ol className="list-decimal space-y-3 pl-5">
                                <li>Abra o <strong>Terminal</strong>{so === 'mac' ? ' (Command + Espaço, digite Terminal e Enter)' : ''}.</li>
                                <li>Cole esta linha e tecle Enter:
                                    <div className="mt-1 flex items-start gap-1"><code id="pc-linha-unix" className="block flex-1 break-all rounded bg-slate-100 p-2 text-xs dark:bg-slate-800">{linhaUnix(dados)}</code><Copiar texto={linhaUnix(dados)} rotulo="a linha de instalação" /></div>
                                </li>
                                <li>Escolha a pasta de trabalho quando ele perguntar. Pronto: o conector fica ligado e volta sozinho quando você entra no computador.</li>
                            </ol>
                        )}
                        <p className="text-xs text-slate-600 dark:text-slate-300">Código: <span className="font-mono text-base font-semibold tracking-widest" data-codigo={c.codigo}>{c.codigo}</span> · vence {dataHora(c.expira_em)}. O computador aparece nesta lista em seguida. Para autorizar outra pasta depois: menu Iniciar › SIGO › <em>Conector do SIGO - autorizar pasta</em> (no Mac e no Linux, o comando que o instalador mostra no fim).</p>
                        <details className="rounded border border-slate-200 p-2 text-xs dark:border-slate-700">
                            <summary className="cursor-pointer font-medium">Instalação manual (TI)</summary>
                            <ol className="mt-2 list-decimal space-y-2 pl-5">
                                <li>Com o <a className="underline" href="https://nodejs.org" target="_blank" rel="noopener noreferrer">Node.js</a> 18 ou mais novo, baixe o conector:
                                    <a className="ml-2 inline-flex items-center gap-1 font-medium text-indigo-700 underline dark:text-indigo-300" href="/laboratorio/conector-pc.mjs" download="conector-pc.mjs"><Download className="h-3.5 w-3.5" aria-hidden /> Baixar o conector</a>
                                </li>
                                <li>Pareie: <div className="mt-1 flex items-start gap-1"><code className="block flex-1 break-all rounded bg-slate-100 p-2 dark:bg-slate-800">{cmd}</code><Copiar texto={cmd} rotulo="o comando de pareamento" /></div></li>
                                <li>Autorize a pasta: <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">node conector-pc.mjs pastas adicionar "CAMINHO"</code> e deixe rodando: <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">node conector-pc.mjs</code>.</li>
                            </ol>
                        </details>
                    </div>
                )}
                <DialogFooter><Button onClick={fechar}>Pronto</Button></DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function Comando({ orgId, d, c, depois }) {
    const { ocupado, chamar } = useChamar(orgId);
    const fazer = async (action, extra, ok) => { if (await chamar(action, action, { dispositivo: d.id, comando: c.id, ...extra }, ok)) depois(); };
    return (
        <li className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700" data-comando={c.id}>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-medium text-slate-900 dark:text-white">{c.script_nome}</span>
                <span className={`font-medium ${COR_CMD[c.situacao] || 'text-slate-700 dark:text-slate-200'}`}>{SIT_CMD[c.situacao] || c.situacao}</span>
                <span className="text-slate-600 dark:text-slate-300">{dataHora(c.criado_em)}{c.automacao ? ' · ação automática' : ''}{c.desfeito ? ' · desfeito' : ''}</span>
            </div>
            <ul className="mt-1 list-disc pl-5 text-slate-700 dark:text-slate-200">{c.passos.map((p, i) => <li key={i}>{resumoPasso(p)}</li>)}</ul>
            {c.situacao === 'aguardando' && (
                <div className="mt-2 flex flex-wrap gap-2">
                    <Button size="sm" className="gap-1.5" disabled={!!ocupado} onClick={() => fazer('pc_decidir', { decisao: 'uma_vez' }, 'Aprovado só desta vez.')}><Check className="h-3.5 w-3.5" aria-hidden /> Aprovar só desta vez</Button>
                    <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => fazer('pc_decidir', { decisao: 'sempre' }, 'Aprovado; esses tipos de passo não perguntam mais neste computador.')}>Aprovar sempre</Button>
                    <Button size="sm" variant="ghost" disabled={!!ocupado} onClick={() => fazer('pc_decidir', { decisao: 'recusar' }, 'Recusado.')}>Recusar</Button>
                </div>
            )}
            {c.erro && <p className="mt-1 text-red-700 dark:text-red-300">{c.erro}</p>}
            {c.resultado && <details className="mt-1"><summary className="cursor-pointer text-slate-600 dark:text-slate-300">Resultado</summary><pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2 text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-100">{c.resultado}</pre></details>}
            {c.desfazer > 0 && !c.desfeito && <Button size="sm" variant="outline" className="mt-2 gap-1.5" disabled={!!ocupado} onClick={() => fazer('pc_desfazer', {}, 'Desfazer enviado ao computador.')}><Undo2 className="h-3.5 w-3.5" aria-hidden /> Desfazer</Button>}
        </li>
    );
}

function MeusComputadores({ orgId }) {
    const q = useQuery({
        queryKey: ['lab-pc', orgId], queryFn: () => labAutomacoes(orgId, 'pc_meus'), retry: false,
        refetchInterval: (qq) => ((qq.state.data?.dispositivos || []).some((d) => d.comandos.some((c) => ['na_fila', 'executando'].includes(c.situacao))) ? 4000 : 30_000),
    });
    const [parear, setParear] = useState(false);
    const [revogar, setRevogar] = useState(null);
    const [abertos, setAbertos] = useState({});
    const { ocupado, chamar } = useChamar(orgId);
    if (q.isLoading) return carregando;
    if (q.isError) return <ErroQuery q={q} />;
    const { pc_ligado: ligado, dispositivos } = q.data;
    return (
        <div className="space-y-3">
            {!ligado && <Alert><AlertDescription>O Conector de PC está desligado no órgão. Quem configura o Laboratório liga em Painel Administrativo › Laboratório › Automação.</AlertDescription></Alert>}
            <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm text-slate-600 dark:text-slate-300">O Conector de PC roda scripts de PC no seu computador, só nas pastas que você autorizar nele, e pede sua aprovação para alterar arquivos.</p>
                <Button size="sm" className="ml-auto gap-1.5" disabled={!ligado} onClick={() => setParear(true)} id="pc-parear"><Laptop className="h-4 w-4" aria-hidden /> Instalar em um computador</Button>
            </div>
            {!dispositivos.length ? vazio('Nenhum computador pareado.') : (
                <ul className="space-y-3">
                    {dispositivos.map((d) => {
                        const aguardando = d.comandos.filter((c) => c.situacao === 'aguardando').length;
                        const aberto = abertos[d.id] ?? d.comandos.some((c) => ['aguardando', 'na_fila', 'executando'].includes(c.situacao));
                        return (
                            <li key={d.id} className={cartao}>
                                <div className="flex flex-wrap items-center gap-2">
                                    <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${d.online ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                                    <h4 className="font-semibold text-slate-900 dark:text-white">{d.nome}</h4>
                                    <span className="text-xs text-slate-600 dark:text-slate-300">{d.online ? 'Conectado' : `Visto por último ${dataHora(d.ultimo_contato) || 'nunca'}`}{d.sistema ? ` · ${d.sistema}` : ''}{d.versao ? ` · conector ${d.versao}` : ''}</span>
                                    {aguardando > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200">{aguardando} aguardando aprovação</span>}
                                    <Button size="sm" variant="ghost" className="ml-auto text-red-700 dark:text-red-300" onClick={() => setRevogar(d)}>Revogar</Button>
                                </div>
                                <fieldset className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-700 dark:text-slate-200">
                                    <legend className="sr-only">Quando perguntar antes de alterar arquivos</legend>
                                    {Object.entries(NOME_POL).map(([k, n]) => (
                                        <label key={k} className="flex items-center gap-1">{n}:
                                            <select className="rounded border border-slate-300 bg-white px-1 py-0.5 dark:border-slate-600 dark:bg-slate-900" value={d.politica[k]} disabled={!!ocupado}
                                                onChange={async (e) => { if (await chamar('pol', 'pc_politica', { dispositivo: d.id, politica: { ...d.politica, [k]: e.target.value } }, 'Salvo.')) q.refetch(); }}>
                                                <option value="perguntar">perguntar</option><option value="sempre">sempre permitir</option>
                                            </select>
                                        </label>
                                    ))}
                                </fieldset>
                                <Button size="sm" variant="ghost" className="mt-2 gap-1 px-1" aria-expanded={aberto} onClick={() => setAbertos({ ...abertos, [d.id]: !aberto })}>
                                    {aberto ? <ChevronDown className="h-4 w-4" aria-hidden /> : <ChevronRight className="h-4 w-4" aria-hidden />} Comandos ({d.comandos.length})
                                </Button>
                                {aberto && (d.comandos.length ? <ul className="mt-2 space-y-2">{d.comandos.map((c) => <Comando key={c.id} orgId={orgId} d={d} c={c} depois={() => { setAbertos((x) => ({ ...x, [d.id]: true })); q.refetch(); }} />)}</ul> : vazio('Nenhum comando ainda. Rode um script de PC na aba Scripts.'))}
                            </li>
                        );
                    })}
                </ul>
            )}
            {parear && <Pareamento orgId={orgId} fechar={() => { setParear(false); q.refetch(); }} />}
            <Dialog open={!!revogar} onOpenChange={(o) => !o && setRevogar(null)}>
                <DialogContent>
                    <DialogHeader><DialogTitle>Revogar "{revogar?.nome}"?</DialogTitle><DialogDescription>O computador deixa de receber comandos na hora. Para usar de novo, pareie outra vez.</DialogDescription></DialogHeader>
                    <DialogFooter>
                        <Button variant="ghost" onClick={() => setRevogar(null)}>Cancelar</Button>
                        <Button variant="destructive" disabled={!!ocupado} onClick={async () => { if (await chamar('rev', 'pc_revogar', { dispositivo: revogar.id }, 'Computador revogado.')) { setRevogar(null); q.refetch(); } }}>Revogar</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

export default function Automacao({ organization }) {
    const orgId = organization.id;
    const q = useQuery({ queryKey: ['lab-auto-estado', orgId], queryFn: () => labAutomacoes(orgId, 'estado'), retry: false, staleTime: 30_000 });
    if (q.isLoading) return carregando;
    if (q.isError) return <ErroQuery q={q} />;
    const e = q.data;
    return (
        <div className="space-y-4">
            {(e.parado || e.bloqueio) && <Alert><AlertDescription>{e.bloqueio || e.parado} Nada roda sozinho até isso mudar.</AlertDescription></Alert>}
            <Tabs defaultValue={e.pode.usar ? 'minhas' : 'scripts'}>
                <TabsList className="h-auto max-w-full flex-wrap justify-start">
                    {e.pode.usar && <TabsTrigger value="minhas">Ações automáticas</TabsTrigger>}
                    <TabsTrigger value="scripts">Scripts</TabsTrigger>
                    {e.pode.usar && <TabsTrigger value="pc">Meus computadores</TabsTrigger>}
                </TabsList>
                {e.pode.usar && <TabsContent value="minhas"><MinhasAutomacoes orgId={orgId} /></TabsContent>}
                <TabsContent value="scripts"><Scripts orgId={orgId} pode={e.pode} /></TabsContent>
                {e.pode.usar && <TabsContent value="pc"><MeusComputadores orgId={orgId} /></TabsContent>}
            </Tabs>
        </div>
    );
}
