import React, { useState } from 'react';
import { toast } from 'sonner';
import { Loader2, Play, Plus, Sparkles, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { labAcervo } from '@/services/laboratorioService';

/**
 * Regras de classificação do acervo (docs/LABORATORIO.md, 6.76): "a IA escreve a regra, o script executa".
 * As regras classificam os documentos sem IA. A IA entra uma vez, para propor regras a partir de uma amostra;
 * nada é salvo sem a pessoa adicionar e salvar.
 */

const SEL = 'block w-full rounded-md border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white';
const CLASSIF = [['tipo', 'tipos', 'Tipo'], ['area', 'areas', 'Área'], ['assunto', 'assuntos', 'Assunto'], ['natureza', 'naturezas', 'Natureza']];
const reais = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 4 });
const paraTela = (r) => ({ ...r, contem: (r.contem || []).join(', ') });
const paraSalvar = (r) => ({ ...r, contem: String(r.contem || '').split(',').map((x) => x.trim()).filter(Boolean) });
const efeito = (r) => CLASSIF.filter(([k]) => r[k]).map(([k, , rot]) => `${rot}: ${r[k]}`).join(' · ');

export default function RegrasAcervo({ organization, estado, recarregar }) {
    const orgId = organization.id;
    const tax = estado.ia.taxonomia;
    const [regras, setRegras] = useState(null);
    const [ocupado, setOcupado] = useState('');
    const [propostas, setPropostas] = useState(null);
    const [teste, setTeste] = useState(null);
    const [andando, setAndando] = useState(null);
    if (!estado.regras) return null;
    const pode = estado.pode.configurar;
    const lista = regras || estado.regras.map(paraTela);
    const sujo = !!regras;
    const mudar = (i, k, x) => { setTeste(null); setRegras(lista.map((r, j) => (j === i ? { ...r, [k]: x } : r))); };
    const erro = (e, padrao) => toast.error(e?.message || padrao);

    const sugerir = async () => {
        setOcupado('sugerir');
        try {
            const r = await labAcervo(orgId, 'regras_sugerir', {});
            setPropostas(r);
            if (!r.propostas.length) toast.info('A IA não achou regra nova que valha para a taxonomia do órgão.');
        } catch (e) { erro(e, 'Não foi possível pedir as regras'); } finally { setOcupado(''); }
    };
    const aceitar = (ps) => {
        setTeste(null);
        setRegras([...lista, ...ps.map(paraTela)]);
        setPropostas((p) => ({ ...p, propostas: p.propostas.filter((x) => !ps.includes(x)) }));
    };
    const testar = async () => {
        setOcupado('testar');
        try { setTeste(await labAcervo(orgId, 'regras_aplicar', { simular: true, ...(pode ? { regras: lista.map(paraSalvar) } : {}) })); } catch (e) { erro(e, 'Não foi possível testar'); } finally { setOcupado(''); }
    };
    const salvar = async () => {
        setOcupado('salvar');
        try {
            await labAcervo(orgId, 'regras_salvar', { regras: lista.map(paraSalvar) });
            setRegras(null);
            await recarregar();
            toast.success('Regras salvas. Documento novo já entra classificado por elas; use "Aplicar aos documentos" para os que já estão no acervo.');
        } catch (e) { erro(e, 'Não foi possível salvar'); } finally { setOcupado(''); }
    };
    const aplicar = async () => {
        let feitos = 0;
        let depois = null;
        setAndando(0);
        try {
            do {
                const r = await labAcervo(orgId, 'regras_aplicar', { depois });
                feitos += r.classificados;
                depois = r.proximo;
                setAndando(feitos);
            } while (depois);
            toast.success(`${feitos} documento(s) classificado(s) por regra, sem IA.`);
            setTeste(null);
            recarregar();
        } catch (e) { erro(e, 'Não foi possível aplicar as regras'); } finally { setAndando(null); }
    };

    return (
        <section data-regras-acervo className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
            <div>
                <h4 className="font-semibold text-slate-900 dark:text-white">Regras de classificação (sem IA)</h4>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                    Cada regra procura palavras no nome, na pasta ou no começo do texto e dá a classificação, sem chamar a IA e sem custo. Valem na ordem: a primeira que casa preenche cada campo.
                    O tipo que aparece no cabeçalho do documento (Ofício nº, Parecer nº) já é reconhecido sem regra. A análise com IA e a revisão de uma pessoa sempre valem mais que a regra.
                </p>
            </div>

            {lista.length === 0 && <p className="rounded-md border border-dashed border-slate-300 p-3 text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">Nenhuma regra ainda. {pode ? 'Adicione uma ou peça à IA: ela olha uma amostra de até 40 documentos uma vez e propõe as regras para você revisar.' : 'Quem configura o Laboratório cria as regras.'}</p>}

            <ol className="space-y-3">
                {lista.map((r, i) => (
                    <li key={r.id || i} data-regra className="space-y-2 rounded-md border border-slate-200 p-3 dark:border-slate-700">
                        <div className="grid gap-2 md:grid-cols-[1fr_1fr_auto]">
                            <label className="text-xs font-medium text-slate-700 dark:text-slate-200">Se contém (separe por vírgula)
                                <Input className="mt-1" value={r.contem} disabled={!pode} onChange={(e) => mudar(i, 'contem', e.target.value)} placeholder="transporte escolar, ônibus" />
                            </label>
                            <label className="text-xs font-medium text-slate-700 dark:text-slate-200">Onde procurar
                                <select className={`${SEL} mt-1`} value={r.onde} disabled={!pode} onChange={(e) => mudar(i, 'onde', e.target.value)}>
                                    {Object.entries(estado.regras_onde).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                                </select>
                            </label>
                            {pode && <Button variant="ghost" size="icon" className="self-end" aria-label={`Excluir a regra ${i + 1}`} onClick={() => { setTeste(null); setRegras(lista.filter((_, j) => j !== i)); }}><Trash2 className="h-4 w-4" aria-hidden /></Button>}
                        </div>
                        <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                            <input type="checkbox" checked={!!r.todas} disabled={!pode} onChange={(e) => mudar(i, 'todas', e.target.checked)} /> Precisa ter todas as palavras (desmarcado: basta uma)
                            {r.origem === 'ia' && <span className="ml-auto rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">Proposta pela IA</span>}
                        </label>
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                            {CLASSIF.map(([k, l, rot]) => (
                                <label key={k} className="text-xs font-medium text-slate-700 dark:text-slate-200">{rot}
                                    <select className={`${SEL} mt-1`} value={r[k] || ''} disabled={!pode} onChange={(e) => mudar(i, k, e.target.value || null)}>
                                        <option value="">Não muda</option>
                                        {tax[l].map((x) => <option key={x} value={x}>{x}</option>)}
                                    </select>
                                </label>
                            ))}
                        </div>
                    </li>
                ))}
            </ol>

            {propostas?.propostas.length > 0 && (
                <div data-propostas-regras className="space-y-2 rounded-md border border-indigo-200 p-3 dark:border-indigo-800">
                    <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-slate-900 dark:text-white">Propostas da IA ({propostas.propostas.length})</p>
                        <span className="text-xs text-slate-500 dark:text-slate-400">Uma chamada, {propostas.amostra} documentos na amostra, {reais(propostas.custo_brl)}. Nada vale até você adicionar e salvar.</span>
                        <Button size="sm" variant="outline" className="ml-auto" onClick={() => aceitar(propostas.propostas)}>Adicionar todas</Button>
                    </div>
                    <ul className="space-y-1">
                        {propostas.propostas.map((x) => (
                            <li key={x.id} className="flex flex-wrap items-center gap-2 text-sm text-slate-800 dark:text-slate-100">
                                <span>Se contém <strong>{x.contem.join(x.todas ? ' e ' : ' ou ')}</strong>: {efeito(x)}</span>
                                <Button size="sm" variant="ghost" className="ml-auto h-7 px-2" onClick={() => aceitar([x])}>Adicionar</Button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {teste && (
                <div data-teste-regras role="status" className="rounded-md border border-slate-200 p-3 text-sm dark:border-slate-700">
                    <p className="text-slate-900 dark:text-white">De {teste.livres} documento(s) sem classificação da IA nem de pessoa, <strong>{teste.classificados}</strong> seriam classificados por regra e {teste.sem_regra} ficariam sem.{teste.proximo ? ' (Teste nos primeiros 2.000 documentos.)' : ''}</p>
                    {teste.exemplos.length > 0 && <ul className="mt-1 list-disc pl-5 text-xs text-slate-600 dark:text-slate-300">{teste.exemplos.map((x, i) => <li key={i}>{x.titulo}: {[x.tipo, x.area, x.assunto].filter(Boolean).join(' · ')} ({x.regras.join(', ')})</li>)}</ul>}
                </div>
            )}

            <div className="flex flex-wrap gap-2">
                {pode && <Button size="sm" variant="outline" className="gap-1.5" onClick={() => { setTeste(null); setRegras([...lista, { id: '', nome: '', onde: 'qualquer', contem: '', todas: false, tipo: null, area: null, assunto: null, natureza: null, origem: 'pessoa' }]); }}><Plus className="h-4 w-4" aria-hidden /> Adicionar regra</Button>}
                {pode && <Button size="sm" variant="outline" className="gap-1.5" data-sugerir-regras disabled={!!ocupado} onClick={sugerir}>{ocupado === 'sugerir' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />} Sugerir regras com IA</Button>}
                {estado.pode.curar && <Button size="sm" variant="outline" disabled={!!ocupado} data-testar-regras onClick={testar}>{ocupado === 'testar' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}Testar sem gravar</Button>}
                {pode && <Button size="sm" disabled={!sujo || !!ocupado} data-salvar-regras onClick={salvar}>{ocupado === 'salvar' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}Salvar regras</Button>}
                {estado.pode.curar && <Button size="sm" variant="outline" className="gap-1.5" disabled={sujo || andando !== null} data-aplicar-regras title={sujo ? 'Salve as regras antes de aplicar' : undefined} onClick={aplicar}>{andando !== null ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />} {andando !== null ? `Aplicando… ${andando}` : 'Aplicar aos documentos'}</Button>}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">"Sugerir regras com IA" envia ao analista só o nome, a pasta e o começo do texto de até 40 documentos (nenhum restrito nem marcado para não ir à IA). "Aplicar" não mexe em documento analisado pela IA nem revisado por pessoa.</p>
        </section>
    );
}
