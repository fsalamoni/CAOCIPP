import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import {
    BookMarked, Bot, Brain, Check, Circle, Copy, Download, Eye, FileSpreadsheet, FileText, FolderKanban, Loader2, Maximize2, MoreHorizontal, PanelRightClose, PanelRightOpen, Paperclip, Pencil, Pin, PinOff,
    Plus, Send, Share2, ShieldCheck, SlidersHorizontal, Square, ThumbsDown, ThumbsUp, Trash2, UserCog, Users, X,
} from 'lucide-react';
import { db } from '@/config/firebase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { baixarBase64, prepararEnvio } from '@/services/secretariaService';
import { TIPOS_ACERVO, labAcervo, labConversa, mimeAcervo } from '@/services/laboratorioService';
import { DocumentoDialog } from './Acervo';
import Propostas from './Propostas';
import { MemoriaDialog, ProjetosDialog, useProjetos } from './Projetos';
import { CompartilharDialog, LixeiraDialog } from './ConversasExtras';
import { FichaDialog, PoliticaAceite } from './Governanca';
import { textoMeuGasto } from '@/lib/acessoAssistente';
import MeuAssistenteDialog from './MeuAssistente';

const SEL = 'block w-full rounded-md border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white';
const ATIVOS = ['na_fila', 'rodando'];
const EXT_ANEXO = Object.entries(TIPOS_ACERVO).filter(([, m]) => m !== 'application/zip' && (!m.startsWith('image/') || m === 'image/png' || m === 'image/jpeg')).map(([e]) => `.${e}`).join(',');
const reais = (n) => `R$ ${(Number(n) || 0).toFixed(2).replace('.', ',')}`;
const quando = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
const MENSAGEM_STATUS = { parado: 'Parado por você.', interrompido: 'O turno foi interrompido no servidor.' };

/** Uma coleção do Firestore ao vivo (a regra só deixa a dona da conversa ler). */
function useAoVivo(caminho, ordem) {
    const [estado, setEstado] = useState({ itens: [], carregando: !!caminho, erro: null });
    const chave = caminho ? caminho.join('/') : '';
    useEffect(() => {
        if (!caminho) { setEstado({ itens: [], carregando: false, erro: null }); return undefined; }
        setEstado((e) => ({ ...e, carregando: true }));
        return onSnapshot(query(collection(db, ...caminho), orderBy(ordem)),
            (s) => setEstado({ itens: s.docs.map((d) => ({ id: d.id, ...d.data() })), carregando: false, erro: null }),
            (erro) => setEstado({ itens: [], carregando: false, erro }));
         
    }, [chave, ordem]);
    return estado;
}

/** Resposta em Markdown seguro: sem HTML, links só https ou internos, [N] vira botão que abre a fonte; ```grafico vira gráfico (etapa 13). */
function Resposta({ texto, fontes, abrir }) {
    const partes = String(texto || '').split(/```grafico[^\n]*\n([\s\S]*?)```/);
    return (
        <div className="space-y-2 text-sm leading-relaxed text-slate-900 dark:text-slate-100 [&_h1]:text-lg [&_h1]:font-bold [&_h2]:text-base [&_h2]:font-bold [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:p-1 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:p-1 dark:[&_th]:bg-slate-800 dark:[&_td]:border-slate-600 dark:[&_th]:border-slate-600 [&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1 dark:[&_code]:bg-slate-800 overflow-x-auto">
            {partes.map((p, i) => (i % 2
                ? <React.Suspense key={i} fallback={<div className="h-60" role="status">Desenhando o gráfico…</div>}><GraficoResposta json={p} /></React.Suspense>
                : <TrechoMd key={i} texto={p} fontes={fontes} abrir={abrir} />))}
        </div>
    );
}
const GraficoResposta = React.lazy(() => import('./GraficoResposta'));

function TrechoMd({ texto, fontes, abrir }) {
    const comLinks = texto.replace(/\[(\d{1,3})\](?!\()/g, (m, n) => (Number(n) >= 1 && Number(n) <= fontes.length ? `[\\[${n}\\]](#fonte-${n})` : m));
    if (!comLinks.trim()) return null;
    return (
        <div className="space-y-2">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
                a: ({ href = '', children }) => {
                    if (href.startsWith('#fonte-')) {
                        const f = fontes[Number(href.slice(7)) - 1];
                        return <button type="button" className="mx-0.5 rounded bg-indigo-100 px-1 text-xs font-semibold text-indigo-800 hover:bg-indigo-200 dark:bg-indigo-900 dark:text-indigo-200" title={f ? `${f.titulo}${f.pag_ini ? `, p. ${f.pag_ini}` : ''}` : ''} onClick={() => f && abrir(f)}>{children}</button>;
                    }
                    if (/^https:\/\//.test(href) || href.startsWith('/')) return <a href={href} target={href.startsWith('/') ? undefined : '_blank'} rel="noreferrer noopener" className="text-indigo-700 underline dark:text-indigo-300">{children}</a>;
                    return <span>{children}</span>;
                },
            }}>{comLinks}</ReactMarkdown>
        </div>
    );
}

