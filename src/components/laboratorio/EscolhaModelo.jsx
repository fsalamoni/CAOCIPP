import React, { useMemo, useState } from 'react';
import { ChevronsUpDown, Lightbulb } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { TIPOS_MODELO, USOS_NOTA, combinaComTarefa, linhasDeModelos, nomeDaTarefa, notaDoModelo, usoDaTarefa } from '@/lib/labModelos';
import { ExplicaNota, TabelaModelos, num1, proximaOrdem } from './TabelaModelos';

/**
 * Escolha de modelo em qualquer tela do Laboratório (assistente, agentes, IA do acervo, busca, Avaliação).
 * Abre a mesma tabela do catálogo (aba Modelos), com todas as informações de cada modelo, e diz o tipo de
 * modelo indicado para a tarefa (TAREFAS em src/lib/labModelos.js). O SIGO indica o tipo, nunca o nome.
 */

const chaveDe = (m) => `${m.provedor}::${m.id}`;

/** Faixa com o tipo indicado e o porquê; `completo` mostra também o critério de cada tipo. */
export function TipoIndicado({ tarefa, completo = false, id }) {
    if (!tarefa) return null;
    return (
        <div id={id} className="flex items-start gap-2 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100" data-tipo-indicado={tarefa.tipos.join('+')}>
            <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <div>
                <p><span className="font-semibold">Tipo indicado: {nomeDaTarefa(tarefa)}.</span> {tarefa.porque.charAt(0).toUpperCase() + tarefa.porque.slice(1)}</p>
                {completo && (
                    <ul className="mt-1 list-disc pl-4">
                        {tarefa.tipos.map((t) => <li key={t}><span className="font-medium">{TIPOS_MODELO[t].nome}</span>: {TIPOS_MODELO[t].criterio}.</li>)}
                    </ul>
                )}
            </div>
        </div>
    );
}

/**
 * Campo de escolha: botão com o modelo escolhido (nota e preço) que abre a lista completa.
 * `valor` e `onChange` usam a chave "provedor::modelo"; '' é nenhum (texto em `vazio`).
 */
export function SeletorModelo({ id, valor, onChange, modelos, tarefa, vazio, rotulo, disabled = false }) {
    const [aberto, setAberto] = useState(false);
    const atual = valor ? modelos.find((m) => chaveDe(m) === valor) : null;
    const uso = usoDaTarefa(tarefa);
    const nota = atual ? notaDoModelo(atual, uso, atual.nota_medida) : null;
    const fora = atual && tarefa && !combinaComTarefa(atual, tarefa);
    return (
        <>
            <button
                type="button" id={id} disabled={disabled} onClick={() => setAberto(true)} aria-haspopup="dialog" aria-label={`${rotulo}: ${atual ? `${atual.provedor_nome}: ${atual.nome || atual.id}` : valor ? 'modelo fora do catálogo' : vazio}. Abrir a lista de modelos`}
                data-valor={valor || ''}
                className="flex w-full items-center gap-2 rounded-md border border-slate-300 bg-white p-2 text-left text-sm hover:border-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900 dark:text-white"
            >
                <span className="min-w-0 flex-1">
                    {atual ? (
                        <>
                            <span className="block truncate"><span className="text-slate-500 dark:text-slate-400">{atual.provedor_nome}: </span>{atual.nome || atual.id}</span>
                            <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                                {nota ? `nota ${num1(nota.valor)} (${nota.origem})` : 'sem nota de uso'}
                                {atual.entrada != null || atual.saida != null ? ` · US$ ${atual.entrada ?? '—'} / ${atual.saida ?? '—'}` : ' · sem preço'}
                                {atual.contexto ? ` · ${Math.round(atual.contexto / 1000)} mil` : ''}
                            </span>
                            {fora && <span className="block text-[11px] text-amber-800 dark:text-amber-300">Não é do tipo indicado</span>}
                        </>
                    ) : valor ? (
                        <span className="block truncate text-amber-800 dark:text-amber-300">{valor.split('::').slice(1).join('::')} (fora do catálogo)</span>
                    ) : (
                        <span className="block truncate text-slate-500 dark:text-slate-400">{vazio}</span>
                    )}
                </span>
                <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden />
            </button>
            {aberto && (
                <ListaEscolha
                    rotulo={rotulo} valor={valor} modelos={modelos} tarefa={tarefa} vazio={vazio} id={id}
                    onFechar={() => setAberto(false)} onEscolher={(k) => { onChange(k); setAberto(false); }}
                />
            )}
        </>
    );
}

