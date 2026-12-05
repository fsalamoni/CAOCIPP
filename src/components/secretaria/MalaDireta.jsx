import React, { useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Download, FilePlus2, FileSpreadsheet, Loader2, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { baixarResposta, secConfig, secDocumento, secMalaDireta, secProcesso } from '@/services/secretariaService';
import { parseSpreadsheetFile } from '@/lib/spreadsheet';
import { valoresDoProcesso } from '@/lib/camposProcesso';
import { unidadeComOrgao } from '@/lib/orgaos';
import { MAX_LINHAS, linhasDaPlanilha, numeroDaLinha, resumo, valoresDaLinha } from '@/lib/malaDireta';

const sel = 'h-9 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 text-sm';

/**
 * Mala direta (docs/PROCESSO_ELETRONICO.md, "Mala direta"): um modelo e uma lista (planilha ou processos marcados)
 * viram um documento por linha, sem IA. Baixa tudo em Word (ZIP) ou cria a minuta dentro de cada processo, pelo
 * mesmo ato de quem redige um a um (`criarMinuta`, que confere a posse).
 */
export default function MalaDireta({ orgId, estado, aberto, onFechar, processos = null }) {
    const qc = useQueryClient();
    const arquivo = useRef(null);
    const [modeloId, setModeloId] = useState('');
    const [planilha, setPlanilha] = useState(null); // { nome, linhas }
    const [ocupado, setOcupado] = useState('');
    const [erro, setErro] = useState('');
    const [conf, setConf] = useState(null); // { campos, exemplo, formato, linhas: [{ valores, processo, arquivo, faltam }] }
    const [feito, setFeito] = useState(null); // { resultados: [{ rotulo, ok, erro }] }
    const modelos = useMemo(() => (estado.modelos || []).filter((m) => m.ativo !== false), [estado.modelos]);
    const modelo = modelos.find((m) => m.id === modeloId);
    const deProcessos = Array.isArray(processos) && processos.length > 0;
    const nomeUnidade = (id) => unidadeComOrgao(estado, id, id);

    const limpar = () => { setConf(null); setFeito(null); setErro(''); };
    const fechar = () => { if (ocupado) return; limpar(); setPlanilha(null); setModeloId(''); onFechar(); };

    const escolherPlanilha = async (file) => {
        if (!file) return;
        limpar();
        try {
            const linhas = linhasDaPlanilha(await parseSpreadsheetFile(file));
            if (!linhas.length) throw new Error('A planilha não tem linhas preenchidas abaixo dos nomes das colunas.');
            if (linhas.length > MAX_LINHAS) throw new Error(`A planilha tem ${linhas.length} linhas; o limite é ${MAX_LINHAS} por vez. Divida a planilha.`);
            setPlanilha({ nome: file.name, linhas });
        } catch (e) { setPlanilha(null); setErro(e?.message || 'Não foi possível ler a planilha'); }
    };

    /** Junta os dados de cada processo aos da planilha e confere tudo contra o modelo, sem gerar nada. */
    const conferir = async () => {
        limpar();
        try {
            // Processos marcados entram como uma planilha só com o número: o servidor diz quais a pessoa vê e pode redigir.
            const fonte = deProcessos ? processos.slice(0, MAX_LINHAS).map((p) => ({ numero: p.numero })) : planilha.linhas;
            const numeros = [...new Set(fonte.map(numeroDaLinha).filter(Boolean))];
            setOcupado('Procurando os processos…');
            const achados = numeros.length ? (await secMalaDireta(orgId, 'processos', { numeros })).processos : [];
            const por = Object.fromEntries(achados.map((a) => [a.numero, a]));
            const base = fonte.map((linha) => {
                const n = numeroDaLinha(linha);
                return { linha, processo: n ? (por[n]?.id ? por[n] : { numero: n, id: null }) : null };
            });
            // Valem para toda linha, com ou sem processo: órgão, quem gera e a data de hoje.
            const hoje = new Date();
            const gerais = {
                orgao: estado.orgao || '', usuario: (estado.membros || []).find((m) => m.uid === estado.uid)?.nome || '',
                data: hoje.toLocaleDateString('pt-BR'), data_extenso: hoje.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }),
            };
            const linhas = [];
            for (let i = 0; i < base.length; i++) {
                const b = base[i];
                let doProcesso = null;
                if (b.processo?.id) {
                    setOcupado(`Lendo os dados do processo ${b.processo.numero} (${i + 1} de ${base.length})…`);
                    try {
                        const r = await secProcesso(orgId, 'obter', { id: b.processo.id });
                        doProcesso = valoresDoProcesso(r.processo, r.informacoes || [], estado, nomeUnidade);
                    } catch (e) { b.processo = { ...b.processo, id: null, erro: e?.message || 'Não foi possível abrir o processo' }; }
                }
                linhas.push({ valores: valoresDaLinha({ ...gerais, ...doProcesso }, b.linha), processo: b.processo });
            }
            setOcupado('Conferindo com o modelo…');
            const r = await secMalaDireta(orgId, 'previa', { modelo_id: modeloId, linhas: linhas.map((l) => l.valores) });
            setConf({ campos: r.campos, exemplo: r.exemplo, formato: r.modelo.formato, linhas: linhas.map((l, i) => ({ ...l, ...r.linhas[i] })) });
        } catch (e) { setErro(e?.message || 'Não foi possível conferir'); } finally { setOcupado(''); }
    };

    const baixar = async () => {
        setOcupado(`Gerando ${conf.linhas.length} documento(s) em Word…`); setErro('');
        try {
            baixarResposta(await secMalaDireta(orgId, 'gerar', { modelo_id: modeloId, linhas: conf.linhas.map((l) => l.valores), unidade_id: (estado.minhasUnidades || [])[0] || undefined }));
            toast.success(`${conf.linhas.length} documento(s) gerado(s)`);
        } catch (e) { setErro(e?.message || 'Não foi possível gerar os documentos'); } finally { setOcupado(''); }
    };

    const criarMinutas = async () => {
        const alvos = conf.linhas.filter((l) => l.processo?.id && l.processo.posse);
        setErro('');
        const resultados = [];
        try {
            setOcupado('Abrindo o modelo…');
            const m = await secConfig(orgId, 'obterModelo', { id: modeloId });
            const { preencherCampos } = await import('@/components/secretaria/EditorDocumento');
            for (let i = 0; i < alvos.length; i++) {
                const l = alvos[i];
                setOcupado(`Criando a minuta no processo ${l.processo.numero} (${i + 1} de ${alvos.length})…`);
                try {
                    await secDocumento(orgId, l.processo.id, 'criarMinuta', { titulo: m.nome, tipo: m.tipo_documento || 'Documento', conteudo: preencherCampos(m.conteudo, l.valores), modelo_id: modeloId });
                    resultados.push({ rotulo: l.processo.numero, ok: true });
                } catch (e) { resultados.push({ rotulo: l.processo.numero, ok: false, erro: e?.message || 'Não foi possível' }); }
            }
            setFeito({ resultados });
            qc.invalidateQueries({ queryKey: ['sec-processos', orgId] });
            qc.invalidateQueries({ queryKey: ['sec-processo', orgId] });
        } catch (e) { setErro(e?.message || 'Não foi possível criar as minutas'); } finally { setOcupado(''); }
    };

    const r = conf ? resumo(conf.linhas) : null;
    const semPosse = conf ? conf.linhas.filter((l) => l.processo && !(l.processo.id && l.processo.posse)) : [];
    const pronto = !!modeloId && (deProcessos || !!planilha);

    return (
        <Dialog open={aberto} onOpenChange={(v) => { if (!v) fechar(); }}>
            <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto" data-mala-direta>
                <DialogHeader>
                    <DialogTitle>Mala direta: vários documentos de um modelo</DialogTitle>
                    <DialogDescription>
                        Escolha um modelo e uma lista. Cada linha da lista vira um documento, com os campos do modelo ({'{{campo}}'}) preenchidos pela coluna de mesmo nome. Sem IA e sem custo.
                    </DialogDescription>
                </DialogHeader>

                {!feito && (
                    <div className="space-y-4 text-sm">
                        <label className="block space-y-1"><span className="font-medium">1. Modelo</span>
                            <select id="mala-modelo" className={sel} value={modeloId} disabled={!!ocupado} onChange={(e) => { setModeloId(e.target.value); limpar(); }}>
                                <option value="">Escolha o modelo</option>
                                {modelos.map((m) => <option key={m.id} value={m.id}>{m.nome}{m.formato !== 'editor' ? ' (arquivo)' : ''}</option>)}
                            </select>
                            {!modelos.length && <span className="block text-xs text-amber-800 dark:text-amber-200">O órgão ainda não tem modelo ativo. Quem configura o Processo Eletrônico cria modelos em Painel Administrativo › Processo Eletrônico › Modelos.</span>}
                            {modelo && modelo.formato !== 'editor' && <span className="block text-xs text-slate-600 dark:text-slate-400">Modelo guardado como arquivo: só o Word (.docx) é preenchido, e só para baixar; a minuta dentro do processo pede modelo do editor.</span>}
                        </label>

                        <div className="space-y-1">
                            <span className="font-medium">2. Lista</span>
                            {deProcessos ? (
                                <p className="rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2">
                                    {processos.length} {processos.length === 1 ? 'processo marcado' : 'processos marcados'} na lista: cada um vira um documento, com os dados do próprio processo (número, assunto, partes, campos).
                                    {processos.length > MAX_LINHAS && <span className="block text-amber-800 dark:text-amber-200">Entram os {MAX_LINHAS} primeiros; o limite é {MAX_LINHAS} por vez.</span>}
                                </p>
                            ) : (
                                <>
                                    <input ref={arquivo} id="mala-planilha" type="file" accept=".xlsx,.xls,.ods,.csv" className="sr-only" onChange={(e) => { escolherPlanilha(e.target.files?.[0]); e.target.value = ''; }} />
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Button type="button" variant="outline" className="gap-2" disabled={!!ocupado} onClick={() => arquivo.current?.click()}><FileSpreadsheet className="w-4 h-4" aria-hidden /> {planilha ? 'Trocar a planilha' : 'Escolher a planilha'}</Button>
                                        {planilha && <span data-mala-planilha>{planilha.nome}: {planilha.linhas.length} {planilha.linhas.length === 1 ? 'linha' : 'linhas'}</span>}
                                    </div>
                                    <p className="text-xs text-slate-600 dark:text-slate-400">
                                        Excel, LibreOffice ou CSV, até {MAX_LINHAS} linhas. A primeira linha tem os nomes das colunas: a coluna &quot;Nome do servidor&quot; preenche o campo {'{{nome_do_servidor}}'}.
                                        Com uma coluna &quot;Número&quot; (ou &quot;Processo&quot;) com o número do processo, a linha também recebe os dados do processo e a minuta pode ser criada dentro dele. A coluna &quot;Arquivo&quot; dá o nome de cada documento.
                                    </p>
                                </>
                            )}
                        </div>

                        {erro && <p role="alert" className="rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-red-900 dark:text-red-100">{erro}</p>}
                        {ocupado && <p role="status" aria-live="polite" className="flex items-center gap-2 text-slate-700 dark:text-slate-200"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> {ocupado}</p>}

                        {conf && r && (
                            <div className="space-y-3" data-mala-conferencia>
                                <p className="font-medium">3. Conferência: {r.total} {r.total === 1 ? 'documento' : 'documentos'}, {r.completas} com todos os campos{r.com_processo ? `, ${r.com_processo} com processo` : ''}.</p>
                                {conf.campos && (
                                    <p className="text-xs text-slate-600 dark:text-slate-400">
                                        Campos do modelo: {conf.campos.length ? conf.campos.map((c) => `{{${c}}}`).join(', ') : 'nenhum (todos os documentos sairão iguais)'}.
                                        {' '}Campo sem valor fica no texto como está, para preencher à mão.
                                    </p>
                                )}
                                {conf.formato === 'docx' && <p className="text-xs text-slate-600 dark:text-slate-400">Modelo em Word: os campos são trocados dentro do arquivo ao gerar; aqui não dá para dizer quais faltam.</p>}
                                <div className="max-h-56 overflow-auto rounded-md border border-slate-200 dark:border-slate-700">
                                    <table className="w-full text-left text-xs">
                                        <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800"><tr><th className="px-2 py-1.5">Documento</th><th className="px-2 py-1.5">Processo</th><th className="px-2 py-1.5">Campos</th></tr></thead>
                                        <tbody>
                                            {conf.linhas.map((l, i) => (
                                                <tr key={i} className="border-t border-slate-100 dark:border-slate-800 align-top">
                                                    <td className="px-2 py-1.5">{l.arquivo}</td>
                                                    <td className="px-2 py-1.5">
                                                        {!l.processo ? <span className="text-slate-500 dark:text-slate-400">sem processo</span>
                                                            : l.processo.id ? <>{l.processo.numero}{!l.processo.posse && <span className="block text-amber-800 dark:text-amber-200">não está com a sua unidade</span>}</>
                                                                : <span className="text-amber-800 dark:text-amber-200">{l.processo.numero}: {l.processo.erro || 'não encontrado'}</span>}
                                                    </td>
                                                    <td className="px-2 py-1.5">{(l.faltam || []).length ? <span className="text-amber-800 dark:text-amber-200">faltam: {l.faltam.join(', ')}</span> : 'completo'}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                                {conf.exemplo && (
                                    <details className="rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2">
                                        <summary className="cursor-pointer font-medium">Ver o começo do primeiro documento</summary>
                                        <p className="mt-2 whitespace-pre-wrap text-slate-700 dark:text-slate-200" data-mala-exemplo>{conf.exemplo}</p>
                                    </details>
                                )}
                                {semPosse.length > 0 && conf.formato === 'editor' && (
                                    <p className="text-xs text-slate-600 dark:text-slate-400">A minuta só é criada em processo que está com uma unidade em que você está lotado; os demais ficam só no arquivo para baixar.</p>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {feito && (
                    <div className="space-y-2 text-sm" role="status" aria-live="polite" data-mala-feito>
                        <p className="flex items-center gap-2 font-medium">
                            {feito.resultados.some((x) => !x.ok) ? <TriangleAlert className="w-4 h-4 text-amber-600" aria-hidden /> : <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden />}
                            {feito.resultados.filter((x) => x.ok).length} de {feito.resultados.length} minutas criadas.
                        </p>
                        <ul className="max-h-56 overflow-y-auto space-y-1">
                            {feito.resultados.map((x, i) => <li key={i}><span className="font-mono text-xs">{x.rotulo}</span>: {x.ok ? 'minuta criada' : x.erro}</li>)}
                        </ul>
                        <p className="text-xs text-slate-600 dark:text-slate-400">Cada minuta está na aba Documentos do seu processo, para revisar, assinar e juntar. Para desfazer, exclua a minuta no processo.</p>
                    </div>
                )}

                <DialogFooter className="gap-2">
                    <Button variant="outline" onClick={fechar} disabled={!!ocupado}>{feito ? 'Fechar' : 'Cancelar'}</Button>
                    {!feito && !conf && <Button onClick={conferir} disabled={!pronto || !!ocupado}>Conferir</Button>}
                    {!feito && conf && (
                        <>
                            {conf.formato === 'editor' && r.com_posse > 0 && (
                                <Button variant="outline" className="gap-2" onClick={criarMinutas} disabled={!!ocupado}><FilePlus2 className="w-4 h-4" aria-hidden /> Criar minuta em {r.com_posse} {r.com_posse === 1 ? 'processo' : 'processos'}</Button>
                            )}
                            <Button className="gap-2" onClick={baixar} disabled={!!ocupado}><Download className="w-4 h-4" aria-hidden /> Baixar {r.total} em Word (ZIP)</Button>
                        </>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
