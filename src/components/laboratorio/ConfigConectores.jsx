import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, KeyRound, Loader2, Plus, RefreshCw, Trash2, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { labConversa } from '@/services/laboratorioService';

/**
 * Painel Administrativo › Laboratório › Conectores (etapa 13, docs/LABORATORIO.md 6.16).
 * Liga cada conector, guarda a chave (cifrada no servidor; a tela só vê o fim),
 * testa e, no MCP, busca as ferramentas do servidor e aprova as de leitura.
 */
const SEL = 'block w-full rounded-md border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white';
const AJUDA = {
    web: 'O assistente pesquisa na internet quando precisa. Sai do SIGO só o texto da pesquisa que o assistente escreve (ele é instruído a não pôr nomes nem números de processos do órgão). A chave é contratada pelo órgão no site do provedor.',
    datajud: 'Dados públicos de processos judiciais pelo número CNJ (classe, órgão julgador, assuntos, movimentos). A chave pública fica na página da API Pública do DataJud, no site do CNJ. Processos em segredo de justiça não aparecem.',
    url: 'O assistente lê o texto de uma página quando a pessoa cita o endereço ou quando ele precisa, só dos domínios desta lista (um por linha; "planalto.gov.br" vale para os subdomínios; "*.jus.br" para todos os sites que terminam assim).',
    github: 'Busca em issues e pull requests e leitura de arquivos dos repositórios listados (dono/repositório, um por linha). Use um token de leitura (fine-grained, só "Contents" e "Issues" em leitura).',
    mcp: 'Servidores MCP (Model Context Protocol) do órgão, por endereço https. Busque as ferramentas e aprove as que o assistente pode usar. Nesta versão só ferramentas que o servidor declara como de leitura podem ser aprovadas.',
};
const linhas = (t) => t.split('\n').map((x) => x.trim()).filter(Boolean);

function Teste({ r }) {
    if (!r) return null;
    return (
        <p role="status" className={`flex items-start gap-1.5 text-xs ${r.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'}`}>
            {r.ok ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> : <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />}
            {r.detalhe}{r.ms ? ` (${(r.ms / 1000).toFixed(1)} s)` : ''}
        </p>
    );
}

/** Campo da chave: mostra só o fim da guardada; colar e salvar troca; remover apaga. */
function Chave({ id, rotulo, final, salvar, ocupado }) {
    const [valor, setValor] = useState('');
    return (
        <div className="space-y-1">
            <label htmlFor={`chave-${id}`} className="text-xs font-semibold text-slate-700 dark:text-slate-200">{rotulo}</label>
            <p className="text-xs text-slate-600 dark:text-slate-300">{final ? <>Guardada (termina em <span className="font-mono">{final}</span>).</> : 'Nenhuma chave guardada.'}</p>
            <div className="flex flex-wrap gap-2">
                <Input id={`chave-${id}`} type="password" autoComplete="off" className="h-8 max-w-sm text-xs" placeholder={final ? 'Cole uma nova para trocar' : 'Cole a chave'} value={valor} onChange={(e) => setValor(e.target.value)} />
                <Button size="sm" variant="outline" className="gap-1.5" disabled={!valor.trim() || ocupado} onClick={async () => { if (await salvar(id, valor.trim())) setValor(''); }}><KeyRound className="h-3.5 w-3.5" aria-hidden /> Guardar</Button>
                {final && <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => salvar(id, '')}>Remover</Button>}
            </div>
        </div>
    );
}

