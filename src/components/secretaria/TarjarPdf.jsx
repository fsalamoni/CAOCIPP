import React, { useEffect, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import jsPDF from 'jspdf';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { emPixels, resumoTarjas, retangulo } from '@/lib/tarja';

// Resolução da cópia tarjada: 2 × 72 = 144 pontos por polegada (legível e de tamanho razoável).
const ESCALA_SAIDA = 2;
const ESCALA_TELA = 1.5;

async function abrirPdf(file) {
    const [pdfjs, worker] = await Promise.all([
        import('pdfjs-dist/legacy/build/pdf.mjs'),
        import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    ]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
}

async function desenhar(pagina, escala, canvas) {
    const vp = pagina.getViewport({ scale: escala });
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    await pagina.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    return canvas;
}

/**
 * Gera a cópia tarjada: cada página vira imagem e as tarjas são pintadas de preto
 * por cima, antes de virar PDF. Assim nada do que está sob a tarja sobra no
 * arquivo (nem texto escondido), mas o texto deixa de ser selecionável.
 */
export async function gerarTarjado(doc, tarjas, nome, onPagina = () => {}) {
    let pdf = null;
    for (let n = 1; n <= doc.numPages; n += 1) {
        const pagina = await doc.getPage(n);
        const { width: w, height: h } = pagina.getViewport({ scale: 1 });
        const canvas = await desenhar(pagina, ESCALA_SAIDA, document.createElement('canvas'));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#000';
        for (const r of tarjas[n] || []) { const p = emPixels(r, canvas.width, canvas.height); ctx.fillRect(p.x, p.y, p.w, p.h); }
        const orientacao = w > h ? 'l' : 'p';
        if (!pdf) pdf = new jsPDF({ unit: 'pt', format: [w, h], orientation: orientacao, compress: true });
        else pdf.addPage([w, h], orientacao);
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.85), 'JPEG', 0, 0, w, h);
        canvas.width = 0; canvas.height = 0;
        onPagina(n, doc.numPages);
    }
    return new File([pdf.output('blob')], nome, { type: 'application/pdf' });
}