/** Etapa 13: a resposta como arquivo. Word e PDF com o timbre do órgão; planilha com as tabelas da resposta. */
const FORMATOS = [
    { id: 'docx', nome: 'Word (.docx)' }, { id: 'pdf', nome: 'PDF' }, { id: 'xlsx', nome: 'Planilha (.xlsx), com as tabelas' }, { id: 'md', nome: 'Markdown (.md)' },
];
/** 6.72: relatórios da resposta. O arquivo é montado na hora, com os dados e os acessos de agora. */
const FORMATOS_REL = [{ id: 'xlsx', nome: 'Excel' }, { id: 'csv', nome: 'CSV' }, { id: 'docx', nome: 'Word' }, { id: 'pdf', nome: 'PDF' }];
function Relatorios({ orgId, conversa, turno, itens }) {
    const [ocupado, setOcupado] = useState('');
    const baixar = async (rel, formato) => {
        setOcupado(`${rel}:${formato}`);
        try {
            const r = await labConversa(orgId, 'relatorio', { conversa, turno, relatorio: rel, formato });
            baixarBase64(r.base64, r.nome, r.mime);
        } catch (err) { toast.error(err?.message || 'Não foi possível gerar o relatório.'); } finally { setOcupado(''); }
    };
    return (
        <ul className="mt-3 space-y-2" aria-label="Relatórios desta resposta">
            {itens.map((x) => (
                <li key={x.id} data-relatorio={x.id} className="rounded-md border border-sky-200 bg-sky-50 p-2.5 dark:border-sky-800 dark:bg-sky-950">
                    <p className="flex items-start gap-1.5 text-sm font-medium text-slate-900 dark:text-white"><FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> <span className="min-w-0 break-words">{x.titulo} <span className="font-normal text-slate-600 dark:text-slate-300">· {x.linhas} linha(s)</span></span></p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-slate-600 dark:text-slate-300">Baixar completo:</span>
                        {FORMATOS_REL.map((f) => (
                            <Button key={f.id} size="sm" variant="outline" className="h-7 gap-1 bg-white px-2 text-xs dark:bg-slate-900" disabled={!!ocupado} onClick={() => baixar(x.id, f.id)} aria-label={`Baixar ${x.titulo} em ${f.nome}`}>
                                {ocupado === `${x.id}:${f.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Download className="h-3.5 w-3.5" aria-hidden />} {f.nome}
                            </Button>
                        ))}
                    </div>
                </li>
            ))}
        </ul>
    );
}

function BaixarResposta({ orgId, conversa, turno }) {
    const [ocupado, setOcupado] = useState('');
    const baixar = async (formato) => {
        setOcupado(formato);
        try {
            const r = await labConversa(orgId, 'artefato', { conversa, turno, formato });
            baixarBase64(r.base64, r.nome, r.mime);
        } catch (err) { toast.error(err?.message || 'Não foi possível gerar o arquivo.'); } finally { setOcupado(''); }
    };
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button size="sm" variant="ghost" className="h-7 gap-1 px-2" disabled={!!ocupado}>
                    {ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Download className="h-3.5 w-3.5" aria-hidden />} {ocupado ? 'Gerando…' : 'Baixar'}
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
                {FORMATOS.map((f) => <DropdownMenuItem key={f.id} onSelect={() => baixar(f.id)}>{f.nome}</DropdownMenuItem>)}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/** E6: guarda a resposta (revista pela pessoa) como tese no acervo, na coleção "Teses". */
function TeseDialog({ orgId, turno, onClose }) {
    const [titulo, setTitulo] = useState('');
    const [texto, setTexto] = useState(turno.resposta || '');
    const [salvando, setSalvando] = useState(false);
    const [parecidas, setParecidas] = useState(null);
    const qc = useQueryClient();
    const guardar = async (mesmoAssim = false) => {
        setSalvando(true);
        try {
            const fontes = [...new Set((turno.fontes || []).map((f) => f.doc_id).filter(Boolean))].slice(0, 30);
            const r = await labAcervo(orgId, 'tese_guardar', { titulo, texto, fontes, mesmo_assim: mesmoAssim === true });
            if (r.parecidas?.length) { setParecidas(r.parecidas); return; }
            if (r.duplicados?.length) toast.info(`Esta tese já está no acervo: "${r.duplicados[0].existente.titulo}"${r.duplicados[0].existente.na_lixeira ? ' (na lixeira)' : ''}.`);
            else toast.success(r.tese?.restrita ? 'Tese guardada com acesso restrito (você e quem cura o acervo), porque a resposta usou documento restrito. O acesso pode ser mudado no Acervo.' : 'Tese guardada no Acervo, coleção Teses.');
            qc.invalidateQueries({ queryKey: ['lab-acervo'] });
            onClose();
        } catch (e) { toast.error(e?.message || 'Não foi possível guardar a tese'); } finally { setSalvando(false); }
    };
    return (
        <Dialog open onOpenChange={(o) => !o && !salvando && onClose()}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Guardar como tese</DialogTitle>
                    <DialogDescription>A tese vira um documento do Acervo, na coleção Teses. O assistente passa a encontrá-la e citá-la em pedidos parecidos, para quem tem acesso.</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                    <label className="block text-sm font-medium text-slate-900 dark:text-white">Título
                        <Input id="tese-titulo" className="mt-1" value={titulo} maxLength={200} placeholder="Ex.: Aditivo acima de 25% exige nova licitação" onChange={(e) => setTitulo(e.target.value)} />
                    </label>
                    <label className="block text-sm font-medium text-slate-900 dark:text-white">Texto da tese
                        <Textarea id="tese-texto" className="mt-1" rows={12} value={texto} maxLength={12000} onChange={(e) => setTexto(e.target.value)} />
                        <span className="mt-1 block text-xs font-normal text-slate-500 dark:text-slate-400">Deixe só o entendimento que vale para outros casos: enunciado, fundamento, quando se aplica e quando não. Tire nomes, números de processo e dados do caso. Confira o texto: resposta de IA pode errar. {texto.length.toLocaleString('pt-BR')} de 12.000 caracteres.</span>
                    </label>
                    {parecidas && (
                        <Alert id="tese-parecidas" role="alert">
                            <AlertDescription>
                                Já existe tese parecida no Acervo: {parecidas.map((x) => `"${x.titulo}"`).join(', ')}. Confira na coleção Teses antes de guardar outra, ou guarde mesmo assim.
                            </AlertDescription>
                        </Alert>
                    )}
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={onClose} disabled={salvando}>Cancelar</Button>
                    <Button id="tese-guardar" onClick={() => guardar(!!parecidas)} disabled={salvando || titulo.trim().length < 5 || texto.trim().length < 40}>{salvando && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}{parecidas ? 'Guardar mesmo assim' : 'Guardar tese'}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

/**
 * 6.71: o que o assistente está fazendo agora, dentro da própria resposta (último passo da trilha e passos do plano).
 * No painel flutuante não há trilha ao lado; na página, a trilha continua com o detalhe.
 */
function PassoAgora({ conversa, turno }) {
    const ev = useAoVivo(conversa ? ['labConversas', conversa, 'turnos', turno.id, 'eventos'] : null, 'seq');
    const ultimo = [...ev.itens].reverse().find((e) => e.tipo !== 'chamada');
    const plano = turno.plano || [];
    const passos = ev.itens.filter((e) => e.tipo !== 'chamada').length;
    if (!ultimo && !plano.length) return null;
    return (
        <p data-passo-agora className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
            {plano.length > 0 && <span className="font-semibold text-slate-800 dark:text-slate-100">Passo {Math.min(plano.length, plano.filter((p) => p.feito).length + 1)} de {plano.length}. </span>}
            {ultimo ? <span className="line-clamp-2">{ultimo.texto}</span> : null}
            {passos > 1 && <span className="text-slate-500 dark:text-slate-400"> ({passos} etapas até agora)</span>}
        </p>
    );
}

function Turno({ t, abrir, verTrilha, selecionado, avaliar, parar, orgId, conversa, leitura = false, responderDeNovo, responder, guardarTese }) {
    const fontes = t.fontes || [];
    const ativo = ATIVOS.includes(t.status);
    const ordenadas = [...fontes].sort((a, b) => Number(!!b.usada) - Number(!!a.usada) || a.n - b.n);
    return (
        <li className="space-y-2">
            <div className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-indigo-600 px-4 py-2 text-sm text-white">{t.pergunta}</div>
            <div className={`max-w-[95%] rounded-2xl rounded-bl-sm border bg-white px-4 py-3 dark:bg-slate-900 ${selecionado ? 'border-indigo-400 dark:border-indigo-500' : 'border-slate-200 dark:border-slate-700'}`}>
                {ativo && (
                    <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                        {t.status === 'na_fila' ? 'Na fila…' : t.parcial ? 'Escrevendo…' : 'Trabalhando…'}
                        {!leitura && <Button size="sm" variant="outline" className="ml-auto gap-1.5" onClick={() => parar(t)}><Square className="h-3.5 w-3.5" aria-hidden /> Parar</Button>}
                    </div>
                )}
                {ativo && !t.parcial && <PassoAgora conversa={conversa} turno={t} />}
                {/* A3: o texto do redator aparece enquanto é escrito; a resposta final o substitui. */}
                {ativo && t.parcial && <div className="mt-2 text-slate-800 dark:text-slate-100" aria-busy="true"><Resposta texto={t.parcial} fontes={fontes} abrir={abrir} /></div>}
                {t.status === 'concluido' && <Resposta texto={t.resposta} fontes={fontes} abrir={abrir} />}
                {/* E1: pergunta de esclarecimento do assistente; as opções valem só no último turno da conversa. */}
                {t.status === 'concluido' && t.esclarecimento?.opcoes?.length > 0 && responder && (
                    <div data-esclarecimento className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Opções de resposta">
                        {t.esclarecimento.opcoes.map((o) => <Button key={o} size="sm" variant="outline" className="h-auto whitespace-normal py-1.5 text-left" onClick={() => responder(o)}>{o}</Button>)}
                    </div>
                )}
                {/* B1: conferência das citações frase a frase. */}
                {t.status === 'concluido' && t.conferencia?.frases > 0 && (
                    <div id={`conferencia-${t.id}`} className={`mt-2 rounded border px-2 py-1.5 text-xs ${t.conferencia.problemas?.length ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100' : 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100'}`}>
                        {t.conferencia.problemas?.length ? (
                            <>
                                <p className="font-semibold">Conferência das citações: {t.conferencia.problemas.length} de {t.conferencia.frases} frase(s) com fonte a conferir</p>
                                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                                    {t.conferencia.problemas.map((p, i) => <li key={i}><span className="italic">“{p.frase}”</span>: {p.motivo}</li>)}
                                </ul>
                            </>
                        ) : (
                            <p>Conferência das citações: nenhuma divergência em números, datas, artigos e normas {t.conferencia.frases === 1 ? 'na frase' : `nas ${t.conferencia.frases} frases`} com fonte{t.conferencia.modo === 'ia' ? ', e o verificador confirmou o apoio das fontes' : ''}.</p>
                        )}
                    </div>
                )}
                {MENSAGEM_STATUS[t.status] && <p className="text-sm text-slate-600 dark:text-slate-300">{MENSAGEM_STATUS[t.status]}{t.erro ? ` ${t.erro}` : ''}</p>}
                {t.status === 'erro' && <Alert variant="destructive"><AlertDescription>{t.erro || 'Não foi possível responder.'}</AlertDescription></Alert>}
                {!!t.relatorios?.length && !leitura && <Relatorios orgId={orgId} conversa={conversa} turno={t.id} itens={t.relatorios} />}
                {!!ordenadas.length && t.status === 'concluido' && (
                    <div className="mt-3 border-t border-slate-200 pt-2 dark:border-slate-700">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Fontes</p>
                        <ul className="mt-1 space-y-1">
                            {ordenadas.map((f) => (
                                <li key={f.n}>
                                    <button type="button" className="w-full rounded px-1 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => abrir(f)}>
                                        <span className="font-semibold text-indigo-700 dark:text-indigo-300">[{f.n}]</span>{' '}
                                        <span className="text-slate-900 dark:text-white">{f.titulo}</span>
                                        <span className="text-slate-500 dark:text-slate-400">{f.pag_ini ? ` · p. ${f.pag_ini}` : ''}{f.rotulo ? ` · ${f.rotulo}` : ''}{f.link ? (f.externa ? ` · ${(() => { try { return new URL(f.link).hostname; } catch { return 'externa'; } })()} (abre em nova aba)` : ' · abre a tela do módulo') : f.externa ? ' · conector externo' : ''}{f.usada ? '' : ' · consultada, não citada'}</span>
                                        {f.trecho && <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{f.trecho}</span>}
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
                {!ativo && !leitura && <Propostas orgId={orgId} conversa={conversa} turno={t} />}
                {t.status === 'concluido' && t.cache_semantico && (
                    <div data-cache-semantico className="mt-2 flex flex-wrap items-center gap-2 rounded border border-sky-200 bg-sky-50 px-2 py-1.5 text-xs text-sky-900 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-100">
                        <span>Resposta reaproveitada de uma pergunta parecida ({Math.round(t.cache_semantico.similaridade * 100)}% de semelhança): “{t.cache_semantico.pergunta}”.</span>
                        {!leitura && responderDeNovo && <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => responderDeNovo(t)}>Responder de novo</Button>}
                    </div>
                )}
                {!ativo && (
                    <div className="mt-2 flex flex-wrap items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                        {t.status === 'concluido' && (
                            <>
                                <Button size="sm" variant="ghost" className="h-7 gap-1 px-2" onClick={() => navigator.clipboard.writeText(t.resposta || '').then(() => toast.success('Resposta copiada.'))}><Copy className="h-3.5 w-3.5" aria-hidden /> Copiar</Button>
                                {!leitura && <>
                                    <BaixarResposta orgId={orgId} conversa={conversa} turno={t.id} />
                                    {guardarTese && !t.esclarecimento && !t.fora_escopo && <Button size="sm" variant="ghost" className="h-7 gap-1 px-2" data-guardar-tese onClick={() => guardarTese(t)}><BookMarked className="h-3.5 w-3.5" aria-hidden /> Guardar tese</Button>}
                                    <Button size="sm" variant={t.avaliacao?.util === true ? 'secondary' : 'ghost'} className="h-7 px-2" aria-label="Útil" aria-pressed={t.avaliacao?.util === true} onClick={() => avaliar(t, true)}><ThumbsUp className="h-3.5 w-3.5" /></Button>
                                    <Button size="sm" variant={t.avaliacao?.util === false ? 'secondary' : 'ghost'} className="h-7 px-2" aria-label="Não útil" aria-pressed={t.avaliacao?.util === false} onClick={() => avaliar(t, false)}><ThumbsDown className="h-3.5 w-3.5" /></Button>
                                </>}
                            </>
                        )}
                        {verTrilha && <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => verTrilha(t.id)}>Ver trilha</Button>}
                        <span className="ml-auto">{reais(t.custo_brl)}{t.ms ? ` · ${Math.round(t.ms / 1000)} s` : ''}</span>
                    </div>
                )}
            </div>
        </li>
    );
}

function Trilha({ conversa, turno, fechar }) {
    const [tecnico, setTecnico] = useState(false);
    const ev = useAoVivo(conversa && turno ? ['labConversas', conversa, 'turnos', turno.id, 'eventos'] : null, 'seq');
    const fim = useRef(null);
    useEffect(() => { fim.current?.scrollIntoView({ block: 'nearest' }); }, [ev.itens.length]);
    const itens = ev.itens.filter((e) => tecnico || e.tipo !== 'chamada');
    return (
        <aside aria-label="Trilha do turno" className="flex min-h-0 flex-col rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center gap-2 border-b border-slate-200 p-3 dark:border-slate-700">
                <h3 className="font-semibold text-slate-900 dark:text-white">Trilha</h3>
                <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200"><Checkbox checked={tecnico} onCheckedChange={(v) => setTecnico(!!v)} /> Detalhe técnico</label>
                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Recolher a trilha" onClick={fechar}><PanelRightClose className="h-4 w-4" /></Button>
            </div>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 text-sm" aria-live="polite">
                {!turno && <p className="text-slate-500 dark:text-slate-400">A trilha mostra o que o assistente fez em cada resposta: plano, buscas, fontes, modelos, críticas e custo.</p>}
                {turno?.plano?.length > 0 && (
                    <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Plano</p>
                        <ol className="mt-1 space-y-1">
                            {turno.plano.map((p, i) => (
                                <li key={i} className="flex items-start gap-1.5">
                                    {p.feito ? <Check className="mt-0.5 h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-label="Feito" /> : <Circle className="mt-0.5 h-4 w-4 text-slate-400" aria-label="A fazer" />}
                                    <span className="text-slate-800 dark:text-slate-200">{i + 1}. {p.texto}</span>
                                </li>
                            ))}
                        </ol>
                    </div>
                )}
                {ev.erro && <p className="text-red-700 dark:text-red-300">Não foi possível ler a trilha agora.</p>}
                {ev.carregando && <p role="status" className="text-slate-500">Carregando…</p>}
                <ol className="space-y-2">
                    {itens.map((e) => (
                        <li key={e.id} className={`border-l-2 pl-2 ${e.tipo === 'erro' ? 'border-red-500' : e.tipo === 'fallback' || e.tipo === 'aviso' ? 'border-amber-500' : e.tipo === 'chamada' ? 'border-slate-300' : 'border-indigo-400'}`}>
                            <p className={e.tipo === 'chamada' ? 'text-xs text-slate-600 dark:text-slate-300' : 'text-slate-800 dark:text-slate-100'}>{e.texto}</p>
                            {tecnico && e.tecnico && <p className="break-words text-xs text-slate-500 dark:text-slate-400">{e.tecnico}</p>}
                        </li>
                    ))}
                </ol>
                <div ref={fim} />
            </div>
        </aside>
    );
}

/**
 * Assistente do Laboratório. Na página (completo): conversas, chat e trilha.
 * No Agente na tela (`compacto`): só o chat, com a conversa escolhida numa lista,
 * o selo do contexto da tela e o botão de tela cheia (`abrirCheia`).
 */
export default function Assistente({ organization, compacto = false, conversaInicial = null, aoConversa, contexto = null, tirarContexto, aoStatus, abrirCheia }) {
    const orgId = organization.id;
    const qc = useQueryClient();
    const estado = useQuery({ queryKey: ['lab-assist-estado', orgId], queryFn: () => labConversa(orgId, 'estado'), retry: false, staleTime: 60_000 });
    const lista = useQuery({ queryKey: ['lab-conversas', orgId], queryFn: () => labConversa(orgId, 'listar'), retry: false, enabled: !!estado.data?.disponivel && !!estado.data?.pode?.usar });
    const [sel, setSelLocal] = useState(conversaInicial);
    const setSel = (id) => { setSelLocal(id); aoConversa?.(id); };
    useEffect(() => { if (conversaInicial) setSelLocal(conversaInicial); }, [conversaInicial]);
    const [trilhaDe, setTrilhaDe] = useState(null);
    const [trilhaAberta, setTrilhaAberta] = useState(true);
    const [texto, setTexto] = useState('');
    const [esforco, setEsforco] = useState('');
    const [perfil, setPerfil] = useState('');
    const [pipeline, setPipeline] = useState('');
    const [modo, setModo] = useState('perguntar');
    const [ocupado, setOcupado] = useState('');
    const [opcoes, setOpcoes] = useState(false);
    const [filtro, setFiltro] = useState('');
    const [filtroServidor, setFiltroServidor] = useState('');
    const [projetoFiltro, setProjetoFiltro] = useState('');
    const [projetoNovo, setProjetoNovo] = useState('');
    const [janela, setJanela] = useState('');
    const [renomear, setRenomear] = useState(null);
    const [compartilhar, setCompartilhar] = useState(null);
    const [apagar, setApagar] = useState(null);
    const [fonteAberta, setFonteAberta] = useState(null);
    const navigate = useNavigate();
    // Etapa 10: fonte de ferramenta de módulo abre a tela do registro; a do acervo abre o documento aqui.
    // Etapa 13: fonte de conector com endereço https abre em nova aba (sem passar a página do SIGO adiante).
    const abrirFonte = (f) => {
        const link = String(f.link || '');
        if (link.startsWith('/')) navigate(link);
        else if (/^https:\/\//.test(link)) window.open(link, '_blank', 'noopener,noreferrer');
        else if (!f.externa && f.doc_id) setFonteAberta(f);
        else toast.info(f.trecho ? f.trecho.slice(0, 300) : f.titulo);
    };
    const arquivo = useRef(null);
    const fimConversa = useRef(null);
    const turnos = useAoVivo(sel ? ['labConversas', sel, 'turnos'] : null, 'criado_em');
    const acervo = useQuery({ queryKey: ['lab-acervo-estado', orgId], queryFn: () => labAcervo(orgId, 'estado'), enabled: !!fonteAberta, retry: false });
    const recarregar = () => qc.invalidateQueries({ queryKey: ['lab-conversas', orgId] });
    // Etapa 12: projetos (seletor e filtro) e busca no texto das conversas (no servidor, a partir de 3 letras).
    const usa = !!estado.data?.disponivel && !!estado.data?.pode?.usar;
    const [teseDe, setTeseDe] = useState(null);
    const projetos = useProjetos(orgId, usa);
    useEffect(() => { const t = setTimeout(() => setFiltroServidor(filtro.trim().length >= 3 ? filtro.trim() : ''), 400); return () => clearTimeout(t); }, [filtro]);
    const busca = useQuery({ queryKey: ['lab-conversas-busca', orgId, filtroServidor], queryFn: () => labConversa(orgId, 'conversas_buscar', { q: filtroServidor }), enabled: usa && !!filtroServidor, retry: false, staleTime: 30_000 });
    // Etapa 15: conversas que colegas compartilharam comigo (só leitura).
    const compartilhadas = useQuery({ queryKey: ['lab-conversas-compartilhadas', orgId], queryFn: () => labConversa(orgId, 'compartilhadas'), enabled: usa && !compacto, retry: false, staleTime: 60_000 });

    // Quando um turno termina, a lista (situação, ordem) se atualiza.
    const ultimo = turnos.itens[turnos.itens.length - 1];
    const ultimoAtivo = !!ultimo && ATIVOS.includes(ultimo.status);
    useEffect(() => { if (ultimo && !ultimoAtivo) recarregar(); }, [ultimo?.id, ultimoAtivo]);
    useEffect(() => { fimConversa.current?.scrollIntoView({ block: 'end' }); }, [turnos.itens.length, ultimo?.status]);
    useEffect(() => { aoStatus?.(ultimo?.status || null); }, [ultimo?.status]);

    const conversas = lista.data?.conversas || [];
    const atual = conversas.find((c) => c.id === sel) || null;
    const daColega = (!atual && (compartilhadas.data?.conversas || []).find((c) => c.id === sel)) || null;
    const leitura = !!daColega;
    const visiveis = useMemo(() => {
        const achadas = new Set(busca.data?.ids || []);
        const f = filtro.trim().toLowerCase();
        return conversas
            .filter((c) => !projetoFiltro || (projetoFiltro === '-' ? !c.projeto : c.projeto === projetoFiltro))
            .filter((c) => !f || c.titulo.toLowerCase().includes(f) || achadas.has(c.id));
    }, [conversas, filtro, busca.data, projetoFiltro]);
    const listaProjetos = projetos.data?.projetos || [];
    const nomeProjeto = (id) => listaProjetos.find((p) => p.id === id)?.nome;

    if (estado.isLoading) return <div role="status" className="flex items-center gap-2 py-6 text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</div>;
    if (estado.isError) return <ErroQuery q={estado} />;
    const e = estado.data;
    if (!e.disponivel) return <Alert><AlertDescription>{e.motivo}</AlertDescription></Alert>;
    if (!e.pode.usar) return <Alert><AlertDescription>O assistente não foi liberado para você neste órgão. Peça a quem administra o órgão (Painel Administrativo › Assistente › Quem usa e limites).</AlertDescription></Alert>;
    const nomeIA = e.identidade.nome;
    if (e.politica && !e.politica_aceita) return <PoliticaAceite orgId={orgId} politica={e.politica} nomeIA={nomeIA} />;
    const esforcoAtual = esforco || e.esforco_padrao;
    // 6.71: além das sugestões do órgão, o atalho para o andamento da IA (o assistente lê as tarefas e a fila ao vivo).
    const sugestoes = [...e.identidade.sugestoes, 'Como estão as análises da IA do órgão?', 'Faça um relatório de desempenho por responsável'].filter((x, i, l) => l.indexOf(x) === i).slice(0, 6);
    // Etapa 9: perfil da conversa (o padrão quando a pessoa não escolhe) e pipeline para rodar direto.
    const perfis = e.perfis || [];
    // Meu assistente: sem escolha, abre no perfil que a pessoa marcou para si; senão, no padrão do órgão.
    const perfilAtual = perfis.some((f) => f.id === perfil) ? perfil : (perfis.find((f) => f.id === e.meu?.perfil)?.id || perfis.find((f) => f.padrao)?.id || '');
    const pipelinesDoPerfil = e.pipelines?.[perfilAtual] || [];
    const pipelineAtual = pipelinesDoPerfil.some((x) => x.id === pipeline) ? pipeline : '';
    const turnoTrilha = turnos.itens.find((t) => t.id === trilhaDe) || ultimo || null;
    // Projeto da conversa nova: o escolhido no seletor ou, sem escolha, o do filtro da lista.
    const projetoDaNova = projetoNovo === '-' ? '' : [projetoNovo, projetoFiltro].find((x) => x && x !== '-' && listaProjetos.some((p) => p.id === x)) || '';
    const mudarProjeto = async (id) => {
        if (!sel) { setProjetoNovo(id || '-'); return; }
        try { await labConversa(orgId, 'conversa_projeto', { conversa: sel, projeto: id || null }); await recarregar(); toast.success(id ? `Conversa no projeto ${nomeProjeto(id)}.` : 'Conversa sem projeto.'); } catch (err) { toast.error(err?.message || 'Não foi possível mudar o projeto.'); }
    };

    const enviar = async (pergunta, extra = {}) => {
        const q = String(pergunta || '').trim();
        if (!q || ocupado || ultimoAtivo) return;
        setOcupado('enviar');
        try {
            const r = await labConversa(orgId, 'enviar', { conversa: sel, pergunta: q, esforco: esforcoAtual, ...(!sel && projetoDaNova ? { projeto: projetoDaNova } : {}), ...(perfilAtual ? { perfil: perfilAtual } : {}), ...(pipelineAtual ? { pipeline: pipelineAtual } : {}), ...(e.acoes?.length ? { modo } : {}), ...(contexto ? { contexto: { modulo: contexto.modulo, id: contexto.id, rotulo: contexto.rotulo } } : {}), ...extra });
            if (!extra.sem_cache) setTexto('');
            if (r.descompartilhada) toast.info('A conversa deixou de ser compartilhada: a nova pergunta pode trazer fontes que as outras pessoas não veem. Compartilhe de novo, se quiser.');
            setSel(r.conversa);
            setTrilhaDe(r.turno);
            recarregar();
            // Roda em seguida; o servidor continua mesmo se a tela fechar. O resultado chega pela trilha ao vivo.
            labConversa(orgId, 'rodar', { conversa: r.conversa, turno: r.turno }).catch((err) => {
                if (!/deadline|tempo/i.test(err?.message || '')) toast.error(err?.message || 'Não foi possível rodar a pergunta.');
            });
        } catch (err) { toast.error(err?.message || 'Não foi possível enviar.'); } finally { setOcupado(''); }
    };
    const parar = async (t) => {
        try { await labConversa(orgId, 'parar', { conversa: sel, turno: t.id }); toast.success('Pedido de parada enviado.'); } catch (err) { toast.error(err?.message || 'Não foi possível parar.'); }
    };
    const avaliar = async (t, util) => {
        try { await labConversa(orgId, 'avaliar', { conversa: sel, turno: t.id, util }); toast.success('Obrigado pela avaliação.'); } catch (err) { toast.error(err?.message || 'Não foi possível avaliar.'); }
    };
    const anexar = async (file) => {
        if (!file) return;
        const mime = mimeAcervo(file.name);
        setOcupado('anexar');
        try {
            const env = await prepararEnvio(file, { mime, tipos: [mime] });
            const r = await labConversa(orgId, 'anexar', { conversa: sel, ...(env.envio ? { envio: env.envio } : { base64: env.base64 }), mime, nome_arquivo: file.name });
            setSel(r.conversa);
            await recarregar();
            toast.success(r.anexo.cortado ? `${file.name} anexado. O texto é longo: só o começo vai ao assistente; para o documento inteiro, use o acervo.` : `${file.name} anexado.`);
        } catch (err) { toast.error(err?.message || 'Não foi possível anexar.'); } finally { setOcupado(''); if (arquivo.current) arquivo.current.value = ''; }
    };
    const acao = async (nome, extra, ok) => {
        try { await labConversa(orgId, nome, extra); await recarregar(); if (ok) toast.success(ok); return true; } catch (err) { toast.error(err?.message || 'Não foi possível concluir.'); return false; }
    };
    const exportar = async (c) => {
        try {
            const r = await labConversa(orgId, 'exportar', { conversa: c.id, trilha: true });
            baixarBase64(btoa(unescape(encodeURIComponent(r.markdown))), r.nome, 'text/markdown;charset=utf-8');
        } catch (err) { toast.error(err?.message || 'Não foi possível exportar.'); }
    };

    return (
        <div className={compacto ? 'flex h-full min-h-0 flex-col' : 'space-y-3'}>
            {!e.pronto && (
                <Alert><AlertDescription>
                    {nomeIA} ainda não foi configurado: falta escolher os modelos do orquestrador e do redator{e.pode.configurar ? ' em Painel Administrativo › Assistente' : '. Peça a quem configura o Laboratório'}.
                </AlertDescription></Alert>
            )}
            <div className={compacto ? 'flex min-h-0 flex-1 flex-col' : `grid gap-3 lg:h-[72vh] ${trilhaAberta && sel ? 'lg:grid-cols-[15rem_minmax(0,1fr)_19rem]' : 'lg:grid-cols-[15rem_minmax(0,1fr)]'}`}>
                {/* Conversas */}
                {!compacto && <nav aria-label="Conversas" className="flex min-h-0 flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                    <Button className="gap-1.5" onClick={() => { setSel(null); setTrilhaDe(null); setProjetoNovo(''); }}><Plus className="h-4 w-4" aria-hidden /> Nova conversa</Button>
                    <div className="grid grid-cols-2 gap-1.5">
                        <Button size="sm" variant="outline" className="gap-1 px-2" onClick={() => setJanela('projetos')}><FolderKanban className="h-4 w-4" aria-hidden /> Projetos</Button>
                        <Button size="sm" variant="outline" className="gap-1 px-2" onClick={() => setJanela('memoria')}><Brain className="h-4 w-4" aria-hidden /> Sua memória</Button>
                        {e.meu && <Button id="assistente-meu" size="sm" variant="outline" className="gap-1 px-2" onClick={() => setJanela('meu')}><UserCog className="h-4 w-4" aria-hidden /> Meu assistente</Button>}
                        <Button id="assistente-lixeira" size="sm" variant="outline" className="gap-1 px-2" onClick={() => setJanela('lixeira')}><Trash2 className="h-4 w-4" aria-hidden /> Lixeira</Button>
                        <Button id="assistente-ficha" size="sm" variant="outline" className="gap-1 px-2" onClick={() => setJanela('ficha')}><ShieldCheck className="h-4 w-4" aria-hidden /> Sobre</Button>
                    </div>
                    <Input value={filtro} onChange={(ev) => setFiltro(ev.target.value)} placeholder="Buscar no texto das conversas" aria-label="Buscar no texto das conversas" />
                    {listaProjetos.length > 0 && (
                        <select id="assistente-filtro-projeto" aria-label="Filtrar por projeto" className={`${SEL} py-1.5`} value={projetoFiltro} onChange={(ev) => setProjetoFiltro(ev.target.value)}>
                            <option value="">Todas as conversas</option>
                            <option value="-">Sem projeto</option>
                            {listaProjetos.map((p) => <option key={p.id} value={p.id}>Projeto: {p.nome}</option>)}
                        </select>
                    )}
                    {busca.isFetching && <p role="status" className="text-xs text-slate-500 dark:text-slate-400">Buscando no texto…</p>}
                    <ul className="min-h-0 max-h-60 flex-1 space-y-1 overflow-y-auto lg:max-h-none">
                        {lista.isLoading && <li role="status" className="text-sm text-slate-500">Carregando…</li>}
                        {lista.isError && <li><ErroQuery q={lista} /></li>}
                        {lista.isSuccess && !conversas.length && <li className="text-sm text-slate-500 dark:text-slate-400">Nenhuma conversa sua ainda.</li>}
                        {lista.isSuccess && conversas.length > 0 && !visiveis.length && !busca.isFetching && <li className="text-sm text-slate-500 dark:text-slate-400">Nenhuma conversa com esse filtro.</li>}
                        {visiveis.map((c) => (
                            <li key={c.id} className={`group flex items-center gap-1 rounded-md ${c.id === sel ? 'bg-indigo-50 dark:bg-indigo-950' : 'hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
                                <button type="button" className="min-w-0 flex-1 px-2 py-1.5 text-left" aria-current={c.id === sel ? 'true' : undefined} onClick={() => { setSel(c.id); setTrilhaDe(null); }}>
                                    <span className="flex items-center gap-1 text-sm text-slate-900 dark:text-white">
                                        {c.fixada && <Pin className="h-3 w-3 shrink-0 text-indigo-600" aria-label="Fixada" />}
                                        <span className="truncate">{c.titulo}</span>
                                        {c.compartilhada_com?.length > 0 && <Users className="h-3 w-3 shrink-0 text-slate-500" aria-label={`Compartilhada com ${c.compartilhada_com.join(', ')}`} />}
                                        {ATIVOS.includes(c.status_turno) && <Loader2 className="h-3 w-3 shrink-0 animate-spin" aria-label="Respondendo" />}
                                    </span>
                                    <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{quando(c.atualizada_em)}{c.projeto && nomeProjeto(c.projeto) ? ` · ${nomeProjeto(c.projeto)}` : ''}</span>
                                </button>
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label={`Ações da conversa ${c.titulo}`}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                        <DropdownMenuItem onSelect={() => acao('fixar', { conversa: c.id, fixada: !c.fixada })}>{c.fixada ? <><PinOff className="mr-2 h-4 w-4" /> Desafixar</> : <><Pin className="mr-2 h-4 w-4" /> Fixar</>}</DropdownMenuItem>
                                        <DropdownMenuItem onSelect={() => setRenomear({ id: c.id, titulo: c.titulo })}><Pencil className="mr-2 h-4 w-4" /> Renomear</DropdownMenuItem>
                                        <DropdownMenuItem onSelect={() => setCompartilhar(c)}><Share2 className="mr-2 h-4 w-4" /> Compartilhar…</DropdownMenuItem>
                                        <DropdownMenuItem onSelect={() => exportar(c)}><Download className="mr-2 h-4 w-4" /> Exportar (Markdown)</DropdownMenuItem>
                                        <DropdownMenuItem className="text-red-700 dark:text-red-300" onSelect={() => setApagar(c)}><Trash2 className="mr-2 h-4 w-4" /> Apagar</DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </li>
                        ))}
                    </ul>
                    {(compartilhadas.data?.conversas || []).length > 0 && (
                        <section aria-labelledby="compartilhadas-titulo" className="space-y-1 border-t border-slate-200 pt-2 dark:border-slate-700">
                            <h4 id="compartilhadas-titulo" className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"><Users className="h-3.5 w-3.5" aria-hidden /> Compartilhadas comigo</h4>
                            <ul className="max-h-40 space-y-1 overflow-y-auto">
                                {compartilhadas.data.conversas.map((c) => (
                                    <li key={c.id}>
                                        <button type="button" className={`w-full rounded-md px-2 py-1.5 text-left ${c.id === sel ? 'bg-indigo-50 dark:bg-indigo-950' : 'hover:bg-slate-50 dark:hover:bg-slate-800'}`} aria-current={c.id === sel ? 'true' : undefined} onClick={() => { setSel(c.id); setTrilhaDe(null); }}>
                                            <span className="block truncate text-sm text-slate-900 dark:text-white">{c.titulo}</span>
                                            <span className="block truncate text-xs text-slate-500 dark:text-slate-400">De {c.dona || 'um colega'} · {quando(c.atualizada_em)}</span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                </nav>}

                {/* Conversa */}
                <section aria-label={atual ? `Conversa: ${atual.titulo}` : 'Nova conversa'} className={compacto ? 'flex min-h-0 flex-1 flex-col bg-slate-50 dark:bg-slate-950' : 'flex min-h-[28rem] flex-col rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950'}>
                    {compacto ? (
                        <div className="flex items-center gap-1.5 border-b border-slate-200 px-2 py-1.5 dark:border-slate-700">
                            <label htmlFor="agente-conversa" className="sr-only">Conversa</label>
                            <select id="agente-conversa" className={`${SEL} h-8 min-w-0 flex-1 py-0 text-sm`} value={sel || ''} onChange={(ev) => { setSel(ev.target.value || null); setTrilhaDe(null); }}>
                                <option value="">Nova conversa</option>
                                {conversas.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
                            </select>
                            <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label="Nova conversa" title="Nova conversa" onClick={() => { setSel(null); setTrilhaDe(null); }}><Plus className="h-4 w-4" /></Button>
                            {abrirCheia && <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label="Abrir em tela cheia (com a trilha)" title="Abrir em tela cheia (com a trilha)" onClick={() => abrirCheia(sel)}><Maximize2 className="h-4 w-4" /></Button>}
                        </div>
                    ) : <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-2 dark:border-slate-700">
                        <Bot className="h-5 w-5 text-indigo-600 dark:text-indigo-300" aria-hidden />
                        <h3 className="truncate font-semibold text-slate-900 dark:text-white">{atual ? atual.titulo : daColega ? daColega.titulo : nomeIA}</h3>
                        {daColega && <span className="shrink-0 rounded-full bg-slate-200 px-2 py-0.5 text-xs text-slate-700 dark:bg-slate-700 dark:text-slate-200">De {daColega.dona || 'um colega'} · só leitura</span>}
                        {!trilhaAberta && sel && <Button size="sm" variant="ghost" className="ml-auto gap-1.5" onClick={() => setTrilhaAberta(true)}><PanelRightOpen className="h-4 w-4" aria-hidden /> Trilha</Button>}
                    </div>}
                    <div className="min-h-0 flex-1 overflow-y-auto p-4">
                        {!sel || (!turnos.carregando && !turnos.itens.length) ? (
                            <div className="mx-auto max-w-xl space-y-4 py-6 text-center">
                                <Bot className="mx-auto h-10 w-10 text-indigo-500" aria-hidden />
                                <p className="font-semibold text-slate-900 dark:text-white">{nomeIA}</p>
                                <p className="whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{e.identidade.saudacao}</p>
                                {!e.acervo && <p className="text-xs text-slate-500 dark:text-slate-400">O acervo está desligado neste órgão: as respostas não terão fontes do acervo.</p>}
                                <p className="text-xs text-slate-500 dark:text-slate-400">Pesquiso o acervo, consulto os módulos do órgão, monto relatórios e planilhas (processos, consultas, expedientes, parcerias, desempenho, membros), acompanho o que a IA está fazendo{e.acoes?.length > 0 ? ' e, com a sua aprovação, ajo nos módulos' : ''}.</p>
                                {sugestoes.length > 0 && (
                                    <ul className="flex flex-wrap justify-center gap-2">
                                        {sugestoes.map((s) => <li key={s}><Button size="sm" variant="outline" disabled={!e.pronto || !!ocupado} onClick={() => enviar(s)}>{s}</Button></li>)}
                                    </ul>
                                )}
                            </div>
                        ) : (
                            <ol className="space-y-5">
                                {turnos.erro && <li><Alert variant="destructive"><AlertDescription>Não foi possível abrir a conversa agora.</AlertDescription></Alert></li>}
                                {turnos.itens.map((t, k) => <Turno key={t.id} t={t} guardarTese={!leitura && !compacto && e.pode.guardar_tese ? setTeseDe : undefined} responder={!leitura && k === turnos.itens.length - 1 ? (o) => enviar(o) : undefined} abrir={abrirFonte} verTrilha={compacto ? (abrirCheia ? () => abrirCheia(sel) : undefined) : (id) => { setTrilhaDe(id); setTrilhaAberta(true); }} selecionado={!compacto && turnoTrilha?.id === t.id && trilhaAberta} avaliar={avaliar} parar={parar} orgId={orgId} conversa={sel} leitura={leitura} responderDeNovo={(x) => enviar(x.pergunta, { sem_cache: true })} />)}
                                <li ref={fimConversa} aria-hidden />
                            </ol>
                        )}
                    </div>
                    {leitura ? (
                        <p className="border-t border-slate-200 bg-white p-3 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                            {daColega.dona || 'Um colega'} compartilhou esta conversa com você para leitura. Para perguntar sobre o assunto, abra uma <button type="button" className="font-medium text-indigo-700 underline dark:text-indigo-300" onClick={() => { setSel(null); setTrilhaDe(null); }}>nova conversa</button>.
                        </p>
                    ) : <form className="space-y-2 border-t border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900" onSubmit={(ev) => { ev.preventDefault(); enviar(texto); }}>
                        {atual?.anexos?.length > 0 && (
                            <ul className="flex flex-wrap gap-1.5" aria-label="Anexos da conversa">
                                {atual.anexos.map((a) => (
                                    <li key={a.id} className="flex items-center gap-1 rounded-full border border-slate-300 bg-slate-50 py-0.5 pl-2 pr-1 text-xs text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">
                                        <FileText className="h-3 w-3" aria-hidden /> {a.nome}
                                        <button type="button" className="rounded-full p-0.5 hover:bg-slate-200 dark:hover:bg-slate-700" aria-label={`Remover ${a.nome}`} disabled={ultimoAtivo} onClick={() => acao('anexo_remover', { conversa: atual.id, anexo: a.id }, 'Anexo removido.')}><X className="h-3 w-3" /></button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {contexto && (
                            <p className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200">
                                <span className="inline-flex min-w-0 items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 py-0.5 pl-2 pr-1 dark:border-indigo-800 dark:bg-indigo-950" data-contexto>
                                    <Eye className="h-3 w-3 shrink-0" aria-hidden /> <span className="truncate">Contexto: {contexto.rotulo}</span>
                                    {tirarContexto && <button type="button" className="rounded-full p-0.5 hover:bg-indigo-100 dark:hover:bg-indigo-900" aria-label="Não usar a tela aberta nesta pergunta" onClick={tirarContexto}><X className="h-3 w-3" /></button>}
                                </span>
                            </p>
                        )}
                        <label htmlFor="assistente-pergunta" className="sr-only">Pergunta para {nomeIA}</label>
                        <Textarea id="assistente-pergunta" autoFocus={!compacto && typeof window !== 'undefined' && window.matchMedia?.('(min-width: 768px)').matches} rows={compacto ? 2 : 3} value={texto} maxLength={8000} placeholder={`Pergunte a ${nomeIA}… (Enter envia, Shift+Enter quebra a linha)`}
                            onChange={(ev) => setTexto(ev.target.value)}
                            onKeyDown={(ev) => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.nativeEvent.isComposing) { ev.preventDefault(); enviar(texto); } }} />
                        <div className="flex flex-wrap items-center gap-2">
                            <input ref={arquivo} type="file" className="hidden" accept={EXT_ANEXO} onChange={(ev) => anexar(ev.target.files?.[0])} aria-hidden tabIndex={-1} />
                            <Button type="button" size="sm" variant="outline" className="gap-1.5" disabled={!!ocupado || ultimoAtivo} onClick={() => arquivo.current?.click()}>
                                {ocupado === 'anexar' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Paperclip className="h-4 w-4" aria-hidden />} Anexar
                            </Button>
                            {compacto && (
                                <Button id="assistente-opcoes" type="button" size="sm" variant="outline" className="min-w-0 gap-1.5" aria-expanded={opcoes} aria-controls="assistente-opcoes-lista" onClick={() => setOpcoes(!opcoes)}
                                    title="Esforço, perfil, modo das ações e projeto desta pergunta">
                                    <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden /> <span className="truncate">{e.esforcos.find((x) => x.id === esforcoAtual)?.nome || 'Opções'}{perfis.length > 1 && perfis.find((x) => x.id === perfilAtual) ? ` · ${perfis.find((x) => x.id === perfilAtual).nome}` : ''}</span>
                                </Button>
                            )}
                            {compacto && <Button type="submit" className="ml-auto gap-1.5" disabled={!texto.trim() || !!ocupado || ultimoAtivo || !e.pronto}>
                                {ocupado === 'enviar' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />} Enviar
                            </Button>}
                            <div id="assistente-opcoes-lista" className={compacto ? (opcoes ? 'flex w-full flex-wrap items-center gap-2' : 'hidden') : 'contents'}>
                            <label className="flex items-center gap-1.5 text-sm text-slate-700 dark:text-slate-200">Esforço
                                <select id="assistente-esforco" className={`${SEL} w-auto`} value={esforcoAtual} onChange={(ev) => setEsforco(ev.target.value)}>
                                    {e.esforcos.map((x) => <option key={x.id} value={x.id}>{x.nome} (até {reais(x.teto_brl)})</option>)}
                                </select>
                            </label>
                            {listaProjetos.length > 0 && (
                                <label className="flex items-center gap-1.5 text-sm text-slate-700 dark:text-slate-200">Projeto
                                    <select id="assistente-projeto" className={`${SEL} w-auto max-w-[12rem]`} disabled={ultimoAtivo} value={sel ? (atual?.projeto || '') : projetoDaNova} onChange={(ev) => mudarProjeto(ev.target.value)}>
                                        <option value="">Nenhum</option>
                                        {listaProjetos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                                    </select>
                                </label>
                            )}
                            {perfis.length > 1 && (
                                <label className="flex items-center gap-1.5 text-sm text-slate-700 dark:text-slate-200">Perfil
                                    <select id="assistente-perfil" className={`${SEL} w-auto`} value={perfilAtual} onChange={(ev) => { setPerfil(ev.target.value); setPipeline(''); }} title={perfis.find((f) => f.id === perfilAtual)?.descricao}>
                                        {perfis.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                                    </select>
                                </label>
                            )}
                            {pipelinesDoPerfil.length > 0 && (
                                <label className="flex items-center gap-1.5 text-sm text-slate-700 dark:text-slate-200">Responder com
                                    <select id="assistente-pipeline" className={`${SEL} w-auto max-w-[14rem]`} value={pipelineAtual} onChange={(ev) => setPipeline(ev.target.value)} title={pipelinesDoPerfil.find((x) => x.id === pipelineAtual)?.descricao}>
                                        <option value="">{nomeIA}</option>
                                        {pipelinesDoPerfil.map((x) => <option key={x.id} value={x.id}>Pipeline: {x.nome}</option>)}
                                    </select>
                                </label>
                            )}
                            {e.acoes?.length > 0 && (
                                <label className="flex items-center gap-1.5 text-sm text-slate-700 dark:text-slate-200" title={`Ações que você pode pedir: ${e.acoes.map((a) => a.nome).join(', ')}`}>Ações
                                    <select id="assistente-modo" className={`${SEL} w-auto`} value={modo} onChange={(ev) => setModo(ev.target.value)}>
                                        {(e.modos || []).map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                                    </select>
                                </label>
                            )}
                            </div>
                            {!compacto && <Button type="submit" className="ml-auto gap-1.5" disabled={!texto.trim() || !!ocupado || ultimoAtivo || !e.pronto}>
                                {ocupado === 'enviar' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />} Enviar
                            </Button>}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{compacto ? 'Respostas de IA podem errar: confira nas fontes.' : 'Respostas de IA podem errar: confira nas fontes. "(sem fonte)" marca o que não veio do acervo. Anexos valem só nesta conversa e não entram no acervo.'}{textoMeuGasto(e.meu_gasto)}</p>
                    </form>}
                </section>

                {!compacto && trilhaAberta && sel && <Trilha conversa={sel} turno={turnoTrilha} fechar={() => setTrilhaAberta(false)} />}
            </div>

            <Dialog open={!!renomear} onOpenChange={(o) => !o && setRenomear(null)}>
                <DialogContent>
                    <DialogHeader><DialogTitle>Renomear conversa</DialogTitle><DialogDescription>O nome aparece só na sua lista de conversas.</DialogDescription></DialogHeader>
                    <Input id="conversa-titulo" value={renomear?.titulo || ''} maxLength={120} onChange={(ev) => setRenomear({ ...renomear, titulo: ev.target.value })} aria-label="Nome da conversa" />
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setRenomear(null)}>Cancelar</Button>
                        <Button onClick={async () => { if (await acao('renomear', { conversa: renomear.id, titulo: renomear.titulo }, 'Conversa renomeada.')) setRenomear(null); }}>Salvar</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ProjetosDialog orgId={orgId} aberto={janela === 'projetos'} fechar={() => setJanela('')} />
            <MemoriaDialog orgId={orgId} aberto={janela === 'memoria'} fechar={() => setJanela('')} />
            <LixeiraDialog orgId={orgId} aberto={janela === 'lixeira'} fechar={() => setJanela('')} aoMudar={recarregar} />
            <FichaDialog orgId={orgId} aberto={janela === 'ficha'} fechar={() => setJanela('')} />
            {e.meu && <MeuAssistenteDialog orgId={orgId} aberto={janela === 'meu'} fechar={() => setJanela('')} perfis={perfis} meu={e.meu} />}
            <CompartilharDialog orgId={orgId} conversa={compartilhar} fechar={() => setCompartilhar(null)} aoMudar={recarregar} />

            <AlertDialog open={!!apagar} onOpenChange={(o) => !o && setApagar(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Apagar a conversa?</AlertDialogTitle>
                        <AlertDialogDescription>"{apagar?.titulo}" vai para a lixeira e some de vez em 30 dias, com as respostas, a trilha e os anexos. Até lá, dá para restaurar. Se estiver compartilhada, as outras pessoas deixam de ver. O registro de uso e custo da IA continua para a prestação de contas.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction onClick={async () => { const id = apagar.id; if (await acao('apagar', { conversa: id }, 'Conversa apagada.') && id === sel) setSel(null); setApagar(null); }}>Apagar</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {fonteAberta && acervo.isLoading && <div role="status" className="fixed bottom-4 right-4 rounded-md bg-white p-3 text-sm shadow dark:bg-slate-900">Abrindo a fonte…</div>}
            {fonteAberta && acervo.isError && (
                <Dialog open onOpenChange={() => setFonteAberta(null)}><DialogContent><DialogHeader><DialogTitle>Não foi possível abrir a fonte</DialogTitle><DialogDescription>{acervo.error?.message}</DialogDescription></DialogHeader></DialogContent></Dialog>
            )}
            {teseDe && <TeseDialog orgId={orgId} turno={teseDe} onClose={() => setTeseDe(null)} />}
            {fonteAberta && acervo.data && (
                <DocumentoDialog orgId={orgId} estado={acervo.data} id={fonteAberta.doc_id} lixeira={false} pagina={fonteAberta.pag_ini || 0}
                    fechar={() => setFonteAberta(null)} aoMudar={() => undefined} aoFila={() => undefined} />
            )}
        </div>
    );
}
