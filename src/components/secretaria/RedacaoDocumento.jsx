import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Download, Eye, FileDown, FileText, Loader2, PenSquare, Save, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { baixarResposta, secConfig } from '@/services/secretariaService';
import VisorPdf from './VisorPdf';
import EditorDocumento, { preencherCampos } from './EditorDocumento';
import { documentoDaUnidade, modelosDaUnidade } from './comum';

const DIALOGO_CHEIO = 'max-w-none w-screen h-[100dvh] sm:w-[96vw] sm:h-[96vh] sm:max-w-[1240px] p-0 gap-0 flex flex-col overflow-hidden sm:rounded-lg [&>button:last-child]:hidden';

/** Pré-visualização de PDF dentro da plataforma, com download. */
export function VisualizadorPdf({ pdf, onFechar }) {
    return (
        <Dialog open={!!pdf} onOpenChange={(o) => !o && onFechar()}>
            <DialogContent className={DIALOGO_CHEIO}>
                <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-700 px-3 py-2">
                    <DialogTitle className="text-base truncate flex-1">{pdf?.titulo || 'Documento'}</DialogTitle>
                    <DialogDescription className="sr-only">Visualização do PDF</DialogDescription>
                    <Button size="sm" variant="outline" className="gap-1" onClick={() => baixarResposta(pdf)}><Download className="w-4 h-4" /> Baixar</Button>
                    <Button size="sm" variant="ghost" onClick={onFechar} aria-label="Fechar"><X className="w-4 h-4" /></Button>
                </div>
                {pdf && <VisorPdf fonte={pdf} titulo={pdf.titulo || 'PDF'} onBaixar={() => baixarResposta(pdf)} className="flex-1 min-h-0 w-full bg-slate-200 dark:bg-slate-800" />}
            </DialogContent>
        </Dialog>
    );
}

/**
 * Janela de redação: título, tipo, modelo do órgão e o editor completo.
 * Salvar não fecha (Ctrl+S); a prévia em PDF mostra como o documento entra
 * nos autos, com cabeçalho e assinaturas.
 */
