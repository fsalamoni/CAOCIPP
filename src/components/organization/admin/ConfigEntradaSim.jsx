import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Loader2, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { simEntrada } from '@/services/functionsService';

/**
 * Painel Administrativo › Computadores e integrações › Computadores do órgão, parte Entrada do SIM (docs/ENTRADA_SIM.md).
 * Liga o "Buscar no SIM" dos painéis e ajusta tudo o que o robô usa: endereços, grupos e escaninhos,
 * palavras de consulta e expediente, regras de matéria, documentos lidos e a IA opcional.
 * Exporta e importa a configuração (para outro órgão), sem levar o liga/desliga e a IA.
 */

const cartao = 'rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700 dark:bg-slate-900';
const titulo = 'font-semibold text-slate-900 dark:text-white';
const ajuda = 'text-sm text-slate-600 dark:text-slate-300';
const seletor = 'h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm dark:bg-slate-900';

const linhas = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean);
const virgulas = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);

function Lista({ id, rotulo, dica, valor, mudar, rows = 3 }) {
    return (
        <div className="space-y-1">
            <Label htmlFor={id}>{rotulo}</Label>
            <Textarea id={id} rows={rows} value={valor.join('\n')} onChange={(e) => mudar(e.target.value.split('\n'))} onBlur={(e) => mudar(linhas(e.target.value))} />
            {dica && <p className="text-xs text-slate-500">{dica}</p>}
        </div>
    );
}

function Numero({ id, rotulo, dica, valor, mudar, min, max }) {
    return (
        <div className="space-y-1">
            <Label htmlFor={id}>{rotulo}</Label>
            <Input id={id} type="number" min={min} max={max} value={valor} onChange={(e) => mudar(Number(e.target.value))} className="w-32" />
            {dica && <p className="text-xs text-slate-500">{dica}</p>}
        </div>
    );
}

