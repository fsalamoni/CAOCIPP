import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { secDocumento } from '@/services/secretariaService';
import { textoDoConteudo, compararTextos, soAsMudancas } from '@/lib/diffMinuta';

/**
 * O que mudou de uma redação para a seguinte (ou para a atual), palavra a
 * palavra, como o controle de alterações do Word: verde sublinhado entrou,
 * vermelho riscado saiu. Lê as duas redações pelo servidor (`baixar`), que
 * confere quem pode ler. Só para redações do editor; arquivo enviado não compara.
 */
export default function CompararRedacoes({ orgId, procId, documento, de, para, onFechar }) {
    const aberto = !!(documento && de);
    const ler = (versaoId) => secDocumento(orgId, procId, 'baixar', { docId: documento.id, ...(versaoId ? { versaoId } : {}) });
    const q = useQuery({
        queryKey: ['sec-doc-comparar', orgId, procId, documento?.id, de?.id, para?.id || 'atual', documento?.versoes],
        queryFn: async () => {
            const [a, b] = await Promise.all([ler(de.id), ler(para?.id)]);
            return compararTextos(textoDoConteudo(a.conteudo), textoDoConteudo(b.conteudo));
        },
        enabled: aberto,
        staleTime: Infinity,
    });
    const [resumido, setResumido] = useState(true);
    const trechos = useMemo(() => (q.data ? (resumido ? soAsMudancas(q.data.trechos) : q.data.trechos) : []), [q.data, resumido]);
    const nome = (v, rotulo) => (v ? `${rotulo.toLowerCase()}, de ${v.autor_nome || 'autor não identificado'}` : 'a redação atual');

    return (
        <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
            <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto w-[calc(100vw-1rem)] sm:w-full">
                <DialogHeader>
                    <DialogTitle>O que mudou: {documento?.titulo}</DialogTitle>
                    <DialogDescription>
                        De {nome(de, de?.rotulo)} para {nome(para, para?.rotulo)}. Em verde e sublinhado, o que entrou; em vermelho e riscado, o que saiu. Compara o texto; mudanças só de formatação (negrito, fonte, margem) não aparecem.
                    </DialogDescription>
                </DialogHeader>
                {q.isLoading && <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Comparando as redações…</p>}
                {q.isError && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{q.error?.message || 'Não foi possível comparar as redações.'}</p>}
                {q.data && (
                    <div className="space-y-3">
                        <div className="sticky -top-6 z-10 -mx-6 px-6 py-2 bg-white/95 dark:bg-slate-950/95 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-x-4 gap-y-2">
                            <p className="text-sm font-medium text-slate-900 dark:text-white" aria-live="polite">
                                {q.data.igual ? 'O texto é o mesmo nas duas redações.' : `${q.data.novas} ${q.data.novas === 1 ? 'palavra entrou' : 'palavras entraram'} e ${q.data.tiradas} ${q.data.tiradas === 1 ? 'saiu' : 'saíram'}.`}
                            </p>
                            {!q.data.igual && (
                                <div className="flex items-center gap-2 sm:ml-auto">
                                    <Switch id="so-mudancas" checked={resumido} onCheckedChange={setResumido} />
                                    <Label htmlFor="so-mudancas" className="text-sm">Só os trechos com mudança</Label>
                                </div>
                            )}
                        </div>
                        <div className="text-[15px] leading-7 whitespace-pre-wrap break-words text-slate-800 dark:text-slate-100 max-w-[75ch]" data-comparacao>
                            {trechos.map((t, i) => (
                                t.tipo === 'novo' ? <ins key={i} className="bg-emerald-100 text-emerald-950 underline decoration-emerald-700 decoration-2 dark:bg-emerald-900/60 dark:text-emerald-50 dark:decoration-emerald-300"><span className="sr-only">[entrou: </span>{t.texto}<span className="sr-only">]</span></ins>
                                    : t.tipo === 'tirado' ? <del key={i} className="bg-red-100 text-red-950 decoration-red-700 decoration-2 dark:bg-red-900/50 dark:text-red-50 dark:decoration-red-300"><span className="sr-only">[saiu: </span>{t.texto}<span className="sr-only">]</span></del>
                                        : t.tipo === 'pulo' ? <span key={i} className="block my-2 text-center text-xs text-slate-500 dark:text-slate-400 select-none" aria-label="trecho sem mudança omitido">· · · trecho sem mudança · · ·</span>
                                            : <span key={i}>{t.texto}</span>
                            ))}
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
