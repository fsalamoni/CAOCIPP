import React, { useMemo, useState } from 'react';
import { KeyRound, Loader2, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { platformLaboratorio } from '@/services/laboratorioService';

/**
 * Administração da plataforma › Laboratório › Funções reservadas (docs/ANALISE_PRELIMINAR.md).
 * Só o super-admin vê e concede, órgão a órgão. O órgão sem concessão não vê nada da função.
 */
export default function LaboratorioReservadas({ orgs, ocupado, executar }) {
    const [busca, setBusca] = useState('');
    const [alvo, setAlvo] = useState(null);
    const [motivo, setMotivo] = useState('');

    const lista = useMemo(() => {
        const t = busca.trim().toLowerCase();
        // Concedidos primeiro; depois os que têm o Laboratório ligado.
        return orgs.filter((o) => !t || o.nome.toLowerCase().includes(t))
            .sort((a, b) => Number(b.apoio) - Number(a.apoio) || Number(b.ligado) - Number(a.ligado) || a.nome.localeCompare(b.nome, 'pt-BR'));
    }, [orgs, busca]);
    const concedidos = orgs.filter((o) => o.apoio).length;

    const confirmar = () => executar('reservada', () => platformLaboratorio('reservada', {
        funcao: 'analise_preliminar', orgId: alvo.id, conceder: !alvo.apoio, motivo,
    }), alvo.apoio ? `Análise preliminar revogada de ${alvo.nome}.` : `Análise preliminar concedida a ${alvo.nome}.`).then(() => { setAlvo(null); setMotivo(''); });

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2"><KeyRound className="w-5 h-5 text-indigo-600" aria-hidden /> Funções reservadas</CardTitle>
                <CardDescription>
                    Funções que só existem nos órgãos a que você conceder. O órgão sem concessão não vê telas, guias nem atribuições delas,
                    e o servidor responde como se não existissem.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
                <div>
                    <h3 className="font-semibold text-slate-900 dark:text-slate-100">Análise preliminar do assistente</h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        Ao cadastrar uma consulta, quem registra pede ao assistente uma análise: consultas anteriores semelhantes, documentos do acervo
                        e uma minuta de parecer preliminar no estilo do órgão. Exige o Laboratório autorizado e ligado no órgão; o órgão configura e liga
                        em Painel Administrativo › Qualidade e governança › Análise preliminar.
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{concedidos} órgão(s) com a função. Revogar esconde as telas e recusa novos pedidos; nada é apagado.</p>
                </div>
                <div className="relative max-w-sm">
                    <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-slate-400" aria-hidden />
                    <Input className="pl-8" placeholder="Buscar órgão" aria-label="Buscar órgão para a análise preliminar" value={busca} onChange={(e) => setBusca(e.target.value)} />
                </div>
                <ul className="max-h-80 divide-y overflow-auto rounded-md border dark:divide-slate-800 dark:border-slate-800">
                    {lista.length === 0 && <li className="p-3 text-sm text-slate-500">Nenhum órgão encontrado.</li>}
                    {lista.map((o) => (
                        <li key={o.id} className="flex flex-wrap items-center gap-2 p-2.5">
                            <span className="min-w-0 flex-1 truncate text-sm text-slate-900 dark:text-slate-100">{o.nome}</span>
                            {!o.autorizado && <Badge variant="outline">Laboratório não autorizado</Badge>}
                            {o.autorizado && !o.ligado && <Badge variant="outline">Laboratório desligado no órgão</Badge>}
                            {o.apoio && <Badge className="bg-indigo-600 hover:bg-indigo-600">Concedida</Badge>}
                            <Button size="sm" variant={o.apoio ? 'outline' : 'default'} disabled={!!ocupado} onClick={() => { setAlvo(o); setMotivo(''); }}>
                                {o.apoio ? 'Revogar' : 'Conceder'}
                            </Button>
                        </li>
                    ))}
                </ul>
            </CardContent>

            <Dialog open={!!alvo} onOpenChange={(v) => !v && setAlvo(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{alvo?.apoio ? 'Revogar' : 'Conceder'} a análise preliminar</DialogTitle>
                        <DialogDescription>
                            {alvo?.apoio
                                ? `${alvo?.nome} deixa de ver a função. As análises já feitas ficam guardadas e voltam se você conceder de novo.`
                                : `${alvo?.nome} passa a ver a aba Análise preliminar na configuração do Laboratório. A função começa desligada até o órgão ligar.`}
                        </DialogDescription>
                    </DialogHeader>
                    {alvo && !alvo.autorizado && <p className="text-sm text-amber-700 dark:text-amber-300">Este órgão ainda não está autorizado a usar o Laboratório: a função só funciona depois disso.</p>}
                    <div className="space-y-1">
                        <Label htmlFor="reservada-motivo">Motivo (fica no registro de auditoria; opcional)</Label>
                        <Textarea id="reservada-motivo" rows={2} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setAlvo(null)}>Cancelar</Button>
                        <Button variant={alvo?.apoio ? 'destructive' : 'default'} disabled={!!ocupado} onClick={confirmar}>
                            {ocupado === 'reservada' && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}
                            {alvo?.apoio ? 'Revogar' : 'Conceder'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </Card>
    );
}
