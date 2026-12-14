import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { labConfig } from '@/services/laboratorioService';
import { ESCOLHAS, MODOS_ACESSO, TEXTO_SITUACAO, resumo, situacao, usa } from '@/lib/acessoAssistente';
import { BarraSalvar } from './comum';

/**
 * Painel Administrativo › Assistente › Quem usa e limites (docs/LABORATORIO.md 6.92).
 * Quem conversa com o assistente (regra do órgão + liberar ou bloquear cada pessoa), quanto cada pessoa gastou
 * no mês, limite próprio de gasto e atalhos para o que ela pode fazer. O servidor confere tudo (labAcesso.ts).
 */
const cartao = 'rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900';
const ajuda = 'text-sm text-slate-600 dark:text-slate-300';
const reais = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const TOM = {
    usa: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
    bloqueado: 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-200',
    nao: 'border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200',
};

function Situacao({ s, lotacao }) {
    const tom = s === 'bloqueado' ? TOM.bloqueado : usa(s) ? TOM.usa : TOM.nao;
    const texto = s === 'lotacao' && lotacao ? `Usa: lotação ${lotacao}` : TEXTO_SITUACAO[s] || 'Não usa';
    return <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${tom}`}>{texto}</span>;
}

export function ConfigAcesso({ organization, onIr }) {
    const orgId = organization.id;
    const qc = useQueryClient();
    const q = useQuery({ queryKey: ['lab-acesso', orgId], queryFn: () => labConfig(orgId, 'acesso'), retry: false });
    const [regra, setRegra] = useState(null);
    const [escolhas, setEscolhas] = useState({});
    const [limites, setLimites] = useState({});
    const [busca, setBusca] = useState('');
    const [filtro, setFiltro] = useState('todas');
    const [salvando, setSalvando] = useState(false);
    useEffect(() => { if (q.data) { setRegra(q.data.regra); setEscolhas({}); setLimites({}); } }, [q.data]);

    const d = q.data;
    const nomeUnidade = useMemo(() => new Map((d?.unidades || []).map((u) => [u.id, u.nome])), [d]);
    const porUnidade = useMemo(() => {
        const m = new Map();
        for (const p of d?.membros || []) for (const u of p.unidades) m.set(u, (m.get(u) || 0) + 1);
        return m;
    }, [d]);

    if (q.isLoading || (!regra && !q.isError)) return <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</div>;
    if (q.isError) return <ErroQuery q={q} />;

    const { membros, unidades, orcamento, pode } = d;
    const escolhaDe = (m) => escolhas[m.uid] || m.escolha;
    const limiteDe = (m) => (m.uid in limites ? limites[m.uid] : m.limite);
    const regraMudou = regra.modo !== d.regra.modo || regra.unidades.join() !== d.regra.unidades.join();
    const pessoasMudadas = Object.entries(escolhas).filter(([uid, v]) => membros.find((m) => m.uid === uid)?.escolha !== v);
    const limitesMudados = Object.entries(limites);
    const sujo = regraMudou || pessoasMudadas.length > 0 || limitesMudados.length > 0;
    const r = resumo(regra, membros, escolhas);
    const lotacaoSemUnidade = regra.modo === 'lotacoes' && !regra.unidades.length;

    const lista = membros.filter((m) => {
        if (busca && !m.nome.toLocaleLowerCase('pt-BR').includes(busca.toLocaleLowerCase('pt-BR'))) return false;
        const s = situacao(regra, m, escolhaDe(m));
        if (filtro === 'usam') return usa(s);
        if (filtro === 'nao') return !usa(s);
        return true;
    });

    const mudarLimite = (m, campo, valor) => {
        const atual = limiteDe(m) || { mes_brl: '', dia_brl: '' };
        setLimites((x) => ({ ...x, [m.uid]: { ...atual, [campo]: valor } }));
    };
    const desfazer = () => { setRegra(d.regra); setEscolhas({}); setLimites({}); };
    const salvar = async () => {
        setSalvando(true);
        try {
            await labConfig(orgId, 'acesso_salvar', {
                ...(pode.regra && (regraMudou || pessoasMudadas.length) ? { regra, pessoas: Object.fromEntries(pessoasMudadas) } : {}),
                ...(pode.limites && limitesMudados.length ? {
                    limites: Object.fromEntries(limitesMudados.map(([uid, l]) => [uid, l === null || (l.mes_brl === '' && l.dia_brl === '') ? null : { mes_brl: Number(l.mes_brl) || 0, dia_brl: Number(l.dia_brl) || 0 }])),
                } : {}),
            });
            toast.success('Quem usa o assistente foi salvo. Vale a partir da próxima pergunta de cada pessoa; quem ganhou ou perdeu o acesso recebe um aviso.');
            await qc.invalidateQueries({ queryKey: ['lab-acesso', orgId] });
            qc.invalidateQueries({ queryKey: ['lab-estado', orgId] });
        } catch (err) { toast.error(err?.message || 'Não foi possível salvar.'); } finally { setSalvando(false); }
    };

    return (
        <div className="space-y-4">
            <Alert><AlertDescription>
                <p>O acesso ao assistente tem três camadas, todas conferidas no servidor a cada pergunta:</p>
                <ol className="mt-1 list-decimal space-y-0.5 pl-5">
                    <li><strong>Quem conversa</strong>: a regra abaixo e a escolha de cada pessoa na lista.</li>
                    <li><strong>O que a pessoa pode fazer nos módulos</strong> pelo assistente (preencher, tramitar, criar minutas): em Ações do assistente, por pessoa ou lotação. Sem ação liberada, ela só conversa, pesquisa e pede relatórios.</li>
                    <li><strong>Quanto pode gastar</strong>: o limite por pessoa (o padrão do órgão ou um limite próprio, na lista).</li>
                </ol>
                <p className="mt-1">Em qualquer caso, o assistente só mostra e usa o que a pessoa já pode ver pelas telas do SIGO.</p>
            </AlertDescription></Alert>

            <BarraSalvar sujo={sujo} topo>
                <Button id="acesso-salvar" onClick={salvar} disabled={salvando || !sujo || lotacaoSemUnidade} className="gap-1.5">{salvando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Salvar</Button>
                {sujo && <Button variant="outline" onClick={desfazer} disabled={salvando}>Desfazer</Button>}
            </BarraSalvar>

            {!d.assistente_ligado && (
                <p className={ajuda}>O assistente está desligado. Você já pode decidir quem vai usar; vale quando ele for ligado (no alto desta seção).</p>
            )}

            <section aria-labelledby="acesso-regra" className={`${cartao} space-y-3`}>
                <div>
                    <h3 id="acesso-regra" className="font-semibold text-slate-900 dark:text-white">Quem pode conversar com o assistente</h3>
                    {!pode.regra && <p className={ajuda}>Só quem tem a atribuição "Configurar o assistente" muda quem usa. Você pode ajustar os limites de gasto.</p>}
                </div>
                <RadioGroup value={regra.modo} onValueChange={(v) => setRegra((x) => ({ ...x, modo: v }))} disabled={!pode.regra} aria-labelledby="acesso-regra" className="grid gap-2 lg:grid-cols-3">
                    {MODOS_ACESSO.map((m) => (
                        <label key={m.id} htmlFor={`acesso-modo-${m.id}`}
                            className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 ${regra.modo === m.id ? 'border-blue-500 bg-blue-50 dark:border-blue-400 dark:bg-blue-950' : 'border-slate-200 dark:border-slate-700'}`}>
                            <RadioGroupItem id={`acesso-modo-${m.id}`} value={m.id} className="mt-0.5" />
                            <span>
                                <span className="block text-sm font-medium text-slate-900 dark:text-white">{m.titulo}</span>
                                <span className="block text-xs text-slate-600 dark:text-slate-300">{m.texto}</span>
                            </span>
                        </label>
                    ))}
                </RadioGroup>
                {regra.modo === 'lotacoes' && (
                    <fieldset className="space-y-2">
                        <legend className="text-sm font-medium text-slate-900 dark:text-white">Lotações que usam o assistente</legend>
                        {!unidades.length ? (
                            <p className={ajuda}>O órgão ainda não tem unidades. Crie as unidades e lote as pessoas em Painel › Estrutura do órgão, ou escolha outra opção.</p>
                        ) : (
                            <div className="grid gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
                                {unidades.map((u) => (
                                    <label key={u.id} className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100">
                                        <Checkbox checked={regra.unidades.includes(u.id)} disabled={!pode.regra}
                                            onCheckedChange={(v) => setRegra((x) => ({ ...x, unidades: v === true ? [...x.unidades, u.id] : x.unidades.filter((y) => y !== u.id) }))} />
                                        {u.nome} <span className="text-xs text-slate-500 dark:text-slate-400">({porUnidade.get(u.id) || 0} {porUnidade.get(u.id) === 1 ? 'pessoa' : 'pessoas'})</span>
                                    </label>
                                ))}
                            </div>
                        )}
                        {lotacaoSemUnidade && unidades.length > 0 && <p className="text-sm text-amber-800 dark:text-amber-200">Marque ao menos uma lotação para salvar.</p>}
                    </fieldset>
                )}
                <p role="status" className="text-sm text-slate-800 dark:text-slate-100">
                    Com esta configuração, <strong>{r.usam} de {r.total}</strong> {r.total === 1 ? 'pessoa usa' : 'pessoas usam'} o assistente
                    {r.pela_regra ? `: ${r.pela_regra} pela regra` : ''}{r.por_nome ? `${r.pela_regra ? ',' : ':'} ${r.por_nome} liberada${r.por_nome === 1 ? '' : 's'} por nome` : ''}
                    {r.bloqueados ? `; ${r.bloqueados} bloqueada${r.bloqueados === 1 ? '' : 's'}` : ''}.
                </p>
            </section>

            <section aria-labelledby="acesso-pessoas" className={`${cartao} space-y-3`}>
                <div>
                    <h3 id="acesso-pessoas" className="font-semibold text-slate-900 dark:text-white">Pessoas</h3>
                    <p className={`${ajuda} max-w-5xl`}>
                            "Seguir a regra" deixa a regra acima decidir. "Liberar" dá acesso mesmo fora dela (é a atribuição "Usar o assistente" de Atribuições).
                            "Bloquear" tira o acesso mesmo dentro dela. Limite próprio: vazio segue o padrão do órgão
                            ({orcamento.pessoa_mes_brl ? `${reais(orcamento.pessoa_mes_brl)} no mês` : 'sem limite no mês'}, {orcamento.pessoa_dia_brl ? `${reais(orcamento.pessoa_dia_brl)} no dia` : 'sem limite no dia'}; muda em
                            {' '}<button type="button" className="underline" onClick={() => onIr?.('orcamento')}>Inteligência artificial › Orçamento</button>); 0 tira o limite da pessoa. O orçamento do órgão vale sempre.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <label className="relative">
                        <span className="sr-only">Buscar pessoa</span>
                        <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
                        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pessoa" className="w-56 pl-8" />
                    </label>
                    <label className="text-sm text-slate-800 dark:text-slate-100">
                        <span className="sr-only">Mostrar</span>
                        <select value={filtro} onChange={(e) => setFiltro(e.target.value)} className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white">
                            <option value="todas">Todas as pessoas</option>
                            <option value="usam">Só quem usa</option>
                            <option value="nao">Só quem não usa</option>
                        </select>
                    </label>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[46rem] text-left text-sm">
                        <thead className="border-b border-slate-200 text-xs uppercase text-slate-600 dark:border-slate-700 dark:text-slate-300">
                            <tr>
                                <th scope="col" className="py-2 pr-3">Pessoa e lotação</th>
                                <th scope="col" className="py-2 pr-3">Acesso e situação</th>
                                <th scope="col" className="py-2 pr-3">Gasto com IA</th>
                                <th scope="col" className="py-2 pr-3">Limite próprio (R$)</th>
                                <th scope="col" className="py-2">Nos módulos</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {lista.map((m) => {
                                const esc = escolhaDe(m);
                                const s = situacao(regra, m, esc);
                                const lot = s === 'lotacao' ? m.unidades.filter((u) => regra.unidades.includes(u)).map((u) => nomeUnidade.get(u)).filter(Boolean).join(', ') : '';
                                const lim = limiteDe(m);
                                const limMes = lim ? Number(lim.mes_brl) || 0 : orcamento.pessoa_mes_brl;
                                return (
                                    <tr key={m.uid} className="align-top">
                                        <td className="py-2 pr-3">
                                            <div className="font-medium text-slate-900 dark:text-white">{m.nome}</div>
                                            <div className="text-xs text-slate-500 dark:text-slate-400">{m.unidades.map((u) => nomeUnidade.get(u)).filter(Boolean).join(', ') || 'Sem lotação'}</div>
                                        </td>
                                        <td className="py-2 pr-3">
                                            {m.dono ? <span className="text-xs text-slate-600 dark:text-slate-300">Sempre usa (criou o órgão)</span> : (
                                                <select aria-label={`Acesso de ${m.nome}`} value={esc} disabled={!pode.regra}
                                                    onChange={(e) => setEscolhas((x) => ({ ...x, [m.uid]: e.target.value }))}
                                                    className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white">
                                                    {ESCOLHAS.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
                                                </select>
                                            )}
                                            <div className="mt-1"><Situacao s={s} lotacao={lot} /></div>
                                        </td>
                                        <td className="py-2 pr-3 text-slate-800 dark:text-slate-100">
                                            <div>{reais(m.uso_mes_brl)} no mês{limMes ? ` de ${reais(limMes)}` : ''}</div>
                                            <div className="text-xs text-slate-500 dark:text-slate-400">{reais(m.uso_hoje_brl)} hoje</div>
                                        </td>
                                        <td className="py-2 pr-3">
                                            <div className="flex items-center gap-1.5">
                                                <Input type="number" min={0} step="0.01" inputMode="decimal" aria-label={`Limite no mês de ${m.nome}`} placeholder="mês" disabled={!pode.limites}
                                                    value={lim ? lim.mes_brl : ''} onChange={(e) => mudarLimite(m, 'mes_brl', e.target.value)} className="h-9 w-24" />
                                                <Input type="number" min={0} step="0.01" inputMode="decimal" aria-label={`Limite no dia de ${m.nome}`} placeholder="dia" disabled={!pode.limites}
                                                    value={lim ? lim.dia_brl : ''} onChange={(e) => mudarLimite(m, 'dia_brl', e.target.value)} className="h-9 w-20" />
                                                {lim && pode.limites && (
                                                    <Button type="button" variant="ghost" size="sm" onClick={() => setLimites((x) => ({ ...x, [m.uid]: null }))} aria-label={`Voltar ao limite padrão para ${m.nome}`}>Padrão</Button>
                                                )}
                                            </div>
                                        </td>
                                        <td className="py-2">
                                            <button type="button" className="text-left text-sm text-blue-700 underline dark:text-blue-300" onClick={() => onIr?.('acoes')}>
                                                {m.acoes ? `Pode comandar ${m.acoes} ${m.acoes === 1 ? 'ação' : 'ações'}` : 'Só conversa'}
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                            {!lista.length && <tr><td colSpan={5} className="py-4 text-center text-slate-600 dark:text-slate-300">Nenhuma pessoa com esse filtro.</td></tr>}
                        </tbody>
                    </table>
                </div>
            </section>

            <section aria-labelledby="acesso-limites" className={`${cartao} space-y-2`}>
                <h3 id="acesso-limites" className="font-semibold text-slate-900 dark:text-white">O que cada pessoa pode fazer pelo assistente</h3>
                <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-200">
                    <li>Conversar, pesquisar no acervo e nos módulos e pedir relatórios: vale para todos que usam, sempre dentro do que cada um já vê pelas telas.</li>
                    <li>Agir nos módulos (preencher campos, tramitar, criar minutas): só com a ação ligada e a pessoa marcada por nome ou lotação. {d.acoes_ligadas ? `Hoje há ${d.acoes_ligadas} ${d.acoes_ligadas === 1 ? 'ação ligada' : 'ações ligadas'}.` : 'Hoje nenhuma ação está ligada.'}</li>
                    <li>Especialistas e instruções diferentes por lotação ou pessoa: perfis em Agentes e skills.</li>
                    <li>Assinar, votar, dar lance e aprovar minuta são sempre feitos pela própria pessoa, nunca pelo assistente.</li>
                </ul>
                <div className="flex flex-wrap gap-2 pt-1">
                    <Button type="button" variant="outline" size="sm" onClick={() => onIr?.('acoes')}>Ações do assistente</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => onIr?.('perso')}>Agentes e skills (perfis)</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => onIr?.('orcamento')}>Orçamento e limite padrão</Button>
                </div>
            </section>
        </div>
    );
}
