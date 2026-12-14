import React, { useState } from 'react';
import { ChevronDown, Download, Loader2, RotateCcw, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { labApoio } from '@/services/laboratorioService';
import { baixarResposta } from '@/services/secretariaService';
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
export default function ConfigTriagem({ t, padrao, onChange, orgId, modeloDocx }) {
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
                    No fim, quem pediu começa o parecer com a triagem como base ou, quando ela aponta devolução, gera o despacho de devolução no
                    modelo em Word abaixo, sem IA.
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
                <p className="text-xs text-slate-500 dark:text-slate-400">Uma linha para o nome (sai em negrito), outra para o cargo e outra para o órgão. Vai no lugar de {'{{assinatura}}'} no modelo. Vazio, o despacho sai com o lugar marcado para completar.</p>
            </div>

            <ModeloWord orgId={orgId} inicial={modeloDocx} padrao={padrao} />
        </fieldset>
    );
}

const lerBase64 = (arquivo) => new Promise((ok, falha) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1] || '');
    r.onerror = () => falha(new Error('Não foi possível ler o arquivo.'));
    r.readAsDataURL(arquivo);
});

/**
 * Modelo em Word do despacho de devolução (14/12/2026). O despacho sai deste arquivo, só com os {{campos}} preenchidos:
 * página, cabeçalho, rodapé, estilos, recuos e citações ficam os do órgão. Grava na hora (não depende de "Salvar").
 */
function ModeloWord({ orgId, inicial, padrao }) {
    const [meta, setMeta] = useState(inicial || null);
    const [ocupado, setOcupado] = useState('');
    const [verTexto, setVerTexto] = useState(false);
    const agir = async (nome, fn) => {
        setOcupado(nome);
        try { await fn(); } catch (e) { toast.error(e?.message || 'Não foi possível concluir.'); } finally { setOcupado(''); }
    };
    const baixar = () => agir('baixar', async () => baixarResposta(await labApoio(orgId, 'config_modelo_devolucao', { op: 'baixar' })));
    const enviar = (arquivo) => agir('enviar', async () => {
        if (!/\.docx$/i.test(arquivo.name)) throw new Error('Envie o modelo em Word (.docx).');
        if (arquivo.size > 5 * 1024 * 1024) throw new Error('Modelo acima de 5 MB.');
        const r = await labApoio(orgId, 'config_modelo_devolucao', { op: 'salvar', nome: arquivo.name, base64: await lerBase64(arquivo) });
        setMeta(r.modelo_devolucao_docx);
        toast.success('Modelo do despacho atualizado.');
    });
    const remover = () => agir('remover', async () => {
        await labApoio(orgId, 'config_modelo_devolucao', { op: 'remover' });
        setMeta(null);
        toast.success('O despacho volta a sair do modelo padrão.');
    });
    return (
        <div className="space-y-2 rounded-md border border-slate-200 p-3 dark:border-slate-700">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Modelo do despacho de devolução (Word)</p>
            <p className="text-sm text-slate-600 dark:text-slate-300">
                {meta
                    ? <>Em uso: <span className="font-medium">{meta.nome}</span>, enviado por {meta.por_nome}{meta.em ? ` em ${new Date(meta.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}.</>
                    : <>Em uso: o modelo padrão do SIGO (Informação técnico-jurídica de devolução do CAOCIPP, com o cabeçalho do MPRS).</>}
                {' '}O despacho sai deste arquivo, só com os campos preenchidos: página, cabeçalho, rodapé, fonte, recuos, citações e negritos continuam os dele.
            </p>
            <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" disabled={!!ocupado} onClick={baixar}>
                    {ocupado === 'baixar' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden /> : <Download className="mr-1 h-4 w-4" aria-hidden />}Baixar o modelo em uso
                </Button>
                <Button type="button" size="sm" variant="outline" disabled={!!ocupado} asChild>
                    <label className="cursor-pointer">
                        {ocupado === 'enviar' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden /> : <Upload className="mr-1 h-4 w-4" aria-hidden />}Enviar outro modelo (.docx)
                        <input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="sr-only"
                            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) enviar(f); }} />
                    </label>
                </Button>
                {meta && (
                    <Button type="button" size="sm" variant="ghost" disabled={!!ocupado} onClick={remover}>
                        {ocupado === 'remover' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden /> : <RotateCcw className="mr-1 h-4 w-4" aria-hidden />}Voltar ao padrão
                    </Button>
                )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
                Para fazer o seu: baixe o modelo em uso, ajuste no Word e envie. Escreva os lugares a preencher entre chaves duplas:
                {' '}{Object.entries(padrao.campos).map(([k, v]) => `{{${k}}} (${v})`).join('; ')}.
                {' '}Campo sozinho no parágrafo e com várias linhas (o pedido, a assinatura) vira um parágrafo por linha, com a mesma formatação. O que faltar sai entre colchetes.
            </p>
            <Button type="button" variant="ghost" size="sm" className="h-8 px-2" aria-expanded={verTexto} onClick={() => setVerTexto(!verTexto)}>
                <ChevronDown className={`mr-1 h-4 w-4 transition-transform ${verTexto ? 'rotate-180' : ''}`} aria-hidden />Ver o texto do modelo padrão
            </Button>
            {verTexto && <pre className="mt-1 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-md border bg-slate-50 p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">{padrao.modelo}</pre>}
        </div>
    );
}
