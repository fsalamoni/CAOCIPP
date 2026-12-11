import React, { useState } from 'react';
import { toast } from 'sonner';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { labApoio } from '@/services/laboratorioService';

/**
 * Análise preliminar, rodada 2 (docs/ANALISE_PRELIMINAR.md, seção 12): os agentes do motor, a peça de cada módulo e as
 * lições do órgão. Parte da tela de configuração (ConfigApoio), só no órgão concedido. O servidor confere tudo.
 */

const PAPEL = { orquestrador: 'modelo do orquestrador', pesquisador: 'modelo do pesquisador', redator: 'modelo do redator', critico: 'modelo do crítico' };
const NOME_OP = { incluir: 'Incluir', trocar: 'Trocar', tirar: 'Tirar' };

const Secao = ({ titulo, children, descricao }) => (
    <fieldset className="space-y-2 rounded-lg border p-4 dark:border-slate-800">
        <legend className="px-1 font-semibold text-slate-900 dark:text-slate-100">{titulo}</legend>
        {descricao && <p className="text-sm text-slate-600 dark:text-slate-300">{descricao}</p>}
        {children}
    </fieldset>
);

/** Regras de checagem do órgão, uma por linha: "deve ter: termo" ou "não pode ter: termo". */
const regrasParaTexto = (l) => (l || []).map((r) => `${r.tipo === 'nao_pode_ter' ? 'não pode ter' : 'deve ter'}: ${r.texto}`).join('\n');
const textoParaRegras = (t) => String(t || '').split('\n').map((x) => {
    const m = /^\s*(deve ter|n[ãa]o pode ter)\s*:\s*(.+)$/i.exec(x);
    return m ? { tipo: /^n/i.test(m[1]) ? 'nao_pode_ter' : 'deve_ter', texto: m[2].trim(), motivo: 'regra do órgão' } : null;
}).filter(Boolean);

/** Como no servidor (aplicarOperacoes): trocas e retiradas pelos números originais, depois as inclusões. */
const aplicar = (base, ops) => {
    const l = [...base];
    ops.forEach((o) => { if (o.op === 'trocar') l[o.indice - 1] = o.texto; if (o.op === 'tirar') l[o.indice - 1] = null; });
    return [...l.filter((x) => x !== null), ...ops.filter((o) => o.op === 'incluir').map((o) => o.texto)];
};

