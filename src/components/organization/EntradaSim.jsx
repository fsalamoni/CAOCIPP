import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Progress } from '@/components/ui/progress';
import {
    Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
    Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
    Inbox, Loader2, ListChecks, ClipboardPaste, Play, Pause, Sparkles, FileSearch, EyeOff, Eye, ChevronDown, ChevronRight,
} from 'lucide-react';
import { toast } from 'sonner';
import { simEntrada } from '@/services/functionsService';
import { ouvirExtensaoPronta, pedirExtensao, versaoMenor } from '@/lib/extensaoEproc';
import {
    CONECTOR_SIM_MINIMO, EXTENSAO_SIM_MINIMA, MANTER_SESSAO_MS, ProblemaExtensao, lerListaDoSim, lerPgea, manterSessao, paraFormulario, pedirPeloConector,
} from '@/lib/entradaSim';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import CreateProcessDialog from './CreateProcessDialog';
import CreateExpedienteDialog from './CreateExpedienteDialog';

/**
 * "Buscar no SIM" (docs/ENTRADA_SIM.md). Lê as Tarefas do SIM pela extensão do navegador ou pelo Conector
 * de PC (a escolha fica guardada neste navegador), com o login da pessoa, separa o que já está em Consultas/Expedientes e propõe os campos dos PGEAs novos. Nada é
 * gravado aqui: "Registrar" abre o formulário normal já preenchido, para a pessoa conferir e salvar.
 */

const SITUACAO = {
    novo: ['Novo', 'bg-indigo-600 text-white hover:bg-indigo-600'],
    registrado: ['Já no SIGO', 'bg-emerald-100 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-900/40 dark:text-emerald-200'],
    fora: ['Fora da entrada', 'bg-slate-200 text-slate-700 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-200'],
    ignorado: ['Posto de lado', 'bg-amber-100 text-amber-800 hover:bg-amber-100 dark:bg-amber-900/40 dark:text-amber-200'],
};
const CERTEZA = {
    certo: ['certo', 'bg-emerald-100 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-900/40 dark:text-emerald-200'],
    provavel: ['provável', 'bg-sky-100 text-sky-800 hover:bg-sky-100 dark:bg-sky-900/40 dark:text-sky-200'],
    conferir: ['a conferir', 'bg-amber-100 text-amber-800 hover:bg-amber-100 dark:bg-amber-900/40 dark:text-amber-200'],
};
const ROTULOS = [
    ['consulente', 'Consulente'], ['local', 'Local dos fatos'], ['entrada', 'Entrada'],
    ['materia_categoria', 'Matéria'], ['materia_subcategoria', 'Submatéria'], ['objeto', 'Objeto'],
];
const MODULO = { consultas: 'Consultas', expedientes: 'Expedientes' };
const SEM_EXTENSAO = 'A extensão “SIGO leitor” não respondeu neste navegador. Instale ou atualize (Central de Ajuda › Entrada do SIM) e recarregue a página.';

const MODO_GUARDADO = 'sigo.entradaSim.modo';
const linkMeusComputadores = (orgId) => `/Profile?orgao=${encodeURIComponent(orgId || '')}#meus-computadores`;

const dataBr = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const erroDe = (e) => (e?.message === 'sem_extensao' ? SEM_EXTENSAO : e?.message || 'Falha inesperada.');

function Certeza({ c }) {
    const [txt, cls] = CERTEZA[c] || CERTEZA.conferir;
    return <Badge className={`text-[10px] ${cls}`}>{txt}</Badge>;
}

/** Botão para os cabeçalhos dos painéis; some quando a Entrada do SIM está desligada no órgão. */
export default function EntradaSimButton({ organization, members, tipo }) {
    const [open, setOpen] = useState(false);
    if (!organization?.simEntrada?.ativo) return null;
    return (
        <>
            <Button variant="outline" className="h-10 gap-2" onClick={() => setOpen(true)}>
                <Inbox className="w-4 h-4" /> Buscar no SIM
            </Button>
            {open && <EntradaSimDialog open={open} setOpen={setOpen} organization={organization} members={members} tipoDoPainel={tipo} />}
        </>
    );
}

