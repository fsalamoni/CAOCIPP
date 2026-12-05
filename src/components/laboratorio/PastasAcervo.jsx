import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Cloud, FolderSync, Loader2, Plus, RefreshCw, Sparkles } from 'lucide-react';
import OrganizarPasta from './OrganizarPasta';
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
const VAZIA = { nome: '', dispositivo_id: '', caminho: '', colecoes_por_subpasta: true, acesso: 'orgao', etiquetas: [], sem_ia: false, analisar: false, permitir_original: false, receber_envios: false, ocr_local: false, ativa: true };

function EditorPasta({ organization, inicial, dispositivos, driveConectado, fechar, salvo }) {
    const [r, setR] = useState(() => ({ ...VAZIA, origem: dispositivos.length || !driveConectado ? 'rede' : 'drive', dispositivo_id: dispositivos[0]?.id || '', ...inicial }));
    const [etiquetas, setEtiquetas] = useState((inicial?.etiquetas || []).join(', '));
    const [ocupado, setOcupado] = useState(false);
    const [pastaDrive, setPastaDrive] = useState(null);
    const mudar = (campos) => setR((x) => ({ ...x, ...campos }));
    const drive = r.origem === 'drive';
    const conferir = async () => {
        setOcupado(true);
        try {
            const p = await labPastas(organization.id, 'drive_pasta', { link: r.caminho });
            setPastaDrive(p);
            if (!r.nome.trim()) mudar({ nome: p.nome.slice(0, 80) });
        } catch (e) { setPastaDrive(null); toast.error(e?.message || 'Não foi possível conferir a pasta.'); } finally { setOcupado(false); }
    };
    const salvar = async () => {
        setOcupado(true);
        try {
            const res = await labPastas(organization.id, 'salvar', { id: inicial?.id, regra: { ...r, etiquetas: etiquetas.split(',').map((x) => x.trim()).filter(Boolean) } });
            salvo(res.id, r.origem);
        } catch (e) { toast.error(e?.message || 'Não foi possível salvar'); setOcupado(false); }
    };
    return (
        <Dialog open onOpenChange={(v) => !v && !ocupado && fechar()}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{inicial?.id ? 'Editar pasta' : 'Nova pasta'}</DialogTitle>
                    <DialogDescription>{drive
                        ? 'Os arquivos continuam no Google Drive. O SIGO lê a pasta pela conta conectada, extrai o texto e guarda só o texto, para a busca e a IA.'
                        : 'Os arquivos continuam na pasta. O computador escolhido lê a pasta, extrai o texto e manda ao SIGO só o texto, para a busca e a IA.'}</DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    {!inicial?.id && (
                        <fieldset>
                            <legend className="text-sm font-medium text-slate-900 dark:text-white">Onde está a pasta</legend>
                            <div className="mt-1 flex flex-wrap gap-2">
                                <Button id="pasta-origem-rede" type="button" size="sm" variant={drive ? 'outline' : 'default'} aria-pressed={!drive} disabled={!dispositivos.length} onClick={() => mudar({ origem: 'rede', caminho: '' })}>Rede ou computador</Button>
                                <Button id="pasta-origem-drive" type="button" size="sm" variant={drive ? 'default' : 'outline'} aria-pressed={drive} disabled={!driveConectado} onClick={() => mudar({ origem: 'drive', caminho: '', permitir_original: false, receber_envios: false, ocr_local: false })}><Cloud className="mr-1 h-4 w-4" aria-hidden />Google Drive</Button>
                            </div>
                            {!driveConectado && <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">Google Drive: conecte a conta do órgão acima.</span>}
                        </fieldset>
                    )}
                    {drive && (
                        <label className="block text-sm font-medium text-slate-900 dark:text-white">Link da pasta no Google Drive
                            <div className="mt-1 flex gap-2">
                                <Input id="pasta-drive-link" className="font-mono" value={r.caminho} disabled={!!inicial?.id} onChange={(e) => { setPastaDrive(null); mudar({ caminho: e.target.value }); }} placeholder="https://drive.google.com/drive/folders/..." />
                                {!inicial?.id && <Button id="pasta-drive-conferir" type="button" variant="outline" disabled={ocupado || !r.caminho.trim()} onClick={conferir}>Conferir</Button>}
                            </div>
                            <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">
                                {pastaDrive ? <span className="text-emerald-700 dark:text-emerald-400">Pasta encontrada: {pastaDrive.nome}</span> : 'No Drive, abra a pasta e copie o endereço da barra do navegador. A conta conectada precisa ver a pasta.'}
                            </span>
                        </label>
                    )}
                    <label className="block text-sm font-medium text-slate-900 dark:text-white">Nome (como aparece no acervo)
                        <Input id="pasta-nome" className="mt-1" value={r.nome} maxLength={80} onChange={(e) => mudar({ nome: e.target.value })} placeholder="Ex.: Pareceres antigos" />
                    </label>
                    {!drive && <>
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
                    </>}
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
                    {!drive && <label className="flex items-start gap-2 text-sm text-slate-900 dark:text-white">
                        <Checkbox id="pasta-permitir-original" checked={r.permitir_original} onCheckedChange={(v) => mudar({ permitir_original: !!v })} />
                        <span>Permitir buscar o original pelo SIGO
                            <span className="block text-xs text-slate-500 dark:text-slate-400">Quem vê o documento pode pedir o arquivo (até 20 MB) ao computador da pasta. A cópia fica no SIGO por 24 horas e depois é apagada.</span>
                        </span>
                    </label>}
                    {!drive && <label className="flex items-start gap-2 text-sm text-slate-900 dark:text-white">
                        <Checkbox id="pasta-receber-envios" checked={r.receber_envios} onCheckedChange={(v) => mudar({ receber_envios: !!v })} />
                        <span>Receber envios pelo SIGO (subpasta "Entrada SIGO")
                            <span className="block text-xs text-slate-500 dark:text-slate-400">Quem envia ao acervo pode escolher esta pasta: o computador grava o arquivo na subpasta Entrada SIGO (cria arquivo novo, nunca substitui nem apaga) e ele entra no acervo pela leitura da pasta. O SIGO guarda o arquivo só até o computador gravar (no máximo 7 dias).</span>
                        </span>
                    </label>}
                    {!drive && <label className="flex items-start gap-2 text-sm text-slate-900 dark:text-white">
                        <Checkbox id="pasta-ocr-local" checked={!!r.ocr_local} onCheckedChange={(v) => mudar({ ocr_local: !!v })} />
                        <span>Ler imagens e PDF digitalizado no próprio computador (OCR, sem IA)
                            <span className="block text-xs text-slate-500 dark:text-slate-400">Sem custo e sem o arquivo sair da rede. Usa o leitor que o computador já tem: o do Windows 10 ou 11, ou o Tesseract, se estiver instalado; nada é instalado pelo SIGO. Lê até 50 páginas por arquivo e pode errar letras: o texto entra marcado como lido por OCR. Precisa do Conector 1.8.0 ou mais novo.</span>
                        </span>
                    </label>}
                    <label className="flex items-center gap-2 text-sm text-slate-900 dark:text-white">
                        <Switch id="pasta-ativa" checked={r.ativa} onCheckedChange={(v) => mudar({ ativa: v })} /> Pasta ligada
                    </label>
                    {inicial?.id && inicial.ativa && !r.ativa && <p role="alert" className="text-sm text-amber-800 dark:text-amber-300">Ao desligar, os arquivos desta pasta saem do acervo (com a análise e os trechos). Nada muda na pasta.</p>}
                </div>
                <DialogFooter>
                    <Button variant="outline" disabled={ocupado} onClick={fechar}>Cancelar</Button>
                    <Button id="pasta-salvar" disabled={ocupado || !r.nome.trim() || !r.caminho.trim() || (!drive && !r.dispositivo_id)} onClick={salvar}>{ocupado && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Salvar</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

/**
 * Google Drive do órgão (6.49): "Conectar com o Google" abre o login do Google numa janela; a volta
 * (/laboratorio/google-retorno.html) devolve o código por BroadcastChannel/postMessage e o servidor guarda o acesso.
 */
function ConexaoDrive({ organization, drive, recarregar }) {
    const [ocupado, setOcupado] = useState(false);
    const conectar = async () => {
        // A janela abre já no clique (o navegador bloqueia janela aberta depois de uma espera).
        const janela = window.open('about:blank', 'sigo-google-drive', 'width=520,height=680');
        setOcupado(true);
        try {
            const { url } = await labPastas(organization.id, 'drive_iniciar', { origem: window.location.origin });
            const state = new URL(url).searchParams.get('state');
            if (janela) janela.location.href = url; else window.location.assign(url);
            const dados = await new Promise((ok, falha) => {
                let canal = null;
                const fim = (x) => { window.removeEventListener('message', porMensagem); canal?.close(); clearInterval(vigia); ok(x); };
                const tratar = (d) => { if (d?.tipo === 'sigo-google-drive' && d.state === state) fim(d); };
                const porMensagem = (e) => { if (e.origin === window.location.origin) tratar(e.data); };
                window.addEventListener('message', porMensagem);
                try { canal = new BroadcastChannel('sigo-google-drive'); canal.onmessage = (e) => tratar(e.data); } catch { /* navegador antigo */ }
                const inicio = Date.now();
                const vigia = setInterval(() => { if (Date.now() - inicio > 10 * 60_000) { fim(null); falha(new Error('O tempo para entrar no Google acabou.')); } }, 5000);
            });
            if (!dados) return;
            if (dados.erro || !dados.code) { toast.error('A conexão com o Google foi cancelada.'); return; }
            const r = await labPastas(organization.id, 'drive_concluir', { state: dados.state, code: dados.code });
            toast.success(`Google Drive conectado${r.email ? ` (${r.email})` : ''}.`);
            await recarregar();
        } catch (e) {
            janela?.close();
            toast.error(e?.message || 'Não foi possível conectar.');
        } finally { setOcupado(false); }
    };
    const desconectar = async () => {
        setOcupado(true);
        try { await labPastas(organization.id, 'drive_desconectar'); toast.success('Google Drive desconectado. As pastas do Drive param de ser lidas.'); await recarregar(); } catch (e) { toast.error(e?.message || 'Não foi possível desconectar.'); } finally { setOcupado(false); }
    };
    const c = drive?.conexao;
    return (
        <div id="drive-conexao" className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="max-w-3xl space-y-1 text-sm">
                    <h4 className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white"><Cloud className="h-4 w-4" aria-hidden /> Google Drive</h4>
                    {!drive?.configurado ? (
                        <p className="text-slate-600 dark:text-slate-300">Ainda não disponível: o administrador da plataforma precisa cadastrar o acesso ao Google (Administração da plataforma › Laboratório › Google Drive).</p>
                    ) : c ? (
                        <p className="text-slate-700 dark:text-slate-200">Conectado{c.email ? <> como <strong>{c.email}</strong></> : ''}{c.por ? ` por ${c.por}` : ''}{c.em ? ` em ${dataHora(c.em)}` : ''}. O SIGO só lê (não muda nada no Drive) as pastas que você cadastrar abaixo.</p>
                    ) : (
                        <p className="text-slate-600 dark:text-slate-300">Conecte uma conta do Google do órgão para pôr pastas do Drive no acervo, sem baixar nem enviar nada à mão. O SIGO só lê.</p>
                    )}
                    {c?.erro && <p role="alert" className="text-red-700 dark:text-red-400">{c.erro}</p>}
                </div>
                {drive?.configurado && (c
                    ? <Button id="drive-desconectar" variant="outline" disabled={ocupado} onClick={desconectar}>{ocupado && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}Desconectar</Button>
                    : <Button id="drive-conectar" disabled={ocupado} onClick={conectar}>{ocupado ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Cloud className="mr-2 h-4 w-4" aria-hidden />}Conectar com o Google</Button>)}
            </div>
            {c?.erro && drive?.configurado && <Button className="mt-2" size="sm" variant="outline" disabled={ocupado} onClick={conectar}>Conectar de novo</Button>}
        </div>
    );
}

function Situacao({ p }) {
    const s = p.situacao;
    if (p.pendente && !p.ativa) return <span className="text-slate-600 dark:text-slate-300">Tirando os arquivos do acervo…</span>;
    if (!s?.varrida_em && !s?.erro) return <span className="text-slate-600 dark:text-slate-300">{p.origem === 'drive' ? 'Aguardando a primeira leitura (em até 5 minutos, ou use Ler agora).' : 'Aguardando o computador (a primeira leitura começa quando ele estiver ligado).'}</span>;
    return (
        <>
            {s.arquivos != null && <span className="block text-slate-900 dark:text-white">{s.arquivos.toLocaleString('pt-BR')} arquivo(s) na pasta</span>}
            {s.varrida_em && <span className="block text-xs text-slate-600 dark:text-slate-300">Lida em {dataHora(s.varrida_em)}{s.ultima ? ` · ${s.ultima.enviados_varredura} novo(s) ou mudado(s), ${s.ultima.removidos_varredura} removido(s)${s.ultima.sem_texto_varredura ? `, ${s.ultima.sem_texto_varredura} sem texto` : ''}${s.ultima.ocr_varredura ? `, ${s.ultima.ocr_varredura} lido(s) por OCR no computador` : ''}` : ''}</span>}
            {p.ocr_local && s.ultima?.ocr_sem_leitor && <span data-ocr-sem-leitor className="block text-xs text-amber-800 dark:text-amber-300">OCR ligado, mas o computador não tem leitor de imagens (Windows 10 ou 11, ou o Tesseract instalado): imagens e PDF digitalizado seguem só pelo nome.</span>}
            {s.erro && <span className="block text-xs text-red-700 dark:text-red-400">{s.erro}</span>}
            {p.ultima_entrada && <span className={`block text-xs ${p.ultima_entrada.erro ? 'text-red-700 dark:text-red-400' : 'text-slate-600 dark:text-slate-300'}`}>
                {p.ultima_entrada.erro ? `Envio de ${p.ultima_entrada.por} não gravado (${p.ultima_entrada.nome}): ${p.ultima_entrada.erro}` : `Último envio gravado: ${p.ultima_entrada.rel} (${p.ultima_entrada.por}, ${dataHora(p.ultima_entrada.em)})`}
            </span>}
        </>
    );
}

export function ConfigPastas({ organization }) {
    const q = useQuery({ queryKey: ['labPastas', organization.id], queryFn: () => labPastas(organization.id, 'estado') });
    const [editando, setEditando] = useState(null);
    const [excluindo, setExcluindo] = useState(null);
    const [organizando, setOrganizando] = useState(null);
    const [ocupado, setOcupado] = useState(null);
    const varrer = async (id) => {
        setOcupado(id);
        try {
            const r = await labPastas(organization.id, 'varrer', { id });
            const d = r?.drive;
            if (!d) toast.success('Pedido enviado: o computador lê a pasta em até um minuto, se estiver ligado.');
            else if (d.ocupada) toast.success('A pasta já está sendo lida. Atualize em instantes.');
            else if (d.erro) toast.error(d.erro);
            else toast.success(`Pasta lida: ${d.arquivos} arquivo(s), ${d.enviados_varredura} novo(s) ou mudado(s), ${d.removidos_varredura} removido(s)${d.incompleta ? '. O resto entra nos próximos minutos.' : '.'}`);
            await q.refetch();
        } catch (e) { toast.error(e?.message || 'Não foi possível pedir'); } finally { setOcupado(null); }
    };
    const excluir = async () => {
        const id = excluindo.id;
        setExcluindo(null);
        setOcupado(id);
        try { await labPastas(organization.id, 'excluir', { id }); toast.success('Pasta excluída. Os arquivos dela saem do acervo em alguns minutos.'); await q.refetch(); } catch (e) { toast.error(e?.message || 'Não foi possível excluir'); } finally { setOcupado(null); }
    };
    if (q.isLoading) return <p role="status" className="text-sm text-slate-600 dark:text-slate-300"><Loader2 className="mr-2 inline w-4 h-4 animate-spin" aria-hidden />Carregando…</p>;
    if (q.isError) return <ErroQuery q={q} />;
    const { pastas, dispositivos, pc_ligado: pcLigado, drive } = q.data;
    const nomeDisp = (id) => dispositivos.find((d) => d.id === id)?.nome || 'computador revogado';
    const driveConectado = !!drive?.conexao;
    return (
        <section className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="max-w-3xl space-y-1">
                    <h4 className="font-semibold text-slate-900 dark:text-white">Pastas da rede e do Google Drive</h4>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        Ponha no acervo os arquivos de uma pasta sem enviá-los à mão. Pasta da rede: um computador com acesso à pasta lê os arquivos,
                        extrai o texto ali mesmo e manda só o texto. Google Drive: o SIGO lê a pasta pela conta conectada. Arquivo novo ou mudado entra;
                        arquivo que sai da pasta vai para a lixeira do acervo. A leitura é a cada 15 minutos, ou na hora com o botão.
                    </p>
                </div>
                <Button id="pasta-nova" disabled={!dispositivos.length && !driveConectado} onClick={() => setEditando({})}><Plus className="w-4 h-4 mr-2" aria-hidden />Nova pasta</Button>
            </div>
            <ConexaoDrive organization={organization} drive={drive} recarregar={() => q.refetch()} />
            {!pcLigado && !!dispositivos.length && <Alert><AlertDescription>O Conector de PC está desligado no órgão. Ligue em Painel Administrativo › Laboratório › Automação para os computadores lerem as pastas da rede.</AlertDescription></Alert>}
            {!dispositivos.length && (
                <p className="rounded-md border border-dashed border-slate-300 p-4 text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">
                    Para pastas da rede: nenhum computador pareado no órgão. Na máquina que tem acesso à pasta, abra Laboratório › Automação › Meus computadores e instale o Conector de PC.
                </p>
            )}
            {(!!dispositivos.length || driveConectado) && !pastas.length && <p className="rounded-md border border-dashed border-slate-300 p-4 text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">Nenhuma pasta. O acervo tem só o que for enviado e as fontes internas.</p>}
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
                                            {p.origem === 'drive' ? `Google Drive${drive?.conexao?.email ? ` (${drive.conexao.email})` : ''}` : `Lida por ${nomeDisp(p.dispositivo_id)}`} · {p.acesso === 'restrito' ? 'só quem cura' : 'todo o órgão'}
                                            {p.colecoes_por_subpasta ? ' · subpastas viram coleções' : ''}{p.sem_ia ? ' · fora da IA' : p.analisar ? ' · com análise da IA' : ''}{p.permitir_original ? ' · original pelo SIGO (24 h)' : ''}{p.receber_envios ? ' · recebe envios (Entrada SIGO)' : ''}{p.ocr_local ? ' · OCR no computador' : ''}
                                        </p>
                                    </td>
                                    <td className="p-3"><Situacao p={p} /></td>
                                    <td className="p-3">
                                        <div className="flex flex-wrap justify-end gap-2">
                                            <Button size="sm" variant="outline" disabled={!!ocupado || !p.ativa} onClick={() => varrer(p.id)}>
                                                {ocupado === p.id ? <Loader2 className="w-4 h-4 mr-1 animate-spin" aria-hidden /> : <FolderSync className="w-4 h-4 mr-1" aria-hidden />}Ler agora
                                            </Button>
                                            {p.origem !== 'drive' && (
                                                <Button size="sm" variant="outline" disabled={!!ocupado || !p.ativa} onClick={() => setOrganizando(p)} data-organizar-pasta={p.id}>
                                                    <Sparkles className="w-4 h-4 mr-1" aria-hidden />Organizar com IA
                                                </Button>
                                            )}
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
                Os arquivos da pasta não se editam no acervo: mude, mova ou apague na pasta e o acervo acompanha. Para padronizar nomes e subpastas pela análise da IA, use Organizar com IA. Imagens e PDFs digitalizados (sem texto) entram só pelo nome, a não ser que a pasta da rede tenha a leitura no próprio computador (OCR) ligada.
                O original fica na rede ou no Drive (do Drive, quem vê o item baixa o original na hora). Quem configura a pasta paga a IA (vetores e, se marcada, a análise) pelo orçamento.
            </AlertDescription></Alert>
            {editando && (
                <EditorPasta organization={organization} inicial={editando.id ? editando : null} dispositivos={dispositivos} driveConectado={driveConectado} fechar={() => setEditando(null)}
                    salvo={async (_, origem) => { setEditando(null); toast.success(origem === 'drive' ? 'Pasta salva. O SIGO começa a ler em até 5 minutos (ou use Ler agora).' : 'Pasta salva. O computador começa a ler em até um minuto, se estiver ligado.'); await q.refetch(); }} />
            )}
            {organizando && <OrganizarPasta organization={organization} pasta={organizando} fechar={() => setOrganizando(null)} />}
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