export default function MotorApoio({ orgId, d, motor, onChange }) {
    const [propondo, setPropondo] = useState(false);
    /** Propostas do aprendiz em revisão: { base, operacoes, aceitas: Set(índices) }. */
    const [proposta, setProposta] = useState(null);
    const [regrasTexto, setRegrasTexto] = useState(() => Object.fromEntries(d.pecas.map((p) => [p.modulo, regrasParaTexto(motor.pecas?.[p.modulo]?.checagem)])));
    const lim = d.limites_motor;

    const ajuste = (id) => motor.agentes?.[id] || { instrucoes: '', temperatura: null };
    const setAgente = (id, patch) => onChange({ ...motor, agentes: { ...motor.agentes, [id]: { ...ajuste(id), ...patch } } });
    const setPeca = (m, patch) => onChange({ ...motor, pecas: { ...motor.pecas, [m]: { estrutura: '', checagem: [], ...motor.pecas?.[m], ...patch } } });
    const setLicoes = (licoes) => onChange({ ...motor, licoes });

    const propor = async () => {
        setPropondo(true);
        try {
            const r = await labApoio(orgId, 'config_propor_licoes', { licoes: motor.licoes });
            if (!r.operacoes.length) { toast.message(`Li ${r.ensaios} ensaio(s) e não achei lição a propor.`); return; }
            setLicoes(r.licoes);
            setProposta({ base: r.licoes, operacoes: r.operacoes, aceitas: new Set(), ensaios: r.ensaios });
        } catch (e) { toast.error(e?.message || 'Não foi possível propor lições.'); } finally { setPropondo(false); }
    };
    const alternarProposta = (i) => {
        const aceitas = new Set(proposta.aceitas);
        if (aceitas.has(i)) aceitas.delete(i); else aceitas.add(i);
        setProposta({ ...proposta, aceitas });
        setLicoes(aplicar(proposta.base, proposta.operacoes.filter((_, k) => aceitas.has(k))));
    };

    return (
        <>
            <Secao titulo="Agentes do motor" descricao="Cada passo da análise que usa IA é um agente, com o modelo do papel escolhido em Painel Administrativo › Assistente. Você pode acrescentar instruções do órgão e mudar a temperatura (0 = mais fiel ao texto; 1 = mais livre). O formato da resposta e as regras de fonte e de citação de cada agente não mudam.">
                <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="apoio-reordenar" className="font-normal">
                        <span className="font-medium">Reordenar as candidatas antes das fichas.</span> Uma chamada barata lê só as capas e tira o registro sem relação com o caso, para não gastar uma ficha com ele.
                    </Label>
                    <Switch id="apoio-reordenar" checked={motor.reordenar !== false} onCheckedChange={(v) => onChange({ ...motor, reordenar: v })} />
                </div>
                <ul className="divide-y rounded-md border dark:divide-slate-800 dark:border-slate-800">
                    {d.agentes.map((a) => {
                        const x = ajuste(a.id);
                        const ajustado = !!x.instrucoes?.trim() || (x.temperatura !== null && x.temperatura !== '' && x.temperatura !== undefined);
                        return (
                            <li key={a.id}>
                                <details className="group px-3 py-2">
                                    <summary className="flex cursor-pointer flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                                        <span className="font-medium text-slate-900 dark:text-slate-100">{a.nome}</span>
                                        <span className="text-xs text-slate-500 dark:text-slate-400">{PAPEL[a.papel]} · temperatura {ajustado && x.temperatura !== null && x.temperatura !== '' ? x.temperatura : a.temperatura}</span>
                                        {ajustado && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-900 dark:bg-sky-950 dark:text-sky-200">ajustado pelo órgão</span>}
                                    </summary>
                                    <div className="mt-2 space-y-2">
                                        <p className="text-sm text-slate-600 dark:text-slate-300">{a.descricao}</p>
                                        <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
                                            <div className="space-y-1">
                                                <Label htmlFor={`apoio-ag-t-${a.id}`}>Temperatura</Label>
                                                <Input id={`apoio-ag-t-${a.id}`} type="number" min={0} max={1} step={0.1} placeholder={`padrão: ${a.temperatura}`}
                                                    value={x.temperatura ?? ''} onChange={(e) => setAgente(a.id, { temperatura: e.target.value === '' ? null : e.target.value })} />
                                            </div>
                                            <div className="space-y-1">
                                                <Label htmlFor={`apoio-ag-i-${a.id}`}>Instruções do órgão para este agente</Label>
                                                <Textarea id={`apoio-ag-i-${a.id}`} rows={3} maxLength={lim.instrucoes} value={x.instrucoes || ''}
                                                    onChange={(e) => setAgente(a.id, { instrucoes: e.target.value })} placeholder="Opcional. Ex.: dê preferência a pareceres do Conselho Superior." />
                                                <p className="text-xs text-slate-500 dark:text-slate-400">{(x.instrucoes || '').length} de {lim.instrucoes} caracteres.</p>
                                            </div>
                                        </div>
                                    </div>
                                </details>
                            </li>
                        );
                    })}
                </ul>
            </Secao>

            <Secao titulo="A peça de cada módulo" descricao="A estrutura que o redator segue e a checagem sem IA feita na minuta pronta (custo zero). Em branco, vale a estrutura padrão, a do método do parecerista: só o conteúdo e a análise do caso, sem cabeçalho, ementa, fecho nem assinatura.">
                {d.pecas.filter((p) => d.modulos.find((m) => m.id === p.modulo)?.liberado).map((p) => {
                    const nomeModulo = d.modulos.find((m) => m.id === p.modulo)?.nome;
                    return (
                        <div key={p.modulo} className="space-y-1 border-t pt-2 first:border-0 first:pt-0 dark:border-slate-800">
                            <Label htmlFor={`apoio-peca-${p.modulo}`}>{nomeModulo}: {p.nome}</Label>
                            <Textarea id={`apoio-peca-${p.modulo}`} rows={3} maxLength={lim.estrutura} value={motor.pecas?.[p.modulo]?.estrutura || ''}
                                onChange={(e) => setPeca(p.modulo, { estrutura: e.target.value })} placeholder={`Padrão: ${p.estrutura}`} />
                            <details className="text-sm">
                                <summary className="cursor-pointer text-slate-700 dark:text-slate-300">Checagem da peça ({p.checagem.length} regra(s) padrão{(motor.pecas?.[p.modulo]?.checagem || []).length ? ` e ${(motor.pecas[p.modulo].checagem).length} do órgão` : ''})</summary>
                                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-slate-600 dark:text-slate-300">
                                    {p.checagem.map((r, i) => <li key={i}>{r.tipo === 'nao_pode_ter' ? 'Não pode ter' : 'Deve ter'}: {r.texto.split('|').join(' ou ')}{r.motivo ? ` (${r.motivo})` : ''}</li>)}
                                </ul>
                                <Label htmlFor={`apoio-regras-${p.modulo}`} className="mt-2 block">Regras do órgão (uma por linha)</Label>
                                <Textarea id={`apoio-regras-${p.modulo}`} rows={2} value={regrasTexto[p.modulo] || ''} placeholder={'deve ter: opina-se\nnão pode ter: salvo melhor juízo'}
                                    onChange={(e) => { setRegrasTexto({ ...regrasTexto, [p.modulo]: e.target.value }); setPeca(p.modulo, { checagem: textoParaRegras(e.target.value) }); }} />
                                <p className="text-xs text-slate-500 dark:text-slate-400">Comece cada linha por "deve ter:" ou "não pode ter:". Vários termos separados por | valem como "um ou outro". A falha vira aviso na aba Conferência; não bloqueia.</p>
                            </details>
                        </div>
                    );
                })}
            </Secao>

            <Secao titulo="Lições do órgão" descricao="A memória da função: frases curtas que o redator e o analista seguem em toda análise. Escreva as suas ou peça uma proposta a partir dos ensaios (o que o juiz apontou ao comparar as minutas com os pareceres aprovados). Nada entra sem você aceitar e salvar.">
                {(motor.licoes || []).length === 0 && !proposta && <p className="text-sm text-slate-500 dark:text-slate-400">Nenhuma lição ainda.</p>}
                <ol className="space-y-1.5">
                    {(motor.licoes || []).map((l, i) => (
                        <li key={i} className="flex items-center gap-2">
                            <span className="w-5 shrink-0 text-right text-sm text-slate-500 dark:text-slate-400">{i + 1}.</span>
                            <Input aria-label={`Lição ${i + 1}`} value={l} maxLength={lim.licao} disabled={!!proposta}
                                onChange={(e) => setLicoes(motor.licoes.map((x, k) => (k === i ? e.target.value : x)))} />
                            <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label={`Tirar a lição ${i + 1}`} disabled={!!proposta}
                                onClick={() => setLicoes(motor.licoes.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" aria-hidden /></Button>
                        </li>
                    ))}
                </ol>
                {proposta && (
                    <div className="space-y-2 rounded-md border border-sky-200 bg-sky-50 p-3 dark:border-sky-900 dark:bg-sky-950/40" role="region" aria-label="Lições propostas">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Propostas a partir de {proposta.ensaios} ensaio(s). Marque as que aceita; a lista acima mostra como fica.</p>
                        <ul className="space-y-1.5">
                            {proposta.operacoes.map((o, i) => (
                                <li key={i} className="flex items-start gap-2 text-sm">
                                    <Switch id={`apoio-prop-${i}`} checked={proposta.aceitas.has(i)} onCheckedChange={() => alternarProposta(i)} className="mt-0.5" />
                                    <Label htmlFor={`apoio-prop-${i}`} className="font-normal leading-snug">
                                        <span className="font-medium">{NOME_OP[o.op]}{o.indice ? ` a lição ${o.indice}` : ''}{o.texto ? ':' : ''}</span> {o.texto}
                                        {o.op !== 'incluir' && <span className="block text-xs text-slate-600 dark:text-slate-400">Hoje: {proposta.base[o.indice - 1]}</span>}
                                        {o.motivo && <span className="block text-xs text-slate-600 dark:text-slate-400">Motivo: {o.motivo}</span>}
                                    </Label>
                                </li>
                            ))}
                        </ul>
                        <Button size="sm" variant="outline" onClick={() => setProposta(null)}>Concluir a revisão</Button>
                        <p className="text-xs text-slate-600 dark:text-slate-400">Depois de concluir, clique em Salvar no fim da página.</p>
                    </div>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                    <Button size="sm" variant="outline" disabled={!!proposta || (motor.licoes || []).length >= lim.licoes} onClick={() => setLicoes([...(motor.licoes || []), ''])}>
                        <Plus className="mr-1 h-4 w-4" aria-hidden />Escrever uma lição
                    </Button>
                    <Button size="sm" variant="outline" disabled={propondo || !!proposta} onClick={propor}>
                        {propondo && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}Propor lições a partir dos ensaios
                    </Button>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Até {lim.licoes} lições de {lim.licao} caracteres. "Propor" usa o modelo do crítico (ou o do orquestrador), lê só as notas e os problemas dos ensaios e conta no teto do mês.</p>
            </Secao>
        </>
    );
}
