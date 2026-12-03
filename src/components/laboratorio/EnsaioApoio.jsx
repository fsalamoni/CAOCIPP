import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FlaskConical, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { labApoio } from '@/services/laboratorioService';
import { NOME_STATUS } from './ResultadoApoio';

/**
 * Ensaio com consultas já respondidas (etapa 7; docs/ANALISE_PRELIMINAR.md, seção 9). Quem configura escolhe até 5
 * consultas com parecer aprovado no acervo; o assistente faz a análise sem ver esse parecer e o juiz compara.
 */
const MAX = 5;
const ATIVOS = ['na_fila', 'rodando'];
const reais = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const quando = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');

export default function EnsaioApoio({ orgId, ligado }) {
    const [escolhendo, setEscolhendo] = useState(false);
    const [marcadas, setMarcadas] = useState([]);
    const [filtro, setFiltro] = useState('');
    const [ocupado, setOcupado] = useState(false);
    const lista = useQuery({
        queryKey: ['lab-apoio-ensaio', orgId],
        queryFn: () => labApoio(orgId, 'ensaio_listar'),
        enabled: !!orgId && ligado,
        retry: false,
        refetchInterval: (q) => (q.state.data?.itens?.some((x) => ATIVOS.includes(x.status)) ? 5000 : false),
    });
    const candidatas = useQuery({
        queryKey: ['lab-apoio-ensaio-candidatas', orgId],
        queryFn: () => labApoio(orgId, 'ensaio_candidatos'),
        enabled: !!orgId && ligado && escolhendo,
        retry: false,
    });
    const visiveis = useMemo(() => {
        const t = filtro.trim().toLowerCase();
        return (candidatas.data?.itens || []).filter((x) => !t || `${x.numero} ${x.titulo}`.toLowerCase().includes(t)).slice(0, 50);
    }, [candidatas.data, filtro]);
    const notas = (lista.data?.itens || []).map((x) => x.resultado?.nota).filter((n) => typeof n === 'number');

    const alternar = (id) => setMarcadas((m) => (m.includes(id) ? m.filter((x) => x !== id) : m.length < MAX ? [...m, id] : m));
    const rodar = async () => {
        setOcupado(true);
        try {
            const { ids } = await labApoio(orgId, 'ensaio_iniciar', { registros: marcadas });
            ids.forEach((id) => labApoio(orgId, 'rodar', { id }).catch(() => undefined));
            toast.success(`Ensaio iniciado com ${ids.length} consulta(s). O resultado aparece abaixo.`);
            setMarcadas([]);
            setEscolhendo(false);
            lista.refetch();
        } catch (e) {
            toast.error(e?.message || 'Não foi possível iniciar o ensaio.');
        } finally { setOcupado(false); }
    };

    return (
        <section aria-labelledby="apoio-ensaio" className="space-y-3 rounded-lg border p-4 dark:border-slate-800">
            <div>
                <h3 id="apoio-ensaio" className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white"><FlaskConical className="h-4 w-4" aria-hidden />Ensaio com consultas já respondidas</h3>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                    Escolha até {MAX} consultas com parecer aprovado no acervo. O assistente faz a análise sem ver esse parecer, e um juiz
                    compara a minuta com o parecer real (nota de 0 a 10 e o que faltou). Nada aparece nas consultas; o custo conta no teto do mês.
                </p>
            </div>
            {!ligado ? <p className="text-sm text-slate-700 dark:text-slate-300">Ligue a função nas Consultas e salve para fazer o ensaio.</p> : (
                <>
                    {!escolhendo ? <Button variant="outline" onClick={() => setEscolhendo(true)}>Escolher consultas para o ensaio</Button> : (
                        <div className="space-y-2">
                            <Input id="apoio-ensaio-busca" placeholder="Buscar por número ou objeto" value={filtro} onChange={(e) => setFiltro(e.target.value)} aria-label="Buscar consulta para o ensaio" className="max-w-md" />
                            {candidatas.isLoading && <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Carregando…</p>}
                            {candidatas.isError && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{candidatas.error?.message}</p>}
                            {candidatas.data && !candidatas.data.itens.length && <p className="text-sm text-slate-600 dark:text-slate-400">Nenhuma consulta sem restrição com parecer aprovado no acervo. A fonte interna de Consultas precisa trazer os documentos aprovados.</p>}
                            <ul className="max-h-64 space-y-1 overflow-y-auto">
                                {visiveis.map((x) => (
                                    <li key={x.id}>
                                        <label className="flex items-start gap-2 text-sm">
                                            <Checkbox checked={marcadas.includes(x.id)} disabled={!marcadas.includes(x.id) && marcadas.length >= MAX} onCheckedChange={() => alternar(x.id)} className="mt-0.5" />
                                            <span><span className="font-medium">{x.numero || 'Sem número'}</span> {x.titulo}</span>
                                        </label>
                                    </li>
                                ))}
                            </ul>
                            <div className="flex flex-wrap items-center gap-2">
                                <Button onClick={rodar} disabled={!marcadas.length || ocupado}>{ocupado && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}Rodar ensaio ({marcadas.length})</Button>
                                <Button variant="ghost" onClick={() => { setEscolhendo(false); setMarcadas([]); }}>Cancelar</Button>
                            </div>
                        </div>
                    )}
                    {lista.isError && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{lista.error?.message}</p>}
                    {!!lista.data?.itens?.length && (
                        <div className="space-y-2">
                            {notas.length > 0 && <p className="text-sm text-slate-800 dark:text-slate-200">Nota média: <span className="font-semibold">{(notas.reduce((s, n) => s + n, 0) / notas.length).toFixed(1)}</span> em {notas.length} ensaio(s) concluído(s).</p>}
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead><tr className="text-left text-slate-600 dark:text-slate-400"><th className="py-1 pr-3 font-medium">Consulta</th><th className="py-1 pr-3 font-medium">Situação</th><th className="py-1 pr-3 font-medium">Nota</th><th className="py-1 pr-3 font-medium">Custo</th><th className="py-1 font-medium">O que faltou</th></tr></thead>
                                    <tbody>
                                        {lista.data.itens.map((x) => (
                                            <tr key={x.id} className="border-t align-top dark:border-slate-800">
                                                <td className="py-1.5 pr-3 whitespace-nowrap">{x.numero || '—'}<span className="block text-xs text-slate-500 dark:text-slate-400">{quando(x.criado_em)}</span></td>
                                                <td className="py-1.5 pr-3 whitespace-nowrap">{ATIVOS.includes(x.status) && <Loader2 className="mr-1 inline h-3 w-3 animate-spin" aria-hidden />}{NOME_STATUS[x.status] || x.status}</td>
                                                <td className="py-1.5 pr-3 tabular-nums">{typeof x.resultado?.nota === 'number' ? x.resultado.nota : '—'}</td>
                                                <td className="py-1.5 pr-3 tabular-nums">{reais(x.custo_brl)}</td>
                                                <td className="py-1.5 text-slate-700 dark:text-slate-300">{x.erro || x.resultado?.problemas?.join('; ') || (x.resultado ? 'Nada relevante.' : '')}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </>
            )}
        </section>
    );
}