export default function ConfigEntradaSim({ organization }) {
    const orgId = organization.id;
    const qc = useQueryClient();
    const q = useQuery({ queryKey: ['sim-entrada-config', orgId], queryFn: () => simEntrada(orgId, 'config'), retry: false });
    const [c, setC] = useState(null);
    const [salvando, setSalvando] = useState(false);
    const arquivo = useRef(null);

    useEffect(() => { if (q.data?.config) setC(structuredClone(q.data.config)); }, [q.data]);

    if (q.isLoading || (q.data && !c)) {
        return <div role="status" className="flex items-center gap-2 text-sm text-slate-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</div>;
    }
    if (q.isError) return <ErroQuery q={q} />;

    const { materias = {}, modelos = [], ia_do_orgao: iaDoOrgao, modulos = {} } = q.data;
    const muda = (caminho, valor) => setC((atual) => {
        const novo = structuredClone(atual);
        const partes = caminho.split('.');
        let o = novo;
        for (const p of partes.slice(0, -1)) o = o[p];
        o[partes.at(-1)] = valor;
        return novo;
    });

    const salvar = async (extra = { config: c }) => {
        setSalvando(true);
        try {
            const r = await simEntrada(orgId, 'salvar_config', extra);
            setC(structuredClone(r.config));
            qc.invalidateQueries({ queryKey: ['sim-entrada-config', orgId] });
            toast.success('Entrada do SIM salva.');
        } catch (e) { toast.error(e?.message || 'Não foi possível salvar.'); } finally { setSalvando(false); }
    };

    const exportar = () => {
        const blob = new Blob([JSON.stringify(q.data.exportar, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'entrada-sim.json';
        a.click();
        URL.revokeObjectURL(a.href);
    };

    const importar = async (file) => {
        if (!file) return;
        try { await salvar({ arquivo: JSON.parse(await file.text()) }); } catch { toast.error('O arquivo não é um JSON válido.'); }
        arquivo.current.value = '';
    };

    const regras = c.materias || [];
    const mudaRegra = (i, dados) => muda('materias', regras.map((r, j) => (j === i ? { ...r, ...dados } : r)));
    const escolhidos = c.ia?.modelos || [];
    const marcado = (m) => escolhidos.some((e) => e.provedor === m.provedor && e.modelo === m.id);
    const alternaModelo = (m, sim) => muda('ia.modelos', sim
        ? [...escolhidos, { provedor: m.provedor, modelo: m.id }].slice(0, 3)
        : escolhidos.filter((e) => !(e.provedor === m.provedor && e.modelo === m.id)));

    return (
        <div className="space-y-4">
            <section className={cartao} aria-labelledby="sim-liga">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <h3 id="sim-liga" className={titulo}>Buscar no SIM</h3>
                        <p className={ajuda}>
                            Mostra o botão “Buscar no SIM” nos painéis de Consultas e Expedientes. A extensão “SIGO leitor” lê as Tarefas do SIM no navegador
                            de quem usa, com o login dessa pessoa (o SIGO nunca recebe a senha). O texto lido só serve para montar a proposta e não é guardado.
                        </p>
                    </div>
                    <Switch checked={!!c.ativo} onCheckedChange={(v) => muda('ativo', v)} aria-labelledby="sim-liga" />
                </div>
                {!modulos.consultas && !modulos.expedientes && (
                    <Alert><AlertDescription>Consultas e Expedientes estão desligados neste órgão; o botão não terá onde registrar.</AlertDescription></Alert>
                )}
            </section>

            <section className={cartao} aria-labelledby="sim-end">
                <h3 id="sim-end" className={titulo}>Endereços do SIM</h3>
                <div className="space-y-1">
                    <Label htmlFor="sim-lista">Página das Tarefas</Label>
                    <Input id="sim-lista" value={c.listaUrl} onChange={(e) => muda('listaUrl', e.target.value)} />
                </div>
                <div className="space-y-1">
                    <Label htmlFor="sim-proc">Página do procedimento</Label>
                    <Input id="sim-proc" value={c.procedimentoUrl} onChange={(e) => muda('procedimentoUrl', e.target.value)} />
                    <p className="text-xs text-slate-500">Use {'{numero}'} onde entra o número do PGEA. Só endereços https; a extensão só baixa documentos deste mesmo endereço.</p>
                </div>
            </section>

            <section className={cartao} aria-labelledby="sim-tarefas">
                <h3 id="sim-tarefas" className={titulo}>Quais tarefas entram e de que tipo são</h3>
                <Lista id="sim-grupos" rotulo="Grupos do SIM (um por linha)" dica="Vazio = todos os grupos da sua lista de Tarefas." valor={c.grupos} mudar={(v) => muda('grupos', v)} />
                <div className="grid gap-3 md:grid-cols-3">
                    <Lista id="sim-esc-c" rotulo="Escaninhos que são consulta" valor={c.escaninhos.consulta} mudar={(v) => muda('escaninhos.consulta', v)} />
                    <Lista id="sim-esc-e" rotulo="Escaninhos que são expediente" valor={c.escaninhos.expediente} mudar={(v) => muda('escaninhos.expediente', v)} />
                    <Lista id="sim-esc-f" rotulo="Escaninhos fora desta entrada" valor={c.escaninhos.fora} mudar={(v) => muda('escaninhos.fora', v)} />
                </div>
                <p className="text-xs text-slate-500">O escaninho decide com certeza. Sem escaninho, valem as palavras abaixo (a descrição da tarefa pesa mais que o documento).</p>
                <div className="grid gap-3 md:grid-cols-2">
                    <Lista id="sim-pal-c" rotulo="Palavras de consulta" rows={5} valor={c.palavras.consulta} mudar={(v) => muda('palavras.consulta', v)} />
                    <Lista id="sim-pal-e" rotulo="Palavras de expediente" rows={5} valor={c.palavras.expediente} mudar={(v) => muda('palavras.expediente', v)} />
                </div>
            </section>

            <section className={cartao} aria-labelledby="sim-docs">
                <h3 id="sim-docs" className={titulo}>Documentos lidos</h3>
                <p className={ajuda}>A extensão baixa os documentos dos eventos, do mais antigo para o mais novo, pulando os nomes abaixo. Documento digitalizado sem texto não é lido (sem OCR).</p>
                <Lista id="sim-ign" rotulo="Nomes de documento a pular" rows={4} valor={c.documentos.ignorar} mudar={(v) => muda('documentos.ignorar', v)} />
                <div className="flex flex-wrap gap-6">
                    <Numero id="sim-max" rotulo="Documentos por PGEA" dica="0 = só a página do PGEA." min={0} max={10} valor={c.documentos.max} mudar={(v) => muda('documentos.max', v)} />
                    <Numero id="sim-pag" rotulo="Páginas por PDF" min={1} max={300} valor={c.documentos.maxPaginas} mudar={(v) => muda('documentos.maxPaginas', v)} />
                    <Numero id="sim-car" rotulo="Caracteres analisados" min={5000} max={200000} valor={c.maxCaracteres} mudar={(v) => muda('maxCaracteres', v)} />
                    <Numero id="sim-int" rotulo="Segundos entre PGEAs" dica="Pausa na leitura em lote." min={1} max={60} valor={c.intervaloSegundos} mudar={(v) => muda('intervaloSegundos', v)} />
                    <Numero id="sim-esp" rotulo="Paciência com o SIM (segundos)" dica="Sem PGEA novo por esse tempo, a lista está completa. Aumente se o SIM estiver lento." min={5} max={60} valor={c.esperaSegundos} mudar={(v) => muda('esperaSegundos', v)} />
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-1">
                        <Label htmlFor="sim-evento">Evento que marca a entrada no órgão</Label>
                        <Input id="sim-evento" value={c.eventoEntrada} onChange={(e) => muda('eventoEntrada', e.target.value)} />
                        <p className="text-xs text-slate-500">Usado quando a tarefa não traz o “Desde”.</p>
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="sim-sistema">Campo “Sistema” dos expedientes</Label>
                        <Input id="sim-sistema" value={c.sistemaExpediente} onChange={(e) => muda('sistemaExpediente', e.target.value)} />
                    </div>
                </div>
            </section>

            <section className={cartao} aria-labelledby="sim-mat">
                <h3 id="sim-mat" className={titulo}>Matéria da consulta</h3>
                <p className={ajuda}>Cada regra liga palavras a uma matéria do órgão. Ganha a regra com mais palavras encontradas; empate fica “a conferir”.</p>
                <div className="space-y-2">
                    {regras.map((r, i) => (
                        <div key={i} className="grid gap-2 rounded-lg border border-slate-200 p-2 md:grid-cols-[1fr_1fr_2fr_auto] dark:border-slate-700">
                            <select aria-label={`Matéria da regra ${i + 1}`} className={seletor} value={r.categoria} onChange={(e) => mudaRegra(i, { categoria: e.target.value, subcategoria: '' })}>
                                <option value="">Escolha a matéria</option>
                                {Object.keys(materias).map((k) => <option key={k} value={k}>{k}</option>)}
                            </select>
                            <select aria-label={`Submatéria da regra ${i + 1}`} className={seletor} value={r.subcategoria} onChange={(e) => mudaRegra(i, { subcategoria: e.target.value })}>
                                <option value="">(sem submatéria)</option>
                                {(materias[r.categoria] || []).map((s) => <option key={s} value={s}>{s}</option>)}
                            </select>
                            <Input aria-label={`Palavras da regra ${i + 1}, separadas por vírgula`} value={(r.palavras || []).join(', ')}
                                onChange={(e) => mudaRegra(i, { palavras: e.target.value.split(',') })} onBlur={(e) => mudaRegra(i, { palavras: virgulas(e.target.value) })} />
                            <Button variant="ghost" size="icon" aria-label={`Apagar a regra ${i + 1}`} onClick={() => muda('materias', regras.filter((_, j) => j !== i))}>
                                <Trash2 className="h-4 w-4" />
                            </Button>
                        </div>
                    ))}
                </div>
                <Button variant="outline" size="sm" onClick={() => muda('materias', [...regras, { categoria: '', subcategoria: '', palavras: [] }])}>
                    <Plus className="mr-1 h-4 w-4" /> Nova regra
                </Button>
            </section>

            <section className={cartao} aria-labelledby="sim-ia">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <h3 id="sim-ia" className={titulo}>Sugestão da IA (opcional)</h3>
                        <p className={ajuda}>
                            Mostra “Pedir sugestão à IA” em cada PGEA lido. O texto vai pseudonimizado, como dado sensível, aos modelos escolhidos (na ordem, um é reserva do outro).
                            A sugestão só vale de listas do órgão e nunca grava sozinha.
                        </p>
                    </div>
                    <Switch checked={!!c.ia?.ativo} disabled={!iaDoOrgao} onCheckedChange={(v) => muda('ia.ativo', v)} aria-labelledby="sim-ia" />
                </div>
                {!iaDoOrgao ? (
                    <p className="text-sm text-amber-700 dark:text-amber-300">A IA do órgão está desligada (Painel Administrativo › Inteligência artificial).</p>
                ) : c.ia?.ativo && (
                    modelos.length === 0 ? <p className={ajuda}>Nenhum modelo de texto no catálogo do órgão.</p> : (
                        <fieldset className="space-y-1">
                            <legend className="text-sm font-medium">Modelos (até 3, na ordem em que marcar)</legend>
                            {modelos.map((m) => {
                                const id = `sim-m-${m.provedor}-${m.id}`;
                                const pos = escolhidos.findIndex((e) => e.provedor === m.provedor && e.modelo === m.id);
                                return (
                                    <div key={id} className="flex items-center gap-2">
                                        <Checkbox id={id} checked={marcado(m)} disabled={!marcado(m) && escolhidos.length >= 3} onCheckedChange={(v) => alternaModelo(m, v === true)} />
                                        <Label htmlFor={id} className="font-normal">{m.nome} <span className="text-slate-500">· {m.provedor_nome || m.provedor}</span>{pos >= 0 && <span className="ml-1 text-xs text-indigo-600">({pos + 1}º)</span>}</Label>
                                    </div>
                                );
                            })}
                        </fieldset>
                    )
                )}
            </section>

            <div className="flex flex-wrap items-center gap-2">
                <Button onClick={() => salvar()} disabled={salvando}>
                    {salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />} Salvar
                </Button>
                <Button variant="outline" onClick={() => setC(structuredClone(q.data.config))} disabled={salvando}>
                    <RotateCcw className="mr-2 h-4 w-4" /> Desfazer mudanças
                </Button>
                <Button variant="outline" onClick={exportar}><Download className="mr-2 h-4 w-4" /> Exportar</Button>
                <Button variant="outline" onClick={() => arquivo.current?.click()} disabled={salvando}><Upload className="mr-2 h-4 w-4" /> Importar</Button>
                <input ref={arquivo} type="file" accept="application/json,.json" className="hidden" onChange={(e) => importar(e.target.files?.[0])} />
            </div>
            <p className="text-xs text-slate-500">Exportar gera um arquivo para outro órgão; ao importar, o arquivo substitui tudo, menos o liga/desliga e a IA deste órgão, e já é salvo.</p>
        </div>
    );
}
