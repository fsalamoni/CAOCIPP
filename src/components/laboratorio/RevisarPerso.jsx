import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ChevronDown, Combine, Scissors } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { alternar, juntarSkills, revisao, skillsParecidas, MAX_INSTRUCOES_SKILL } from '@/lib/enxugarSkills';

const NOME_TIPO = { agente: 'Agente', skill: 'Skill', pipeline: 'Pipeline' };
const SUGESTAO = {
    longa: { texto: 'Condensar antes de Salvar', cls: 'bg-rose-100 text-rose-900 dark:bg-rose-900/40 dark:text-rose-100' },
    sem_uso: { texto: 'Nunca usado', cls: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100' },
    nota_baixa: { texto: 'Nota baixa', cls: 'bg-rose-100 text-rose-900 dark:bg-rose-900/40 dark:text-rose-100' },
    desligado: { texto: 'Desligado', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
};
const FILTROS = [['todos', 'Todos'], ['sugeridos', 'Com sugestão'], ['skill', 'Skills'], ['agente', 'Agentes'], ['pipeline', 'Pipelines']];

/**
 * Revisar e enxugar: mostra o uso de cada item, aponta o que nunca foi usado e as skills parecidas,
 * e deixa desligar ou juntar skills. Tudo muda só a tela; vale depois de Salvar.
 */
export default function RevisarPerso({ perso, uso, limites, mudar }) {
    const [aberto, setAberto] = useState(false);
    const [filtro, setFiltro] = useState('sugeridos');
    const [marcadas, setMarcadas] = useState([]);
    const [juntar, setJuntar] = useState(null); // { ids, nome, descricao }
    const linhas = useMemo(() => revisao(perso, uso), [perso, uso]);
    const pares = useMemo(() => skillsParecidas(perso.skills), [perso.skills]);
    const nomeSkill = (id) => perso.skills.find((s) => s.id === id)?.nome || id;
    const semUso = linhas.filter((l) => l.sugestao === 'sem_uso').length;
    const visiveis = linhas.filter((l) => filtro === 'todos' || (filtro === 'sugeridos' ? l.sugestao && l.sugestao !== 'desligado' : l.tipo === filtro));

    const abrirJuntar = (ids) => {
        if (perso.skills.length >= limites.skills) { toast.error(`O órgão já tem ${limites.skills} skills. Apague uma desligada antes de juntar.`); return; }
        const origem = perso.skills.filter((s) => ids.includes(s.id));
        setJuntar({ ids, nome: origem.map((s) => s.nome).join(' + ').slice(0, 60), descricao: origem.map((s) => s.descricao).filter(Boolean).join(' / ').slice(0, 300) });
    };
    const confirmarJuntar = () => {
        try {
            const r = juntarSkills(perso, juntar.ids, { nome: juntar.nome, descricao: juntar.descricao });
            mudar(r.perso);
            setJuntar(null);
            setMarcadas([]);
            if (r.excede) toast.warning(`A skill "${r.skill.nome}" ficou com mais de ${MAX_INSTRUCOES_SKILL.toLocaleString('pt-BR')} caracteres. Abra-a em Skills e use "Melhorar com IA" para condensar antes de Salvar.`, { duration: 10000 });
            else toast.success(`Skills juntadas em "${r.skill.nome}". As originais ficaram desligadas. Revise e Salve.`);
        } catch (err) { toast.error(err.message); }
    };

    return (
        <section aria-labelledby="revisar-perso" className="rounded-lg border border-slate-200 dark:border-slate-700">
            <button type="button" id="revisar-perso" aria-expanded={aberto} onClick={() => setAberto(!aberto)}
                className="flex w-full items-center gap-2 p-3 text-left font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:text-white dark:hover:bg-slate-800/60">
                <Scissors className="h-4 w-4" aria-hidden /> Revisar e enxugar
                <span className="ml-2 text-sm font-normal text-slate-600 dark:text-slate-300">
                    {semUso ? `${semUso} item(ns) nunca usado(s)` : 'Nenhum item parado'}{pares.length ? `, ${pares.length} par(es) de skills parecidas` : ''}
                </span>
                <ChevronDown className={`ml-auto h-4 w-4 transition-transform ${aberto ? 'rotate-180' : ''}`} aria-hidden />
            </button>
            {aberto && (
                <div className="space-y-4 border-t border-slate-200 p-3 dark:border-slate-700">
                    <p className="text-sm text-slate-600 dark:text-slate-300">Excesso de skills e agentes atrapalha: o orquestrador tem mais opções para errar e as respostas ficam mais caras. Desligue o que não se usa e junte skills parecidas. Nada é apagado, e nada vale antes de <strong>Salvar</strong>.</p>

                    {pares.length > 0 && (
                        <div className="space-y-2">
                            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Skills parecidas</h4>
                            <ul className="space-y-1.5">
                                {pares.slice(0, 8).map((p) => (
                                    <li key={`${p.a}-${p.b}`} className="flex flex-wrap items-center gap-2 rounded-md bg-slate-50 px-2 py-1.5 text-sm dark:bg-slate-800/60">
                                        <span className="text-slate-900 dark:text-white">{nomeSkill(p.a)}</span>
                                        <span className="text-slate-500">e</span>
                                        <span className="text-slate-900 dark:text-white">{nomeSkill(p.b)}</span>
                                        <span className="text-xs text-slate-500 dark:text-slate-400">({Math.round(p.semelhanca * 100)}% das palavras em comum)</span>
                                        <Button size="sm" variant="outline" className="ml-auto gap-1" onClick={() => abrirJuntar([p.a, p.b])}><Combine className="h-3.5 w-3.5" aria-hidden /> Juntar</Button>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar itens">
                        {FILTROS.map(([id, nome]) => (
                            <Button key={id} size="sm" variant={filtro === id ? 'default' : 'outline'} aria-pressed={filtro === id} onClick={() => setFiltro(id)}>{nome}</Button>
                        ))}
                        <span className="flex-1" />
                        <Button size="sm" className="gap-1" disabled={marcadas.length < 2} onClick={() => abrirJuntar(marcadas)}><Combine className="h-3.5 w-3.5" aria-hidden /> Juntar {marcadas.length >= 2 ? `${marcadas.length} skills` : 'skills marcadas'}</Button>
                    </div>

                    {visiveis.length === 0 ? (
                        <p className="text-sm text-slate-600 dark:text-slate-300">{filtro === 'sugeridos' ? 'Nada a sugerir: todos os itens ligados já foram usados e com nota boa.' : 'Nenhum item.'}</p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="text-left text-xs uppercase text-slate-500 dark:text-slate-400">
                                    <tr>
                                        <th scope="col" className="w-8 p-1.5"><span className="sr-only">Marcar para juntar</span></th>
                                        <th scope="col" className="p-1.5">Item</th>
                                        <th scope="col" className="p-1.5 text-right">Usos</th>
                                        <th scope="col" className="p-1.5 text-right">Nota</th>
                                        <th scope="col" className="p-1.5">Usado por</th>
                                        <th scope="col" className="p-1.5">Ligado</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visiveis.map((l) => (
                                        <tr key={`${l.tipo}-${l.id}`} className="border-t border-slate-100 dark:border-slate-800">
                                            <td className="p-1.5">
                                                {l.tipo === 'skill' && l.ativo && (
                                                    <Checkbox aria-label={`Marcar ${l.nome} para juntar`} checked={marcadas.includes(l.id)}
                                                        onCheckedChange={(v) => setMarcadas(v === true ? [...marcadas, l.id] : marcadas.filter((x) => x !== l.id))} />
                                                )}
                                            </td>
                                            <td className="p-1.5">
                                                <span className="text-xs text-slate-500 dark:text-slate-400">{NOME_TIPO[l.tipo]}</span>{' '}
                                                <span className="font-medium text-slate-900 dark:text-white">{l.nome}</span>
                                                {l.sugestao && <span className={`ml-2 rounded px-1.5 py-0.5 text-xs font-medium ${SUGESTAO[l.sugestao].cls}`}>{SUGESTAO[l.sugestao].texto}</span>}
                                            </td>
                                            <td className="p-1.5 text-right tabular-nums">{l.usos}</td>
                                            <td className="p-1.5 text-right tabular-nums">{l.nota ?? '—'}</td>
                                            <td className="p-1.5 text-xs text-slate-600 dark:text-slate-300">{l.usado_por.join(', ') || '—'}</td>
                                            <td className="p-1.5">
                                                <Switch aria-label={`${l.ativo ? 'Desligar' : 'Ligar'} ${l.nome}`} checked={l.ativo} onCheckedChange={(v) => mudar(alternar(perso, l.tipo, l.id, v))} />
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                    <p className="text-xs text-slate-500 dark:text-slate-400">Usos e nota vêm das conversas do assistente (nota média do crítico, de 0 a 10). Só números: nenhum texto de conversa é guardado.</p>
                </div>
            )}

            <Dialog open={!!juntar} onOpenChange={(v) => !v && setJuntar(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Juntar {juntar?.ids.length} skills</DialogTitle>
                        <DialogDescription>A nova skill reúne as instruções em seções, soma as regras de checagem e os documentos de referência (até 3) e passa a valer onde as originais eram usadas. As originais ficam desligadas.</DialogDescription>
                    </DialogHeader>
                    {juntar && (
                        <div className="space-y-3">
                            <ul className="list-disc pl-5 text-sm text-slate-700 dark:text-slate-200">{juntar.ids.map((id) => <li key={id}>{nomeSkill(id)}</li>)}</ul>
                            <label className="block space-y-1 text-sm font-medium text-slate-900 dark:text-white">Nome da skill nova
                                <Input value={juntar.nome} maxLength={60} onChange={(e) => setJuntar({ ...juntar, nome: e.target.value })} />
                            </label>
                            <label className="block space-y-1 text-sm font-medium text-slate-900 dark:text-white">Quando usar
                                <Input value={juntar.descricao} maxLength={300} onChange={(e) => setJuntar({ ...juntar, descricao: e.target.value })} />
                            </label>
                        </div>
                    )}
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setJuntar(null)}>Cancelar</Button>
                        <Button onClick={confirmarJuntar} disabled={!juntar?.nome.trim()}>Juntar</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </section>
    );
}
