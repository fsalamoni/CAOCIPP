import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

/**
 * Configuração da TRIAGEM da consulta (docs/ANALISE_PRELIMINAR.md, seção 14), dentro da Análise preliminar.
 * Campo vazio = o padrão (que aparece para consulta). A assinatura é dado do órgão: o código não traz nome de pessoa.
 * O servidor confere tudo de novo (configApoioLimpa).
 */
export default function ConfigTriagem({ t, padrao, onChange }) {
    const [verModelo, setVerModelo] = useState(false);
    const set = (patch) => onChange({ ...t, ...patch });
    const lim = padrao.limites;
    const paginas = Math.round(Number(t.max_caracteres || 0) / 2000);
    return (
        <fieldset className="space-y-3 rounded-lg border p-4 dark:border-slate-800">
            <legend className="px-1 font-semibold text-slate-900 dark:text-slate-100">Triagem da consulta e devolução</legend>
            <div className="flex items-start justify-between gap-3">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                    Nas Consultas, o pedido começa pela triagem: o assistente lê os documentos inteiros (por partes, com a página de cada achado),
                    monta a cronologia, cruza as listas de nomes sem IA, aponta irregularidades e diz se é caso de devolver ou de atender.
                    No fim, quem pediu começa o parecer com a triagem como base ou, quando ela aponta devolução, gera a minuta de devolução no
                    modelo abaixo, sem IA.
                </p>
                <div className="flex shrink-0 items-center gap-2">
                    <Switch id="triagem-ligada" checked={t.ligada} onCheckedChange={(v) => set({ ligada: v })} />
                    <Label htmlFor="triagem-ligada">{t.ligada ? 'Ligada' : 'Desligada'}</Label>
                </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                    <Label htmlFor="triagem-max">Limite de leitura por triagem (caracteres)</Label>
                    <Input id="triagem-max" type="number" step="50000" min={lim.caracteres_min} max={lim.caracteres_max} value={t.max_caracteres} onChange={(e) => set({ max_caracteres: e.target.value })} />
                    <p className="text-xs text-slate-500 dark:text-slate-400">Cerca de {paginas.toLocaleString('pt-BR')} páginas. Passou disso, o relatório diz até onde leu.</p>
                </div>
                <div className="space-y-1">
                    <Label htmlFor="triagem-teto">Teto de custo por triagem (R$)</Label>
                    <Input id="triagem-teto" type="number" step="0.5" min={lim.teto_min} max={lim.teto_max} value={t.teto_brl} onChange={(e) => set({ teto_brl: e.target.value })} />
                    <p className="text-xs text-slate-500 dark:text-slate-400">A leitura para em 65% do teto; o resto fica para o relatório e o enquadramento.</p>
                </div>
            </div>

            <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="triagem-normas">Normas de referência do enquadramento</Label>
                    {t.normas && <Button type="button" size="sm" variant="ghost" className="h-7" onClick={() => set({ normas: '' })}>Voltar ao padrão</Button>}
                </div>
                <Textarea id="triagem-normas" rows={5} maxLength={lim.normas} value={t.normas} placeholder={padrao.normas} onChange={(e) => set({ normas: e.target.value })} />
                <p className="text-xs text-slate-500 dark:text-slate-400">Vazio = o padrão (o texto cinza). {t.normas.length} de {lim.normas} caracteres.</p>
            </div>

            <div className="space-y-1">
                <Label htmlFor="triagem-assinatura">Assinatura da devolução</Label>
                <Textarea id="triagem-assinatura" rows={3} maxLength={lim.assinatura} value={t.assinatura} onChange={(e) => set({ assinatura: e.target.value })}
                    placeholder={'Nome de quem assina\nCargo\nÓrgão'} />
                <p className="text-xs text-slate-500 dark:text-slate-400">Vai no lugar de {'{{assinatura}}'} no modelo. Vazio, a minuta sai com o lugar marcado para completar no editor.</p>
            </div>

            <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="triagem-modelo">Modelo da minuta de devolução</Label>
                    <div className="flex gap-1">
                        {!t.modelo_devolucao && <Button type="button" size="sm" variant="outline" className="h-7" onClick={() => set({ modelo_devolucao: padrao.modelo })}>Editar a partir do padrão</Button>}
                        {t.modelo_devolucao && <Button type="button" size="sm" variant="ghost" className="h-7" onClick={() => set({ modelo_devolucao: '' })}>Voltar ao padrão</Button>}
                    </div>
                </div>
                {t.modelo_devolucao ? (
                    <Textarea id="triagem-modelo" rows={14} maxLength={lim.modelo} className="font-mono text-xs" value={t.modelo_devolucao} onChange={(e) => set({ modelo_devolucao: e.target.value })} />
                ) : (
                    <div>
                        <Button type="button" variant="ghost" size="sm" className="h-8 px-2" aria-expanded={verModelo} onClick={() => setVerModelo(!verModelo)}>
                            <ChevronDown className={`mr-1 h-4 w-4 transition-transform ${verModelo ? 'rotate-180' : ''}`} aria-hidden />Ver o modelo padrão
                        </Button>
                        {verModelo && <pre id="triagem-modelo" className="mt-1 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-md border bg-slate-50 p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">{padrao.modelo}</pre>}
                    </div>
                )}
                {(() => {
                    const fora = [...new Set([...String(t.modelo_devolucao || '').matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)].map((m) => m[1]).filter((k) => !(k in padrao.campos)))];
                    return fora.length > 0 && <p role="alert" className="text-sm text-amber-800 dark:text-amber-200">O SIGO não preenche {fora.map((k) => `{{${k}}}`).join(', ')}: corrija o nome do campo ou escreva o texto direto. Assim o modelo não é salvo.</p>;
                })()}
                <p className="text-xs text-slate-500 dark:text-slate-400">
                    Campos que o SIGO preenche: {Object.entries(padrao.campos).map(([k, v]) => `{{${k}}} (${v})`).join('; ')}. O texto é preenchido sem IA; o que faltar sai entre colchetes.
                </p>
            </div>
        </fieldset>
    );
}
