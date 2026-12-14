import React, { useEffect, useRef, useState } from 'react';
import { BarraSalvar } from './comum';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Download, Library, Loader2, Package, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { labAcervo, labConversa } from '@/services/laboratorioService';
import PersoEditor from './PersoEditor';
import RevisarPerso from './RevisarPerso';
import { MAX_INSTRUCOES_SKILL } from '@/lib/enxugarSkills';

/**
 * Painel Administrativo › Assistente › Agentes e skills (etapa 9): perfis, agentes,
 * skills e pipelines do órgão; kits prontos do SIGO (C1) e cópia da biblioteca; pacote para outro órgão.
 */
const NOME_GRUPO = { perfis: 'Perfis (kits completos)', agentes: 'Agentes', skills: 'Skills', pipelines: 'Pipelines' };
const doSigo = (id) => id.startsWith('sigo-');
export function ConfigPerso({ organization }) {
    const orgId = organization.id;
    const qc = useQueryClient();
    const q = useQuery({ queryKey: ['lab-perso', orgId], queryFn: () => labConversa(orgId, 'perso_obter'), retry: false });
    const [perso, setPerso] = useState(null);
    const [mudou, setMudou] = useState(false);
    const [salvando, setSalvando] = useState('');
    const [bib, setBib] = useState(null); // escolha da biblioteca
    const arquivo = useRef(null);
    useEffect(() => { if (q.data) { setPerso(q.data.perso); setMudou(false); } }, [q.data]);

    if (q.isLoading || (!perso && !q.isError)) return <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</div>;
    if (q.isError) return <ErroQuery q={q} />;
    const d = q.data;
    const recarregar = () => { qc.invalidateQueries({ queryKey: ['lab-perso', orgId] }); qc.invalidateQueries({ queryKey: ['lab-assist-estado', orgId] }); };
    const executar = async (nome, fn, ok) => {
        setSalvando(nome);
        try { const r = await fn(); toast.success(typeof ok === 'function' ? ok(r) : ok); recarregar(); return r; } catch (err) { toast.error(err?.message || 'Não foi possível concluir.'); return null; } finally { setSalvando(''); }
    };
    const salvar = () => {
        // O servidor corta as instruções no limite; aqui a pessoa é avisada antes de perder o fim do texto.
        const longas = perso.skills.filter((s) => String(s.instrucoes || '').length > MAX_INSTRUCOES_SKILL);
        if (longas.length) { toast.error(`Instruções acima de ${MAX_INSTRUCOES_SKILL.toLocaleString('pt-BR')} caracteres em: ${longas.map((s) => s.nome).join(', ')}. Condense com "Melhorar com IA" ou à mão antes de Salvar.`, { duration: 10000 }); return null; }
        return executar('salvar', () => labConversa(orgId, 'perso_salvar', { perso }), 'Agentes, skills, pipelines e perfis salvos.');
    };
    const exportar = async () => {
        const r = await executar('exportar', () => labConversa(orgId, 'perso_exportar'), 'Pacote gerado.');
        if (!r) return;
        const url = URL.createObjectURL(new Blob([JSON.stringify(r.pacote, null, 2)], { type: 'application/json' }));
        Object.assign(document.createElement('a'), { href: url, download: `laboratorio-pacote-${new Date().toISOString().slice(0, 10)}.json` }).click();
        URL.revokeObjectURL(url);
    };
    // A9: skill no padrão aberto (SKILL.md), baixada como está salva.
    const baixarSkill = async (s) => {
        if (mudou) { toast.error('Salve antes de baixar: o arquivo sai do que está salvo.'); return; }
        const r = await executar('exportar', () => labConversa(orgId, 'perso_exportar', { skill: s.id }), 'SKILL.md gerado.');
        if (!r) return;
        const url = URL.createObjectURL(new Blob([r.arquivo.texto], { type: 'text/markdown' }));
        Object.assign(document.createElement('a'), { href: url, download: `${r.arquivo.pasta}-SKILL.md` }).click();
        URL.revokeObjectURL(url);
    };
    const importar = async (file) => {
        if (!file) return;
        if (/\.md$/i.test(file.name)) {
            await executar('importar', async () => labConversa(orgId, 'perso_importar', { skill_md: await file.text() }), 'Skill importada do SKILL.md, desligada. Revise e ligue.');
            if (arquivo.current) arquivo.current.value = '';
            return;
        }
        let pacote;
        try { pacote = JSON.parse(await file.text()); } catch { toast.error('O arquivo não é um JSON válido.'); return; }
        await executar('importar', () => labConversa(orgId, 'perso_importar', { pacote }), (r) => `Importado: ${r.relatorio.agentes} agente(s), ${r.relatorio.skills} skill(s), ${r.relatorio.pipelines} pipeline(s), ${r.relatorio.perfis} perfil(is). Revise e ligue os itens.`);
        if (arquivo.current) arquivo.current.value = '';
    };
    const buscarDocs = async (texto) => {
        try { return (await labAcervo(orgId, 'listar', { q: texto })).itens.slice(0, 20).map((x) => ({ id: x.id, titulo: x.titulo })); } catch (err) { toast.error(err?.message || 'Não foi possível buscar.'); return []; }
    };
    // A8: gerador de instruções (o resultado volta para revisão no editor).
    const gerar = async (tipo, v) => {
        try {
            const r = await labConversa(orgId, 'perso_gerar', { tipo, item: v.id, nome: v.nome, descricao: v.descricao, rascunho: v.instrucoes });
            return { ...r.gerado, modelo: r.modelo, evidencias: r.evidencias };
        } catch (err) { toast.error(err?.message || 'Não foi possível gerar.'); return null; }
    };
    const bibVazia = !d.biblioteca.agentes.length && !d.biblioteca.skills.length && !d.biblioteca.pipelines.length && !d.biblioteca.perfis.length;
    const ja = (k, id) => d.perso[k].some((x) => x.id === id);
    const copiar = (itens, ligar) => executar('copiar', () => labConversa(orgId, 'biblioteca_copiar', { itens, ligar }),
        (r) => `Instalado${r.relatorio.ligado ? ' e ligado' : ' (desligado, para revisão)'}: ${r.relatorio.agentes} agente(s), ${r.relatorio.skills} skill(s), ${r.relatorio.pipelines} pipeline(s), ${r.relatorio.perfis} perfil(is).`);
    const kits = d.biblioteca.perfis.filter((f) => doSigo(f.id));

    return (
        <div className="space-y-4">
            <BarraSalvar sujo={mudou} topo>
                <Button id="perso-salvar" onClick={salvar} disabled={!!salvando || !mudou} className="gap-1.5">{salvando === 'salvar' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Salvar</Button>
                <span className="flex-1" />
                <Button id="biblioteca-abrir" variant="outline" className="gap-1.5" disabled={bibVazia || mudou} title={mudou ? 'Salve antes' : bibVazia ? 'A biblioteca está vazia' : undefined} onClick={() => setBib({ agentes: [], skills: [], pipelines: [], perfis: [], ligar: false })}><Library className="h-4 w-4" aria-hidden /> Copiar da biblioteca</Button>
                <Button variant="outline" className="gap-1.5" disabled={!!salvando || mudou} onClick={exportar}><Download className="h-4 w-4" aria-hidden /> Exportar pacote</Button>
                <input ref={arquivo} type="file" accept="application/json,.json,text/markdown,.md" className="hidden" aria-hidden tabIndex={-1} onChange={(e) => importar(e.target.files?.[0])} />
                <Button variant="outline" className="gap-1.5" disabled={!!salvando || mudou} onClick={() => arquivo.current?.click()}><Upload className="h-4 w-4" aria-hidden /> Importar pacote ou SKILL.md</Button>
            </BarraSalvar>
            {kits.length > 0 && (
                <section aria-labelledby="kits-sigo" className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                    <h3 id="kits-sigo" className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white"><Package className="h-4 w-4" aria-hidden /> Kits prontos do SIGO</h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300">Cada kit é um perfil com agentes especialistas, skills de peças e pipelines para o trabalho do Ministério Público. Vem sem modelo (usa os do orquestrador ou os que você escolher) e pode ser alterado à vontade depois de instalado.</p>
                    <ul className="grid gap-2 lg:grid-cols-2">
                        {kits.map((f) => {
                            const instalado = ja('perfis', f.id);
                            return (
                                <li key={f.id} data-kit={f.id} className="space-y-2 rounded-md border border-slate-200 p-3 dark:border-slate-700">
                                    <p className="font-medium text-slate-900 dark:text-white">{f.nome} {instalado && <span className="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-medium text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100">Instalado</span>}</p>
                                    <p className="text-sm text-slate-600 dark:text-slate-300">{f.descricao}</p>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">{f.agentes.length} agentes, {f.skills.length} skills, {f.pipelines.length} pipelines</p>
                                    {!instalado && (
                                        <div className="flex flex-wrap gap-2">
                                            <Button size="sm" id={`kit-ligar-${f.id}`} disabled={!!salvando || mudou} title={mudou ? 'Salve antes' : undefined} onClick={() => copiar({ perfis: [f.id] }, true)}>Instalar e ligar</Button>
                                            <Button size="sm" variant="outline" id={`kit-instalar-${f.id}`} disabled={!!salvando || mudou} title={mudou ? 'Salve antes' : undefined} onClick={() => copiar({ perfis: [f.id] }, false)}>Instalar desligado</Button>
                                        </div>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </section>
            )}
            {!d.modelos.length && <Alert><AlertDescription>O catálogo do órgão não tem modelos: os agentes usarão os do orquestrador. Cadastre modelos na aba Modelos.</AlertDescription></Alert>}
            <RevisarPerso perso={perso} uso={d.uso || {}} limites={d.limites} mudar={(p) => { setPerso(p); setMudou(true); }} />
            <PersoEditor perso={perso} mudar={(p) => { setPerso(p); setMudou(true); }} quem={{ unidades: d.unidades, membros: d.membros }} modelos={d.modelos} ferramentas={d.ferramentas} buscarDocs={buscarDocs} nomesDocs={d.nomes_docs} gerar={gerar} baixarSkill={baixarSkill} />
            <fieldset className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <legend className="px-1 font-semibold text-slate-900 dark:text-white">Ferramentas dos módulos</legend>
                <p className="text-sm text-slate-600 dark:text-slate-300">Ligadas no perfil, deixam o assistente ler o Processo Eletrônico, o Fluxo Recursal, Consultas, Expedientes, Parcerias, Jurimetria, Panorama, o Calendário, a Estrutura e os modelos, sempre com o acesso de quem pergunta: ele só lê o que a pessoa vê na tela. Só leitura: nada é alterado.</p>
                <label className="flex items-start gap-2 text-sm text-slate-800 dark:text-slate-100">
                    <Checkbox id="ferramentas-restrito" className="mt-0.5" checked={d.ferramentas_restrito} disabled={!!salvando}
                        onCheckedChange={(v) => executar('restrito', () => labConversa(orgId, 'ferramentas_salvar', { restrito: v === true }), v === true ? 'As ferramentas agora leem registros com sigilo ou acesso restrito.' : 'Registros com sigilo ou acesso restrito voltam a ficar fora das ferramentas.')} />
                    <span>Permitir que as ferramentas enviem à IA processos com <strong>sigilo restrito</strong> e registros com <strong>acesso restrito</strong> (de quem pode vê-los). Desmarcado, eles ficam de fora e a trilha avisa.</span>
                </label>
            </fieldset>
            <p className="text-xs text-slate-500 dark:text-slate-400">O pacote leva agentes, skills, pipelines e perfis, sem modelos nem documentos do acervo. Importados entram desligados, para revisão.</p>

            <Dialog open={!!bib} onOpenChange={(o) => !o && setBib(null)}>
                <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Copiar da biblioteca</DialogTitle>
                        <DialogDescription>Itens do SIGO e da biblioteca da plataforma. A cópia é do órgão, leva o que cada item usa (o kit de um perfil, os agentes de um pipeline, as skills de um agente) e pode ser alterada à vontade.</DialogDescription>
                    </DialogHeader>
                    {bib && ['perfis', 'agentes', 'skills', 'pipelines'].map((k) => d.biblioteca[k].length > 0 && (
                        <fieldset key={k} className="space-y-1">
                            <legend className="font-semibold text-slate-900 dark:text-white">{NOME_GRUPO[k]}</legend>
                            <ul className="space-y-1">{d.biblioteca[k].map((x) => (
                                <li key={x.id}><label className="flex items-start gap-2 text-sm text-slate-800 dark:text-slate-100">
                                    <Checkbox className="mt-0.5" disabled={ja(k, x.id)} checked={ja(k, x.id) || bib[k].includes(x.id)} onCheckedChange={(v) => setBib({ ...bib, [k]: v === true ? [...bib[k], x.id] : bib[k].filter((y) => y !== x.id) })} />
                                    <span><span className="font-medium">{x.nome}</span>{doSigo(x.id) && <span className="ml-1 text-xs text-indigo-700 dark:text-indigo-300">SIGO</span>}{ja(k, x.id) && <span className="ml-1 text-xs text-emerald-700 dark:text-emerald-300">já no órgão</span>} <span className="text-slate-500 dark:text-slate-400">{x.descricao}</span></span>
                                </label></li>
                            ))}</ul>
                        </fieldset>
                    ))}
                    {bib && (
                        <label className="flex items-start gap-2 text-sm text-slate-800 dark:text-slate-100">
                            <Checkbox id="biblioteca-ligar" className="mt-0.5" checked={bib.ligar} onCheckedChange={(v) => setBib({ ...bib, ligar: v === true })} />
                            <span>Instalar já ligado <span className="block text-xs text-slate-500 dark:text-slate-400">Desmarcado, entra desligado para você revisar e ligar.</span></span>
                        </label>
                    )}
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setBib(null)}>Cancelar</Button>
                        <Button id="biblioteca-copiar" disabled={!!salvando || !bib || !(bib.agentes.length + bib.skills.length + bib.pipelines.length + bib.perfis.length)}
                            onClick={async () => { if (await copiar({ agentes: bib.agentes, skills: bib.skills, pipelines: bib.pipelines, perfis: bib.perfis }, bib.ligar)) setBib(null); }}>Copiar para o órgão</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