function EntradaSimDialog({ open, setOpen, organization, members, tipoDoPainel }) {
    const orgId = organization.id;
    const [conf, setConf] = useState(null);
    const [versao, setVersao] = useState(undefined); // undefined = conferindo; '' = sem extensão
    const [tarefas, setTarefas] = useState(null);
    const [lendoLista, setLendoLista] = useState(false);
    const [colar, setColar] = useState(false);
    const [textoColado, setTextoColado] = useState('');
    const [filtro, setFiltro] = useState('novo');
    const [lidos, setLidos] = useState({}); // numero → { proposta, html, documentos, sugestao, erro, lendo, iaLendo }
    const [aberto, setAberto] = useState(null);
    const [lote, setLote] = useState(null); // { feitos, total, texto }
    const parar = useRef(false);
    const [registrar, setRegistrar] = useState(null); // { tipo, inicial, numero }
    const [problema, setProblema] = useState('');

    const servidor = useCallback(async (action, extra) => {
        const r = await simEntrada(orgId, action, extra);
        return r;
    }, [orgId]);
    // Dois jeitos de ler o SIM: a extensão deste navegador ou o Conector de PC (janela própria dele).
    const [modo, setModo] = useState(() => { try { return localStorage.getItem(MODO_GUARDADO) || ''; } catch { return ''; } });
    const [computadores, setComputadores] = useState(null);
    const [computador, setComputador] = useState('');
    const escolherModo = (m) => { setModo(m); try { localStorage.setItem(MODO_GUARDADO, m); } catch { /* sem armazenamento */ } };
    const pedir = useMemo(() => (modo === 'pc'
        ? pedirPeloConector({ servidor, dispositivo: computador })
        : (tipo, dados, tempo) => pedirExtensao(tipo, dados, tempo)), [modo, servidor, computador]);

    useEffect(() => {
        let vivo = true;
        servidor('config').then((r) => vivo && setConf(r)).catch((e) => vivo && setProblema(erroDe(e)));
        pedirExtensao('versao', null, 5000).then((r) => vivo && setVersao(String(r.versao || ''))).catch(() => vivo && setVersao(''));
        servidor('computadores').then((r) => {
            if (!vivo) return;
            setComputadores(r.computadores || []);
            setComputador((c) => c || r.computadores?.[0]?.id || '');
        }).catch(() => vivo && setComputadores([]));
        const parar2 = ouvirExtensaoPronta((v) => setVersao(v));
        return () => { vivo = false; parar2(); };
    }, [servidor]);

    const extensaoOk = versao && !versaoMenor(versao, EXTENSAO_SIM_MINIMA);
    // Sem escolha guardada: a extensão se respondeu, senão o Conector se há computador pareado.
    useEffect(() => {
        if (modo || versao === undefined || computadores === null) return;
        setModo(extensaoOk || !computadores.length ? 'extensao' : 'pc');
    }, [modo, versao, computadores, extensaoOk]);
    const escolhido = (computadores || []).find((c) => c.id === computador);
    const conectorAntigo = !!escolhido && versaoMenor(escolhido.versao, CONECTOR_SIM_MINIMO);
    const podeLerSim = modo === 'pc' ? !!escolhido && !conectorAntigo : !!extensaoOk;
    const cfg = conf?.config;

    // Sessão do SIM mantida enquanto a janela está aberta e parada (a leitura em curso já a mantém viva).
    const ocupado = useRef(false);
    ocupado.current = lendoLista || !!lote || Object.values(lidos).some((l) => l.lendo);
    useEffect(() => {
        if (!cfg || !podeLerSim) return undefined;
        const t = setInterval(() => {
            if (ocupado.current) return;
            manterSessao({ cfg, pedir }).then((r) => {
                if (r?.problema === 'login') setProblema(r.mensagem || 'O login no SIM caiu: entre de novo no SIM.');
            }).catch(() => { /* sem resposta agora: tenta na próxima volta */ });
        }, MANTER_SESSAO_MS);
        return () => clearInterval(t);
    }, [cfg, podeLerSim, pedir]);

    const receberLista = async (texto) => {
        const r = await servidor('tarefas', { texto });
        setTarefas(r.tarefas || []);
        if (!r.tarefas?.length) toast.warning('Nenhum PGEA reconhecido na lista. Confira se a lista de Tarefas abriu inteira.');
    };

    const lerLista = async () => {
        setLendoLista(true); setProblema('');
        try {
            const r = await lerListaDoSim({ cfg, pedir });
            if (r.problema) { setProblema(r.mensagem || 'O SIM não respondeu.'); return; }
            await receberLista(r.texto || '');
            if (r.aviso) toast.warning(r.aviso);
            else if (r.n) toast.success(`Lista lida inteira: ${r.n} menções a PGEA na página do SIM.`);
        } catch (e) { setProblema(erroDe(e)); } finally { setLendoLista(false); }
    };

    const usarColado = async () => {
        setLendoLista(true); setProblema('');
        try { await receberLista(textoColado); setColar(false); } catch (e) { setProblema(erroDe(e)); } finally { setLendoLista(false); }
    };

    const muda = (numero, dados) => setLidos((l) => ({ ...l, [numero]: { ...l[numero], ...dados } }));

    // Lê um PGEA; ProblemaExtensao (login, permissão, extensão) sobe para parar o lote.
    const lerUm = async (t) => {
        muda(t.numero, { lendo: 'Abrindo o PGEA', erro: '' });
        try {
            const r = await lerPgea({ tarefa: t, cfg, pedir, servidor, avisar: (txt) => muda(t.numero, { lendo: txt }) });
            muda(t.numero, { ...r, lendo: '' });
            return true;
        } catch (e) {
            muda(t.numero, { lendo: '', erro: erroDe(e) });
            if (e instanceof ProblemaExtensao || e?.message === 'sem_extensao') throw e;
            return false;
        }
    };

    const lerNovos = async () => {
        const fila = (tarefas || []).filter((t) => t.situacao_sigo === 'novo' && !lidos[t.numero]?.proposta);
        if (!fila.length) { toast.info('Todos os PGEAs novos já foram lidos.'); return; }
        parar.current = false; setProblema('');
        setLote({ feitos: 0, total: fila.length });
        try {
            for (let i = 0; i < fila.length && !parar.current; i++) {
                await lerUm(fila[i]);
                setLote({ feitos: i + 1, total: fila.length });
                const espera = (cfg.intervaloSegundos || 0) * 1000;
                if (espera && i < fila.length - 1) await new Promise((ok) => setTimeout(ok, espera));
            }
        } catch (e) { setProblema(erroDe(e)); } finally { setLote(null); }
    };

    const lerSozinho = async (t) => {
        setAberto(t.numero); setProblema('');
        try { await lerUm(t); } catch (e) { setProblema(erroDe(e)); }
    };

    const analisarColado = async (t, texto) => {
        muda(t.numero, { lendo: 'Analisando o texto colado', erro: '' });
        try {
            const documentos = [{ nome: 'Texto colado', texto }];
            const { proposta } = await servidor('analisar', { tarefa: t, documentos });
            muda(t.numero, { proposta, documentos, html: '', lendo: '' });
        } catch (e) { muda(t.numero, { lendo: '', erro: erroDe(e) }); }
    };

    const sugerir = async (t) => {
        const l = lidos[t.numero] || {};
        muda(t.numero, { iaLendo: true });
        try {
            const { sugestao } = await servidor('sugerir', { tarefa: t, html: l.html || '', documentos: l.documentos || [] });
            muda(t.numero, { sugestao, iaLendo: false });
        } catch (e) { muda(t.numero, { iaLendo: false }); toast.error(erroDe(e)); }
    };

    const porDeLado = async (t, ignorar) => {
        try {
            await servidor('ignorar', { numero: t.numero, ignorar });
            setTarefas((ts) => ts.map((x) => (x.numero === t.numero
                ? { ...x, situacao_sigo: ignorar ? 'ignorado' : 'novo', motivo: ignorar ? 'Posto de lado agora.' : '' } : x)));
        } catch (e) { toast.error(erroDe(e)); }
    };

    const abrirRegistro = (t, tipo, usarIa) => {
        const l = lidos[t.numero] || {};
        // "Sistema" é uma lista do órgão: usa a grafia dela, senão o campo abre vazio.
        const sistemas = organization.expedienteSettings?.systems || ['SIM'];
        const sistema = sistemas.find((s) => s.toLowerCase() === String(cfg?.sistemaExpediente || '').toLowerCase()) || cfg?.sistemaExpediente;
        setRegistrar({ tipo, numero: t.numero, inicial: paraFormulario(tipo, t, l.proposta, { sistema, ia: usarIa ? l.sugestao : null }) });
    };

    const registrado = () => {
        const n = registrar?.numero;
        setTarefas((ts) => ts.map((x) => (x.numero === n ? { ...x, situacao_sigo: 'registrado', registros: [{ modulo: registrar.tipo === 'consulta' ? 'consultas' : 'expedientes' }] } : x)));
        setRegistrar(null);
    };

    const contagem = useMemo(() => {
        const c = { novo: 0, registrado: 0, fora: 0, ignorado: 0 };
        for (const t of tarefas || []) c[t.situacao_sigo] = (c[t.situacao_sigo] || 0) + 1;
        return c;
    }, [tarefas]);
    const visiveis = (tarefas || []).filter((t) => filtro === 'todos' || t.situacao_sigo === filtro);
    const modulos = conf?.modulos || {};

    return (
        <>
            <Dialog open={open} onOpenChange={(v) => { if (!v) parar.current = true; setOpen(v); }}>
                <DialogContent className="max-w-6xl max-h-[92vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2"><Inbox className="w-5 h-5" /> Buscar no SIM</DialogTitle>
                        <DialogDescription>
                            Lê as suas Tarefas no SIM com o seu login (pela extensão deste navegador ou pelo Conector de PC), mostra o que ainda não está em Consultas ou Expedientes
                            e propõe os campos. Nada é gravado sem você conferir no formulário.
                        </DialogDescription>
                    </DialogHeader>

                    {!conf && !problema && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Carregando a configuração…</p>}

                    <div className="flex flex-wrap items-end gap-3">
                        <div className="space-y-1">
                            <Label htmlFor="sim-modo">Ler o SIM pela</Label>
                            <Select value={modo} onValueChange={escolherModo}>
                                <SelectTrigger id="sim-modo" className="w-64"><SelectValue placeholder="Escolha" /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="extensao">Extensão deste navegador</SelectItem>
                                    <SelectItem value="pc">Conector de PC</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        {modo === 'pc' && !!computadores?.length && (
                            <div className="space-y-1">
                                <Label htmlFor="sim-computador">Computador</Label>
                                <Select value={computador} onValueChange={setComputador}>
                                    <SelectTrigger id="sim-computador" className="w-64"><SelectValue placeholder="Escolha" /></SelectTrigger>
                                    <SelectContent>
                                        {computadores.map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                        )}
                    </div>
                    {modo === 'pc' && computadores && !computadores.length && (
                        <Alert><AlertDescription>
                            Você não tem computador pareado. <a className="font-medium underline" href={linkMeusComputadores(orgId)}>Parear em Perfil › Meus computadores</a> e volte aqui.
                        </AlertDescription></Alert>
                    )}
                    {modo === 'pc' && conectorAntigo && (
                        <Alert><AlertDescription>
                            O conector de “{escolhido.nome}” é a versão {escolhido.versao || 'antiga'}; a leitura do SIM precisa da {CONECTOR_SIM_MINIMO} ou mais nova.
                            Rode o instalador de novo nesse computador (<a className="font-medium underline" href={linkMeusComputadores(orgId)}>Perfil › Meus computadores</a>).
                        </AlertDescription></Alert>
                    )}
                    {modo === 'pc' && escolhido && !conectorAntigo && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            O conector abre o SIM na janela do navegador dele (a mesma do eproc). Na primeira vez, entre no SIM nessa janela com o seu login.
                        </p>
                    )}

                    {modo === 'extensao' && versao === '' && (
                        <Alert><AlertDescription>{SEM_EXTENSAO} Sem a extensão, use “Colar a lista” e cole o texto do Registro em cada PGEA.</AlertDescription></Alert>
                    )}
                    {modo === 'extensao' && versao && !extensaoOk && (
                        <Alert><AlertDescription>
                            A extensão deste navegador é a {versao}; a Entrada do SIM precisa da {EXTENSAO_SIM_MINIMA} ou mais nova. Baixe a versão atual
                            (Central de Ajuda › Entrada do SIM), atualize e recarregue esta página.
                        </AlertDescription></Alert>
                    )}
                    {modo === 'extensao' && !extensaoOk && versao !== undefined && (
                        <p className="text-sm">
                            <a className="font-medium underline" href="/laboratorio/sigo-eproc-extensao.zip" download>Baixar a extensão (.zip)</a>
                            {' '}e instalar em edge://extensions ou chrome://extensions (modo de desenvolvedor › Carregar sem compactação, com a pasta descompactada).
                        </p>
                    )}
                    {problema && <Alert variant="destructive"><AlertDescription role="alert">{problema}</AlertDescription></Alert>}

                    {cfg && (
                        <div className="space-y-4">
                            <div className="flex flex-wrap items-center gap-2">
                                <Button onClick={lerLista} disabled={!podeLerSim || lendoLista || !!lote}>
                                    {lendoLista ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <ListChecks className="w-4 h-4 mr-2" />}
                                    Ler a lista do SIM
                                </Button>
                                <Button variant="outline" onClick={() => setColar((v) => !v)} disabled={lendoLista || !!lote}>
                                    <ClipboardPaste className="w-4 h-4 mr-2" /> Colar a lista
                                </Button>
                                {tarefas && (lote ? (
                                    <Button variant="outline" onClick={() => { parar.current = true; }}>
                                        <Pause className="w-4 h-4 mr-2" /> Pausar depois deste
                                    </Button>
                                ) : (
                                    <Button variant="outline" onClick={lerNovos} disabled={!podeLerSim || !contagem.novo}>
                                        <Play className="w-4 h-4 mr-2" /> Ler os novos ({contagem.novo})
                                    </Button>
                                ))}
                            </div>

                            {colar && (
                                <div className="space-y-2 rounded-lg border p-3">
                                    <Label htmlFor="sim-colar">No SIM, abra Tarefas, role a lista até o fim, selecione tudo (Ctrl+A), copie (Ctrl+C) e cole aqui.</Label>
                                    <Textarea id="sim-colar" rows={6} value={textoColado} onChange={(e) => setTextoColado(e.target.value)} />
                                    <Button size="sm" onClick={usarColado} disabled={!textoColado.trim() || lendoLista}>Conferir a lista colada</Button>
                                </div>
                            )}

                            {lote && (
                                <div className="space-y-1" aria-live="polite">
                                    <Progress value={(lote.feitos / lote.total) * 100} />
                                    <p className="text-xs text-slate-500">{lote.feitos} de {lote.total} PGEAs lidos.</p>
                                </div>
                            )}

                            {tarefas && (
                                <>
                                    <div className="flex flex-wrap gap-2" role="group" aria-label="Mostrar">
                                        {[['novo', 'Novos'], ['registrado', 'Já no SIGO'], ['fora', 'Fora da entrada'], ['ignorado', 'Postos de lado'], ['todos', 'Todos']].map(([k, r]) => (
                                            <Button key={k} size="sm" variant={filtro === k ? 'default' : 'outline'} aria-pressed={filtro === k} onClick={() => setFiltro(k)}>
                                                {r} ({k === 'todos' ? tarefas.length : contagem[k] || 0})
                                            </Button>
                                        ))}
                                    </div>
                                    {!visiveis.length ? (
                                        <p className="text-sm text-slate-500 py-6 text-center">Nada aqui.</p>
                                    ) : (
                                        <Table>
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead className="w-8" />
                                                    <TableHead>PGEA</TableHead>
                                                    <TableHead>Descrição</TableHead>
                                                    <TableHead>Escaninho</TableHead>
                                                    <TableHead>Desde</TableHead>
                                                    <TableHead>Situação</TableHead>
                                                    <TableHead className="text-right">Ações</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {visiveis.map((t) => (
                                                    <Linha
                                                        key={t.numero} t={t} l={lidos[t.numero] || {}} aberto={aberto === t.numero}
                                                        alternar={() => setAberto((a) => (a === t.numero ? null : t.numero))}
                                                        podeLer={podeLerSim && !lote} ia={conf.ia} modulos={modulos} tipoDoPainel={tipoDoPainel}
                                                        ler={() => lerSozinho(t)} colado={(txt) => analisarColado(t, txt)} sugerir={() => sugerir(t)}
                                                        porDeLado={(v) => porDeLado(t, v)} registrar={(tipo, ia) => abrirRegistro(t, tipo, ia)}
                                                    />
                                                ))}
                                            </TableBody>
                                        </Table>
                                    )}
                                </>
                            )}
                        </div>
                    )}
                </DialogContent>
            </Dialog>

            {registrar?.tipo === 'consulta' && (
                <CreateProcessDialog open setOpen={(v) => !v && setRegistrar(null)} organization={organization} members={members} inicial={registrar.inicial} onSuccess={registrado} />
            )}
            {registrar?.tipo === 'expediente' && (
                <CreateExpedienteDialog open setOpen={(v) => !v && setRegistrar(null)} organization={organization} members={members} inicial={registrar.inicial} onSuccess={registrado} />
            )}
        </>
    );
}

