import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Plus, RefreshCw } from 'lucide-react';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { labFontes } from '@/services/laboratorioService';
import { useProcessarFila } from './AnaliseIA';

/**
 * Fontes internas do acervo (docs/LABORATORIO.md, seção 6.9): regras que põem
 * no acervo processos eletrônicos, consultas, expedientes e parcerias, por
 * vínculo (nada é copiado; quem vê é decidido pelo módulo de origem, ao vivo).
 */

const SEL = 'block w-full rounded-md border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white';
const MODULOS = [['pe', 'Processo Eletrônico'], ['consultas', 'Consultas'], ['expedientes', 'Expedientes'], ['parcerias', 'Parcerias']];
const NOME_MODULO = Object.fromEntries(MODULOS);
const COM_TIPO = { pe: 'Tipos de processo', consultas: 'Matérias (uma por linha)', parcerias: 'Tipos de parceria (um por linha)' };
const reais = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 4 });
const dataHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
const linhas = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean);
const VAZIA = { nome: '', modulo: 'pe', ativa: true, situacoes: [], tipos: [], unidades: [], desde: '', ate: '', documentos: 'todos', especies: [], incluir_restrito: false, analisar: false };

function resumoRegra(r, opcoes) {
    const partes = [];
    const nomeSit = (s) => opcoes.situacoes[r.modulo]?.find((x) => x.valor === s)?.nome || s;
    if (r.situacoes.length) partes.push(r.situacoes.map(nomeSit).join(', '));
    if (r.tipos.length) partes.push(r.modulo === 'pe' ? r.tipos.map((t) => opcoes.tipos_pe.find((x) => x.valor === t)?.nome || t).join(', ') : r.tipos.join(', '));
    if (r.desde || r.ate) partes.push(`entrada ${r.desde ? `de ${r.desde.split('-').reverse().join('/')}` : ''} ${r.ate ? `até ${r.ate.split('-').reverse().join('/')}` : ''}`.trim());
    partes.push(r.documentos === 'nenhum' ? 'só a capa' : r.documentos === 'todos' ? 'capa e documentos' : `capa e ${r.especies.join(', ')}`);
    if (r.incluir_restrito) partes.push('inclui sigilo restrito');
    if (r.analisar) partes.push('com análise da IA');
    return partes.join(' · ');
}

function Marcas({ id, opcoes, valor, onChange }) {
    return (
        <div id={id} className="flex flex-wrap gap-x-4 gap-y-2">
            {opcoes.map((o) => (
                <label key={o.valor} className="flex items-center gap-2 text-sm text-slate-900 dark:text-white">
                    <Checkbox checked={valor.includes(o.valor)} onCheckedChange={(v) => onChange(v ? [...valor, o.valor] : valor.filter((x) => x !== o.valor))} />
                    {o.nome}
                </label>
            ))}
        </div>
    );
}

