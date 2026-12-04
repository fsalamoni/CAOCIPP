import React from 'react';
import { Button } from '@/components/ui/button';

const ROT = 'block text-sm font-medium text-slate-800 dark:text-slate-100';
const CAIXA_TEXTO = 'max-h-64 overflow-y-auto whitespace-pre-wrap rounded border border-slate-200 bg-white p-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';

/**
 * G3: proposta do engenheiro de prompts — diagnóstico, o que mudou, evidências usadas e o texto antes e depois.
 * Nada é aplicado aqui: "Usar este texto" só preenche o formulário, que vale depois de Salvar.
 */
export default function PropostaInstrucoes({ proposta, antes, usar, descartar, mostrarModeloSaida = false }) {
    return (
        <div role="region" aria-label="Proposta da IA" className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-800 dark:bg-indigo-950/40">
            <p className={ROT}>Proposta da IA{proposta.modelo ? ` (${proposta.modelo})` : ''}</p>
            {proposta.diagnostico?.length > 0 && (
                <div>
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Diagnóstico do texto atual</p>
                    <ul className="ml-4 list-disc text-sm text-slate-700 dark:text-slate-200" data-proposta="diagnostico">{proposta.diagnostico.map((x, i) => <li key={i}>{x}</li>)}</ul>
                </div>
            )}
            {proposta.mudancas?.length > 0 && (
                <div>
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">O que mudou</p>
                    <ul className="ml-4 list-disc text-sm text-slate-700 dark:text-slate-200">{proposta.mudancas.map((x, i) => <li key={i}>{x}</li>)}</ul>
                </div>
            )}
            <details className="text-xs text-slate-600 dark:text-slate-300">
                <summary className="cursor-pointer">Evidências usadas</summary>
                <p className="mt-1 whitespace-pre-wrap" data-proposta="evidencias">{proposta.evidencias || 'Nenhuma ainda: o item não foi usado em respostas nem em casos de teste com nota abaixo da mínima. A proposta seguiu só a lista de conferência.'}</p>
            </details>
            <div className="grid gap-2 lg:grid-cols-2">
                <div><p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Antes</p><pre className={CAIXA_TEXTO}>{antes || '(vazio)'}</pre></div>
                <div><p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Depois</p><pre className={CAIXA_TEXTO} data-proposta="depois">{proposta.instrucoes}</pre></div>
            </div>
            {mostrarModeloSaida && proposta.modelo_saida && <p className="text-xs text-slate-600 dark:text-slate-300">Modelo de saída proposto: {proposta.modelo_saida}</p>}
            <div className="flex gap-2">
                <Button id="perso-proposta-usar" type="button" size="sm" onClick={usar}>Usar este texto</Button>
                <Button type="button" size="sm" variant="outline" onClick={descartar}>Descartar</Button>
            </div>
        </div>
    );
}
