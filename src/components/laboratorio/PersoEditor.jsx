import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Bot, Copy, Pencil, Plus, Search, Trash2, Workflow, Users, BookOpenCheck, Sparkles, Loader2, FileDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const SEL = 'h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-white';
const ROT = 'block text-sm font-medium text-slate-800 dark:text-slate-100';
const AJUDA = 'text-xs text-slate-500 dark:text-slate-400';
const BASE = [{ id: 'redator', nome: 'Redator (padrão)' }, { id: 'pesquisador', nome: 'Pesquisador do acervo (padrão)' }];

const TIPOS = {
    perfis: { nome: 'Perfil', plural: 'Perfis', icone: Users, novo: () => ({ nome: '', descricao: '', agentes: [], skills: [], pipelines: [], ferramentas: ['acervo_buscar', 'acervo_ler'], padrao: false, unidades: [], pessoas: [] }) },
    agentes: { nome: 'Agente', plural: 'Agentes', icone: Bot, novo: () => ({ nome: '', descricao: '', instrucoes: '', modelos: [], ferramentas: [], skills: [], ativo: true }) },
    skills: { nome: 'Skill', plural: 'Skills', icone: BookOpenCheck, novo: () => ({ nome: '', descricao: '', instrucoes: '', modelo_saida: '', referencias: [], ativo: true, checagem: [] }) },
    pipelines: { nome: 'Pipeline', plural: 'Pipelines', icone: Workflow, novo: () => ({ nome: '', descricao: '', revisar: false, skill: '', passos: [{ titulo: 'Passo 1', agente: 'redator', instrucao: '', buscar: '', paralelo: false }], ativo: true }) },
};

const Marcar = ({ itens, valor, mudar, rotulo, vazio = 'Nenhum item cadastrado.' }) => (
    <fieldset className="space-y-1">
        <legend className={ROT}>{rotulo}</legend>
        {!itens.length && <p className={AJUDA}>{vazio}</p>}
        <ul className="grid gap-1 sm:grid-cols-2">
            {itens.map((x) => (
                <li key={x.id}><label className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100">
                    <Checkbox checked={valor.includes(x.id)} onCheckedChange={(v) => mudar(v === true ? [...valor, x.id] : valor.filter((y) => y !== x.id))} /> {x.nome}{x.desligado && <span className="text-xs text-amber-700 dark:text-amber-300">(módulo desligado no órgão)</span>}
                </label></li>
            ))}
        </ul>
    </fieldset>
);

/**
 * Editor de agentes, skills, pipelines e perfis do Laboratório (etapa 9). Usado no Painel
 * Administrativo do órgão (com `modelos` do catálogo e `buscarDocs` do acervo) e na biblioteca
 * da plataforma (sem modelos nem documentos, que são de cada órgão). Edita em memória: quem
 * usa salva tudo de uma vez.
 */
/** C3: condições de passo (mesmas de NOME_CONDICAO no servidor). */
const CONDICOES = { sempre: 'Sempre roda', contem: 'Só se a saída do passo tiver o texto', nao_contem: 'Só se a saída do passo não tiver o texto', confianca_baixa: 'Só se o passo vier com confiança baixa' };

