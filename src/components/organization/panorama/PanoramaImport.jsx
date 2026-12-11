import React, { useEffect, useRef, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
    Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
    Upload, FileSpreadsheet, Loader2, CheckCircle2, AlertTriangle, XCircle,
    RefreshCw, Info, ArrowRight, ArrowUpCircle, RotateCcw, ShieldCheck, Telescope,
    CalendarClock, History,
} from 'lucide-react';
import { toast } from 'sonner';
import { logger } from '@/utils/logger';
import { fileToBase64, fileExtension } from '@/lib/jurimetriaFile';
import { formatNumber, formatDateBR } from '@/lib/panoramaEngine';
import { PANORAMA_IMPORT_POLICIES } from '@/constants/panorama';
import { previewPanoramaImport, commitPanoramaImport } from '@/services/panoramaService';
import PanoramaMapeamento from './PanoramaMapeamento';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { resolveBuiltinModules } from '@/lib/organizationModules';

const ACEITOS = '.xlsx,.xls,.csv,.json';

/** Funcionalidades do órgão que podem virar Panorama (chave do servidor → chave do módulo). */
const MODULOS = [
    { key: 'consultas', modulo: 'processes', label: 'Consultas' },
    { key: 'expedientes', modulo: 'expedientes', label: 'Expedientes' },
    { key: 'parcerias', modulo: 'parcerias', label: 'Parcerias' },
];
const nomeModulos = (keys) => MODULOS.filter((m) => keys.includes(m.key)).map((m) => m.label).join(' + ');
const MAX_BYTES = 10 * 1024 * 1024;

const STATUS_META = {
    novo: {
        label: 'Novos', icon: CheckCircle2, tone: 'text-emerald-600 dark:text-emerald-400',
        card: 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30',
        hint: 'Serão acrescentados à base.',
    },
    sem_mudanca: {
        label: 'Sem mudança', icon: RefreshCw, tone: 'text-slate-500 dark:text-slate-400',
        card: 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30',
        hint: 'Já estão na base, idênticos. Nada será feito.',
    },
    atualizacao: {
        label: 'Atualizações', icon: ArrowUpCircle, tone: 'text-sky-600 dark:text-sky-400',
        card: 'border-sky-200 dark:border-sky-900 bg-sky-50/60 dark:bg-sky-950/30',
        hint: 'Já existem e a origem traz dados que faltavam. Serão completados.',
    },
    conflito: {
        label: 'Conflitos', icon: AlertTriangle, tone: 'text-amber-600 dark:text-amber-400',
        card: 'border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/30',
        hint: 'Já existem, com a mesma data e dados diferentes.',
    },
    mais_recente: {
        label: 'Data mais recente', icon: CalendarClock, tone: 'text-indigo-600 dark:text-indigo-400',
        card: 'border-indigo-200 dark:border-indigo-900 bg-indigo-50/60 dark:bg-indigo-950/30',
        hint: 'Trazem data mais nova: passam a valer, e os valores antigos ficam no histórico.',
    },
    historico: {
        label: 'Fatos anteriores', icon: History, tone: 'text-violet-600 dark:text-violet-400',
        card: 'border-violet-200 dark:border-violet-900 bg-violet-50/60 dark:bg-violet-950/30',
        hint: 'Data mais antiga que a atual: ficam no histórico e só completam o que falta.',
    },
    invalido: {
        label: 'Inválidos', icon: XCircle, tone: 'text-rose-600 dark:text-rose-400',
        card: 'border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/30',
        hint: 'Não podem ser importados. Corrija na origem.',
    },
};

/**
 * Importação no Panorama, em duas etapas — e é na PRIMEIRA que o módulo se
 * distingue da Jurimetria.
 *
 * Lá o servidor já sabia quais colunas procurar. Aqui ele lê a planilha, mede
 * cada coluna e devolve uma proposta de esquema, que o usuário confirma antes
 * de qualquer gravação. Uma base nova nasce desse gesto; uma base existente
 * apenas recebe as linhas novas, com as colunas que o admin já configurou.
 */
