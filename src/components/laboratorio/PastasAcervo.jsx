import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FolderSync, Loader2, Plus, RefreshCw } from 'lucide-react';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { labPastas } from '@/services/laboratorioService';

/**
 * Pastas da rede no acervo (docs/LABORATORIO.md, seção 6.46). O original fica na
 * pasta; o Conector de PC de um computador com acesso a ela extrai o texto ali
 * mesmo e manda ao SIGO só texto e metadados. Aqui quem configura o Laboratório
 * diz qual computador lê qual pasta e como os arquivos entram no acervo.
 */

const SEL = 'block w-full rounded-md border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white';
const dataHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
const VAZIA = { nome: '', dispositivo_id: '', caminho: '', colecoes_por_subpasta: true, acesso: 'orgao', etiquetas: [], sem_ia: false, analisar: false, permitir_original: false, ativa: true };

function EditorPasta({ organization, inicial, dispositivos, fechar, salvo }) {
    const [r, setR] = useState(() => ({ ...VAZIA, dispositivo_id: dispositivos[0]?.id || '', ...inicial }));
    const [etiquetas, setEtiquetas] = useState((inicial?.etiquetas || []).join(', '));
    const [ocupado, setOcupado] = useState(false);
    const mudar = (campos) => setR((x) => ({ ...x, ...campos }));
    const salvar = async () => {
        setOcupado(true);
        try {
            const res = await labPastas(organization.id, 'salvar', { id: inicial?.id, regra: { ...r, etiquetas: etiquetas.split(',').map((x) => x.trim()).filter(Boolean) } });
            salvo(res.id);
        } catch (e) { toast.error(e?.message || 'Não foi possível salvar'); setOcupado(false); }
    };
    return (
        <Dialog open onOpenChange={(v) => !v && !ocupado && fechar()}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{inicial?.id ? 'Editar pasta' : 'Nova pasta da rede'}</DialogTitle>
                    <DialogDescription>Os arquivos continuam na pasta. O computador escolhido lê a pasta, extrai o texto e manda ao SIGO só o texto, para a busca e a IA.</DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    <label className="block text-sm font-medium text-slate-900 dark:text-white">Nome (como aparece no acervo)
                        <Input id="pasta-nome" className="mt-1" value={r.nome} maxLength={80} onChange={(e) => mudar({ nome: e.target.value })} placeholder="Ex.: Pareceres antigos" />
                    </label>
                    <label className="block text-sm font-medium text-slate-900 dark:text-white">Computador que lê a pasta
                        <select id="pasta-dispositivo" className={`${SEL} mt-1`} value={r.dispositivo_id} onChange={(e) => mudar({ dispositivo_id: e.target.value })}>
                            {dispositivos.map((d) => <option key={d.id} value={d.id}>{d.nome} ({d.pessoa}){d.ultimo_contato ? ` · visto em ${dataHora(d.ultimo_contato)}` : ''}</option>)}
                        </select>
                        <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">De preferência um computador que fica ligado. Se ele desligar, a pasta só deixa de ser atualizada; o que já entrou continua no acervo.</span>
                    </label>
                    <label className="block text-sm font-medium text-slate-900 dark:text-white">Caminho da pasta nesse computador
                        <Input id="pasta-caminho" className="mt-1 font-mono" value={r.caminho} maxLength={300} disabled={!!inicial?.id} onChange={(e) => mudar({ caminho: e.target.value })} placeholder="\\servidor\acervo  ou  Z:\Acervo" />
                        <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">
                            {inicial?.id ? 'O caminho não muda depois de criada: crie outra pasta e exclua esta.' : 'Copie da barra de endereço do Explorador de Arquivos. A pessoa do computador precisa autorizar a mesma pasta no conector.'}
                        </span>
                    </label>
                    <label className="flex items-start gap-2 text-sm text-slate-900 dark:text-white">
                        <Checkbox id="pasta-colecoes" checked={r.colecoes_por_subpasta} onCheckedChange={(v) => mudar({ colecoes_por_subpasta: !!v })} />
                        <span>Cada subpasta (do primeiro nível) vira uma coleção do acervo
                            <span className="block text-xs text-slate-500 dark:text-slate-400">Se o órgão já tem uma coleção com o mesmo nome, os arquivos entram nela.</span>
                        </span>
                    </label>
                    <label className="block text-sm font-medium text-slate-900 dark:text-white">Quem vê no acervo
                        <select id="pasta-acesso" className={`${SEL} mt-1`} value={r.acesso} onChange={(e) => mudar({ acesso: e.target.value })}>
                            <option value="orgao">Todo o órgão (quem usa o acervo)</option>
                            <option value="restrito">Só quem cura o acervo</option>
                        </select>
                    </label>
                    <label className="block text-sm font-medium text-slate-900 dark:text-white">Etiquetas (separadas por vírgula)
                        <Input id="pasta-etiquetas" className="mt-1" value={etiquetas} onChange={(e) => setEtiquetas(e.target.value)} placeholder="Ex.: rede, pareceres" />
                    </label>
                    <label className="flex items-start gap-2 text-sm text-slate-900 dark:text-white">
                        <Checkbox id="pasta-sem-ia" checked={r.sem_ia} onCheckedChange={(v) => mudar({ sem_ia: !!v, analisar: v ? false : r.analisar })} />
                        <span>Não enviar à IA
                            <span className="block text-xs text-slate-500 dark:text-slate-400">Os arquivos entram só na busca por palavras, sem vetores nem análise.</span>
                        </span>
                    </label>
                    {!r.sem_ia && (
                        <label className="flex items-start gap-2 text-sm text-slate-900 dark:text-white">
                            <Checkbox id="pasta-analisar" checked={r.analisar} onCheckedChange={(v) => mudar({ analisar: !!v })} />
                            <span>Classificar e fazer a ementa com a IA do acervo
                                <span className="block text-xs text-slate-500 dark:text-slate-400">Com custo, em seu nome, arquivo por arquivo. Sem marcar, entram na busca por palavras e, havendo modelo, por sentido.</span>
                            </span>
                        </label>
                    )}
                    <label className="flex items-start gap-2 text-sm text-slate-900 dark:text-white">
                        <Checkbox id="pasta-permitir-original" checked={r.permitir_original} onCheckedChange={(v) => mudar({ permitir_original: !!v })} />
                        <span>Permitir buscar o original pelo SIGO
                            <span className="block text-xs text-slate-500 dark:text-slate-400">Quem vê o documento pode pedir o arquivo (até 20 MB) ao computador da pasta. A cópia fica no SIGO por 24 horas e depois é apagada.</span>
                        </span>
                    </label>
                    <label className="flex items-center gap-2 text-sm text-slate-900 dark:text-white">
                        <Switch id="pasta-ativa" checked={r.ativa} onCheckedChange={(v) => mudar({ ativa: v })} /> Pasta ligada
                    </label>
                    {inicial?.id && inicial.ativa && !r.ativa && <p role="alert" className="text-sm text-amber-800 dark:text-amber-300">Ao desligar, os arquivos desta pasta saem do acervo (com a análise e os trechos). Nada muda na pasta.</p>}
                </div>
                <DialogFooter>
                    <Button variant="outline" disabled={ocupado} onClick={fechar}>Cancelar</Button>
                    <Button id="pasta-salvar" disabled={ocupado || !r.nome.trim() || !r.caminho.trim() || !r.dispositivo_id} onClick={salvar}>{ocupado && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Salvar</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function Situacao({ p }) {
    const s = p.situacao;
    if (p.pendente && !p.ativa) return <span className="text-slate-600 dark:text-slate-300">Tirando os arquivos do acervo…</span>;
    if (!s?.varrida_em && !s?.erro) return <span className="text-slate-600 dark:text-slate-300">Aguardando o computador (a primeira leitura começa quando ele estiver ligado).</span>;
    return (
        <>
            {s.arquivos != null && <span className="block text-slate-900 dark:text-white">{s.arquivos.toLocaleString('pt-BR')} arquivo(s) na pasta</span>}
            {s.varrida_em && <span className="block text-xs text-slate-600 dark:text-slate-300">Lida em {dataHora(s.varrida_em)}{s.ultima ? ` · ${s.ultima.enviados_varredura} novo(s) ou mudado(s), ${s.ultima.removidos_varredura} removido(s)${s.ultima.sem_texto_varredura ? `, ${s.ultima.sem_texto_varredura} sem texto` : ''}` : ''}</span>}
            {s.erro && <span className="block text-xs text-red-700 dark:text-red-400">{s.erro}</span>}
        </>
    );
}

export function ConfigPastas({ organization }) {
    const q = useQuery({ queryKey: ['labPastas', organization.id], queryFn: () => labPastas(organization.id, 'estado') });
    const [editando, setEditando] = useState(null);
    const [excluindo, setExcluindo] = useState(null);
    const [ocupado, setOcupado] = useState(null);
    const varrer = async (id) => {
        setOcupado(id);
        try { await labPastas(organization.id, 'varrer', { id }); toast.success('Pedido enviado: o computador lê a pasta em até um minuto, se estiver ligado.'); } catch (e) { toast.error(e?.message || 'Não foi possível pedir'); } finally { setOcupado(null); }
    };
    const excluir = async () => {
        const id = excluindo.id;
        setExcluindo(null);
        setOcupado(id);
        try { await labPastas(organization.id, 'excluir', { id }); toast.success('Pasta excluída. Os arquivos dela saem do acervo em alguns minutos.'); await q.refetch(); } catch (e) { toast.error(e?.message || 'Não foi possível excluir'); } finally { setOcupado(null); }
    };
    if (q.isLoading) return <p role="status" className="text-sm text-slate-600 dark:text-slate-300"><Loader2 className="mr-2 inline w-4 h-4 animate-spin" aria-hidden />Carregando…</p>;
    if (q.isError) return <ErroQuery q={q} />;
    const { pastas, dispositivos, pc_ligado: pcLigado } = q.data;
    const nomeDisp = (id) => dispositivos.find((d) => d.id === id)?.nome || 'computador revogado';
    return (
        <section className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="max-w-3xl space-y-1">
                    <h4 className="font-semibold text-slate-900 dark:text-white">Pastas da rede</h4>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        Ponha no acervo os arquivos de uma pasta da rede sem enviá-los ao SIGO. Um computador com acesso à pasta lê os arquivos,
                        extrai o texto ali mesmo e manda só o texto, para a busca e a IA. Arquivo novo ou mudado entra; arquivo que sai da pasta vai para a lixeira do acervo.
                        A leitura é a cada 15 minutos, ou na hora com o botão.
                    </p>
                </div>
                <Button id="pasta-nova" disabled={!dispositivos.length} onClick={() => setEditando({})}><Plus className="w-4 h-4 mr-2" aria-hidden />Nova pasta</Button>
            </div>
            {!pcLigado && <Alert><AlertDescription>O Conector de PC está desligado no órgão. Ligue em Painel Administrativo › Laboratório › Automação para os computadores lerem as pastas.</AlertDescription></Alert>}
            {!dispositivos.length && (
                <p className="rounded-md border border-dashed border-slate-300 p-4 text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">
                    Nenhum computador pareado no órgão. Na máquina que tem acesso à pasta, abra Laboratório › Automação › Meus computadores e instale o Conector de PC.
                </p>
            )}
            {!!dispositivos.length && !pastas.length && <p className="rounded-md border border-dashed border-slate-300 p-4 text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">Nenhuma pasta. O acervo tem só o que for enviado e as fontes internas.</p>}
            {!!pastas.length && (
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 text-left text-xs uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            <tr><th className="p-3">Pasta</th><th className="p-3">Situação</th><th className="p-3 text-right">Ações</th></tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {pastas.map((p) => (
                                <tr key={p.id} data-pasta={p.id} className="align-top">
                                    <td className="p-3">
                                        <p className="font-medium text-slate-900 dark:text-white">{p.nome}{!p.ativa && <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-xs text-slate-700 dark:bg-slate-700 dark:text-slate-200">desligada</span>}</p>
                                        <p className="break-all font-mono text-xs text-slate-600 dark:text-slate-300">{p.caminho}</p>
                                        <p className="text-xs text-slate-600 dark:text-slate-300">
                                            Lida por {nomeDisp(p.dispositivo_id)} · {p.acesso === 'restrito' ? 'só quem cura' : 'todo o órgão'}
                                            {p.colecoes_por_subpasta ? ' · subpastas viram coleções' : ''}{p.sem_ia ? ' · fora da IA' : p.analisar ? ' · com análise da IA' : ''}{p.permitir_original ? ' · original pelo SIGO (24 h)' : ''}
                                        </p>
                                    </td>
                                    <td className="p-3"><Situacao p={p} /></td>
                                    <td className="p-3">
                                        <div className="flex flex-wrap justify-end gap-2">
                                            <Button size="sm" variant="outline" disabled={!!ocupado || !p.ativa} onClick={() => varrer(p.id)}>
                                                {ocupado === p.id ? <Loader2 className="w-4 h-4 mr-1 animate-spin" aria-hidden /> : <FolderSync className="w-4 h-4 mr-1" aria-hidden />}Ler agora
                                            </Button>
                                            <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => setEditando(p)}>Editar</Button>
                                            <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => setExcluindo(p)}>Excluir</Button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            <div className="flex justify-end"><Button size="sm" variant="ghost" onClick={() => q.refetch()} disabled={q.isFetching}><RefreshCw className={`w-4 h-4 mr-1 ${q.isFetching ? 'animate-spin' : ''}`} aria-hidden />Atualizar</Button></div>
            <Alert><AlertDescription>
                Os arquivos da pasta não se editam no acervo: mude, mova ou apague na pasta e o acervo acompanha. Imagens e PDFs digitalizados (sem texto) entram só pelo nome.
                O original nunca sai da rede. Quem configura a pasta paga a IA (vetores e, se marcada, a análise) pelo orçamento.
            </AlertDescription></Alert>
            {editando && (
                <EditorPasta organization={organization} inicial={editando.id ? editando : null} dispositivos={dispositivos} fechar={() => setEditando(null)}
                    salvo={async () => { setEditando(null); toast.success('Pasta salva. O computador começa a ler em até um minuto, se estiver ligado.'); await q.refetch(); }} />
            )}
            {excluindo && (
                <Dialog open onOpenChange={(v) => !v && setExcluindo(null)}>
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>Excluir a pasta "{excluindo.nome}"?</DialogTitle>
                            <DialogDescription>Os arquivos que vieram dela saem do acervo (com a análise e os trechos). Nada muda na pasta da rede.</DialogDescription>
                        </DialogHeader>
                        <DialogFooter>
                            <Button variant="outline" onClick={() => setExcluindo(null)}>Cancelar</Button>
                            <Button variant="destructive" onClick={excluir}>Excluir</Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}
        </section>
    );
}
