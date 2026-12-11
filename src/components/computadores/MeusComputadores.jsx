import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, ChevronDown, ChevronRight, Copy, Download, Laptop, Loader2, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { orgComputadores } from '@/services/functionsService';
import { sistemaDoNavegador, linhaUnix, arquivoWindows } from '@/lib/instaladorConector';

/**
 * Meus computadores (docs/COMPUTADORES.md): parear, aprovar comandos, revogar e baixar o instalador do
 * Conector de PC. Fica no Perfil de cada pessoa e não depende do Laboratório: o computador serve à
 * leitura do eproc na Jurimetria, às pastas da rede do Acervo e aos scripts, conforme o que o órgão liga.
 */

export const dataHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
const carregando = <div role="status" className="flex items-center gap-2 py-3 text-sm text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</div>;
const vazio = (t) => <p className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">{t}</p>;
const cartao = 'rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900';

/** Executa uma chamada com estado de ocupado e toast; devolve o resultado ou null. */
export function useComputadores(orgId) {
    const [ocupado, setOcupado] = useState('');
    const chamar = async (chave, action, extra, ok) => {
        setOcupado(chave);
        try {
            const r = await orgComputadores(orgId, action, extra);
            if (ok) toast.success(ok);
            return r;
        } catch (e) {
            toast.error(e?.message || 'Não foi possível concluir.');
            return null;
        } finally { setOcupado(''); }
    };
    return { ocupado, chamar };
}

const SIT_CMD = { aguardando: 'Aguarda sua aprovação', na_fila: 'Na fila (o computador busca em até 10 s)', executando: 'Executando', concluido: 'Concluído', falhou: 'Falhou', cancelado: 'Cancelado', recusado: 'Recusado' };
const COR_CMD = { aguardando: 'text-amber-800 dark:text-amber-300', concluido: 'text-emerald-700 dark:text-emerald-300', falhou: 'text-red-700 dark:text-red-300' };
const NOME_POL = { criar_pasta: 'Criar pasta', mover: 'Mover arquivo', renomear: 'Renomear arquivo' };
const resumoPasso = (p) => ({
    listar: `listar ${p.pasta}`, ler: `ler ${p.arquivo}`, criar_pasta: `criar a pasta ${p.pasta}`, mover: `mover ${p.de} para ${p.para}`,
    renomear: `renomear ${p.arquivo} para ${p.novo_nome}`, abrir: `abrir ${p.url}`, extrair: 'extrair um trecho', resultado: 'montar o resultado',
}[p.tipo] || p.tipo);

function Copiar({ texto, rotulo }) {
    return <Button size="sm" variant="ghost" className="h-7 gap-1 px-2" onClick={() => navigator.clipboard?.writeText(texto).then(() => toast.success('Copiado.'), () => toast.error('Não deu para copiar.'))} aria-label={`Copiar ${rotulo}`}><Copy className="h-3.5 w-3.5" aria-hidden /> Copiar</Button>;
}