export default function PersoEditor({ perso, mudar, modelos = null, ferramentas = [], buscarDocs = null, nomesDocs = {}, gerar = null, baixarSkill = null, quem = null }) {
    const [aberto, setAberto] = useState(null); // { tipo, i (índice ou -1), v }
    // A8: proposta do gerador de instruções, mostrada para revisão antes de entrar no formulário.
    const [proposta, setProposta] = useState(null);
    const [gerando, setGerando] = useState(false);
    const pedirGeracao = async () => {
        setGerando(true);
        try { setProposta(await gerar(aberto.tipo === 'skills' ? 'skill' : 'agente', aberto.v)); } finally { setGerando(false); }
    };
    const usarProposta = () => {
        setAberto((a) => ({ ...a, v: { ...a.v, nome: a.v.nome || proposta.nome, descricao: a.v.descricao || proposta.descricao, instrucoes: proposta.instrucoes, ...(a.tipo === 'skills' && proposta.modelo_saida ? { modelo_saida: proposta.modelo_saida } : {}) } }));
        setProposta(null);
    };
    const [docsAchados, setDocsAchados] = useState([]);
    const [q, setQ] = useState('');
    const plataforma = modelos === null;
    const salvarItem = () => {
        const lista = [...perso[aberto.tipo]];
        if (aberto.i < 0) lista.push(aberto.v); else lista[aberto.i] = aberto.v;
        mudar({ ...perso, [aberto.tipo]: lista });
        setAberto(null);
    };
    const remover = (tipo, i) => mudar({ ...perso, [tipo]: perso[tipo].filter((_, k) => k !== i) });
    const duplicar = (tipo, i) => mudar({ ...perso, [tipo]: [...perso[tipo], { ...perso[tipo][i], id: undefined, nome: `${perso[tipo][i].nome} (cópia)`, padrao: false }] });
    const alternar = (tipo, i) => mudar({ ...perso, [tipo]: perso[tipo].map((x, k) => (k === i ? { ...x, ativo: x.ativo === false } : x)) });
    const set = (k, val) => setAberto((a) => ({ ...a, v: { ...a.v, [k]: val } }));
    const v = aberto?.v;
    const agentesPassos = [...BASE, ...perso.agentes.map((a) => ({ id: a.id || '', nome: a.nome }))].filter((x) => x.id);
    const opcoesModelos = (modelos || []).map((m) => ({ k: `${m.provedor}::${m.id}`, nome: `${m.provedor_nome || m.provedor}: ${m.nome || m.id}` }));
    const setModelo = (i, k) => {
        const lista = [...(v.modelos || [])];
        if (!k) lista.splice(i); else { const [provedor, ...r] = k.split('::'); lista[i] = { provedor, modelo: r.join('::') }; }
        set('modelos', lista.filter(Boolean));
    };
    const passo = (i, k, val) => set('passos', v.passos.map((p, n) => (n === i ? { ...p, [k]: val } : p)));
    const moverPasso = (i, d) => { const l = [...v.passos]; [l[i], l[i + d]] = [l[i + d], l[i]]; set('passos', l.map((p, n) => ({ ...p, paralelo: n === 0 ? false : p.paralelo }))); };

    const lista = (tipo) => {
        const T = TIPOS[tipo];
        return (
            <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                    <p className="flex-1 text-sm text-slate-600 dark:text-slate-300">
                        {tipo === 'perfis' && 'Perfil = conjunto de agentes, skills, pipelines e ferramentas que valem numa conversa. Sem perfis, vale tudo o que está ligado. A pessoa escolhe o perfil ao conversar.'}
                        {tipo === 'agentes' && 'Agentes que o orquestrador pode chamar (além dos padrão: orquestrador, pesquisador, redator e crítico). Ele escolhe pela descrição de quando usar.'}
                        {tipo === 'skills' && 'Instruções prontas que o orquestrador carrega quando o pedido combina com a descrição (ex.: ementa no padrão do órgão, ofício de requisição).'}
                        {tipo === 'pipelines' && 'Receitas fixas de passos para tarefas repetidas. A pessoa roda direto ("Responder com") e o orquestrador também pode chamar.'}
                    </p>
                    <Button size="sm" className="gap-1.5" onClick={() => setAberto({ tipo, i: -1, v: tipo === 'perfis' ? { ...T.novo(), ferramentas: ferramentas.map((f) => f.id) } : T.novo() })} id={`perso-novo-${tipo}`}><Plus className="h-4 w-4" aria-hidden /> {T.nome === 'Skill' ? 'Nova skill' : `Novo ${T.nome.toLowerCase()}`}</Button>
                </div>
                {!perso[tipo].length ? <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500 dark:border-slate-600 dark:text-slate-400">Nenhum {T.nome.toLowerCase()} ainda.</p> : (
                    <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
                        {perso[tipo].map((x, i) => (
                            <li key={x.id || i} className="flex flex-wrap items-center gap-2 p-2">
                                <T.icone className="h-4 w-4 text-slate-500" aria-hidden />
                                <span className="min-w-0 flex-1">
                                    <span className="font-medium text-slate-900 dark:text-white">{x.nome || '(sem nome)'}</span>
                                    {x.padrao && <Badge variant="secondary" className="ml-2">Padrão</Badge>}
                                    {(x.unidades?.length > 0 || x.pessoas?.length > 0) && <Badge variant="outline" className="ml-2">Restrito</Badge>}
                                    {x.ativo === false && <Badge variant="outline" className="ml-2">Desligado</Badge>}
                                    {tipo === 'agentes' && !plataforma && !x.modelos?.length && <Badge variant="outline" className="ml-2">Usa os modelos do orquestrador</Badge>}
                                    <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{x.descricao || (tipo === 'pipelines' ? `${x.passos.length} passo(s)` : '')}</span>
                                </span>
                                {tipo !== 'perfis' && <label className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200"><Checkbox checked={x.ativo !== false} onCheckedChange={() => alternar(tipo, i)} aria-label={`Ligar ${x.nome}`} /> Ligado</label>}
                                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Editar ${x.nome}`} onClick={() => setAberto({ tipo, i, v: JSON.parse(JSON.stringify(x)) })}><Pencil className="h-4 w-4" /></Button>
                                {tipo === 'skills' && baixarSkill && <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Baixar SKILL.md de ${x.nome}`} title="Baixar no padrão aberto SKILL.md" onClick={() => baixarSkill(x)}><FileDown className="h-4 w-4" /></Button>}
                                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Duplicar ${x.nome}`} onClick={() => duplicar(tipo, i)}><Copy className="h-4 w-4" /></Button>
                                <Button size="icon" variant="ghost" className="h-8 w-8 text-red-700 dark:text-red-300" aria-label={`Excluir ${x.nome}`} onClick={() => remover(tipo, i)}><Trash2 className="h-4 w-4" /></Button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        );
    };

    return (
        <>
            <Tabs defaultValue="agentes">
                <TabsList className="h-auto flex-wrap">
                    {Object.entries(TIPOS).map(([k, T]) => <TabsTrigger key={k} value={k}>{T.plural} ({perso[k].length})</TabsTrigger>)}
                </TabsList>
                {Object.keys(TIPOS).map((k) => <TabsContent key={k} value={k}>{lista(k)}</TabsContent>)}
            </Tabs>

            <Dialog open={!!aberto} onOpenChange={(o) => { if (!o) { setAberto(null); setProposta(null); } }}>
                <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
                    {aberto && (<>
                        <DialogHeader>
                            <DialogTitle>{aberto.i < 0 ? 'Novo' : 'Editar'}: {TIPOS[aberto.tipo].nome}</DialogTitle>
                            <DialogDescription>{plataforma ? 'Biblioteca da plataforma: sem modelos nem documentos (cada órgão escolhe os seus ao copiar).' : 'As mudanças valem depois de Salvar.'}</DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4">
                            <div className="grid gap-3 sm:grid-cols-2">
                                <label className="space-y-1"><span className={ROT}>Nome</span><Input id="perso-nome" value={v.nome} maxLength={60} onChange={(e) => set('nome', e.target.value)} /></label>
                                <label className="space-y-1"><span className={ROT}>{aberto.tipo === 'perfis' ? 'Descrição' : 'Quando usar'}</span><Input id="perso-descricao" value={v.descricao} maxLength={300} onChange={(e) => set('descricao', e.target.value)} /></label>
                            </div>
                            {(aberto.tipo === 'agentes' || aberto.tipo === 'skills') && (
                                <div className="space-y-1">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <label htmlFor="perso-instrucoes" className={ROT}>Instruções</label>
                                        {gerar && (
                                            <Button id="perso-gerar" type="button" size="sm" variant="outline" className="gap-1.5" disabled={gerando || (v.descricao || '').trim().length < 10}
                                                title={(v.descricao || '').trim().length < 10 ? 'Descreva antes em "Quando usar" o que ele deve fazer' : undefined} onClick={pedirGeracao}>
                                                {gerando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />} {v.instrucoes ? 'Melhorar com IA' : 'Escrever com IA'}
                                            </Button>
                                        )}
                                    </div>
                                    {gerar && <p className={AJUDA}>A IA escreve (ou melhora) as instruções a partir do nome, de "Quando usar" e do rascunho. Você revisa antes de usar; nada é salvo sem Salvar. Usa os modelos do redator e entra no orçamento.</p>}
                                    <Textarea id="perso-instrucoes" rows={7} value={v.instrucoes} maxLength={aberto.tipo === 'skills' ? 8000 : 6000} onChange={(e) => set('instrucoes', e.target.value)} />
                                    {proposta && (
                                        <div role="region" aria-label="Proposta da IA" className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-800 dark:bg-indigo-950/40">
                                            <p className={ROT}>Proposta da IA{proposta.modelo ? ` (${proposta.modelo})` : ''}</p>
                                            <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-100">{proposta.instrucoes}</pre>
                                            {aberto.tipo === 'skills' && proposta.modelo_saida && <p className="text-xs text-slate-600 dark:text-slate-300">Modelo de saída proposto: {proposta.modelo_saida}</p>}
                                            <div className="flex gap-2">
                                                <Button id="perso-proposta-usar" type="button" size="sm" onClick={usarProposta}>Usar este texto</Button>
                                                <Button type="button" size="sm" variant="outline" onClick={() => setProposta(null)}>Descartar</Button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                            {aberto.tipo === 'skills' && (<>
                                <label className="block space-y-1"><span className={ROT}>Modelo de saída (opcional)</span>
                                    <Textarea id="perso-modelo-saida" rows={4} value={v.modelo_saida} maxLength={4000} placeholder="Ex.: EMENTA. Assunto. Conclusão." onChange={(e) => set('modelo_saida', e.target.value)} />
                                </label>
                                <fieldset className="space-y-2" id="skill-checagem">
                                    <legend className={ROT}>Checagem da peça (opcional, até 15 regras)</legend>
                                    <p className={AJUDA}>Conferidas sem IA quando a skill é usada. Separe termos alternativos com "|" (basta um aparecer); acento e maiúscula não importam. Com crítico ligado, a falha leva à reescrita.</p>
                                    <ul className="space-y-2">{(v.checagem || []).map((g, i) => (
                                        <li key={i} className="flex flex-wrap items-center gap-2">
                                            <select aria-label={`Tipo da regra ${i + 1}`} className={`${SEL} h-9 w-44`} value={g.tipo} onChange={(e) => set('checagem', v.checagem.map((x, k) => (k === i ? { ...x, tipo: e.target.value } : x)))}>
                                                <option value="deve_ter">A peça deve ter</option>
                                                <option value="nao_pode_ter">A peça não pode ter</option>
                                            </select>
                                            <Input className="h-9 min-w-40 flex-1" aria-label={`Texto da regra ${i + 1}`} value={g.texto} maxLength={200} placeholder="Ex.: Lei 7.347 | Lei nº 7.347" onChange={(e) => set('checagem', v.checagem.map((x, k) => (k === i ? { ...x, texto: e.target.value } : x)))} />
                                            <Input className="h-9 min-w-40 flex-1" aria-label={`Motivo da regra ${i + 1}`} value={g.motivo} maxLength={200} placeholder="Motivo (opcional)" onChange={(e) => set('checagem', v.checagem.map((x, k) => (k === i ? { ...x, motivo: e.target.value } : x)))} />
                                            <Button type="button" size="sm" variant="ghost" aria-label={`Tirar regra ${i + 1}`} onClick={() => set('checagem', v.checagem.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" aria-hidden /></Button>
                                        </li>
                                    ))}</ul>
                                    {(v.checagem || []).length < 15 && <Button type="button" size="sm" variant="outline" className="gap-1" id="skill-checagem-nova" onClick={() => set('checagem', [...(v.checagem || []), { tipo: 'deve_ter', texto: '', motivo: '' }])}><Plus className="h-4 w-4" aria-hidden /> Nova regra</Button>}
                                </fieldset>
                                {buscarDocs && (
                                    <fieldset className="space-y-2">
                                        <legend className={ROT}>Documentos de referência do acervo (até 3)</legend>
                                        <p className={AJUDA}>Entram como fontes quando a skill é usada, só para quem vê o documento.</p>
                                        <ul className="flex flex-wrap gap-1.5">{v.referencias.map((id) => (
                                            <li key={id}><Badge variant="secondary" className="gap-1">{nomesDocs[id] || docsAchados.find((d) => d.id === id)?.titulo || id}
                                                <button type="button" aria-label="Tirar documento" onClick={() => set('referencias', v.referencias.filter((x) => x !== id))}>×</button></Badge></li>
                                        ))}</ul>
                                        {v.referencias.length < 3 && (
                                            <div className="flex gap-2">
                                                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar no acervo pelo título ou palavras" aria-label="Buscar documento de referência" />
                                                <Button type="button" variant="outline" className="gap-1" onClick={async () => setDocsAchados(await buscarDocs(q))}><Search className="h-4 w-4" aria-hidden /> Buscar</Button>
                                            </div>
                                        )}
                                        {docsAchados.length > 0 && v.referencias.length < 3 && (
                                            <ul className="max-h-40 space-y-1 overflow-y-auto">{docsAchados.filter((d) => !v.referencias.includes(d.id)).map((d) => (
                                                <li key={d.id}><button type="button" className="w-full rounded px-2 py-1 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => set('referencias', [...v.referencias, d.id])}>+ {d.titulo}</button></li>
                                            ))}</ul>
                                        )}
                                    </fieldset>
                                )}
                            </>)}
                            {aberto.tipo === 'agentes' && (<>
                                {!plataforma && (
                                    <fieldset className="space-y-1">
                                        <legend className={ROT}>Modelos (principal e reservas)</legend>
                                        <p className={AJUDA}>Sem modelo, o agente usa os do orquestrador.</p>
                                        <div className="grid gap-2 sm:grid-cols-3">{[0, 1, 2].map((i) => (
                                            <select key={i} aria-label={i ? `Reserva ${i}` : 'Modelo principal'} className={SEL} disabled={i > (v.modelos || []).length}
                                                value={v.modelos[i] ? `${v.modelos[i].provedor}::${v.modelos[i].modelo}` : ''} onChange={(e) => setModelo(i, e.target.value)}>
                                                <option value="">{i ? `Reserva ${i}: nenhuma` : 'Principal: do orquestrador'}</option>
                                                {opcoesModelos.map((o) => <option key={o.k} value={o.k}>{o.nome}</option>)}
                                            </select>
                                        ))}</div>
                                    </fieldset>
                                )}
                                <label className="block max-w-xs space-y-1"><span className={ROT}>Temperatura (opcional)</span>
                                    <select id="agente-temperatura" className={SEL} value={v.temperatura ?? ''} onChange={(e) => set('temperatura', e.target.value === '' ? null : Number(e.target.value))}>
                                        <option value="">Padrão do assistente (0,3)</option>
                                        <option value="0">0 · sempre a mesma resposta</option>
                                        <option value="0.1">0,1 · extrair, classificar, conferir</option>
                                        <option value="0.2">0,2</option>
                                        <option value="0.3">0,3</option>
                                        <option value="0.5">0,5 · redigir</option>
                                        <option value="0.7">0,7 · ideias e alternativas</option>
                                        <option value="1">1 · mais variação</option>
                                    </select>
                                    <span className={`block ${AJUDA}`}>Quanto menor, mais estável e literal. Alguns modelos de raciocínio ignoram este ajuste.</span>
                                </label>
                                <Marcar rotulo="Ferramentas do agente" itens={ferramentas.filter((f) => f.id.startsWith('acervo_'))} valor={v.ferramentas} mudar={(x) => set('ferramentas', x)} />
                                <Marcar rotulo="Skills sempre carregadas neste agente" itens={perso.skills.filter((s) => s.id)} valor={v.skills} mudar={(x) => set('skills', x)} />
                            </>)}
                            {aberto.tipo === 'pipelines' && (
                                <fieldset className="space-y-3">
                                    <legend className={ROT}>Passos (até 8)</legend>
                                    <p className={AJUDA}>Use {'{entrada}'} para o pedido da pessoa e {'{passo:ID}'} para a saída de um passo anterior. "Junto com o anterior" roda os dois ao mesmo tempo. A condição faz o passo rodar só conforme a saída de um passo anterior (sem custo para decidir).</p>
                                    <label className="block space-y-1"><span className={ROT}>Skill da peça final (opcional)</span>
                                        <select id="pipeline-skill" className={SEL} value={v.skill || ''} onChange={(e) => set('skill', e.target.value)}>
                                            <option value="">Nenhuma</option>
                                            {perso.skills.filter((k) => k.id).map((k) => <option key={k.id} value={k.id}>{k.nome}</option>)}
                                        </select>
                                        <span className={`block ${AJUDA}`}>Vai ao redator dos passos (estrutura e modelo da peça) e traz a checagem da skill.</span>
                                    </label>
                                    <label className="flex items-start gap-2 text-sm text-slate-800 dark:text-slate-100">
                                        <Checkbox id="pipeline-revisar" className="mt-0.5" checked={v.revisar === true} onCheckedChange={(x) => set('revisar', x === true)} />
                                        <span>Revisão final quando rodado direto <span className={`block ${AJUDA}`}>Confere as citações e passa pelo crítico; abaixo da nota mínima, o redator reescreve uma vez. Custa mais chamadas.</span></span>
                                    </label>
                                    <ol className="space-y-3">{v.passos.map((p, i) => (
                                        <li key={i} className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="text-xs font-semibold text-slate-500">{i + 1}{p.id ? ` · ${p.id}` : ''}</span>
                                                <Input className="h-8 flex-1" aria-label={`Título do passo ${i + 1}`} value={p.titulo} maxLength={80} onChange={(e) => passo(i, 'titulo', e.target.value)} />
                                                <select aria-label={`Agente do passo ${i + 1}`} className={`${SEL} h-8 w-56`} value={p.agente} onChange={(e) => passo(i, 'agente', e.target.value)}>
                                                    {agentesPassos.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
                                                </select>
                                                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Subir passo" disabled={i === 0} onClick={() => moverPasso(i, -1)}><ArrowUp className="h-4 w-4" /></Button>
                                                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Descer passo" disabled={i === v.passos.length - 1} onClick={() => moverPasso(i, 1)}><ArrowDown className="h-4 w-4" /></Button>
                                                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Tirar passo" disabled={v.passos.length === 1} onClick={() => set('passos', v.passos.filter((_, n) => n !== i))}><Trash2 className="h-4 w-4" /></Button>
                                            </div>
                                            <Textarea rows={3} aria-label={`Instrução do passo ${i + 1}`} value={p.instrucao} maxLength={3000} placeholder="O que este passo faz" onChange={(e) => passo(i, 'instrucao', e.target.value)} />
                                            <div className="flex flex-wrap items-center gap-3">
                                                <Input className="h-8 flex-1" aria-label={`Busca no acervo do passo ${i + 1}`} value={p.buscar} maxLength={300} placeholder="Busca no acervo antes do passo (opcional), ex.: {entrada}" onChange={(e) => passo(i, 'buscar', e.target.value)} />
                                                {i > 0 && <label className="flex items-center gap-1.5 text-sm text-slate-700 dark:text-slate-200"><Checkbox checked={p.paralelo} onCheckedChange={(x) => passo(i, 'paralelo', x === true)} /> Junto com o anterior</label>}
                                            </div>
                                            {i > 0 && (() => {
                                                const se = p.se || { tipo: 'sempre', passo: '', texto: '' };
                                                const anteriores = v.passos.slice(0, i).map((x, n) => ({ id: x.id || `passo-${n + 1}`, titulo: x.titulo }));
                                                return (
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <select aria-label={`Condição do passo ${i + 1}`} className={`${SEL} h-8`} value={se.tipo}
                                                            onChange={(e) => passo(i, 'se', { tipo: e.target.value, passo: se.passo || anteriores.at(-1).id, texto: se.texto || '' })}>
                                                            {Object.entries(CONDICOES).map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
                                                        </select>
                                                        {se.tipo !== 'sempre' && (
                                                            <select aria-label={`Passo que a condição do passo ${i + 1} olha`} className={`${SEL} h-8 w-48`} value={se.passo} onChange={(e) => passo(i, 'se', { ...se, passo: e.target.value })}>
                                                                {anteriores.map((x) => <option key={x.id} value={x.id}>{x.titulo}</option>)}
                                                            </select>
                                                        )}
                                                        {(se.tipo === 'contem' || se.tipo === 'nao_contem') && (
                                                            <Input className="h-8 w-56" aria-label={`Texto da condição do passo ${i + 1}`} value={se.texto} maxLength={100} placeholder="ex.: contrato" onChange={(e) => passo(i, 'se', { ...se, texto: e.target.value })} />
                                                        )}
                                                    </div>
                                                );
                                            })()}
                                        </li>
                                    ))}</ol>
                                    {v.passos.length < 8 && <Button size="sm" variant="outline" className="gap-1" onClick={() => set('passos', [...v.passos, { titulo: `Passo ${v.passos.length + 1}`, agente: 'redator', instrucao: '', buscar: '', paralelo: false }])}><Plus className="h-4 w-4" aria-hidden /> Passo</Button>}
                                </fieldset>
                            )}
                            {aberto.tipo === 'perfis' && (<>
                                <label className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100"><Checkbox checked={v.padrao} onCheckedChange={(x) => set('padrao', x === true)} /> Perfil padrão (vale quando a pessoa não escolhe)</label>
                                <Marcar rotulo="Ferramentas ligadas" itens={ferramentas} valor={v.ferramentas} mudar={(x) => set('ferramentas', x)} />
                                <Marcar rotulo="Agentes" itens={perso.agentes.filter((a) => a.id)} valor={v.agentes} mudar={(x) => set('agentes', x)} />
                                <Marcar rotulo="Skills" itens={perso.skills.filter((s) => s.id)} valor={v.skills} mudar={(x) => set('skills', x)} />
                                <Marcar rotulo="Pipelines" itens={perso.pipelines.filter((p) => p.id)} valor={v.pipelines} mudar={(x) => set('pipelines', x)} />
                                <p className={AJUDA}>Itens criados agora aparecem aqui depois de salvar.</p>
                                {quem && (
                                    <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700" id="perfil-quem">
                                        <p className={ROT}>Quem vê este perfil</p>
                                        <p className={AJUDA}>Sem nada marcado, todos do órgão veem. Marcando unidades ou pessoas, só elas veem e escolhem este perfil na conversa. O perfil padrão é sempre para todos.</p>
                                        <Marcar rotulo="Unidades (lotação)" vazio="Nenhuma unidade ativa em Estrutura e equipes." itens={quem.unidades || []} valor={v.unidades || []} mudar={(x) => set('unidades', x)} />
                                        <Marcar rotulo="Pessoas" itens={(quem.membros || []).map((m) => ({ id: m.uid, nome: m.nome }))} valor={v.pessoas || []} mudar={(x) => set('pessoas', x)} />
                                    </div>
                                )}
                            </>)}
                        </div>
                        <DialogFooter>
                            <Button variant="outline" onClick={() => setAberto(null)}>Cancelar</Button>
                            <Button id="perso-item-ok" onClick={salvarItem} disabled={!v.nome.trim()}>Aplicar</Button>
                        </DialogFooter>
                    </>)}
                </DialogContent>
            </Dialog>
        </>
    );
}
