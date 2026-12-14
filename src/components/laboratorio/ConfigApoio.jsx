import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, CircleAlert, CircleDashed, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { labApoio } from '@/services/laboratorioService';
import EnsaioApoio from './EnsaioApoio';
import MotorApoio from './MotorApoio';
import ConfigTriagem from './ConfigTriagem';

/**
 * Painel Administrativo › Qualidade e governança › Análise preliminar (docs/ANALISE_PRELIMINAR.md).
 * Função reservada: esta tela só é carregada no órgão a que o super-admin concedeu.
 * O servidor confere tudo de novo (laboratorioApoio).
 */

const Secao = ({ titulo, children, descricao }) => (
    <fieldset className="space-y-2 rounded-lg border p-4 dark:border-slate-800">
        <legend className="px-1 font-semibold text-slate-900 dark:text-slate-100">{titulo}</legend>
        {descricao && <p className="text-sm text-slate-600 dark:text-slate-300">{descricao}</p>}
        {children}
    </fieldset>
);

function Diagnostico({ itens, onIr }) {
    const faltaObrig = itens.filter((i) => i.nivel === 'obrigatorio' && !i.ok).length;
    const faltaRec = itens.filter((i) => i.nivel === 'recomendado' && !i.ok).length;
    return (
        <section aria-labelledby="apoio-diag" className="rounded-lg border p-4 dark:border-slate-800">
            <h3 id="apoio-diag" className="font-semibold text-slate-900 dark:text-slate-100">Diagnóstico de prontidão</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
                {faltaObrig
                    ? `Faltam ${faltaObrig} item(ns) obrigatório(s): sem eles a análise não roda.`
                    : faltaRec ? `Pronto para usar. ${faltaRec} recomendação(ões) melhoram a qualidade.` : 'Tudo pronto.'}
            </p>
            <ul className="mt-2 space-y-1.5">
                {itens.map((i) => (
                    <li key={i.id} className="flex items-start gap-2 text-sm">
                        {i.ok
                            ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-label="Feito" />
                            : i.nivel === 'obrigatorio'
                                ? <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-label="Obrigatório, falta" />
                                : <CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-label="Recomendado, falta" />}
                        <span className="flex-1 text-slate-800 dark:text-slate-200">
                            {i.texto}{!i.ok && <span className="ml-1 text-xs text-slate-500 dark:text-slate-400">({i.nivel === 'obrigatorio' ? 'obrigatório' : 'recomendado'})</span>}
                        </span>
                        {!i.ok && i.aba && i.aba !== 'analise' && <Button size="sm" variant="outline" className="h-7" onClick={() => onIr?.(i.aba)}>Abrir</Button>}
                    </li>
                ))}
            </ul>
        </section>
    );
}

