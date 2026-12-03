import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
    ArrowDown, ArrowUp, CheckCircle2, Download, Eye, FilePen, FilePlus2, FileText, Loader2, Paperclip, PenLine, ShieldCheck, Trash2, Undo2, Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { regDocumento } from '@/services/registroDocumentosService';
import { baixarResposta, prepararEnvio, TIPOS_ENVIO } from '@/services/secretariaService';
import RedacaoDocumento, { VisualizadorPdf } from '@/components/secretaria/RedacaoDocumento';

const TIPOS_MINUTA = ['Minuta', 'Parecer', 'Despacho', 'Informação', 'Nota técnica', 'Ofício', 'Manifestação', 'Termo'];
// Editor sem o Processo Eletrônico: só os tipos de documento (o PDF sai com o timbrado do órgão, se houver).
const ESTADO_EDITOR = { documento: { tipos_documento: TIPOS_MINUTA } };
const ACEITA = [...new Set(Object.values(TIPOS_ENVIO))].join(',');
const FORMATOS = [
    ['original', 'Arquivo original'], ['pdf', 'PDF'], ['docx', 'Word (.docx)'], ['md', 'Markdown (.md)'], ['json', 'JSON'], ['txt', 'Texto (.txt)'],
];
const quando = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
const kb = (n) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Cor do rótulo: minuta em âmbar, aprovado em verde, anexo neutro. */
function Rotulo({ d }) {
    const cls = d.papel === 'anexo'
        ? 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100'
        : d.situacao === 'aprovado' ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100' : 'bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100';
    return <Badge variant="outline" className={`${cls} border-transparent uppercase tracking-wide text-[11px]`}>{d.rotulo}</Badge>;
}

/**
 * Documentos do registro (Consultas, Expedientes, Parcerias e aditivo de
 * Parceria): minuta redigida ou enviada, anexos em ordem e o documento
 * aprovado. O servidor decide o que cada pessoa pode fazer na fase atual.
 */