function ListaEscolha({ id, rotulo, valor, modelos, tarefa, vazio, onFechar, onEscolher }) {
    const [uso, setUso] = useState(() => usoDaTarefa(tarefa));
    const [ordem, setOrdem] = useState({ id: 'nota', asc: false });
    const [filtro, setFiltro] = useState('');
    const [soTipo, setSoTipo] = useState(false);
    const t = filtro.trim().toLowerCase();
    const combinam = useMemo(() => modelos.filter((m) => combinaComTarefa(m, tarefa)).length, [modelos, tarefa]);
    const linhas = useMemo(() => linhasDeModelos(
        modelos.filter((m) => (!t || `${m.provedor_nome} ${m.id} ${m.nome}`.toLowerCase().includes(t)) && (!soTipo || combinaComTarefa(m, tarefa))),
        { uso, ordem },
    ), [modelos, t, soTipo, tarefa, uso, ordem]);
    const radio = `${id}-lista`;
    return (
        <Dialog open onOpenChange={(v) => { if (!v) onFechar(); }}>
            <DialogContent className="max-h-[92vh] max-w-6xl overflow-y-auto" data-escolha-modelo={id}>
                <DialogHeader>
                    <DialogTitle>Escolher modelo: {rotulo}</DialogTitle>
                    <DialogDescription>As mesmas informações da aba Modelos. Preço em US$ por milhão de tokens. Clique na linha ou no círculo para escolher.</DialogDescription>
                </DialogHeader>
                <TipoIndicado tarefa={tarefa} completo />
                {tarefa && (
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                        {combinam
                            ? `${combinam} de ${modelos.length} modelo(s) do catálogo ${combinam > 1 ? 'são' : 'é'} desse tipo (marca verde).`
                            : 'Nenhum modelo do catálogo é desse tipo. Dá para escolher outro assim mesmo, ou marcar um desse tipo na aba Modelos.'}
                    </p>
                )}
                <div className="flex flex-wrap items-center gap-3">
                    <Input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Filtrar modelos" className="max-w-xs" aria-label="Filtrar modelos" />
                    {tarefa && (
                        <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                            <Checkbox checked={soTipo} onCheckedChange={(x) => setSoTipo(x === true)} disabled={!combinam} /> Só os do tipo indicado
                        </label>
                    )}
                    <label className="ml-auto flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                        Comparar para
                        <select value={uso} onChange={(e) => setUso(e.target.value)} className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-600 dark:bg-slate-900">
                            {USOS_NOTA.map((u) => <option key={u.id} value={u.id}>{u.rotulo}</option>)}
                        </select>
                    </label>
                </div>
                {!modelos.length && <p className="text-sm text-slate-500 dark:text-slate-400">Nenhum modelo no catálogo do órgão. Marque modelos na aba Modelos.</p>}
                {modelos.length > 0 && !linhas.length && <p className="text-sm text-slate-500 dark:text-slate-400">Nenhum modelo com esse filtro.</p>}
                {linhas.length > 0 && (
                    <TabelaModelos
                        linhas={linhas} ordem={ordem} ordenar={(c) => setOrdem((o) => proximaOrdem(o, c))} uso={uso} comProvedor altura="max-h-[55vh]"
                        primeira={{
                            rotulo: 'Escolher',
                            celula: ({ m }) => (
                                <input type="radio" name={radio} className="h-4 w-4 accent-indigo-600" checked={chaveDe(m) === valor} onChange={() => onEscolher(chaveDe(m))}
                                    onClick={(e) => e.stopPropagation()} aria-label={`Escolher ${m.provedor_nome}: ${m.nome || m.id}`} />
                            ),
                        }}
                        marca={({ m }) => (combinaComTarefa(m, tarefa)
                            ? <span className="mt-0.5 inline-block rounded bg-emerald-100 px-1.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200" data-combina>tipo indicado</span>
                            : null)}
                        linhaProps={({ m }) => ({
                            onClick: () => onEscolher(chaveDe(m)),
                            className: `cursor-pointer border-t border-slate-100 hover:bg-indigo-50/60 dark:border-slate-800 dark:hover:bg-indigo-950/30 ${chaveDe(m) === valor ? 'bg-indigo-50 dark:bg-indigo-950/40' : ''}`,
                        })}
                    />
                )}
                <ExplicaNota comAjuste={false} />
                <DialogFooter className="gap-2">
                    {vazio && <Button variant="outline" onClick={() => onEscolher('')}>{vazio}</Button>}
                    <Button variant="ghost" onClick={onFechar}>Cancelar</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
