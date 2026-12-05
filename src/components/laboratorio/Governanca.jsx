// A11: governança do Laboratório (docs/LABORATORIO.md 6.20): política de uso com aceite, ficha do assistente e relatório mensal.
import React, { useEffect, useState } from 'react';
import { BarraSalvar } from './comum';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { toast } from 'sonner';
import { Download, FileText, Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { baixarBase64 } from '@/services/secretariaService';
import { labConversa } from '@/services/laboratorioService';
import { brl } from './Automacao';

const CAIXA = 'space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900';
const ROT = 'text-sm font-medium text-slate-900 dark:text-white';
const AJUDA = 'text-xs text-slate-600 dark:text-slate-300';
const MD = 'space-y-2 text-sm leading-relaxed text-slate-900 dark:text-slate-100 [&_h1]:text-lg [&_h1]:font-bold [&_h2]:mt-3 [&_h2]:text-base [&_h2]:font-bold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:p-1 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:p-1 dark:[&_th]:bg-slate-800 dark:[&_td]:border-slate-600 dark:[&_th]:border-slate-600';
const baixarMd = (texto, nome) => baixarBase64(btoa(unescape(encodeURIComponent(texto))), nome, 'text/markdown;charset=utf-8');

/** Markdown seguro (sem HTML; links só https). */
export function Md({ texto }) {
    return (
        <div className={MD}>
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
                a: ({ href = '', children }) => (/^https:\/\//.test(href) ? <a href={href} target="_blank" rel="noreferrer noopener" className="text-indigo-700 underline dark:text-indigo-300">{children}</a> : <span>{children}</span>),
            }}>{texto}</ReactMarkdown>
        </div>
    );
}

