import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FlaskConical, Loader2, OctagonPause, RefreshCw, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import LaboratorioIAPlataforma from './LaboratorioIAPlataforma';
import LaboratorioGooglePlataforma from './LaboratorioGooglePlataforma';
import LaboratorioBiblioteca from './LaboratorioBiblioteca';
import LaboratorioOperacao from './LaboratorioOperacao';
import LaboratorioReservadas from './LaboratorioReservadas';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { platformLaboratorio } from '@/services/laboratorioService';

/**
 * Administração da plataforma › Laboratório (docs/LABORATORIO.md): chave geral,
 * nome do módulo, quem pode ligar, situação piloto/definitivo e pausa de
 * emergência. O super-admin não lê acervo nem conversas dos órgãos.
 */
export default function LaboratorioPanel() {
    const qc = useQueryClient();
    const q = useQuery({ queryKey: ['plat-lab'], queryFn: () => platformLaboratorio('obter') });
    const [f, setF] = useState(null);
    const [busca, setBusca] = useState('');
    const [motivo, setMotivo] = useState('');
    const [ocupado, setOcupado] = useState('');

    useEffect(() => {
        if (q.data) {
            setF({
                disponivel: q.data.disponivel, orgaos_modo: q.data.orgaos_modo, orgaos: q.data.orgaos,
                situacao: q.data.situacao, nome: q.data.nome || 'Laboratório', nome_acervo: q.data.nome_acervo || 'Acervo',
            });
        }
    }, [q.data]);

    const orgs = useMemo(() => {
        const t = busca.trim().toLowerCase();
        return (q.data?.orgs || []).filter((o) => !t || o.nome.toLowerCase().includes(t));
    }, [q.data, busca]);

    const executar = async (chave, fn, ok) => {
        setOcupado(chave);
        try {
            await fn();
            await qc.invalidateQueries({ queryKey: ['plat-lab'] });
            toast.success(ok);
        } catch (e) { toast.error(e?.message || 'Não foi possível concluir'); } finally { setOcupado(''); }
    };

    if (q.isLoading || !f) {
        return q.isError
            ? <p role="alert" className="text-sm text-red-600">{q.error.message}</p>
            : <p role="status" className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</p>;
    }
    const emerg = q.data.emergencia;
    const marcar = (id, v) => setF((x) => ({ ...x, orgaos: v ? [...x.orgaos, id] : x.orgaos.filter((o) => o !== id) }));
    const ligados = q.data.orgs.filter((o) => o.ligado).length;

    return (
        <div className="space-y-5">
            <Card>
                <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
                    <div>
                        <CardTitle className="flex items-center gap-2"><FlaskConical className="w-5 h-5 text-indigo-600" aria-hidden /> {q.data.nome || 'Laboratório'}</CardTitle>
                        <CardDescription>
                            Acervo e assistente com IA por órgão. Cada órgão liga no próprio Painel Administrativo, com aceite de termo; aqui fica o que só a plataforma decide.
                            {' '}{ligados} órgão(s) com o módulo ligado.
                        </CardDescription>
                    </div>
                    <Button size="sm" variant="outline" className="gap-1 shrink-0" onClick={() => q.refetch()} disabled={q.isFetching}>
                        <RefreshCw className={`w-4 h-4 ${q.isFetching ? 'animate-spin' : ''}`} aria-hidden /> Atualizar
                    </Button>
                </CardHeader>
                <CardContent className="space-y-5">
                    <div className="flex items-start gap-3">
                        <Switch id="lab-disp" checked={f.disponivel} onCheckedChange={(v) => setF({ ...f, disponivel: v })} />
                        <div>
                            <Label htmlFor="lab-disp" className="font-semibold">Disponível na plataforma (chave geral)</Label>
                            <p className="text-sm text-slate-600 dark:text-slate-300">Desligada, o módulo some de todos os órgãos e as funções dele recusam qualquer pedido. É a mesma chave de Funcionalidades.</p>
                        </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                            <Label htmlFor="lab-nome">Nome do módulo</Label>
                            <Input id="lab-nome" maxLength={40} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />
                            <p className="text-xs text-slate-500 mt-1">Aparece no menu, nos títulos e na ajuda de todos os órgãos.</p>
                        </div>
                        <div>
                            <Label htmlFor="lab-acervo">Nome do acervo</Label>
                            <Input id="lab-acervo" maxLength={40} value={f.nome_acervo} onChange={(e) => setF({ ...f, nome_acervo: e.target.value })} />
                        </div>
                    </div>

                    <fieldset>
                        <legend className="text-sm font-semibold">Situação</legend>
                        <RadioGroup value={f.situacao} onValueChange={(v) => setF({ ...f, situacao: v })} className="mt-2 flex flex-wrap gap-4">
                            <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="piloto" /> Piloto (selo na tela; recomenda dados não sensíveis)</label>
                            <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="definitivo" /> Definitivo</label>
                        </RadioGroup>
                        {f.situacao === 'definitivo' && q.data.situacao === 'piloto' && (
                            <Alert className="mt-2"><AlertDescription>Antes de tornar definitivo, confira a lista da seção 11.3 do documento do Laboratório: RIPD aprovado pelo encarregado de dados, custos e qualidade do piloto, ocorrências e normas novas sobre IA.</AlertDescription></Alert>
                        )}
                    </fieldset>

                    <fieldset>
                        <legend className="text-sm font-semibold">Quem pode ligar</legend>
                        <RadioGroup value={f.orgaos_modo} onValueChange={(v) => setF({ ...f, orgaos_modo: v })} className="mt-2 flex flex-wrap gap-4">
                            <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="lista" /> Só os órgãos marcados abaixo</label>
                            <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="todos" /> Todos os órgãos</label>
                        </RadioGroup>
                        {f.orgaos_modo === 'lista' && (
                            <div className="mt-3 space-y-2">
                                <div className="relative max-w-sm">
                                    <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-slate-400" aria-hidden />
                                    <Input aria-label="Buscar órgão" placeholder="Buscar órgão" className="pl-8" value={busca} onChange={(e) => setBusca(e.target.value)} />
                                </div>
                                <p className="text-xs text-slate-500">{f.orgaos.length} órgão(s) autorizado(s).</p>
                                <ul className="max-h-80 overflow-auto rounded-lg border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                                    {orgs.length === 0 && <li className="p-3 text-sm text-slate-500">Nenhum órgão encontrado.</li>}
                                    {orgs.map((o) => (
                                        <li key={o.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                                            <label className="flex flex-1 min-w-[12rem] items-center gap-2 text-sm">
                                                <Checkbox checked={f.orgaos.includes(o.id)} onCheckedChange={(v) => marcar(o.id, v === true)} />
                                                {o.nome}
                                            </label>
                                            {o.ligado && <Badge variant="secondary">Ligado no órgão</Badge>}
                                            {o.suspenso && <Badge variant="destructive">Órgão suspenso</Badge>}
                                        </li>
                                    ))}
                                </ul>
                                <p className="text-xs text-slate-500">Retirar a autorização de um órgão com o módulo ligado faz as funções dele recusarem pedidos; a página continua e explica o motivo. Nada é apagado.</p>
                            </div>
                        )}
                    </fieldset>

                    <Button disabled={!!ocupado} onClick={() => executar('salvar', () => platformLaboratorio('salvar', f), 'Configuração salva.')}>
                        {ocupado === 'salvar' && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Salvar
                    </Button>
                </CardContent>
            </Card>

            <LaboratorioIAPlataforma orgs={q.data.orgs} />
            <LaboratorioGooglePlataforma />
            <LaboratorioReservadas orgs={q.data.orgs} ocupado={ocupado} executar={executar} />
            <LaboratorioOperacao />
            <LaboratorioBiblioteca />

            <Card className={emerg.ativa ? 'border-red-300 dark:border-red-800' : ''}>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2"><OctagonPause className="w-5 h-5 text-red-600" aria-hidden /> Pausa de emergência</CardTitle>
                    <CardDescription>Para o Laboratório em todos os órgãos de uma vez, sem desligar nem apagar nada. Os órgãos veem o motivo.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                    {emerg.ativa ? (
                        <>
                            <p className="text-sm font-semibold text-red-700 dark:text-red-400">Pausado. Motivo: {emerg.motivo}</p>
                            <Button variant="outline" disabled={!!ocupado} onClick={() => executar('emerg', () => platformLaboratorio('emergencia', { ativa: false }), 'Laboratório retomado.')}>Retomar</Button>
                        </>
                    ) : (
                        <>
                            <Label htmlFor="lab-motivo">Motivo (aparece para os órgãos)</Label>
                            <Textarea id="lab-motivo" rows={2} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                            <Button variant="destructive" disabled={!!ocupado || !motivo.trim()} onClick={() => executar('emerg', () => platformLaboratorio('emergencia', { ativa: true, motivo }), 'Laboratório pausado em todos os órgãos.').then(() => setMotivo(''))}>
                                Pausar em todos os órgãos
                            </Button>
                        </>
                    )}
                </CardContent>
            </Card>

            <AgirPlataforma agir={q.data.agir} ocupado={ocupado} executar={executar} />
        </div>
    );
}

/** Etapa 14: o que age sozinho nos órgãos (ações automáticas, scripts, Conector de PC, modo automático). */
function AgirPlataforma({ agir, ocupado, executar }) {
    const [motivo, setMotivo] = useState('');
    const salvar = (patch, ok) => executar('agir', () => platformLaboratorio('agir', { ...agir, ...patch }), ok);
    return (
        <Card className={agir.parado ? 'border-red-300 dark:border-red-800' : ''}>
            <CardHeader>
                <CardTitle>Ações automáticas, scripts e Conector de PC</CardTitle>
                <CardDescription>O que os órgãos deixam o assistente fazer sozinho. As conversas continuam; com a parada, as ações só são propostas.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="flex items-start gap-3">
                    <Switch id="lab-irrev" checked={agir.irreversiveis_automaticas} disabled={!!ocupado} onCheckedChange={(v) => salvar({ irreversiveis_automaticas: v }, v ? 'Irreversíveis liberadas no modo "Executar tudo".' : 'Irreversíveis bloqueadas em ações automáticas.')} />
                    <Label htmlFor="lab-irrev" className="font-normal leading-snug">
                        Permitir ações irreversíveis em ações automáticas (modo "Executar tudo", com justificativa do órgão). Começa desligada; desligada, as irreversíveis ficam sempre como propostas.
                    </Label>
                </div>
                {agir.parado ? (
                    <>
                        <p className="text-sm font-semibold text-red-700 dark:text-red-400">Parado em todos os órgãos. Motivo: {agir.motivo}</p>
                        <Button variant="outline" disabled={!!ocupado} onClick={() => salvar({ parado: false, motivo: '' }, 'Ações automáticas retomadas.')}>Retomar</Button>
                    </>
                ) : (
                    <>
                        <Label htmlFor="lab-agir-motivo">Motivo para parar (aparece para os órgãos)</Label>
                        <Textarea id="lab-agir-motivo" rows={2} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                        <Button variant="destructive" disabled={!!ocupado || !motivo.trim()} onClick={() => salvar({ parado: true, motivo }, 'Ações automáticas paradas em todos os órgãos.').then(() => setMotivo(''))}>
                            Parar o que age sozinho em todos os órgãos
                        </Button>
                    </>
                )}
            </CardContent>
        </Card>
    );
}