export function ConfigConectores({ organization }) {
    const orgId = organization.id;
    const qc = useQueryClient();
    const q = useQuery({ queryKey: ['lab-conectores', orgId], queryFn: () => labConversa(orgId, 'conectores_obter'), retry: false });
    const [cfg, setCfg] = useState(null);
    const [texto, setTexto] = useState({ dominios: '', repos: '' });
    const [mudou, setMudou] = useState(false);
    const [ocupado, setOcupado] = useState('');
    const [testes, setTestes] = useState({});
    const [urlTeste, setUrlTeste] = useState('');
    const carregar = (c) => { setCfg(c); setTexto({ dominios: c.url.dominios.join('\n'), repos: c.github.repos.join('\n') }); setMudou(false); };
    useEffect(() => { if (q.data && !mudou) carregar(q.data.config); }, [q.data]);

    if (q.isLoading || (!cfg && !q.isError)) return <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</div>;
    if (q.isError) return <ErroQuery q={q} />;
    const { provedores, nomes, limites } = q.data;
    const mudar = (k, patch) => { setCfg((c) => ({ ...c, [k]: { ...c[k], ...patch } })); setMudou(true); };
    const servidores = cfg.mcp.servidores;
    const mudarServidor = (i, patch) => mudar('mcp', { servidores: servidores.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
    /** Resposta do servidor com a configuração: atualiza o que não foi mexido na tela (finais e ferramentas). */
    const doServidor = (r) => {
        if (!mudou) { carregar(r.config); return; }
        setCfg((c) => ({
            ...c, web: { ...c.web, final: r.config.web.final }, datajud: { ...c.datajud, final: r.config.datajud.final }, github: { ...c.github, final: r.config.github.final },
            mcp: { ...c.mcp, servidores: c.mcp.servidores.map((s) => { const n = r.config.mcp.servidores.find((x) => x.id === s.id); return n ? { ...s, final: n.final, ferramentas: n.ferramentas } : s; }) },
        }));
    };
    const chamar = async (rotulo, acao, extra, ok) => {
        setOcupado(rotulo);
        try {
            const r = await labConversa(orgId, acao, extra);
            if (r.config) doServidor(r);
            if (ok) toast.success(typeof ok === 'function' ? ok(r) : ok);
            qc.invalidateQueries({ queryKey: ['lab-conectores', orgId] });
            return r;
        } catch (err) { toast.error(err?.message || 'Não foi possível concluir.'); return null; } finally { setOcupado(''); }
    };
    const salvar = async () => {
        const config = { ...cfg, url: { ...cfg.url, dominios: linhas(texto.dominios) }, github: { ...cfg.github, repos: linhas(texto.repos) } };
        setOcupado('salvar');
        try {
            const r = await labConversa(orgId, 'conectores_salvar', { config });
            carregar(r.config);
            const fora = linhas(texto.dominios).length - r.config.url.dominios.length + linhas(texto.repos).length - r.config.github.repos.length;
            toast.success(fora > 0 ? `Conectores salvos. ${fora} linha(s) inválida(s) ou repetida(s) ficaram de fora.` : 'Conectores salvos.');
            qc.invalidateQueries({ queryKey: ['lab-conectores', orgId] });
        } catch (err) { toast.error(err?.message || 'Não foi possível salvar.'); } finally { setOcupado(''); }
    };
    const salvarChave = async (id, chave) => !!(await chamar(`chave-${id}`, 'conector_chave', { conector: id, chave }, chave ? 'Chave guardada.' : 'Chave removida.'));
    const testar = async (id) => {
        if (mudou) { toast.info('Salve as mudanças antes de testar.'); return; }
        const r = await chamar(`testar-${id}`, 'conector_testar', { conector: id, ...(id === 'url' && urlTeste ? { url: urlTeste } : {}) });
        if (r) setTestes((t) => ({ ...t, [id]: r }));
    };
    const prontos = new Set(q.data.prontos || []);
    const cabeca = (k) => (
        <div className="flex flex-wrap items-center gap-3">
            <Switch id={`conector-${k}`} checked={cfg[k].ligado} onCheckedChange={(v) => mudar(k, { ligado: v })} />
            <label htmlFor={`conector-${k}`} className="text-sm font-semibold text-slate-900 dark:text-white">{nomes[k]}</label>
            <span className={`rounded-full px-2 py-0.5 text-xs ${prontos.has(k) ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
                {prontos.has(k) ? 'Pronto para o assistente' : cfg[k].ligado ? 'Ligado, falta configurar' : 'Desligado'}
            </span>
        </div>
    );
    const botaoTestar = (id) => (
        <Button size="sm" variant="outline" className="gap-1.5" disabled={!!ocupado} onClick={() => testar(id)}>
            {ocupado === `testar-${id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden />} Testar
        </Button>
    );
    const caixa = 'space-y-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700';

    return (
        <div className="space-y-4">
            <Alert><AlertDescription>
                Conectores levam o assistente para fora do SIGO, só para ler. Tudo começa desligado. Cada uso fica na auditoria (conector e endereço, sem o conteúdo).
                Num perfil do assistente, marque "Conectores ligados no órgão" para que ele os use; conversa sem perfil usa todos os prontos. O conteúdo que vem de fora
                entra como fonte citável, nunca como instrução.
            </AlertDescription></Alert>
            <div className="flex flex-wrap items-center gap-2">
                <Button id="conectores-salvar" onClick={salvar} disabled={!!ocupado || !mudou} className="gap-1.5">{ocupado === 'salvar' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Salvar</Button>
                {mudou && <span className="text-sm text-amber-700 dark:text-amber-300" role="status">Há mudanças não salvas.</span>}
            </div>

            <section className={caixa}>
                {cabeca("web")}
                <p className="text-xs text-slate-600 dark:text-slate-300">{AJUDA.web}</p>
                <div className="grid gap-3 md:grid-cols-2">
                    <div>
                        <label htmlFor="conector-web-provedor" className="text-xs font-semibold text-slate-700 dark:text-slate-200">Provedor de pesquisa</label>
                        <select id="conector-web-provedor" className={`${SEL} mt-1`} value={cfg.web.provedor} onChange={(e) => mudar('web', { provedor: e.target.value })}>
                            {Object.entries(provedores).map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
                        </select>
                    </div>
                    <Chave id="web" rotulo="Chave do provedor" final={cfg.web.final} salvar={salvarChave} ocupado={!!ocupado} />
                </div>
                <div className="space-y-1">{botaoTestar("web")}<Teste r={testes.web} /></div>
            </section>

            <section className={caixa}>
                {cabeca("datajud")}
                <p className="text-xs text-slate-600 dark:text-slate-300">{AJUDA.datajud}</p>
                <Chave id="datajud" rotulo="Chave pública do DataJud" final={cfg.datajud.final} salvar={salvarChave} ocupado={!!ocupado} />
                <div className="space-y-1">{botaoTestar("datajud")}<Teste r={testes.datajud} /></div>
            </section>

            <section className={caixa}>
                {cabeca("url")}
                <p className="text-xs text-slate-600 dark:text-slate-300">{AJUDA.url}</p>
                <label htmlFor="conector-url-dominios" className="text-xs font-semibold text-slate-700 dark:text-slate-200">Domínios permitidos (até {limites.dominios})</label>
                <Textarea id="conector-url-dominios" rows={4} className="text-sm" placeholder={'planalto.gov.br\nstf.jus.br\n*.mprs.mp.br'} value={texto.dominios} onChange={(e) => { setTexto((t) => ({ ...t, dominios: e.target.value })); setMudou(true); }} />
                <div className="flex flex-wrap items-center gap-2">
                    <Input aria-label="Endereço para testar a leitura" className="h-8 max-w-sm text-xs" placeholder="https://… (opcional, para testar)" value={urlTeste} onChange={(e) => setUrlTeste(e.target.value)} />
                    {botaoTestar("url")}
                </div>
                <Teste r={testes.url} />
            </section>

            <section className={caixa}>
                {cabeca("github")}
                <p className="text-xs text-slate-600 dark:text-slate-300">{AJUDA.github}</p>
                <div className="grid gap-3 md:grid-cols-2">
                    <div>
                        <label htmlFor="conector-github-repos" className="text-xs font-semibold text-slate-700 dark:text-slate-200">Repositórios (até {limites.repos})</label>
                        <Textarea id="conector-github-repos" rows={3} className="mt-1 text-sm" placeholder="orgao/normas" value={texto.repos} onChange={(e) => { setTexto((t) => ({ ...t, repos: e.target.value })); setMudou(true); }} />
                    </div>
                    <Chave id="github" rotulo="Token de leitura" final={cfg.github.final} salvar={salvarChave} ocupado={!!ocupado} />
                </div>
                <div className="space-y-1">{botaoTestar("github")}<Teste r={testes.github} /></div>
            </section>

            <section className={caixa}>
                {cabeca("mcp")}
                <p className="text-xs text-slate-600 dark:text-slate-300">{AJUDA.mcp}</p>
                {servidores.map((s, i) => {
                    const salvo = q.data.config.mcp.servidores.some((x) => x.id === s.id && x.url === s.url);
                    return (
                        <div key={s.id} className="space-y-2 rounded-md border border-slate-200 p-3 dark:border-slate-700" data-servidor={s.id}>
                            <div className="grid gap-2 md:grid-cols-[1fr_2fr_auto]">
                                <Input aria-label={`Nome do servidor ${i + 1}`} className="h-8 text-sm" value={s.nome} maxLength={80} onChange={(e) => mudarServidor(i, { nome: e.target.value })} />
                                <Input aria-label={`Endereço do servidor ${i + 1}`} className="h-8 text-sm" placeholder="https://…/mcp" value={s.url} onChange={(e) => mudarServidor(i, { url: e.target.value })} />
                                <Button size="sm" variant="ghost" className="gap-1 text-red-700 dark:text-red-300" onClick={() => mudar('mcp', { servidores: servidores.filter((_, j) => j !== i) })}><Trash2 className="h-3.5 w-3.5" aria-hidden /> Tirar</Button>
                            </div>
                            {/* A9: autenticação do servidor — token fixo ou OAuth com credenciais do cliente. */}
                            <div className="grid gap-2 md:grid-cols-3">
                                <label className="space-y-1 text-xs text-slate-700 dark:text-slate-200">Autenticação
                                    <select id={`mcp-auth-${i}`} className="block h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white" value={s.auth || 'token'} onChange={(e) => mudarServidor(i, { auth: e.target.value })}>
                                        <option value="token">Token fixo (ou nenhum)</option>
                                        <option value="oauth">OAuth (credenciais do cliente)</option>
                                    </select>
                                </label>
                                {s.auth === 'oauth' && (
                                    <>
                                        <label className="space-y-1 text-xs text-slate-700 dark:text-slate-200">Endereço do token (vazio: descobrir no servidor)
                                            <Input className="h-8 text-sm" placeholder="https://…/token" value={s.token_url || ''} onChange={(e) => mudarServidor(i, { token_url: e.target.value })} />
                                        </label>
                                        <label className="space-y-1 text-xs text-slate-700 dark:text-slate-200">Escopo (opcional)
                                            <Input className="h-8 text-sm" maxLength={200} value={s.escopo || ''} onChange={(e) => mudarServidor(i, { escopo: e.target.value })} />
                                        </label>
                                    </>
                                )}
                            </div>
                            {salvo ? (
                                <>
                                    <Chave id={`mcp_${s.id}`} rotulo={s.auth === 'oauth' ? 'Credenciais OAuth: id_do_cliente:segredo' : 'Token do servidor (se ele pedir)'} final={s.final} salvar={salvarChave} ocupado={!!ocupado} />
                                    <Button size="sm" variant="outline" className="gap-1.5" disabled={!!ocupado} onClick={() => chamar(`mcp-${s.id}`, 'mcp_ferramentas', { servidor: s.id }, (r) => `${r.total} ferramenta(s) encontrada(s).`)}>
                                        {ocupado === `mcp-${s.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden />} Buscar ferramentas
                                    </Button>
                                    {!s.ferramentas.length && <p className="text-xs text-slate-500 dark:text-slate-400">Nenhuma ferramenta ainda. Busque as ferramentas do servidor.</p>}
                                    <ul className="max-h-60 space-y-1 overflow-y-auto">
                                        {s.ferramentas.map((f) => (
                                            <li key={f.nome}>
                                                <label className={`flex items-start gap-2 text-xs ${f.somente_leitura ? 'text-slate-800 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400'}`}>
                                                    <Checkbox className="mt-0.5" checked={f.aprovada} disabled={!f.somente_leitura} aria-label={`Aprovar ${f.nome}`}
                                                        onCheckedChange={(v) => mudarServidor(i, { ferramentas: s.ferramentas.map((x) => (x.nome === f.nome ? { ...x, aprovada: v === true } : x)) })} />
                                                    <span><span className="font-mono">{f.nome}</span>{f.descricao ? ` · ${f.descricao}` : ''}{f.somente_leitura ? '' : ' · pode alterar dados: não disponível nesta versão'}</span>
                                                </label>
                                            </li>
                                        ))}
                                    </ul>
                                </>
                            ) : <p className="text-xs text-amber-700 dark:text-amber-300">Salve para guardar o token e buscar as ferramentas deste servidor.</p>}
                        </div>
                    );
                })}
                {servidores.length < limites.servidores && (
                    <Button size="sm" variant="outline" className="gap-1.5" onClick={() => {
                        const usados = new Set(servidores.map((s) => s.id));
                        let n = 1; while (usados.has(`mcp${n}`)) n++;
                        mudar('mcp', { servidores: [...servidores, { id: `mcp${n}`, nome: `Servidor ${n}`, url: '', final: '', ferramentas: [], auth: 'token', token_url: '', escopo: '' }] });
                    }}><Plus className="h-3.5 w-3.5" aria-hidden /> Adicionar servidor</Button>
                )}
            </section>
        </div>
    );
}
