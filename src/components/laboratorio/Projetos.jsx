import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FolderKanban, Loader2, LogOut, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { labAcervo, labConversa } from '@/services/laboratorioService';

/**
 * Laboratório, etapa 12 (docs/LABORATORIO.md, seção 6.15): projetos do assistente,
 * memória pessoal (na tela do assistente) e memória do órgão (Painel Administrativo).
 */

const ROT = 'text-sm font-medium text-slate-800 dark:text-slate-100';
const AJUDA = 'text-xs text-slate-600 dark:text-slate-300';
const SEL = 'block w-full rounded-md border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white';
const MODULOS = [['pe', 'Processo Eletrônico'], ['consultas', 'Consultas'], ['expedientes', 'Expedientes'], ['parcerias', 'Parcerias']];
const VAZIO = { nome: '', descricao: '', instrucoes: '', docs: [], colecoes: [], registros: [], membros: [] };

export const useProjetos = (orgId, ativo = true) => useQuery({ queryKey: ['lab-projetos', orgId], queryFn: () => labConversa(orgId, 'projetos_listar'), retry: false, enabled: ativo });

/** Lista de chips com botão de tirar. */
function Chips({ itens, tirar, rotulo }) {
    if (!itens.length) return null;
    return (
        <ul className="flex flex-wrap gap-1.5">{itens.map((x) => (
            <li key={x.id}><Badge variant="secondary" className="gap-1 font-normal">{x.nome}
                <button type="button" className="rounded-full p-0.5 hover:bg-slate-300 dark:hover:bg-slate-600" aria-label={`Tirar ${rotulo} ${x.nome}`} onClick={() => tirar(x.id)}><X className="h-3 w-3" /></button></Badge></li>
        ))}</ul>
    );
}

