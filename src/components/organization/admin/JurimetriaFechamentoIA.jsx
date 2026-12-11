import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { labConfig } from '@/services/laboratorioService';
import { TAREFAS } from '@/lib/labModelos';
import { BarraSalvar } from '@/components/laboratorio/comum';
import { SeletorModelo, TipoIndicado } from '@/components/laboratorio/EscolhaModelo';

/** Campos da leitura do fim do mês em que a IA pode sugerir (mesma ordem da tela da Jurimetria). */
const CAMPOS_IA = [
    ['realizacao', 'Realização'],
    ['resultado', 'Resultado'],
    ['promotor', 'Promotor(a)'],
    ['horario', 'Término'],
    ['tipo', 'Matéria'],
];

const chave = (e) => (e ? `${e.provedor}::${e.modelo}` : '');
const escolha = (s) => (s ? { provedor: s.split('::')[0], modelo: s.split('::').slice(1).join('::') } : null);

/**
 * Painel Administrativo › Jurimetria › Fechamento do mês › Sugestão por IA (docs/AUTOMACOES_TRIBUNAL.md).
 * Salva à parte da configuração da Jurimetria (labConfig/{org}.tribunal_ia, function laboratorioConfig). A IA só sugere valor para campo
 * que a leitura deixou "a conferir", a partir dos trechos já lidos, pseudonimizados e como dado sensível.
 * A sugestão aparece ao lado do campo; quem confere decide se usa.
 */
export default function JurimetriaFechamentoIA({ organization }) {
    const qc = useQueryClient();
    const chaveQ = ['lab-tribunal-ia', organization.id];
    const q = useQuery({ queryKey: chaveQ, queryFn: () => labConfig(organization.id, 'tribunal_ia'), retry: false });
    const [form, setForm] = useState(null);
    const [salvando, setSalvando] = useState(false);
    if (q.isLoading) return <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</div>;
    if (q.isError) return <ErroQuery q={q} />;
    const f = q.data.config.jurimetria_fechamento;
    const modelos = q.data.modelos || [];
    const v = form || { ativo: f.ativo, m0: chave(f.modelos[0]), m1: chave(f.modelos[1]), m2: chave(f.modelos[2]), campos: f.campos };
    const set = (k, x) => setForm({ ...v, [k]: x });
    const escolhidos = [v.m0, v.m1, v.m2].map(escolha).filter(Boolean);
    const salvar = async () => {
        setSalvando(true);
        try {
            await labConfig(organization.id, 'tribunal_ia_salvar', {
                tribunal_ia: { jurimetria_fechamento: { ativo: !!v.ativo, modelos: escolhidos, campos: v.campos } },
            });
            setForm(null);
            await qc.invalidateQueries({ queryKey: chaveQ });
            toast.success('Sugestão por IA salva.');
        } catch (e) { toast.error(e?.message || 'Não foi possível salvar'); } finally { setSalvando(false); }
    };
    const marcar = (c, x) => set('campos', x ? CAMPOS_IA.map(([k]) => k).filter((k) => k === c || v.campos.includes(k)) : v.campos.filter((k) => k !== c));
    return (
        <div className="space-y-4">
            <Alert>
                <AlertDescription className="text-sm">
                    A leitura do fim do mês é feita no computador de quem a inicia, pelo Conector de PC ou pela
                    extensão do navegador, sem IA. Aqui você escolhe se a IA pode <strong>sugerir</strong> um valor para os campos que a
                    leitura deixou “a conferir”. Ela recebe só os trechos curtos já lidos, com os nomes trocados por marcas, e como dado
                    sensível (só provedores com residência permitida). A sugestão nunca entra sozinha: quem confere vê o motivo e decide se
                    usa. O custo sai do orçamento do órgão, em nome de quem pediu. Esta parte tem o próprio botão Salvar.
                </AlertDescription>
            </Alert>
            {!modelos.length && <Alert><AlertDescription>Nenhum modelo de texto no catálogo do órgão. Configure em Painel Administrativo › Inteligência artificial (Provedores e chaves e Modelos).</AlertDescription></Alert>}
            <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                <h4 className="font-semibold text-slate-900 dark:text-white">Sugestão por IA</h4>
                <label className="flex items-start gap-3 text-sm text-slate-900 dark:text-white">
                    <Switch checked={!!v.ativo} onCheckedChange={(x) => set('ativo', x)} aria-label="Sugestão por IA no fim do mês" disabled={!modelos.length} />
                    <span>Sugestão por IA nos campos “a conferir”<span className="block text-xs text-slate-500 dark:text-slate-400">Desligada, a conferência segue só com o que a leitura achou. Pede ao menos um modelo.</span></span>
                </label>
                <div className="space-y-1">
                    <label htmlFor="trib-m0" className="block text-sm font-medium text-slate-900 dark:text-white">Modelo</label>
                    <TipoIndicado tarefa={TAREFAS.fechamento} />
                    <SeletorModelo id="trib-m0" rotulo="Modelo da sugestão" modelos={modelos} tarefa={TAREFAS.fechamento} valor={v.m0} onChange={(x) => set('m0', x)} vazio="Nenhum (sem sugestão)" />
                    {v.m0 && (
                        <div data-reservas="tribunal" className="mt-2 space-y-1 border-l-2 border-slate-200 pl-3 dark:border-slate-700">
                            <p className="text-xs text-slate-600 dark:text-slate-300">Reservas (opcional): entram, nesta ordem, se o modelo acima falhar. De preferência, de outro provedor.</p>
                            <div className="grid gap-2 md:grid-cols-2">
                                {[1, 2].map((i) => (
                                    <SeletorModelo key={i} id={`trib-m${i}`} rotulo={`Sugestão: reserva ${i}`} modelos={modelos} tarefa={TAREFAS.fechamento} valor={v[`m${i}`]} onChange={(x) => set(`m${i}`, x)} vazio={`Sem reserva ${i}`} />
                                ))}
                            </div>
                        </div>
                    )}
                </div>
                <fieldset className="space-y-2">
                    <legend className="text-sm font-medium text-slate-900 dark:text-white">Campos em que a IA pode sugerir</legend>
                    <div className="flex flex-wrap gap-4">
                        {CAMPOS_IA.map(([c, r]) => (
                            <label key={c} className="flex items-center gap-2 text-sm text-slate-900 dark:text-white">
                                <Checkbox checked={v.campos.includes(c)} onCheckedChange={(x) => marcar(c, x === true)} aria-label={r} /> {r}
                            </label>
                        ))}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Realização, resultado e matéria só aceitam valores das listas do órgão; término, só no formato 18h45. Resposta fora disso é descartada.</p>
                </fieldset>
            </section>
            {v.ativo && !escolhidos.length && <Alert><AlertDescription>Escolha um modelo para ligar a sugestão.</AlertDescription></Alert>}
            <BarraSalvar sujo={!!form}><Button disabled={!form || salvando || (v.ativo && !escolhidos.length)} onClick={salvar}>{salvando && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Salvar</Button></BarraSalvar>
        </div>
    );
}
