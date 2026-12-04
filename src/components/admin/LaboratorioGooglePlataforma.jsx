import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Cloud, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { platformLabGoogle } from '@/services/laboratorioService';

/**
 * Administração da plataforma › Laboratório › Google Drive (docs/LABORATORIO.md 6.49): o cliente OAuth do Google que
 * os órgãos usam em "Conectar com o Google". Sem ele, a opção Google Drive aparece como não configurada nos órgãos.
 */
export default function LaboratorioGooglePlataforma() {
    const q = useQuery({ queryKey: ['plat-lab-google'], queryFn: () => platformLabGoogle('obter'), retry: false });
    const [f, setF] = useState(null);
    const [ocupado, setOcupado] = useState(false);
    const form = f || { client_id: q.data?.client_id || '', segredo: '' };
    const retorno = `${window.location.origin}/laboratorio/google-retorno.html`;
    const fazer = async (action, extra, ok) => {
        setOcupado(true);
        try { await platformLabGoogle(action, extra); toast.success(ok); setF(null); await q.refetch(); } catch (e) { toast.error(e?.message || 'Não foi possível salvar.'); } finally { setOcupado(false); }
    };
    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2"><Cloud className="w-5 h-5 text-indigo-600" aria-hidden /> Google Drive</CardTitle>
                <CardDescription>Cliente OAuth do Google para os órgãos conectarem o Google Drive ao acervo (só leitura). Cadastre uma vez; cada órgão conecta a própria conta.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
                {q.isLoading && <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</div>}
                {q.isError && <Alert variant="destructive"><AlertDescription>{q.error?.message || 'Não foi possível carregar.'}</AlertDescription></Alert>}
                {q.data && (
                    <>
                        <ol className="list-decimal space-y-1 pl-5 text-slate-700 dark:text-slate-200">
                            <li>No Google Cloud do projeto, ative a <em>Google Drive API</em>.</li>
                            <li>Em <em>Tela de permissão OAuth</em>, cadastre o app (escopos: e-mail e <code>drive.readonly</code>).</li>
                            <li>Em <em>Credenciais › Criar ID do cliente OAuth › Aplicativo da Web</em>, autorize o redirecionamento:
                                <code className="mt-1 block break-all rounded bg-slate-100 p-2 text-xs dark:bg-slate-800">{retorno}</code>
                            </li>
                            <li>Cole aqui o ID e a chave secreta do cliente.</li>
                        </ol>
                        <label className="block font-medium text-slate-900 dark:text-white">ID do cliente
                            <Input id="google-client-id" className="mt-1 font-mono" value={form.client_id} onChange={(e) => setF({ ...form, client_id: e.target.value })} placeholder="123456789-abc.apps.googleusercontent.com" />
                        </label>
                        <label className="block font-medium text-slate-900 dark:text-white">Chave secreta do cliente
                            <Input id="google-segredo" type="password" autoComplete="off" className="mt-1 font-mono" value={form.segredo} onChange={(e) => setF({ ...form, segredo: e.target.value })} placeholder={q.data.tem_segredo ? 'Guardada (deixe em branco para manter)' : 'GOCSPX-...'} />
                        </label>
                        {q.data.por && <p className="text-xs text-slate-600 dark:text-slate-300">Salvo por {q.data.por}{q.data.em ? ` em ${new Date(q.data.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}. A chave secreta fica cifrada e não volta para a tela.</p>}
                        <div className="flex flex-wrap gap-2">
                            <Button id="google-salvar" disabled={ocupado} onClick={() => fazer('salvar', form, 'Google Drive configurado.')}>{ocupado && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}Salvar</Button>
                            {q.data.client_id && <Button variant="outline" disabled={ocupado} onClick={() => fazer('remover', {}, 'Configuração removida.')}>Remover</Button>}
                        </div>
                    </>
                )}
            </CardContent>
        </Card>
    );
}