/** Formulário de um projeto (criar ou editar; só a dona edita). */
function FormProjeto({ orgId, inicial, dados, fechar }) {
    const qc = useQueryClient();
    const [v, setV] = useState(inicial);
    const [salvando, setSalvando] = useState(false);
    const [q, setQ] = useState('');
    const [achados, setAchados] = useState(null);
    const [buscaMembro, setBuscaMembro] = useState('');
    const [reg, setReg] = useState({ modulo: 'pe', registro: '' });
    const acervo = useQuery({ queryKey: ['lab-acervo-estado', orgId], queryFn: () => labAcervo(orgId, 'estado'), retry: false });
    const colecoes = acervo.data?.colecoes || [];
    const L = dados.limites;
    const set = (k, x) => setV((a) => ({ ...a, [k]: x }));
    const nomeMembro = (u) => dados.membros_orgao.find((m) => m.uid === u)?.nome || v.membrosNomes?.[u] || 'Membro';

    const buscar = async () => {
        try { setAchados((await labAcervo(orgId, 'listar', { q })).itens.slice(0, 20).map((x) => ({ id: x.id, titulo: x.titulo }))); } catch (err) { toast.error(err?.message || 'Não foi possível buscar no acervo.'); }
    };
    const salvar = async () => {
        setSalvando(true);
        try {
            await labConversa(orgId, 'projeto_salvar', {
                ...(v.id ? { id: v.id } : {}),
                projeto: { nome: v.nome, descricao: v.descricao, instrucoes: v.instrucoes, docs: v.docs.map((d) => d.id), colecoes: v.colecoes, registros: v.registros, membros: v.membros },
            });
            toast.success(v.id ? 'Projeto salvo.' : 'Projeto criado.');
            qc.invalidateQueries({ queryKey: ['lab-projetos', orgId] });
            fechar();
        } catch (err) { toast.error(err?.message || 'Não foi possível salvar o projeto.'); } finally { setSalvando(false); }
    };
    const pessoas = buscaMembro.trim() ? dados.membros_orgao.filter((m) => !v.membros.includes(m.uid) && m.nome.toLowerCase().includes(buscaMembro.trim().toLowerCase())).slice(0, 8) : [];

    return (
        <div className="space-y-4">
            <label className="block space-y-1"><span className={ROT}>Nome</span><Input id="projeto-nome" value={v.nome} maxLength={120} onChange={(e) => set('nome', e.target.value)} placeholder="Ex.: Força-tarefa nepotismo 2027" /></label>
            <label className="block space-y-1"><span className={ROT}>Descrição (opcional)</span><Input value={v.descricao} maxLength={300} onChange={(e) => set('descricao', e.target.value)} /></label>
            <label className="block space-y-1"><span className={ROT}>Instruções do projeto</span>
                <Textarea id="projeto-instrucoes" rows={4} value={v.instrucoes} maxLength={L.instrucoes} onChange={(e) => set('instrucoes', e.target.value)} placeholder="Ex.: Foque em nomeações em comissão; cite a Súmula Vinculante 13." />
                <span className={AJUDA}>Valem em toda conversa do projeto, para todos os membros.</span>
            </label>

            <fieldset className="space-y-2">
                <legend className={ROT}>Documentos fixos do acervo (até {L.docs})</legend>
                <p className={AJUDA}>Entram como fonte em toda resposta do projeto, só para quem vê cada documento: o projeto não abre acesso a nada.</p>
                <Chips itens={v.docs.map((d) => ({ id: d.id, nome: d.titulo }))} rotulo="documento" tirar={(id) => set('docs', v.docs.filter((d) => d.id !== id))} />
                {v.docs_sem_acesso > 0 && <p className={AJUDA}>Mais {v.docs_sem_acesso} documento(s) que você não vê agora continuam no projeto.</p>}
                {v.docs.length < L.docs && (
                    <div className="flex gap-2">
                        <Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); buscar(); } }} placeholder="Buscar no acervo pelo título ou palavras" aria-label="Buscar documento para o projeto" />
                        <Button type="button" variant="outline" className="gap-1" onClick={buscar}><Search className="h-4 w-4" aria-hidden /> Buscar</Button>
                    </div>
                )}
                {achados && (
                    <ul className="max-h-40 space-y-1 overflow-y-auto" aria-label="Documentos encontrados">
                        {!achados.length && <li className={AJUDA}>Nada encontrado.</li>}
                        {achados.filter((d) => !v.docs.some((x) => x.id === d.id)).map((d) => (
                            <li key={d.id}><button type="button" disabled={v.docs.length >= L.docs} className="w-full rounded px-2 py-1 text-left text-sm text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-100 dark:hover:bg-slate-800" onClick={() => set('docs', [...v.docs, d])}>+ {d.titulo}</button></li>
                        ))}
                    </ul>
                )}
            </fieldset>

            <fieldset className="space-y-2">
                <legend className={ROT}>Coleções do acervo (até {L.colecoes})</legend>
                <p className={AJUDA}>As buscas do assistente olham primeiro nelas, depois no acervo todo.</p>
                {acervo.isError ? <p className={AJUDA}>O acervo não está disponível agora.</p> : !colecoes.length ? <p className={AJUDA}>{acervo.isLoading ? 'Carregando…' : 'O acervo não tem coleções.'}</p> : (
                    <ul className="flex flex-wrap gap-x-4 gap-y-1">{colecoes.map((c) => (
                        <li key={c.id}><label className="flex items-center gap-1.5 text-sm text-slate-800 dark:text-slate-100">
                            <input type="checkbox" className="h-4 w-4" checked={v.colecoes.includes(c.id)} disabled={!v.colecoes.includes(c.id) && v.colecoes.length >= L.colecoes}
                                onChange={() => set('colecoes', v.colecoes.includes(c.id) ? v.colecoes.filter((x) => x !== c.id) : [...v.colecoes, c.id])} /> {c.nome}
                        </label></li>
                    ))}</ul>
                )}
            </fieldset>

            <fieldset className="space-y-2">
                <legend className={ROT}>Registros dos módulos (até {L.registros})</legend>
                <p className={AJUDA}>Lidos ao vivo em cada resposta pela própria tela do módulo, com o acesso de quem pergunta. Ao salvar, o registro é aberto para conferir.</p>
                <ul className="space-y-1">{v.registros.map((r) => (
                    <li key={`${r.modulo}:${r.registro}`} className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100">
                        <span className="min-w-0 flex-1 truncate">{MODULOS.find(([m]) => m === r.modulo)?.[1]}: {r.titulo || r.registro}</span>
                        <Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label={`Tirar ${r.titulo || r.registro}`} onClick={() => set('registros', v.registros.filter((x) => x !== r))}><X className="h-3.5 w-3.5" /></Button>
                    </li>
                ))}</ul>
                {v.registros.length < L.registros && (
                    <div className="flex flex-wrap gap-2">
                        <select aria-label="Módulo do registro" className={`${SEL} w-auto`} value={reg.modulo} onChange={(e) => setReg({ ...reg, modulo: e.target.value })}>
                            {MODULOS.map(([m, n]) => <option key={m} value={m}>{n}</option>)}
                        </select>
                        <Input className="min-w-[10rem] flex-1" value={reg.registro} maxLength={120} onChange={(e) => setReg({ ...reg, registro: e.target.value })} placeholder="Número do processo ou PGEA" aria-label="Número do registro" />
                        <Button type="button" variant="outline" disabled={!reg.registro.trim()} onClick={() => { set('registros', [...v.registros, { modulo: reg.modulo, registro: reg.registro.trim() }]); setReg({ ...reg, registro: '' }); }}>Adicionar</Button>
                    </div>
                )}
            </fieldset>

            <fieldset className="space-y-2">
                <legend className={ROT}>Membros (até {L.membros})</legend>
                <p className={AJUDA}>Quem pode abrir conversas neste projeto. Cada conversa continua de quem a abriu; os membros não veem as conversas uns dos outros.</p>
                <Chips itens={v.membros.map((u) => ({ id: u, nome: nomeMembro(u) }))} rotulo="membro" tirar={(id) => set('membros', v.membros.filter((x) => x !== id))} />
                <Input value={buscaMembro} onChange={(e) => setBuscaMembro(e.target.value)} placeholder="Buscar pessoa do órgão pelo nome" aria-label="Buscar membro para o projeto" />
                {pessoas.length > 0 && (
                    <ul className="max-h-36 space-y-1 overflow-y-auto">{pessoas.map((m) => (
                        <li key={m.uid}><button type="button" className="w-full rounded px-2 py-1 text-left text-sm text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800" onClick={() => { set('membros', [...v.membros, m.uid]); setBuscaMembro(''); }}>+ {m.nome}</button></li>
                    ))}</ul>
                )}
            </fieldset>

            <DialogFooter>
                <Button variant="outline" onClick={fechar}>Cancelar</Button>
                <Button id="projeto-salvar" onClick={salvar} disabled={salvando || !v.nome.trim()} className="gap-1.5">{salvando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Salvar</Button>
            </DialogFooter>
        </div>
    );
}

