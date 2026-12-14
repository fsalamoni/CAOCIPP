import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, ChevronDown, Copy, Download, ExternalLink, FilePlus2, FileText, Info, Loader2, Scale, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { labApoio } from '@/services/laboratorioService';
import { regDocumento } from '@/services/registroDocumentosService';
import { baixarResposta } from '@/services/secretariaService';

/**
 * Resultado da TRIAGEM da consulta (docs/ANALISE_PRELIMINAR.md, seção 14). Em destaque, o que decide o caminho
 * (enquadramento, pedido transcrito, questões implícitas, achados, diligências); o desenvolvimento completo
 * (relatório, notas de leitura página por página, cruzamento das listas) fica recolhido, para quem quer conferir a
 * profundidade. Ordem (pedido do Flavio, 14/12/2026): triagem, o que decorre dela, o desenvolvimento, o próximo passo
 * (parecer ou, só quando a triagem aponta, o despacho de devolução) e, logo abaixo, o documento gerado.
 */

const CENARIO = {
    devolucao: { nome: 'Devolução para delimitação da consulta', cor: 'border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-50', Icone: Undo2 },
    atendimento: { nome: 'Atendimento técnico imediato', cor: 'border-emerald-400 bg-emerald-50 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-50', Icone: CheckCircle2 },
    atendimento_condicionado: { nome: 'Atendimento condicionado, com roteiro instrutório', cor: 'border-sky-400 bg-sky-50 text-sky-950 dark:border-sky-700 dark:bg-sky-950/40 dark:text-sky-50', Icone: Scale },
};
const CONFIANCA = { alta: 'confiança alta', media: 'confiança média', baixa: 'confiança baixa' };
const pg = (n) => (n ? ` (p. ${n})` : '');

/** Markdown do relatório (títulos, listas e tabelas) com as cores do SIGO. */
export function Md({ texto }) {
    return (
        <div className="space-y-2 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
                h1: ({ children }) => <h3 className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100">{children}</h3>,
                h2: ({ children }) => <h3 className="mt-4 border-b border-slate-200 pb-1 text-base font-semibold text-slate-900 dark:border-slate-700 dark:text-slate-100">{children}</h3>,
                h3: ({ children }) => <h4 className="mt-3 font-semibold text-slate-900 dark:text-slate-100">{children}</h4>,
                ul: ({ children }) => <ul className="list-disc space-y-1 pl-5">{children}</ul>,
                ol: ({ children }) => <ol className="list-decimal space-y-1 pl-5">{children}</ol>,
                blockquote: ({ children }) => <blockquote className="border-l-2 border-slate-300 pl-3 italic dark:border-slate-600">{children}</blockquote>,
                table: ({ children }) => <div className="overflow-x-auto"><table className="w-full border-collapse text-left text-xs">{children}</table></div>,
                th: ({ children }) => <th className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold dark:border-slate-700 dark:bg-slate-800">{children}</th>,
                td: ({ children }) => <td className="border border-slate-300 px-2 py-1 align-top dark:border-slate-700">{children}</td>,
                a: ({ children }) => <span>{children}</span>,
            }}>{String(texto || '')}</ReactMarkdown>
        </div>
    );
}

function Lista({ titulo, itens, vazio, numerada, render = (x) => x }) {
    const Tag = numerada ? 'ol' : 'ul';
    return (
        <section className="rounded-md border border-slate-200 p-3 dark:border-slate-700">
            <h4 className="mb-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{titulo}</h4>
            {!itens?.length ? <p className="text-sm text-slate-600 dark:text-slate-400">{vazio}</p> : (
                <Tag className={`${numerada ? 'list-decimal' : 'list-disc'} space-y-1 pl-5 text-sm text-slate-800 dark:text-slate-200`}>
                    {itens.map((x, i) => <li key={i}>{render(x)}</li>)}
                </Tag>
            )}
        </section>
    );
}

export function Observacoes({ itens }) {
    if (!itens?.length) return null;
    return (
        <section aria-label="Pontos para revisar" className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-300">
            <h4 className="mb-1 font-semibold text-slate-900 dark:text-slate-100">Pontos para revisar</h4>
            <ul className="space-y-1">{itens.map((x, i) => <li key={i} className="flex gap-1.5"><Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden />{x}</li>)}</ul>
        </section>
    );
}

const PARECER_STATUS = { na_fila: 'na fila', rodando: 'sendo redigida', concluida: 'pronta', concluida_aviso: 'pronta', erro: 'com erro', cancelada: 'cancelada', parada: 'parada' };