export default function DocumentosDoRegistro({ orgId, modulo, registroId, aditivoId }) {
    const alvo = { modulo, registroId, ...(aditivoId ? { aditivoId } : {}) };
    const chave = ['reg-docs', orgId, modulo, registroId, aditivoId || ''];
    const qc = useQueryClient();
    const q = useQuery({ queryKey: chave, queryFn: () => regDocumento(orgId, alvo, 'listar'), enabled: !!orgId && !!registroId });
    const [ocupado, setOcupado] = useState('');
    const [redacao, setRedacao] = useState(null);
    const [pdf, setPdf] = useState(null);
    const [aprovar, setAprovar] = useState(null);
    const [assinar, setAssinar] = useState(true);
    const [revisei, setRevisei] = useState(false);
    const [devolver, setDevolver] = useState(null);
    const [motivo, setMotivo] = useState('');
    const [excluir, setExcluir] = useState(null);
    const minutaRef = useRef(null);
    const anexoRef = useRef(null);

    const dados = q.data;
    const docs = dados?.documentos || [];
    const anexos = docs.filter((d) => d.papel === 'anexo');
    const pode = dados?.pode || {};
    const cfg = dados?.config || {};
    const atualizar = () => qc.invalidateQueries({ queryKey: chave });
    const rodar = async (rotulo, fn, ok) => {
        setOcupado(rotulo);
        try { const r = await fn(); if (ok) toast.success(ok); await atualizar(); return r; } catch (e) { toast.error(e?.message || 'Não foi possível concluir'); return null; } finally { setOcupado(''); }
    };

    const enviar = async (files, papel) => {
        const lista = [...(files || [])];
        if (!lista.length) return;
        setOcupado(papel);
        let feitos = 0;
        for (const f of lista) {
            try {
                await regDocumento(orgId, alvo, 'upload', { papel, titulo: f.name.replace(/\.[^.]+$/, ''), ...await prepararEnvio(f) });
                feitos += 1;
            } catch (e) { toast.error(`${f.name}: ${e?.message || 'não foi enviado'}`); }
        }
        if (feitos) toast.success(papel === 'anexo' ? (feitos > 1 ? `${feitos} anexos inseridos` : 'Anexo inserido') : 'Minuta inserida');
        setOcupado('');
        atualizar();
    };

    const baixar = async (d, formato) => {
        setOcupado(`baixar-${d.id}`);
        try { baixarResposta(await regDocumento(orgId, alvo, 'baixar', { docId: d.id, formato })); } catch (e) { toast.error(e?.message || 'Não foi possível baixar'); } finally { setOcupado(''); }
    };
    const verPdf = async (d) => {
        setOcupado(`pdf-${d.id}`);
        try { setPdf({ ...await regDocumento(orgId, alvo, 'baixar', { docId: d.id, formato: 'pdf' }), titulo: `${d.rotulo}: ${d.titulo}` }); } catch (e) { toast.error(e?.message || 'Não foi possível abrir o PDF'); } finally { setOcupado(''); }
    };
    const abrirNoEditor = async (d) => {
        setOcupado(`editar-${d.id}`);
        try {
            const r = await regDocumento(orgId, alvo, 'paraEditor', { docId: d.id });
            setRedacao({ docId: d.id, titulo: r.titulo, tipo: r.tipo || 'Minuta', conteudo: r.conteudo, nomeArquivo: r.nomeArquivo, avisos: r.avisos || [] });
        } catch (e) { toast.error(e?.message || 'Não foi possível abrir no editor'); } finally { setOcupado(''); }
    };
    const mover = (d, delta) => {
        const ids = anexos.map((a) => a.id);
        const i = ids.indexOf(d.id);
        const j = i + delta;
        if (j < 0 || j >= ids.length) return;
        [ids[i], ids[j]] = [ids[j], ids[i]];
        rodar(`mover-${d.id}`, () => regDocumento(orgId, alvo, 'ordenarAnexos', { ids }));
    };

    if (q.isLoading) return <p role="status" className="flex items-center gap-2 py-6 text-sm text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando documentos…</p>;
    if (q.error) return <p role="alert" className="py-4 text-sm text-red-700 dark:text-red-300">{q.error.message || 'Não foi possível carregar os documentos'}</p>;

    const situacaoFase = !cfg.enabled ? 'Os documentos estão desligados neste módulo. Os já inseridos continuam aqui para consulta e download.'
        : pode.aprova ? `Fase "${dados.fase}": você pode aprovar a minuta, devolvê-la para correção, ajustá-la e inserir anexos.`
            : pode.redige ? `Fase "${dados.fase}": você pode redigir ou enviar a minuta e inserir anexos.`
                : pode.aprovacao ? `Fase "${dados.fase}": a minuta aguarda a aprovação de quem tem a atribuição.`
                    : pode.elaboracao ? `Fase "${dados.fase}": a minuta e os anexos são inseridos por quem tem a atribuição.`
                        : `Fase "${dados.fase}": aqui só se consulta e baixa. Inserir: ${cfg.fases_elaboracao?.join(', ') || 'nenhuma fase'}; aprovar: ${cfg.fases_aprovacao?.join(', ') || 'nenhuma fase'}.`;

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-start gap-3">
                <p className="flex-1 min-w-[16rem] text-sm text-slate-700 dark:text-slate-300">{situacaoFase}</p>
                {pode.redige && (
                    <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" className="gap-1" disabled={!!ocupado} onClick={() => setRedacao({ titulo: '', tipo: 'Minuta', conteudo: null })}><FilePen className="w-4 h-4" aria-hidden /> Redigir minuta</Button>
                        <Button type="button" size="sm" variant="outline" className="gap-1" disabled={!!ocupado} onClick={() => minutaRef.current?.click()}>
                            {ocupado === 'minuta' ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Upload className="w-4 h-4" aria-hidden />} Enviar minuta
                        </Button>
                        <Button type="button" size="sm" variant="outline" className="gap-1" disabled={!!ocupado} onClick={() => anexoRef.current?.click()}>
                            {ocupado === 'anexo' ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Paperclip className="w-4 h-4" aria-hidden />} Inserir anexos
                        </Button>
                        <input ref={minutaRef} type="file" accept={ACEITA} className="hidden" aria-hidden tabIndex={-1} onChange={(e) => { enviar(e.target.files, 'minuta'); e.target.value = ''; }} />
                        <input ref={anexoRef} type="file" accept={ACEITA} multiple className="hidden" aria-hidden tabIndex={-1} onChange={(e) => { enviar(e.target.files, 'anexo'); e.target.value = ''; }} />
                    </div>
                )}
            </div>

            {docs.length === 0 && (
                <div className="rounded-md border border-dashed border-slate-300 dark:border-slate-600 p-6 text-center text-sm text-slate-600 dark:text-slate-400">
                    <FileText className="w-6 h-6 mx-auto mb-2 text-slate-400" aria-hidden /> Nenhum documento neste registro.
                </div>
            )}

            {docs.length > 0 && (
                <ul className="space-y-2" aria-label="Documentos do registro">
                    {docs.map((d) => {
                        const minutaAberta = d.papel === 'minuta' && d.situacao !== 'aprovado';
                        const iAnexo = anexos.findIndex((a) => a.id === d.id);
                        return (
                            <li key={d.id} className="rounded-md border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                                <div className="flex flex-wrap items-center gap-2">
                                    <Rotulo d={d} />
                                    <span className="font-medium text-slate-900 dark:text-white break-all">{d.titulo}</span>
                                    {d.tipo && d.papel === 'minuta' && <span className="text-sm text-slate-600 dark:text-slate-400">· {d.tipo}</span>}
                                    <div className="ml-auto flex flex-wrap items-center gap-1">
                                        {d.papel === 'anexo' && pode.redige && anexos.length > 1 && (
                                            <>
                                                <Button type="button" size="icon" variant="ghost" className="h-8 w-8" disabled={!!ocupado || iAnexo === 0} onClick={() => mover(d, -1)} aria-label={`Subir ${d.rotulo}`}><ArrowUp className="w-4 h-4" /></Button>
                                                <Button type="button" size="icon" variant="ghost" className="h-8 w-8" disabled={!!ocupado || iAnexo === anexos.length - 1} onClick={() => mover(d, 1)} aria-label={`Descer ${d.rotulo}`}><ArrowDown className="w-4 h-4" /></Button>
                                            </>
                                        )}
                                        <Button type="button" size="sm" variant="outline" className="gap-1" disabled={!!ocupado} onClick={() => verPdf(d)}>
                                            {ocupado === `pdf-${d.id}` ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Eye className="w-4 h-4" aria-hidden />} Ver
                                        </Button>
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <Button type="button" size="sm" variant="outline" className="gap-1" disabled={!!ocupado} aria-label={`Baixar ${d.rotulo}: ${d.titulo}`}>
                                                    {ocupado === `baixar-${d.id}` ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Download className="w-4 h-4" aria-hidden />} Baixar
                                                </Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end">
                                                <DropdownMenuLabel>Baixar em</DropdownMenuLabel>
                                                <DropdownMenuSeparator />
                                                {FORMATOS.filter(([f]) => f !== 'original' || d.origem === 'upload').map(([f, nome]) => (
                                                    <DropdownMenuItem key={f} onSelect={() => baixar(d, f)}>{nome}</DropdownMenuItem>
                                                ))}
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                        {minutaAberta && pode.redige && (
                                            <Button type="button" size="sm" variant="outline" className="gap-1" disabled={!!ocupado} onClick={() => abrirNoEditor(d)}>
                                                {ocupado === `editar-${d.id}` ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <PenLine className="w-4 h-4" aria-hidden />} {d.origem === 'upload' ? 'Abrir no editor' : 'Editar'}
                                            </Button>
                                        )}
                                        {minutaAberta && pode.aprova && (
                                            <>
                                                <Button type="button" size="sm" className="gap-1 bg-emerald-700 hover:bg-emerald-800 text-white" disabled={!!ocupado} onClick={() => { setAssinar(cfg.assinatura !== 'nao'); setRevisei(false); setAprovar(d); }}><CheckCircle2 className="w-4 h-4" aria-hidden /> Aprovar</Button>
                                                <Button type="button" size="sm" variant="outline" className="gap-1" disabled={!!ocupado} onClick={() => { setMotivo(''); setDevolver(d); }}><Undo2 className="w-4 h-4" aria-hidden /> Devolver</Button>
                                            </>
                                        )}
                                        {d.situacao !== 'aprovado' && pode.redige && (
                                            <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-red-700 hover:text-red-800 dark:text-red-300" disabled={!!ocupado} onClick={() => setExcluir(d)} aria-label={`Excluir ${d.rotulo}: ${d.titulo}`}><Trash2 className="w-4 h-4" /></Button>
                                        )}
                                    </div>
                                </div>
                                <p className="text-xs text-slate-600 dark:text-slate-400">
                                    {d.origem === 'upload' ? `Arquivo ${d.nome_arquivo || ''}${d.tamanho ? ` (${kb(d.tamanho)})` : ''}` : d.assistente ? `Da análise preliminar do assistente (versão ${d.assistente.versao})${d.assistente.sem_edicao ? ', ainda sem revisão' : ', já editada'}` : 'Redigido no editor'}
                                    {d.autor_nome ? ` · inserido por ${d.autor_nome} em ${quando(d.criado_em)}` : ''}
                                    {d.editado_por_nome ? ` · editado por ${d.editado_por_nome} em ${quando(d.editado_em)}` : ''}
                                    {d.versoes_qtd ? ` · ${d.versoes_qtd} ${d.versoes_qtd > 1 ? 'versões anteriores guardadas' : 'versão anterior guardada'}` : ''}
                                </p>
                                {d.situacao === 'aprovado' && (
                                    <p className="text-sm text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center gap-1">
                                        {d.assinatura ? <ShieldCheck className="w-4 h-4" aria-hidden /> : <CheckCircle2 className="w-4 h-4" aria-hidden />}
                                        Aprovado por {d.aprovado_por_nome} em {quando(d.aprovado_em)}
                                        {d.assinatura && <>, com assinatura eletrônica da plataforma (código <span className="font-mono">{d.assinatura.codigo}</span>)</>}.
                                    </p>
                                )}
                                {d.correcao && (
                                    <div role="status" className="rounded-md border border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/40 p-2 text-sm text-amber-900 dark:text-amber-100">
                                        <span className="font-medium">Devolvida para correção</span> por {d.correcao.por_nome} em {quando(d.correcao.em)}: {d.correcao.motivo}
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}

            <RedacaoDocumento
                aberto={!!redacao}
                inicial={redacao}
                estado={ESTADO_EDITOR}
                orgId={orgId}
                onSalvar={async ({ docId, titulo, tipo, conteudo }) => {
                    const r = docId
                        ? await regDocumento(orgId, alvo, 'editarMinuta', { docId, titulo, tipo, conteudo })
                        : await regDocumento(orgId, alvo, 'criarMinuta', { titulo, tipo, conteudo });
                    atualizar();
                    return docId || r.id;
                }}
                onPdf={(id) => regDocumento(orgId, alvo, 'baixar', { docId: id, formato: 'pdf' })}
                onDocx={(id) => regDocumento(orgId, alvo, 'baixar', { docId: id, formato: 'docx' })}
                onConverter={async (file) => regDocumento(orgId, alvo, 'converter', { nomeArquivo: file.name, ...await prepararEnvio(file) })}
                onFechar={() => setRedacao(null)}
            />
            <VisualizadorPdf pdf={pdf} onFechar={() => setPdf(null)} />

            <Dialog open={!!aprovar} onOpenChange={(o) => !o && setAprovar(null)}>
                <DialogContent className="w-[calc(100vw-1rem)] sm:w-full">
                    <DialogHeader>
                        <DialogTitle>Aprovar a minuta</DialogTitle>
                        <DialogDescription>{aprovar?.titulo}. Depois de aprovada, ela vira o documento aprovado do registro e não pode mais ser alterada nem excluída.</DialogDescription>
                    </DialogHeader>
                    {cfg.assinatura === 'opcional' && (
                        <label className="flex items-start gap-2 text-sm">
                            <Checkbox checked={assinar} onCheckedChange={(v) => setAssinar(v === true)} className="mt-0.5" />
                            <span>Assinar com a assinatura eletrônica da plataforma (assinatura simples, ligada à sua conta e ao conteúdo do documento)</span>
                        </label>
                    )}
                    {cfg.assinatura === 'obrigatoria' && <p className="text-sm text-slate-700 dark:text-slate-300">A regra do órgão pede a assinatura eletrônica da plataforma: ao aprovar, o documento sai assinado por você.</p>}
                    {cfg.assinatura === 'nao' && <p className="text-sm text-slate-700 dark:text-slate-300">A regra do órgão aprova sem a assinatura da plataforma.</p>}
                    {aprovar?.assistente?.sem_edicao && (
                        <label className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
                            <Checkbox checked={revisei} onCheckedChange={(v) => setRevisei(v === true)} className="mt-0.5" />
                            <span>Revisei esta minuta. Ela veio da análise preliminar do assistente e ainda não foi alterada por ninguém.</span>
                        </label>
                    )}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setAprovar(null)}>Cancelar</Button>
                        <Button type="button" className="gap-1 bg-emerald-700 hover:bg-emerald-800 text-white" disabled={!!ocupado || (aprovar?.assistente?.sem_edicao && !revisei)}
                            onClick={async () => { const d = aprovar; if (await rodar('aprovar', () => regDocumento(orgId, alvo, 'aprovar', { docId: d.id, assinar, ...(revisei ? { revisei: true } : {}) }), 'Minuta aprovada')) setAprovar(null); }}>
                            {ocupado === 'aprovar' && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Aprovar{(cfg.assinatura === 'obrigatoria' || (cfg.assinatura === 'opcional' && assinar)) ? ' e assinar' : ''}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={!!devolver} onOpenChange={(o) => !o && setDevolver(null)}>
                <DialogContent className="w-[calc(100vw-1rem)] sm:w-full">
                    <DialogHeader>
                        <DialogTitle>Devolver para correção</DialogTitle>
                        <DialogDescription>{devolver?.titulo}. Quem redigiu vê o motivo e corrige a minuta.</DialogDescription>
                    </DialogHeader>
                    <div><Label htmlFor="reg-doc-motivo">O que precisa ser corrigido</Label><Textarea id="reg-doc-motivo" rows={3} maxLength={1000} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setDevolver(null)}>Cancelar</Button>
                        <Button type="button" disabled={!motivo.trim() || !!ocupado}
                            onClick={async () => { const d = devolver; if (await rodar('devolver', () => regDocumento(orgId, alvo, 'devolver', { docId: d.id, motivo }), 'Minuta devolvida para correção')) setDevolver(null); }}>
                            {ocupado === 'devolver' && <Loader2 className="w-4 h-4 animate-spin mr-1" aria-hidden />} Devolver
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={!!excluir} onOpenChange={(o) => !o && setExcluir(null)}>
                <DialogContent className="w-[calc(100vw-1rem)] sm:w-full">
                    <DialogHeader>
                        <DialogTitle>Excluir {excluir?.papel === 'anexo' ? 'o anexo' : 'a minuta'}?</DialogTitle>
                        <DialogDescription>{excluir?.rotulo}: {excluir?.titulo}. O arquivo e as versões anteriores saem do registro.{excluir?.papel === 'anexo' ? ' Os outros anexos são renumerados.' : ''}</DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setExcluir(null)}>Cancelar</Button>
                        <Button type="button" variant="destructive" disabled={!!ocupado}
                            onClick={async () => { const d = excluir; if (await rodar('excluir', () => regDocumento(orgId, alvo, 'excluir', { docId: d.id }), 'Documento excluído')) setExcluir(null); }}>
                            {ocupado === 'excluir' && <Loader2 className="w-4 h-4 animate-spin mr-1" aria-hidden />} Excluir
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

/** Rótulo curto para o cartão do Kanban e a lista, a partir de `documentos_resumo` do registro. */
export function ResumoDocumentos({ resumo }) {
    if (!resumo) return null;
    const itens = [
        resumo.em_correcao ? ['Minuta em correção', 'bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100'] : null,
        !resumo.em_correcao && resumo.minutas ? ['Minuta', 'bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100'] : null,
        resumo.aprovados ? ['Aprovado', 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100'] : null,
        resumo.anexos ? [`${resumo.anexos} ${resumo.anexos > 1 ? 'anexos' : 'anexo'}`, 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100'] : null,
    ].filter(Boolean);
    if (!itens.length) return null;
    return (
        <span className="inline-flex flex-wrap gap-1" aria-label="Documentos do registro">
            {itens.map(([t, c]) => <span key={t} className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ${c}`}><FilePlus2 className="w-3 h-3" aria-hidden />{t}</span>)}
        </span>
    );
}