export default function PanoramaImport({
    organization, base, bases = [], onImported, onBaseCriada, podeConfigurar, criarBase = podeConfigurar,
}) {
    // Criar base (de planilha ou ligada ao órgão) é configuração: só no Painel › Panorama.
    // Na página, a importação só põe linhas numa base que já existe.
    const inputRef = useRef(null);
    const ligados = resolveBuiltinModules(organization);
    const disponiveis = MODULOS.filter((m) => ligados[m.modulo]);
    // 'planilha' (dados externos, copiados para a base) ou 'orgao' (base LIGADA
    // às funcionalidades do órgão: nada é copiado, a base lê os registros ao vivo).
    const [fonte, setFonte] = useState('planilha');
    const [modulos, setModulos] = useState(disponiveis.map((m) => m.key));
    const [separados, setSeparados] = useState(false);
    /** Funcionalidades que ainda faltam, quando cada uma vira uma base. */
    const [fila, setFila] = useState([]);
    const [criadas, setCriadas] = useState([]);
    const [file, setFile] = useState(null);
    const [payload, setPayload] = useState(null);
    const [report, setReport] = useState(null);
    const [columns, setColumns] = useState([]);
    const [baseNome, setBaseNome] = useState('');
    const [alvoPlanilha, setAlvo] = useState(base?.id || '__nova__');
    const [policy, setPolicy] = useState(base?.importPolicy || 'preserve');
    const [analyzing, setAnalyzing] = useState(false);
    const [committing, setCommitting] = useState(false);
    const [result, setResult] = useState(null);

    const ligar = fonte === 'orgao';
    // Base ligada é sempre nova: não se despeja em base de planilha.
    const alvo = ligar ? '__nova__' : alvoPlanilha;
    const baseNova = alvo === '__nova__';
    const busy = analyzing || committing;
    // Ao ler os registros (ou a planilha), leva a pessoa à conferência.
    const etapa2Ref = useRef(null);
    useEffect(() => {
        if (report) etapa2Ref.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }, [report]);

    const reset = () => {
        setFile(null);
        setPayload(null);
        setReport(null);
        setColumns([]);
        setResult(null);
        setFila([]);
        setCriadas([]);
        if (inputRef.current) inputRef.current.value = '';
    };

    /** Prévia a partir dos registros do órgão: o mesmo caminho da planilha, sem arquivo. */
    const analisarOrgao = async (mods, nome) => {
        setAnalyzing(true);
        setReport(null);
        setResult(null);
        try {
            const dados = { organizationId: organization.id, baseId: '', modulos: mods };
            const resposta = await previewPanoramaImport(dados);
            setPayload(dados);
            setReport(resposta);
            setColumns(resposta.colunas || []);
            setBaseNome(nome || nomeModulos(mods));
        } catch (error) {
            logger.error('[panorama] falha ao ler as funcionalidades do órgão:', error);
            toast.error(error?.message || 'Não foi possível ler os registros do órgão.');
            setPayload(null);
            setReport(null);
        } finally {
            setAnalyzing(false);
        }
    };

    const comecarOrgao = async () => {
        if (modulos.length === 0) {
            toast.error('Marque ao menos uma funcionalidade.');
            return;
        }
        setCriadas([]);
        if (separados && modulos.length > 1) {
            const [primeiro, ...resto] = modulos;
            setFila(resto);
            await analisarOrgao([primeiro], nomeModulos([primeiro]));
        } else {
            setFila([]);
            await analisarOrgao(modulos, baseNome || nomeModulos(modulos));
        }
    };

    const reanalisar = async (alvoId, policyAtual) => {
        if (file) await analisar(file, alvoId, policyAtual);
    };

    const trocarFonte = (novaFonte) => {
        reset();
        setFonte(novaFonte);
        setBaseNome('');
    };

    const analisar = async (arquivo, alvoId, policyAtual) => {
        setAnalyzing(true);
        setReport(null);
        setResult(null);
        try {
            const fileData = await fileToBase64(arquivo);
            const dados = {
                organizationId: organization.id,
                baseId: alvoId === '__nova__' ? '' : alvoId,
                fileData,
                fileName: arquivo.name,
                policy: policyAtual,
            };
            const resposta = await previewPanoramaImport(dados);
            setPayload(dados);
            setReport(resposta);
            setColumns(resposta.colunas || []);
            if (alvoId === '__nova__' && !baseNome) {
                setBaseNome(arquivo.name.replace(/\.[^.]+$/, ''));
            }
        } catch (error) {
            logger.error('[panorama] falha ao analisar:', error);
            toast.error(error?.message || 'Não foi possível ler o arquivo.');
            reset();
        } finally {
            setAnalyzing(false);
        }
    };

    const handleFile = async (event) => {
        const arquivo = event.target.files?.[0];
        if (!arquivo) return;
        if (arquivo.size > MAX_BYTES) {
            toast.error('Arquivo maior que 10 MB.');
            reset();
            return;
        }
        const ext = fileExtension(arquivo);
        if (!['xlsx', 'xls', 'csv', 'json'].includes(ext)) {
            toast.error('Formato não aceito. Use .xlsx, .xls, .csv ou .json.');
            reset();
            return;
        }
        setFile(arquivo);
        await analisar(arquivo, alvo, policy);
    };

    const trocarAlvo = async (novoAlvo) => {
        setAlvo(novoAlvo);
        setFila([]);
        await reanalisar(novoAlvo, policy);
    };

    const trocarPolitica = async (novaPolitica) => {
        setPolicy(novaPolitica);
        await reanalisar(alvo, novaPolitica);
    };

    const handleCommit = async () => {
        if (!payload || !report) return;
        if (baseNova && !baseNome.trim()) {
            toast.error('Dê um nome à base.');
            return;
        }
        setCommitting(true);
        try {
            const resposta = await commitPanoramaImport({
                ...payload,
                columns,
                baseNome: baseNome.trim(),
            });
            toast.success(ligar
                ? `Panorama "${baseNome.trim()}" ligado a ${nomeModulos(payload.modulos)}: ${formatNumber(resposta.ligados || 0)} registro(s), sempre atualizados.`
                : `${baseNova ? `Base "${baseNome.trim()}" criada` : 'Importação concluída'}: ${resposta.criados || 0} novo(s)`
                + (resposta.enriquecidos ? `, ${resposta.enriquecidos} complementado(s)` : '')
                + (resposta.atualizados ? `, ${resposta.atualizados} atualizado(s)` : '') + '.'
            );
            const feitas = [...criadas, baseNome.trim()];
            // Uma base para cada funcionalidade: segue para a próxima. A troca
            // de base na página só acontece no fim, para não desmontar a fila.
            if (fila.length > 0) {
                const [proximo, ...resto] = fila;
                setCriadas(feitas);
                setFila(resto);
                await analisarOrgao([proximo], nomeModulos([proximo]));
                return;
            }
            setCriadas(feitas);
            setResult(resposta);
            if (baseNova && resposta.baseId && onBaseCriada) onBaseCriada(resposta.baseId);
            if (onImported) onImported();
        } catch (error) {
            logger.error('[panorama] falha ao importar:', error);
            toast.error(error?.message || 'Não foi possível concluir a importação.');
        } finally {
            setCommitting(false);
        }
    };

    const counts = report?.counts || {};
    // Data mais recente e fato anterior são gravados sob qualquer política;
    // só a divergência da MESMA data depende dela.
    const seraoGravados = (counts.novo || 0)
        + (counts.atualizacao || 0)
        + (counts.mais_recente || 0)
        + (counts.historico || 0)
        + (policy === 'update' ? (counts.conflito || 0) : 0);

    return (
        <div className="space-y-5">
            {/* 1. Arquivo e destino */}
            <Card className="border-slate-200 dark:border-slate-700">
                <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                        <Upload className="w-4 h-4 text-slate-400" />
                        1. Escolher a origem dos dados e o destino
                    </CardTitle>
                    <CardDescription>
                        Dados externos, de uma planilha (.xlsx, .xls, .csv ou .json), ou dados internos:
                        as funcionalidades do próprio órgão (Consultas, Expedientes, Parcerias), que o
                        Panorama analisa direto, sem cópia. Nada na origem é alterado.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    {criarBase && (
                    <RadioGroup
                        value={fonte}
                        onValueChange={trocarFonte}
                        disabled={busy}
                        className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                        aria-label="Origem dos dados"
                    >
                        <Label
                            htmlFor="panorama-fonte-planilha"
                            className="flex items-start gap-2 rounded-lg border border-slate-200 dark:border-slate-700 p-3 cursor-pointer has-[:checked]:border-indigo-400"
                        >
                            <RadioGroupItem id="panorama-fonte-planilha" value="planilha" className="mt-0.5" />
                            <span>
                                <span className="block text-sm font-medium">Dados externos (planilha)</span>
                                <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">
                                    Envie um arquivo. Os dados são copiados para a base e as colunas vêm dele.
                                </span>
                            </span>
                        </Label>
                        <Label
                            htmlFor="panorama-fonte-orgao"
                            className="flex items-start gap-2 rounded-lg border border-slate-200 dark:border-slate-700 p-3 cursor-pointer has-[:checked]:border-indigo-400"
                        >
                            <RadioGroupItem id="panorama-fonte-orgao" value="orgao" className="mt-0.5" disabled={disponiveis.length === 0} />
                            <span>
                                <span className="block text-sm font-medium">Dados internos (funcionalidades do órgão)</span>
                                <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">
                                    {disponiveis.length > 0
                                        ? 'O Panorama fica ligado a Consultas, Expedientes ou Parcerias: nada é copiado e cada registro novo ou alterado entra na análise na hora.'
                                        : 'O órgão não tem Consultas, Expedientes nem Parcerias ligados.'}
                                </span>
                            </span>
                        </Label>
                    </RadioGroup>
                    )}

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {fonte === 'orgao' ? (
                            <fieldset className="space-y-2" disabled={busy}>
                                <legend className="text-sm font-medium mb-1.5">Funcionalidades</legend>
                                {disponiveis.map((m) => (
                                    <div key={m.key} className="flex items-center gap-2">
                                        <Checkbox
                                            id={`panorama-modulo-${m.key}`}
                                            checked={modulos.includes(m.key)}
                                            onCheckedChange={(v) => setModulos((atual) => (v
                                                ? MODULOS.map((x) => x.key).filter((k) => k === m.key || atual.includes(k))
                                                : atual.filter((k) => k !== m.key)))}
                                        />
                                        <Label htmlFor={`panorama-modulo-${m.key}`} className="font-normal">{m.label}</Label>
                                    </div>
                                ))}
                                {modulos.length > 1 && (
                                    <RadioGroup
                                        value={separados ? 'separados' : 'juntos'}
                                        onValueChange={(v) => setSeparados(v === 'separados')}
                                        className="pt-2 space-y-1"
                                        aria-label="Juntas ou separadas"
                                    >
                                        <div className="flex items-center gap-2">
                                            <RadioGroupItem id="panorama-juntos" value="juntos" />
                                            <Label htmlFor="panorama-juntos" className="font-normal">
                                                Juntas, numa base só (com a coluna “Funcionalidade”)
                                            </Label>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <RadioGroupItem id="panorama-separados" value="separados" />
                                            <Label htmlFor="panorama-separados" className="font-normal">
                                                Separadas, uma base para cada
                                            </Label>
                                        </div>
                                    </RadioGroup>
                                )}
                            </fieldset>
                        ) : (
                        <div className="space-y-1.5">
                            <Label htmlFor="panorama-file">Arquivo</Label>
                            <input
                                ref={inputRef}
                                id="panorama-file"
                                type="file"
                                accept={ACEITOS}
                                onChange={handleFile}
                                disabled={busy}
                                className="block w-full text-sm text-slate-600 dark:text-slate-300 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-indigo-50 file:text-indigo-700 dark:file:bg-indigo-950 dark:file:text-indigo-300 hover:file:bg-indigo-100 disabled:opacity-50"
                            />
                        </div>
                        )}

                        {!ligar && (
                        <div className="space-y-1.5">
                            <Label htmlFor="panorama-destino">Destino</Label>
                            <Select value={alvo} onValueChange={trocarAlvo} disabled={busy}>
                                <SelectTrigger id="panorama-destino"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {criarBase && (
                                        <SelectItem value="__nova__">+ Criar uma base nova</SelectItem>
                                    )}
                                    {bases.map((b) => (
                                        <SelectItem key={b.id} value={b.id}>{b.nome}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {baseNova
                                    ? 'A base será criada com as colunas desta planilha.'
                                    : 'As linhas entram na base existente, com as colunas já configuradas.'}
                            </p>
                        </div>
                        )}
                    </div>

                    {baseNova && !(ligar && separados && modulos.length > 1) && (
                        <div className="space-y-1.5 max-w-md">
                            <Label htmlFor="panorama-base-nome">Nome da base</Label>
                            <Input
                                id="panorama-base-nome"
                                value={baseNome}
                                onChange={(e) => setBaseNome(e.target.value)}
                                placeholder={ligar ? `Em branco: ${nomeModulos(modulos) || 'nome das funcionalidades'}` : 'Ex.: Improbidade administrativa'}
                                disabled={busy}
                            />
                        </div>
                    )}

                    {!ligar && (
                    <div className="space-y-1.5 max-w-md">
                        <Label htmlFor="panorama-politica">Política para dados divergentes</Label>
                        <Select value={policy} onValueChange={trocarPolitica} disabled={busy}>
                            <SelectTrigger id="panorama-politica"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {PANORAMA_IMPORT_POLICIES.map((p) => (
                                    <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            {PANORAMA_IMPORT_POLICIES.find((p) => p.value === policy)?.description}
                        </p>
                    </div>
                    )}

                    <Alert>
                        <ShieldCheck className="w-4 h-4" />
                        <AlertDescription className="text-xs">
                            {ligar
                                ? 'Nenhum dado é copiado: o Panorama lê os registros das funcionalidades marcadas, que os membros deste órgão já veem nelas. Excluir o panorama não apaga nenhum registro.'
                                : 'Os dados importados ficam no banco da plataforma, acessíveis a todos os membros deste órgão. A responsabilidade sobre o que é importado — inclusive quanto a dados pessoais e sigilo — é do órgão que importa.'}
                        </AlertDescription>
                    </Alert>

                    {fonte === 'orgao' && !result && (
                        <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-2 border-t border-slate-200 dark:border-slate-700">
                            <Button
                                type="button"
                                size="lg"
                                onClick={comecarOrgao}
                                disabled={busy || modulos.length === 0}
                                className="gap-2 w-full sm:w-auto"
                            >
                                {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Telescope className="w-4 h-4" />}
                                {report ? 'Ler de novo' : 'Montar o panorama'}
                            </Button>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                {modulos.length === 0
                                    ? 'Marque ao menos uma funcionalidade.'
                                    : report
                                        ? 'Confira as colunas abaixo e confirme. Mudou as funcionalidades marcadas? Leia de novo.'
                                        : 'A plataforma lê os registros e propõe as colunas da análise. Nada é criado antes da sua confirmação.'}
                            </p>
                        </div>
                    )}

                    {analyzing && (
                        <div className="flex items-center gap-2 text-sm text-slate-500">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            {fonte === 'orgao' ? 'Lendo os registros do órgão' : 'Lendo a planilha'} e identificando as colunas...
                        </div>
                    )}

                    {(fila.length > 0 || (criadas.length > 0 && !result)) && (
                        <Alert>
                            <Info className="w-4 h-4" />
                            <AlertDescription className="text-xs">
                                Uma base para cada funcionalidade.
                                {criadas.length > 0 && <> Já criada(s): <strong>{criadas.join(', ')}</strong>.</>}
                                {fila.length > 0 && <> Depois desta: {nomeModulos(fila)}.</>}
                            </AlertDescription>
                        </Alert>
                    )}
                </CardContent>
            </Card>

            {report && !result && (
                <>
                    {/* 2. Mapeamento */}
                    <Card ref={etapa2Ref} className="border-slate-200 dark:border-slate-700 scroll-mt-4">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base flex items-center gap-2">
                                <FileSpreadsheet className="w-4 h-4 text-slate-400" />
                                2. Conferir o que a plataforma entendeu
                            </CardTitle>
                            <CardDescription>
                                {report.fileName || file?.name} — {formatNumber(report.total)} linha(s),{' '}
                                {formatNumber(columns.length)} coluna(s) reconhecida(s).
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <PanoramaMapeamento
                                columns={columns}
                                onChange={setColumns}
                                compacto={!baseNova}
                                somenteLeitura={!podeConfigurar && !baseNova}
                            />
                        </CardContent>
                    </Card>

                    {/* 3. Classificação das linhas (só planilha: a base ligada não copia linhas) */}
                    {!ligar && (
                    <Card className="border-slate-200 dark:border-slate-700">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">3. O que será feito com cada linha</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                <strong>A data mais recente prevalece.</strong> O mesmo identificador repetido (na
                                planilha ou já na base) fica com a linha de data mais recente entre as colunas de data;
                                as linhas de data mais antiga entram no histórico do registro, mesmo que cheguem depois.
                            </p>
                            <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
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

                            {report.correctionsTotal > 0 && (
                                <Alert>
                                    <RotateCcw className="w-4 h-4" />
                                    <AlertDescription className="text-xs">
                                        <strong>{formatNumber(report.correctionsTotal)}</strong> valor(es) foram
                                        aproximados de valores que já existem na base — é o que impede
                                        “PORTO ALEGRE”, “Porto Alegre” e “P. Alegre” de virarem três grupos
                                        diferentes no relatório. A lista está na aba <em>Correções</em>.
                                    </AlertDescription>
                                </Alert>
                            )}

                            <Tabs defaultValue="novo">
                                <TabsList className="flex-wrap h-auto">
                                    {Object.entries(STATUS_META).map(([key, meta]) => (
                                        <TabsTrigger key={key} value={key} className="gap-2">
                                            {meta.label}
                                            <Badge variant="secondary" className="h-5 px-1.5 text-[11px]">
                                                {counts[key] || 0}
                                            </Badge>
                                        </TabsTrigger>
                                    ))}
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
                                        <AmostraTabela
                                            rows={report.samples?.[key] || []}
                                            status={key}
                                            total={counts[key] || 0}
                                        />
                                    </TabsContent>
                                ))}

                                {report.correctionsTotal > 0 && (
                                    <TabsContent value="correcoes" className="mt-3">
                                        <ScrollArea className="h-72 rounded-lg border border-slate-200 dark:border-slate-700">
                                            <Table>
                                                <TableHeader>
                                                    <TableRow>
                                                        <TableHead className="w-20">Linha</TableHead>
                                                        <TableHead>Coluna</TableHead>
                                                        <TableHead>Estava</TableHead>
                                                        <TableHead>Virou</TableHead>
                                                    </TableRow>
                                                </TableHeader>
                                                <TableBody>
                                                    {(report.corrections || []).map((c, i) => (
                                                        <TableRow key={`${c.row}-${i}`}>
                                                            <TableCell className="text-xs tabular-nums text-slate-400">{c.row}</TableCell>
                                                            <TableCell className="text-xs">{c.field}</TableCell>
                                                            <TableCell className="text-xs text-slate-400 line-through">{c.from}</TableCell>
                                                            <TableCell className="text-xs font-medium">{c.to}</TableCell>
                                                        </TableRow>
                                                    ))}
                                                </TableBody>
                                            </Table>
                                        </ScrollArea>
                                    </TabsContent>
                                )}
                            </Tabs>
                        </CardContent>
                    </Card>
                    )}

                    {/* 4. Confirmação */}
                    <Card className="border-indigo-200 dark:border-indigo-900">
                        <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                                    {ligar ? '3. Confirmar o panorama ligado' : '4. Confirmar a importação'}
                                </p>
                                <p className="text-sm text-slate-500 dark:text-slate-400">
                                    {ligar ? (
                                        <>
                                            <strong>{formatNumber(report.total)}</strong> registro(s) de {nomeModulos(payload?.modulos || [])} hoje.
                                            O panorama lê direto da funcionalidade: o que entrar ou mudar lá aparece aqui na hora.
                                        </>
                                    ) : seraoGravados > 0 ? (
                                        <>
                                            <strong>{formatNumber(counts.novo || 0)}</strong> registro(s) novo(s)
                                            {counts.atualizacao > 0 && (
                                                <>, <strong>{formatNumber(counts.atualizacao)}</strong> complementado(s)</>
                                            )}
                                            {counts.mais_recente > 0 && (
                                                <>, <strong>{formatNumber(counts.mais_recente)}</strong> atualizado(s) pela data mais recente</>
                                            )}
                                            {counts.historico > 0 && (
                                                <>, <strong>{formatNumber(counts.historico)}</strong> linha(s) de data mais antiga no histórico</>
                                            )}
                                            {policy === 'update' && counts.conflito > 0 && (
                                                <> e <strong>{formatNumber(counts.conflito)}</strong> com valores substituídos</>
                                            )}
                                            . Os demais permanecem como estão.
                                        </>
                                    ) : (
                                        'Nada a gravar com a política atual — a base já está em dia com este arquivo.'
                                    )}
                                </p>
                            </div>
                            <div className="flex gap-2 shrink-0">
                                <Button variant="outline" onClick={reset} disabled={busy}>Cancelar</Button>
                                <Button onClick={handleCommit} disabled={busy || (!ligar && seraoGravados === 0)} className="gap-2">
                                    {committing ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                                    {ligar ? 'Criar o panorama ligado' : `Importar ${formatNumber(seraoGravados)} registro(s)`}
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                </>
            )}

            {result && (
                <Card className="border-emerald-200 dark:border-emerald-900">
                    <CardHeader className="pb-3">
                        <CardTitle className="text-base flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="w-5 h-5" />
                            {ligar
                                ? (criadas.length > 1 ? `${criadas.length} panoramas ligados criados` : 'Panorama ligado criado')
                                : 'Importação concluída'}
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        {ligar ? (
                            <>
                                <p className="text-sm">
                                    {criadas.length > 1
                                        ? <>Panoramas: <strong>{criadas.join(', ')}</strong>.</>
                                        : <><strong>{formatNumber(result.ligados || 0)}</strong> registro(s) de {nomeModulos(payload?.modulos || [])} já em análise.</>}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Nada foi copiado. Abra o panorama no seletor de bases: Dados, Painel e
                                    Relatórios leem a funcionalidade ao vivo, e um clique num registro o abre nela.
                                </p>
                                <Button variant="outline" onClick={reset} className="gap-2">
                                    <Telescope className="w-4 h-4" />
                                    Montar outro panorama
                                </Button>
                            </>
                        ) : (
                        <>
                        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3 text-sm">
                            <Stat label="Adicionados" value={result.criados || 0} />
                            <Stat label="Complementados" value={result.enriquecidos || 0} />
                            <Stat label="Atualizados" value={result.atualizados || 0} />
                            <Stat label="Fatos anteriores no histórico" value={result.fatosRegistrados || 0} />
                            <Stat label="Não importados" value={(counts.invalido || 0) + (policy === 'preserve' ? (counts.conflito || 0) : 0)} />
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Os registros já aparecem nas abas Dados, Painel e Relatórios. Cada um guarda a
                            origem no seu histórico.
                        </p>
                        <Button variant="outline" onClick={reset} className="gap-2">
                            <Upload className="w-4 h-4" />
                            Importar outro arquivo
                        </Button>
                        </>
                        )}
                    </CardContent>
                </Card>
            )}
        </div>
    );
}

function Stat({ label, value }) {
    return (
        <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
            <p className="text-2xl font-bold tabular-nums">{formatNumber(value)}</p>
        </div>
    );
}

function AmostraTabela({ rows, status, total }) {
    if (total === 0) {
        return (
            <p className="text-sm text-slate-400 py-8 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                Nenhuma linha nesta categoria.
            </p>
        );
    }

    return (
        <>
            <ScrollArea className="h-72 rounded-lg border border-slate-200 dark:border-slate-700">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead className="w-20">Linha</TableHead>
                            <TableHead>Identificador</TableHead>
                            <TableHead>
                                {status === 'invalido' ? 'Motivo'
                                    : status === 'conflito' ? 'Divergências'
                                        : status === 'mais_recente' ? 'O que passa a valer (data mais recente)'
                                            : status === 'historico' ? 'Fato anterior (fica no histórico)'
                                                : status === 'atualizacao' ? 'Será completado com' : 'Conteúdo'}
                            </TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {rows.map((row, i) => (
                            <TableRow key={`${row.row}-${i}`}>
                                <TableCell className="text-xs tabular-nums text-slate-400">{row.row}</TableCell>
                                <TableCell className="text-xs font-mono">{row.chave || '—'}</TableCell>
                                <TableCell className="text-xs">
                                    {status === 'invalido' ? (
                                        <span className="text-rose-600 dark:text-rose-400">{row.error}</span>
                                    ) : status === 'historico' ? (
                                        <span className="text-slate-600 dark:text-slate-300">
                                            {row.data ? `Data ${formatDateBR(row.data)}. ` : ''}{row.resumo}
                                            {row.prevaleceu && (
                                                <span className="block text-[11px] text-violet-700 dark:text-violet-300">
                                                    Prevaleceu: {row.prevaleceu}
                                                </span>
                                            )}
                                        </span>
                                    ) : status === 'conflito' || status === 'mais_recente' ? (
                                        <ul className="space-y-0.5">
                                            {(row.diffs || []).map((d, k) => (
                                                <li key={`${d.field}-${k}`}>
                                                    <span className="text-slate-500">{d.field}:</span>{' '}
                                                    <span className="line-through text-slate-400">{d.current}</span>
                                                    {' → '}
                                                    <span className="font-medium">{d.incoming}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    ) : status === 'atualizacao' ? (
                                        <ul className="space-y-0.5">
                                            {(row.fills || []).map((f, k) => (
                                                <li key={`${f.field}-${k}`}>
                                                    <span className="text-slate-500">{f.field}:</span>{' '}
                                                    <span className="text-slate-400">(vazio)</span>
                                                    {' → '}
                                                    <span className="font-medium text-sky-700 dark:text-sky-300">{f.incoming}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    ) : (
                                        <span className="text-slate-600 dark:text-slate-300">{row.resumo}</span>
                                    )}
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </ScrollArea>
            {total > rows.length && (
                <p className="text-xs text-slate-400 mt-2">
                    Exibindo as primeiras {rows.length} de {formatNumber(total)} linhas desta categoria.
                </p>
            )}
            {status === 'invalido' && total > 0 && (
                <Alert className="mt-2">
                    <Info className="w-4 h-4" />
                    <AlertDescription className="text-xs">
                        Linhas inválidas são simplesmente ignoradas — a importação prossegue com as demais.
                        Corrija a planilha e importe de novo: as que já entraram não serão duplicadas.
                    </AlertDescription>
                </Alert>
            )}
        </>
    );
}