function Linha({ t, l, aberto, alternar, podeLer, ia, modulos, tipoDoPainel, ler, colado, sugerir, porDeLado, registrar }) {
    const [txt, cls] = SITUACAO[t.situacao_sigo] || SITUACAO.novo;
    const [colando, setColando] = useState(false);
    const [texto, setTexto] = useState('');
    const p = l.proposta;
    const sugerido = p?.tipo?.tipo || tipoDoPainel || 'consulta';
    const ondeEsta = (t.registros || []).map((r) => MODULO[r.modulo] || r.modulo).join(' e ');

    return (
        <>
            <TableRow>
                <TableCell>
                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={alternar} aria-expanded={aberto} aria-label={`Detalhes do PGEA ${t.numero}`}>
                        {aberto ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </Button>
                </TableCell>
                <TableCell className="font-mono text-xs whitespace-nowrap">{t.numero}</TableCell>
                <TableCell className="text-sm max-w-[22rem]">
                    <span className="line-clamp-2">{t.descricao}</span>
                    {l.lendo && <span className="flex items-center gap-1 text-xs text-slate-500"><Loader2 className="w-3 h-3 animate-spin" /> {l.lendo}…</span>}
                    {l.erro && <span className="block text-xs text-red-600">{l.erro}</span>}
                </TableCell>
                <TableCell className="text-xs">{t.escaninho || '—'}</TableCell>
                <TableCell className="text-xs whitespace-nowrap">{dataBr(t.desde)}</TableCell>
                <TableCell>
                    <Badge className={`text-[10px] ${cls}`}>{txt}</Badge>
                    {t.situacao_sigo === 'registrado' && ondeEsta && <span className="block text-[11px] text-slate-500">em {ondeEsta}</span>}
                    {t.motivo && t.situacao_sigo !== 'registrado' && <span className="block text-[11px] text-slate-500">{t.motivo}</span>}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                    {t.situacao_sigo !== 'registrado' && (
                        <Button size="sm" variant="outline" onClick={ler} disabled={!podeLer || !!l.lendo}>
                            <FileSearch className="w-4 h-4 mr-1" /> {p ? 'Ler de novo' : 'Ler'}
                        </Button>
                    )}
                </TableCell>
            </TableRow>
            {aberto && (
                <TableRow className="bg-slate-50 dark:bg-slate-900/40 hover:bg-slate-50">
                    <TableCell />
                    <TableCell colSpan={6} className="space-y-3 py-3">
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                            {[t.tarefa, t.origem, t.grupo && `Grupo: ${t.grupo}`].filter(Boolean).join(' · ')}
                        </p>
                        {!p && !l.lendo && t.situacao_sigo !== 'registrado' && (
                            <p className="text-sm text-slate-500">Ainda não lido. Use “Ler” ou cole o texto do documento de entrada (o “Registro”).</p>
                        )}
                        {p && <Proposta p={p} sugestao={l.sugestao} />}

                        {t.situacao_sigo !== 'registrado' && (
                            <div className="flex flex-wrap gap-2">
                                {modulos.consultas && (
                                    <Button size="sm" variant={sugerido === 'consulta' ? 'default' : 'outline'} onClick={() => registrar('consulta', false)}>Registrar como consulta</Button>
                                )}
                                {modulos.expedientes && (
                                    <Button size="sm" variant={sugerido === 'expediente' ? 'default' : 'outline'} onClick={() => registrar('expediente', false)}>Registrar como expediente</Button>
                                )}
                                {l.sugestao?.tipo && (modulos[l.sugestao.tipo === 'consulta' ? 'consultas' : 'expedientes']) && (
                                    <Button size="sm" variant="outline" onClick={() => registrar(l.sugestao.tipo, true)}>
                                        <Sparkles className="w-4 h-4 mr-1" /> Registrar com a sugestão da IA
                                    </Button>
                                )}
                                {ia && p && (
                                    <Button size="sm" variant="outline" onClick={sugerir} disabled={l.iaLendo}>
                                        {l.iaLendo ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Sparkles className="w-4 h-4 mr-1" />} Pedir sugestão à IA
                                    </Button>
                                )}
                                <Button size="sm" variant="ghost" onClick={() => setColando((v) => !v)}>
                                    <ClipboardPaste className="w-4 h-4 mr-1" /> Colar texto do documento
                                </Button>
                                {t.situacao_sigo === 'ignorado' ? (
                                    <Button size="sm" variant="ghost" onClick={() => porDeLado(false)}><Eye className="w-4 h-4 mr-1" /> Trazer de volta</Button>
                                ) : (
                                    <Button size="sm" variant="ghost" onClick={() => porDeLado(true)}><EyeOff className="w-4 h-4 mr-1" /> Pôr de lado</Button>
                                )}
                            </div>
                        )}
                        {colando && (
                            <div className="space-y-2">
                                <Label htmlFor={`colar-${t.numero}`}>Texto do documento de entrada (copie do visualizador do SIM)</Label>
                                <Textarea id={`colar-${t.numero}`} rows={5} value={texto} onChange={(e) => setTexto(e.target.value)} />
                                <Button size="sm" disabled={!texto.trim() || !!l.lendo} onClick={() => { colado(texto); setColando(false); }}>Analisar o texto</Button>
                            </div>
                        )}
                    </TableCell>
                </TableRow>
            )}
        </>
    );
}

function Proposta({ p, sugestao }) {
    const tipo = p.tipo || {};
    return (
        <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">Tipo:</span>
                <span>{tipo.tipo === 'expediente' ? 'Expediente' : tipo.tipo === 'consulta' ? 'Consulta' : 'indefinido'}</span>
                <Certeza c={tipo.certeza} />
                {tipo.motivo && <span className="text-xs text-slate-500">{tipo.motivo}</span>}
            </div>
            <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[10rem_1fr]">
                {ROTULOS.map(([k, r]) => {
                    const c = p.campos?.[k] || {};
                    const s = sugestao?.[k];
                    return (
                        <React.Fragment key={k}>
                            <dt className="text-slate-500">{r}</dt>
                            <dd className="min-w-0">
                                <span className="flex flex-wrap items-center gap-2">
                                    <span className={c.valor ? '' : 'text-slate-400'}>{k === 'entrada' ? dataBr(c.valor) || '—' : c.valor || '—'}</span>
                                    <Certeza c={c.certeza} />
                                </span>
                                {c.trecho && <span className="block text-xs text-slate-500 italic line-clamp-2" title={c.trecho}>“{c.trecho}”</span>}
                                {s && s !== c.valor && <span className="block text-xs text-violet-700 dark:text-violet-300"><Sparkles className="inline w-3 h-3 mr-1" />IA: {s}</span>}
                            </dd>
                        </React.Fragment>
                    );
                })}
            </dl>
            {sugestao && (
                <p className="text-xs text-violet-700 dark:text-violet-300">
                    IA ({sugestao.modelo}) sugere {sugestao.tipo || 'tipo indefinido'}{sugestao.motivo ? `: ${sugestao.motivo}` : ''}. É só sugestão; confira antes de usar.
                </p>
            )}
            <p className={`text-xs ${p.leitura && (p.leitura.eventos === 0 || p.leitura.documentos < p.leitura.previstos) ? 'text-amber-700 dark:text-amber-300' : 'text-slate-500'}`}>
                {p.leitura && `${p.leitura.eventos} evento(s) na página do PGEA; ${p.leitura.documentos} de ${p.leitura.previstos} documento(s) lido(s). `}
                Lidos {p.lido?.caracteres || 0} caracteres{p.lido?.documento ? ' (com documento)' : ' (sem documento, só a página do PGEA)'}.
            </p>
            {!!p.avisos?.length && (
                <ul className="list-disc pl-5 text-xs text-amber-700 dark:text-amber-300">
                    {p.avisos.map((a, i) => <li key={i}>{a}</li>)}
                </ul>
            )}
        </div>
    );
}
