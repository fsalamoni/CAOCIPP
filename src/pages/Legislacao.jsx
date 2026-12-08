import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, BookOpen, ExternalLink, Loader2, RefreshCw, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { legislacao } from '@/services/laboratorioService';

// Legislação (docs/LEGISLACAO.md): busca por lei e artigo ou por palavras no acervo
// da plataforma e leitura do artigo com o aviso da versão do texto e a fonte oficial.
// O link do assistente abre aqui (?caminho=...&artigo=...). Só membros de algum órgão.

export const rotuloArtigo = (a) => (!a ? 'Preâmbulo' : a === 'unico' ? 'Art. único' : `Art. ${a}`);

/** Mesmo texto do servidor (shared/labLegislacao.ts, avisoVersao), para a pessoa saber o que está lendo. */
export function avisoVersao(d) {
    const partes = [];
    if (d.revogada) partes.push('Norma marcada como REVOGADA no acervo');
    else if (d.situacao) partes.push(`Situação no acervo: ${d.situacao}`);
    partes.push(d.compilada ? 'texto com as alterações (compilado)' : 'redação ORIGINAL, sem as alterações posteriores');
    if (d.origem === 'complemento') partes.push('texto atualizado de fonte oficial');
    return `${partes.join('; ')}. Confira a vigência e a redação na fonte oficial antes de citar.`;
}

const nomeNorma = (d) => `${d.titulo || d.caminho}${d.uf ? ` (${d.uf})` : ''}`;
const ESFERAS = [['', 'Tudo'], ['RS', 'Só leis do RS']];

function Selos({ d }) {
    return (
        <span className="flex flex-wrap gap-1">
            {d.revogada && <Badge className="bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-100 hover:bg-red-100 font-normal">Revogada</Badge>}
            <Badge className={`font-normal ${d.compilada ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100 hover:bg-emerald-100' : 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100 hover:bg-amber-100'}`}>
                {d.compilada ? 'Texto compilado' : 'Redação original'}
            </Badge>
        </span>
    );
}

function Aviso({ d }) {
    return (
        <p className="flex gap-2 text-sm rounded-md border border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100 p-3">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> <span>{avisoVersao(d)}</span>
        </p>
    );
}