export default function RedacaoDocumento({ aberto, inicial, estado, orgId, unidadeId, valoresCampos, onSalvar, onPdf, onDocx, onConverter, onFechar }) {
    const [revisando, setRevisando] = useState(false);
    const [confirmarRevisao, setConfirmarRevisao] = useState(false);
    const [docxOcupado, setDocxOcupado] = useState(false);
    const [titulo, setTitulo] = useState('');
    const [tipo, setTipo] = useState('Despacho');
    const [docId, setDocId] = useState(null);
    const [versaoEditor, setVersaoEditor] = useState(0);
    const [conteudoInicial, setConteudoInicial] = useState(null);
    const [sujo, setSujo] = useState(false);
    const [ocupado, setOcupado] = useState(false);
    const [confirmarSaida, setConfirmarSaida] = useState(false);
    const [pdf, setPdf] = useState(null);
    const conteudo = useRef(null);
    const modeloUsado = useRef(null); // o servidor guarda, e o rito reconhece o documento pelo modelo

    useEffect(() => {
        if (!aberto || !inicial) return;
        setTitulo(inicial.titulo || '');
        setTipo(inicial.tipo || 'Despacho');
        setDocId(inicial.docId || null);
        setConteudoInicial(inicial.conteudo || null);
        conteudo.current = inicial.conteudo || null;
        modeloUsado.current = null;
        // Minuta que veio de arquivo: salvar já grava a versão convertida.
        setSujo(!!inicial.nomeArquivo && !inicial.somenteLeitura);
        setConfirmarSaida(false);
        setRevisando(false);
        setConfirmarRevisao(false);
        setVersaoEditor((v) => v + 1);
        // Aberto a partir do modelo indicado pela fase: já entra preenchido.
        if (inicial.modeloId) usarModelo(inicial.modeloId, true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [aberto, inicial]);

    const leitura = !!inicial?.somenteLeitura && !revisando;
    const assinantes = inicial?.assinantes || [];
    const retiraAssinaturas = assinantes.length > 0 && (revisando || !!inicial?.revisarAssinada);
    // Timbrado, tipos e modelos da unidade que tem o processo (ou os do órgão).
    const docCfg = documentoDaUnidade(estado, unidadeId);
    const tipos = [...new Set([...(docCfg.tipos_documento || []), tipo].filter(Boolean))];
    const modelos = modelosDaUnidade(estado, unidadeId).filter((m) => m.formato !== 'original');

    const usarModelo = async (id, semConfirmar = false) => {
        if (!id) return;
        if (!semConfirmar && sujo && !window.confirm('Trocar pelo modelo apaga o que foi escrito. Continuar?')) return;
        setOcupado(true);
        try {
            const m = await secConfig(orgId, 'obterModelo', { id });
            const doc = preencherCampos(m.conteudo, valoresCampos || {});
            setConteudoInicial(doc);
            conteudo.current = doc;
            modeloUsado.current = id;
            if (m.tipo_documento) setTipo(m.tipo_documento);
            if (!titulo.trim()) setTitulo(m.nome);
            setSujo(true);
            setVersaoEditor((v) => v + 1);
        } catch (e) { toast.error(e?.message || 'Não foi possível abrir o modelo'); } finally { setOcupado(false); }
    };

    const salvar = async () => {
        if (leitura || ocupado) return null;
        if (!titulo.trim()) { toast.error('Dê um título ao documento'); return null; }
        setOcupado(true);
        try {
            const id = await onSalvar({
                docId, titulo: titulo.trim(), tipo, conteudo: conteudo.current || { type: 'doc', content: [{ type: 'paragraph' }] }, modeloId: modeloUsado.current,
                ...(retiraAssinaturas ? { revisarAssinada: true } : {}),
            });
            setDocId(id);
            setSujo(false);
            toast.success(retiraAssinaturas ? `Minuta salva. As assinaturas foram retiradas e pedidas de novo a ${assinantes.join(', ')}.` : 'Minuta salva');
            return id;
        } catch (e) {
            toast.error(e?.message || 'Não foi possível salvar');
            return null;
        } finally { setOcupado(false); }
    };

    const visualizar = async () => {
        let id = docId;
        if (!leitura && (sujo || !id)) id = await salvar();
        if (!id) return;
        setOcupado(true);
        try {
            const r = await onPdf(id);
            setPdf({ ...r, titulo: titulo || 'Documento' });
        } catch (e) { toast.error(e?.message || 'Não foi possível gerar o PDF'); } finally { setOcupado(false); }
    };

    /** O texto em Word (.docx), para quem precisa abrir fora da plataforma. */
    const baixarDocx = async () => {
        let id = docId;
        if (!leitura && (sujo || !id)) id = await salvar();
        if (!id) return;
        setDocxOcupado(true);
        try { baixarResposta(await onDocx(id)); } catch (e) { toast.error(e?.message || 'Não foi possível gerar o arquivo do Word'); } finally { setDocxOcupado(false); }
    };

    // Texto não salvo: fechar a aba ou recarregar a página pede confirmação do navegador.
    useEffect(() => {
        if (!aberto || !sujo || leitura) return undefined;
        const avisar = (e) => { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', avisar);
        return () => window.removeEventListener('beforeunload', avisar);
    }, [aberto, sujo, leitura]);

    const fechar = () => {
        if (sujo && !leitura) { setConfirmarSaida(true); return; }
        onFechar();
    };

    return (
        <Dialog open={aberto} onOpenChange={(o) => !o && fechar()}>
            <DialogContent className={DIALOGO_CHEIO} onEscapeKeyDown={(e) => { if (sujo && !leitura) { e.preventDefault(); setConfirmarSaida(true); } }}>
                <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-700 px-3 py-2">
                    <FileText className="w-5 h-5 text-indigo-600 shrink-0 hidden sm:block" aria-hidden />
                    <DialogTitle className="sr-only">{leitura ? titulo : docId ? 'Editar minuta' : 'Nova minuta'}</DialogTitle>
                    <DialogDescription className="sr-only">Editor de documento do processo</DialogDescription>
                    {leitura ? (
                        <p className="font-medium flex-1 min-w-0 truncate">{titulo} <span className="text-sm font-normal text-slate-600 dark:text-slate-400">· {tipo}</span></p>
                    ) : (
                        <>
                            <Input aria-label="Título do documento" placeholder="Título do documento" value={titulo} onChange={(e) => { setTitulo(e.target.value); setSujo(true); }} className="h-9 flex-1 min-w-[12rem]" />
                            <select aria-label="Tipo de documento" value={tipo} onChange={(e) => { setTipo(e.target.value); setSujo(true); }} className="h-9 rounded-md border border-input bg-transparent dark:bg-slate-900 px-2 text-sm w-full sm:w-auto">
                                {tipos.map((t) => <option key={t} value={t}>{t}</option>)}
                            </select>
                            {!docId && modelos.length > 0 && (
                                <select aria-label="Começar de um modelo" value="" onChange={(e) => usarModelo(e.target.value)} className="h-9 rounded-md border border-input bg-transparent dark:bg-slate-900 px-2 text-sm w-full sm:w-auto">
                                    <option value="">Usar modelo…</option>
                                    {modelos.map((m) => <option key={m.id} value={m.id}>{m.nome}{m.tipo_documento ? ` (${m.tipo_documento})` : ''}</option>)}
                                </select>
                            )}
                        </>
                    )}
                    <div className="flex items-center gap-2 ml-auto">
                        {!leitura && <span className="text-xs text-slate-600 dark:text-slate-400" aria-live="polite">{ocupado ? 'Salvando…' : sujo ? 'Alterações não salvas' : docId ? 'Salvo' : ''}</span>}
                        {leitura && inicial?.podeRevisar && (
                            <Button size="sm" className="gap-1" disabled={ocupado} onClick={() => setConfirmarRevisao(true)}><PenSquare className="w-4 h-4" /> Revisar</Button>
                        )}
                        <Button size="sm" variant="outline" className="gap-1" disabled={ocupado} onClick={visualizar}><Eye className="w-4 h-4" /> <span className="hidden sm:inline">{leitura ? 'PDF' : 'Visualizar PDF'}</span></Button>
                        {onDocx && (
                            <Button size="sm" variant="outline" className="gap-1" disabled={ocupado || docxOcupado} onClick={baixarDocx} title="Baixar em Word (.docx), que abre também no LibreOffice">
                                {docxOcupado ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />} <span className="hidden sm:inline">Word</span><span className="sr-only sm:hidden">Baixar em Word</span>
                            </Button>
                        )}
                        {!leitura && <Button size="sm" className="gap-1" disabled={ocupado || !titulo.trim()} onClick={salvar}>{ocupado ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Salvar</Button>}
                        <Button size="sm" variant="ghost" onClick={fechar} aria-label="Fechar"><X className="w-4 h-4" /></Button>
                    </div>
                </div>
                {confirmarSaida && (
                    <div role="alert" className="flex flex-wrap items-center gap-2 px-3 py-2 bg-amber-50 dark:bg-amber-950 border-b border-amber-200 dark:border-amber-800 text-sm text-amber-900 dark:text-amber-100">
                        <span className="flex-1 min-w-[12rem]">Há alterações não salvas.</span>
                        <Button size="sm" variant="outline" onClick={() => setConfirmarSaida(false)}>Continuar editando</Button>
                        <Button size="sm" variant="outline" onClick={onFechar}>Descartar</Button>
                        <Button size="sm" onClick={async () => { if (await salvar()) onFechar(); }}>Salvar e fechar</Button>
                    </div>
                )}
                {confirmarRevisao && (
                    <div role="alert" className="flex flex-wrap items-center gap-2 px-3 py-2 bg-amber-50 dark:bg-amber-950 border-b border-amber-200 dark:border-amber-800 text-sm text-amber-900 dark:text-amber-100">
                        <span className="flex-1 min-w-[12rem]">
                            A minuta está assinada por {assinantes.join(', ')}. Se você salvar alguma alteração, as assinaturas são retiradas e pedidas de novo a quem assinou.
                            A redação assinada fica guardada em Versões.
                        </span>
                        <Button size="sm" variant="outline" onClick={() => setConfirmarRevisao(false)}>Cancelar</Button>
                        <Button size="sm" onClick={() => { setRevisando(true); setConfirmarRevisao(false); }}>Revisar mesmo assim</Button>
                    </div>
                )}
                {!leitura && (inicial?.nomeArquivo || retiraAssinaturas) && (
                    <div role="status" className="px-3 py-2 bg-sky-50 dark:bg-sky-950 border-b border-sky-200 dark:border-sky-800 text-sm text-sky-900 dark:text-sky-100 space-y-1">
                        {inicial?.nomeArquivo && (
                            <p>
                                Aberto a partir do arquivo <strong>{inicial.nomeArquivo}</strong>. Confira o texto e ajuste o que precisar. Ao salvar, a minuta passa a ser editada aqui
                                e o arquivo original fica guardado, intacto, em Versões.
                            </p>
                        )}
                        {retiraAssinaturas && <p>Ao salvar, as assinaturas de {assinantes.join(', ')} são retiradas e pedidas de novo.</p>}
                        {(inicial?.avisos || []).length > 0 && (
                            <ul className="list-disc pl-5 text-xs">{inicial.avisos.map((a) => <li key={a}>{a}</li>)}</ul>
                        )}
                    </div>
                )}
                <div className="flex-1 min-h-0 p-0 sm:p-2">
                    {aberto && (
                        <EditorDocumento
                            key={versaoEditor}
                            conteudo={conteudoInicial}
                            somenteLeitura={leitura}
                            config={docCfg}
                            autoFocus={!leitura}
                            onChange={(j) => { conteudo.current = j; setSujo(true); }}
                            onSalvar={salvar}
                            converterArquivo={onConverter}
                            orgId={orgId}
                        />
                    )}
                </div>
                <VisualizadorPdf pdf={pdf} onFechar={() => setPdf(null)} />
            </DialogContent>
        </Dialog>
    );
}
