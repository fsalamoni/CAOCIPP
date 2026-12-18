import React, { useRef, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
    Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
    Upload, FileSpreadsheet, Loader2, CheckCircle2, AlertTriangle, XCircle,
    RefreshCw, Info, ShieldCheck, ArrowRight, RotateCcw, ArrowUpCircle,
    CalendarClock, History, Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { logger } from '@/utils/logger';
import { previewJurisImport, commitJurisImport } from '@/services/jurimetriaService';
import {
    prepareImportPayload, JURIMETRIA_ACCEPTED_EXTENSIONS, supportsDocx, rowsToBase64Json,
} from '@/lib/jurimetriaFile';
import JurimetriaEprocBusca from './JurimetriaEprocBusca';
import JurimetriaFechamento from './JurimetriaFechamento';
import {
    SITUACOES_SELECIONAVEIS, selecaoInicial, estaMarcada, quantasMarcadas, alternarLinha, marcarTodas,
    selecaoParaEnvio, SITUACOES_DECIDIVEIS, decisaoInicial, quantasEmAmbas,
} from '@/lib/jurimetriaSelecao';
import { JURIMETRIA_IMPORT_DECISOES, realizacaoMeta } from '@/constants/jurimetria';
import { formatDateBR, formatNumber } from '@/lib/jurimetriaEngine';

const STATUS_META = {
    novo: {
        label: 'Novos', icon: CheckCircle2, tone: 'text-emerald-600 dark:text-emerald-400',
        card: 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30',
        hint: 'Entram na base do órgão se marcados.',
    },
    sem_mudanca: {
        label: 'Sem mudança', icon: RefreshCw, tone: 'text-slate-500 dark:text-slate-400',
        card: 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30',
        hint: 'Já estão na base, idênticos. Nada será feito.',
    },
    atualizacao: {
        label: 'Atualizações', icon: ArrowUpCircle, tone: 'text-sky-600 dark:text-sky-400',
        card: 'border-sky-200 dark:border-sky-900 bg-sky-50/60 dark:bg-sky-950/30',
        hint: 'Já estão na base e a planilha traz dados que faltavam. Serão completados.',
    },
    conflito: {
        label: 'Conflitos', icon: AlertTriangle, tone: 'text-amber-600 dark:text-amber-400',
        card: 'border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/30',
        hint: 'Já estão na base, com a mesma data e dados diferentes. Escolha substituir ou manter.',
    },
    mais_recente: {
        label: 'Data mais recente', icon: CalendarClock, tone: 'text-indigo-600 dark:text-indigo-400',
        card: 'border-indigo-200 dark:border-indigo-900 bg-indigo-50/60 dark:bg-indigo-950/30',
        hint: 'A planilha traz data mais nova que a gravada. Escolha substituir ou manter.',
    },
    mais_antiga: {
        label: 'Data mais antiga', icon: CalendarClock, tone: 'text-orange-600 dark:text-orange-400',
        card: 'border-orange-200 dark:border-orange-900 bg-orange-50/60 dark:bg-orange-950/30',
        hint: 'A planilha traz data mais antiga que a gravada. Escolha substituir ou manter.',
    },
    historico: {
        label: 'Fatos anteriores', icon: History, tone: 'text-violet-600 dark:text-violet-400',
        card: 'border-violet-200 dark:border-violet-900 bg-violet-50/60 dark:bg-violet-950/30',
        hint: 'O processo se repete no arquivo com data mais antiga: entra no histórico de datas.',
    },
    outro_reu: {
        label: 'Outros réus', icon: Users, tone: 'text-sky-600 dark:text-sky-400',
        card: 'border-sky-200 dark:border-sky-900 bg-sky-50/60 dark:bg-sky-950/30',
        hint: 'Outra linha do mesmo júri (mesmo processo e data): o resultado vira o de mais um réu.',
    },
    invalido: {
        label: 'Inválidos', icon: XCircle, tone: 'text-rose-600 dark:text-rose-400',
        card: 'border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/30',
        hint: 'Não podem ser importados. Corrija na planilha.',
    },
};


const FIELD_LABELS = {
    data_juri: 'Data do júri',
    comarca: 'Comarca',
    tipo: 'Matéria / Tipo',
    resultado: 'Espécie',
    promotor: 'Promotor(a)',
    horario: 'Horário',
    vara: 'Vara',
    observacoes: 'Observações',
    realizacao: 'Realização',
    reus: 'Nº de réus',
    resultados_reus: 'Resultado por réu',
    reus_nomes: 'Identificação dos réus',
};

/**
 * Importação de planilhas de júris, em duas etapas:
 *   1) Análise — o arquivo é lido e classificado SEM gravar nada;
 *   2) Confirmação — só então os registros aprovados entram na base.
 *
 * A importação é idempotente: reimportar o mesmo arquivo não duplica nada.
 */
export default function JurimetriaImport({ organization, settings, onImported }) {
    const inputRef = useRef(null);
    const [file, setFile] = useState(null);
    const [payload, setPayload] = useState(null);
    // Decisão em bloco quando a planilha diverge do gravado (a última planilha
    // prevalece por padrão); `manter` guarda as exceções linha a linha.
    const [decisao, setDecisao] = useState(settings?.importDecisao === 'manter' ? 'manter' : 'substituir');
    const [manter, setManter] = useState(null);
    const [report, setReport] = useState(null);
    const [analyzing, setAnalyzing] = useState(false);
    const [committing, setCommitting] = useState(false);
    const [result, setResult] = useState(null);
    // O que a pessoa marcou para entrar (ver lib/jurimetriaSelecao).
    const [selecao, setSelecao] = useState(null);

    const reset = () => {
        setFile(null);
        setPayload(null);
        setReport(null);
        setResult(null);
        setSelecao(null);
        setManter(null);
        if (inputRef.current) inputRef.current.value = '';
    };

    const handleFile = async (event) => {
        const selected = event.target.files?.[0];
        if (!selected) return;
        await analisar(selected, () => prepareImportPayload(selected));
    };

    // Linhas trazidas da pauta do eproc entram pelo MESMO caminho de uma
    // planilha: prévia, conferência e só então a gravação.
    const handleEproc = async ({ linhas, fileName }) => {
        if (inputRef.current) inputRef.current.value = '';
        await analisar({ name: fileName, eproc: true }, async () => ({
            fileData: rowsToBase64Json(linhas),
            fileName,
        }));
    };

    // Resultados lidos no eproc logado (fechamento do mês): mesmo caminho. A
    // decisão parte de "substituir", porque a realização Pendente da mesma
    // data é trocada pela lida; as linhas vêm marcadas (a pessoa já conferiu).
    const handleFechamento = async ({ linhas, fileName }) => {
        if (inputRef.current) inputRef.current.value = '';
        await analisar({ name: fileName, fechamento: true }, async () => ({
            fileData: rowsToBase64Json(linhas),
            fileName,
        }));
    };

    const analisar = async (origem, preparar) => {
        setFile(origem);
        setReport(null);
        setResult(null);
        setAnalyzing(true);

        try {
            const prepared = await preparar();
            setPayload(prepared);

            const response = await previewJurisImport({
                organizationId: organization.id,
                fileData: prepared.fileData,
                fileName: prepared.fileName,
            });
            setReport(response);
            // Da busca no eproc nada vem marcado: "Pendente" tanto é júri que
            // ainda vai ocorrer quanto dado à espera de atualização, então quem
            // decide o que entra é a pessoa. Planilha: tudo marcado, como antes.
            setSelecao(selecaoInicial({ marcarTudo: !origem.eproc }));
            // Substituir ou manter: o padrão do órgão (o fechamento sempre
            // substitui), com as exceções da coluna "Substituir" da planilha.
            const padrao = origem.fechamento ? 'substituir' : (response?.decisaoPadrao || decisao);
            setDecisao(padrao);
            setManter(decisaoInicial({ padrao, planilha: response?.decisoesPlanilha }));

            if ((response?.total || 0) === 0) {
                toast.warning('O arquivo não tem nenhuma linha de dados.');
            } else {
                toast.success(`Arquivo analisado: ${response.total} linha(s) lida(s).`);
            }
        } catch (error) {
            logger.error('[jurimetria] falha ao analisar arquivo:', error);
            toast.error(error?.message || 'Não foi possível ler o arquivo.');
            reset();
        } finally {
            setAnalyzing(false);
        }
    };

    // Decisão em bloco: vale para todas as linhas que divergem do gravado.
    const decidirEmBloco = (valor) => {
        setDecisao(valor);
        setManter((atual) => marcarTodas(atual || {}, null, valor === 'manter', SITUACOES_DECIDIVEIS));
    };

    const handleCommit = async () => {
        if (!payload || !report) return;
        setCommitting(true);
        try {
            const response = await commitJurisImport({
                organizationId: organization.id,
                fileData: payload.fileData,
                fileName: payload.fileName,
                selecao: selecaoParaEnvio(selecao),
                manter: selecaoParaEnvio(manter, SITUACOES_DECIDIVEIS),
            });
            setResult(response);
            toast.success(
                `Importação concluída: ${response.created || 0} novo(s)`
                + (response.enriched ? `, ${response.enriched} complementado(s)` : '')
                + (response.updated ? `, ${response.updated} atualizado(s)` : '') + '.'
            );
            if (onImported) onImported();
        } catch (error) {
            logger.error('[jurimetria] falha ao importar:', error);
            toast.error(error?.message || 'Não foi possível concluir a importação.');
        } finally {
            setCommitting(false);
        }
    };

    const counts = report?.counts || {};
    // Enriquecer é ganho puro (preenche o que estava vazio) e acontece com
    // qualquer decisão. Só entra o que está marcado; nas linhas que divergem
    // do gravado (conflito, data mais recente ou mais antiga), a planilha
    // substitui, salvo as marcadas para manter. O estado substituído vai ao
    // histórico do júri.
    const mantidas = Object.fromEntries(
        SITUACOES_DECIDIVEIS.map((s) => [s, quantasMarcadas(manter, s, counts[s] || 0)])
    );
    const toggleManter = (status, row) => setManter((atual) => alternarLinha(atual, status, row));
    const manterTodas = (status, valor) => setManter((atual) => marcarTodas(atual, status, valor, SITUACOES_DECIDIVEIS));
    const marcadas = Object.fromEntries(
        SITUACOES_SELECIONAVEIS.map((s) => [s, quantasMarcadas(selecao, s, counts[s] || 0)])
    );
    const seraoGravados = SITUACOES_SELECIONAVEIS.reduce((soma, s) => soma + marcadas[s], 0);
    const selecionaveis = SITUACOES_SELECIONAVEIS.reduce((soma, s) => soma + (counts[s] || 0), 0);
    const toggleLinha = (status, row) => setSelecao((atual) => alternarLinha(atual, status, row));
    const toggleTodas = (status, valor) => setSelecao((atual) => marcarTodas(atual, status, valor));
    const busy = analyzing || committing;

    // Onde abre a conferência: logo abaixo de quem trouxe os júris (arquivo, busca no eproc ou fim do mês).
    const origem = file?.eproc ? 'eproc' : file?.fechamento ? 'fechamento' : file ? 'arquivo' : null;
    const resultadoDaOrigem = (analyzing || report) && (
        <div className="space-y-4 border-l-2 border-indigo-200 dark:border-indigo-900 pl-3 sm:pl-5">
            {analyzing && (
                <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-700 p-4">
                    <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Analisando — nada foi gravado ainda...
                    </div>
                    <Progress value={66} className="h-1.5" />
                </div>
            )}

                {/* Relatório da análise */}
                {report && !result && (
                    <>
                        <Card className="border-slate-200 dark:border-slate-700">
                            <CardHeader className="pb-3">
                                <CardTitle className="text-base flex items-center gap-2">
                                    <FileSpreadsheet className="w-4 h-4 text-slate-400" />
                                    Conferir o que será importado
                                </CardTitle>
                                <CardDescription>
                                    {file?.name} — {formatNumber(report.total)} linha(s) lida(s)
                                    {payload?.rowsPreview ? ' (extraídas das tabelas do documento)' : ''}.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                                    {Object.entries(STATUS_META).map(([key, meta]) => {
                                        const Icon = meta.icon;
                                        return (
                                            <div key={key} className={`rounded-xl border p-3 ${meta.card}`}>
                                                <div className="flex items-center gap-2">
                                                    <Icon className={`w-4 h-4 ${meta.tone}`} />
                                                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                                                        {meta.label}
                                                    </span>
                                                </div>
                                                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                                                    {formatNumber(counts[key] || 0)}
                                                </p>
                                                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                                                    {meta.hint}
                                                </p>
                                            </div>
                                        );
                                    })}
                                </div>

                                {report.unmappedHeaders?.length > 0 && (
                                    <Alert>
                                        <Info className="w-4 h-4" />
                                        <AlertDescription className="text-xs">
                                            Colunas da planilha que não foram reconhecidas e serão ignoradas:{' '}
                                            <strong>{report.unmappedHeaders.join(', ')}</strong>. Para trazê-las,
                                            crie colunas com esses nomes em Painel Administrativo → Jurimetria.
                                        </AlertDescription>
                                    </Alert>
                                )}

                                {report.correctionsTotal > 0 && (
                                    <Alert>
                                        <RotateCcw className="w-4 h-4" />
                                        <AlertDescription className="text-xs">
                                            <strong>{formatNumber(report.correctionsTotal)}</strong> valor(es) foram ajustados
                                            para as listas oficiais do órgão (ex.: “PORTO ALEGRE” → “Porto Alegre (0001)”).
                                            A lista completa está na aba <em>Correções</em> abaixo.
                                        </AlertDescription>
                                    </Alert>
                                )}

                                {report.avisosTotal > 0 && (
                                    <Alert>
                                        <AlertTriangle className="w-4 h-4" />
                                        <AlertDescription className="text-xs">
                                            <strong>{formatNumber(report.avisosTotal)}</strong> valor(es) não foram ajustados:
                                            estão fora da lista do órgão, parecem com mais de uma opção ou não puderam ser
                                            lidos. Eles entram como vieram (ou em branco, quando ilegíveis), sem palpite.
                                            Confira na aba <em>Avisos</em> abaixo.
                                        </AlertDescription>
                                    </Alert>
                                )}

                                <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-lg border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/20 p-3">
                                    <p className="flex-1 text-sm text-slate-700 dark:text-slate-200">
                                        <strong>{formatNumber(seraoGravados)}</strong> de {formatNumber(selecionaveis)} linha(s)
                                        marcada(s) para entrar. Só o que estiver marcado é gravado.
                                        {file?.eproc && ' Da busca no eproc nada vem marcado: confira e marque o que deve entrar.'}
                                    </p>
                                    <div className="flex gap-2 shrink-0">
                                        <Button size="sm" variant="outline" onClick={() => toggleTodas(null, true)}
                                            disabled={busy || seraoGravados === selecionaveis}>
                                            Marcar tudo
                                        </Button>
                                        <Button size="sm" variant="outline" onClick={() => toggleTodas(null, false)}
                                            disabled={busy || seraoGravados === 0}>
                                            Desmarcar tudo
                                        </Button>
                                    </div>
                                </div>

                                {SITUACOES_DECIDIVEIS.some((s) => (counts[s] || 0) > 0) && (
                                    <div className="flex flex-col lg:flex-row lg:items-center gap-2 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-950/20 p-3">
                                        <div className="flex-1 text-sm text-slate-700 dark:text-slate-200">
                                            <strong>
                                                {formatNumber(SITUACOES_DECIDIVEIS.reduce((n, s) => n + (counts[s] || 0), 0))}
                                            </strong>{' '}
                                            júri(s) já gravado(s) com dados diferentes dos da planilha. A última planilha
                                            prevalece por padrão; escolha em bloco aqui ou um a um nas abas{' '}
                                            <em>Conflitos</em>, <em>Data mais recente</em> e <em>Data mais antiga</em>.
                                            O que for substituído vai ao histórico do júri.
                                            {Object.keys(report.decisoesPlanilha?.manter || {}).length
                                                + Object.keys(report.decisoesPlanilha?.substituir || {}).length > 0 && (
                                                <span className="block text-xs mt-0.5">
                                                    A coluna <em>Substituir</em> da planilha já veio aplicada linha a linha.
                                                </span>
                                            )}
                                        </div>
                                        <div className="space-y-1 lg:w-80 shrink-0">
                                            <Label htmlFor="juri-import-decisao" className="text-xs">Em bloco</Label>
                                            <Select value={decisao} onValueChange={decidirEmBloco} disabled={busy}>
                                                <SelectTrigger id="juri-import-decisao" className="h-9"><SelectValue /></SelectTrigger>
                                                <SelectContent>
                                                    {JURIMETRIA_IMPORT_DECISOES.map((option) => (
                                                        <SelectItem key={option.value} value={option.value}>
                                                            {option.label}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </div>
                                )}

                                {report.jurisComVariosReus > 0 && (
                                    <Alert>
                                        <Users className="w-4 h-4" />
                                        <AlertDescription className="text-xs">
                                            <strong>{formatNumber(report.jurisComVariosReus)}</strong> júri(s) do arquivo têm
                                            mais de um réu. Cada réu tem o seu resultado, e as métricas contam um resultado
                                            por réu: o número de resultados pode ser maior que o de processos.
                                            {(counts.outro_reu || 0) > 0 && (
                                                <> As {formatNumber(counts.outro_reu)} linha(s) da aba <em>Outros réus</em> são
                                                os demais réus desses júris e entram junto com a linha principal.</>
                                            )}
                                        </AlertDescription>
                                    </Alert>
                                )}

                                <Tabs defaultValue="novo">
                                    <TabsList className="flex-wrap h-auto">
                                        {Object.entries(STATUS_META).map(([key, meta]) => (
                                            <TabsTrigger key={key} value={key} className="gap-2">
                                                {meta.label}
                                                <Badge variant="secondary" className="h-5 px-1.5 text-[11px]">
                                                    {SITUACOES_SELECIONAVEIS.includes(key)
                                                        ? `${marcadas[key]}/${counts[key] || 0}`
                                                        : counts[key] || 0}
                                                </Badge>
                                            </TabsTrigger>
                                        ))}
                                        {report.avisosTotal > 0 && (
                                            <TabsTrigger value="avisos" className="gap-2">
                                                Avisos
                                                <Badge variant="secondary" className="h-5 px-1.5 text-[11px]">
                                                    {report.avisosTotal}
                                                </Badge>
                                            </TabsTrigger>
                                        )}
                                        {report.correctionsTotal > 0 && (
                                            <TabsTrigger value="correcoes" className="gap-2">
                                                Correções
                                                <Badge variant="secondary" className="h-5 px-1.5 text-[11px]">
                                                    {report.correctionsTotal}
                                                </Badge>
                                            </TabsTrigger>
                                        )}
                                    </TabsList>

                                    {Object.keys(STATUS_META).map((key) => (
                                        <TabsContent key={key} value={key} className="mt-3">
                                            <SampleTable settings={settings}
                                                rows={report.samples?.[key] || []}
                                                status={key}
                                                total={counts[key] || 0}
                                                selecao={SITUACOES_SELECIONAVEIS.includes(key) ? selecao : null}
                                                marcadas={marcadas[key] || 0}
                                                disabled={busy}
                                                onToggle={(row) => toggleLinha(key, row)}
                                                onToggleAll={(valor) => toggleTodas(key, valor)}
                                                manter={SITUACOES_DECIDIVEIS.includes(key) ? manter : null}
                                                mantidas={mantidas[key] || 0}
                                                onManter={(row) => toggleManter(key, row)}
                                                onManterTodas={(valor) => manterTodas(key, valor)}
                                            />
                                        </TabsContent>
                                    ))}

                                    {report.avisosTotal > 0 && (
                                        <TabsContent value="avisos" className="mt-3">
                                            <ScrollArea className="h-72 rounded-lg border border-slate-200 dark:border-slate-700">
                                                <Table>
                                                    <TableHeader>
                                                        <TableRow>
                                                            <TableHead className="w-20">Linha</TableHead>
                                                            <TableHead>Campo</TableHead>
                                                            <TableHead>Na planilha</TableHead>
                                                            <TableHead>O que acontece</TableHead>
                                                        </TableRow>
                                                    </TableHeader>
                                                    <TableBody>
                                                        {(report.avisos || []).map((a, i) => (
                                                            <TableRow key={`${a.row}-${a.field}-${i}`}>
                                                                <TableCell className="text-xs tabular-nums">{a.row}</TableCell>
                                                                <TableCell className="text-xs">{a.field}</TableCell>
                                                                <TableCell className="text-xs font-medium">{a.value}</TableCell>
                                                                <TableCell className="text-xs text-slate-600 dark:text-slate-300">{a.motivo}</TableCell>
                                                            </TableRow>
                                                        ))}
                                                    </TableBody>
                                                </Table>
                                            </ScrollArea>
                                            {report.avisosTotal > (report.avisos?.length || 0) && (
                                                <p className="text-xs text-slate-500 mt-2">
                                                    Exibindo os primeiros {report.avisos.length} de{' '}
                                                    {formatNumber(report.avisosTotal)} avisos.
                                                </p>
                                            )}
                                        </TabsContent>
                                    )}

                                    {report.correctionsTotal > 0 && (
                                        <TabsContent value="correcoes" className="mt-3">
                                            <ScrollArea className="h-72 rounded-lg border border-slate-200 dark:border-slate-700">
                                                <Table>
                                                    <TableHeader>
                                                        <TableRow>
                                                            <TableHead className="w-20">Linha</TableHead>
                                                            <TableHead>Campo</TableHead>
                                                            <TableHead>Na planilha</TableHead>
                                                            <TableHead>Será gravado como</TableHead>
                                                        </TableRow>
                                                    </TableHeader>
                                                    <TableBody>
                                                        {(report.corrections || []).map((c, i) => (
                                                            <TableRow key={`${c.row}-${c.field}-${i}`}>
                                                                <TableCell className="text-xs tabular-nums">{c.row}</TableCell>
                                                                <TableCell className="text-xs">{c.field}</TableCell>
                                                                <TableCell className="text-xs text-slate-500 line-through">{c.from}</TableCell>
                                                                <TableCell className="text-xs font-medium">{c.to}</TableCell>
                                                            </TableRow>
                                                        ))}
                                                    </TableBody>
                                                </Table>
                                            </ScrollArea>
                                            {report.correctionsTotal > (report.corrections?.length || 0) && (
                                                <p className="text-xs text-slate-400 mt-2">
                                                    Exibindo as primeiras {report.corrections.length} de{' '}
                                                    {formatNumber(report.correctionsTotal)} correções.
                                                </p>
                                            )}
                                        </TabsContent>
                                    )}
                                </Tabs>
                            </CardContent>
                        </Card>

                        {/* 3. Confirmação */}
                        <Card className="border-indigo-200 dark:border-indigo-900">
                            <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                                        Confirmar a importação
                                    </p>
                                    <p className="text-sm text-slate-500 dark:text-slate-400">
                                        {seraoGravados > 0 ? (
                                            <>
                                                Marcados: <strong>{formatNumber(marcadas.novo)}</strong> júri(s) novo(s)
                                                {marcadas.atualizacao > 0 && (
                                                    <>, <strong>{formatNumber(marcadas.atualizacao)}</strong> a
                                                    complementar com os dados que faltavam</>
                                                )}
                                                {marcadas.historico > 0 && (
                                                    <>, <strong>{formatNumber(marcadas.historico)}</strong> linha(s) repetida(s)
                                                    do arquivo como fatos anteriores</>
                                                )}
                                                {SITUACOES_DECIDIVEIS.some((s) => marcadas[s] > 0) && (() => {
                                                    const diverge = SITUACOES_DECIDIVEIS.reduce((n, s) => n + marcadas[s], 0);
                                                    const manterMarcadas = SITUACOES_DECIDIVEIS.reduce(
                                                        (n, s) => n + quantasEmAmbas(selecao, manter, s, counts[s] || 0), 0
                                                    );
                                                    return (
                                                        <>, <strong>{formatNumber(diverge)}</strong> que diverge(m) do gravado
                                                        {' '}({formatNumber(Math.max(0, diverge - manterMarcadas))} substituído(s) pela
                                                        planilha, {formatNumber(manterMarcadas)} mantido(s) como está)</>
                                                    );
                                                })()}
                                                . O que não está marcado fica como está.
                                            </>
                                        ) : selecionaveis > 0 ? (
                                            'Nada marcado. Marque nas abas acima as linhas que devem entrar.'
                                        ) : (
                                            'Nada a gravar: a base já está em dia com este arquivo.'
                                        )}
                                    </p>
                                </div>
                                <div className="flex gap-2 shrink-0">
                                    <Button variant="outline" onClick={reset} disabled={busy}>
                                        Cancelar
                                    </Button>
                                    <Button onClick={handleCommit} disabled={busy || seraoGravados === 0} className="gap-2">
                                        {committing ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                                        Importar {formatNumber(seraoGravados)} registro(s)
                                    </Button>
                                </div>
                            </CardContent>
                        </Card>
                    </>
                )}

                {/* Resultado */}
                {result && (
                    <Card className="border-emerald-200 dark:border-emerald-900">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
                                <CheckCircle2 className="w-5 h-5" />
                                Importação concluída
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 text-sm">
                                <Stat label="Adicionados" value={result.created || 0} />
                                <Stat label="Complementados" value={result.enriched || 0} />
                                <Stat label="Atualizados" value={result.updated || 0} />
                                <Stat label="Fatos anteriores no histórico" value={result.fatosRegistrados || 0} />
                                <Stat label="Sem mudança" value={counts.sem_mudanca || 0} />
                                <Stat label="Não marcados ou inválidos" value={(counts.invalido || 0) + selecionaveis - seraoGravados} />
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Os júris já aparecem nas abas Júris, Painel e Relatórios. Cada registro importado guarda
                                o arquivo de origem no seu histórico.
                            </p>
                            <Button variant="outline" onClick={reset} className="gap-2">
                                <Upload className="w-4 h-4" />
                                Importar outro arquivo
                            </Button>
                        </CardContent>
                    </Card>
                )}

        </div>
    );

    return (
        <div className="space-y-5">
            {/* Arquivo (planilha, CSV, JSON ou Word) */}
            <Card className="border-slate-200 dark:border-slate-700">
                <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                        <Upload className="w-4 h-4 text-slate-400" />
                        Escolher o arquivo
                    </CardTitle>
                    <CardDescription>
                        Ou traga os júris pela busca no eproc ou pelo fim do mês, logo abaixo. Planilha do Excel (.xlsx, .xls), CSV, JSON ou documento do Word com tabela (.docx).
                        Todas as abas da planilha são lidas. O arquivo original nunca é alterado.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
                        <div className="flex-1 space-y-1.5">
                            <Label htmlFor="juri-import-file">Arquivo</Label>
                            <input
                                ref={inputRef}
                                id="juri-import-file"
                                type="file"
                                accept={JURIMETRIA_ACCEPTED_EXTENSIONS}
                                onChange={handleFile}
                                disabled={busy}
                                className="block w-full text-sm text-slate-600 dark:text-slate-300 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-indigo-50 file:text-indigo-700 dark:file:bg-indigo-950 dark:file:text-indigo-300 hover:file:bg-indigo-100 disabled:opacity-50"
                            />
                        </div>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        O reconhecimento é feito pelo número do processo, ignorando pontuação — por isso
                        reimportar o mesmo arquivo nunca duplica nada.
                    </p>

                    {!supportsDocx() && (
                        <Alert>
                            <Info className="w-4 h-4" />
                            <AlertDescription className="text-xs">
                                Este navegador não abre arquivos .docx. Os demais formatos funcionam normalmente;
                                para importar de um documento do Word, use o Chrome ou o Edge, ou salve a tabela
                                como .xlsx antes.
                            </AlertDescription>
                        </Alert>
                    )}

                    <Alert>
                        <ShieldCheck className="w-4 h-4" />
                        <AlertDescription className="text-xs">
                            A importação é <strong>idempotente</strong>: o número do processo é a chave do registro,
                            então importar a mesma planilha duas vezes não duplica nada. Comarcas, matérias e espécies
                            são corrigidas automaticamente para as listas oficiais do órgão, e todas as correções
                            aparecem no relatório antes de você confirmar.
                        </AlertDescription>
                    </Alert>

                    <Alert>
                        <CalendarClock className="w-4 h-4" />
                        <AlertDescription className="text-xs">
                            <strong>A última planilha prevalece.</strong> Quando um júri já gravado vem diferente na
                            planilha (mesma data ou outra), a planilha substitui o que estava gravado, e o estado
                            anterior vai ao histórico do júri. Na conferência, dá para manter o gravado um a um ou em
                            bloco, e a planilha pode trazer uma coluna <em>Substituir</em> (sim/não) por linha. O padrão
                            do órgão fica em Painel Administrativo → Jurimetria. Dentro do mesmo arquivo, se o processo
                            se repete, vale a data mais recente e as outras entram como fatos anteriores. Júri com
                            vários réus: uma linha por réu (com a coluna <em>Réu</em>, ou com observações diferentes em
                            cada linha, como o nome de cada réu, que passa a identificar o réu no júri) ou a coluna <em>Nº de réus</em>{' '}
                            com os resultados separados por ponto e vírgula.
                        </AlertDescription>
                    </Alert>

                </CardContent>
            </Card>

            {origem === 'arquivo' && resultadoDaOrigem}

            {/* Busca de novos júris na pauta pública do eproc */}
            <JurimetriaEprocBusca
                organization={organization}
                settings={settings}
                disabled={busy}
                onLinhas={handleEproc}
            />
            {origem === 'eproc' && resultadoDaOrigem}

            {/* Fim do mês: resultados lidos no eproc logado (flag automacoes_tribunal_enabled) */}
            <JurimetriaFechamento
                organization={organization}
                settings={settings}
                disabled={busy}
                onLinhas={handleFechamento}
            />
            {origem === 'fechamento' && resultadoDaOrigem}

        </div>
    );
}

function Stat({ label, value }) {
    return (
        <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
            <p className="text-xl font-bold text-slate-900 dark:text-white">{formatNumber(value)}</p>
        </div>
    );
}

function SampleTable({
    rows, status, total, settings, selecao, marcadas, disabled, onToggle, onToggleAll,
    manter, mantidas = 0, onManter, onManterTodas,
}) {
    if (total === 0) {
        return (
            <p className="text-sm text-slate-400 py-8 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                Nenhuma linha nesta categoria.
            </p>
        );
    }

    const escolhe = !!selecao;
    const decide = !!manter;
    const todasMarcadas = marcadas === total;
    const cabecalho = todasMarcadas ? true : marcadas > 0 ? 'indeterminate' : false;

    return (
        <>
            {escolhe && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2 text-xs text-slate-600 dark:text-slate-300">
                    <span>
                        <strong>{formatNumber(marcadas)}</strong> de {formatNumber(total)} marcada(s) nesta aba.
                    </span>
                    <Button size="sm" variant="ghost" className="h-7 px-2 text-xs"
                        onClick={() => onToggleAll(true)} disabled={disabled || todasMarcadas}>
                        Marcar todas desta aba
                    </Button>
                    <Button size="sm" variant="ghost" className="h-7 px-2 text-xs"
                        onClick={() => onToggleAll(false)} disabled={disabled || marcadas === 0}>
                        Desmarcar todas desta aba
                    </Button>
                </div>
            )}
            {decide && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2 text-xs text-slate-600 dark:text-slate-300">
                    <span>
                        <strong>{formatNumber(total - mantidas)}</strong> substituída(s) pela planilha,{' '}
                        <strong>{formatNumber(mantidas)}</strong> mantida(s) como estão.
                    </span>
                    <Button size="sm" variant="ghost" className="h-7 px-2 text-xs"
                        onClick={() => onManterTodas(false)} disabled={disabled || mantidas === 0}>
                        Substituir todas desta aba
                    </Button>
                    <Button size="sm" variant="ghost" className="h-7 px-2 text-xs"
                        onClick={() => onManterTodas(true)} disabled={disabled || mantidas === total}>
                        Manter todas desta aba
                    </Button>
                </div>
            )}
            {escolhe && status === 'historico' && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2">
                    Fato anterior de um júri <em>novo</em> só entra se a linha do júri novo também estiver marcada.
                </p>
            )}
            <ScrollArea className="h-72 rounded-lg border border-slate-200 dark:border-slate-700">
                <Table>
                    <TableHeader>
                        <TableRow>
                            {escolhe && (
                                <TableHead className="w-10">
                                    <Checkbox
                                        checked={cabecalho}
                                        onCheckedChange={() => onToggleAll(!todasMarcadas)}
                                        disabled={disabled}
                                        aria-label="Marcar ou desmarcar todas as linhas desta aba"
                                        className="data-[state=indeterminate]:bg-primary/40"
                                    />
                                </TableHead>
                            )}
                            <TableHead className="w-20">Linha</TableHead>
                            <TableHead>Processo</TableHead>
                            {status === 'invalido' ? (
                                <TableHead>Motivo</TableHead>
                            ) : status === 'conflito' ? (
                                <TableHead>Divergências (gravado → planilha)</TableHead>
                            ) : status === 'mais_recente' ? (
                                <TableHead>O que muda se substituir (planilha com data mais recente)</TableHead>
                            ) : status === 'mais_antiga' ? (
                                <TableHead>O que muda se substituir (planilha com data mais antiga)</TableHead>
                            ) : status === 'historico' || status === 'outro_reu' ? (
                                <>
                                    <TableHead>Data</TableHead>
                                    <TableHead>{status === 'outro_reu' ? 'Resultado deste réu' : 'Situação'}</TableHead>
                                    <TableHead>{status === 'outro_reu' ? 'Júri' : 'Prevaleceu'}</TableHead>
                                </>
                            ) : status === 'atualizacao' ? (
                                <TableHead>Dados que serão completados</TableHead>
                            ) : (
                                <>
                                    <TableHead>Data</TableHead>
                                    <TableHead>Comarca</TableHead>
                                    <TableHead>Realização</TableHead>
                                    <TableHead>Espécie</TableHead>
                                </>
                            )}
                            {decide && <TableHead className="w-44">Decisão</TableHead>}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {rows.map((row) => {
                            const marcada = escolhe && estaMarcada(selecao, status, row.row);
                            return (
                            <TableRow key={`${row.row}-${row.numero_processo}`}
                                data-state={marcada ? 'selected' : undefined}>
                                {escolhe && (
                                    <TableCell>
                                        <Checkbox
                                            checked={marcada}
                                            onCheckedChange={() => onToggle(row.row)}
                                            disabled={disabled}
                                            aria-label={`Importar a linha ${row.row} (${row.numero_processo || 'sem número'})`}
                                        />
                                    </TableCell>
                                )}
                                <TableCell className="text-xs tabular-nums text-slate-400">{row.row}</TableCell>
                                <TableCell className="text-xs font-mono">{row.numero_processo || '—'}</TableCell>
                                {status === 'invalido' ? (
                                    <TableCell className="text-xs text-rose-600 dark:text-rose-400">{row.error}</TableCell>
                                ) : status === 'historico' || status === 'outro_reu' ? (
                                    <>
                                        <TableCell className="text-xs">{row.data_juri ? formatDateBR(row.data_juri) : 'sem data'}</TableCell>
                                        <TableCell className="text-xs">
                                            {status === 'outro_reu'
                                                ? (row.resultado || '—')
                                                : row.realizacao ? realizacaoMeta(row.realizacao, settings).label : '—'}
                                        </TableCell>
                                        <TableCell className="text-xs text-slate-500 dark:text-slate-400">
                                            {status === 'outro_reu' && row.prevaleceu ? `junto com a ${row.prevaleceu}` : row.prevaleceu || '—'}
                                        </TableCell>
                                    </>
                                ) : status === 'conflito' || status === 'mais_recente' || status === 'mais_antiga' ? (
                                    <TableCell className="text-xs">
                                        <ul className="space-y-0.5">
                                            {(row.diffs || []).map((d, i) => (
                                                <li key={`${d.field}-${i}`}>
                                                    <span className="text-slate-500">{FIELD_LABELS[d.field] || d.field}:</span>{' '}
                                                    <span className="line-through text-slate-400">{d.current || '(vazio)'}</span>
                                                    {' → '}
                                                    <span className="font-medium">{d.incoming}</span>
                                                </li>
                                            ))}
                                        </ul>
                                        {(row.fills || []).length > 0 && (
                                            <p className="text-[11px] text-sky-600 dark:text-sky-400 mt-1">
                                                + {row.fills.length} campo(s) vazio(s) que serão preenchidos de
                                                qualquer forma.
                                            </p>
                                        )}
                                    </TableCell>
                                ) : status === 'atualizacao' ? (
                                    <TableCell className="text-xs">
                                        <ul className="space-y-0.5">
                                            {(row.fills || []).map((f, i) => (
                                                <li key={`${f.field}-${i}`}>
                                                    <span className="text-slate-500">{FIELD_LABELS[f.field] || f.field}:</span>{' '}
                                                    <span className="text-slate-400">(vazio)</span>
                                                    {' → '}
                                                    <span className="font-medium text-sky-700 dark:text-sky-300">{f.incoming}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </TableCell>
                                ) : (
                                    <>
                                        <TableCell className="text-xs">
                                            {formatDateBR(row.data_juri)}
                                            {row.horario_inicio ? ` ${row.horario_inicio}` : ''}
                                            {(row.anteriores || []).length > 0 && (
                                                <span className="block text-[11px] text-violet-700 dark:text-violet-300">
                                                    + {row.anteriores.length} data(s) anterior(es) ao histórico
                                                </span>
                                            )}
                                        </TableCell>
                                        <TableCell className="text-xs">{row.comarca || '—'}</TableCell>
                                        <TableCell className="text-xs">{row.realizacao ? realizacaoMeta(row.realizacao, settings).label : '—'}</TableCell>
                                        <TableCell className="text-xs">
                                            {row.resultados_reus || row.resultado || '—'}
                                            {row.reus_nomes && (
                                                <span className="block text-[11px] text-slate-600 dark:text-slate-300">
                                                    Réus: {row.reus_nomes}
                                                </span>
                                            )}
                                            {Number(row.reus) > 1 && (
                                                <span className="block text-[11px] text-sky-700 dark:text-sky-300">
                                                    {row.reus} réus
                                                    {(row.reusLinhas || []).length > 0 && ` (com a(s) linha(s) ${row.reusLinhas.join(', ')})`}
                                                </span>
                                            )}
                                        </TableCell>
                                    </>
                                )}
                                {decide && (() => {
                                    const mantem = estaMarcada(manter, status, row.row);
                                    return (
                                        <TableCell>
                                            <div role="group" aria-label={`Decisão para a linha ${row.row}`}
                                                className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden">
                                                {[['substituir', 'Substituir', !mantem], ['manter', 'Manter', mantem]].map(([valor, rotulo, ativo]) => (
                                                    <button key={valor} type="button" aria-pressed={ativo}
                                                        disabled={disabled}
                                                        onClick={() => { if (!ativo) onManter(row.row); }}
                                                        className={`px-2 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50 ${ativo
                                                            ? 'bg-indigo-600 text-white'
                                                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
                                                        {rotulo}
                                                    </button>
                                                ))}
                                            </div>
                                            {row.decisaoPlanilha && (
                                                <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                                    planilha: {row.decisaoPlanilha}
                                                </span>
                                            )}
                                        </TableCell>
                                    );
                                })()}
                            </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            </ScrollArea>
            {total > rows.length && (
                <p className="text-xs text-slate-400 mt-2">
                    Exibindo as primeiras {rows.length} de {formatNumber(total)} linhas desta categoria.
                    {escolhe && ' "Marcar todas desta aba" inclui também as que não aparecem aqui.'}
                </p>
            )}
        </>
    );
}
