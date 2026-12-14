import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CircleDashed, Download, ExternalLink, Loader2, OctagonX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { orgComputadores } from '@/services/functionsService';
import { createPageUrl } from '@/utils';
import { dataHora, useComputadores as useChamar } from '@/components/computadores/MeusComputadores';
import ConfigEntradaSim from './ConfigEntradaSim';

/**
 * Painel Administrativo › Computadores e integrações › Computadores do órgão (docs/COMPUTADORES.md).
 * Liga o Conector de PC, mostra para que os computadores servem em cada módulo, a lista de todos os
 * computadores pareados (com revogar), a instalação e a extensão do eproc, e a parada de emergência.
 * Não depende do Laboratório: quem só usa a Jurimetria configura tudo daqui.
 */

const cartao = 'rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900';
const titulo = 'font-semibold text-slate-900 dark:text-white';
const ajuda = 'text-sm text-slate-600 dark:text-slate-300';
const carregando = <div role="status" className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</div>;

function Capacidades({ capacidades }) {
    return (
        <section className={`${cartao} space-y-3`} aria-labelledby="comp-usos">
            <h3 id="comp-usos" className={titulo}>Para que os computadores servem neste órgão</h3>
            {capacidades.length === 0 ? <p className={ajuda}>Nenhum módulo que usa o computador está liberado na plataforma.</p> : (
                <ul className="divide-y divide-slate-200 dark:divide-slate-700">
                    {capacidades.map((c) => (
                        <li key={c.id} className="flex flex-wrap items-start gap-3 py-2" data-capacidade={c.id}>
                            {c.ligada
                                ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
                                : <CircleDashed className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" aria-hidden />}
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-slate-900 dark:text-white">{c.nome} <span className="font-normal text-slate-600 dark:text-slate-300">· {c.onde}</span></p>
                                <p className={`text-sm ${c.ligada ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-600 dark:text-slate-300'}`}>{c.ligada ? 'Em uso' : c.falta}</p>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            <p className={ajuda}>Cada módulo confere a atribuição de quem usa: parear um computador não dá acesso a nada por si só.</p>
        </section>
    );
}

function Instalacao({ orgId }) {
    return (
        <section className={`${cartao} space-y-3`} aria-labelledby="comp-instalar">
            <h3 id="comp-instalar" className={titulo}>Instalação</h3>
            <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700 dark:text-slate-200">
                <li>Com o Conector ligado, cada pessoa abre <strong>Perfil › Meus computadores</strong> e clica em <em>Instalar em um computador</em>. O instalador já leva o código de pareamento (vale 10 minutos, uma vez só) e não pede administrador.</li>
                <li>Rede com proxy que pede login (erro 407): o instalador entra com a conta do Windows já logada; não há o que configurar.</li>
                <li>A leitura do eproc pede o conector 1.9.0 ou mais novo (Node.js 22 ou mais novo; o instalador já traz o próprio). Para atualizar, basta rodar o instalador de novo no mesmo computador.</li>
            </ol>
            <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" asChild><a href={`${createPageUrl('Profile')}?orgao=${orgId}#meus-computadores`}>Abrir os meus computadores</a></Button>
                <Button size="sm" variant="outline" className="gap-1.5" asChild><a href="/laboratorio/conector-pc.mjs" download="conector-pc.mjs"><Download className="h-4 w-4" aria-hidden /> Conector para a TI (instalação manual)</a></Button>
            </div>
                <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-700">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Extensão do navegador “SIGO — leitor do eproc e do SIM”</h4>
                    <p className={ajuda}>Lê o eproc (fechamento do mês da Jurimetria, sem instalar o conector) e o SIM (Entrada do SIM, logo abaixo), com o login de quem usa, no Edge ou no Chrome, só nas páginas do SIGO, do eproc e do SIM. Enquanto não está na loja, instale pelo pacote abaixo (edge://extensions ou chrome://extensions › modo de desenvolvedor › Carregar sem compactação). Os modos do eproc ficam em Jurimetria › Fechamento do mês.</p>
                    <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" className="gap-1.5" asChild><a href="/laboratorio/sigo-eproc-extensao.zip" download><Download className="h-4 w-4" aria-hidden /> Baixar a extensão (.zip)</a></Button>
                        <Button size="sm" variant="ghost" className="gap-1.5" asChild><a href="/laboratorio/extensao-privacidade.html" target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" aria-hidden /> Privacidade da extensão</a></Button>
                    </div>
                </div>
        </section>
    );
}

function ConectorPC({ orgId, estado, recarregar }) {
    const q = useQuery({ queryKey: ['org-computadores-lista', orgId], queryFn: () => orgComputadores(orgId, 'pc_orgao'), retry: false });
    const { ocupado, chamar } = useChamar(orgId);
    return (
        <section className={`${cartao} space-y-3`} aria-labelledby="auto-pc">
            <div className="flex flex-wrap items-center gap-3">
                <h3 id="auto-pc" className={titulo}>Conector de PC</h3>
                <Switch id="pc-ligado" checked={estado.pc_ligado} disabled={!!ocupado} onCheckedChange={async (v) => { if (await chamar('pc', 'pc_config', { ligado: v }, v ? 'Conector de PC ligado.' : 'Conector de PC desligado.')) recarregar(); }} />
                <label htmlFor="pc-ligado" className="text-sm text-slate-800 dark:text-slate-100">{estado.pc_ligado ? 'Ligado' : 'Desligado'}</label>
            </div>
            <p className={ajuda}>Programa pequeno que cada pessoa instala no próprio computador. Ele roda com o login dela, só busca o que fazer (o SIGO nunca entra no computador) e só mexe nas pastas que ela autorizar. Desligar aqui pausa todos os computadores do órgão na hora; nada é apagado.</p>
            {q.isLoading ? carregando : q.isError ? <ErroQuery q={q} /> : (
                q.data.dispositivos.length ? (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="text-xs uppercase text-slate-500 dark:text-slate-400"><tr><th className="py-1 pr-3">Pessoa</th><th className="py-1 pr-3">Computador</th><th className="py-1 pr-3">Situação</th><th className="py-1 pr-3">Conector</th><th className="py-1 pr-3">Último contato</th><th><span className="sr-only">Ações</span></th></tr></thead>
                            <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                                {q.data.dispositivos.map((d) => (
                                    <tr key={d.id}>
                                        <td className="py-2 pr-3 text-slate-900 dark:text-white">{d.pessoa}</td>
                                        <td className="py-2 pr-3 text-slate-700 dark:text-slate-200">{d.nome}{d.sistema ? ` (${d.sistema})` : ''}</td>
                                        <td className="py-2 pr-3">{!d.ativo ? <span className="text-slate-500">Revogado</span> : d.online ? <span className="text-emerald-700 dark:text-emerald-300">Conectado</span> : <span className="text-slate-700 dark:text-slate-200">Pareado</span>}</td>
                                        <td className="py-2 pr-3 text-slate-700 dark:text-slate-200">{d.versao || '—'}</td>
                                        <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">{dataHora(d.ultimo_contato)}</td>
                                        <td className="py-2 text-right">{d.ativo && <Button size="sm" variant="ghost" className="text-red-700 dark:text-red-300" disabled={!!ocupado} onClick={async () => { if (await chamar(`r-${d.id}`, 'pc_revogar', { dispositivo: d.id }, 'Computador revogado.')) q.refetch(); }}>Revogar</Button>}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : <p className="text-sm text-slate-600 dark:text-slate-300">Nenhum computador pareado no órgão.</p>
            )}
        </section>
    );
}

function Emergencia({ orgId, estado, recarregar }) {
    const [motivo, setMotivo] = useState('');
    const [confirmar, setConfirmar] = useState(false);
    const { ocupado, chamar } = useChamar(orgId);
    const em = estado.emergencia;
    return (
        <section className={`${cartao} space-y-2 ${em ? 'border-red-300 dark:border-red-800' : ''}`} aria-labelledby="auto-emerg">
            <h3 id="auto-emerg" className={titulo}>Parada de emergência</h3>
            {em ? (
                <>
                    <p className="text-sm font-medium text-red-800 dark:text-red-300">Tudo o que age sozinho está parado no órgão: {em.motivo}{em.por ? ` (por ${em.por})` : ''}.</p>
                    <Button variant="outline" disabled={!!ocupado} onClick={async () => { if (await chamar('e', 'emergencia', { ativa: false }, 'Ações automáticas retomadas.')) recarregar(); }}>Retomar</Button>
                </>
            ) : (
                <>
                    <p className={ajuda}>Para na hora as ações automáticas, os scripts e o Conector de PC, e faz o modo automático das conversas só propor. Nada é apagado.</p>
                    <Button variant="destructive" className="gap-1.5" onClick={() => setConfirmar(true)}><OctagonX className="h-4 w-4" aria-hidden /> Parar tudo</Button>
                </>
            )}
            {estado.parado && !em && <Alert><AlertDescription>{estado.parado}</AlertDescription></Alert>}
            <Dialog open={confirmar} onOpenChange={setConfirmar}>
                <DialogContent>
                    <DialogHeader><DialogTitle>Parar tudo o que age sozinho?</DialogTitle><DialogDescription>As pessoas responsáveis veem o motivo. Você retoma quando quiser.</DialogDescription></DialogHeader>
                    <label htmlFor="emerg-motivo" className="text-sm font-medium text-slate-900 dark:text-white">Motivo
                        <Input id="emerg-motivo" className="mt-1" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                    </label>
                    <DialogFooter>
                        <Button variant="ghost" onClick={() => setConfirmar(false)}>Cancelar</Button>
                        <Button variant="destructive" disabled={!motivo.trim() || !!ocupado} onClick={async () => { if (await chamar('e', 'emergencia', { ativa: true, motivo }, 'Tudo parado.')) { setConfirmar(false); setMotivo(''); recarregar(); } }}>Parar tudo</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </section>
    );
}


export default function ComputadoresOrgao({ organization }) {
    const orgId = organization.id;
    const qc = useQueryClient();
    const q = useQuery({ queryKey: ['org-computadores', orgId], queryFn: () => orgComputadores(orgId, 'estado'), retry: false });
    if (q.isLoading) return carregando;
    if (q.isError) return <ErroQuery q={q} />;
    const recarregar = () => { q.refetch(); qc.invalidateQueries({ queryKey: ['meus-computadores', orgId] }); };
    if (!q.data.pode.configurar) return <Alert><AlertDescription>Só quem tem a atribuição “Configurar computadores e integrações” muda esta seção.</AlertDescription></Alert>;
    // A Entrada do SIM lê pela extensão do navegador ou pelo Conector de PC (quem usa escolhe) e vale para Consultas e Expedientes.
    const sim = organization.simEntrada?.ativo;
    const capacidades = [...q.data.capacidades, {
        id: 'sim', nome: 'Leitura do SIM (extensão do navegador ou Conector de PC)', onde: 'Consultas e Expedientes', ligada: !!sim,
        falta: 'Ligue a Entrada do SIM mais abaixo, nesta página.',
    }];
    return (
        <div className="space-y-4">
            <ConectorPC orgId={orgId} estado={q.data} recarregar={recarregar} />
            <Capacidades capacidades={capacidades} />
            <Instalacao orgId={orgId} />
            <section className="space-y-3" aria-labelledby="comp-sim">
                <div>
                    <h3 id="comp-sim" className="text-lg font-semibold text-slate-900 dark:text-white">Entrada do SIM</h3>
                    <p className={ajuda}>
                        A mesma extensão do eproc, ou o Conector de PC (1.10.0 ou mais novo, na janela própria dele), lê as Tarefas do SIM com o login de quem usa e propõe consultas e expedientes.
                        Aqui se liga e se ajusta; o uso é no botão “Buscar no SIM” dos painéis de Consultas e de Expedientes.
                    </p>
                </div>
                <ConfigEntradaSim organization={organization} />
            </section>
            <Emergencia orgId={orgId} estado={q.data} recarregar={recarregar} />
        </div>
    );
}
