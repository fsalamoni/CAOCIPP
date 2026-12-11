import React, { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BookOpen, Copy, Download, FileText, FolderPlus, Loader2, Pencil, RotateCcw, Search, Sparkles, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import EmptyState from '@/components/ui/EmptyState';
import ErroQuery from '@/components/secretaria/ErroQuery';
import VisorPdf from '@/components/secretaria/VisorPdf';
import { baixarResposta, prepararEnvio } from '@/services/secretariaService';
import { TIPOS_ACERVO, labAcervo, mimeAcervo } from '@/services/laboratorioService';
import { AbaAnalise, AnaliseLoteDialog, SeloIA, useProcessarFila } from './AnaliseIA';
import WikiDialog from './WikiAcervo';
import { createPageUrl } from '@/utils';
import { abaDoRegistro } from '@/lib/camposProcesso';
import JurimetriaPagination from '@/components/organization/jurimetria/JurimetriaPagination';

const SEL = 'block w-full rounded-md border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white';
const CATEGORIAS = { pdf: 'PDF', texto: 'Texto', planilha: 'Planilha', apresentacao: 'Apresentação', imagem: 'Imagem', outro: 'Outro' };
/** Endereço do registro de origem de um item de fonte interna (o módulo confere o acesso de novo). */
const linkDaFonte = (orgId, f) => (f.modulo === 'pe'
    ? `${createPageUrl('ProcessoEletronico')}?org=${encodeURIComponent(orgId)}&p=${encodeURIComponent(f.registro_id)}`
    : `${createPageUrl('Organization')}?id=${encodeURIComponent(orgId)}&tab=${encodeURIComponent(abaDoRegistro({ modulo: f.modulo }))}&abrir=${encodeURIComponent(f.registro_id)}`);
const ACESSOS = { orgao: 'Todo o órgão', pessoas: 'Pessoas escolhidas', restrito: 'Restrito (quem enviou e quem cura)' };
const ACOES = { enviado: 'Enviado', nova_versao: 'Nova versão', editado: 'Dados editados', excluido: 'Enviado à lixeira', restaurado: 'Restaurado' };
const ACEITOS = Object.keys(TIPOS_ACERVO).map((e) => `.${e}`).join(',');

const data = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '');
const dataHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
const dataDoc = (s) => (s ? s.split('-').reverse().join('/') : '');
const tamanho = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round((n || 0) / 1024))} KB`);
const etiquetasDe = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);

/** Campos de metadados, usados no envio e na edição. */
function Metadados({ v, set, estado, umArquivo = true }) {
    const cols = estado.colecoes;
    const alternar = (lista, id) => (lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id]);
    return (
        <div className="grid gap-3 sm:grid-cols-2">
            {umArquivo && (
                <label className="sm:col-span-2 text-sm font-medium text-slate-900 dark:text-white">Título
                    <Input className="mt-1" value={v.titulo} onChange={(e) => set({ ...v, titulo: e.target.value })} placeholder="Em branco: o nome do arquivo" maxLength={300} />
                </label>
            )}
            <label className="sm:col-span-2 text-sm font-medium text-slate-900 dark:text-white">Descrição
                <Textarea className="mt-1" rows={2} value={v.descricao} onChange={(e) => set({ ...v, descricao: e.target.value })} maxLength={2000} />
            </label>
            <label className="text-sm font-medium text-slate-900 dark:text-white">Data do documento
                <Input type="date" className="mt-1" value={v.data_documento} onChange={(e) => set({ ...v, data_documento: e.target.value })} />
            </label>
            <label className="text-sm font-medium text-slate-900 dark:text-white">Etiquetas (separe por vírgula)
                <Input className="mt-1" value={v.etiquetas} onChange={(e) => set({ ...v, etiquetas: e.target.value })} placeholder="ex.: ANPC, contratos" />
            </label>
            <fieldset className="sm:col-span-2">
                <legend className="text-sm font-medium text-slate-900 dark:text-white">Coleções</legend>
                {cols.length
                    ? <div className="mt-1 flex flex-wrap gap-3">{cols.map((c) => (
                        <label key={c.id} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                            <Checkbox checked={v.colecoes.includes(c.id)} onCheckedChange={() => set({ ...v, colecoes: alternar(v.colecoes, c.id) })} /> {c.nome}
                        </label>
                    ))}</div>
                    : <p className="text-sm text-slate-500 dark:text-slate-400">Nenhuma coleção criada. Quem cura o acervo cria em "Coleções".</p>}
            </fieldset>
            <label className="sm:col-span-2 text-sm font-medium text-slate-900 dark:text-white">Quem vê
                <select className={`${SEL} mt-1`} value={v.acesso.modo} onChange={(e) => set({ ...v, acesso: { modo: e.target.value, uids: v.acesso.uids } })}>
                    {Object.entries(ACESSOS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                </select>
            </label>
            {v.acesso.modo === 'pessoas' && (
                <fieldset className="sm:col-span-2 max-h-40 overflow-y-auto rounded-md border border-slate-200 p-2 dark:border-slate-700">
                    <legend className="px-1 text-xs text-slate-500 dark:text-slate-400">Pessoas que veem (quem cura o acervo sempre vê)</legend>
                    {estado.membros.map((m) => (
                        <label key={m.uid} className="flex items-center gap-2 py-0.5 text-sm text-slate-700 dark:text-slate-200">
                            <Checkbox checked={v.acesso.uids.includes(m.uid)} onCheckedChange={() => set({ ...v, acesso: { modo: 'pessoas', uids: alternar(v.acesso.uids, m.uid) } })} /> {m.nome}
                        </label>
                    ))}
                </fieldset>
            )}
            <label className="sm:col-span-2 flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
                <Checkbox className="mt-0.5" checked={!!v.sem_ia} onCheckedChange={(x) => set({ ...v, sem_ia: x === true })} />
                <span>Não enviar à IA<span className="block text-xs text-slate-500 dark:text-slate-400">O documento fica fora da leitura de imagens, da classificação e da ementa automáticas.</span></span>
            </label>
        </div>
    );
}

const metaVazio = (estado) => ({ titulo: '', descricao: '', data_documento: '', etiquetas: '', colecoes: [], acesso: { modo: estado.config.acesso_padrao, uids: [] }, sem_ia: false });
const metaParaServidor = (v) => ({ ...v, etiquetas: etiquetasDe(v.etiquetas) });

/** Envio de um ou mais arquivos (ZIP vira um documento por arquivo). */
function EnviarDialog({ orgId, estado, aberto, fechar, aoEnviar }) {
    const [arquivos, setArquivos] = useState([]);
    const [meta, setMeta] = useState(() => metaVazio(estado));
    const [progresso, setProgresso] = useState(null);
    const [resultado, setResultado] = useState(null);
    // Entrada SIGO (6.50): '' guarda no SIGO; o id de uma pasta da rede manda o arquivo para a subpasta Entrada SIGO dela.
    const [destino, setDestino] = useState('');
    const destinos = estado.destinos_pasta || [];
    const limite = estado.config.max_mb;

    const reiniciar = () => { setArquivos([]); setMeta(metaVazio(estado)); setProgresso(null); setResultado(null); setDestino(''); };
    const sair = () => { if (!progresso) { reiniciar(); fechar(); } };

    const enviarUm = async (file, forcar = false) => {
        const mime = mimeAcervo(file.name);
        const env = await prepararEnvio(file, { mime, tipos: [mime], onProgresso: (f) => setProgresso((p) => ({ ...p, fracao: f })) });
        return labAcervo(orgId, 'enviar', {
            ...(env.envio ? { envio: env.envio } : { base64: env.base64 }), mime, nome_arquivo: file.name, forcar,
            ...metaParaServidor(meta), titulo: arquivos.length === 1 ? meta.titulo : '', ...(destino ? { pasta_destino: destino } : {}),
        });
    };

    const enviar = async (lista = arquivos, forcar = false) => {
        const total = { criados: [], duplicados: [], recusados: [], na_fila: 0, entradas: [], pasta: '' };
        for (const [i, file] of lista.entries()) {
            setProgresso({ atual: i + 1, total: lista.length, nome: file.name, fracao: 0 });
            try {
                if (!mimeAcervo(file.name)) throw new Error('tipo não aceito');
                if (file.size > limite * 1048576) throw new Error(`acima de ${limite} MB`);
                const r = await enviarUm(file, forcar);
                total.criados.push(...r.criados);
                total.duplicados.push(...r.duplicados.map((d) => ({ ...d, file })));
                total.recusados.push(...r.recusados);
                total.na_fila += r.na_fila || 0;
                if (r.entradas) { total.entradas.push(...r.entradas); total.pasta = r.pasta; total.computador = r.computador; }
            } catch (e) { total.recusados.push({ nome: file.name, motivo: e?.message || 'falhou' }); }
        }
        setProgresso(null);
        setResultado((ant) => (forcar && ant ? { ...ant, criados: [...ant.criados, ...total.criados], duplicados: [] } : total));
        if (total.criados.length) { toast.success(`${total.criados.length} documento(s) no acervo.`); aoEnviar(total.na_fila); }
        if (total.entradas.length) toast.success(`${total.entradas.length} arquivo(s) enviado(s) para a pasta ${total.pasta}.`);
    };

    return (
        <Dialog open={aberto} onOpenChange={(v) => { if (!v) sair(); }}>
            <DialogContent className="w-[calc(100vw-1rem)] sm:max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Enviar ao acervo</DialogTitle>
                    <DialogDescription>PDF, Word, LibreOffice, RTF, texto, Markdown, HTML, planilhas, apresentações, e-mail (.eml e .msg), imagens ou ZIP. Até {limite} MB por arquivo. O original fica intacto.</DialogDescription>
                </DialogHeader>
                {resultado ? (
                    <div className="space-y-3 text-sm">
                        {resultado.entradas.length > 0 ? (
                            <p id="acervo-entrada-resultado" className="text-slate-900 dark:text-white">{resultado.entradas.length} arquivo(s) enviado(s) para a pasta <strong>{resultado.pasta}</strong>. O computador {resultado.computador ? `"${resultado.computador}" ` : ''}grava na subpasta Entrada SIGO (em até um minuto, se estiver ligado) e o documento aparece no acervo depois da leitura da pasta. Nada fica guardado no SIGO.</p>
                        ) : (
                            <p className="text-slate-900 dark:text-white">{resultado.criados.length} documento(s) enviado(s).{resultado.na_fila ? ` ${resultado.na_fila} foram à fila da IA; a análise aparece na lista em alguns minutos.` : ''}</p>
                        )}
                        {resultado.duplicados.length > 0 && (
                            <Alert><AlertDescription>
                                <p className="font-medium">Já estão no acervo (mesmo conteúdo):</p>
                                <ul className="list-disc pl-5">{resultado.duplicados.map((d) => <li key={d.nome}>{d.nome}: "{d.existente.titulo}"{d.existente.na_lixeira ? ' (na lixeira)' : ''}</li>)}</ul>
                                {resultado.duplicados.every((d) => d.file) && (
                                    <Button size="sm" variant="outline" className="mt-2" onClick={() => enviar(resultado.duplicados.map((d) => d.file), true)}>Enviar mesmo assim</Button>
                                )}
                            </AlertDescription></Alert>
                        )}
                        {resultado.recusados.length > 0 && (
                            <Alert variant="destructive"><AlertDescription>
                                <p className="font-medium">Não enviados:</p>
                                <ul className="list-disc pl-5">{resultado.recusados.map((r, i) => <li key={i}>{r.nome}: {r.motivo}</li>)}</ul>
                            </AlertDescription></Alert>
                        )}
                        <DialogFooter>
                            <Button variant="outline" onClick={reiniciar}>Enviar outros</Button>
                            <Button onClick={sair}>Concluir</Button>
                        </DialogFooter>
                    </div>
                ) : (
                    <div className="space-y-4">
                        <label className="block text-sm font-medium text-slate-900 dark:text-white">Arquivos
                            <input type="file" multiple accept={ACEITOS} disabled={!!progresso}
                                onChange={(e) => setArquivos([...e.target.files])}
                                className="mt-1 block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:text-indigo-700 dark:file:bg-indigo-950 dark:file:text-indigo-200" />
                        </label>
                        {arquivos.length > 0 && <p className="text-xs text-slate-500 dark:text-slate-400">{arquivos.length} arquivo(s): {arquivos.map((f) => f.name).join(', ')}</p>}
                        {destinos.length > 0 && (
                            <label className="block text-sm font-medium text-slate-900 dark:text-white">Onde guardar o original
                                <select id="acervo-destino" className="mt-1 block w-full rounded-md border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white" value={destino} disabled={!!progresso} onChange={(e) => setDestino(e.target.value)}>
                                    <option value="">No SIGO (como sempre)</option>
                                    {destinos.map((d) => <option key={d.id} value={d.id}>Na pasta da rede "{d.nome}" (subpasta Entrada SIGO)</option>)}
                                </select>
                                <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">Na pasta da rede, o arquivo fica só lá: o computador da pasta o grava e o acervo o lê como os outros arquivos da pasta, com o acesso, as etiquetas e a IA definidos para a pasta.</span>
                            </label>
                        )}
                        {!destino && <Metadados v={meta} set={setMeta} estado={estado} umArquivo={arquivos.length <= 1} />}
                        {progresso && (
                            <div role="status" className="text-sm text-slate-700 dark:text-slate-200">
                                <Loader2 className="mr-2 inline w-4 h-4 animate-spin" aria-hidden />
                                Enviando {progresso.atual} de {progresso.total}: {progresso.nome} {progresso.fracao ? `(${Math.round(progresso.fracao * 100)}%)` : ''}
                                <span className="block text-xs text-slate-500 dark:text-slate-400">Extraindo o texto e preparando a leitura; arquivos grandes levam alguns minutos.</span>
                            </div>
                        )}
                        <DialogFooter>
                            <Button variant="outline" disabled={!!progresso} onClick={sair}>Cancelar</Button>
                            <Button disabled={!arquivos.length || !!progresso || (!destino && meta.acesso.modo === 'pessoas' && !meta.acesso.uids.length)} onClick={() => enviar()}>Enviar</Button>
                        </DialogFooter>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}

/** Um documento: visor, texto extraído, dados, versões e histórico. */
export function DocumentoDialog({ orgId, estado, id, lixeira, fechar, aoMudar, aoFila, pagina = 0 }) {
    const qc = useQueryClient();
    // Pasta da rede: enquanto o original pedido não chega, confere a cada 4 s (o computador busca a cada 10 s).
    const q = useQuery({
        queryKey: ['lab-acervo-doc', orgId, id], queryFn: () => labAcervo(orgId, 'abrir', { id, lixeira }), enabled: !!id, retry: false,
        refetchInterval: (query) => (query.state.data?.pasta?.original_pedido ? 4000 : false),
    });
    const [aba, setAba] = useState('documento');
    const [formato, setFormato] = useState('markdown');
    const visor = useQuery({
        queryKey: ['lab-acervo-visor', orgId, id, q.data?.versao],
        queryFn: () => labAcervo(orgId, 'baixar', { id, formato: 'leitura', lixeira }),
        enabled: !!q.data?.arquivo?.tem_leitura && aba === 'documento', retry: false, staleTime: 300_000,
    });
    const texto = useQuery({
        queryKey: ['lab-acervo-texto', orgId, id, q.data?.versao, formato],
        queryFn: () => labAcervo(orgId, 'texto', { id, formato }),
        enabled: !!q.data?.arquivo?.tem_texto && aba === 'texto', retry: false,
    });
    const [edicao, setEdicao] = useState(null);
    const [ocupado, setOcupado] = useState('');
    const novaVersao = useRef(null);
    const d = q.data;

    const executar = async (chave, fn, ok) => {
        setOcupado(chave);
        try { await fn(); if (ok) toast.success(ok); return true; } catch (e) { toast.error(e?.message || 'Não foi possível concluir'); return false; } finally { setOcupado(''); }
    };
    const baixar = (f, versao_id) => executar(`baixar-${f}`, async () => baixarResposta(await labAcervo(orgId, 'baixar', { id, formato: f, versao_id, lixeira })));
    const recarregar = async () => { await qc.invalidateQueries({ queryKey: ['lab-acervo-doc', orgId, id] }); aoMudar(); };
    const salvar = () => executar('salvar', () => labAcervo(orgId, 'editar', { id, ...metaParaServidor(edicao) }), 'Dados salvos.').then(async (ok) => { if (ok) { setEdicao(null); await recarregar(); } });
    const enviarVersao = async (file) => {
        const mime = mimeAcervo(file?.name);
        if (!file || !mime) { toast.error('Tipo de arquivo não aceito.'); return; }
        await executar('versao', async () => {
            const env = await prepararEnvio(file, { mime, tipos: [mime] });
            const r = await labAcervo(orgId, 'enviar', { ...(env.envio ? { envio: env.envio } : { base64: env.base64 }), mime, nome_arquivo: file.name, doc_id: id });
            if (r.na_fila) aoFila();
        }, 'Nova versão enviada.').then((ok) => ok && recarregar());
    };
    const excluir = () => executar('excluir', () => labAcervo(orgId, 'excluir', { id }), 'Enviado à lixeira.').then((ok) => { if (ok) { aoMudar(); fechar(); } });

    return (
        <Dialog open={!!id} onOpenChange={(v) => { if (!v) fechar(); }}>
            <DialogContent className="w-[calc(100vw-1rem)] sm:max-w-6xl max-h-[94vh] overflow-y-auto">
                {q.isLoading && <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</div>}
                {q.isError && <ErroQuery q={q} />}
                {d && (
                    <>
                        <DialogHeader>
                            <DialogTitle className="pr-6">{d.titulo}</DialogTitle>
                            <DialogDescription>
                                {d.fonte
                                    ? <>De {d.fonte.rotulo}{d.data_documento ? ` · de ${dataDoc(d.data_documento)}` : ''} · {d.enviado_por}. Quem vê aqui é quem vê no módulo de origem.</>
                                    : d.pasta
                                        ? <>Da pasta {d.pasta.nome} · {CATEGORIAS[d.categoria]} · {tamanho(d.tamanho)}{d.data_documento ? ` · modificado em ${dataDoc(d.data_documento)}` : ''}. {d.pasta.drive ? 'O original fica no Google Drive.' : <>O original fica na pasta da rede: <span className="break-all font-mono">{d.pasta.caminho}</span></>}</>
                                        : <>{CATEGORIAS[d.categoria]} · {tamanho(d.tamanho)}{d.data_documento ? ` · de ${dataDoc(d.data_documento)}` : ''} · enviado por {d.enviado_por} em {data(d.criado_em)}{d.versao > 1 ? ` · versão ${d.versao}` : ''}</>}
                            </DialogDescription>
                        </DialogHeader>
                        {d.aviso && <Alert><AlertDescription>{d.aviso}</AlertDescription></Alert>}
                        {d.pasta?.original_pedido && <p role="status" className="text-sm text-indigo-700 dark:text-indigo-300">Pedido ao computador da pasta. O original chega em até um minuto, se ele estiver ligado; pode fechar e voltar depois.</p>}
                        {d.pasta?.original_ate && <p role="status" className="text-sm text-slate-600 dark:text-slate-300">Original disponível no SIGO até {new Date(d.pasta.original_ate).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}. Depois sai daqui; o arquivo segue na pasta.</p>}
                        {d.pasta?.original_erro && <p role="alert" className="text-sm text-red-700 dark:text-red-400">O original não veio: {d.pasta.original_erro}</p>}
                        <div className="flex flex-wrap gap-2">
                            {d.fonte && <Button size="sm" asChild><a href={linkDaFonte(orgId, d.fonte)}>Abrir em {d.fonte.rotulo}</a></Button>}
                            {d.pasta?.drive && <Button id="acervo-abrir-drive" size="sm" variant="outline" asChild><a href={d.pasta.caminho} target="_blank" rel="noopener noreferrer">Abrir no Google Drive</a></Button>}
                            {d.pasta && !d.pasta.drive && (
                                <Button id="acervo-copiar-caminho" size="sm" variant="outline" className="gap-1.5"
                                    onClick={() => navigator.clipboard.writeText(d.pasta.caminho).then(() => toast.success('Caminho copiado: cole no Explorador de Arquivos.'), () => toast.error('Não foi possível copiar. Selecione o caminho acima.'))}>
                                    <Copy className="w-4 h-4" aria-hidden /> Copiar o caminho
                                </Button>
                            )}
                            {d.pasta?.pode_buscar && !d.arquivo.tem_original && (
                                <Button id="acervo-buscar-original" size="sm" className="gap-1.5" disabled={!!ocupado || !!d.pasta.original_pedido}
                                    onClick={() => executar('buscar-original', async () => { await labAcervo(orgId, 'pedir_original', { id }); await qc.invalidateQueries({ queryKey: ['lab-acervo-doc', orgId, id] }); })}>
                                    {(ocupado === 'buscar-original' || d.pasta.original_pedido) ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Download className="w-4 h-4" aria-hidden />}
                                    {d.pasta.original_pedido ? 'Buscando o original…' : 'Buscar o original'}
                                </Button>
                            )}
                            {((!d.fonte && !d.pasta) || d.arquivo.tem_original) && <Button size="sm" variant="outline" className="gap-1.5" disabled={!!ocupado} onClick={() => baixar('original')}><Download className="w-4 h-4" aria-hidden /> Original</Button>}
                            {d.arquivo.tem_leitura && <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => baixar('leitura')}>PDF de leitura</Button>}
                            {d.arquivo.tem_texto && ['json', 'markdown', 'texto'].map((f) => (
                                <Button key={f} size="sm" variant="outline" disabled={!!ocupado} onClick={() => baixar(f)}>{f === 'json' ? 'Texto em JSON' : f === 'markdown' ? 'Markdown' : 'Texto simples'}</Button>
                            ))}
                            {!lixeira && d.pode_editar && (
                                <>
                                    <Button size="sm" variant="outline" className="gap-1.5" disabled={!!ocupado} onClick={() => novaVersao.current?.click()}>
                                        {ocupado === 'versao' ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Upload className="w-4 h-4" aria-hidden />} Nova versão
                                    </Button>
                                    <input ref={novaVersao} type="file" accept={ACEITOS.replace(',.zip', '')} className="hidden" aria-label="Arquivo da nova versão"
                                        onChange={(e) => { enviarVersao(e.target.files?.[0]); e.target.value = ''; }} />
                                    <AlertDialog>
                                        <AlertDialogTrigger asChild>
                                            <Button size="sm" variant="outline" className="gap-1.5 text-red-700 dark:text-red-300" disabled={!!ocupado}><Trash2 className="w-4 h-4" aria-hidden /> Excluir</Button>
                                        </AlertDialogTrigger>
                                        <AlertDialogContent>
                                            <AlertDialogHeader>
                                                <AlertDialogTitle>Enviar à lixeira?</AlertDialogTitle>
                                                <AlertDialogDescription>O documento sai das buscas. Quem cura o acervo pode restaurar em até {estado.config.lixeira_dias} dias; depois disso ele é apagado de vez.</AlertDialogDescription>
                                            </AlertDialogHeader>
                                            <AlertDialogFooter>
                                                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                                <AlertDialogAction onClick={excluir}>Enviar à lixeira</AlertDialogAction>
                                            </AlertDialogFooter>
                                        </AlertDialogContent>
                                    </AlertDialog>
                                </>
                            )}
                        </div>
                        <Tabs value={aba} onValueChange={setAba}>
                            <TabsList className="flex h-auto flex-wrap justify-start">
                                <TabsTrigger value="documento">Documento</TabsTrigger>
                                <TabsTrigger value="texto">Texto extraído</TabsTrigger>
                                <TabsTrigger value="analise">Análise</TabsTrigger>
                                <TabsTrigger value="dados">Dados</TabsTrigger>
                                <TabsTrigger value="historico">Versões e histórico</TabsTrigger>
                            </TabsList>
                            <TabsContent value="documento">
                                {!d.arquivo.tem_leitura && <p className="text-sm text-slate-600 dark:text-slate-300">{d.fonte ? <>Este item vem de {d.fonte.rotulo}: veja o texto na aba Texto extraído ou <a className="text-indigo-700 underline dark:text-indigo-300" href={linkDaFonte(orgId, d.fonte)}>abra no módulo de origem</a>.</> : d.pasta?.drive ? 'O original está no Google Drive: veja o texto na aba Texto extraído, baixe o Original acima ou abra no Google Drive.' : d.pasta ? `O original está na pasta da rede: veja o texto na aba Texto extraído${d.arquivo.tem_original ? ', baixe o Original acima' : d.pasta.pode_buscar ? ', use "Buscar o original"' : ''} ou abra o arquivo pelo caminho, num computador com acesso à pasta.` : 'Este arquivo não tem versão de leitura. Baixe o original.'}</p>}
                                {visor.isLoading && <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Abrindo o documento…</div>}
                                {visor.isError && <ErroQuery q={visor} />}
                                {visor.data && <VisorPdf fonte={visor.data} titulo={d.titulo} onBaixar={() => baixar('leitura')} className="h-[65vh]" pagina={pagina} />}
                            </TabsContent>
                            <TabsContent value="texto" className="space-y-2">
                                {!d.arquivo.tem_texto
                                    ? <p className="text-sm text-slate-600 dark:text-slate-300">Sem texto extraído (imagem, PDF digitalizado ou arquivo que não abriu). Com o leitor de imagens configurado, a IA lê e o texto aparece aqui; veja a aba Análise.</p>
                                    : (
                                        <>
                                            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">Formato
                                                <select className={`${SEL} w-auto`} value={formato} onChange={(e) => setFormato(e.target.value)}>
                                                    <option value="markdown">Markdown</option>
                                                    <option value="texto">Texto simples</option>
                                                    <option value="json">JSON estruturado</option>
                                                </select>
                                            </label>
                                            {texto.isLoading && <div role="status" className="text-sm text-slate-600 dark:text-slate-300">Carregando…</div>}
                                            {texto.isError && <ErroQuery q={texto} />}
                                            {texto.data && (texto.data.vazio
                                                ? <p className="text-sm text-slate-600 dark:text-slate-300">O arquivo não tem texto selecionável (por exemplo, PDF digitalizado).</p>
                                                : <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">{texto.data.conteudo}</pre>)}
                                        </>
                                    )}
                            </TabsContent>
                            <TabsContent value="analise">
                                <AbaAnalise orgId={orgId} estado={estado} doc={lixeira ? { ...d, pode_editar: false, pode_revisar: false } : d} aoMudar={aoMudar} />
                            </TabsContent>
                            <TabsContent value="dados" className="space-y-3">
                                {edicao ? (
                                    <>
                                        <Metadados v={edicao} set={setEdicao} estado={estado} />
                                        <div className="flex gap-2">
                                            <Button variant="outline" onClick={() => setEdicao(null)}>Cancelar</Button>
                                            <Button disabled={!!ocupado || !edicao.titulo.trim() || (edicao.acesso.modo === 'pessoas' && !edicao.acesso.uids.length)} onClick={salvar}>
                                                {ocupado === 'salvar' && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Salvar
                                            </Button>
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[12rem_1fr]">
                                            <dt className="text-slate-500 dark:text-slate-400">Descrição</dt><dd className="text-slate-900 dark:text-white">{d.descricao || '—'}</dd>
                                            <dt className="text-slate-500 dark:text-slate-400">Coleções</dt><dd className="text-slate-900 dark:text-white">{d.colecoes.map((c) => estado.colecoes.find((x) => x.id === c)?.nome).filter(Boolean).join(', ') || '—'}</dd>
                                            <dt className="text-slate-500 dark:text-slate-400">Etiquetas</dt><dd className="text-slate-900 dark:text-white">{d.etiquetas.join(', ') || '—'}</dd>
                                            <dt className="text-slate-500 dark:text-slate-400">Quem vê</dt><dd className="text-slate-900 dark:text-white">{ACESSOS[d.acesso.modo]}{d.acesso.modo === 'pessoas' ? `: ${d.acesso.uids.map((u) => estado.membros.find((m) => m.uid === u)?.nome || 'pessoa removida').join(', ')}` : ''}</dd>
                                            <dt className="text-slate-500 dark:text-slate-400">IA</dt><dd className="text-slate-900 dark:text-white">{d.sem_ia ? 'Não vai à IA' : 'Pode ir à IA'}</dd>
                                            <dt className="text-slate-500 dark:text-slate-400">Arquivo</dt><dd className="text-slate-900 dark:text-white break-all">{d.arquivo.nome}{d.arquivo.paginas ? ` · ${d.arquivo.paginas} página(s)` : ''}</dd>
                                            <dt className="text-slate-500 dark:text-slate-400">SHA-256</dt><dd className="font-mono text-xs text-slate-700 dark:text-slate-300 break-all">{d.arquivo.sha256}</dd>
                                        </dl>
                                        {!lixeira && d.pode_editar && (
                                            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEdicao({
                                                titulo: d.titulo, descricao: d.descricao, data_documento: d.data_documento || '', etiquetas: d.etiquetas.join(', '), colecoes: d.colecoes, acesso: d.acesso, sem_ia: d.sem_ia,
                                            })}><Pencil className="w-4 h-4" aria-hidden /> Editar dados</Button>
                                        )}
                                    </>
                                )}
                            </TabsContent>
                            <TabsContent value="historico" className="space-y-4">
                                <section>
                                    <h4 className="font-semibold text-slate-900 dark:text-white">Versões anteriores</h4>
                                    {d.versoes.length ? (
                                        <ul className="mt-1 divide-y divide-slate-100 dark:divide-slate-800">
                                            {d.versoes.map((v) => (
                                                <li key={v.id} className="flex flex-wrap items-center gap-2 py-2 text-sm text-slate-700 dark:text-slate-200">
                                                    <span className="font-medium">Versão {v.versao}</span> {v.nome} · {tamanho(v.tamanho)} · {v.por} em {dataHora(v.em)}
                                                    <Button size="sm" variant="outline" className="ml-auto" disabled={!!ocupado} onClick={() => baixar('original', v.id)}>Baixar</Button>
                                                </li>
                                            ))}
                                        </ul>
                                    ) : <p className="text-sm text-slate-500 dark:text-slate-400">Só a versão atual.</p>}
                                </section>
                                <section>
                                    <h4 className="font-semibold text-slate-900 dark:text-white">Histórico</h4>
                                    <ul className="mt-1 space-y-1 text-sm text-slate-700 dark:text-slate-200">
                                        {d.historico.map((h, i) => <li key={i}>{dataHora(h.em)}: {ACOES[h.acao] || h.acao}{h.versao ? ` ${h.versao}` : ''} por {h.por}{h.nome ? ` (${h.nome})` : ''}</li>)}
                                    </ul>
                                </section>
                            </TabsContent>
                        </Tabs>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}

/** Coleções do órgão (quem cura). */
function ColecoesDialog({ orgId, estado, aberto, fechar, aoMudar }) {
    const [nova, setNova] = useState('');
    const [editando, setEditando] = useState(null);
    const [ocupado, setOcupado] = useState(false);
    const salvar = async (extra, ok) => {
        setOcupado(true);
        try { await labAcervo(orgId, extra.excluir ? 'colecao_excluir' : 'colecao_salvar', extra); toast.success(ok); await aoMudar(); return true; } catch (e) { toast.error(e?.message || 'Não foi possível salvar'); return false; } finally { setOcupado(false); }
    };
    return (
        <Dialog open={aberto} onOpenChange={(v) => { if (!v) fechar(); }}>
            <DialogContent className="w-[calc(100vw-1rem)] sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Coleções</DialogTitle>
                    <DialogDescription>Agrupam documentos (um documento pode estar em várias). Excluir uma coleção não apaga os documentos.</DialogDescription>
                </DialogHeader>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {estado.colecoes.map((c) => (
                        <li key={c.id} className="flex items-center gap-2 py-2">
                            {editando?.id === c.id
                                ? <Input value={editando.nome} onChange={(e) => setEditando({ ...editando, nome: e.target.value })} aria-label="Nome da coleção" />
                                : <span className="flex-1 text-sm text-slate-900 dark:text-white">{c.nome}</span>}
                            {editando?.id === c.id
                                ? <Button size="sm" disabled={ocupado || !editando.nome.trim()} onClick={() => salvar({ id: c.id, nome: editando.nome }, 'Coleção renomeada.').then((ok) => ok && setEditando(null))}>Salvar</Button>
                                : <Button size="sm" variant="ghost" aria-label={`Renomear ${c.nome}`} onClick={() => setEditando({ id: c.id, nome: c.nome })}><Pencil className="w-4 h-4" aria-hidden /></Button>}
                            <Button size="sm" variant="ghost" aria-label={`Excluir ${c.nome}`} disabled={ocupado} onClick={() => salvar({ id: c.id, excluir: true }, 'Coleção excluída.')}><Trash2 className="w-4 h-4" aria-hidden /></Button>
                        </li>
                    ))}
                    {!estado.colecoes.length && <li className="py-2 text-sm text-slate-500 dark:text-slate-400">Nenhuma coleção ainda.</li>}
                </ul>
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); salvar({ nome: nova }, 'Coleção criada.').then((ok) => ok && setNova('')); }}>
                    <Input value={nova} onChange={(e) => setNova(e.target.value)} placeholder="Nome da nova coleção" maxLength={80} aria-label="Nome da nova coleção" />
                    <Button type="submit" disabled={ocupado || !nova.trim()}>Criar</Button>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/** 6.56: tamanhos de página da lista (os mesmos do servidor, paginaPedida em shared/labAcervo.ts). */
const TAMANHOS_PAGINA = [20, 50, 100, 200];
/** A barra de paginação da Jurimetria, com a página e o total que o servidor devolveu. */
const paginador = (d, setPagina, setPorPagina) => {
    const por = d.por_pagina || 50;
    const pagina = d.pagina || 1;
    return {
        page: pagina, pageSize: por, total: d.total, totalPages: Math.max(1, Math.ceil(d.total / por)),
        from: d.total ? (pagina - 1) * por + 1 : 0, to: Math.min(pagina * por, d.total),
        setPage: (v) => setPagina(typeof v === 'function' ? v(pagina) : v), setPageSize: setPorPagina,
    };
};

/**
 * Acervo do Laboratório (docs/LABORATORIO.md, etapa 3): biblioteca do órgão
 * com IA opcional (etapa 4). Busca por palavras e filtros; o servidor confere acesso de cada documento.
 */
export default function Acervo({ organization, nomeAcervo }) {
    const orgId = organization?.id;
    const qc = useQueryClient();
    const estado = useQuery({ queryKey: ['lab-acervo-estado', orgId], queryFn: () => labAcervo(orgId, 'estado'), enabled: !!orgId, retry: false });
    const [filtros, setFiltros] = useState({ q: '', colecao: '', etiqueta: '', categoria: '', de: '', ate: '', tipo: '', area: '', assunto: '', natureza: '', situacao_ia: '', origem: '', ordem: 'recentes' });
    const [lote, setLote] = useState(false);
    const [busca, setBuscaEstado] = useState(filtros);
    const [lixeira, setLixeiraEstado] = useState(false);
    const setBusca = (b) => { setBuscaEstado(b); setPagina(1); };
    const setLixeira = (v) => { setLixeiraEstado(v); setPagina(1); };
    const [aberto, setAberto] = useState(null);
    const [enviando, setEnviando] = useState(false);
    const [colecoes, setColecoes] = useState(false);
    const [wiki, setWiki] = useState(false);
    const [apagar, setApagar] = useState(null);
    // Com palavras e a busca por sentido ligada, a busca é híbrida (palavras + sentido, por relevância).
    const hibrida = !lixeira && !!busca.q.trim() && !!estado.data?.vetores?.ativo;
    // 6.56: paginação no servidor; o tamanho escolhido fica guardado neste navegador.
    const [pagina, setPagina] = useState(1);
    const [porPagina, setPorPaginaEstado] = useState(() => {
        try { return Number(localStorage.getItem('sigo.acervo.porPagina')) || 50; } catch { return 50; }
    });
    const setPorPagina = (n) => { setPorPaginaEstado(n); setPagina(1); try { localStorage.setItem('sigo.acervo.porPagina', String(n)); } catch { /* sem armazenamento */ } };
    const lista = useQuery({
        queryKey: ['lab-acervo', orgId, lixeira, busca, hibrida, pagina, porPagina],
        queryFn: () => labAcervo(orgId, lixeira ? 'lixeira' : hibrida ? 'buscar' : 'listar', { ...busca, pagina, por_pagina: porPagina }),
        enabled: !!orgId && estado.isSuccess, retry: false, placeholderData: (ant) => ant,
    });
    const recarregar = () => qc.invalidateQueries({ queryKey: ['lab-acervo', orgId] });
    const fila = useProcessarFila(orgId, () => { recarregar(); qc.invalidateQueries({ queryKey: ['lab-acervo-estado', orgId] }); });
    const nomeColecao = useMemo(() => Object.fromEntries((estado.data?.colecoes || []).map((c) => [c.id, c.nome])), [estado.data]);

    if (estado.isLoading) return <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</div>;
    if (estado.isError) return <ErroQuery q={estado} />;
    const e = estado.data;
    const filtrando = Object.entries(busca).some(([k, v]) => k !== 'ordem' && v);
    const colecaoWiki = e.colecoes.find((c) => c.wiki);

    const naLixeira = async (acao, id) => {
        try {
            await labAcervo(orgId, acao, { id });
            toast.success(acao === 'restaurar' ? 'Documento restaurado.' : 'Documento apagado de vez.');
            recarregar();
        } catch (err) { toast.error(err?.message || 'Não foi possível concluir'); }
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                {/* O nome do acervo já está no alto da página; o título aqui só marca a lixeira. */}
                {lixeira ? <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Lixeira do acervo</h3> : <span className="sr-only">{nomeAcervo}</span>}
                <div className="ml-auto flex flex-wrap gap-2">
                    {e.pode.curar && !lixeira && (e.ia.leitura || e.ia.analise || e.vetores.ativo) && <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setLote(true)}><Sparkles className="w-4 h-4" aria-hidden /> Analisar com IA</Button>}
                    {colecaoWiki && !lixeira && <Button variant="outline" size="sm" className="gap-1.5" aria-pressed={busca.colecao === colecaoWiki.id} onClick={() => { const f = { ...filtros, colecao: busca.colecao === colecaoWiki.id ? '' : colecaoWiki.id }; setFiltros(f); setBusca(f); }}><BookOpen className="w-4 h-4" aria-hidden /> {busca.colecao === colecaoWiki.id ? 'Ver tudo' : 'Ver a wiki'}</Button>}
                    {e.pode.curar && !lixeira && e.ia.analise && <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setWiki(true)}><Sparkles className="w-4 h-4" aria-hidden /> Nova página da wiki</Button>}
                    {e.pode.curar && <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setColecoes(true)}><FolderPlus className="w-4 h-4" aria-hidden /> Coleções</Button>}
                    {e.pode.curar && <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setLixeira(!lixeira)}>{lixeira ? <BookOpen className="w-4 h-4" aria-hidden /> : <Trash2 className="w-4 h-4" aria-hidden />}{lixeira ? 'Voltar ao acervo' : 'Lixeira'}</Button>}
                    {(e.pode.enviar || e.pode.curar) && !lixeira && <Button size="sm" className="gap-1.5" onClick={() => setEnviando(true)}><Upload className="w-4 h-4" aria-hidden /> Enviar documentos</Button>}
                </div>
            </div>

            {!lixeira && (fila.restantes !== null || e.ia.fila.na_fila + e.ia.fila.processando > 0) && (
                <p role="status" className="flex flex-wrap items-center gap-2 rounded-md bg-indigo-50 px-3 py-2 text-sm text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                    {fila.restantes !== null ? `IA analisando: faltam ${fila.restantes}.` : `${e.ia.fila.na_fila + e.ia.fila.processando} documento(s) na fila da IA. A fila anda sozinha a cada 5 minutos.`}
                    {fila.restantes === null && (e.pode.enviar || e.pode.curar) && <Button size="sm" variant="outline" onClick={fila.processar}>Processar agora</Button>}
                </p>
            )}

            {!lixeira && (
                <form className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900 md:grid-cols-[2fr_1fr_1fr_1fr_auto]"
                    onSubmit={(ev) => { ev.preventDefault(); setBusca(filtros); }}>
                    <label className="text-xs text-slate-600 dark:text-slate-300">Palavras
                        <Input className="mt-1" autoFocus={typeof window !== 'undefined' && window.matchMedia?.('(min-width: 768px)').matches} value={filtros.q} onChange={(ev) => setFiltros({ ...filtros, q: ev.target.value })} placeholder={e.vetores.ativo ? 'Palavras ou o assunto que procura' : 'Título, etiquetas ou texto do documento'} />
                    </label>
                    <label className="text-xs text-slate-600 dark:text-slate-300">Coleção
                        <select className={`${SEL} mt-1`} value={filtros.colecao} onChange={(ev) => setFiltros({ ...filtros, colecao: ev.target.value })}>
                            <option value="">Todas</option>
                            {e.colecoes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                        </select>
                    </label>
                    <label className="text-xs text-slate-600 dark:text-slate-300">Tipo
                        <select className={`${SEL} mt-1`} value={filtros.categoria} onChange={(ev) => setFiltros({ ...filtros, categoria: ev.target.value })}>
                            <option value="">Todos</option>
                            {Object.entries(CATEGORIAS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                        </select>
                    </label>
                    <label className="text-xs text-slate-600 dark:text-slate-300">Ordem
                        <select className={`${SEL} mt-1`} value={filtros.ordem} onChange={(ev) => { const f = { ...filtros, ordem: ev.target.value }; setFiltros(f); setBusca(f); }}>
                            <option value="recentes">Enviados por último</option>
                            <option value="data">Data do documento</option>
                            <option value="titulo">Título</option>
                        </select>
                    </label>
                    <Button type="submit" className="gap-1.5 self-end"><Search className="w-4 h-4" aria-hidden /> Buscar</Button>
                    <details className="md:col-span-5 text-xs text-slate-600 dark:text-slate-300">
                        <summary className="cursor-pointer">Mais filtros</summary>
                        <div className="mt-2 grid gap-2 sm:grid-cols-3">
                            <label>Etiqueta<Input className="mt-1" value={filtros.etiqueta} onChange={(ev) => setFiltros({ ...filtros, etiqueta: ev.target.value })} /></label>
                            <label>Documento de<Input type="date" className="mt-1" value={filtros.de} onChange={(ev) => setFiltros({ ...filtros, de: ev.target.value })} /></label>
                            <label>até<Input type="date" className="mt-1" value={filtros.ate} onChange={(ev) => setFiltros({ ...filtros, ate: ev.target.value })} /></label>
                            {[['tipo', 'tipos', 'Tipo de documento'], ['area', 'areas', 'Área'], ['assunto', 'assuntos', 'Assunto'], ['natureza', 'naturezas', 'Natureza']].map(([k, l, r]) => (
                                <label key={k}>{r}
                                    <select className={`${SEL} mt-1`} value={filtros[k]} onChange={(ev) => setFiltros({ ...filtros, [k]: ev.target.value })}>
                                        <option value="">Todos</option>
                                        {e.ia.taxonomia[l].map((x) => <option key={x} value={x}>{x}</option>)}
                                    </select>
                                </label>
                            ))}
                            <label>Origem
                                <select id="acervo-origem" className={`${SEL} mt-1`} value={filtros.origem} onChange={(ev) => setFiltros({ ...filtros, origem: ev.target.value })}>
                                    <option value="">Todas</option>
                                    <option value="envio">Enviados ao acervo</option>
                                    <option value="fonte">Fontes internas (processos e registros)</option>
                                    <option value="pasta">Pastas da rede</option>
                                </select>
                            </label>
                            <label>Situação na IA
                                <select className={`${SEL} mt-1`} value={filtros.situacao_ia} onChange={(ev) => setFiltros({ ...filtros, situacao_ia: ev.target.value })}>
                                    <option value="">Todas</option>
                                    <option value="sem_analise">Ainda não analisado</option>
                                    {Object.entries(e.ia.situacoes).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                                </select>
                            </label>
                        </div>
                    </details>
                </form>
            )}

            {lista.isLoading && <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</div>}
            {lista.isError && <ErroQuery q={lista} />}
            {lista.data?.aviso && <Alert><AlertDescription>{lista.data.aviso}</AlertDescription></Alert>}
            {lista.data && (lista.data.itens.length === 0 ? (
                <EmptyState icon={lixeira ? Trash2 : BookOpen}
                    title={lixeira ? 'A lixeira está vazia' : filtrando ? 'Nada encontrado' : 'O acervo ainda está vazio'}
                    description={lixeira ? `Documentos excluídos ficam aqui por ${e.config.lixeira_dias} dias.` : filtrando ? 'Tente outras palavras ou tire filtros.' : (e.pode.enviar || e.pode.curar) ? 'Envie os primeiros documentos do órgão.' : 'Quem tem a atribuição "Enviar ao acervo" envia os documentos.'}
                    action={!lixeira && !filtrando && (e.pode.enviar || e.pode.curar) ? <Button onClick={() => setEnviando(true)}>Enviar documentos</Button> : null} />
            ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                    <p className="px-3 pt-2 text-xs text-slate-500 dark:text-slate-400">
                        {lista.data.total} documento(s){lista.data.limitado ? ' (o limite da busca: refine para ver o resto)' : ''}{hibrida ? '. Por relevância: palavras e sentido.' : ''}
                    </p>
                    <table className="w-full text-sm">
                        <thead className="text-left text-xs uppercase text-slate-500 dark:text-slate-400">
                            <tr>
                                <th className="p-3">Documento</th>
                                <th className="p-3">Tipo</th>
                                <th className="p-3">Data</th>
                                <th className="p-3">{lixeira ? 'Excluído' : 'Enviado'}</th>
                                {lixeira && <th className="p-3"><span className="sr-only">Ações</span></th>}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {lista.data.itens.map((it) => (
                                <tr key={it.id} data-doc={it.id} className="align-top hover:bg-slate-50 dark:hover:bg-slate-800/50">
                                    <td className="p-3">
                                        <button type="button" className="text-left font-medium text-indigo-700 hover:underline dark:text-indigo-300" onClick={() => setAberto(it.id)}>
                                            <FileText className="mr-1 inline w-4 h-4" aria-hidden />{it.titulo}
                                        </button>
                                        {it.achado?.trecho
                                            ? <p className="mt-1 text-xs text-slate-600 dark:text-slate-300"><span className="font-medium">p. {it.achado.trecho.pag_ini}{it.achado.trecho.pag_fim !== it.achado.trecho.pag_ini ? `–${it.achado.trecho.pag_fim}` : ''}: </span>{it.achado.trecho.texto.slice(0, 280)}…</p>
                                            : it.trecho && <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{it.trecho}</p>}
                                        {it.achado && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Achado por {[it.achado.palavras && 'palavras', it.achado.sentido && 'sentido'].filter(Boolean).join(' e ')}</p>}
                                        {(it.colecoes.length > 0 || it.etiquetas.length > 0) && (
                                            <p className="mt-1 flex flex-wrap gap-1">
                                                {it.colecoes.map((c) => nomeColecao[c] && <span key={c} className="rounded bg-indigo-50 px-1.5 text-xs text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">{nomeColecao[c]}</span>)}
                                                {it.etiquetas.map((t) => <span key={t} className="rounded bg-slate-100 px-1.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200">#{t}</span>)}
                                            </p>
                                        )}
                                        {it.ementa_assunto && <p className="mt-1 text-xs text-slate-700 dark:text-slate-200">{it.ementa_assunto}</p>}
                                        {it.fonte && <p className="mt-1 text-xs text-teal-800 dark:text-teal-300">De {it.fonte.rotulo} (fonte interna)</p>}
                                        {it.pasta && <p className="mt-1 text-xs text-teal-800 dark:text-teal-300">Da pasta {it.pasta.nome} ({it.pasta.drive ? 'Google Drive' : 'rede'})</p>}
                                        {!it.fonte && it.acesso.modo !== 'orgao' &&<p className="mt-1 text-xs text-amber-800 dark:text-amber-300">{ACESSOS[it.acesso.modo]}</p>}
                                    </td>
                                    <td className="p-3 whitespace-nowrap text-slate-700 dark:text-slate-200">{it.classificacao?.tipo || CATEGORIAS[it.categoria]}{it.sem_texto ? <span className="block text-xs text-slate-500 dark:text-slate-400">sem texto</span> : null}<SeloIA ia={it.ia} situacoes={e.ia.situacoes} /></td>
                                    <td className="p-3 whitespace-nowrap text-slate-700 dark:text-slate-200">{dataDoc(it.data_documento) || '—'}</td>
                                    <td className="p-3 text-slate-700 dark:text-slate-200">{lixeira ? `${data(it.excluido_em)} por ${it.excluido_por}` : `${data(it.criado_em)} por ${it.enviado_por}`}</td>
                                    {lixeira && (
                                        <td className="p-3 whitespace-nowrap">
                                            <Button size="sm" variant="outline" className="mr-2 gap-1.5" onClick={() => naLixeira('restaurar', it.id)}><RotateCcw className="w-4 h-4" aria-hidden /> Restaurar</Button>
                                            <Button size="sm" variant="outline" className="text-red-700 dark:text-red-300" onClick={() => setApagar(it)}>Apagar de vez</Button>
                                        </td>
                                    )}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <JurimetriaPagination className="border-t border-slate-100 px-3 pb-3 dark:border-slate-800" label="documentos" sizes={TAMANHOS_PAGINA}
                        pager={paginador(lista.data, setPagina, setPorPagina)} />
                </div>
            ))}

            {enviando &&<EnviarDialog orgId={orgId} estado={e} aberto={enviando} fechar={() => setEnviando(false)} aoEnviar={(n) => { recarregar(); if (n) fila.processar(); }} />}
            {aberto && <DocumentoDialog orgId={orgId} estado={e} id={aberto} lixeira={lixeira} fechar={() => setAberto(null)} aoMudar={recarregar} aoFila={fila.processar} />}
            {lote && <AnaliseLoteDialog orgId={orgId} estado={e} aberto={lote} fechar={() => setLote(false)} aoMudar={() => { recarregar(); qc.invalidateQueries({ queryKey: ['lab-acervo-estado', orgId] }); }} />}
            {wiki && <WikiDialog orgId={orgId} aberto={wiki} fechar={() => setWiki(false)} aoPublicar={(r) => { recarregar(); qc.invalidateQueries({ queryKey: ['lab-acervo-estado', orgId] }); if (r.na_fila) fila.processar(); }} />}
            <ColecoesDialog orgId={orgId} estado={e} aberto={colecoes} fechar={() => setColecoes(false)} aoMudar={() => qc.invalidateQueries({ queryKey: ['lab-acervo-estado', orgId] })} />
            <AlertDialog open={!!apagar} onOpenChange={(v) => { if (!v) setApagar(null); }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Apagar de vez?</AlertDialogTitle>
                        <AlertDialogDescription>"{apagar?.titulo}" e todas as versões serão apagados e não poderão ser recuperados.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction onClick={() => { naLixeira('excluir_de_vez', apagar.id); setApagar(null); }}>Apagar de vez</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
