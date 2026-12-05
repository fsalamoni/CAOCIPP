import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Loader2, Lock, Plus, Search, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { labAcervo } from '@/services/laboratorioService';

const MAX_FONTES = 12;
const VAZIO = { tema: '', fontes: [], rascunho: null, titulo: '', texto: '' };
const brl = (v) => `R$ ${Number(v || 0).toFixed(2).replace('.', ',')}`;

/**
 * Wiki do órgão (docs/LABORATORIO.md, 6.79): quem cura o acervo escolhe o tema e os documentos, a IA escreve o
 * rascunho com a fonte [N] em cada afirmação, a pessoa revê e publica. A página vira um documento da coleção "Wiki".
 * Nada é guardado antes de "Publicar"; o rascunho fica só neste navegador (sessionStorage) para não se perder.
 */
export default function WikiDialog({ orgId, aberto, fechar, aoPublicar }) {
    const chave = `sigo.wiki.rascunho.${orgId}`;
    const [w, setW] = useState(() => {
        try { return { ...VAZIO, ...JSON.parse(sessionStorage.getItem(chave) || '{}') }; } catch { return VAZIO; }
    });
    const [q, setQ] = useState('');
    const [achados, setAchados] = useState(null);
    const [ocupado, setOcupado] = useState('');
    const [erro, setErro] = useState('');
    useEffect(() => { try { sessionStorage.setItem(chave, JSON.stringify(w)); } catch { /* sem armazenamento: o rascunho vive só nesta janela */ } }, [w, chave]);

    const buscar = async (ev) => {
        ev?.preventDefault();
        setOcupado('buscar'); setErro('');
        try { setAchados((await labAcervo(orgId, 'listar', { q, por_pagina: 20 })).itens); } catch (e) { setErro(e?.message || 'Não foi possível buscar.'); } finally { setOcupado(''); }
    };
    // Por que um documento não serve de fonte (o servidor confere de novo).
    const impedimento = (it) => ((it.etiquetas || []).includes('wiki') ? 'já é página da wiki' : it.sem_ia ? 'marcado para não ir à IA' : it.sem_texto ? 'sem texto lido' : '');
    const escolhidos = new Set(w.fontes.map((f) => f.id));
    const compilar = async () => {
        setOcupado('compilar'); setErro('');
        try {
            const r = await labAcervo(orgId, 'wiki_compilar', { tema: w.tema, fontes: w.fontes.map((f) => f.id) });
            setW({ ...w, rascunho: r, titulo: r.titulo, texto: r.texto });
        } catch (e) { setErro(e?.message || 'Não foi possível compilar.'); } finally { setOcupado(''); }
    };
    const publicar = async () => {
        setOcupado('publicar'); setErro('');
        try {
            const r = await labAcervo(orgId, 'wiki_publicar', { titulo: w.titulo, texto: w.texto, fontes: w.rascunho.fontes.map((f) => f.id) });
            if (!r.criados?.length) { setErro(r.duplicados?.length ? 'Já existe no acervo uma página com este mesmo texto.' : 'A página não foi aceita pelo acervo.'); return; }
            toast.success(r.wiki?.restrita ? 'Página publicada com acesso restrito (uma das fontes é restrita).' : 'Página publicada na wiki.');
            setW(VAZIO); setAchados(null); setQ('');
            aoPublicar(r);
            fechar();
        } catch (e) { setErro(e?.message || 'Não foi possível publicar.'); } finally { setOcupado(''); }
    };
    const r = w.rascunho;

    return (
        <Dialog open={aberto} onOpenChange={(v) => { if (!v && !ocupado) fechar(); }}>
            <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-4xl overflow-y-auto sm:w-full" data-wiki>
                <DialogHeader>
                    <DialogTitle>{r ? 'Rever e publicar a página' : 'Nova página da wiki'}</DialogTitle>
                    <DialogDescription>
                        {r ? 'O texto abaixo é um rascunho escrito pela IA. Confira com as fontes, corrija o que for preciso e publique. Cada parágrafo e cada item de lista precisa terminar com a fonte, como [1].'
                            : `Escolha o tema e até ${MAX_FONTES} documentos do acervo. A IA escreve o rascunho só com o que está neles; nada é publicado sem a sua revisão. O custo entra no orçamento de IA do órgão.`}
                    </DialogDescription>
                </DialogHeader>

                {erro && <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/50 dark:text-red-100">{erro}</p>}

                {!r ? (
                    <div className="space-y-4 text-sm">
                        <label htmlFor="wiki-tema" className="block font-medium text-slate-900 dark:text-white">Tema da página
                            <Input id="wiki-tema" className="mt-1" placeholder="Ex.: Dispensa de licitação por valor: requisitos e passo a passo" value={w.tema} onChange={(e) => setW({ ...w, tema: e.target.value })} />
                        </label>
                        <div>
                            <p className="font-medium text-slate-900 dark:text-white">Fontes escolhidas ({w.fontes.length} de {MAX_FONTES})</p>
                            {!w.fontes.length ? <p className="mt-1 text-slate-600 dark:text-slate-300">Nenhuma ainda. Busque abaixo e adicione os documentos que tratam do tema.</p> : (
                                <ol className="mt-1 space-y-1" data-wiki-fontes>
                                    {w.fontes.map((f, i) => (
                                        <li key={f.id} className="flex items-center gap-2 rounded-md border border-slate-200 px-2 py-1 dark:border-slate-700">
                                            <span className="font-mono text-xs text-slate-600 dark:text-slate-300">[{i + 1}]</span>
                                            <span className="min-w-0 flex-1 truncate text-slate-900 dark:text-white">{f.titulo}</span>
                                            <Button size="sm" variant="ghost" aria-label={`Tirar ${f.titulo}`} disabled={!!ocupado} onClick={() => setW({ ...w, fontes: w.fontes.filter((x) => x.id !== f.id) })}><X className="h-4 w-4" aria-hidden /></Button>
                                        </li>
                                    ))}
                                </ol>
                            )}
                        </div>
                        <form onSubmit={buscar} className="flex gap-2">
                            <Input aria-label="Buscar documentos do acervo" placeholder="Buscar no acervo por palavras" value={q} onChange={(e) => setQ(e.target.value)} />
                            <Button type="submit" variant="outline" className="gap-1.5" disabled={!!ocupado}>{ocupado === 'buscar' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />} Buscar</Button>
                        </form>
                        {achados && (achados.length === 0 ? <p className="text-slate-600 dark:text-slate-300">Nada encontrado. Tente outras palavras.</p> : (
                            <ul className="max-h-64 space-y-1 overflow-auto" data-wiki-achados>
                                {achados.map((it) => {
                                    const motivo = impedimento(it);
                                    return (
                                        <li key={it.id} className="flex items-center gap-2 rounded-md border border-slate-200 px-2 py-1 dark:border-slate-700">
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate text-slate-900 dark:text-white">{it.titulo}</span>
                                                {(motivo || it.acesso?.modo === 'restrito') && <span className="block text-xs text-amber-800 dark:text-amber-300">{motivo || 'acesso restrito: a página nascerá restrita'}</span>}
                                            </span>
                                            <Button size="sm" variant="outline" className="gap-1" disabled={!!motivo || escolhidos.has(it.id) || w.fontes.length >= MAX_FONTES}
                                                onClick={() => setW({ ...w, fontes: [...w.fontes, { id: it.id, titulo: it.titulo }] })}>
                                                <Plus className="h-4 w-4" aria-hidden /> {escolhidos.has(it.id) ? 'Adicionado' : 'Adicionar'}
                                            </Button>
                                        </li>
                                    );
                                })}
                            </ul>
                        ))}
                    </div>
                ) : (
                    <div className="grid gap-4 text-sm lg:grid-cols-[1fr_16rem]">
                        <div className="space-y-3">
                            <label htmlFor="wiki-titulo" className="block font-medium text-slate-900 dark:text-white">Título
                                <Input id="wiki-titulo" className="mt-1" value={w.titulo} onChange={(e) => setW({ ...w, titulo: e.target.value })} />
                            </label>
                            <label htmlFor="wiki-texto" className="block font-medium text-slate-900 dark:text-white">Texto (Markdown)
                                <Textarea id="wiki-texto" rows={18} className="mt-1 font-mono text-xs leading-relaxed" value={w.texto} onChange={(e) => setW({ ...w, texto: e.target.value })} />
                            </label>
                            {r.sem_fonte?.length > 0 && w.texto === r.texto && (
                                <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100" data-wiki-sem-fonte>
                                    <p className="flex items-center gap-1.5 font-medium"><AlertTriangle className="h-4 w-4" aria-hidden /> A IA deixou {r.sem_fonte.length} trecho(s) sem fonte. Acrescente a fonte ou apague o trecho:</p>
                                    <ul className="mt-1 list-disc pl-5">{r.sem_fonte.map((t, i) => <li key={i}>{t}</li>)}</ul>
                                </div>
                            )}
                        </div>
                        <aside className="space-y-3">
                            <div>
                                <p className="font-medium text-slate-900 dark:text-white">Fontes</p>
                                <ol className="mt-1 space-y-1">
                                    {r.fontes.map((f) => (
                                        <li key={f.id} className="text-slate-800 dark:text-slate-100">
                                            <span className="font-mono text-xs">[{f.n}]</span> {f.titulo}
                                            {f.restrito && <span className="ml-1 inline-flex items-center gap-0.5 text-xs text-amber-800 dark:text-amber-300"><Lock className="h-3 w-3" aria-hidden /> restrito</span>}
                                            {f.cortado && <span className="block text-xs text-slate-600 dark:text-slate-300">documento longo: a IA leu só o começo</span>}
                                        </li>
                                    ))}
                                </ol>
                            </div>
                            {r.restrita && <p className="rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">Uma fonte tem acesso restrito: a página será publicada com acesso restrito (você e quem cura o acervo).</p>}
                            <p className="text-xs text-slate-600 dark:text-slate-300">Rascunho: {r.modelo}, {brl(r.custo_brl)}. O rascunho fica só neste navegador até você publicar.</p>
                        </aside>
                    </div>
                )}

                <DialogFooter className="gap-2">
                    {r && <Button variant="ghost" disabled={!!ocupado} onClick={() => { setW({ ...w, rascunho: null }); setErro(''); }}>Voltar às fontes</Button>}
                    <Button variant="ghost" disabled={!!ocupado} onClick={fechar}>Fechar</Button>
                    {!r && (
                        <Button className="gap-1.5" disabled={!!ocupado || w.tema.trim().length < 5 || !w.fontes.length} onClick={compilar}>
                            {ocupado === 'compilar' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />}
                            {ocupado === 'compilar' ? 'Escrevendo o rascunho…' : 'Escrever o rascunho com IA'}
                        </Button>
                    )}
                    {r && <Button disabled={!!ocupado || !w.titulo.trim() || !w.texto.trim()} onClick={publicar}>{ocupado === 'publicar' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}Publicar na wiki</Button>}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