function Pagina({ doc, n, tarjas, onTarjas }) {
    const canvas = useRef(null);
    const area = useRef(null);
    const [inicio, setInicio] = useState(null);
    const [atual, setAtual] = useState(null);
    useEffect(() => {
        let vivo = true;
        doc.getPage(n).then((p) => vivo && canvas.current && desenhar(p, ESCALA_TELA, canvas.current)).catch(() => {});
        return () => { vivo = false; };
    }, [doc, n]);
    const ponto = (e) => {
        const b = area.current.getBoundingClientRect();
        return { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height };
    };
    const soltar = (e) => {
        if (!inicio) return;
        const r = retangulo(inicio, ponto(e));
        setInicio(null); setAtual(null);
        if (r) onTarjas([...tarjas, r]);
    };
    const tirar = (i) => onTarjas(tarjas.filter((_, j) => j !== i));
    const caixa = (r) => ({ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` });
    const provisoria = inicio && atual ? retangulo(inicio, atual, 0) : null;
    return (
        <figure className="space-y-1">
            <figcaption className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                <span>Página {n}{tarjas.length ? ` · ${tarjas.length} ${tarjas.length > 1 ? 'tarjas' : 'tarja'}` : ''}</span>
                <span className="flex gap-1">
                    <Button type="button" size="sm" variant="ghost" className="h-7" onClick={() => onTarjas([{ x: 0, y: 0, w: 1, h: 1 }])}>Tarjar a página inteira</Button>
                    {tarjas.length > 0 && <Button type="button" size="sm" variant="ghost" className="h-7" onClick={() => onTarjas([])}>Tirar as tarjas da página</Button>}
                </span>
            </figcaption>
            <div ref={area} className="relative select-none touch-none cursor-crosshair border border-slate-300 dark:border-slate-600 bg-white"
                onPointerDown={(e) => { if (e.target !== e.currentTarget && e.target.tagName !== 'CANVAS') return; e.currentTarget.setPointerCapture(e.pointerId); setInicio(ponto(e)); setAtual(ponto(e)); }}
                onPointerMove={(e) => { if (inicio) setAtual(ponto(e)); }}
                onPointerUp={soltar} onPointerCancel={() => { setInicio(null); setAtual(null); }}>
                <canvas ref={canvas} className="block w-full h-auto" aria-label={`Página ${n}: arraste sobre o que deve ser tarjado`} />
                {tarjas.map((r, i) => (
                    <div key={`${r.x}-${r.y}-${i}`} role="button" tabIndex={0} aria-label={`Tarja ${i + 1} da página ${n}. Delete tira a tarja`}
                        onKeyDown={(e) => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); tirar(i); } }}
                        className="group absolute bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-400" style={caixa(r)}>
                        <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => tirar(i)} aria-label={`Tirar a tarja ${i + 1} da página ${n}`}
                            className="absolute -top-2.5 -right-2.5 hidden group-hover:flex group-focus-within:flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-black">
                            <X className="w-3 h-3" aria-hidden />
                        </button>
                    </div>
                ))}
                {provisoria && <div className="absolute border-2 border-dashed border-amber-500 bg-black/60 pointer-events-none" style={caixa(provisoria)} />}
            </div>
        </figure>
    );
}

/**
 * Tarjar trechos de um PDF antes de ele entrar no processo. `onPronto(arquivo, resumo)` recebe a cópia
 * tarjada; o arquivo original não é enviado.
 */
export default function TarjarPdf({ file, onPronto, onFechar }) {
    const [doc, setDoc] = useState(null);
    const [erro, setErro] = useState('');
    const [tarjas, setTarjas] = useState({});
    const [gerando, setGerando] = useState(null); // { n, total }
    useEffect(() => {
        let vivo = true;
        abrirPdf(file).then((d) => vivo && setDoc(d)).catch(() => vivo && setErro('Não foi possível abrir este PDF (protegido por senha ou danificado).'));
        return () => { vivo = false; };
    }, [file]);
    const resumo = resumoTarjas(tarjas);
    const algum = Object.values(tarjas).some((l) => l.length);
    const aplicar = async () => {
        setGerando({ n: 0, total: doc.numPages });
        try {
            const nome = `${String(file.name).replace(/\.pdf$/i, '')}-tarjado.pdf`;
            const novo = await gerarTarjado(doc, tarjas, nome, (n, total) => setGerando({ n, total }));
            onPronto(novo, resumo);
        } catch {
            setErro('Não foi possível gerar a cópia tarjada. Tente de novo.');
            setGerando(null);
        }
    };
    return (
        <Dialog open onOpenChange={(o) => { if (!o && !gerando) onFechar(); }}>
            <DialogContent className="max-w-5xl h-[94vh] flex flex-col">
                <DialogHeader>
                    <DialogTitle>Tarjar trechos</DialogTitle>
                    <DialogDescription>
                        Arraste sobre o que as partes não podem ver (CPF, endereço, dado de saúde, nome de vítima). Vai ao processo só a cópia tarjada:
                        cada página vira imagem, com a tarja pintada por cima, e o texto deixa de ser selecionável. O arquivo original não é enviado.
                    </DialogDescription>
                </DialogHeader>
                <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
                    {erro && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{erro}</p>}
                    {!doc && !erro && <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Abrindo o PDF…</p>}
                    {doc && Array.from({ length: doc.numPages }, (_, i) => i + 1).map((n) => (
                        <Pagina key={n} doc={doc} n={n} tarjas={tarjas[n] || []} onTarjas={(l) => setTarjas((t) => ({ ...t, [n]: l }))} />
                    ))}
                </div>
                <DialogFooter className="gap-2 sm:gap-2 items-center">
                    <span role="status" className="mr-auto text-sm text-slate-600 dark:text-slate-400">
                        {gerando ? `Gerando a cópia tarjada: página ${gerando.n} de ${gerando.total}…` : resumo}
                    </span>
                    <Button variant="ghost" disabled={!!gerando} onClick={onFechar}>Cancelar</Button>
                    <Button disabled={!doc || !algum || !!gerando} onClick={aplicar}>{gerando ? 'Gerando…' : 'Usar a cópia tarjada'}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
