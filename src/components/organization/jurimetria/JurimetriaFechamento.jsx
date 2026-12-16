import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
    Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
    Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { CalendarCheck, Loader2, Play, XCircle, ArrowRight, Info, RefreshCw, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { logger } from '@/utils/logger';
import { useFlag } from '@/lib/FeatureFlagsContext';
import { FEATURE_FLAGS } from '@/constants/featureFlags';
import { jurisFechamento } from '@/services/jurimetriaService';
import { formatDateBR } from '@/lib/jurimetriaEngine';
import { useAuth } from '@/lib/FirebaseAuthContext';
import { EXTENSAO_MINIMA, lerPelaExtensao, ouvirExtensaoPronta, pedirExtensao, versaoMenor } from '@/lib/extensaoEproc';

/**
 * "Fim do mês: resultados dos júris". Organiza a leitura dos júris Pendentes
 * do mês no eproc, feita no computador de quem inicia (Conector de PC ou
 * extensão do navegador), mostra o que foi lido com o trecho de onde saiu,
 * aceita ajustes e entrega as linhas à prévia da importação. Nada é gravado
 * nos júris por aqui: só a confirmação da importação grava.
 */

export const CAMPOS = [
    ['realizacao', 'Realização'],
    ['resultado', 'Resultado'],
    ['promotor', 'Promotor(a)'],
    ['horario', 'Término'],
    ['tipo', 'Matéria'],
];

const SITUACAO_LIDA = {
    ok: 'Sessão realizada',
    sem_sessao: 'Sem sessão na data',
    redesignado: 'Redesignada',
    cancelado: 'Cancelada',
    pendente: 'Ainda designada',
    sem_ata: 'Sem ata juntada',
    ilegivel: 'Documento ilegível',
};

const REALIZACOES = [
    ['realizado', 'Realizado'], ['redesignado', 'Redesignado'], ['cancelado', 'Cancelado'], ['pendente', 'Pendente'],
];

const CERTEZA = {
    certo: { rotulo: 'certo', classe: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' },
    provavel: { rotulo: 'provável', classe: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300' },
    conferir: { rotulo: 'a conferir', classe: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
};

const NAO_USAR = '__nao_usar';

/** Versão do Conector de PC que lê o eproc. */
// Os leitores do eproc vão dentro do conector: abaixo disto ele lê com regras que já sabemos erradas.
export const CONECTOR_MINIMO = '1.9.3';

function mesAtual() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function rotuloMes(mes) {
    const [a, m] = String(mes || '').split('-');
    return a && m ? `${m}/${a}` : mes;
}

/** Primeiro e último dia do mês AAAA-MM. */
export function periodoDoMes(mes) {
    const [a, m] = String(mes || '').split('-').map(Number);
    if (!a || !m) return { inicio: '', fim: '' };
    const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
    const mm = String(m).padStart(2, '0');
    return { inicio: `${a}-${mm}-01`, fim: `${a}-${mm}-${String(ultimo).padStart(2, '0')}` };
}

/** "12/2026" para o mês inteiro; "01/12/2026 a 05/12/2026" para outro período (as leituras antigas só têm o mês). */
export function rotuloPeriodo(e) {
    if (!e?.inicio || !e?.fim) return rotuloMes(e?.mes);
    const mes = periodoDoMes(e.inicio.slice(0, 7));
    const br = (s) => s.split('-').reverse().join('/');
    return mes.inicio === e.inicio && mes.fim === e.fim ? rotuloMes(e.inicio.slice(0, 7)) : `${br(e.inicio)} a ${br(e.fim)}`;
}

/** Valor que vai para a importação: ajuste da pessoa, ou o lido se não for "a conferir". */
export function valorEfetivo(item, campo) {
    const ajuste = item.ajustes?.[campo];
    if (typeof ajuste === 'string') return { valor: ajuste, ajustado: true };
    const c = item.proposta?.campos?.[campo];
    if (!c) return { valor: '', ajustado: false };
    return { valor: c.certeza === 'conferir' ? '' : c.valor, ajustado: false };
}

function rotuloValor(campo, valor) {
    if (campo === 'realizacao') return REALIZACOES.find(([v]) => v === valor)?.[1] || valor;
    return valor;
}

/** Sessão que não aconteceu (redesignada, cancelada, ainda designada): resultado, promotor e término não existem. */
const SEM_JULGAMENTO = new Set(['redesignado', 'cancelado', 'pendente']);
export function naoSeAplica(item, campo) {
    return SEM_JULGAMENTO.has(item?.proposta?.situacao) && ['resultado', 'promotor', 'horario'].includes(campo)
        && !item.proposta?.campos?.[campo]?.valor && typeof item.ajustes?.[campo] !== 'string';
}

function CelulaCampo({ item, campo }) {
    const c = item.proposta?.campos?.[campo];
    const { valor, ajustado } = valorEfetivo(item, campo);
    if (ajustado) {
        return (
            <span className="text-sm">
                {valor ? rotuloValor(campo, valor) : <span className="text-slate-400">não usar</span>}
                <span className="ml-1 text-[10px] uppercase text-violet-600 dark:text-violet-300">ajustado</span>
            </span>
        );
    }
    if (naoSeAplica(item, campo)) return <span className="text-xs text-slate-400" title="A sessão não aconteceu nesta data">não se aplica</span>;
    if (!c || (!c.valor && c.certeza === 'conferir')) return <span className="text-xs text-amber-700 dark:text-amber-300">a conferir</span>;
    const cert = CERTEZA[c.certeza] || CERTEZA.conferir;
    return (
        <span className="text-sm">
            {rotuloValor(campo, c.valor)}
            <span className={`ml-1 rounded px-1 text-[10px] ${cert.classe}`}>{cert.rotulo}</span>
        </span>
    );
}

function opcoesDoCampo(campo, settings) {
    if (campo === 'realizacao') return REALIZACOES;
    if (campo === 'resultado') return (settings?.resultados || []).map((r) => [r, r]);
    if (campo === 'tipo') return (settings?.tipos || []).map((t) => [t.sigla, `${t.sigla} — ${t.descricao}`]);
    return null;
}

/** Diálogo de conferência de um júri: trecho de cada campo e ajuste. */
function Conferencia({ item, settings, aberto, onFechar, onAjustar, salvando, iaSugestao, onSugerir }) {
    const [textos, setTextos] = useState({});
    useEffect(() => { setTextos({}); }, [item?.id]);
    if (!item) return null;
    const p = item.proposta || {};
    // Mesma regra do servidor (camposParaSugerir): "a conferir", com trecho e sem ajuste.
    const podeSugerir = iaSugestao && CAMPOS.some(([c]) => {
        const x = p.campos?.[c];
        return x?.certeza === 'conferir' && String(x.trecho || '').trim() && typeof item.ajustes?.[c] !== 'string';
    });
    return (
        <Dialog open={aberto} onOpenChange={(v) => { if (!v) onFechar(); }}>
            <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Conferir {item.numero_processo}</DialogTitle>
                    <DialogDescription>
                        Júri de {formatDateBR(item.data_juri)} · {SITUACAO_LIDA[p.situacao] || p.situacao}. Cada campo mostra o
                        trecho de onde saiu. Ajuste o que estiver errado; “não usar” deixa o campo fora da importação.
                    </DialogDescription>
                </DialogHeader>
                {(p.avisos || []).length > 0 && (
                    <Alert>
                        <Info className="h-4 w-4" />
                        <AlertDescription className="text-xs">{p.avisos.join(' · ')}</AlertDescription>
                    </Alert>
                )}
                {podeSugerir && (
                    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-violet-200 bg-violet-50 p-3 dark:border-violet-900 dark:bg-violet-950/40">
                        <Button variant="outline" size="sm" onClick={onSugerir} disabled={salvando}>
                            {salvando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="mr-2 h-4 w-4" aria-hidden />}
                            Sugerir com IA
                        </Button>
                        <span className="text-xs text-slate-700 dark:text-slate-300">
                            Envia só os trechos dos campos a conferir, sem nomes. A sugestão aparece no campo; nada muda até você usar.
                        </span>
                    </div>
                )}
                <div className="space-y-3">
                    {CAMPOS.map(([campo, rotulo]) => {
                        const c = p.campos?.[campo] || {};
                        const ajuste = item.ajustes?.[campo];
                        const opcoes = opcoesDoCampo(campo, settings);
                        const cert = CERTEZA[c.certeza] || CERTEZA.conferir;
                        return (
                            <div key={campo} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-sm font-medium w-28">{rotulo}</span>
                                    <span className="text-sm">{c.valor ? rotuloValor(campo, c.valor) : <span className="text-slate-400">{c.trecho ? 'sem valor seguro' : 'não lido'}</span>}</span>
                                    <span className={`rounded px-1.5 text-[11px] ${cert.classe}`}>{cert.rotulo}</span>
                                    {(c.candidatos || []).length > 0 && (
                                        <span className="text-xs text-slate-500">candidatos: {c.candidatos.join(', ')}</span>
                                    )}
                                </div>
                                {c.trecho ? (
                                    <blockquote className="border-l-2 border-slate-300 dark:border-slate-600 pl-3 text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                                        {c.trecho}
                                        {c.fonte && <span className="block mt-1 text-[11px] text-slate-400">Fonte: {c.fonte}</span>}
                                    </blockquote>
                                ) : (
                                    <p className="text-xs text-slate-400">Sem trecho{c.fonte ? ` (${c.fonte})` : ''}.</p>
                                )}
                                {item.sugestoes?.[campo] && (
                                    <div data-sugestao={campo} className="flex flex-wrap items-center gap-2 rounded-md bg-violet-50 px-2 py-1.5 text-xs text-violet-900 dark:bg-violet-950/40 dark:text-violet-200">
                                        <Sparkles className="h-3.5 w-3.5" aria-hidden />
                                        {item.sugestoes[campo].valor ? (
                                            <>
                                                <span>Sugestão da IA: <strong>{rotuloValor(campo, item.sugestoes[campo].valor)}</strong></span>
                                                {item.sugestoes[campo].motivo && <span className="text-violet-800/80 dark:text-violet-300/80">({item.sugestoes[campo].motivo})</span>}
                                                {ajuste !== item.sugestoes[campo].valor && (
                                                    <Button variant="outline" size="sm" className="h-7" disabled={salvando} onClick={() => onAjustar(campo, item.sugestoes[campo].valor)} aria-label={`Usar a sugestão da IA em ${rotulo}`}>
                                                        Usar
                                                    </Button>
                                                )}
                                            </>
                                        ) : (
                                            <span>IA: {item.sugestoes[campo].motivo || 'sem valor seguro nos trechos.'}</span>
                                        )}
                                    </div>
                                )}
                                <div className="flex flex-col sm:flex-row gap-2">
                                    {opcoes ? (
                                        <Select
                                            value={typeof ajuste === 'string' ? (ajuste || NAO_USAR) : ''}
                                            onValueChange={(v) => onAjustar(campo, v === NAO_USAR ? '' : v)}
                                            disabled={salvando}
                                        >
                                            <SelectTrigger className="sm:w-72" aria-label={`Ajustar ${rotulo}`}>
                                                <SelectValue placeholder="Manter o lido" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value={NAO_USAR}>Não usar</SelectItem>
                                                {opcoes.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                                            </SelectContent>
                                        </Select>
                                    ) : (
                                        <>
                                            <Input
                                                className="sm:w-72"
                                                aria-label={`Ajustar ${rotulo}`}
                                                placeholder={campo === 'horario' ? 'ex.: 18h45' : 'Nome completo'}
                                                value={textos[campo] ?? (typeof ajuste === 'string' ? ajuste : '')}
                                                onChange={(e) => setTextos((t) => ({ ...t, [campo]: e.target.value }))}
                                            />
                                            <Button
                                                variant="outline" size="sm" disabled={salvando || textos[campo] === undefined}
                                                onClick={() => onAjustar(campo, String(textos[campo] || '').trim())}
                                            >
                                                Usar este
                                            </Button>
                                            <Button variant="ghost" size="sm" disabled={salvando} onClick={() => onAjustar(campo, '')}>
                                                Não usar
                                            </Button>
                                        </>
                                    )}
                                    {typeof ajuste === 'string' && (
                                        <Button variant="ghost" size="sm" disabled={salvando} onClick={() => onAjustar(campo, null)}>
                                            Voltar ao lido
                                        </Button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
                <DialogFooter>
                    <Button onClick={onFechar}>Pronto</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export default function JurimetriaFechamento({ organization, settings, disabled, onLinhas }) {
    const flagOn = useFlag(FEATURE_FLAGS.AUTOMACOES_TRIBUNAL.key);
    const cfg = settings?.fechamento;
    const ativo = flagOn && cfg?.ativo;
    const orgId = organization?.id;
    const linkMeusComputadores = `/Profile?orgao=${encodeURIComponent(orgId || '')}#meus-computadores`;
    const modosPermitidos = useMemo(() => [
        ...(cfg?.modos?.pc ? [['pc', 'Conector de PC']] : []),
        ...(cfg?.modos?.extensao ? [['extensao', 'Extensão do navegador']] : []),
    ], [cfg?.modos?.pc, cfg?.modos?.extensao]);

    const [execucoes, setExecucoes] = useState([]);
    const [atualId, setAtualId] = useState(null);
    const [estado, setEstado] = useState(null);
    const [mes, setMes] = useState(mesAtual());
    const [{ inicio, fim }, setPeriodo] = useState(() => periodoDoMes(mesAtual()));
    const escolherMes = (m) => { setMes(m); if (m) setPeriodo(periodoDoMes(m)); };
    const periodoOk = !!inicio && !!fim && fim >= inicio;
    const [modo, setModo] = useState('');
    const [computadores, setComputadores] = useState([]);
    const [computador, setComputador] = useState('');
    const [ocupado, setOcupado] = useState(false);
    const [conferindo, setConferindo] = useState(null);
    const { user } = useAuth();
    const [extAviso, setExtAviso] = useState(null);
    const [pausado, setPausado] = useState(false);
    const [extVersao, setExtVersao] = useState(null);

    const listar = useCallback(async () => {
        try {
            const r = await jurisFechamento(orgId, 'listar');
            setExecucoes(r.execucoes || []);
            setAtualId((id) => id || r.execucoes?.find((e) => e.situacao === 'em_andamento')?.id || r.execucoes?.[0]?.id || null);
        } catch (e) {
            logger.error('[jurimetria] fechamento: listar', e);
        }
    }, [orgId]);

    const carregar = useCallback(async (id) => {
        if (!id) { setEstado(null); return; }
        try {
            setEstado(await jurisFechamento(orgId, 'estado', { execucaoId: id }));
        } catch (e) {
            logger.error('[jurimetria] fechamento: estado', e);
        }
    }, [orgId]);

    useEffect(() => { if (ativo) listar(); }, [ativo, listar]);
    useEffect(() => { if (ativo) carregar(atualId); }, [ativo, atualId, carregar]);
    useEffect(() => { if (!modo && modosPermitidos.length) setModo(modosPermitidos[0][0]); }, [modo, modosPermitidos]);
    useEffect(() => {
        if (!ativo || modo !== 'pc') return;
        jurisFechamento(orgId, 'computadores').then((r) => {
            setComputadores(r.computadores || []);
            setComputador((c) => c || r.computadores?.[0]?.id || '');
        }).catch((e) => logger.error('[jurimetria] fechamento: computadores', e));
    }, [ativo, modo, orgId]);

    useEffect(() => {
        if (!ativo || modo !== 'extensao') return undefined;
        let vivo = true;
        // Confere ao abrir, quando a ponte da extensão avisa que carregou e quando a pessoa volta a esta
        // aba (por exemplo, depois de instalar ou recarregar a extensão), sem exigir recarregar o SIGO.
        const conferir = () => pedirExtensao('versao', null, 5000).then((r) => r?.versao || '', () => '')
            .then((v) => { if (vivo) setExtVersao(v); });
        setExtVersao(null);
        conferir();
        const parar = ouvirExtensaoPronta((v) => { if (vivo && v) setExtVersao(v); });
        const aoVoltar = () => { if (document.visibilityState === 'visible') conferir(); };
        document.addEventListener('visibilitychange', aoVoltar);
        return () => { vivo = false; parar(); document.removeEventListener('visibilitychange', aoVoltar); };
    }, [ativo, modo]);

    // Acompanha ao vivo enquanto a leitura está em andamento.
    const emAndamento = estado?.execucao?.situacao === 'em_andamento';
    useEffect(() => {
        if (!emAndamento || conferindo) return undefined;
        const t = setInterval(() => carregar(atualId), 6000);
        return () => clearInterval(t);
    }, [emAndamento, atualId, carregar, conferindo]);

    // Modo extensão: esta tela conduz a leitura de quem a iniciou, enquanto estiver aberta.
    const leioPelaExtensao = emAndamento && estado?.execucao?.modo === 'extensao' && estado?.execucao?.criado_por === user?.uid;
    useEffect(() => {
        if (!leioPelaExtensao || pausado) { setExtAviso(null); return undefined; }
        let parar = false;
        const execId = atualId;
        const esperar = async (ms) => {
            const fim = Date.now() + ms;
            while (!parar && Date.now() < fim) await new Promise((ok) => setTimeout(ok, 500));
        };
        const rodar = async () => {
            try {
                const r = await lerPelaExtensao({
                    servidor: (action, extra) => jurisFechamento(orgId, action, { execucaoId: execId, ...extra }),
                    pedir: pedirExtensao,
                    avisar: (texto, tipo) => { if (!parar) setExtAviso({ texto, tipo }); },
                    deveParar: () => parar,
                    esperar,
                });
                if (!parar && r === 'parado') carregar(execId);
            } catch (e) {
                logger.error('[jurimetria] fechamento: extensão', e);
                if (!parar) setExtAviso({ texto: `A leitura parou: ${e?.message || 'erro'}`, tipo: 'problema' });
            }
        };
        // Uma aba só conduz a leitura (duas abas do SIGO não leem o mesmo eproc ao mesmo tempo).
        if (navigator.locks?.request) {
            navigator.locks.request(`sigo-eproc-${execId}`, { ifAvailable: true }, async (trava) => {
                if (!trava) { setExtAviso({ texto: 'A leitura já está andando em outra aba do SIGO neste navegador.', tipo: 'info' }); return; }
                await rodar();
            }).catch(() => undefined);
        } else {
            rodar();
        }
        return () => { parar = true; };
    }, [leioPelaExtensao, pausado, atualId, orgId, carregar]);

    if (!ativo) return null;

    const itens = estado?.itens || [];
    const conta = (s) => itens.filter((i) => i.situacao === s).length;
    const lidos = conta('lido');
    const erros = conta('erro');
    const total = estado?.execucao?.total || itens.length;
    const feitos = lidos + erros + conta('cancelado');
    const aConferir = itens.filter((i) => i.situacao === 'lido' && CAMPOS.some(([c]) => {
        const x = i.proposta?.campos?.[c];
        return x?.certeza === 'conferir' && typeof i.ajustes?.[c] !== 'string' && !naoSeAplica(i, c);
    })).length;

    const iniciar = async () => {
        setOcupado(true);
        try {
            const r = await jurisFechamento(orgId, 'criar', { inicio, fim, modo, ...(modo === 'pc' ? { dispositivo: computador } : {}) });
            toast.success(`Leitura de ${rotuloPeriodo({ inicio, fim })} criada: ${r.total} júri(s) Pendente(s).`);
            setAtualId(r.execucaoId);
            await listar();
        } catch (e) {
            toast.error(e?.message || 'Não foi possível iniciar.');
        } finally {
            setOcupado(false);
        }
    };

    const cancelar = async () => {
        setOcupado(true);
        try {
            await jurisFechamento(orgId, 'cancelar', { execucaoId: atualId });
            toast.success('Leitura cancelada. O que já foi lido continua disponível para conferir.');
            await Promise.all([carregar(atualId), listar()]);
        } catch (e) {
            toast.error(e?.message || 'Não foi possível cancelar.');
        } finally {
            setOcupado(false);
        }
    };

    const ajustar = async (campo, valor) => {
        if (!conferindo) return;
        setOcupado(true);
        try {
            await jurisFechamento(orgId, 'ajustar', {
                execucaoId: atualId, itemId: conferindo.id, campo,
                ...(valor === null ? { limpar: true } : { valor }),
            });
            const novo = await jurisFechamento(orgId, 'estado', { execucaoId: atualId });
            setEstado(novo);
            setConferindo(novo.itens.find((i) => i.id === conferindo.id) || null);
        } catch (e) {
            toast.error(e?.message || 'Não foi possível ajustar.');
        } finally {
            setOcupado(false);
        }
    };

    // Sugestão por IA (Painel › Jurimetria › Fechamento do mês): só preenche `sugestoes`; usar é um ajuste normal.
    const sugerir = async () => {
        if (!conferindo) return;
        setOcupado(true);
        try {
            const r = await jurisFechamento(orgId, 'sugerir', { execucaoId: atualId, itemId: conferindo.id });
            const novo = await jurisFechamento(orgId, 'estado', { execucaoId: atualId });
            setEstado(novo);
            setConferindo(novo.itens.find((i) => i.id === conferindo.id) || null);
            if (!r?.campos?.length) toast.info('Não há campo a conferir com trecho para a IA analisar.');
            else if (!r.campos.some((c) => r.sugestoes?.[c]?.valor)) toast.info('A IA não achou valor seguro nos trechos.');
        } catch (e) {
            toast.error(e?.message || 'Não foi possível pedir a sugestão.');
        } finally {
            setOcupado(false);
        }
    };

    const levarAPrevia = async () => {
        setOcupado(true);
        try {
            const r = await jurisFechamento(orgId, 'previa', { execucaoId: atualId });
            if (!r.linhas?.length) {
                toast.info('Nenhum júri com campo lido com segurança ou ajustado.');
                return;
            }
            await onLinhas({ linhas: r.linhas, fileName: r.fileName });
        } catch (e) {
            toast.error(e?.message || 'Não foi possível montar a prévia.');
        } finally {
            setOcupado(false);
        }
    };

    const exec = estado?.execucao;
    const semComputador = modo === 'pc' && computadores.length === 0;
    const escolhido = computadores.find((c) => c.id === computador);
    const conectorAntigo = modo === 'pc' && escolhido && versaoMenor(escolhido.versao, CONECTOR_MINIMO);

    return (
        <Card className="border-slate-200 dark:border-slate-700">
            <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                    <CalendarCheck className="w-4 h-4 text-slate-400" />
                    Fim do mês: resultados dos júris
                </CardTitle>
                <CardDescription>
                    Para cada júri Pendente do mês (ou do período escolhido), o seu computador abre o processo no eproc com o seu login e propõe
                    realização, resultado, promotor(a), horário de término e matéria, com o trecho de onde saiu cada um.
                    Você confere e leva à prévia da importação; só a confirmação grava.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="flex flex-col lg:flex-row lg:flex-wrap lg:items-end gap-3">
                    <div className="space-y-1.5">
                        <Label htmlFor="fech-mes">Mês</Label>
                        <Input id="fech-mes" type="month" value={mes} onChange={(e) => escolherMes(e.target.value)} className="lg:w-44" />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="fech-inicio">Data de início</Label>
                        <Input id="fech-inicio" type="date" value={inicio} onChange={(e) => setPeriodo((p) => ({ ...p, inicio: e.target.value }))} className="lg:w-44" />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="fech-fim">Data de fim</Label>
                        <Input id="fech-fim" type="date" value={fim} min={inicio || undefined} onChange={(e) => setPeriodo((p) => ({ ...p, fim: e.target.value }))} className="lg:w-44" aria-invalid={!periodoOk} />
                    </div>
                    <div className="space-y-1.5">
                        <Label>Ler pelo</Label>
                        <Select value={modo} onValueChange={setModo} disabled={!modosPermitidos.length}>
                            <SelectTrigger className="lg:w-56" aria-label="Ler pelo"><SelectValue placeholder="Nenhum modo permitido" /></SelectTrigger>
                            <SelectContent>
                                {modosPermitidos.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                    {modo === 'pc' && (
                        <div className="space-y-1.5">
                            <Label>Computador</Label>
                            <Select value={computador} onValueChange={setComputador} disabled={semComputador}>
                                <SelectTrigger className="lg:w-56" aria-label="Computador">
                                    <SelectValue placeholder="Nenhum computador pareado" />
                                </SelectTrigger>
                                <SelectContent>
                                    {computadores.map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                    )}
                    <Button
                        onClick={iniciar}
                        disabled={disabled || ocupado || !periodoOk || !modo || (modo === 'pc' && !computador)}
                        className="gap-2"
                    >
                        {ocupado ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                        Iniciar leitura
                    </Button>
                </div>
                {modo === 'extensao' && !emAndamento && (
                    <p className={`text-xs ${extVersao && !versaoMenor(extVersao, EXTENSAO_MINIMA) ? 'text-slate-500 dark:text-slate-400' : 'text-amber-700 dark:text-amber-300'}`}>
                        {extVersao === null
                            ? 'Conferindo a extensão neste navegador…'
                            : extVersao && versaoMenor(extVersao, EXTENSAO_MINIMA)
                                ? `A extensão deste navegador é a versão ${extVersao}; a leitura precisa da ${EXTENSAO_MINIMA} ou mais nova. Baixe o pacote abaixo e troque a extensão (em edge://extensions ou chrome://extensions, remova a antiga e carregue a nova).`
                                : extVersao
                                ? `Extensão “SIGO — leitor do eproc” encontrada neste navegador (versão ${extVersao}). Depois de iniciar, deixe esta tela aberta e entre no eproc numa aba.`
                                : 'A extensão “SIGO — leitor do eproc” não respondeu neste navegador (Edge ou Chrome). Instale-a antes de iniciar: veja a Central de ajuda, ou recarregue a página se acabou de instalar.'}
                        {' '}
                        {/* Enquanto a extensão não está na loja: o pacote sai do próprio site (gerado no build). */}
                        <a className="font-medium underline" href="/laboratorio/sigo-eproc-extensao.zip" download>
                            {extVersao ? 'Baixar a versão atual (.zip)' : 'Baixar a extensão (.zip)'}
                        </a>
                    </p>
                )}
                {conectorAntigo && (
                    <p className="text-xs text-amber-700 dark:text-amber-300">
                        O conector de “{escolhido.nome}” é a versão {escolhido.versao || 'antiga'}; a leitura do eproc precisa da {CONECTOR_MINIMO} ou mais nova.
                        Rode o instalador de novo nesse computador (<a className="font-medium underline" href={linkMeusComputadores}>Perfil › Meus computadores</a>).
                    </p>
                )}
                {semComputador && (
                    <p className="text-xs text-amber-700 dark:text-amber-300">
                        Você não tem computador pareado. <a className="font-medium underline" href={linkMeusComputadores}>Parear em Perfil › Meus computadores</a>; volte aqui depois.
                    </p>
                )}

                {execucoes.length > 0 && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <Label className="shrink-0">Leitura</Label>
                        <Select value={atualId || ''} onValueChange={setAtualId}>
                            <SelectTrigger className="sm:w-96" aria-label="Leitura"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {execucoes.map((e) => (
                                    <SelectItem key={e.id} value={e.id}>
                                        {rotuloPeriodo(e)} · {e.modo === 'pc' ? 'Conector de PC' : 'extensão'} · {e.situacao.replace('_', ' ')} · {e.criado_por_nome}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => carregar(atualId)} aria-label="Atualizar">
                            <RefreshCw className="w-4 h-4" /> Atualizar
                        </Button>
                    </div>
                )}

                {exec && (
                    <div className="space-y-3">
                        <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2 text-sm">
                                <span className="font-medium">{rotuloPeriodo(exec)}</span>
                                <Badge variant="secondary">{exec.situacao.replace('_', ' ')}</Badge>
                                <span className="text-slate-500 tabular-nums">{feitos}/{total} · {lidos} lido(s) · {erros} com erro · {aConferir} a conferir</span>
                            </div>
                            <Progress value={total ? (feitos / total) * 100 : 0} aria-label="Andamento da leitura" />
                            {emAndamento && exec.modo === 'pc' && (
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Aguardando o Conector de PC: a leitura anda quando o computador escolhido estiver ligado, com o eproc aberto e o seu login feito.
                                </p>
                            )}
                            {emAndamento && exec.modo === 'extensao' && exec.criado_por !== user?.uid && (
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Leitura pela extensão do navegador de {exec.criado_por_nome || 'quem a iniciou'}: anda enquanto a tela do SIGO dessa pessoa estiver aberta.
                                </p>
                            )}
                            {leioPelaExtensao && (
                                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                    <p role="status" aria-live="polite" className={`text-xs flex-1 ${extAviso?.tipo === 'problema' && !pausado ? 'text-amber-700 dark:text-amber-300' : 'text-slate-500 dark:text-slate-400'}`}>
                                        {pausado
                                            ? 'Leitura pausada neste navegador. O que já foi lido continua aqui.'
                                            : extAviso?.texto || 'Conferindo a extensão “SIGO — leitor do eproc”…'}
                                        {!pausado && ' Deixe esta tela aberta: a extensão lê um júri por vez, com o seu login no eproc.'}
                                    </p>
                                    <Button variant="outline" size="sm" className="self-start sm:self-auto" onClick={() => setPausado((v) => !v)}>
                                        {pausado ? 'Continuar a leitura' : 'Pausar'}
                                    </Button>
                                </div>
                            )}
                            {exec.trechos_apagados && (
                                <p className="text-xs text-slate-500">Os trechos-fonte já foram apagados pelo prazo de retenção; os valores continuam.</p>
                            )}
                        </div>

                        {itens.length > 0 && (
                            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Processo</TableHead>
                                            <TableHead>Data</TableHead>
                                            <TableHead>Leitura</TableHead>
                                            {CAMPOS.map(([c, l]) => <TableHead key={c}>{l}</TableHead>)}
                                            <TableHead />
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {itens.map((i) => (
                                            <TableRow key={i.id}>
                                                <TableCell className="font-mono text-xs whitespace-nowrap">{i.numero_processo}</TableCell>
                                                <TableCell className="whitespace-nowrap">{formatDateBR(i.data_juri)}</TableCell>
                                                <TableCell className="text-xs">
                                                    {i.situacao === 'lido'
                                                        ? (SITUACAO_LIDA[i.proposta?.situacao] || 'lido')
                                                        : i.situacao === 'erro'
                                                            ? <span className="text-rose-600 dark:text-rose-400">{i.erro || 'erro'}</span>
                                                            : i.situacao.replace('_', ' ')}
                                                </TableCell>
                                                {CAMPOS.map(([c]) => (
                                                    <TableCell key={c}>{i.situacao === 'lido' ? <CelulaCampo item={i} campo={c} /> : null}</TableCell>
                                                ))}
                                                <TableCell>
                                                    {i.situacao === 'lido' && (
                                                        <Button variant="outline" size="sm" onClick={() => setConferindo(i)} aria-label={`Conferir ${i.numero_processo}`}>
                                                            Conferir
                                                        </Button>
                                                    )}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                        )}

                        <div className="flex flex-col sm:flex-row gap-2">
                            <Button onClick={levarAPrevia} disabled={disabled || ocupado || lidos === 0} className="gap-2">
                                <ArrowRight className="w-4 h-4" />
                                Levar à prévia da importação
                            </Button>
                            {emAndamento && (
                                <Button variant="outline" onClick={cancelar} disabled={ocupado} className="gap-2">
                                    <XCircle className="w-4 h-4" />
                                    Cancelar leitura
                                </Button>
                            )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Campos “a conferir” sem ajuste ficam fora da importação; campo não lido nunca apaga o que já está
                            gravado. A prévia usa a política “atualizar”, porque a realização Pendente do mesmo dia é trocada pela lida.
                        </p>
                    </div>
                )}
            </CardContent>
            <Conferencia
                item={conferindo}
                settings={settings}
                aberto={!!conferindo}
                onFechar={() => setConferindo(null)}
                onAjustar={ajustar}
                salvando={ocupado}
                iaSugestao={!!estado?.ia_sugestao && !estado?.execucao?.trechos_apagados}
                onSugerir={sugerir}
            />
        </Card>
    );
}
