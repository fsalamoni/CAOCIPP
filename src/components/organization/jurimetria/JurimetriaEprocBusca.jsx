import React, { useRef, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Search, Loader2, FileCode2, AlertTriangle, Info } from 'lucide-react';
import { toast } from 'sonner';
import { logger } from '@/utils/logger';
import { buscarJurisEproc } from '@/services/jurimetriaService';
import { fileToBase64 } from '@/lib/jurimetriaFile';
import { realizacaoMeta } from '@/constants/jurimetria';
import { formatNumber } from '@/lib/jurimetriaEngine';

const MAX_DIAS = 365;

/** Data local em aaaa-mm-dd (o input date trabalha assim). */
function isoLocal(d) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function diasEntre(a, b) {
    return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

/**
 * Busca de novos júris na pauta pública do eproc. Faz no servidor a consulta
 * que a pessoa faria à mão e entrega as linhas à importação, que mostra a
 * prévia; nada é gravado aqui.
 */
export default function JurimetriaEprocBusca({ organization, settings, disabled, onLinhas }) {
    const eproc = settings?.eproc;
    const hoje = new Date();
    const [inicio, setInicio] = useState(isoLocal(hoje));
    const [fim, setFim] = useState(isoLocal(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 30)));
    const [buscando, setBuscando] = useState(false);
    const [erro, setErro] = useState('');
    const [resumo, setResumo] = useState(null);
    const arquivoRef = useRef(null);

    if (!eproc?.ativa) return null;

    const competencias = eproc.competencias || [];
    const rotuloComp = (c) => (c.rotulo ? `${c.codigo} - ${c.rotulo}` : c.codigo);
    const realizacao = realizacaoMeta(eproc.realizacao, settings).label;

    const intervaloInvalido = !inicio || !fim
        ? 'Informe as duas datas.'
        : diasEntre(inicio, fim) < 0
            ? 'A data de fim deve ser igual ou posterior à de início.'
            : diasEntre(inicio, fim) > MAX_DIAS
                ? `O eproc aceita no máximo ${MAX_DIAS} dias por consulta.`
                : '';

    const entregar = (resposta) => {
        setResumo(resposta);
        const linhas = resposta?.linhas || [];
        if (linhas.length === 0) {
            toast.info(`Nenhuma audiência com “${resposta?.termo || eproc.termo}” no evento.`);
            return;
        }
        toast.success(`${formatNumber(linhas.length)} sessão(ões) encontrada(s). Confira abaixo antes de importar.`);
        onLinhas({ linhas, fileName: resposta.fileName });
    };

    const buscar = async () => {
        if (intervaloInvalido) {
            setErro(intervaloInvalido);
            return;
        }
        setBuscando(true);
        setErro('');
        setResumo(null);
        try {
            entregar(await buscarJurisEproc({ organizationId: organization.id, dataInicio: inicio, dataFim: fim }));
        } catch (error) {
            logger.error('[jurimetria] falha na busca no eproc:', error);
            setErro(error?.message || 'Não foi possível consultar o eproc.');
        } finally {
            setBuscando(false);
        }
    };

    const enviarPagina = async (event) => {
        const arquivo = event.target.files?.[0];
        event.target.value = '';
        if (!arquivo) return;
        setBuscando(true);
        setErro('');
        setResumo(null);
        try {
            const html = await fileToBase64(arquivo);
            entregar(await buscarJurisEproc({ organizationId: organization.id, html, fileName: arquivo.name }));
        } catch (error) {
            logger.error('[jurimetria] falha ao ler a página do eproc:', error);
            setErro(error?.message || 'Não foi possível ler a página.');
        } finally {
            setBuscando(false);
        }
    };

    const ocupado = buscando || disabled;

    return (
        <Card className="border-indigo-200 dark:border-indigo-900">
            <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                    <Search className="w-4 h-4 text-indigo-500" />
                    Buscar novos júris no eproc
                </CardTitle>
                <CardDescription>
                    Consulta a pauta pública do eproc nas competências{' '}
                    <strong>{competencias.map(rotuloComp).join(' e ') || '(nenhuma configurada)'}</strong> e traz as
                    audiências cujo evento tem “{eproc.termo}”, com número do processo, data, horário e comarca, como
                    “{realizacao}”. Nada é gravado antes da sua conferência abaixo.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
                    <div className="space-y-1.5">
                        <Label htmlFor="eproc-inicio">Data de início</Label>
                        <Input
                            id="eproc-inicio" type="date" value={inicio} disabled={ocupado}
                            onChange={(e) => { setInicio(e.target.value); setErro(''); }}
                            className="sm:w-44"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="eproc-fim">Data de fim</Label>
                        <Input
                            id="eproc-fim" type="date" value={fim} disabled={ocupado}
                            onChange={(e) => { setFim(e.target.value); setErro(''); }}
                            className="sm:w-44"
                        />
                    </div>
                    <Button onClick={buscar} disabled={ocupado || competencias.length === 0} className="gap-2">
                        {buscando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                        Buscar no eproc
                    </Button>
                </div>

                {buscando && (
                    <p className="text-sm text-slate-500 dark:text-slate-400 flex items-center gap-2" role="status">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Consultando o eproc, uma competência por vez. Pode levar até um minuto.
                    </p>
                )}

                {erro && (
                    <Alert variant="destructive">
                        <AlertTriangle className="w-4 h-4" />
                        <AlertDescription className="text-sm">{erro}</AlertDescription>
                    </Alert>
                )}

                {resumo && !buscando && (
                    <Alert>
                        <Info className="w-4 h-4" />
                        <AlertDescription className="text-xs space-y-0.5">
                            {(resumo.resumo || []).map((r) => (
                                <p key={r.codigo || 'arquivo'}>
                                    <strong>{rotuloComp(r) || 'Página enviada'}</strong>:{' '}
                                    {formatNumber(r.registros)} audiência(s) na pauta,{' '}
                                    {formatNumber(r.sessoes)} com “{resumo.termo}” no evento.
                                </p>
                            ))}
                            {(resumo.resumo || []).length > 1 && (
                                <p>Total sem repetição: <strong>{formatNumber(resumo.linhas?.length || 0)}</strong>.</p>
                            )}
                        </AlertDescription>
                    </Alert>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>O eproc não respondeu? Faça a consulta lá, salve a página (Ctrl+S) e envie aqui.</span>
                    <input
                        ref={arquivoRef} type="file" accept=".html,.htm,text/html" className="hidden"
                        onChange={enviarPagina} aria-label="Página salva do eproc"
                    />
                    <Button
                        variant="outline" size="sm" className="gap-2 self-start sm:self-auto"
                        disabled={ocupado} onClick={() => arquivoRef.current?.click()}
                    >
                        <FileCode2 className="w-4 h-4" />
                        Enviar página salva
                    </Button>
                </div>
            </CardContent>
        </Card>
    );
}