function Pareamento({ orgId, fechar }) {
    const { ocupado, chamar } = useComputadores(orgId);
    const [c, setC] = useState(null);
    useEffect(() => { chamar('cod', 'pc_codigo', {}).then((r) => (r ? setC(r) : fechar())); }, []);
    const [so, setSo] = useState(() => sistemaDoNavegador(navigator.userAgent, navigator.platform));
    const dados = c ? { site: window.location.origin, codigo: c.codigo, servidor: c.endereco } : null;
    const cmd = c ? `node conector-pc.mjs parear ${c.codigo} --servidor ${c.endereco}` : '';
    const baixarWindows = () => {
        const url = URL.createObjectURL(new Blob([arquivoWindows(dados)], { type: 'application/octet-stream' }));
        const a = Object.assign(document.createElement('a'), { href: url, download: 'Instalar Conector do SIGO.cmd' });
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
    };
    const SO_NOME = { windows: 'Windows', mac: 'Mac', linux: 'Linux' };
    return (
        <Dialog open onOpenChange={(o) => !o && fechar()}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Instalar o conector neste computador</DialogTitle>
                    <DialogDescription>Não precisa de administrador. O instalador já leva o código deste computador, que vale 10 minutos e uma vez só. O conector só mexe nas pastas que você autorizar nele.</DialogDescription>
                </DialogHeader>
                {!c || ocupado ? carregando : (
                    <div className="space-y-4 text-sm text-slate-800 dark:text-slate-100">
                        <div role="group" aria-label="Sistema do computador" className="flex flex-wrap gap-2">
                            {Object.entries(SO_NOME).map(([k, n]) => (
                                <Button key={k} id={`pc-so-${k}`} size="sm" variant={so === k ? 'default' : 'outline'} aria-pressed={so === k} onClick={() => setSo(k)}>{n}</Button>
                            ))}
                        </div>
                        {so === 'windows' ? (
                            <ol className="list-decimal space-y-3 pl-5">
                                <li>
                                    <Button id="pc-baixar-instalador" className="gap-1.5" onClick={baixarWindows}><Download className="h-4 w-4" aria-hidden /> Baixar o instalador</Button>
                                </li>
                                <li>Abra o arquivo <strong>Instalar Conector do SIGO</strong> (na barra de downloads ou na pasta Downloads). Se o Windows avisar, clique em <em>Mais informações › Executar assim mesmo</em> ou <em>Executar</em>.</li>
                                <li>Escolha a pasta de trabalho na janela que abrir (ou cancele para pular). Pronto: o conector fica ligado e volta sozinho quando você entra no Windows.</li>
                            </ol>
                        ) : (
                            <ol className="list-decimal space-y-3 pl-5">
                                <li>Abra o <strong>Terminal</strong>{so === 'mac' ? ' (Command + Espaço, digite Terminal e Enter)' : ''}.</li>
                                <li>Cole esta linha e tecle Enter:
                                    <div className="mt-1 flex items-start gap-1"><code id="pc-linha-unix" className="block flex-1 break-all rounded bg-slate-100 p-2 text-xs dark:bg-slate-800">{linhaUnix(dados)}</code><Copiar texto={linhaUnix(dados)} rotulo="a linha de instalação" /></div>
                                </li>
                                <li>Escolha a pasta de trabalho quando ele perguntar. Pronto: o conector fica ligado e volta sozinho quando você entra no computador.</li>
                            </ol>
                        )}
                        <p className="text-xs text-slate-600 dark:text-slate-300">Código: <span className="font-mono text-base font-semibold tracking-widest" data-codigo={c.codigo}>{c.codigo}</span> · vence {dataHora(c.expira_em)}. O computador aparece nesta lista em seguida. Para autorizar outra pasta depois: menu Iniciar › SIGO › <em>Conector do SIGO - autorizar pasta</em> (no Mac e no Linux, o comando que o instalador mostra no fim).</p>
                        <details className="rounded border border-slate-200 p-2 text-xs dark:border-slate-700">
                            <summary className="cursor-pointer font-medium">Instalação manual (TI)</summary>
                            <ol className="mt-2 list-decimal space-y-2 pl-5">
                                <li>Com o <a className="underline" href="https://nodejs.org" target="_blank" rel="noopener noreferrer">Node.js</a> 18 ou mais novo, baixe o conector:
                                    <a className="ml-2 inline-flex items-center gap-1 font-medium text-indigo-700 underline dark:text-indigo-300" href="/laboratorio/conector-pc.mjs" download="conector-pc.mjs"><Download className="h-3.5 w-3.5" aria-hidden /> Baixar o conector</a>
                                </li>
                                <li>Pareie: <div className="mt-1 flex items-start gap-1"><code className="block flex-1 break-all rounded bg-slate-100 p-2 dark:bg-slate-800">{cmd}</code><Copiar texto={cmd} rotulo="o comando de pareamento" /></div></li>
                                <li>Autorize a pasta: <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">node conector-pc.mjs pastas adicionar "CAMINHO"</code> e deixe rodando: <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">node conector-pc.mjs</code>.</li>
                            </ol>
                        </details>
                    </div>
                )}
                <DialogFooter><Button onClick={fechar}>Pronto</Button></DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function Comando({ orgId, d, c, depois }) {
    const { ocupado, chamar } = useComputadores(orgId);
    const fazer = async (action, extra, ok) => { if (await chamar(action, action, { dispositivo: d.id, comando: c.id, ...extra }, ok)) depois(); };
    return (
        <li className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700" data-comando={c.id}>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-medium text-slate-900 dark:text-white">{c.script_nome}</span>
                <span className={`font-medium ${COR_CMD[c.situacao] || 'text-slate-700 dark:text-slate-200'}`}>{SIT_CMD[c.situacao] || c.situacao}</span>
                <span className="text-slate-600 dark:text-slate-300">{dataHora(c.criado_em)}{c.automacao ? ' · ação automática' : ''}{c.desfeito ? ' · desfeito' : ''}</span>
            </div>
            <ul className="mt-1 list-disc pl-5 text-slate-700 dark:text-slate-200">{c.passos.map((p, i) => <li key={i}>{resumoPasso(p)}</li>)}</ul>
            {c.situacao === 'aguardando' && (
                <div className="mt-2 flex flex-wrap gap-2">
                    <Button size="sm" className="gap-1.5" disabled={!!ocupado} onClick={() => fazer('pc_decidir', { decisao: 'uma_vez' }, 'Aprovado só desta vez.')}><Check className="h-3.5 w-3.5" aria-hidden /> Aprovar só desta vez</Button>
                    <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => fazer('pc_decidir', { decisao: 'sempre' }, 'Aprovado; esses tipos de passo não perguntam mais neste computador.')}>Aprovar sempre</Button>
                    <Button size="sm" variant="ghost" disabled={!!ocupado} onClick={() => fazer('pc_decidir', { decisao: 'recusar' }, 'Recusado.')}>Recusar</Button>
                </div>
            )}
            {c.erro && <p className="mt-1 text-red-700 dark:text-red-300">{c.erro}</p>}
            {c.resultado && <details className="mt-1"><summary className="cursor-pointer text-slate-600 dark:text-slate-300">Resultado</summary><pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2 text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-100">{c.resultado}</pre></details>}
            {c.desfazer > 0 && !c.desfeito && <Button size="sm" variant="outline" className="mt-2 gap-1.5" disabled={!!ocupado} onClick={() => fazer('pc_desfazer', {}, 'Desfazer enviado ao computador.')}><Undo2 className="h-3.5 w-3.5" aria-hidden /> Desfazer</Button>}
        </li>
    );
}

export default function MeusComputadores({ orgId }) {
    const q = useQuery({
        queryKey: ['meus-computadores', orgId], queryFn: () => orgComputadores(orgId, 'pc_meus'), retry: false,
        refetchInterval: (qq) => ((qq.state.data?.dispositivos || []).some((d) => d.comandos.some((c) => ['na_fila', 'executando'].includes(c.situacao))) ? 4000 : 30_000),
    });
    const [parear, setParear] = useState(false);
    const [revogar, setRevogar] = useState(null);
    const [abertos, setAbertos] = useState({});
    const { ocupado, chamar } = useComputadores(orgId);
    if (q.isLoading) return carregando;
    if (q.isError) return <ErroQuery q={q} />;
    const { pc_ligado: ligado, dispositivos, capacidades = [] } = q.data;
    const usos = capacidades.filter((c) => c.ligada);
    return (
        <div className="space-y-3">
            {!ligado && <Alert><AlertDescription>O Conector de PC está desligado no órgão. Quem administra o órgão liga em Painel Administrativo › Computadores do órgão.</AlertDescription></Alert>}
            <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1 space-y-1 text-sm text-slate-600 dark:text-slate-300">
                    <p>O Conector de PC é um programa pequeno que roda no seu computador com o seu login. O SIGO nunca entra no seu computador: é o conector que busca o que fazer, e ele pede sua aprovação antes de alterar arquivos.</p>
                    {usos.length > 0 && <p>Neste órgão ele serve para: {usos.map((c) => `${c.nome.toLowerCase()} (${c.onde})`).join('; ')}.</p>}
                </div>
                <Button size="sm" className="gap-1.5" disabled={!ligado} onClick={() => setParear(true)} id="pc-parear"><Laptop className="h-4 w-4" aria-hidden /> Instalar em um computador</Button>
            </div>
            {!dispositivos.length ? vazio('Nenhum computador pareado.') : (
                <ul className="space-y-3">
                    {dispositivos.map((d) => {
                        const aguardando = d.comandos.filter((c) => c.situacao === 'aguardando').length;
                        const aberto = abertos[d.id] ?? d.comandos.some((c) => ['aguardando', 'na_fila', 'executando'].includes(c.situacao));
                        return (
                            <li key={d.id} className={cartao}>
                                <div className="flex flex-wrap items-center gap-2">
                                    <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${d.online ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                                    <h4 className="font-semibold text-slate-900 dark:text-white">{d.nome}</h4>
                                    <span className="text-xs text-slate-600 dark:text-slate-300">{d.online ? 'Conectado' : `Visto por último ${dataHora(d.ultimo_contato) || 'nunca'}`}{d.sistema ? ` · ${d.sistema}` : ''}{d.versao ? ` · conector ${d.versao}` : ''}</span>
                                    {aguardando > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200">{aguardando} aguardando aprovação</span>}
                                    <Button size="sm" variant="ghost" className="ml-auto text-red-700 dark:text-red-300" onClick={() => setRevogar(d)}>Revogar</Button>
                                </div>
                                <fieldset className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-700 dark:text-slate-200">
                                    <legend className="sr-only">Quando perguntar antes de alterar arquivos</legend>
                                    {Object.entries(NOME_POL).map(([k, n]) => (
                                        <label key={k} className="flex items-center gap-1">{n}:
                                            <select className="rounded border border-slate-300 bg-white px-1 py-0.5 dark:border-slate-600 dark:bg-slate-900" value={d.politica[k]} disabled={!!ocupado}
                                                onChange={async (e) => { if (await chamar('pol', 'pc_politica', { dispositivo: d.id, politica: { ...d.politica, [k]: e.target.value } }, 'Salvo.')) q.refetch(); }}>
                                                <option value="perguntar">perguntar</option><option value="sempre">sempre permitir</option>
                                            </select>
                                        </label>
                                    ))}
                                </fieldset>
                                <Button size="sm" variant="ghost" className="mt-2 gap-1 px-1" aria-expanded={aberto} onClick={() => setAbertos({ ...abertos, [d.id]: !aberto })}>
                                    {aberto ? <ChevronDown className="h-4 w-4" aria-hidden /> : <ChevronRight className="h-4 w-4" aria-hidden />} Comandos ({d.comandos.length})
                                </Button>
                                {aberto && (d.comandos.length ? <ul className="mt-2 space-y-2">{d.comandos.map((c) => <Comando key={c.id} orgId={orgId} d={d} c={c} depois={() => { setAbertos((x) => ({ ...x, [d.id]: true })); q.refetch(); }} />)}</ul> : vazio('Nenhum comando de script ainda. A leitura do eproc aparece na tela do fechamento do mês, na Jurimetria.'))}
                            </li>
                        );
                    })}
                </ul>
            )}
            {parear && <Pareamento orgId={orgId} fechar={() => { setParear(false); q.refetch(); }} />}
            <Dialog open={!!revogar} onOpenChange={(o) => !o && setRevogar(null)}>
                <DialogContent>
                    <DialogHeader><DialogTitle>Revogar "{revogar?.nome}"?</DialogTitle><DialogDescription>O computador deixa de receber comandos na hora. Para usar de novo, pareie outra vez.</DialogDescription></DialogHeader>
                    <DialogFooter>
                        <Button variant="ghost" onClick={() => setRevogar(null)}>Cancelar</Button>
                        <Button variant="destructive" disabled={!!ocupado} onClick={async () => { if (await chamar('rev', 'pc_revogar', { dispositivo: revogar.id }, 'Computador revogado.')) { setRevogar(null); q.refetch(); } }}>Revogar</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

