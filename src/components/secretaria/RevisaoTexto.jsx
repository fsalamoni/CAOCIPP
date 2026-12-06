import React, { useEffect, useState } from 'react';
import { Loader2, SpellCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { revisarTexto } from '@/services/secretariaService';
import { deslocar, juntarBlocos, noEditor, tipoLegivel } from '@/lib/revisaoTexto';

// Se a revisão está no ar, por órgão (uma consulta por carga da página; guarda a promessa).
const noAr = new Map();

/** Parágrafos do editor com a posição onde o texto de cada um começa. */
function blocosDo(doc) {
    const out = [];
    doc.descendants((n, pos) => {
        if (!n.isTextblock) return true;
        out.push({ pos: pos + 1, texto: n.textBetween(0, n.content.size, undefined, '￼') });
        return false;
    });
    return out;
}

/**
 * Revisão de ortografia e gramática do editor (LanguageTool do próprio
 * projeto, docs/SERVICOS_DOCUMENTOS.md). Só aparece quando o serviço está no ar.
 */
export default function RevisaoTexto({ editor, orgId }) {
    const [disponivel, setDisponivel] = useState(false);
    const [itens, setItens] = useState(null);
    const [revisando, setRevisando] = useState(false);

    useEffect(() => {
        if (!orgId) return undefined;
        let vivo = true;
        if (!noAr.has(orgId)) noAr.set(orgId, revisarTexto(orgId, { consultar: true }).then((r) => !!r?.disponivel).catch(() => false));
        noAr.get(orgId).then((v) => { if (vivo) setDisponivel(v); });
        return () => { vivo = false; };
    }, [orgId]);

    if (!disponivel || !editor) return null;

    const revisar = async () => {
        setRevisando(true);
        try {
            const { texto, mapa } = juntarBlocos(blocosDo(editor.state.doc));
            const r = await revisarTexto(orgId, { texto });
            setItens((r?.apontamentos || []).map((a, i) => ({ ...a, id: i, ...noEditor(a, mapa) })).filter((a) => a.original && !a.original.includes('￼')));
        } catch (e) {
            toast.error(e?.message || 'A revisão não respondeu agora.');
        } finally { setRevisando(false); }
    };
    const ir = (a) => editor.chain().focus().setTextSelection({ from: a.from, to: a.to }).scrollIntoView().run();
    const tirar = (a) => setItens((l) => l.filter((x) => x.id !== a.id));
    const trocar = (a, novo) => {
        if (editor.state.doc.textBetween(a.from, a.to) !== a.original) {
            toast.warning('Esse trecho mudou depois da revisão. Revise de novo.');
            return tirar(a);
        }
        editor.chain().focus().command(({ tr }) => { tr.insertText(novo, a.from, a.to); return true; }).run();
        setItens((l) => deslocar(l.filter((x) => x.id !== a.id), a.from, a.to, novo));
    };

    return (
        <Popover onOpenChange={(o) => { if (o && !itens) revisar(); }}>
            <PopoverTrigger asChild>
                <button type="button" title="Revisar ortografia e gramática" aria-label="Revisar ortografia e gramática" onMouseDown={(e) => e.preventDefault()}
                    className="h-8 px-1.5 shrink-0 inline-flex items-center gap-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-sm">
                    <SpellCheck className="w-4 h-4" aria-hidden /> Revisar
                </button>
            </PopoverTrigger>
            <PopoverContent className="w-96 p-2 space-y-2" onOpenAutoFocus={(e) => e.preventDefault()}>
                <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">Revisão do texto</p>
                    <Button size="sm" variant="outline" disabled={revisando} onClick={revisar}>
                        {revisando ? <><Loader2 className="w-3 h-3 mr-1 animate-spin" aria-hidden /> Revisando…</> : 'Revisar de novo'}
                    </Button>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">Feita no servidor do próprio SIGO, sem IA: o texto não vai a terceiros nem fica guardado.</p>
                <div role="status" aria-live="polite" className="text-sm">
                    {itens && !revisando && (itens.length ? `${itens.length} ${itens.length > 1 ? 'sugestões' : 'sugestão'}` : 'Nenhuma sugestão. O texto parece correto.')}
                </div>
                <ul className="max-h-80 overflow-y-auto space-y-2">
                    {(itens || []).map((a) => (
                        <li key={a.id} className="rounded border border-slate-200 dark:border-slate-700 p-2 text-sm space-y-1">
                            <p className="text-xs text-slate-600 dark:text-slate-400">{tipoLegivel(a.tipo)}</p>
                            <button type="button" onClick={() => ir(a)} className="text-left underline decoration-dotted decoration-red-500 underline-offset-2 font-medium">“{a.original}”</button>
                            <p>{a.mensagem}</p>
                            <div className="flex flex-wrap gap-1">
                                {a.sugestoes.map((s) => <Button key={s} size="sm" variant="secondary" className="h-7" onClick={() => trocar(a, s)} aria-label={`Trocar “${a.original}” por “${s}”`}>{s || '(apagar)'}</Button>)}
                                <Button size="sm" variant="ghost" className="h-7" onClick={() => tirar(a)}>Ignorar</Button>
                            </div>
                        </li>
                    ))}
                </ul>
            </PopoverContent>
        </Popover>
    );
}