/** Diálogo "Projetos": lista, criar, editar, excluir (a dona) e sair (membro). */
export function ProjetosDialog({ orgId, aberto, fechar }) {
    const qc = useQueryClient();
    const q = useProjetos(orgId, aberto);
    const [editando, setEditando] = useState(null);
    const [confirmar, setConfirmar] = useState(null);
    useEffect(() => { if (!aberto) { setEditando(null); setConfirmar(null); } }, [aberto]);
    const executar = async (acao, p, ok) => {
        try { await labConversa(orgId, acao, { id: p.id }); toast.success(ok); qc.invalidateQueries({ queryKey: ['lab-projetos', orgId] }); qc.invalidateQueries({ queryKey: ['lab-conversas', orgId] }); setConfirmar(null); } catch (err) { toast.error(err?.message || 'Não foi possível concluir.'); }
    };

    return (
        <Dialog open={aberto} onOpenChange={(o) => !o && fechar()}>
            <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{editando ? (editando.id ? `Editar: ${editando.nome}` : 'Novo projeto') : 'Projetos'}</DialogTitle>
                    <DialogDescription>Um projeto agrupa conversas com instruções próprias, fontes fixas e membros. O acesso a cada fonte continua o de cada pessoa.</DialogDescription>
                </DialogHeader>
                {q.isLoading && <p role="status" className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</p>}
                {q.isError && <ErroQuery q={q} />}
                {q.data && editando && <FormProjeto orgId={orgId} inicial={editando} dados={q.data} fechar={() => setEditando(null)} />}
                {q.data && !editando && (
                    <div className="space-y-3">
                        <Button className="gap-1.5" onClick={() => setEditando({ ...VAZIO })}><Plus className="h-4 w-4" aria-hidden /> Novo projeto</Button>
                        {!q.data.projetos.length && <p className="text-sm text-slate-600 dark:text-slate-300">Você não participa de nenhum projeto ainda.</p>}
                        <ul className="space-y-2">{q.data.projetos.map((p) => (
                            <li key={p.id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700" data-projeto={p.nome}>
                                <div className="flex flex-wrap items-start gap-2">
                                    <FolderKanban className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-300" aria-hidden />
                                    <div className="min-w-0 flex-1">
                                        <p className="font-medium text-slate-900 dark:text-white">{p.nome}</p>
                                        {p.descricao && <p className="text-sm text-slate-600 dark:text-slate-300">{p.descricao}</p>}
                                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                            {p.sou_dono ? 'Criado por você' : `Criado por ${p.dono_nome}`} · {p.membros.length} membro(s) · {p.docs.length + (p.docs_sem_acesso || 0)} documento(s) · {p.colecoes.length} coleção(ões) · {p.registros.length} registro(s)
                                        </p>
                                    </div>
                                    {p.sou_dono ? (<>
                                        <Button size="sm" variant="outline" className="gap-1" onClick={() => setEditando({ ...p, colecoes: p.colecoes.map((c) => c.id), membros: p.membros.map((m) => m.uid), membrosNomes: Object.fromEntries(p.membros.map((m) => [m.uid, m.nome])) })}><Pencil className="h-3.5 w-3.5" aria-hidden /> Editar</Button>
                                        <Button size="sm" variant="outline" className="gap-1 text-red-700 dark:text-red-300" onClick={() => setConfirmar({ tipo: 'excluir', p })}><Trash2 className="h-3.5 w-3.5" aria-hidden /> Excluir</Button>
                                    </>) : <Button size="sm" variant="outline" className="gap-1" onClick={() => setConfirmar({ tipo: 'sair', p })}><LogOut className="h-3.5 w-3.5" aria-hidden /> Sair</Button>}
                                </div>
                                {confirmar?.p.id === p.id && (
                                    <Alert className="mt-2"><AlertDescription className="flex flex-wrap items-center gap-2">
                                        <span className="flex-1">{confirmar.tipo === 'excluir' ? 'Excluir o projeto? As conversas continuam, sem projeto.' : 'Sair do projeto? Suas conversas dele continuam, sem projeto.'}</span>
                                        <Button size="sm" variant="outline" onClick={() => setConfirmar(null)}>Cancelar</Button>
                                        <Button size="sm" variant="destructive" onClick={() => executar(confirmar.tipo === 'excluir' ? 'projeto_excluir' : 'projeto_sair', p, confirmar.tipo === 'excluir' ? 'Projeto excluído.' : 'Você saiu do projeto.')}>{confirmar.tipo === 'excluir' ? 'Excluir' : 'Sair'}</Button>
                                    </AlertDescription></Alert>
                                )}
                            </li>
                        ))}</ul>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}

const dia = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '');

/** B4: itens que deixaram de valer (tirados ou trocados), com o período em que valeram. Não vão ao assistente. */
function HistoricoMemoria({ itens, apagar, apagando }) {
    if (!itens?.length) return null;
    return (
        <details id="memoria-historico" className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
            <summary className="cursor-pointer text-sm font-medium text-slate-800 dark:text-slate-100">Histórico ({itens.length}): o que deixou de valer</summary>
            <p className={`${AJUDA} mt-2`}>Não vai ao assistente. Fica para você saber o que valia e até quando (guarda os 50 mais recentes).</p>
            <ul className="mt-2 space-y-1.5">{[...itens].reverse().map((x) => (
                <li key={`${x.id}-${x.ate}`} className="text-sm text-slate-700 dark:text-slate-200">
                    <span className="line-through decoration-slate-400">{x.texto}</span>
                    <span className="block text-xs text-slate-600 dark:text-slate-300">
                        Valeu {x.em ? `de ${dia(x.em)} ` : ''}até {dia(x.ate)} · {x.motivo === 'substituido' ? `trocado por: "${x.substituido_por}"` : 'tirado da memória'}
                    </span>
                </li>
            ))}</ul>
            {apagar && <Button type="button" size="sm" variant="outline" className="mt-3 gap-1.5" disabled={apagando} onClick={apagar}>{apagando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Apagar o histórico de vez</Button>}
        </details>
    );
}

/** Lista editável de memória (pessoal ou do órgão). */
function ListaMemoria({ itens, mudar, max, placeholder }) {
    const [novo, setNovo] = useState('');
    const add = () => { const t = novo.trim(); if (t) { mudar([...itens, { texto: t }]); setNovo(''); } };
    return (
        <div className="space-y-2">
            {!itens.length && <p className={AJUDA}>Nada guardado.</p>}
            {itens.length > 0 && <p className={AJUDA}>Só estes itens valem e vão ao assistente. O que você tirar ou mudar vai ao histórico, com a data, ao salvar.</p>}
            <ul className="space-y-1.5">{itens.map((x, i) => (
                <li key={x.id || `n${i}`} className="flex items-center gap-2">
                    <Input value={x.texto} maxLength={500} aria-label={`Item ${i + 1} da memória`} onChange={(e) => mudar(itens.map((y, k) => (k === i ? { ...y, texto: e.target.value } : y)))} />
                    {x.origem === 'assistente' && <Badge variant="outline" className="shrink-0 font-normal" title="Guardado quando você pediu ao assistente">pedido seu</Badge>}
                    <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" title="Deixa de valer (vai ao histórico)" aria-label={`Tirar da memória: ${x.texto}`} onClick={() => mudar(itens.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></Button>
                </li>
            ))}</ul>
            {itens.length < max && (
                <div className="flex gap-2">
                    <Input value={novo} maxLength={500} onChange={(e) => setNovo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} placeholder={placeholder} aria-label="Novo item da memória" />
                    <Button type="button" variant="outline" onClick={add} disabled={!novo.trim()}>Adicionar</Button>
                </div>
            )}
        </div>
    );
}

/** Diálogo "Sua memória": o que o assistente sabe de você (nada oculto) e a memória do órgão (só leitura). */
export function MemoriaDialog({ orgId, aberto, fechar }) {
    const q = useQuery({ queryKey: ['lab-memoria', orgId], queryFn: () => labConversa(orgId, 'memoria_obter'), retry: false, enabled: aberto });
    const [itens, setItens] = useState(null);
    const [salvando, setSalvando] = useState(false);
    useEffect(() => { if (q.data && aberto) setItens(q.data.pessoal); }, [q.data, aberto]);
    const salvar = async () => {
        setSalvando(true);
        try { await labConversa(orgId, 'memoria_salvar', { itens }); toast.success('Memória salva.'); await q.refetch(); fechar(); } catch (err) { toast.error(err?.message || 'Não foi possível salvar.'); } finally { setSalvando(false); }
    };
    // A6: sugestão do assistente só entra com a aprovação da pessoa; os itens em edição na tela ficam.
    const [decidindo, setDecidindo] = useState('');
    const decidir = async (s, aceitar) => {
        setDecidindo(s.id);
        try {
            const r = await labConversa(orgId, 'memoria_sugestao', { id: s.id, aceitar });
            const novo = aceitar ? r.itens.find((x) => x.texto === s.texto) : null;
            // B4: aprovada a troca, o item antigo sai da tela (o servidor já o levou ao histórico).
            const resto = aceitar && s.substitui ? itens.filter((x) => x.id !== s.substitui.id) : itens;
            setItens(novo && !resto.some((x) => x.texto === s.texto) ? [...resto, novo] : resto);
            toast.success(aceitar ? (s.substitui ? 'Troca aprovada: o item antigo foi para o histórico.' : 'Sugestão aprovada: já está na sua memória.') : 'Sugestão descartada.');
            await q.refetch();
        } catch (err) { toast.error(err?.message || 'Não foi possível concluir.'); } finally { setDecidindo(''); }
    };
    const sugestoes = q.data?.sugestoes || [];
    const [apagando, setApagando] = useState(false);
    const apagarHistorico = async () => {
        setApagando(true);
        try { await labConversa(orgId, 'memoria_salvar', { itens: q.data.pessoal, apagar_historico: true }); toast.success('Histórico apagado.'); await q.refetch(); } catch (err) { toast.error(err?.message || 'Não foi possível apagar.'); } finally { setApagando(false); }
    };
    return (
        <Dialog open={aberto} onOpenChange={(o) => !o && fechar()}>
            <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Sua memória</DialogTitle>
                    <DialogDescription>Preferências que o assistente leva em conta nas suas respostas. Só você as vê. Para guardar pela conversa, escreva "Lembre que…".</DialogDescription>
                </DialogHeader>
                {q.isLoading && <p role="status" className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</p>}
                {q.isError && <ErroQuery q={q} />}
                {q.data && itens && (
                    <div className="space-y-4">
                        {sugestoes.length > 0 && (
                            <section aria-labelledby="sugestoes-memoria" className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-800 dark:bg-indigo-950/40">
                                <h3 id="sugestoes-memoria" className={ROT}>Sugestões do assistente ({sugestoes.length})</h3>
                                <p className="text-xs text-slate-600 dark:text-slate-300">Tiradas de conversas longas, ao resumir os turnos antigos. Nada entra na memória sem a sua aprovação.</p>
                                <ul className="space-y-2">
                                    {sugestoes.map((s) => (
                                        <li key={s.id} className="flex flex-col gap-2 rounded-md bg-white p-2 text-sm text-slate-800 sm:flex-row sm:items-center sm:justify-between dark:bg-slate-900 dark:text-slate-100">
                                            <span><span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">{s.tipo === 'procedimento' ? 'Como você faz' : 'Fato'}</span>{s.texto}
                                                {s.substitui && <span className="mt-1 block text-xs text-amber-800 dark:text-amber-300" data-substitui>Substitui: "{s.substitui.texto}" (vai ao histórico se você aprovar)</span>}
                                            </span>
                                            <span className="flex shrink-0 gap-2">
                                                <Button size="sm" variant="outline" disabled={!!decidindo} onClick={() => decidir(s, false)} aria-label={`Descartar: ${s.texto}`}>Descartar</Button>
                                                <Button size="sm" disabled={!!decidindo} onClick={() => decidir(s, true)} aria-label={`Aprovar: ${s.texto}`} className="gap-1.5">{decidindo === s.id && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Aprovar</Button>
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}
                        {q.data.pessoal_ligada
                            ? <ListaMemoria itens={itens} mudar={setItens} max={q.data.limites.memoria} placeholder="Ex.: Trabalho na 2ª Promotoria de Canoas." />
                            : <Alert><AlertDescription>A memória pessoal está desligada neste órgão.</AlertDescription></Alert>}
                        {q.data.pessoal_ligada && <HistoricoMemoria itens={q.data.historico} apagar={apagarHistorico} apagando={apagando} />}
                        {q.data.orgao.length > 0 && (
                            <div className="space-y-1">
                                <p className={ROT}>Memória do órgão (definida por quem configura o Laboratório)</p>
                                <ul className="list-disc space-y-0.5 pl-5 text-sm text-slate-700 dark:text-slate-200">{q.data.orgao.map((t) => <li key={t}>{t}</li>)}</ul>
                            </div>
                        )}
                        <DialogFooter>
                            <Button variant="outline" onClick={fechar}>Fechar</Button>
                            {q.data.pessoal_ligada && <Button id="memoria-salvar" onClick={salvar} disabled={salvando} className="gap-1.5">{salvando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Salvar</Button>}
                        </DialogFooter>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}

/** Painel Administrativo › Assistente › Memória e retenção: memória do órgão e liga/desliga da pessoal. */
export function ConfigMemoria({ organization }) {
    const orgId = organization.id;
    const q = useQuery({ queryKey: ['lab-memoria-orgao', orgId], queryFn: () => labConversa(orgId, 'memoria_orgao_obter'), retry: false });
    const [v, setV] = useState(null);
    const [mudou, setMudou] = useState(false);
    const [salvando, setSalvando] = useState(false);
    const [apagando, setApagando] = useState(false);
    useEffect(() => { if (q.data) { setV({ orgao: q.data.orgao, pessoal: q.data.pessoal }); setMudou(false); } }, [q.data]);
    if (q.isLoading || (!v && !q.isError)) return <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</div>;
    if (q.isError) return <ErroQuery q={q} />;
    const salvar = async () => {
        setSalvando(true);
        try { await labConversa(orgId, 'memoria_orgao_salvar', { itens: v.orgao, pessoal: v.pessoal }); toast.success('Memória do órgão salva.'); await q.refetch(); } catch (err) { toast.error(err?.message || 'Não foi possível salvar.'); } finally { setSalvando(false); }
    };
    const apagarHistorico = async () => {
        setApagando(true);
        try { await labConversa(orgId, 'memoria_orgao_salvar', { itens: q.data.orgao, pessoal: q.data.pessoal, apagar_historico: true }); toast.success('Histórico apagado.'); await q.refetch(); } catch (err) { toast.error(err?.message || 'Não foi possível apagar.'); } finally { setApagando(false); }
    };
    return (
        <div className="space-y-4">
            <Alert><AlertDescription>
                A memória do órgão vai a toda resposta do assistente, para todos (ex.: "Use o timbrado X", "Nossas peças citam o STJ antes do STF"). Não guarde aqui dado pessoal nem sigiloso: o texto vai ao provedor de IA.
            </AlertDescription></Alert>
            <div className="flex flex-wrap items-center gap-2">
                <Button id="memoria-orgao-salvar" onClick={salvar} disabled={salvando || !mudou} className="gap-1.5">{salvando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Salvar</Button>
                {mudou && <span className="text-sm text-amber-700 dark:text-amber-300" role="status">Há mudanças não salvas.</span>}
            </div>
            <section className="space-y-2">
                <h4 className={ROT}>Memória do órgão (até {q.data.limites.memoria} itens)</h4>
                <ListaMemoria itens={v.orgao} mudar={(orgao) => { setV({ ...v, orgao }); setMudou(true); }} max={q.data.limites.memoria} placeholder='Ex.: Nossas peças citam o STJ antes do STF.' />
            </section>
            <HistoricoMemoria itens={q.data.historico} apagar={mudou ? null : apagarHistorico} apagando={apagando} />
            <label className="flex items-center gap-3 text-sm text-slate-800 dark:text-slate-100">
                <Switch id="memoria-pessoal" checked={v.pessoal} onCheckedChange={(x) => { setV({ ...v, pessoal: x }); setMudou(true); }} />
                Memória pessoal ligada (cada pessoa guarda e vê as próprias preferências; desligada, nada pessoal vai à IA)
            </label>
        </div>
    );
}
