import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ArrowDown, ArrowUp, ArrowUpDown, Download, ExternalLink, KeyRound, Loader2, Plus, Search, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

/**
 * Peças da configuração de IA do Laboratório (docs/LABORATORIO.md, etapa 2),
 * usadas no Painel Administrativo do órgão (modo "orgao") e na Administração da
 * plataforma (modo "plataforma"). `chamar(action, extra)` vai à function do modo;
 * a chave nunca volta do servidor, só o final dela.
 */

export const reais = (n) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dataCurta = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '');
const CAPS = { texto: 'Texto', imagem: 'Imagem', audio: 'Áudio', video: 'Vídeo', embedding: 'Embedding' };
const caixa = 'rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900';

// ── Nota e custo-benefício dos modelos (espelho de functions-v2/src/shared/labNotasModelos.ts) ──────────────
// A nota estimada vem do servidor (`notas_estimadas`); aqui só se escolhe a origem, ordena e compara.
export const USOS_NOTA = [
    { id: 'geral', rotulo: 'Uso geral', dica: 'média ponderada: raciocínio e redação 30% cada, extração e síntese 20% cada' },
    { id: 'extracao', rotulo: 'Extração e triagem', dica: 'triagem, busca de dados, conferência' },
    { id: 'sintese', rotulo: 'Síntese e revisão', dica: 'compilar documentos longos, revisar' },
    { id: 'raciocinio', rotulo: 'Raciocínio jurídico', dica: 'fundamentação, teses, contraditório' },
    { id: 'redacao', rotulo: 'Redação de peças', dica: 'peça longa em português' },
];
const USOS4 = ['extracao', 'sintese', 'raciocinio', 'redacao'];
const PESOS = { extracao: 0.2, sintese: 0.2, raciocinio: 0.3, redacao: 0.3 };
const geralDe = (n) => +USOS4.reduce((s, u) => s + n[u] * PESOS[u], 0).toFixed(1);
const custoTipico = (m) => (m.entrada == null && m.saida == null ? null : ((m.entrada ?? 0) * 3 + (m.saida ?? 0)) / 4);
const valorBruto = (nota, custo) => (nota == null || custo == null ? null : (nota * nota) / Math.max(custo, 0.01));
function custoBeneficio(valores) {
    const ok = valores.filter((x) => x != null && x > 0).map(Math.log);
    if (!ok.length) return valores.map(() => null);
    const min = Math.min(...ok); const max = Math.max(...ok);
    return valores.map((x) => (x == null || x <= 0 ? null : max === min ? 10 : +((10 * (Math.log(x) - min)) / (max - min)).toFixed(1)));
}
/** Nota do modelo para o uso: ajustada pelo órgão; senão a medida na Avaliação (uso geral e redação); senão a estimada. */
export function notaDoModelo(m, uso, medida) {
    if (!m.notas && medida && (uso === 'geral' || uso === 'redacao')) return { valor: medida.nota, origem: 'medida', rodadas: medida.rodadas };
    const base = m.notas || m.notas_estimadas;
    if (!base) return null;
    return { valor: uso === 'geral' ? geralDe(base) : base[uso], origem: m.notas ? 'ajustada' : 'estimada', base };
}
const corNota = (n) => (n >= 8.5 ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
    : n >= 7 ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200'
        : n >= 5 ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200'
            : 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200');
const num1 = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

function useAcao(recarregar) {
    const [ocupado, setOcupado] = useState('');
    const rodar = async (chave, fn, ok) => {
        setOcupado(chave);
        try {
            const r = await fn();
            if (ok) toast.success(typeof ok === 'function' ? ok(r) : ok);
            await recarregar?.();
            return r ?? true;
        } catch (err) {
            toast.error(err?.message || 'Não foi possível concluir');
            return null;
        } finally { setOcupado(''); }
    };
    return [ocupado, rodar];
}

const Girando = ({ on }) => (on ? <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden /> : null);

/** Provedores disponíveis para o dono: com chave própria ou (órgão) autorizados pela plataforma. */
export const disponiveis = (dados, modo) => dados.provedores.filter((p) => dados.configurados[p.id] || (modo === 'orgao' && dados.plataforma?.provedores?.includes(p.id)));

// ── Provedores e chaves ─────────────────────────────────────────────────────

export function ProvedoresIA({ dados, modo, chamar, recarregar }) {
    const [ocupado, rodar] = useAcao(recarregar);
    const [busca, setBusca] = useState('');
    const [soConfigurados, setSoConfigurados] = useState(false);
    const [editando, setEditando] = useState(null);
    const [removendo, setRemovendo] = useState(null);
    const lista = dados.provedores.filter((p) => {
        const conf = dados.configurados[p.id] || dados.plataforma?.provedores?.includes(p.id);
        if (soConfigurados && !conf) return false;
        const t = busca.trim().toLowerCase();
        return !t || `${p.nome} ${p.descricao}`.toLowerCase().includes(t);
    });

    const testar = (p) => rodar(`testar-${p.id}`, () => chamar('testar', { provedor: p.id }), null).then((r) => {
        if (r?.ok) toast.success(r.mensagem); else if (r) toast.warning(r.mensagem);
    });

    return (
        <div className="space-y-3">
            {modo === 'orgao' && <Residencia atual={dados.residencia || 'livre'} ocupado={ocupado} salvar={(r) => rodar('residencia', () => chamar('salvar_residencia', { residencia: r }), 'Regra de tratamento no Brasil salva.')} />}
            <p className="text-sm text-slate-600 dark:text-slate-300">
                {modo === 'orgao'
                    ? 'Nenhum provedor vem ligado nem é recomendado. Só existe para o órgão o provedor com chave do órgão, ou com a chave da plataforma quando a administração da plataforma autorizar.'
                    : 'Chaves da plataforma. Um órgão só usa a chave da plataforma se você o autorizar, com orçamento, em "Órgãos que usam a chave da plataforma".'}
            </p>
            <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[14rem] max-w-sm">
                    <Search className="absolute left-2 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
                    <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar provedor" className="pl-8" aria-label="Procurar provedor" />
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                    <Checkbox checked={soConfigurados} onCheckedChange={(v) => setSoConfigurados(v === true)} /> Só os configurados
                </label>
            </div>
            {!lista.length && <p className="text-sm text-slate-500 dark:text-slate-400">Nenhum provedor com esse filtro.</p>}
            <ul className={`${caixa} divide-y divide-slate-100 p-0 dark:divide-slate-800`}>
                {lista.map((p) => {
                    const conf = dados.configurados[p.id];
                    const daPlat = !conf && modo === 'orgao' && dados.plataforma?.provedores?.includes(p.id);
                    return (
                        <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3" data-provedor={p.id}>
                            <div className="flex-1 min-w-[16rem]">
                                <p className="font-medium text-slate-900 dark:text-white">{p.nome}</p>
                                <p className="text-sm text-slate-600 dark:text-slate-300">{p.descricao}</p>
                                {p.tratamento && (
                                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300" data-tratamento>
                                        Onde trata os dados: <span className="font-medium">{p.tratamento.nome_pais || 'depende do servidor ou do modelo'}</span>
                                        {p.tratamento.nota ? ` (${p.tratamento.nota})` : ''}
                                        {conf?.no_brasil === true ? ' · servidor declarado no Brasil pelo órgão' : ''}
                                        {p.tratamento.politica && <> · <a href={p.tratamento.politica} target="_blank" rel="noreferrer noopener" className="text-sky-700 underline dark:text-sky-300">política de privacidade</a></>}
                                    </p>
                                )}
                                <p className="mt-0.5 text-xs">
                                    {conf
                                        ? <span className="text-emerald-700 dark:text-emerald-300">Configurado{conf.final ? `, chave terminada em ${conf.final}` : ', sem chave'}{conf.por ? ` (${conf.por}${conf.em ? `, ${dataCurta(conf.em)}` : ''})` : ''}</span>
                                        : daPlat
                                            ? <span className="text-sky-700 dark:text-sky-300">Pela chave da plataforma (autorizado)</span>
                                            : <span className="text-slate-500 dark:text-slate-400">Não configurado</span>}
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <Button size="sm" variant={conf ? 'outline' : 'default'} disabled={!!ocupado} onClick={() => setEditando(p)}>
                                    <KeyRound className="w-4 h-4 mr-1" aria-hidden />{conf ? 'Trocar' : 'Configurar'}
                                </Button>
                                {(conf || daPlat) && (
                                    <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => testar(p)}>
                                        <Girando on={ocupado === `testar-${p.id}`} />Testar conexão
                                    </Button>
                                )}
                                {conf && (
                                    <Button size="sm" variant="ghost" disabled={!!ocupado} onClick={() => setRemovendo(p)} aria-label={`Remover ${p.nome}`}>
                                        <Trash2 className="w-4 h-4" aria-hidden />
                                    </Button>
                                )}
                            </div>
                        </li>
                    );
                })}
            </ul>

            {editando && (
                <DialogoChave
                    prov={editando} conf={dados.configurados[editando.id]} modo={modo} ocupado={ocupado === 'salvar'}
                    onFechar={() => setEditando(null)}
                    onSalvar={(extra) => rodar('salvar', () => chamar('salvar_chave', { provedor: editando.id, ...extra }), `${editando.nome} salvo.`).then((ok) => { if (ok) setEditando(null); })}
                />
            )}

            <AlertDialog open={!!removendo} onOpenChange={(v) => { if (!v) setRemovendo(null); }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Remover {removendo?.nome}?</AlertDialogTitle>
                        <AlertDialogDescription>A chave é apagada e os modelos deste provedor saem do catálogo. O registro de uso continua.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction onClick={() => rodar('remover', () => chamar('remover_chave', { provedor: removendo.id }), 'Removido.').then(() => setRemovendo(null))}>Remover</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}

// B3: regra do órgão sobre onde os dados podem ser tratados (o servidor recusa o modelo que não atende).
const RESIDENCIAS = [
    ['livre', 'Sem exigência de país'],
    ['sensivel', 'Documentos restritos e registros com sigilo só com tratamento no Brasil'],
    ['tudo', 'Tudo só com tratamento no Brasil'],
];
function Residencia({ atual, ocupado, salvar }) {
    const [v, setV] = useState(atual);
    return (
        <section aria-labelledby="lab-residencia-tit" className={`${caixa} space-y-2`}>
            <h3 id="lab-residencia-tit" className="font-medium text-slate-900 dark:text-white">Onde os dados podem ser tratados</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
                Contam como tratamento no Brasil só os modelos com declaração do provedor (por exemplo, os da Maritaca terminados em -br-sp) e o servidor próprio
                (Ollama, Personalizado, NVIDIA com endereço próprio) que o órgão declarar no Brasil ao salvar a chave. Com a regra ligada, o assistente pula o modelo que não atende
                e usa a reserva; sem reserva que atenda, a tarefa para com o aviso. Vale também para a leitura, a análise e os vetores do acervo.
            </p>
            <div className="flex flex-wrap items-end gap-2">
                <select id="lab-residencia" aria-labelledby="lab-residencia-tit" className="rounded-md border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white" value={v} onChange={(e) => setV(e.target.value)}>
                    {RESIDENCIAS.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
                </select>
                <Button size="sm" disabled={v === atual || !!ocupado} onClick={() => salvar(v)}><Girando on={ocupado === 'residencia'} />Salvar regra</Button>
            </div>
        </section>
    );
}

function DialogoChave({ prov, conf, modo, ocupado, onFechar, onSalvar }) {
    const [chave, setChave] = useState('');
    const [url, setUrl] = useState(conf?.base_url || prov.base_url || '');
    const [ciente, setCiente] = useState(false);
    const [noBrasil, setNoBrasil] = useState(conf?.no_brasil === true);
    const precisaChave = !conf && !prov.chave_opcional;
    const pode = (!precisaChave || chave.trim()) && (!prov.url_editavel || url.trim()) && (modo !== 'orgao' || ciente);
    return (
        <Dialog open onOpenChange={(v) => { if (!v) onFechar(); }}>
            <DialogContent className="w-[calc(100vw-1rem)] sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>{prov.nome}</DialogTitle>
                    <DialogDescription>{prov.descricao}</DialogDescription>
                </DialogHeader>
                <div className="space-y-3 text-sm">
                    {prov.passos?.length > 0 && (
                        <ol className="list-decimal space-y-1 pl-5 text-slate-700 dark:text-slate-200">{prov.passos.map((s) => <li key={s}>{s}</li>)}</ol>
                    )}
                    {prov.onde_obter && (
                        <a href={prov.onde_obter} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-sky-700 underline dark:text-sky-300">
                            Onde obter a chave <ExternalLink className="w-3 h-3" aria-hidden />
                        </a>
                    )}
                    <div>
                        <label htmlFor="lab-chave" className="font-medium text-slate-900 dark:text-white">Chave{prov.chave_opcional ? ' (se o servidor exigir)' : ''}</label>
                        <Input id="lab-chave" type="password" autoComplete="off" value={chave} onChange={(e) => setChave(e.target.value)}
                            placeholder={conf ? `Deixe vazio para manter a atual (…${conf.final || ''})` : (prov.prefixo ? `${prov.prefixo}…` : 'Cole a chave')} />
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Fica cifrada no servidor e nunca volta à tela; aparece só o final.</p>
                    </div>
                    {prov.url_editavel && (
                        <div>
                            <label htmlFor="lab-url" className="font-medium text-slate-900 dark:text-white">{prov.url_rotulo || 'Endereço do servidor'}</label>
                            <Input id="lab-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/v1" />
                            {prov.url_ajuda && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{prov.url_ajuda}</p>}
                            <label className="mt-2 flex items-start gap-2 text-slate-900 dark:text-white">
                                <Checkbox id="lab-no-brasil" checked={noBrasil} onCheckedChange={(v) => setNoBrasil(v === true)} className="mt-0.5" />
                                <span>Este servidor fica no Brasil<span className="block text-xs text-slate-500 dark:text-slate-400">Declaração do órgão, registrada na auditoria. Vale para a regra "tratamento no Brasil".</span></span>
                            </label>
                        </div>
                    )}
                    {modo === 'orgao' && (
                        <label className="flex items-start gap-2 text-slate-900 dark:text-white">
                            <Checkbox checked={ciente} onCheckedChange={(v) => setCiente(v === true)} className="mt-0.5" />
                            Estou ciente de que o conteúdo enviado à IA vai para {prov.nome}, possivelmente fora do Brasil (transferência internacional, LGPD art. 33), e de que o custo é da conta do órgão no provedor.
                        </label>
                    )}
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={onFechar}>Cancelar</Button>
                    <Button disabled={!pode || ocupado} onClick={() => onSalvar({ chave: chave.trim(), base_url: url.trim(), ciencia: ciente, ...(prov.url_editavel ? { no_brasil: noBrasil } : {}) })}><Girando on={ocupado} />Salvar</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

// ── Catálogo ────────────────────────────────────────────────────────────────

export function CatalogoIA({ dados, modo, chamar, recarregar }) {
    const [ocupado, rodar] = useAcao(recarregar);
    const provs = disponiveis(dados, modo);
    const [provId, setProvId] = useState('');
    const prov = provs.find((p) => p.id === provId) || provs[0];
    if (!prov) {
        return <Alert><AlertDescription>Configure um provedor primeiro (aba Provedores e chaves){modo === 'orgao' ? ', ou peça à administração da plataforma a autorização da chave dela' : ''}.</AlertDescription></Alert>;
    }
    return (
        <div className="space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
                Marque os modelos que {modo === 'orgao' ? 'o órgão usa' : 'a plataforma libera aos órgãos autorizados'}. Nenhum vem marcado. Preço em US$ por milhão de tokens: é por ele que o orçamento é controlado.
            </p>
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Provedor">
                {provs.map((p) => (
                    <Button key={p.id} size="sm" role="tab" aria-selected={p.id === prov.id} variant={p.id === prov.id ? 'default' : 'outline'} onClick={() => setProvId(p.id)}>
                        {p.nome} <span className="ml-1 text-xs opacity-80">({(dados.catalogo[p.id] || []).length})</span>
                    </Button>
                ))}
            </div>
            <ListaModelos key={prov.id} prov={prov} dados={dados} modo={modo} ocupado={ocupado} rodar={rodar} chamar={chamar} />
        </div>
    );
}

function ListaModelos({ prov, dados, modo, ocupado, rodar, chamar }) {
    const [uso, setUso] = useState('geral');
    const [ordem, setOrdem] = useState(null);
    const [ajustando, setAjustando] = useState(null);
    const atual = dados.catalogo[prov.id] || [];
    const daPlataforma = modo === 'orgao' && !dados.configurados[prov.id];
    const [candidatos, setCandidatos] = useState(() => (daPlataforma ? (dados.plataforma?.catalogo?.[prov.id] || []) : atual));
    const [marcados, setMarcados] = useState(() => new Map(atual.map((m) => [m.id, m])));
    const [filtro, setFiltro] = useState('');
    const [manual, setManual] = useState({ id: '', nome: '', entrada: '', saida: '', embedding: false });

    const todos = useMemo(() => {
        const mapa = new Map(candidatos.map((m) => [m.id, m]));
        for (const m of marcados.values()) if (!mapa.has(m.id)) mapa.set(m.id, m);
        return [...mapa.values()];
    }, [candidatos, marcados]);
    const t = filtro.trim().toLowerCase();
    // Linhas com nota e custo-benefício do uso escolhido; o custo-benefício compara os modelos que passam no filtro.
    const linhas = useMemo(() => {
        const ls = todos.filter((m) => !t || `${m.id} ${m.nome}`.toLowerCase().includes(t)).map((m) => {
            const v = marcados.get(m.id) || m;
            const nota = notaDoModelo(v, uso, dados.medidas?.[`${prov.id}::${m.id}`]);
            return { m, v, nota, custo: custoTipico(v) };
        });
        const cb = custoBeneficio(ls.map((l) => valorBruto(l.nota?.valor ?? null, l.custo)));
        ls.forEach((l, i) => { l.cb = cb[i]; });
        if (!ordem) return ls;
        const chave = {
            nome: (l) => l.m.nome.toLowerCase(), usa: (l) => (l.m.capacidades || []).join(','), contexto: (l) => l.m.contexto ?? null,
            entrada: (l) => l.v.entrada ?? null, saida: (l) => l.v.saida ?? null, cache: (l) => l.v.cache_leitura ?? null,
            nota: (l) => l.nota?.valor ?? null, cb: (l) => l.cb,
        }[ordem.id];
        // Vazio fica sempre no fim, em qualquer sentido.
        return [...ls].sort((a, b) => {
            const x = chave(a); const y = chave(b);
            if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
            return (x < y ? -1 : x > y ? 1 : 0) * (ordem.asc ? 1 : -1);
        });
    }, [todos, t, marcados, uso, ordem, dados.medidas, prov.id]);
    const visiveis = linhas.slice(0, 300);
    // Primeiro clique: números do maior para o menor (nota, custo-benefício, contexto) e textos e preços do menor para o maior.
    const ordenar = (id) => setOrdem((o) => (o?.id === id ? { id, asc: !o.asc } : { id, asc: !['nota', 'cb', 'contexto'].includes(id) }));
    const ajustarNota = (m, u, valor) => setMarcados((old) => {
        const n = new Map(old); const atual = n.get(m.id) || m;
        const base = atual.notas || atual.notas_estimadas || { extracao: 5, sintese: 5, raciocinio: 5, redacao: 5 };
        n.set(m.id, { ...atual, notas: { ...base, [u]: Math.max(1, Math.min(10, Math.round(Number(valor) || 1))) } });
        return n;
    });
    const voltarEstimada = (m) => setMarcados((old) => { const n = new Map(old); const { notas: _notas, ...resto } = n.get(m.id) || m; n.set(m.id, resto); return n; });

    const buscar = () => rodar('buscar', () => chamar('buscar_modelos', { provedor: prov.id }), null).then((r) => {
        if (r?.modelos) { setCandidatos(r.modelos); toast.success(`${r.modelos.length} modelos encontrados.`); }
    });
    const alternar = (m, v) => setMarcados((old) => { const n = new Map(old); if (v) n.set(m.id, m); else n.delete(m.id); return n; });
    const preco = (m, campo, v) => setMarcados((old) => { const n = new Map(old); n.set(m.id, { ...(n.get(m.id) || m), [campo]: v === '' ? undefined : Number(v) }); return n; });
    const adicionar = () => {
        const m = { id: manual.id.trim(), nome: manual.nome.trim() || manual.id.trim(), capacidades: [manual.embedding ? 'embedding' : 'texto'] };
        if (manual.entrada !== '') m.entrada = Number(manual.entrada);
        if (manual.saida !== '') m.saida = Number(manual.saida);
        alternar(m, true);
        setManual({ id: '', nome: '', entrada: '', saida: '', embedding: false });
    };
    const salvar = () => rodar('catalogo', () => chamar('salvar_catalogo', { provedor: prov.id, modelos: [...marcados.values()] }), (r) => `Catálogo salvo: ${r?.modelos?.length ?? marcados.size} modelo(s).`);

    return (
        <div className={`${caixa} space-y-3`}>
            <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" disabled={!!ocupado} onClick={buscar}><Girando on={ocupado === 'buscar'} />{daPlataforma ? 'Ver o que a plataforma liberou' : 'Buscar modelos no provedor'}</Button>
                <Input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Filtrar modelos" className="max-w-xs" aria-label="Filtrar modelos" />
                <span className="text-sm text-slate-600 dark:text-slate-300">{marcados.size} marcado(s)</span>
                <label className="ml-auto flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                    Comparar para
                    <select id="uso-nota" value={uso} onChange={(e) => setUso(e.target.value)} className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-600 dark:bg-slate-900">
                        {USOS_NOTA.map((u) => <option key={u.id} value={u.id}>{u.rotulo}</option>)}
                    </select>
                </label>
            </div>
            {daPlataforma && <p className="text-xs text-slate-500 dark:text-slate-400">Chave da plataforma: só os modelos que ela liberou, com o preço que ela definiu.</p>}
            {!todos.length && <p className="text-sm text-slate-500 dark:text-slate-400">Nenhum modelo ainda. {daPlataforma ? 'A plataforma ainda não liberou modelos deste provedor.' : 'Busque no provedor ou cadastre à mão.'}</p>}
            {todos.length > 0 && (
                <div className="relative max-h-[28rem] overflow-auto rounded-lg border border-slate-100 dark:border-slate-800">
                    <table className="w-full text-sm">
                        <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            <tr>
                                <th className="p-2 w-8"><span className="sr-only">Marcar</span></th>
                                {[
                                    ['nome', 'Modelo'], ['usa', 'Usa'], ['contexto', 'Contexto'], ['entrada', 'Entrada'], ['saida', 'Saída'],
                                    ['cache', 'Cache', 'Preço da entrada reaproveitada do cache do provedor. Vazio: 10% da entrada na Anthropic, 50% nos outros.'],
                                    ['nota', 'Nota', `Nota de 1 a 10 para: ${USOS_NOTA.find((u) => u.id === uso).rotulo.toLowerCase()}. Ajustada pelo órgão, medida na Avaliação ou estimada.`],
                                    ['cb', 'Custo-benefício', 'De 0 a 10 entre os modelos da lista: nota ao quadrado dividida pelo custo típico (3 partes de entrada para 1 de saída).'],
                                ].map(([id, rotulo, dica]) => (
                                    <th key={id} scope="col" className="p-2 align-bottom" title={dica} aria-sort={ordem?.id === id ? (ordem.asc ? 'ascending' : 'descending') : 'none'}>
                                        <button type="button" data-ordem={id} onClick={() => ordenar(id)} className="inline-flex items-center gap-1 rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                                            {rotulo}
                                            {ordem?.id === id ? (ordem.asc ? <ArrowUp className="w-3 h-3" aria-hidden /> : <ArrowDown className="w-3 h-3" aria-hidden />) : <ArrowUpDown className="w-3 h-3 opacity-40" aria-hidden />}
                                        </button>
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {visiveis.map(({ m, v, nota, cb }) => {
                                const sel = marcados.get(m.id);
                                const podeAjustar = sel && !daPlataforma && (v.notas || v.notas_estimadas);
                                return (
                                    <React.Fragment key={m.id}>
                                    <tr className="border-t border-slate-100 dark:border-slate-800" data-modelo={m.id}>
                                        <td className="p-2"><Checkbox checked={!!sel} onCheckedChange={(x) => alternar(m, x === true)} aria-label={`Marcar ${m.nome}`} /></td>
                                        <td className="p-2 min-w-[9rem]"><span className="font-medium text-slate-900 dark:text-white">{m.nome}</span>{m.nome !== m.id && <span className="block text-xs text-slate-500">{m.id}</span>}{(m.pais === 'BR' || m.moeda === 'BRL') && <span className="block text-xs text-emerald-700 dark:text-emerald-300">{[m.pais === 'BR' && 'tratamento declarado no Brasil', m.moeda === 'BRL' && 'preço em R$'].filter(Boolean).join(' · ')}</span>}</td>
                                        <td className="p-2 text-xs">{(m.capacidades || []).map((c) => CAPS[c] || c).join(', ')}</td>
                                        <td className="p-2 text-xs">{m.contexto ? `${Math.round(m.contexto / 1000)} mil` : ''}</td>
                                        {['entrada', 'saida', 'cache_leitura'].map((campo) => (
                                            <td key={campo} className="p-2">
                                                {sel && !daPlataforma
                                                    ? <Input type="number" min="0" step="0.01" className="h-8 w-[4.75rem] px-2" value={v[campo] ?? ''} onChange={(e) => preco(m, campo, e.target.value)} aria-label={`Preço de ${campo === 'cache_leitura' ? 'entrada em cache' : campo} de ${m.nome}`} />
                                                    : <span className="text-xs">{v[campo] != null ? `US$ ${v[campo]}` : '—'}</span>}
                                            </td>
                                        ))}
                                        <td className="p-2 whitespace-nowrap" data-nota={nota ? nota.valor : ''}>
                                            {nota ? (
                                                <span className="inline-flex flex-col items-start" title={nota.base ? USOS4.map((u) => `${USOS_NOTA.find((x) => x.id === u).rotulo}: ${nota.base[u]}`).join(' · ') : undefined}>
                                                    <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${corNota(nota.valor)}`}>{num1(nota.valor)}</span>
                                                    <span className="text-[11px] text-slate-500 dark:text-slate-400">{nota.origem === 'medida' ? `medida (${nota.rodadas} rodada${nota.rodadas > 1 ? 's' : ''})` : nota.origem}</span>
                                                    {podeAjustar && (
                                                        <button type="button" className="text-[11px] text-indigo-700 underline dark:text-indigo-300" aria-expanded={ajustando === m.id} onClick={() => setAjustando(ajustando === m.id ? null : m.id)}>Ajustar</button>
                                                    )}
                                                </span>
                                            ) : <span className="text-xs text-slate-400" title="Modelo que não gera texto (embedding, imagem, voz) não tem nota de uso.">—</span>}
                                        </td>
                                        <td className="p-2 text-xs whitespace-nowrap" data-cb={cb ?? ''}>
                                            {cb != null ? <span className="font-semibold">{num1(cb)}</span> : <span className="text-slate-400" title={nota ? 'Sem preço: preencha a entrada e a saída.' : undefined}>—</span>}
                                            {nota && v.entrada === 0 && v.saida === 0 && <span className="ml-1 text-emerald-700 dark:text-emerald-300">grátis</span>}
                                        </td>
                                    </tr>
                                    {ajustando === m.id && podeAjustar && (
                                        <tr className="bg-indigo-50/60 dark:bg-indigo-950/30">
                                            <td />
                                            <td colSpan={8} className="p-2">
                                                <fieldset className="flex flex-wrap items-end gap-3" id={`ajuste-${m.id}`}>
                                                    <legend className="mb-1 text-xs text-slate-700 dark:text-slate-200">Nota do órgão para {m.nome} (1 a 10). Vale no lugar da estimada e da medida; grava ao salvar o catálogo.</legend>
                                                    {USOS4.map((u) => (
                                                        <label key={u} className="flex flex-col text-xs text-slate-700 dark:text-slate-200">
                                                            {USOS_NOTA.find((x) => x.id === u).rotulo}
                                                            <Input type="number" min="1" max="10" step="1" className="h-8 w-20" value={(v.notas || v.notas_estimadas)[u]} onChange={(e) => ajustarNota(m, u, e.target.value)} />
                                                        </label>
                                                    ))}
                                                    {v.notas && <Button size="sm" variant="outline" onClick={() => voltarEstimada(m)}>Voltar à estimada</Button>}
                                                </fieldset>
                                            </td>
                                        </tr>
                                    )}
                                    </React.Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
            {todos.length > 0 && (
                <p className="text-xs text-slate-600 dark:text-slate-300" id="explica-nota">
                    <strong>Nota</strong> (1 a 10): <em>estimada</em> pelo SIGO a partir do nome e do que o provedor informa (nível, tamanho, contexto, raciocínio, saída estruturada), como no Lexio: é ponto de partida, não ranking oficial;
                    {' '}<em>medida</em>: média das rodadas da aba Avaliação com o modelo como redator (uso geral e redação);
                    {' '}<em>ajustada</em>: a que o órgão gravou em "Ajustar" (modelo marcado). <strong>Custo-benefício</strong> (0 a 10): compara os modelos da lista pela nota ao quadrado dividida pelo custo típico; 10 é a melhor relação. Clique no título da coluna para ordenar.
                </p>
            )}
            {[...marcados.values()].some((m) => !m.entrada && !m.saida) && (
                <p className="text-xs text-amber-800 dark:text-amber-200">Modelo marcado sem preço conta como custo zero: o orçamento não o limita. Preencha o preço se ele for cobrado.</p>
            )}
            {!daPlataforma && (
                <details className="text-sm">
                    <summary className="cursor-pointer text-slate-700 dark:text-slate-200">Cadastrar modelo à mão</summary>
                    <div className="mt-2 flex flex-wrap items-end gap-2">
                        <Input placeholder="Identificação (id)" value={manual.id} onChange={(e) => setManual({ ...manual, id: e.target.value })} className="w-48" aria-label="Identificação do modelo" />
                        <Input placeholder="Nome" value={manual.nome} onChange={(e) => setManual({ ...manual, nome: e.target.value })} className="w-40" aria-label="Nome do modelo" />
                        <Input type="number" min="0" step="0.01" placeholder="Entrada US$" value={manual.entrada} onChange={(e) => setManual({ ...manual, entrada: e.target.value })} className="w-28" aria-label="Preço de entrada" />
                        <Input type="number" min="0" step="0.01" placeholder="Saída US$" value={manual.saida} onChange={(e) => setManual({ ...manual, saida: e.target.value })} className="w-28" aria-label="Preço de saída" />
                        <label className="flex items-center gap-1 text-xs"><Checkbox checked={manual.embedding} onCheckedChange={(v) => setManual({ ...manual, embedding: v === true })} /> É de embedding</label>
                        <Button size="sm" variant="outline" disabled={!manual.id.trim()} onClick={adicionar}><Plus className="w-4 h-4 mr-1" aria-hidden />Adicionar</Button>
                    </div>
                </details>
            )}
            <div className="flex justify-end">
                <Button disabled={!!ocupado} onClick={salvar}><Girando on={ocupado === 'catalogo'} />Salvar catálogo de {prov.nome}</Button>
            </div>
        </div>
    );
}

// ── Orçamento (órgão) ───────────────────────────────────────────────────────

function Barra({ rotulo, gasto, limite }) {
    const pct = limite > 0 ? Math.min(100, (gasto / limite) * 100) : 0;
    return (
        <div>
            <div className="flex justify-between text-sm"><span className="text-slate-700 dark:text-slate-200">{rotulo}</span><span className="text-slate-600 dark:text-slate-300">{reais(gasto)} de {reais(limite)}</span></div>
            <Progress value={pct} className="mt-1" aria-label={`${rotulo}: ${Math.round(pct)}%`} />
        </div>
    );
}

export function OrcamentoIA({ dados, chamar, recarregar }) {
    const [ocupado, rodar] = useAcao(recarregar);
    const o = dados.orcamento || {};
    const [f, setF] = useState({ mensal_brl: o.mensal_brl ?? '', pessoa_mes_brl: o.pessoa_mes_brl || '', pessoa_dia_brl: o.pessoa_dia_brl || '' });
    const campo = (k, rotulo, ajuda) => (
        <div>
            <label htmlFor={`orc-${k}`} className="font-medium text-slate-900 dark:text-white">{rotulo}</label>
            <Input id={`orc-${k}`} type="number" min="0" step="0.01" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className="max-w-[12rem]" />
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{ajuda}</p>
        </div>
    );
    return (
        <div className="space-y-4 max-w-2xl">
            {!(Number(o.mensal_brl) > 0) && !dados.plataforma && (
                <Alert><AlertDescription>Sem orçamento salvo, nenhuma chamada de IA acontece. É a regra do Laboratório: orçamento obrigatório.</AlertDescription></Alert>
            )}
            <section className={`${caixa} space-y-3`}>
                <h4 className="font-semibold text-slate-900 dark:text-white">Orçamento das chaves do órgão (R$ por mês)</h4>
                {campo('mensal_brl', 'Orçamento mensal do órgão', 'Obrigatório. Ao chegar a 100%, novas chamadas são recusadas até o mês seguinte. Avisos aos 50%, 80% e 100% no sino e por e-mail.')}
                {campo('pessoa_mes_brl', 'Limite por pessoa no mês', 'Opcional. Vazio = sem limite por pessoa. Vale também para a chave da plataforma.')}
                {campo('pessoa_dia_brl', 'Limite por pessoa no dia', 'Opcional. Vazio = sem limite diário.')}
                <Button disabled={!!ocupado} onClick={() => rodar('orc', () => chamar('salvar_orcamento', { orcamento: f }), 'Orçamento salvo.')}><Girando on={ocupado === 'orc'} />Salvar orçamento</Button>
            </section>
            <section className={`${caixa} space-y-3`}>
                <h4 className="font-semibold text-slate-900 dark:text-white">Este mês ({dados.mes?.mes})</h4>
                <Barra rotulo="Chaves do órgão" gasto={dados.mes?.orgao_brl} limite={Number(o.mensal_brl) || 0} />
                {dados.plataforma && <Barra rotulo="Chave da plataforma (orçamento definido pela plataforma)" gasto={dados.mes?.plataforma_brl} limite={dados.plataforma.orcamento_brl} />}
                <p className="text-xs text-slate-500 dark:text-slate-400">{dados.mes?.chamadas || 0} chamada(s). Custo pelo preço do catálogo, convertido pelo dólar de Custos e uso da plataforma.</p>
            </section>
        </div>
    );
}

// ── Uso (órgão) ─────────────────────────────────────────────────────────────

const agrupar = (linhas, chave) => Object.entries(linhas.reduce((acc, l) => {
    const k = l[chave] || '—';
    acc[k] = acc[k] || { chamadas: 0, brl: 0 };
    acc[k].chamadas++; acc[k].brl += Number(l.custo_brl) || 0;
    return acc;
}, {})).sort((a, b) => b[1].brl - a[1].brl);

const csv = (linhas) => ['data;pessoa;finalidade;provedor;modelo;fonte;tokens_entrada;tokens_saida;tokens_cache;custo_brl;economia_cache_brl;ms;erro']
    .concat(linhas.map((l) => [l.em, l.nome, l.finalidade, l.provedor, l.modelo, l.fonte, l.tokens_entrada, l.tokens_saida, l.tokens_cache_leitura || 0, String(l.custo_brl ?? 0).replace('.', ','), String(l.economia_brl ?? 0).replace('.', ','), l.ms, l.erro || '']
        .map((x) => `"${String(x ?? '').replace(/"/g, '""')}"`).join(';'))).join('\n');

export function UsoIA({ chamar }) {
    const [mes, setMes] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }).slice(0, 7));
    const [dados, setDados] = useState(null);
    const [ocupado, rodar] = useAcao();
    const carregar = (m = mes) => rodar('uso', () => chamar('uso', { mes: m }), null).then((r) => { if (r) setDados(r); });
    React.useEffect(() => { carregar(mes); }, []);
    const baixar = () => {
        const url = URL.createObjectURL(new Blob([`﻿${csv(dados.linhas)}`], { type: 'text/csv;charset=utf-8' }));
        const a = document.createElement('a'); a.href = url; a.download = `uso-ia-${dados.mes}.csv`; a.click(); URL.revokeObjectURL(url);
    };
    const tabela = (titulo, chave) => (
        <section className={caixa}>
            <h4 className="font-semibold text-slate-900 dark:text-white">{titulo}</h4>
            <ul className="mt-2 space-y-1 text-sm">
                {agrupar(dados.linhas, chave).map(([k, v]) => (
                    <li key={k} className="flex justify-between gap-2"><span className="truncate text-slate-700 dark:text-slate-200">{k}</span><span className="text-slate-600 dark:text-slate-300">{v.chamadas} · {reais(v.brl)}</span></li>
                ))}
            </ul>
        </section>
    );
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-end gap-2">
                <div>
                    <label htmlFor="uso-mes" className="text-sm font-medium text-slate-900 dark:text-white">Mês</label>
                    <Input id="uso-mes" type="month" value={mes} onChange={(e) => { setMes(e.target.value); if (e.target.value) carregar(e.target.value); }} className="w-44" />
                </div>
                {dados?.linhas?.length > 0 && <Button variant="outline" onClick={baixar}><Download className="w-4 h-4 mr-1" aria-hidden />Baixar planilha (CSV)</Button>}
            </div>
            {ocupado && !dados && <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</div>}
            {dados && (
                <>
                    <p className="text-sm text-slate-700 dark:text-slate-200">
                        {dados.chamadas} chamada(s): {reais(dados.orgao_brl)} nas chaves do órgão e {reais(dados.plataforma_brl)} na chave da plataforma.
                    </p>
                    {dados.apoio && (
                        <p className="text-sm text-slate-700 dark:text-slate-200">
                            Análise preliminar: {dados.apoio.analises} análise(s) concluída(s){dados.apoio.ensaios ? ` e ${dados.apoio.ensaios} de ensaio` : ''}, {reais(dados.apoio.custo_brl)} no mês (média de {reais(dados.apoio.custo_medio_brl)} por análise).
                        </p>
                    )}
                    {(() => {
                        // A1: o que o cache de prompt dos provedores economizou no mês.
                        const lidos = dados.linhas.reduce((t, l) => t + (l.tokens_cache_leitura || 0), 0);
                        const economia = dados.linhas.reduce((t, l) => t + (l.economia_brl || 0), 0);
                        return lidos > 0 ? (
                            <p className="text-sm text-emerald-800 dark:text-emerald-300">
                                Cache dos provedores: {lidos.toLocaleString('pt-BR')} tokens reaproveitados, economia estimada de {reais(economia)} no mês.
                            </p>
                        ) : null;
                    })()}
                    {!dados.linhas.length
                        ? <p className="text-sm text-slate-500 dark:text-slate-400">Nenhuma chamada de IA neste mês.</p>
                        : <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">{tabela('Por pessoa', 'nome')}{tabela('Por modelo', 'modelo')}{tabela('Por provedor', 'provedor')}{tabela('Por finalidade', 'finalidade')}</div>}
                    {dados.linhas.some((l) => l.erro) && (
                        <section className={caixa}>
                            <h4 className="font-semibold text-slate-900 dark:text-white">Chamadas com erro</h4>
                            <ul className="mt-2 space-y-1 text-sm text-slate-700 dark:text-slate-200">
                                {dados.linhas.filter((l) => l.erro).slice(0, 20).map((l, i) => <li key={i}>{l.em ? new Date(l.em).toLocaleString('pt-BR') : ''} · {l.modelo}: {l.erro}</li>)}
                            </ul>
                        </section>
                    )}
                </>
            )}
        </div>
    );
}