/** A minuta de parecer começada desta triagem, logo abaixo do próximo passo; as fontes e a conferência ficam na versão dela. */
function ParecerDaTriagem({ v, anteriores, orgId, modulo, registro, onAbrir }) {
    const q = useQuery({
        queryKey: ['lab-apoio-obter', orgId, registro?.id, v.id],
        queryFn: () => labApoio(orgId, 'obter', { modulo, registroId: registro.id, id: v.id }),
        enabled: !!orgId && !!registro?.id,
        retry: false,
        refetchInterval: (query) => (['na_fila', 'rodando'].includes(query.state.data?.analise?.status || v.status) ? 5000 : false),
    });
    const p = q.data?.analise;
    const status = p?.status || v.status;
    const minuta = String(p?.saidas?.minuta?.texto || '');
    const copiar = async () => {
        try { await navigator.clipboard.writeText(minuta); toast.success('Minuta copiada.'); } catch { toast.error('Não foi possível copiar.'); }
    };
    return (
        <section aria-labelledby="triagem-parecer" className="space-y-2 rounded-lg border border-slate-200 p-4 dark:border-slate-700">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 id="triagem-parecer" className="text-sm font-semibold text-slate-900 dark:text-slate-100">Minuta de parecer (versão {v.versao})</h3>
                <span className="text-xs text-slate-600 dark:text-slate-400">pedida por {v.por_nome} · {PARECER_STATUS[status] || status}</span>
            </div>
            {q.isLoading && <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</p>}
            {!q.isLoading && !minuta && (
                <p className="text-sm text-slate-600 dark:text-slate-400" role="status">
                    {['na_fila', 'rodando'].includes(status) ? 'O assistente está redigindo; a minuta aparece aqui quando ficar pronta.' : 'Esta versão não tem minuta. Abra a versão para ver o motivo.'}
                </p>
            )}
            {minuta && <div className="max-h-[50vh] overflow-y-auto rounded-md border border-slate-200 bg-white p-3 font-serif text-[15px] leading-relaxed text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"><Md texto={minuta} /></div>}
            <div className="flex flex-wrap gap-2">
                {onAbrir && <Button size="sm" onClick={() => onAbrir(v.id)}><ExternalLink className="mr-1 h-4 w-4" aria-hidden />Abrir a minuta com as fontes e o desenvolvimento</Button>}
                {minuta && <Button size="sm" variant="outline" onClick={copiar}><Copy className="mr-1 h-4 w-4" aria-hidden />Copiar</Button>}
            </div>
            {!!anteriores.length && onAbrir && (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                    Minutas anteriores desta triagem:{' '}
                    {anteriores.map((x, i) => <React.Fragment key={x.id}>{i ? ', ' : ''}<button type="button" className="font-medium text-indigo-700 underline-offset-2 hover:underline dark:text-indigo-300" onClick={() => onAbrir(x.id)}>versão {x.versao}</button></React.Fragment>)}
                </p>
            )}
        </section>
    );
}

const baixarTexto = (texto, nome) => {
    const url = URL.createObjectURL(new Blob([texto], { type: 'text/markdown;charset=utf-8' }));
    const el = document.createElement('a');
    el.href = url;
    el.download = nome.replace(/[^\w.-]+/g, '-');
    el.click();
    URL.revokeObjectURL(url);
};