/** Antes de perguntar: a pessoa lê e aceita a versão atual da política de uso do órgão. */
export function PoliticaAceite({ orgId, politica, nomeIA }) {
    const qc = useQueryClient();
    const [li, setLi] = useState(false);
    const [ocupado, setOcupado] = useState(false);
    const aceitar = async () => {
        setOcupado(true);
        try {
            await labConversa(orgId, 'politica_aceitar', { versao: politica.versao });
            toast.success('Aceite registrado.');
            await qc.invalidateQueries({ queryKey: ['lab-assist-estado', orgId] });
        } catch (err) { toast.error(err?.message || 'Não foi possível registrar o aceite.'); } finally { setOcupado(false); }
    };
    return (
        <section aria-labelledby="politica-titulo" className={`${CAIXA} mx-auto max-w-3xl`}>
            <h2 id="politica-titulo" className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white"><ShieldCheck className="h-5 w-5 text-indigo-600" aria-hidden /> Política de uso de {nomeIA}</h2>
            <p className={AJUDA}>Antes de usar, leia a política do órgão (versão {politica.versao}). {politica.versao > 1 ? 'Ela mudou desde o seu último aceite.' : ''}</p>
            <div className="max-h-[50vh] overflow-y-auto rounded-lg border border-slate-200 p-3 dark:border-slate-700"><Md texto={politica.texto} /></div>
            <label className="flex items-start gap-2 text-sm text-slate-900 dark:text-white">
                <Checkbox id="politica-li" checked={li} onCheckedChange={(v) => setLi(v === true)} /> Li a política e vou seguir o que ela diz.
            </label>
            <Button onClick={aceitar} disabled={!li || ocupado} className="gap-1.5">{ocupado && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Aceitar e começar</Button>
        </section>
    );
}

/** Ficha do assistente: o que ele é, que modelos usa, o que pode fazer e as proteções. Qualquer pessoa que usa vê. */
export function FichaDialog({ orgId, aberto, fechar }) {
    const q = useQuery({ queryKey: ['lab-gov-ficha', orgId], queryFn: () => labConversa(orgId, 'gov_ficha'), enabled: aberto, retry: false });
    return (
        <Dialog open={aberto} onOpenChange={(o) => !o && fechar()}>
            <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Sobre o assistente</DialogTitle>
                    <DialogDescription>O que ele usa, o que pode fazer e como os dados são protegidos. Sem chaves nem dados de pessoas.</DialogDescription>
                </DialogHeader>
                {q.isLoading && <p role="status" className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Montando a ficha…</p>}
                {q.isError && <ErroQuery q={q} />}
                {q.data && (
                    <>
                        <Md texto={q.data.markdown} />
                        <Button variant="outline" size="sm" className="gap-1 self-start" onClick={() => baixarMd(q.data.markdown, 'ficha-do-assistente.md')}><Download className="h-4 w-4" aria-hidden /> Baixar a ficha (.md)</Button>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}

/** Aba Governança (quem configura): política, relatório mensal, ficha. */
const COR_SIT = {
    atende: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100',
    parcial: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100',
    nao_atende: 'bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-100',
};
const NOME_SIT = { atende: 'Atende', parcial: 'Atende em parte', nao_atende: 'Não atende' };

/** B7: matriz de conformidade montada ao vivo da configuração do órgão (OWASP LLM 2025, LGPD, supervisão humana). */
function MatrizConformidade({ orgId }) {
    const q = useQuery({ queryKey: ['lab-gov-matriz', orgId], queryFn: () => labConversa(orgId, 'gov_matriz'), retry: false });
    return (
        <section aria-labelledby="gov-conf" className={CAIXA}>
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <h3 id="gov-conf" className="text-base font-semibold text-slate-900 dark:text-white">Matriz de conformidade</h3>
                    <p className={AJUDA}>Confere a configuração em vigor com o OWASP Top 10 para aplicações com LLM (2025), o OWASP Top 10 para aplicações agênticas (2026), a LGPD e a supervisão humana. É apoio à gestão, não parecer jurídico.</p>
                </div>
                {q.data && (
                    <div className="flex gap-2">
                        <Button variant="outline" size="sm" className="gap-1" onClick={() => q.refetch()} disabled={q.isFetching}>{q.isFetching && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Conferir de novo</Button>
                        <Button variant="outline" size="sm" className="gap-1" onClick={() => baixarMd(q.data.markdown, 'matriz-de-conformidade.md')}><Download className="h-4 w-4" aria-hidden /> Baixar (.md)</Button>
                    </div>
                )}
            </div>
            {q.isLoading ? <div role="status" className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Conferindo…</div>
                : q.isError ? <ErroQuery q={q} />
                    : (
                        <>
                            <p data-matriz-resumo className="text-sm text-slate-900 dark:text-white">Atende: <strong>{q.data.resumo.atende}</strong>; em parte: <strong>{q.data.resumo.parcial}</strong>; não atende: <strong>{q.data.resumo.nao_atende}</strong>.</p>
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead><tr className="text-left text-slate-600 dark:text-slate-300"><th className="p-1">Referência</th><th className="p-1">Situação</th><th className="p-1">O que o sistema mostra</th><th className="p-1">O que fazer</th></tr></thead>
                                    <tbody>
                                        {q.data.itens.map((x) => (
                                            <tr key={x.ref} data-matriz-item={x.ref} className="border-t border-slate-200 align-top text-slate-900 dark:border-slate-700 dark:text-slate-100">
                                                <td className="p-1"><span className="font-medium">{x.ref}</span><span className={`block ${AJUDA}`}>{x.requisito}</span></td>
                                                <td className="p-1"><span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${COR_SIT[x.situacao]}`}>{NOME_SIT[x.situacao]}</span></td>
                                                <td className="p-1">{x.evidencia}</td>
                                                <td className="p-1">{x.acao || '—'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </>
                    )}
        </section>
    );
}

export function ConfigGovernanca({ organization }) {
    const orgId = organization.id;
    const qc = useQueryClient();
    const q = useQuery({ queryKey: ['lab-gov', orgId], queryFn: () => labConversa(orgId, 'gov_obter'), retry: false });
    const [texto, setTexto] = useState(null);
    const [mensal, setMensal] = useState(false);
    const [mes, setMes] = useState('');
    const [ocupado, setOcupado] = useState('');
    const [aberto, setAberto] = useState(null); // { mes, markdown }
    const [ficha, setFicha] = useState(false);
    useEffect(() => { if (q.data) { setTexto(q.data.politica?.texto || ''); setMensal(q.data.relatorio_mensal); setMes((m) => m || q.data.mes_anterior); } }, [q.data]);

    if (q.isLoading || (texto === null && !q.isError)) return <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</div>;
    if (q.isError) return <ErroQuery q={q} />;
    const d = q.data;
    const mudou = texto.trim() !== (d.politica?.texto || '') || mensal !== d.relatorio_mensal;

    const salvar = async () => {
        setOcupado('salvar');
        try {
            const r = await labConversa(orgId, 'gov_salvar', { politica: texto, relatorio_mensal: mensal });
            toast.success(r.politica.versao !== (d.politica?.versao || 0) ? `Política publicada (versão ${r.politica.versao}). Quem usa vai aceitar de novo antes da próxima pergunta.` : 'Governança salva.');
            qc.invalidateQueries({ queryKey: ['lab-gov', orgId] });
            qc.invalidateQueries({ queryKey: ['lab-assist-estado', orgId] });
        } catch (err) { toast.error(err?.message || 'Não foi possível salvar.'); } finally { setOcupado(''); }
    };
    const gerar = async () => {
        setOcupado('gerar');
        try {
            setAberto(await labConversa(orgId, 'gov_relatorio', { mes }));
            qc.invalidateQueries({ queryKey: ['lab-gov', orgId] });
        } catch (err) { toast.error(err?.message || 'Não foi possível gerar.'); } finally { setOcupado(''); }
    };
    const ver = async (m) => {
        try { setAberto(await labConversa(orgId, 'gov_relatorio_ver', { mes: m })); } catch (err) { toast.error(err?.message || 'Não foi possível abrir.'); }
    };
    const rotMes = (m) => m.split('-').reverse().join('/');

    return (
        <div className="space-y-4">
            <section aria-labelledby="gov-pol" className={CAIXA}>
                <h3 id="gov-pol" className="text-base font-semibold text-slate-900 dark:text-white">Política de uso</h3>
                <p className={AJUDA}>
                    Texto que cada pessoa lê e aceita antes da primeira pergunta. Ao mudar o texto, a versão sobe e todos aceitam de novo. Em branco, não há aceite.
                    Aceita Markdown (títulos com #, listas com -). {d.politica ? `Versão atual: ${d.politica.versao}, com ${d.aceites} aceite(s).` : 'Nenhuma política publicada.'}
                </p>
                <label htmlFor="gov-politica" className={ROT}>Texto da política</label>
                <Textarea id="gov-politica" rows={10} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={20000}
                    placeholder={'Exemplo:\n# Uso do assistente\n- Confira as fontes antes de usar a resposta.\n- Não cole dados sigilosos fora do que o órgão autorizou.\n- A resposta é apoio; a decisão é sua.'} />
                <label className="flex items-start gap-2 text-sm text-slate-900 dark:text-white">
                    <Checkbox id="gov-mensal" checked={mensal} onCheckedChange={(v) => setMensal(v === true)} />
                    <span>Gerar o relatório do mês anterior todo dia 1º, às 4h <span className={`block ${AJUDA}`}>Fica guardado aqui para o encarregado de dados e o RIPD. Desligado, só gera quando alguém pede.</span></span>
                </label>
                <BarraSalvar sujo={mudou}>
                    <Button onClick={salvar} disabled={!mudou || !!ocupado} className="gap-1.5">{ocupado === 'salvar' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Salvar</Button>
                    <Button variant="outline" onClick={() => setFicha(true)} className="gap-1.5"><FileText className="h-4 w-4" aria-hidden /> Ver a ficha do assistente</Button>
                </BarraSalvar>
            </section>

            <section aria-labelledby="gov-rel" className={CAIXA}>
                <h3 id="gov-rel" className="text-base font-semibold text-slate-900 dark:text-white">Relatório mensal</h3>
                <p className={AJUDA}>Uso, custo, respostas úteis, ações nos módulos, conectores e aceites do mês. Não traz conteúdo de conversas nem de documentos.</p>
                <div className="flex flex-wrap items-end gap-2">
                    <div>
                        <label htmlFor="gov-mes" className={ROT}>Mês</label>
                        <Input id="gov-mes" type="month" value={mes} onChange={(e) => setMes(e.target.value)} className="w-44" />
                    </div>
                    <Button onClick={gerar} disabled={!mes || !!ocupado} className="gap-1.5">{ocupado === 'gerar' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Gerar relatório</Button>
                </div>
                {d.relatorios.length ? (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead><tr className="text-left text-slate-600 dark:text-slate-300"><th className="p-1">Mês</th><th className="p-1">Perguntas</th><th className="p-1">Pessoas</th><th className="p-1">Custo</th><th className="p-1">Úteis / não</th><th className="p-1"><span className="sr-only">Abrir</span></th></tr></thead>
                            <tbody>
                                {d.relatorios.map((r) => (
                                    <tr key={r.mes} className="border-t border-slate-200 text-slate-900 dark:border-slate-700 dark:text-slate-100">
                                        <td className="p-1">{rotMes(r.mes)}</td><td className="p-1">{r.resumo?.turnos ?? '—'}</td><td className="p-1">{r.resumo?.pessoas ?? '—'}</td>
                                        <td className="whitespace-nowrap p-1">{brl(r.resumo?.custo_brl || 0)}</td><td className="p-1">{r.resumo ? `${r.resumo.uteis} / ${r.resumo.nao_uteis}` : '—'}</td>
                                        <td className="p-1 text-right"><Button size="sm" variant="ghost" onClick={() => ver(r.mes)} aria-label={`Abrir o relatório de ${rotMes(r.mes)}`}>Abrir</Button></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : <p className={AJUDA}>Nenhum relatório gerado ainda.</p>}
            </section>

            <MatrizConformidade orgId={orgId} />

            <Dialog open={!!aberto} onOpenChange={(o) => !o && setAberto(null)}>
                <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Relatório de {aberto && rotMes(aberto.mes)}</DialogTitle>
                        <DialogDescription>Para o encarregado de dados e o RIPD.</DialogDescription>
                    </DialogHeader>
                    {aberto && (
                        <>
                            <Md texto={aberto.markdown} />
                            <Button variant="outline" size="sm" className="gap-1 self-start" onClick={() => baixarMd(aberto.markdown, `relatorio-laboratorio-${aberto.mes}.md`)}><Download className="h-4 w-4" aria-hidden /> Baixar (.md)</Button>
                        </>
                    )}
                </DialogContent>
            </Dialog>
            <FichaDialog orgId={orgId} aberto={ficha} fechar={() => setFicha(false)} />
        </div>
    );
}