export default function ConfigApoio({ organization, onIr }) {
    const orgId = organization?.id;
    const qc = useQueryClient();
    const q = useQuery({ queryKey: ['lab-apoio-config', orgId], queryFn: () => labApoio(orgId, 'config_obter'), enabled: !!orgId, retry: false });
    const [c, setC] = useState(null);
    const [filtro, setFiltro] = useState('');
    const [salvando, setSalvando] = useState(false);
    const [filtroEstilo, setFiltroEstilo] = useState('');
    const [gerando, setGerando] = useState(false);
    const [lidosGuia, setLidosGuia] = useState(null);

    useEffect(() => { if (q.data) setC(q.data.config); }, [q.data]);

    const estiloVisiveis = useMemo(() => {
        if (!q.data || !c) return [];
        const t = filtroEstilo.trim().toLowerCase();
        return (q.data.estilo_candidatos || []).filter((x) => !c.estilo.docs.includes(x.id) && (!t || x.titulo.toLowerCase().includes(t))).slice(0, 30);
    }, [q.data, c, filtroEstilo]);

    const pessoasVisiveis = useMemo(() => {
        if (!q.data || !c) return [];
        const t = filtro.trim().toLowerCase();
        return q.data.membros.filter((m) => c.quem_pede.pessoas.includes(m.uid) || (t && m.nome.toLowerCase().includes(t))).slice(0, 40);
    }, [q.data, c, filtro]);

    if (q.isLoading || (!c && !q.isError)) return <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</div>;
    if (q.isError) return <ErroQuery q={q} />;
    const d = q.data;
    const set = (patch) => setC((x) => ({ ...x, ...patch }));
    const alternar = (campo, id) => set({ quem_pede: { ...c.quem_pede, [campo]: c.quem_pede[campo].includes(id) ? c.quem_pede[campo].filter((x) => x !== id) : [...c.quem_pede[campo], id] } });
    const basesPermitidas = d.bases.filter((b) => b.id === 'acervo' || (b.id === 'acervo_geral' && c.permitir_geral) || (b.id === 'acervo_web' && c.permitir_web));

    const salvar = async () => {
        setSalvando(true);
        try {
            const r = await labApoio(orgId, 'config_salvar', { config: c });
            setC(r.config);
            await qc.invalidateQueries({ queryKey: ['lab-apoio-config', orgId] });
            await qc.invalidateQueries({ queryKey: ['lab-estado', orgId] });
            toast.success('Análise preliminar salva.');
        } catch (e) { toast.error(e?.message || 'Não foi possível salvar.'); } finally { setSalvando(false); }
    };

    const nomeDoc = (id) => (d.estilo_candidatos || []).find((x) => x.id === id)?.titulo || 'Documento do acervo';
    const alternarEstilo = (id) => set({ estilo: { ...c.estilo, docs: c.estilo.docs.includes(id) ? c.estilo.docs.filter((x) => x !== id) : [...c.estilo.docs, id] } });
    const gerarGuia = async () => {
        if (c.estilo.guia.trim() && !window.confirm('O guia gerado substitui o texto atual do guia (você revisa antes de salvar). Continuar?')) return;
        setGerando(true);
        try {
            const r = await labApoio(orgId, 'config_gerar_guia', { docs: c.estilo.docs });
            set({ estilo: { ...c.estilo, guia: r.guia } });
            setLidosGuia(r.lidos);
            toast.success('Guia gerado. Revise o texto e clique em Salvar.');
        } catch (e) { toast.error(e?.message || 'Não foi possível gerar o guia.'); } finally { setGerando(false); }
    };

    return (
        <div className="max-w-4xl space-y-4">
            <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Análise preliminar do assistente</h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                    Ao cadastrar uma consulta, quem registra pode pedir ao assistente uma análise preliminar: as consultas anteriores semelhantes,
                    os documentos do acervo que servem ao caso e uma minuta de parecer no estilo do órgão. O resultado fica na consulta, rotulado
                    como preliminar, para quem tem atribuição continuar. Nos Expedientes e nas Parcerias, a mesma análise, pedida na ficha do registro,
                    procura registros anteriores do mesmo módulo e prepara uma minuta de resposta (Expedientes) ou de parecer sobre a parceria.
                    Nas Consultas, a análise pode começar pela triagem completa dos documentos (seção "Triagem da consulta e devolução").
                    Função reservada, liberada pela administração da plataforma.
                </p>
                {d.atualizado && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Última alteração: {d.atualizado.por}{d.atualizado.em ? `, ${new Date(d.atualizado.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}.</p>}
            </div>

            <Diagnostico itens={d.diagnostico} onIr={onIr} />

            <Secao titulo="Onde fica ligada">
                {d.modulos.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-3">
                        <Label htmlFor={`apoio-mod-${m.id}`} className={m.liberado ? '' : 'text-slate-400 dark:text-slate-500'}>
                            {m.nome}{!m.liberado && ' (em breve)'}
                        </Label>
                        <Switch id={`apoio-mod-${m.id}`} disabled={!m.liberado} checked={!!c.modulos[m.id]?.ligado}
                            onCheckedChange={(v) => set({ modulos: { ...c.modulos, [m.id]: { ligado: v } } })} />
                    </div>
                ))}
            </Secao>

            <Secao titulo="Quem pode pedir">
                <RadioGroup value={c.quem_pede.modo} onValueChange={(v) => set({ quem_pede: { ...c.quem_pede, modo: v } })} className="gap-1.5">
                    <div className="flex items-center gap-2"><RadioGroupItem id="apoio-pede-todos" value="todos" /><Label htmlFor="apoio-pede-todos">Todos os membros do órgão</Label></div>
                    <div className="flex items-center gap-2"><RadioGroupItem id="apoio-pede-lista" value="lista" /><Label htmlFor="apoio-pede-lista">Só as pessoas e unidades escolhidas</Label></div>
                </RadioGroup>
                {c.quem_pede.modo === 'lista' && (
                    <div className="grid gap-4 md:grid-cols-2">
                        <div className="space-y-1.5">
                            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Unidades (quem está lotado nelas)</p>
                            {!d.unidades.length && <p className="text-xs text-slate-500 dark:text-slate-400">O órgão não tem unidades cadastradas.</p>}
                            <ul className="max-h-56 space-y-1 overflow-auto">
                                {d.unidades.map((u) => (
                                    <li key={u.id}><label className="flex items-center gap-2 text-sm">
                                        <Checkbox checked={c.quem_pede.unidades.includes(u.id)} onCheckedChange={() => alternar('unidades', u.id)} aria-label={`Unidade ${u.nome}`} /> {u.nome}
                                    </label></li>
                                ))}
                            </ul>
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="apoio-busca-pessoa">Pessoas</Label>
                            <Input id="apoio-busca-pessoa" placeholder="Buscar pelo nome" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
                            <ul className="max-h-48 space-y-1 overflow-auto">
                                {pessoasVisiveis.map((m) => (
                                    <li key={m.uid}><label className="flex items-center gap-2 text-sm">
                                        <Checkbox checked={c.quem_pede.pessoas.includes(m.uid)} onCheckedChange={() => alternar('pessoas', m.uid)} aria-label={m.nome} /> {m.nome}
                                    </label></li>
                                ))}
                                {!pessoasVisiveis.length && <li className="text-xs text-slate-500 dark:text-slate-400">{filtro ? 'Ninguém com esse nome.' : 'Ninguém marcado. Busque pelo nome.'}</li>}
                            </ul>
                        </div>
                    </div>
                )}
            </Secao>

            <Secao titulo="Quem vê o resultado" descricao="A análise pode trazer trechos de documentos do acervo. O grupo da consulta é o mais seguro.">
                <RadioGroup value={c.quem_ve} onValueChange={(v) => set({ quem_ve: v })} className="gap-1.5">
                    <div className="flex items-start gap-2"><RadioGroupItem id="apoio-ve-grupo" value="grupo" className="mt-0.5" /><Label htmlFor="apoio-ve-grupo" className="font-normal">
                        <span className="font-medium">O grupo da consulta</span> (padrão): quem pediu, o responsável e a equipe dele, quem aprova a minuta e quem configura o Laboratório.
                    </Label></div>
                    <div className="flex items-start gap-2"><RadioGroupItem id="apoio-ve-todos" value="todos" className="mt-0.5" /><Label htmlFor="apoio-ve-todos" className="font-normal">
                        <span className="font-medium">Todos os membros do órgão</span>, como a própria consulta.
                    </Label></div>
                </RadioGroup>
            </Secao>

            <Secao titulo="Base da análise" descricao="O acervo do órgão vem sempre primeiro. O que vier de fora dele sai marcado na minuta.">
                <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="apoio-geral">Permitir "Acervo e conhecimento geral do modelo"</Label>
                    <Switch id="apoio-geral" checked={c.permitir_geral} onCheckedChange={(v) => set({ permitir_geral: v, base_padrao: !v && c.base_padrao === 'acervo_geral' ? 'acervo' : c.base_padrao })} />
                </div>
                <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="apoio-web">Permitir "Acervo e pesquisa na web" (usa o conector web do Laboratório)</Label>
                    <Switch id="apoio-web" checked={c.permitir_web} onCheckedChange={(v) => set({ permitir_web: v, base_padrao: !v && c.base_padrao === 'acervo_web' ? 'acervo' : c.base_padrao })} />
                </div>
                <p className="pt-1 text-sm font-medium text-slate-800 dark:text-slate-200">Base que já vem marcada no pedido</p>
                <RadioGroup value={c.base_padrao} onValueChange={(v) => set({ base_padrao: v })} className="gap-1.5">
                    {basesPermitidas.map((b) => (
                        <div key={b.id} className="flex items-center gap-2"><RadioGroupItem id={`apoio-base-${b.id}`} value={b.id} /><Label htmlFor={`apoio-base-${b.id}`}>{b.nome}</Label></div>
                    ))}
                </RadioGroup>
                {d.colecoes.length > 0 && (
                    <div className="space-y-1 pt-1">
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Coleções onde procurar primeiro (nenhuma = o acervo todo)</p>
                        <ul className="flex flex-wrap gap-x-4 gap-y-1">
                            {d.colecoes.map((col) => (
                                <li key={col.id}><label className="flex items-center gap-2 text-sm">
                                    <Checkbox checked={c.colecoes.includes(col.id)} aria-label={`Coleção ${col.nome}`}
                                        onCheckedChange={() => set({ colecoes: c.colecoes.includes(col.id) ? c.colecoes.filter((x) => x !== col.id) : [...c.colecoes, col.id] })} /> {col.nome}
                                </label></li>
                            ))}
                        </ul>
                    </div>
                )}
                <div className="grid gap-3 pt-1 sm:grid-cols-2">
                    <div className="space-y-1">
                        <Label htmlFor="apoio-anos">Consultas anteriores dos últimos (anos; 0 = todas)</Label>
                        <Input id="apoio-anos" type="number" min={0} max={d.limites.anos_max} value={c.periodo_anos} onChange={(e) => set({ periodo_anos: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="apoio-max">Máximo de consultas semelhantes na análise</Label>
                        <Input id="apoio-max" type="number" min={d.limites.semelhantes_min} max={d.limites.semelhantes_max} value={c.max_semelhantes} onChange={(e) => set({ max_semelhantes: e.target.value })} />
                    </div>
                </div>
            </Secao>

            <Secao titulo="Estilo do órgão" descricao="A minuta segue a estrutura e as fórmulas dos pareceres do órgão. O parecer aprovado das 3 consultas mais parecidas já serve de modelo; os documentos fixados abaixo e o guia completam. Modelo de estilo não é fonte: a minuta não cita nada dele.">
                <div className="space-y-1">
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Documentos de estilo fixados ({c.estilo.docs.length} de {d.limites.estilo_docs})</p>
                    {c.estilo.docs.length > 0 ? (
                        <ul className="flex flex-wrap gap-2">
                            {c.estilo.docs.map((id) => (
                                <li key={id} className="flex items-center gap-1 rounded-full border px-2 py-0.5 text-sm dark:border-slate-700">
                                    <span className="max-w-[18rem] truncate" title={nomeDoc(id)}>{nomeDoc(id)}</span>
                                    <Button size="sm" variant="ghost" className="h-6 px-1.5" aria-label={`Tirar ${nomeDoc(id)} dos documentos de estilo`} onClick={() => alternarEstilo(id)}>×</Button>
                                </li>
                            ))}
                        </ul>
                    ) : <p className="text-xs text-slate-500 dark:text-slate-400">Nenhum: só os pareceres das consultas semelhantes e o guia.</p>}
                </div>
                {c.estilo.docs.length < d.limites.estilo_docs && (
                    <div className="space-y-1">
                        <Label htmlFor="apoio-estilo-busca">Fixar um parecer ou documento do acervo</Label>
                        <Input id="apoio-estilo-busca" value={filtroEstilo} onChange={(e) => setFiltroEstilo(e.target.value)} placeholder="Procure pelo título" />
                        {estiloVisiveis.length > 0 ? (
                            <ul className="max-h-48 overflow-y-auto rounded-md border dark:border-slate-800" aria-label="Documentos que podem ser modelo de estilo">
                                {estiloVisiveis.map((x) => (
                                    <li key={x.id} className="flex items-center justify-between gap-2 border-b px-2 py-1 text-sm last:border-0 dark:border-slate-800">
                                        <span className="min-w-0 flex-1 truncate">{x.titulo} <span className="text-xs text-slate-500 dark:text-slate-400">· {x.origem}</span></span>
                                        <Button size="sm" variant="outline" className="h-7" onClick={() => alternarEstilo(x.id)}>Fixar</Button>
                                    </li>
                                ))}
                            </ul>
                        ) : <p className="text-xs text-slate-500 dark:text-slate-400">{(d.estilo_candidatos || []).length ? 'Nenhum documento com esse título.' : 'Ainda não há pareceres aprovados nem documentos no acervo.'}</p>}
                    </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Label htmlFor="apoio-guia">Guia de estilo (estrutura, abertura e fecho, tratamento, como citar)</Label>
                    <Button size="sm" variant="outline" onClick={gerarGuia} disabled={gerando}>
                        {gerando && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}Gerar guia de estilo
                    </Button>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                    "Gerar" lê os documentos fixados (ou os pareceres aprovados mais recentes do acervo) e propõe um guia. Usa o modelo do redator e conta no teto do mês desta função.
                </p>
                {lidosGuia && <p className="text-xs text-slate-600 dark:text-slate-300" role="status">Guia proposto a partir de: {lidosGuia.join('; ')}. Revise e salve.</p>}
                <Textarea id="apoio-guia" rows={6} maxLength={d.limites.guia} value={c.estilo.guia} onChange={(e) => set({ estilo: { ...c.estilo, guia: e.target.value } })}
                    placeholder="Ex.: terceira pessoa; frases curtas; cita o dispositivo antes de transcrever; tópicos numerados por quesito; conclusão iniciada por 'Ante o exposto, opina-se…'. Cabeçalho, ementa, fecho e assinatura não entram na minuta." />
                <p className="text-xs text-slate-500 dark:text-slate-400">{c.estilo.guia.length} de {d.limites.guia} caracteres.</p>
            </Secao>

            {c.triagem && d.triagem_padrao && <ConfigTriagem t={c.triagem} padrao={d.triagem_padrao} orgId={orgId} modeloDocx={d.modelo_devolucao_docx} onChange={(triagem) => set({ triagem })} />}

            <MotorApoio orgId={orgId} d={d} motor={c.motor} onChange={(motor) => set({ motor })} />

            <Secao titulo="Profundidade e custo" descricao="Cada análise usa o orçamento de IA do órgão, em nome de quem pediu. Chegando ao teto, a análise para e entrega o que já fez.">
                <RadioGroup value={c.profundidade} onValueChange={(v) => set({ profundidade: v })} className="gap-1.5">
                    <div className="flex items-center gap-2"><RadioGroupItem id="apoio-prof-padrao" value="padrao" /><Label htmlFor="apoio-prof-padrao">Padrão</Label></div>
                    <div className="flex items-center gap-2"><RadioGroupItem id="apoio-prof-profunda" value="profunda" /><Label htmlFor="apoio-prof-profunda">Profunda (mais leitura e revisão; custa mais)</Label></div>
                </RadioGroup>
                <div className="grid gap-3 pt-1 sm:grid-cols-3">
                    <div className="space-y-1">
                        <Label htmlFor="apoio-teto">Teto por análise (R$)</Label>
                        <Input id="apoio-teto" type="number" step="0.1" min={d.limites.teto_analise_min} max={d.limites.teto_analise_max} value={c.teto_analise_brl} onChange={(e) => set({ teto_analise_brl: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="apoio-teto-mes">Teto do mês para esta função (R$)</Label>
                        <Input id="apoio-teto-mes" type="number" step="1" min={d.limites.teto_mes_min} max={d.limites.teto_mes_max} value={c.teto_mes_brl} onChange={(e) => set({ teto_mes_brl: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="apoio-aviso">Avisar quem configura a partir de (% do teto do mês)</Label>
                        <Input id="apoio-aviso" type="number" min={50} max={100} value={c.aviso_pct} onChange={(e) => set({ aviso_pct: e.target.value })} />
                    </div>
                </div>
            </Secao>

            <div className="flex justify-end">
                <Button onClick={salvar} disabled={salvando}>{salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}Salvar</Button>
            </div>

            <EnsaioApoio orgId={orgId} ligado={!!q.data.config.modulos?.processes?.ligado} />
        </div>
    );
}