export function ResultadoTriagem({ a, saidas, obs = [], versoes = [], onAbrirVersao, orgId, modulo, registro, numero, podePedir, onComecarParecer, onAtualizar }) {
    const [aberto, setAberto] = useState(false);
    const [ocupado, setOcupado] = useState('');
    const enq = saidas.enquadramento?.enquadramento || null;
    const relatorioOrdem = [saidas.triagem?.relatorio, saidas.enquadramento?.secao5].filter(Boolean).join('\n\n');
    const podeDevolver = !!saidas.enquadramento?.pode_devolver;
    const pronta = ['concluida', 'concluida_aviso'].includes(a.status);
    const leitura = saidas.leitura || null;
    const parcialLeitura = saidas.leitura_parcial;
    const cruz = saidas.cruzamento?.cruzamento;
    const dev = a.devolucao;
    // Pareceres começados desta triagem (o mais novo primeiro): o documento gerado aparece logo abaixo do próximo passo.
    const pareceres = versoes.filter((v) => v.triagem_de === a.id);
    const c = enq ? CENARIO[enq.cenario] || CENARIO.atendimento_condicionado : null;

    const agir = async (nome, fn) => {
        setOcupado(nome);
        try { await fn(); } catch (e) { toast.error(e?.message || 'Não foi possível concluir.'); } finally { setOcupado(''); }
    };
    const gerarDevolucao = () => agir('devolucao', async () => {
        const r = await labApoio(orgId, 'devolucao', { modulo, id: a.id });
        toast.success(r.faltam?.length ? 'Despacho de devolução pronto: complete o que está entre colchetes.' : 'Despacho de devolução pronto.');
        onAtualizar();
    });
    const levar = (peca) => agir(`levar_${peca}`, async () => {
        await regDocumento(orgId, { modulo, registroId: registro.id }, 'criarMinuta', peca === 'devolucao'
            ? { titulo: `Despacho de devolução (triagem, versão ${a.versao})`, tipo: 'Informação técnico-jurídica', assistente: a.id, peca }
            : { titulo: `Relatório de triagem do assistente (versão ${a.versao})`, tipo: 'Relatório de triagem', assistente: a.id, peca });
        toast.success(peca === 'devolucao' ? 'Despacho criado nos documentos da consulta, em Word, no modelo do órgão. Abra em Editar › Documentos.' : 'Documento criado nos documentos da consulta. Abra em Editar › Documentos para revisar.');
    });
    // O despacho em Word sai do modelo .docx do órgão: o mesmo arquivo, só com os campos preenchidos.
    const baixarDespacho = () => agir('docx', async () => baixarResposta(await labApoio(orgId, 'devolucao_docx', { modulo, id: a.id })));
    const copiar = (texto, rotulo) => agir('copiar', async () => { await navigator.clipboard.writeText(texto); toast.success(`${rotulo} copiado.`); });
    // Devolução apontada (ou triagem antiga sem enquadramento): o membro escolhe entre o despacho e o parecer (exceção).
    const escolher = podeDevolver || !enq;
    // Os quesitos do pedido e as questões implícitas viram as questões do parecer (sem repetir; até 10, o limite do pedido).
    const questoesDoParecer = [...new Set([...(enq?.quesitos || []), ...(enq?.questoes_implicitas || [])].map((x) => String(x).trim()).filter(Boolean))];
    const comecarParecer = () => onComecarParecer?.({
        tipo: 'parecer', triagem_de: a.id, triagem_versao: a.versao, anexos: a.pedido?.anexos || [],
        contexto: [podeDevolver ? 'Parecer sobre o conteúdo, como exceção à hipótese de devolução apontada na triagem.' : '', enq?.sintese, enq?.topicos_parecer?.length ? `Tópicos a enfrentar: ${enq.topicos_parecer.join('; ')}.` : ''].filter(Boolean).join('\n\n') || a.pedido?.contexto || '',
        questoes: (questoesDoParecer.length ? questoesDoParecer : a.pedido?.questoes || []).slice(0, 10).join('\n'),
    });

    return (
        <div className="space-y-3">
            {!pronta && parcialLeitura?.total > 0 && saidas.leitura === undefined && (
                <p className="text-sm text-slate-700 dark:text-slate-300" role="status">
                    Leitura: {parcialLeitura.feitas} de {parcialLeitura.total} partes lidas (cada parte tem cerca de 18 páginas).
                </p>
            )}

            {pronta && !enq && (
                <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
                    Esta triagem não tem enquadramento: o modelo não respondeu no formato (desde 14/12/2026 ele é pedido de novo e, por fim, tirado do relatório). Decida pelo relatório, no desenvolvimento completo abaixo, e escolha o documento.
                </p>
            )}

            {enq && (
                <section aria-labelledby="triagem-resultado" className={`rounded-lg border-2 p-4 ${c.cor}`}>
                    <div className="flex flex-wrap items-center gap-2">
                        <c.Icone className="h-5 w-5" aria-hidden />
                        <h3 id="triagem-resultado" className="text-lg font-semibold">{c.nome}</h3>
                        <span className="rounded-full border border-current px-2 py-0.5 text-xs">consulta {enq.consulta === 'objetiva' ? 'objetiva' : 'genérica'}</span>
                        <span className="rounded-full border border-current px-2 py-0.5 text-xs">{CONFIANCA[enq.confianca] || ''}</span>
                    </div>
                    {enq.sintese && <p className="mt-2 text-[15px] leading-relaxed">{enq.sintese}</p>}
                    {!!enq.fundamentos?.length && <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm">{enq.fundamentos.map((f, i) => <li key={i}>{f}</li>)}</ul>}
                </section>
            )}

            {enq && (
                <div className="grid gap-3 lg:grid-cols-2">
                    <div className="space-y-3">
                        <section className="rounded-md border border-slate-200 p-3 dark:border-slate-700">
                            <h4 className="mb-1 text-sm font-semibold text-slate-900 dark:text-slate-100">Pedido feito ao órgão</h4>
                            {enq.pedido_literal ? (
                                <blockquote className="border-l-2 border-slate-300 pl-3 font-serif text-[15px] italic text-slate-900 dark:border-slate-600 dark:text-slate-100">
                                    “{enq.pedido_literal}”{pg(enq.pedido_pagina)}
                                </blockquote>
                            ) : <p className="text-sm text-slate-600 dark:text-slate-400">Os documentos não trazem um pedido expresso ao órgão.</p>}
                            {enq.pedido_literal && (
                                <p className={`mt-1 text-xs ${enq.pedido_confere ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                                    {enq.pedido_confere ? 'Confere, palavra por palavra, com os documentos.' : 'Não achado palavra por palavra nos documentos: confira antes de usar.'}
                                </p>
                            )}
                            {(enq.procedimento_origem || enq.origem) && <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{[enq.origem, enq.procedimento_origem && `cópia integral ${enq.procedimento_origem}`].filter(Boolean).join(' · ')}</p>}
                        </section>
                        {!!enq.quesitos?.length && <Lista titulo="Quesitos do pedido" numerada itens={enq.quesitos} vazio="" />}
                        <Lista titulo="Questões jurídicas implícitas" numerada itens={enq.questoes_implicitas} vazio="Nenhuma apontada." />
                    </div>
                    <div className="space-y-3">
                        <Lista titulo="Achados prioritários" numerada itens={enq.achados_prioritarios} vazio="Nenhum apontado." render={(x) => `${x.texto}${pg(x.pagina)}`} />
                        <Lista titulo="Diligências sugeridas" itens={enq.diligencias} vazio="Nenhuma." />
                        {!!enq.alertas_formais?.length && <Lista titulo="Alertas formais" itens={enq.alertas_formais} vazio="" />}
                    </div>
                </div>
            )}

            {(relatorioOrdem || leitura || cruz) && (
                <section className="rounded-lg border border-slate-200 dark:border-slate-700">
                    <button type="button" className="flex w-full items-center justify-between gap-2 rounded-lg px-4 py-3 text-left text-sm font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-slate-100 dark:hover:bg-slate-800/60"
                        aria-expanded={aberto} aria-controls="triagem-desenvolvimento" onClick={() => setAberto(!aberto)}>
                        <span>Ver o desenvolvimento completo
                            <span className="ml-2 font-normal text-slate-600 dark:text-slate-400">
                                {leitura ? `${leitura.lidas} parte(s) lidas, ${Number(leitura.caracteres || 0).toLocaleString('pt-BR')} caracteres` : ''}{cruz?.listas?.length ? ` · ${cruz.listas.length} lista(s) cruzadas` : ''}{obs?.length ? ` · ${obs.length} ponto(s) para revisar` : ''}
                            </span>
                        </span>
                        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${aberto ? 'rotate-180' : ''}`} aria-hidden />
                    </button>
                    {aberto && (
                        <div id="triagem-desenvolvimento" className="space-y-3 border-t border-slate-200 p-4 dark:border-slate-700">
                            <Observacoes itens={obs} />
                            <Tabs defaultValue="relatorio">
                                <TabsList className="h-auto flex-wrap justify-start">
                                    <TabsTrigger value="relatorio">Relatório completo</TabsTrigger>
                                    <TabsTrigger value="notas">Notas de leitura</TabsTrigger>
                                    <TabsTrigger value="cruzamento">Cruzamento das listas</TabsTrigger>
                                    <TabsTrigger value="leitura">O que foi lido</TabsTrigger>
                                </TabsList>
                                <TabsContent value="relatorio">
                                    {relatorioOrdem ? <Md texto={relatorioOrdem} /> : <p className="text-sm text-slate-600 dark:text-slate-400">O relatório aparece quando a triagem chegar a esse passo.</p>}
                                </TabsContent>
                                <TabsContent value="notas">
                                    <p className="mb-2 text-xs text-slate-600 dark:text-slate-400">O que o leitor anotou em cada parte dos documentos, com a página. É a base do relatório.</p>
                                    {saidas.triagem?.notas ? <Md texto={saidas.triagem.notas} /> : <p className="text-sm text-slate-600 dark:text-slate-400">As notas aparecem aqui quando o relatório for escrito.</p>}
                                </TabsContent>
                                <TabsContent value="cruzamento" className="space-y-3">
                                    <p className="text-xs text-slate-600 dark:text-slate-400">Feito por programa, sem IA: nomes comparados sem acento e sem conectivos. "Provável": mesmo primeiro e último nome. "Grafia": sobrenome com até 2 letras de diferença. Confira os casos marcados.</p>
                                    {!cruz?.listas?.length ? <p className="text-sm text-slate-600 dark:text-slate-400">Os documentos não trazem listas de nomes para cruzar.</p> : (
                                        <>
                                            <ul className="list-disc space-y-0.5 pl-5 text-sm text-slate-800 dark:text-slate-200">
                                                {cruz.listas.map((l, i) => <li key={i}>«{l.titulo}»{l.paginas?.length ? ` (p. ${l.paginas.join(', ')})` : ''}: {l.total} nome(s); {l.em_outras} em outra lista</li>)}
                                            </ul>
                                            {cruz.pares.map((p, i) => (
                                                <div key={i} className="overflow-x-auto">
                                                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">«{p.a}» × «{p.b}»: {p.total} em comum{p.total > p.comuns.length ? ` (os primeiros ${p.comuns.length})` : ''}</p>
                                                    <table className="mt-1 w-full border-collapse text-left text-xs">
                                                        <thead><tr><th className="border border-slate-300 bg-slate-100 px-2 py-1 dark:border-slate-700 dark:bg-slate-800">Nome</th><th className="border border-slate-300 bg-slate-100 px-2 py-1 dark:border-slate-700 dark:bg-slate-800">«{p.a}»</th><th className="border border-slate-300 bg-slate-100 px-2 py-1 dark:border-slate-700 dark:bg-slate-800">«{p.b}»</th></tr></thead>
                                                        <tbody>
                                                            {p.comuns.map((x, j) => (
                                                                <tr key={j}>
                                                                    <td className="border border-slate-300 px-2 py-1 dark:border-slate-700">{x.nome_a}{x.grau !== 'igual' && <span className="ml-1 text-amber-700 dark:text-amber-400">≈ {x.nome_b} ({x.grau === 'grafia' ? 'grafia diferente' : 'provável'})</span>}</td>
                                                                    <td className="border border-slate-300 px-2 py-1 dark:border-slate-700">{x.detalhe_a || '—'}</td>
                                                                    <td className="border border-slate-300 px-2 py-1 dark:border-slate-700">{x.detalhe_b || '—'}</td>
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            ))}
                                        </>
                                    )}
                                </TabsContent>
                                <TabsContent value="leitura" className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
                                    {!leitura ? <p>A leitura ainda não terminou.</p> : (
                                        <>
                                            <p>{leitura.lidas} de {leitura.partes?.length || 0} partes lidas: {Number(leitura.caracteres || 0).toLocaleString('pt-BR')} de {Number(leitura.total || 0).toLocaleString('pt-BR')} caracteres dos documentos.</p>
                                            {!!leitura.limites?.length && <ul className="list-disc pl-5 text-amber-800 dark:text-amber-300">{leitura.limites.map((x, i) => <li key={i}>{x}</li>)}</ul>}
                                            <ol className="list-decimal pl-5">{(leitura.partes || []).map((p, i) => <li key={i} className={i < leitura.lidas ? '' : 'text-slate-400'}>Documento {p.doc} («{p.titulo}»), p. {p.ini} a {p.fim}</li>)}</ol>
                                        </>
                                    )}
                                </TabsContent>
                            </Tabs>
                        </div>
                    )}
                </section>
            )}
            {pronta && (
                <section aria-labelledby="triagem-proximo" className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-4 dark:border-indigo-900 dark:bg-indigo-950/40">
                    <h3 id="triagem-proximo" className="text-sm font-semibold text-slate-900 dark:text-slate-100">Próximo passo</h3>
                    {escolher ? (
                        <>
                            <p className="mt-0.5 text-sm text-slate-700 dark:text-slate-300">
                                {enq ? 'A triagem aponta hipótese de devolução (seção 2 do relatório). Escolha qual documento redigir:' : 'Escolha qual documento redigir, pelo que o relatório mostra:'}
                            </p>
                            <div className="mt-2 grid gap-2 md:grid-cols-2">
                                <div className="rounded-md border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Despacho de devolução</p>
                                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">Restitui a consulta para delimitação, no modelo do órgão, preenchido sem IA com o pedido e a origem.</p>
                                    <Button size="sm" className="mt-2" disabled={!!ocupado} onClick={gerarDevolucao}>
                                        {ocupado === 'devolucao' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden /> : <Undo2 className="mr-1 h-4 w-4" aria-hidden />}
                                        {dev ? 'Gerar de novo o despacho' : 'Redigir o despacho de devolução'}
                                    </Button>
                                </div>
                                <div className="rounded-md border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Minuta de parecer ou manifestação (exceção)</p>
                                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">Responde o conteúdo apesar da hipótese de devolução, ponto a ponto: cada quesito e cada questão da triagem, com os limites que ela apontou.</p>
                                    {podePedir && onComecarParecer
                                        ? <Button size="sm" className="mt-2" disabled={!!ocupado} onClick={comecarParecer}><FileText className="mr-1 h-4 w-4" aria-hidden />Redigir a minuta de parecer</Button>
                                        : <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">Pedir o parecer depende da sua atribuição na análise preliminar.</p>}
                                </div>
                            </div>
                        </>
                    ) : (
                        <p className="mt-0.5 text-sm text-slate-700 dark:text-slate-300">
                            Comece o parecer: o assistente analisa ponto a ponto os quesitos do pedido e as questões da triagem, com os mesmos documentos.
                        </p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                        {!escolher && podePedir && onComecarParecer && (
                            <Button size="sm" disabled={!!ocupado} onClick={comecarParecer}>
                                <FileText className="mr-1 h-4 w-4" aria-hidden />Começar o parecer
                            </Button>
                        )}
                        {relatorioOrdem && <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => levar('relatorio')}><FilePlus2 className="mr-1 h-4 w-4" aria-hidden />Levar o relatório ao editor</Button>}
                        {relatorioOrdem && <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => copiar(relatorioOrdem, 'Relatório')}><Copy className="mr-1 h-4 w-4" aria-hidden />Copiar o relatório</Button>}
                        {relatorioOrdem && <Button size="sm" variant="outline" onClick={() => baixarTexto(relatorioOrdem, `triagem-${numero || registro?.id}-v${a.versao}.md`)}><Download className="mr-1 h-4 w-4" aria-hidden />Baixar (.md)</Button>}
                    </div>
                </section>
            )}

            {dev && (
                <section aria-labelledby="triagem-devolucao" className="space-y-2 rounded-lg border border-slate-200 p-4 dark:border-slate-700">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 id="triagem-devolucao" className="text-sm font-semibold text-slate-900 dark:text-slate-100">Despacho de devolução</h3>
                        <span className="text-xs text-slate-600 dark:text-slate-400">gerada por {dev.por_nome}{dev.em ? ` em ${new Date(dev.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}, sem IA, no modelo em Word do órgão (página, formatação e redação dele)</span>
                    </div>
                    {!!dev.faltam?.length && (
                        <p className="flex gap-1.5 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                            Complete no Word ou no editor o que ficou entre colchetes{dev.faltam.includes('assinatura') ? '. A assinatura padrão do órgão se configura em Painel Administrativo › Qualidade e governança › Análise preliminar, bloco Triagem da consulta e devolução' : ''}.
                        </p>
                    )}
                    <div className="max-h-[50vh] overflow-y-auto whitespace-pre-wrap rounded-md border border-slate-200 bg-white p-3 font-serif text-[15px] leading-relaxed text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">{dev.texto}</div>
                    <div className="flex flex-wrap gap-2">
                        <Button size="sm" disabled={!!ocupado} onClick={() => levar('devolucao')}>{ocupado === 'levar_devolucao' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden /> : <FilePlus2 className="mr-1 h-4 w-4" aria-hidden />}Levar aos documentos da consulta</Button>
                        <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => copiar(dev.texto, 'Texto da devolução')}><Copy className="mr-1 h-4 w-4" aria-hidden />Copiar</Button>
                        <Button size="sm" variant="outline" disabled={!!ocupado} onClick={baixarDespacho}>{ocupado === 'docx' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden /> : <Download className="mr-1 h-4 w-4" aria-hidden />}Baixar em Word (.docx)</Button>
                    </div>
                </section>
            )}

            {!!pareceres.length && (
                <ParecerDaTriagem v={pareceres[0]} anteriores={pareceres.slice(1)} orgId={orgId} modulo={modulo} registro={registro} onAbrir={onAbrirVersao} />
            )}
        </div>
    );
}
