// B2: qualidade contínua do assistente (docs/LABORATORIO.md 6.22). Só quem configura o Laboratório.
import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { labConversa } from '@/services/laboratorioService';
import { brl } from './Automacao';
import { BarraSalvar } from './comum';

const CAIXA = 'space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900';
const ROT = 'block text-sm font-medium text-slate-900 dark:text-white';
const AJUDA = 'text-xs text-slate-600 dark:text-slate-300';
const data = (d) => d.split('-').reverse().join('/');
const CAMPOS = [
    ['amostra_pct', 'Parte das respostas julgadas (%)', 1, 100],
    ['max_noite', 'Máximo de respostas julgadas por noite', 1, 50],
    ['alerta_nota', 'Avisar quando a nota média da semana ficar abaixo de', 0, 10],
    ['alerta_conferencia_pct', 'Avisar quando as frases com fonte a conferir passarem de (%)', 0, 100],
];

export function ConfigQualidade({ organization }) {
    const orgId = organization.id;
    const qc = useQueryClient();
    const q = useQuery({ queryKey: ['lab-qualidade', orgId], queryFn: () => labConversa(orgId, 'qual_obter'), retry: false });
    const [v, setV] = useState(null);
    const [dia, setDia] = useState('');
    const [ocupado, setOcupado] = useState('');
    useEffect(() => { if (q.data) { setV(q.data.config); setDia((x) => x || q.data.ontem); } }, [q.data]);

    if (q.isLoading || (!v && !q.isError)) return <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</div>;
    if (q.isError) return <ErroQuery q={q} />;
    const d = q.data;
    const mudou = JSON.stringify(v) !== JSON.stringify(d.config);

    const salvar = async () => {
        setOcupado('salvar');
        try {
            await labConversa(orgId, 'qual_salvar', { config: v });
            toast.success(v.ligada ? 'Qualidade contínua ligada. A rotina julga o dia anterior às 3h30, em seu nome.' : 'Configuração salva.');
            qc.invalidateQueries({ queryKey: ['lab-qualidade', orgId] });
        } catch (err) { toast.error(err?.message || 'Não foi possível salvar.'); } finally { setOcupado(''); }
    };
    const rodar = async () => {
        setOcupado('rodar');
        try {
            const r = await labConversa(orgId, 'qual_rodar', { dia });
            toast.success(`${data(r.dia.dia)}: ${r.dia.julgadas} de ${r.dia.respostas} resposta(s) julgada(s), ${brl(r.dia.custo_brl)}.${r.dia.parou ? ` Parou: ${r.dia.parou}` : ''}`);
            qc.invalidateQueries({ queryKey: ['lab-qualidade', orgId] });
        } catch (err) { toast.error(err?.message || 'Não foi possível julgar.'); } finally { setOcupado(''); }
    };

    return (
        <div className="space-y-4">
            {!!d.alerta.length && (
                <Alert variant="destructive" id="qual-alerta">
                    <AlertTriangle className="h-4 w-4" aria-hidden />
                    <AlertDescription>Esta semana: {d.alerta.join('; ')}. Veja as piores respostas abaixo e ajuste as instruções ou os modelos (aba Avaliação).</AlertDescription>
                </Alert>
            )}
            <section aria-labelledby="qual-cfg" className={CAIXA}>
                <h3 id="qual-cfg" className="text-base font-semibold text-slate-900 dark:text-white">Qualidade contínua</h3>
                <p className={AJUDA}>
                    Toda noite, uma amostra das respostas do dia anterior é julgada pelo modelo do crítico (aba Assistente; sem ele, o do orquestrador):
                    fidelidade às fontes, completude e clareza, nota de 0 a 10. Junto vêm a conferência das citações e as marcações de útil. Usa o orçamento do órgão
                    e a rotina chama a IA em nome de quem ligou. Não guarda o texto das respostas, só a nota e as observações.
                </p>
                <label className="flex items-start gap-2 text-sm text-slate-900 dark:text-white">
                    <Checkbox id="qual-ligada" checked={v.ligada} onCheckedChange={(x) => setV({ ...v, ligada: x === true })} />
                    <span>Julgar uma amostra toda noite, às 3h30{d.config.ligada && d.config.por ? <span className={`block ${AJUDA}`}>Ligada por {d.config.por}.</span> : null}</span>
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                    {CAMPOS.map(([k, rot, min, max]) => (
                        <label key={k} className={ROT}>{rot}
                            <Input id={`qual-${k}`} type="number" min={min} max={max} className="mt-1" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value === '' ? '' : Number(e.target.value) })} />
                        </label>
                    ))}
                </div>
                <BarraSalvar sujo={mudou}>
                    <Button id="qual-salvar" onClick={salvar} disabled={!mudou || !!ocupado} className="gap-1.5">{ocupado === 'salvar' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Salvar</Button>
                    <div className="ml-auto flex items-end gap-2">
                        <label className={ROT}>Dia
                            <Input id="qual-dia" type="date" value={dia} max={d.ontem} onChange={(e) => setDia(e.target.value)} className="mt-1 w-44" />
                        </label>
                        <Button id="qual-rodar" variant="outline" onClick={rodar} disabled={!dia || !!ocupado} className="gap-1.5">{ocupado === 'rodar' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Julgar agora</Button>
                    </div>
                </BarraSalvar>
            </section>

            <section aria-labelledby="qual-sem" className={CAIXA}>
                <h3 id="qual-sem" className="text-base font-semibold text-slate-900 dark:text-white">Por semana</h3>
                {d.semanas.length ? (
                    <div className="overflow-x-auto">
                        <table id="qual-semanas" className="w-full text-sm">
                            <thead><tr className="text-left text-slate-600 dark:text-slate-300"><th className="p-1">Semana de</th><th className="p-1">Respostas</th><th className="p-1">Julgadas</th><th className="p-1">Nota média</th><th className="p-1">Frases a conferir</th><th className="p-1">Úteis / não</th><th className="p-1">Custo</th></tr></thead>
                            <tbody>
                                {d.semanas.map((s) => (
                                    <tr key={s.semana} className="border-t border-slate-200 text-slate-900 dark:border-slate-700 dark:text-slate-100">
                                        <td className="p-1">{data(s.semana)}</td><td className="p-1">{s.respostas}</td><td className="p-1">{s.julgadas}</td>
                                        <td className="p-1">{s.nota_media ?? '—'}</td><td className="p-1">{s.pct_conferir === null ? '—' : `${s.pct_conferir}% de ${s.frases}`}</td>
                                        <td className="p-1">{s.uteis} / {s.nao_uteis}</td><td className="whitespace-nowrap p-1">{brl(s.custo_brl)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : <p className={AJUDA}>Nenhum dia julgado ainda. Ligue acima ou use "Julgar agora".</p>}
            </section>

            {d.dias.some((x) => x.piores?.length || x.parou) && (
                <section aria-labelledby="qual-dias" className={CAIXA}>
                    <h3 id="qual-dias" className="text-base font-semibold text-slate-900 dark:text-white">Dias recentes: notas mais baixas</h3>
                    <ul className="space-y-2 text-sm text-slate-900 dark:text-slate-100">
                        {d.dias.filter((x) => x.piores?.length || x.parou).map((x) => (
                            <li key={x.dia}>
                                <span className="font-medium">{data(x.dia)}</span>{x.parou ? <span className="text-amber-700 dark:text-amber-300"> · parou: {x.parou}</span> : null}
                                <ul className="ml-4 list-disc">
                                    {(x.piores || []).filter((j) => j.nota < 7).map((j) => <li key={j.turno}>nota {j.nota}{j.problemas.length ? `: ${j.problemas.join('; ')}` : ''}</li>)}
                                </ul>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </div>
    );
}