function EditorRegra({ organization, inicial, opcoes, fechar, salvo }) {
    const [r, setR] = useState(() => ({ ...VAZIA, ...inicial, desde: inicial?.desde || '', ate: inicial?.ate || '' }));
    const [textoTipos, setTextoTipos] = useState((inicial?.modulo !== 'pe' && inicial?.tipos?.join('\n')) || '');
    const [textoEspecies, setTextoEspecies] = useState((inicial?.modulo === 'pe' && inicial?.especies?.join('\n')) || '');
    const [previa, setPrevia] = useState(null);
    const [ocupado, setOcupado] = useState(false);
    const mudar = (campos) => { setR((x) => ({ ...x, ...campos })); setPrevia(null); };
    const pedido = () => ({
        ...r, desde: r.desde || null, ate: r.ate || null,
        tipos: r.modulo === 'pe' ? r.tipos : COM_TIPO[r.modulo] ? linhas(textoTipos) : [],
        especies: r.documentos !== 'especies' ? [] : r.modulo === 'pe' ? linhas(textoEspecies) : r.especies,
    });
    const verPrevia = async () => {
        setOcupado(true);
        try { setPrevia(await labFontes(organization.id, 'previa', { regra: pedido() })); } catch (e) { toast.error(e?.message || 'Não foi possível calcular a prévia'); } finally { setOcupado(false); }
    };
    const salvar = async () => {
        setOcupado(true);
        try {
            const res = await labFontes(organization.id, 'salvar', { id: inicial?.id, regra: pedido() });
            salvo(res.id);
        } catch (e) { toast.error(e?.message || 'Não foi possível salvar'); setOcupado(false); }
    };
    const restritoCabe = r.modulo === 'pe' || r.modulo === 'consultas';
    return (
        <Dialog open onOpenChange={(v) => !v && !ocupado && fechar()}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{inicial?.id ? 'Editar regra' : 'Nova regra de fonte interna'}</DialogTitle>
                    <DialogDescription>O que entrar fica ligado ao módulo de origem: nada é copiado, e só vê no acervo quem vê no módulo.</DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    <label className="block text-sm font-medium text-slate-900 dark:text-white">Nome da regra
                        <Input id="fonte-nome" className="mt-1" value={r.nome} maxLength={100} onChange={(e) => mudar({ nome: e.target.value })} placeholder="Ex.: Inquéritos arquivados" />
                    </label>
                    <label className="block text-sm font-medium text-slate-900 dark:text-white">Módulo
                        <select id="fonte-modulo" className={`${SEL} mt-1`} value={r.modulo} disabled={!!inicial?.id}
                            onChange={(e) => { mudar({ modulo: e.target.value, situacoes: [], tipos: [], unidades: [], especies: [], incluir_restrito: false }); setTextoTipos(''); setTextoEspecies(''); }}>
                            {MODULOS.map(([v, n]) => <option key={v} value={v} disabled={v === 'pe' && !opcoes.pe_ativo}>{n}{v === 'pe' && !opcoes.pe_ativo ? ' (não está ativo)' : ''}</option>)}
                        </select>
                        {inicial?.id && <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">O módulo não muda depois de criada: crie outra regra.</span>}
                    </label>
                    <fieldset className="space-y-1">
                        <legend className="text-sm font-medium text-slate-900 dark:text-white">Situação {r.modulo === 'pe' ? 'do processo' : 'no quadro'} (nenhuma marcada = todas)</legend>
                        <Marcas id="fonte-situacoes" opcoes={opcoes.situacoes[r.modulo] || []} valor={r.situacoes} onChange={(v) => mudar({ situacoes: v })} />
                    </fieldset>
                    {r.modulo === 'pe' && (
                        <>
                            <fieldset className="space-y-1">
                                <legend className="text-sm font-medium text-slate-900 dark:text-white">Tipos de processo (nenhum marcado = todos)</legend>
                                {opcoes.tipos_pe.length ? <Marcas id="fonte-tipos-pe" opcoes={opcoes.tipos_pe} valor={r.tipos} onChange={(v) => mudar({ tipos: v })} /> : <p className="text-sm text-slate-500 dark:text-slate-400">O órgão ainda não tem tipos de processo.</p>}
                            </fieldset>
                            <fieldset className="space-y-1">
                                <legend className="text-sm font-medium text-slate-900 dark:text-white">Unidade onde o processo está (nenhuma marcada = todas)</legend>
                                <Marcas id="fonte-unidades" opcoes={opcoes.unidades_pe} valor={r.unidades} onChange={(v) => mudar({ unidades: v })} />
                            </fieldset>
                        </>
                    )}
                    {r.modulo !== 'pe' && COM_TIPO[r.modulo] && (
                        <label className="block text-sm font-medium text-slate-900 dark:text-white">{COM_TIPO[r.modulo]} (vazio = todas)
                            <Textarea id="fonte-tipos" rows={3} className="mt-1" value={textoTipos} onChange={(e) => { setTextoTipos(e.target.value); setPrevia(null); }} />
                        </label>
                    )}
                    <div className="grid gap-3 sm:grid-cols-2">
                        <label className="text-sm font-medium text-slate-900 dark:text-white">Entrada a partir de
                            <Input id="fonte-desde" type="date" className="mt-1" value={r.desde} onChange={(e) => mudar({ desde: e.target.value })} />
                        </label>
                        <label className="text-sm font-medium text-slate-900 dark:text-white">Entrada até
                            <Input id="fonte-ate" type="date" className="mt-1" value={r.ate} onChange={(e) => mudar({ ate: e.target.value })} />
                        </label>
                    </div>
                    <label className="block text-sm font-medium text-slate-900 dark:text-white">O que entra no acervo
                        <select id="fonte-documentos" className={`${SEL} mt-1`} value={r.documentos} onChange={(e) => mudar({ documentos: e.target.value })}>
                            <option value="nenhum">Só a capa (dados do registro)</option>
                            <option value="todos">A capa e todos os documentos {r.modulo === 'pe' ? 'juntados aos autos' : 'aprovados e anexos'}</option>
                            <option value="especies">A capa e só alguns documentos</option>
                        </select>
                    </label>
                    {r.documentos === 'especies' && (r.modulo === 'pe'
                        ? (
                            <label className="block text-sm font-medium text-slate-900 dark:text-white">Tipos de documento (um por linha, como aparecem nos autos)
                                <Textarea id="fonte-especies" rows={3} className="mt-1" value={textoEspecies} placeholder={'Parecer\nDecisão\nDespacho'} onChange={(e) => { setTextoEspecies(e.target.value); setPrevia(null); }} />
                            </label>
                        )
                        : <Marcas id="fonte-especies-reg" opcoes={[{ valor: 'aprovados', nome: 'Documentos aprovados' }, { valor: 'anexos', nome: 'Anexos' }]} valor={r.especies} onChange={(v) => mudar({ especies: v })} />)}
                    {restritoCabe && (
                        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 dark:border-amber-700 dark:bg-amber-950/40">
                            <label className="flex items-start gap-2 text-sm text-slate-900 dark:text-white">
                                <Checkbox id="fonte-restrito" checked={r.incluir_restrito} onCheckedChange={(v) => mudar({ incluir_restrito: !!v })} />
                                <span>
                                    Incluir {r.modulo === 'pe' ? 'processos com sigilo restrito' : 'consultas com restrição de acesso'}
                                    <span className="block text-xs text-slate-600 dark:text-slate-300">Ficam de fora por padrão. Marcados, o texto vai à IA do acervo (vetores e, se ligada, análise), e só quem tem acesso no módulo os vê.</span>
                                </span>
                            </label>
                        </div>
                    )}
                    <label className="flex items-start gap-2 text-sm text-slate-900 dark:text-white">
                        <Checkbox id="fonte-analisar" checked={r.analisar} onCheckedChange={(v) => mudar({ analisar: !!v })} />
                        <span>Classificar e fazer a ementa com a IA do acervo
                            <span className="block text-xs text-slate-500 dark:text-slate-400">Com custo, em seu nome. Sem marcar, entram só na busca (por palavras e, havendo modelo, por sentido).</span>
                        </span>
                    </label>
                    <label className="flex items-center gap-2 text-sm text-slate-900 dark:text-white">
                        <Switch id="fonte-ativa" checked={r.ativa} onCheckedChange={(v) => mudar({ ativa: v })} /> Regra ligada
                    </label>
                    {previa && (
                        <div role="status" className="rounded-md border border-slate-200 p-3 text-sm dark:border-slate-700">
                            <p className="text-slate-900 dark:text-white">
                                Entram <strong>{previa.registros}</strong> registro(s) e cerca de <strong>{previa.documentos}</strong> documento(s).
                                {' '}Custo estimado da IA: <strong>{reais(previa.estimativa_brl)}</strong>.
                            </p>
                            {previa.restritos_fora > 0 && <p className="text-xs text-slate-600 dark:text-slate-300">{previa.restritos_fora} registro(s) com sigilo ficam de fora.</p>}
                            {!previa.vetores && !previa.analise && <p className="text-xs text-slate-600 dark:text-slate-300">Sem modelo de busca nem análise: entram só na busca por palavras, sem custo.</p>}
                            {previa.sem_preco && <p className="text-xs text-slate-600 dark:text-slate-300">Há modelo sem preço no catálogo: a estimativa sai menor que o real.</p>}
                            <p className="text-xs text-slate-500 dark:text-slate-400">Estimativa: o tamanho dos documentos só se conhece ao ler. O valor real fica na aba Uso.</p>
                        </div>
                    )}
                </div>
                <DialogFooter>
                    <Button variant="outline" disabled={ocupado} onClick={fechar}>Cancelar</Button>
                    {previa
                        ? <Button disabled={ocupado} onClick={salvar}>{ocupado && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Confirmar e salvar</Button>
                        : <Button disabled={ocupado || !r.nome.trim()} onClick={verPrevia}>{ocupado && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Ver prévia e custo</Button>}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export function ConfigFontes({ organization }) {
    const q = useQuery({ queryKey: ['labFontes', organization.id], queryFn: () => labFontes(organization.id, 'estado') });
    const [editando, setEditando] = useState(null);
    const [excluindo, setExcluindo] = useState(null);
    const [sincronizando, setSincronizando] = useState(null);
    const { processar, restantes } = useProcessarFila(organization.id, () => q.refetch());
    const sincronizar = async (id) => {
        setSincronizando(id);
        try {
            const r = await labFontes(organization.id, 'sincronizar', { id });
            toast.success(r.terminou ? 'Sincronizado.' : 'Sincronização em andamento: a rotina continua de onde parou.');
            await q.refetch();
            processar();
        } catch (e) { toast.error(e?.message || 'Não foi possível sincronizar'); } finally { setSincronizando(null); }
    };
    const excluir = async () => {
        const id = excluindo.id;
        setExcluindo(null);
        setSincronizando(id);
        try { await labFontes(organization.id, 'excluir', { id }); toast.success('Regra excluída. Os itens dela saíram do acervo.'); await q.refetch(); } catch (e) { toast.error(e?.message || 'Não foi possível excluir'); } finally { setSincronizando(null); }
    };
    if (q.isLoading) return <p className="text-sm text-slate-600 dark:text-slate-300"><Loader2 className="mr-2 inline w-4 h-4 animate-spin" aria-hidden />Carregando…</p>;
    if (q.isError) return <ErroQuery query={q} />;
    const { regras, opcoes } = q.data;
    return (
        <section className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="max-w-3xl space-y-1">
                    <h4 className="font-semibold text-slate-900 dark:text-white">Fontes internas</h4>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        Ponha no acervo processos eletrônicos, consultas, expedientes e parcerias do órgão. Nada é copiado: o acervo guarda o texto para a busca
                        e a IA, e cada pessoa só vê o que vê no módulo de origem, na hora (sigilo, lotação, documento retirado dos autos).
                        A sincronização é de hora em hora, ou na hora com o botão.
                    </p>
                </div>
                <Button id="fonte-nova" onClick={() => setEditando({})}><Plus className="w-4 h-4 mr-2" aria-hidden />Nova regra</Button>
            </div>
            {restantes !== null && <p role="status" className="text-sm text-indigo-700 dark:text-indigo-300"><Loader2 className="mr-2 inline w-4 h-4 animate-spin" aria-hidden />Preparando a busca… faltam {restantes}. Pode sair: a fila continua sozinha.</p>}
            {!regras.length && <p className="rounded-md border border-dashed border-slate-300 p-4 text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">Nenhuma regra. Sem regra, o acervo tem só o que for enviado.</p>}
            {!!regras.length && (
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 text-left text-xs uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            <tr><th className="p-3">Regra</th><th className="p-3">No acervo</th><th className="p-3">Sincronização</th><th className="p-3 text-right">Ações</th></tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {regras.map((r) => (
                                <tr key={r.id} data-regra={r.id} className="align-top">
                                    <td className="p-3">
                                        <p className="font-medium text-slate-900 dark:text-white">{r.nome}{!r.ativa && <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-xs text-slate-700 dark:bg-slate-700 dark:text-slate-200">desligada</span>}</p>
                                        <p className="text-xs text-slate-600 dark:text-slate-300">{NOME_MODULO[r.modulo]} · {resumoRegra(r, opcoes)}</p>
                                    </td>
                                    <td className="p-3 text-slate-900 dark:text-white">{r.situacao ? `${r.situacao.registros} registro(s), ${r.situacao.documentos} documento(s)` : 'Aguardando a primeira sincronização'}</td>
                                    <td className="p-3 text-slate-700 dark:text-slate-300">
                                        {r.situacao?.sincronizado_em ? dataHora(r.situacao.sincronizado_em) : '—'}
                                        {r.situacao?.erro && <p className="text-xs text-red-700 dark:text-red-400">{r.situacao.erro}</p>}
                                    </td>
                                    <td className="p-3">
                                        <div className="flex flex-wrap justify-end gap-2">
                                            <Button size="sm" variant="outline" disabled={!!sincronizando} onClick={() => sincronizar(r.id)}>
                                                {sincronizando === r.id ? <Loader2 className="w-4 h-4 mr-1 animate-spin" aria-hidden /> : <RefreshCw className="w-4 h-4 mr-1" aria-hidden />}Sincronizar
                                            </Button>
                                            <Button size="sm" variant="outline" disabled={!!sincronizando} onClick={() => setEditando(r)}>Editar</Button>
                                            <Button size="sm" variant="outline" disabled={!!sincronizando} onClick={() => setExcluindo(r)}>Excluir</Button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            <Alert><AlertDescription>
                Itens de fonte interna não se editam nem se excluem no acervo: mudam no módulo de origem, e a regra decide o que entra.
                Quem configura a regra paga a IA (vetores e, se marcada, a análise) pelo orçamento.
            </AlertDescription></Alert>
            {editando && (
                <EditorRegra organization={organization} inicial={editando.id ? editando : null} opcoes={opcoes} fechar={() => setEditando(null)}
                    salvo={async (id) => { setEditando(null); toast.success('Regra salva. Sincronizando…'); await q.refetch(); sincronizar(id); }} />
            )}
            {excluindo && (
                <Dialog open onOpenChange={(v) => !v && setExcluindo(null)}>
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>Excluir a regra "{excluindo.nome}"?</DialogTitle>
                            <DialogDescription>Os itens que vieram dela saem do acervo (com a análise e os trechos). Nada muda no {NOME_MODULO[excluindo.modulo]}.</DialogDescription>
                        </DialogHeader>
                        <DialogFooter>
                            <Button variant="outline" onClick={() => setExcluindo(null)}>Cancelar</Button>
                            <Button variant="destructive" onClick={excluir}>Excluir</Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}
        </section>
    );
}
