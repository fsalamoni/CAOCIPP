// Direitos do titular no Perfil (LGPD art. 18): baixar o que a plataforma guarda sobre a
// conta e encerrar a conta. Servidor: functions-v2/src/user/minhaConta.ts.
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Download, Loader2, ShieldCheck, UserX } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { minhaConta } from '@/services/functionsService';

const msg = (e) => e?.message?.replace(/^.*?: /, '') || 'Não foi possível concluir. Tente de novo.';

export default function MeusDados({ onEncerrada }) {
    const [baixando, setBaixando] = useState(false);
    const [aberto, setAberto] = useState(false);
    const [texto, setTexto] = useState('');
    const [encerrando, setEncerrando] = useState(false);

    const baixar = async () => {
        setBaixando(true);
        try {
            const dados = await minhaConta({ acao: 'exportar' });
            const url = URL.createObjectURL(new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' }));
            const a = Object.assign(document.createElement('a'), { href: url, download: `meus-dados-sigo-${new Date().toISOString().slice(0, 10)}.json` });
            a.click();
            URL.revokeObjectURL(url);
            toast.success('Arquivo com os seus dados baixado.');
        } catch (e) {
            toast.error(msg(e));
        } finally {
            setBaixando(false);
        }
    };

    const encerrar = async () => {
        setEncerrando(true);
        try {
            await minhaConta({ acao: 'encerrar', confirmacao: texto.trim() });
            toast.success('Conta encerrada.');
            await onEncerrada?.();
        } catch (e) {
            toast.error(msg(e));
            setEncerrando(false);
        }
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5" />
                    Meus dados e privacidade
                </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                    Veja como o SIGO trata os seus dados na <Link to="/Privacidade" className="underline underline-offset-2 text-slate-900 dark:text-white">Política de privacidade</Link>.
                    Os registros de trabalho pertencem a cada órgão: para acessar, corrigir ou eliminar dados que estão neles, procure a administração do órgão.
                </p>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-slate-200 dark:border-slate-700 p-4">
                    <div>
                        <p className="font-medium text-slate-900 dark:text-white">Baixar meus dados</p>
                        <p className="text-sm text-slate-600 dark:text-slate-400">Cadastro, preferências, vínculos com órgãos, avisos e registro das suas ações, em um arquivo JSON.</p>
                    </div>
                    <Button variant="outline" onClick={baixar} disabled={baixando} className="gap-2 shrink-0">
                        {baixando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                        Baixar
                    </Button>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-slate-200 dark:border-slate-700 p-4">
                    <div>
                        <p className="font-medium text-slate-900 dark:text-white">Encerrar minha conta</p>
                        <p className="text-sm text-slate-600 dark:text-slate-400">Você sai de todos os órgãos e o seu perfil, as preferências e os avisos são apagados.</p>
                    </div>
                    <Button variant="outline" onClick={() => { setTexto(''); setAberto(true); }} className="gap-2 shrink-0 text-red-700 dark:text-red-400">
                        <UserX className="w-4 h-4" />
                        Encerrar conta
                    </Button>
                </div>
            </CardContent>

            <Dialog open={aberto} onOpenChange={(v) => !encerrando && setAberto(v)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Encerrar a conta no SIGO</DialogTitle>
                        <DialogDescription>Esta ação não pode ser desfeita.</DialogDescription>
                    </DialogHeader>
                    <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700 dark:text-slate-300">
                        <li>Você sai de todos os órgãos e perde o acesso aos registros deles.</li>
                        <li>O perfil, as preferências e os avisos são apagados.</li>
                        <li>O seu nome continua nos registros e no histórico em que você atuou: eles pertencem ao órgão, que tem o dever de guardá-los.</li>
                        <li>A entrada (conta Google ou e-mail e senha) não é apagada. Se você entrar de novo, começa uma conta nova, sem órgãos.</li>
                    </ul>
                    <div className="space-y-2">
                        <Label htmlFor="confirma-encerrar">Digite ENCERRAR para confirmar</Label>
                        <Input id="confirma-encerrar" value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" />
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setAberto(false)} disabled={encerrando}>Cancelar</Button>
                        <Button variant="destructive" onClick={encerrar} disabled={encerrando || texto.trim() !== 'ENCERRAR'} className="gap-2">
                            {encerrando && <Loader2 className="w-4 h-4 animate-spin" />}
                            Encerrar a conta
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </Card>
    );
}