export default function Legislacao() {
    const [params, setParams] = useSearchParams();
    const [consulta, setConsulta] = useState(params.get('q') || '');
    const [uf, setUf] = useState(params.get('uf') || '');
    const [busca, setBusca] = useState({ carregando: false, erro: '', dados: null });
    const [leitura, setLeitura] = useState({ carregando: false, erro: '', dados: null });
    const [indisponivel, setIndisponivel] = useState(false);
    const leituraRef = useRef(null);

    const buscar = async (q = consulta, u = uf) => {
        if (!q.trim()) return;
        setBusca({ carregando: true, erro: '', dados: null });
        try {
            const r = await legislacao('buscar', { consulta: q.trim(), ...(u ? { uf: u } : {}) });
            if (r.disponivel === false) { setIndisponivel(true); setBusca({ carregando: false, erro: '', dados: null }); return; }
            setBusca({ carregando: false, erro: '', dados: r });
            const p = new URLSearchParams(params);
            p.set('q', q.trim()); if (u) p.set('uf', u); else p.delete('uf');
            setParams(p, { replace: true });
        } catch (e) {
            setBusca({ carregando: false, erro: e?.message || 'Não foi possível buscar.', dados: null });
        }
    };

    const ler = async (caminho, artigo) => {
        setLeitura({ carregando: true, erro: '', dados: null });
        const p = new URLSearchParams(params);
        p.set('caminho', caminho); if (artigo) p.set('artigo', artigo); else p.delete('artigo');
        setParams(p, { replace: true });
        try {
            const r = await legislacao('ler', { caminho, ...(artigo ? { artigo } : {}) });
            if (r.disponivel === false) { setIndisponivel(true); setLeitura({ carregando: false, erro: '', dados: null }); return; }
            setLeitura({ carregando: false, erro: '', dados: { ...r, artigo: artigo || null } });
            requestAnimationFrame(() => leituraRef.current?.focus());
        } catch (e) {
            setLeitura({ carregando: false, erro: e?.message || 'Não foi possível abrir a norma.', dados: null });
        }
    };

    useEffect(() => {
        if (params.get('caminho')) ler(params.get('caminho'), params.get('artigo') || '');
        if (params.get('q')) buscar(params.get('q'), params.get('uf') || '');
    }, []);

    const fecharLeitura = () => {
        const p = new URLSearchParams(params); p.delete('caminho'); p.delete('artigo');
        setParams(p, { replace: true });
        setLeitura({ carregando: false, erro: '', dados: null });
    };

    const rs = busca.dados?.resultados || [];
    const l = leitura.dados;
    const doc = l?.documento;

    return (
        <div className="space-y-5">
            <div>
                <h1 className="text-2xl font-semibold text-slate-900 dark:text-white flex items-center gap-2"><BookOpen className="w-6 h-6 text-indigo-600 dark:text-indigo-400" aria-hidden /> Legislação</h1>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-3xl">
                    Constituição, leis federais, leis do RS e súmulas e temas do STF e do STJ, por artigo. Digite a lei e o artigo (<em>art. 75 da Lei 14.133/2021</em>, <em>CF art. 37</em>) ou palavras. O assistente do Laboratório consulta o mesmo acervo.
                </p>
            </div>

            {indisponivel ? (
                <p role="status" className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 text-sm text-slate-700 dark:text-slate-200">
                    A legislação ainda não está no ar nesta instalação do SIGO. Quando o serviço for publicado, esta tela passa a funcionar sozinha.
                </p>
            ) : (
                <form className="flex flex-col md:flex-row gap-2 md:items-end" onSubmit={(e) => { e.preventDefault(); buscar(); }}>
                    <div className="flex-1">
                        <Label htmlFor="leg-consulta">Lei, artigo ou palavras</Label>
                        <Input id="leg-consulta" value={consulta} onChange={(e) => setConsulta(e.target.value)} placeholder="art. 37 da Constituição, Lei 8.429/1992 art. 11, dispensa de licitação…" maxLength={300} data-atalho-busca autoFocus={!params.get('caminho')} />
                    </div>
                    <div>
                        <Label htmlFor="leg-uf">Onde</Label>
                        <select id="leg-uf" value={uf} onChange={(e) => setUf(e.target.value)}
                            className="h-10 w-full md:w-40 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            {ESFERAS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
                        </select>
                    </div>
                    <Button type="submit" className="gap-1.5" disabled={busca.carregando || !consulta.trim()}>
                        {busca.carregando ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Search className="w-4 h-4" aria-hidden />} Buscar
                    </Button>
                </form>
            )}

            {/* Duas colunas só com busca e leitura juntas; pelo link do assistente (só a leitura), o texto ocupa a largura. */}
            <div className={`grid gap-5 ${(l || leitura.carregando || leitura.erro) && (busca.dados || busca.carregando || busca.erro) ? 'lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]' : ''}`}>
                <section aria-label="Resultados" className="space-y-2 min-w-0">
                    {busca.carregando && <p role="status" className="flex gap-2 items-center text-sm text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Buscando…</p>}
                    {busca.erro && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{busca.erro} <Button variant="link" size="sm" className="gap-1 px-1" onClick={() => buscar()}><RefreshCw className="w-3 h-3" aria-hidden /> Tentar de novo</Button></p>}
                    {busca.dados && !rs.length && (
                        <p role="status" className="text-sm text-slate-700 dark:text-slate-200 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4">
                            Nada achado para “{params.get('q') || consulta}”. Confira o número e o ano da lei ou tente outras palavras. Não achar aqui não prova que a norma não exista: o acervo não tem decretos, portarias nem leis municipais.
                        </p>
                    )}
                    {rs.length > 0 && <p className="text-xs text-slate-600 dark:text-slate-400">{rs.length} resultado(s)</p>}
                    <ul className="space-y-2">
                        {rs.map((r, i) => {
                            const ativo = doc?.caminho === r.caminho && (l?.artigo || null) === (r.artigo || null);
                            return (
                                <li key={`${r.caminho}-${r.artigo}-${r.ocorrencia}-${i}`}>
                                    <button type="button" onClick={() => ler(r.caminho, r.artigo || '')} aria-current={ativo ? 'true' : undefined}
                                        className={`w-full text-left rounded-md border p-3 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${ativo ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-indigo-300 dark:hover:border-indigo-700'}`}>
                                        <span className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="font-medium text-slate-900 dark:text-white">{rotuloArtigo(r.artigo)}{r.ocorrencia > 1 ? ` (${r.ocorrencia}ª ocorrência)` : ''}</span>
                                            <Selos d={r} />
                                        </span>
                                        <span className="block text-sm text-slate-700 dark:text-slate-300">{nomeNorma(r)}</span>
                                        <span className="block text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-3 whitespace-pre-line">{r.trecho}</span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </section>

                {(l || leitura.carregando || leitura.erro) && (
                    <section aria-label="Texto da norma" ref={leituraRef} tabIndex={-1} className="min-w-0 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3 focus:outline-none lg:sticky lg:top-4 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
                        <Button variant="ghost" size="sm" className="gap-1 -ml-2" onClick={fecharLeitura}><ArrowLeft className="w-4 h-4" aria-hidden /> Fechar o texto</Button>
                        {leitura.carregando && <p role="status" className="flex gap-2 items-center text-sm text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Abrindo…</p>}
                        {leitura.erro && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{leitura.erro}</p>}
                        {doc && (
                            <>
                                <div className="space-y-1">
                                    <h2 className="text-lg font-semibold text-slate-900 dark:text-white">{nomeNorma(doc)}{l.artigo ? `, ${rotuloArtigo(l.artigo).toLowerCase()}` : ''}</h2>
                                    {doc.ementa && <p className="text-sm text-slate-600 dark:text-slate-300">{doc.ementa}</p>}
                                    <Selos d={doc} />
                                </div>
                                <Aviso d={doc} />
                                {doc.fonte && /^https:\/\//.test(doc.fonte) && (
                                    <a href={doc.fonte} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-indigo-700 dark:text-indigo-300 underline underline-offset-2">
                                        Abrir na fonte oficial <ExternalLink className="w-3.5 h-3.5" aria-hidden /><span className="sr-only">(abre em nova aba)</span>
                                    </a>
                                )}
                                {l.artigo ? (
                                    l.artigos?.length ? l.artigos.map((a) => (
                                        <div key={`${a.ocorrencia}-${a.linha_ini}`}>
                                            {l.artigos.length > 1 && <p className="text-xs text-slate-600 dark:text-slate-400">{a.ocorrencia}ª ocorrência deste número no texto</p>}
                                            <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-900 dark:text-slate-100">{a.trecho}</pre>
                                        </div>
                                    )) : (
                                        <p className="text-sm text-slate-700 dark:text-slate-200">
                                            {rotuloArtigo(l.artigo)} não está no texto desta norma no acervo{doc.compilada ? '.' : ' (redação original: um artigo acrescentado depois pode existir).'}
                                        </p>
                                    )
                                ) : (
                                    <>
                                        <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-900 dark:text-slate-100">{l.texto}</pre>
                                        {l.cortado && <p className="text-xs text-slate-600 dark:text-slate-400">Texto cortado. Escolha um artigo abaixo.</p>}
                                        {l.numeros?.length > 0 && (
                                            <details>
                                                <summary className="cursor-pointer text-sm font-medium text-slate-800 dark:text-slate-200">Artigos da norma ({l.numeros.length})</summary>
                                                <div className="flex flex-wrap gap-1 mt-2">
                                                    {l.numeros.slice(0, 600).map((n, i) => (
                                                        <Button key={`${n}-${i}`} variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => ler(doc.caminho, n)}>{rotuloArtigo(n)}</Button>
                                                    ))}
                                                </div>
                                            </details>
                                        )}
                                    </>
                                )}
                                {l.artigo && <Button variant="outline" size="sm" onClick={() => ler(doc.caminho, '')}>Ver a norma inteira</Button>}
                            </>
                        )}
                    </section>
                )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Acervo: projeto aberto “leis” (licença MIT), com a Lei 14.133/2021 atualizada da Câmara dos Deputados. Texto de lei não tem direito autoral (Lei 9.610/1998, art. 8º, IV). Não substitui a publicação oficial.</p>
        </div>
    );
}
