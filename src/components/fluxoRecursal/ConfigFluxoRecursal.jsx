import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowDown, ArrowUp, Loader2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { createPageUrl } from '@/utils';
import { secConfig } from '@/services/secretariaService';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { paginaPEVisivel } from '@/lib/organizationModules';
import { COR_NEUTRA, MODOS, PRAZO_PADRAO, colunasParaRito, configDe, configInicial, temaDaColuna } from '@/lib/fluxoRecursal';
import { ligarFluxoRecursal, tipoDoModelo } from '@/lib/fluxoRecursalLigar';
import { Etiqueta } from './comum';

/** Um clique: liga o PE se preciso, implanta o rito da biblioteca (se faltar) e liga o módulo. */
function BotaoLigarComRito({ organization }) {
    const qc = useQueryClient();
    const [indo, setIndo] = useState(false);
    const ligar = async () => {
        setIndo(true);
        try {
            const cfg = (action, extra) => secConfig(organization.id, action, extra, { timeout: 300000 });
            const r = await ligarFluxoRecursal(cfg, { peLigado: organization.secretariaConfig?.enabled === true, atual: organization.fluxoRecursal });
            await qc.invalidateQueries({ queryKey: ['sec-estado', organization.id] });
            toast.success(r.implantou ? 'Rito implantado e Fluxo Recursal ligado. Lote as pessoas nas unidades do rito.' : 'Fluxo Recursal ligado.');
        } catch (e) {
            toast.error(e?.message || 'Não foi possível ligar');
        } finally { setIndo(false); }
    };
    return (
        <Button onClick={ligar} disabled={indo} className="gap-2">
            {indo && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
            Ligar com o rito da biblioteca
        </Button>
    );
}

const MAX_COLUNAS = 20;
const MAX_ETIQUETAS = 12;
const MAX_FAIXAS = 4;
const MAX_CAMPOS_CARTAO = 4;
const ETIQUETAVEIS = ['lista', 'multipla', 'sim_nao'];

const Secao = ({ titulo, descricao, children }) => (
    <section className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div>
            <h3 className="font-semibold text-slate-900 dark:text-white">{titulo}</h3>
            {descricao && <p className="text-sm text-slate-600 dark:text-slate-300">{descricao}</p>}
        </div>
        {children}
    </section>
);

/** Cor escolhida: o seletor nativo e o código, lado a lado. */
const CampoCor = ({ valor, onChange, rotulo }) => (
    <span className="inline-flex items-center gap-1.5">
        <input type="color" value={valor || COR_NEUTRA} onChange={(e) => onChange(e.target.value)} aria-label={rotulo}
            className="h-8 w-10 cursor-pointer rounded border border-slate-300 dark:border-slate-600 bg-transparent p-0.5" />
        <span className="font-mono text-xs text-slate-600 dark:text-slate-300">{valor}</span>
    </span>
);

const sel = 'rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1.5 text-sm';

/**
 * Painel Administrativo, Fluxo Recursal: liga o módulo, escolhe o tipo de
 * processo (com o rito), o modo, as colunas do painel e as cores de tudo
 * (colunas, etiquetas e faixas de prazo), o que o cartão mostra, os dias de
 * aviso de prazo e se os casos têm documentos e minutas. Quem salva e valida é
 * o servidor (secretariaConfig, salvarFluxoRecursal).
 */
export default function ConfigFluxoRecursal({ organization }) {
    const orgId = organization.id;
    const peLigado = organization?.secretariaConfig?.enabled === true;
    const estadoQ = useQuery({ queryKey: ['sec-estado', orgId], queryFn: () => secConfig(orgId, 'estado'), enabled: peLigado, staleTime: 60000 });
    const estado = estadoQ.data;
    const linkRitos = `${createPageUrl('Organization')}?id=${orgId}&tab=admin&secao=secretaria&aba=ritos`;

    if (!peLigado) {
        return (
            <Secao titulo="Fluxo Recursal" descricao="Cada caso é um processo eletrônico. Ligar daqui liga o motor do Processo Eletrônico, com a página dele escondida (os casos andam só pelo painel), e implanta o rito &quot;Fluxo Recursal&quot; da biblioteca, com as unidades e o tipo de processo. Para ter também a página do Processo Eletrônico, mostre-a em Páginas e módulos.">
                <div className="flex flex-wrap gap-2">
                    <BotaoLigarComRito organization={organization} />
                    <Button asChild variant="outline"><Link to={`${createPageUrl('Organization')}?id=${orgId}&tab=admin&secao=secretaria`}>Abrir o Processo Eletrônico</Link></Button>
                </div>
            </Secao>
        );
    }
    if (estadoQ.isLoading) return <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</p>;
    if (estadoQ.error) return <ErroQuery q={estadoQ} />;
    return <Formulario key={String(organization.fluxoRecursal?.updated_at?.seconds || 'novo')} organization={organization} estado={estado} linkRitos={linkRitos} />;
}

function Formulario({ organization, estado, linkRitos }) {
    const orgId = organization.id;
    const tipos = (estado.tipos || []).filter((t) => t.excluido !== true && t.ativo !== false);
    const [cfg, setCfg] = useState(() => {
        if (organization.fluxoRecursal) return configDe(organization);
        const sugerido = tipos.find((t) => (t.formulario?.campos || []).some((c) => c.id === 'processo_judicial')) || null;
        return configInicial(estado, sugerido?.id || '');
    });
    const [salvando, setSalvando] = useState(false);
    const muda = (parcial) => setCfg((c) => ({ ...c, ...parcial }));

    const escolhidos = tipos.filter((t) => cfg.tipos.includes(t.id));
    const fases = useMemo(() => {
        const vistas = new Map();
        for (const t of escolhidos) for (const f of (estado.ritos || []).find((r) => r.id === t.rito_id)?.fases || []) if (!vistas.has(f.id)) vistas.set(f.id, f);
        return [...vistas.values()];
    }, [escolhidos, estado.ritos]);
    const campos = useMemo(() => {
        const vistos = new Map();
        for (const t of escolhidos) for (const c of t.formulario?.campos || []) if (!vistos.has(c.id)) vistos.set(c.id, c);
        return [...vistos.values()];
    }, [escolhidos]);
    const camposData = campos.filter((c) => c.tipo === 'data');
    const etiquetaveis = campos.filter((c) => ETIQUETAVEIS.includes(c.tipo));
    const semRito = !tipoDoModelo(estado.tipos) && !cfg.tipos.length;
    const semColuna = fases.filter((f) => !cfg.colunas.some((c) => c.fases.includes(f.id)));

    const alternarTipo = (id) => {
        const novos = cfg.tipos.includes(id) ? cfg.tipos.filter((x) => x !== id) : [...cfg.tipos, id];
        // Primeiro tipo escolhido sem colunas: já propõe as do rito dele.
        if (!cfg.colunas.length && novos.length === 1) setCfg({ ...configInicial(estado, novos[0]), ativo: cfg.ativo, modo: cfg.modo });
        else muda({ tipos: novos });
    };
    const mudaColuna = (i, parcial) => muda({ colunas: cfg.colunas.map((c, j) => (j === i ? { ...c, ...parcial } : c)) });
    const moveColuna = (i, d) => {
        const l = [...cfg.colunas]; const [x] = l.splice(i, 1); l.splice(i + d, 0, x); muda({ colunas: l });
    };
    const faseNaColuna = (i, faseId, marcar) => muda({
        // Uma fase fica numa coluna só: marcar aqui tira das outras.
        colunas: cfg.colunas.map((c, j) => ({ ...c, fases: j === i ? (marcar ? [...c.fases, faseId] : c.fases.filter((f) => f !== faseId)) : (marcar ? c.fases.filter((f) => f !== faseId) : c.fases) })),
    });
    const novaColuna = () => muda({ colunas: [...cfg.colunas, { id: `c${Date.now().toString(36)}`, nome: 'Nova coluna', cor: COR_NEUTRA, fases: [] }] });
    const refazerColunas = () => {
        const rito = (estado.ritos || []).find((r) => r.id === escolhidos[0]?.rito_id);
        muda({ colunas: colunasParaRito(rito) });
    };
    const mudaEtiqueta = (i, parcial) => muda({ etiquetas: cfg.etiquetas.map((e, j) => (j === i ? { ...e, ...parcial } : e)) });
    const opcoesDe = (campoId) => {
        const c = campos.find((x) => x.id === campoId);
        if (!c) return [];
        return c.tipo === 'sim_nao' ? [['sim', 'Sim'], ['nao', 'Não']] : (c.opcoes || []).map((o) => [o, o]);
    };
    const mudaFaixa = (i, parcial) => muda({ prazo_cores: { ...cfg.prazo_cores, faixas: cfg.prazo_cores.faixas.map((f, j) => (j === i ? { ...f, ...parcial } : f)) } });
    const [alertasTexto, setAlertasTexto] = useState(cfg.alertas.dias.join(', '));

    const salvar = async () => {
        setSalvando(true);
        try {
            const dias = [...new Set(alertasTexto.split(/[,;\s]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n <= 365))];
            const r = await secConfig(orgId, 'salvarFluxoRecursal', { config: { ...cfg, alertas: { dias } } });
            toast.success(r?.pagina_pe_ligada ? 'Fluxo Recursal salvo. A página Processo Eletrônico voltou à navegação, com os casos nas listas.' : 'Fluxo Recursal salvo');
        } catch (e) {
            toast.error(e?.message || 'Não foi possível salvar');
        } finally { setSalvando(false); }
    };

    return (
        <div className="space-y-4">
            <Secao titulo="Ligar e modo" descricao="Cada caso é um processo eletrônico do tipo escolhido: anda pelo rito, tem timeline e gera o PDF dos autos, inteiro ou em parte.">
                <label className="flex items-center gap-3 text-sm">
                    <Switch checked={cfg.ativo} onCheckedChange={(v) => muda({ ativo: v })} aria-label="Fluxo Recursal ligado" />
                    {cfg.ativo ? 'Ligado: as abas aparecem para a equipe' : 'Desligado: as abas não aparecem'}
                </label>
                <fieldset className="space-y-2">
                    <legend className="text-sm font-medium">Por onde os casos andam</legend>
                    {MODOS.map(([v, rot, desc]) => (
                        <label key={v} className="flex items-start gap-2 text-sm">
                            <input type="radio" name="fr-modo" className="mt-1" checked={cfg.modo === v} onChange={() => muda({ modo: v })} />
                            <span><span className="font-medium">{rot}.</span> {desc}</span>
                        </label>
                    ))}
                    {!paginaPEVisivel(organization) && (
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                            A página Processo Eletrônico está escondida em Páginas e módulos, então os casos andam só pelo painel. Escolher &quot;Também no Processo Eletrônico&quot; e salvar mostra a página de novo, já com os casos nas listas.
                        </p>
                    )}
                </fieldset>
                <label className="flex items-center gap-3 text-sm">
                    <Switch checked={cfg.documentos} onCheckedChange={(v) => muda({ documentos: v })} aria-label="Documentos e minutas" />
                    {cfg.documentos ? 'Os casos têm documentos e minutas (redigir, anexar, aprovar e assinar)' : 'Sem documentos e minutas nos casos (a timeline e o PDF continuam)'}
                </label>
            </Secao>

            <Secao titulo="Tipo de processo" descricao="Os casos do Fluxo Recursal são os processos destes tipos. O rito do tipo define as etapas.">
                {!tipos.length && <p className="text-sm">Nenhum tipo de processo ativo.</p>}
                <div className="flex flex-wrap gap-x-5 gap-y-1">
                    {tipos.map((t) => (
                        <label key={t.id} className="flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={cfg.tipos.includes(t.id)} onChange={() => alternarTipo(t.id)} /> {t.nome}
                        </label>
                    ))}
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                    Ainda não tem o rito? Em <Link className="underline" to={linkRitos}>Processo Eletrônico, Ritos</Link>, use "Começar pela biblioteca" e escolha
                    {' '}<strong>Fluxo Recursal</strong> (Ministério Público do RS): ele cria as unidades, o rito e o tipo com os dados do caso. Depois volte aqui.
                    {semRito && ' Ou implante e ligue de uma vez:'}
                </p>
                {semRito && <BotaoLigarComRito organization={organization} />}
            </Secao>

            <Secao titulo="Colunas do painel" descricao="Cada coluna junta uma ou mais etapas do rito. Arrastar um cartão para outra coluna movimenta o caso pelo rito, se a etapa de destino for permitida a partir de onde ele está.">
                <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" className="gap-1" onClick={novaColuna} disabled={cfg.colunas.length >= MAX_COLUNAS}><Plus className="w-4 h-4" aria-hidden /> Coluna</Button>
                    <Button size="sm" variant="outline" className="gap-1" onClick={refazerColunas} disabled={!escolhidos.length}><RotateCcw className="w-4 h-4" aria-hidden /> Refazer a partir do rito</Button>
                </div>
                {semColuna.length > 0 && (
                    <p className="text-sm text-amber-800 dark:text-amber-200">Etapas sem coluna (os casos nelas aparecem em "Sem coluna"): {semColuna.map((f) => f.nome).join(', ')}.</p>
                )}
                <ol className="space-y-2">
                    {cfg.colunas.map((c, i) => (
                        <li key={c.id} style={temaDaColuna(c.cor)} className="rounded-lg border border-[var(--fr-borda)] bg-[var(--fr-fundo)] dark:border-[var(--fr-borda-escuro)] dark:bg-[var(--fr-fundo-escuro)] p-3 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                                <Input value={c.nome} maxLength={60} onChange={(e) => mudaColuna(i, { nome: e.target.value })} className="w-60" aria-label={`Nome da coluna ${i + 1}`} />
                                <CampoCor valor={c.cor} onChange={(v) => mudaColuna(i, { cor: v })} rotulo={`Cor da coluna ${c.nome}`} />
                                <span className="ml-auto flex gap-1">
                                    <Button size="icon" variant="ghost" disabled={i === 0} onClick={() => moveColuna(i, -1)} aria-label={`Subir ${c.nome}`}><ArrowUp className="w-4 h-4" /></Button>
                                    <Button size="icon" variant="ghost" disabled={i === cfg.colunas.length - 1} onClick={() => moveColuna(i, 1)} aria-label={`Descer ${c.nome}`}><ArrowDown className="w-4 h-4" /></Button>
                                    <Button size="icon" variant="ghost" onClick={() => muda({ colunas: cfg.colunas.filter((_, j) => j !== i) })} aria-label={`Remover ${c.nome}`}><Trash2 className="w-4 h-4" /></Button>
                                </span>
                            </div>
                            <div className="flex flex-wrap gap-x-4 gap-y-1">
                                {fases.map((f) => (
                                    <label key={f.id} className="flex items-center gap-1.5 text-sm text-[var(--fr-texto)] dark:text-[var(--fr-texto-escuro)]">
                                        <input type="checkbox" checked={c.fases.includes(f.id)} onChange={(e) => faseNaColuna(i, f.id, e.target.checked)} /> {f.nome}
                                    </label>
                                ))}
                            </div>
                        </li>
                    ))}
                </ol>
            </Secao>

            <Secao titulo="Cartão e prazo" descricao={`O que o cartão mostra (até ${MAX_CAMPOS_CARTAO} dados) e qual data é o prazo do caso.`}>
                <div className="flex flex-wrap gap-x-5 gap-y-1">
                    {campos.filter((c) => c.tipo !== 'texto_longo').map((c) => (
                        <label key={c.id} className="flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={cfg.cartao.campos.includes(c.id)}
                                disabled={!cfg.cartao.campos.includes(c.id) && cfg.cartao.campos.length >= MAX_CAMPOS_CARTAO}
                                onChange={(e) => muda({ cartao: { ...cfg.cartao, campos: e.target.checked ? [...cfg.cartao.campos, c.id] : cfg.cartao.campos.filter((x) => x !== c.id) } })} /> {c.rotulo}
                        </label>
                    ))}
                </div>
                <label className="flex flex-wrap items-center gap-2 text-sm">Prazo do caso
                    <select className={sel} value={cfg.cartao.prazo} onChange={(e) => muda({ cartao: { ...cfg.cartao, prazo: e.target.value } })}>
                        <option value="">Próximo prazo do rito</option>
                        {camposData.map((c) => <option key={c.id} value={c.id}>{c.rotulo}</option>)}
                    </select>
                </label>
                <div className="space-y-2">
                    <p className="text-sm font-medium">Cores do prazo</p>
                    <div className="flex flex-wrap items-center gap-3 text-sm">
                        <span className="flex items-center gap-2">Vencido <CampoCor valor={cfg.prazo_cores.vencido} onChange={(v) => muda({ prazo_cores: { ...cfg.prazo_cores, vencido: v } })} rotulo="Cor do prazo vencido" /></span>
                        {cfg.prazo_cores.faixas.map((f, i) => (
                            <span key={i} className="flex items-center gap-2">
                                Até <Input type="number" min={0} max={365} value={f.dias} onChange={(e) => mudaFaixa(i, { dias: Number(e.target.value) })} className="w-20" aria-label={`Dias da faixa ${i + 1}`} /> dias
                                <CampoCor valor={f.cor} onChange={(v) => mudaFaixa(i, { cor: v })} rotulo={`Cor da faixa ${i + 1}`} />
                                <Button size="icon" variant="ghost" onClick={() => muda({ prazo_cores: { ...cfg.prazo_cores, faixas: cfg.prazo_cores.faixas.filter((_, j) => j !== i) } })} aria-label={`Remover faixa ${i + 1}`}><Trash2 className="w-4 h-4" /></Button>
                            </span>
                        ))}
                        <Button size="sm" variant="outline" className="gap-1" disabled={cfg.prazo_cores.faixas.length >= MAX_FAIXAS}
                            onClick={() => muda({ prazo_cores: { ...cfg.prazo_cores, faixas: [...cfg.prazo_cores.faixas, { dias: 15, cor: PRAZO_PADRAO.faixas[1].cor }] } })}><Plus className="w-4 h-4" aria-hidden /> Faixa</Button>
                    </div>
                </div>
                <label className="flex flex-wrap items-center gap-2 text-sm">
                    Avisar a equipe quando faltarem
                    <Input value={alertasTexto} onChange={(e) => setAlertasTexto(e.target.value)} className="w-32" aria-label="Dias de aviso, separados por vírgula" />
                    dias (e no dia do vencimento). Vale para o prazo escolhido acima; o aviso vai pelo sino e por e-mail, conforme a preferência de cada pessoa.
                </label>
            </Secao>

            <Secao titulo="Etiquetas" descricao="Selos coloridos no cartão e na planilha quando um dado do caso tem o valor escolhido (réu preso, intimado…). Também servem de filtro.">
                <ul className="space-y-2">
                    {cfg.etiquetas.map((e, i) => (
                        <li key={i} className="flex flex-wrap items-center gap-2">
                            <select className={sel} value={e.campo} onChange={(ev) => mudaEtiqueta(i, { campo: ev.target.value, valor: opcoesDe(ev.target.value)[0]?.[0] || '' })} aria-label="Dado do caso">
                                {!etiquetaveis.some((c) => c.id === e.campo) && <option value={e.campo}>{e.campo}</option>}
                                {etiquetaveis.map((c) => <option key={c.id} value={c.id}>{c.rotulo}</option>)}
                            </select>
                            <span className="text-sm">é</span>
                            <select className={sel} value={e.valor} onChange={(ev) => mudaEtiqueta(i, { valor: ev.target.value })} aria-label="Valor">
                                {!opcoesDe(e.campo).some(([v]) => v === e.valor) && <option value={e.valor}>{e.valor}</option>}
                                {opcoesDe(e.campo).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
                            </select>
                            <Input value={e.rotulo} maxLength={30} onChange={(ev) => mudaEtiqueta(i, { rotulo: ev.target.value })} className="w-40" aria-label="Texto da etiqueta" />
                            <CampoCor valor={e.cor} onChange={(v) => mudaEtiqueta(i, { cor: v })} rotulo={`Cor da etiqueta ${e.rotulo}`} />
                            <Etiqueta e={e} />
                            <Button size="icon" variant="ghost" onClick={() => muda({ etiquetas: cfg.etiquetas.filter((_, j) => j !== i) })} aria-label={`Remover etiqueta ${e.rotulo}`}><Trash2 className="w-4 h-4" /></Button>
                        </li>
                    ))}
                </ul>
                <Button size="sm" variant="outline" className="gap-1" disabled={!etiquetaveis.length || cfg.etiquetas.length >= MAX_ETIQUETAS}
                    onClick={() => { const c = etiquetaveis[0]; const v = opcoesDe(c.id)[0]?.[0] || ''; muda({ etiquetas: [...cfg.etiquetas, { campo: c.id, valor: v, rotulo: v === 'sim' ? c.rotulo : v, cor: COR_NEUTRA }] }); }}>
                    <Plus className="w-4 h-4" aria-hidden /> Etiqueta
                </Button>
            </Secao>

            <div className="flex justify-end">
                <Button onClick={salvar} disabled={salvando}>{salvando && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Salvar</Button>
            </div>
        </div>
    );
}
