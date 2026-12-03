import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Download, Library, Loader2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { labAcervo, labConversa } from '@/services/laboratorioService';
import PersoEditor from './PersoEditor';

/**
 * Painel Administrativo › Laboratório › Agentes e skills (etapa 9): perfis, agentes,
 * skills e pipelines do órgão; cópia da biblioteca da plataforma; pacote para outro órgão.
 */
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
    const salvar = () => executar('salvar', () => labConversa(orgId, 'perso_salvar', { perso }), 'Agentes, skills, pipelines e perfis salvos.');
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
            const r = await labConversa(orgId, 'perso_gerar', { tipo, nome: v.nome, descricao: v.descricao, rascunho: v.instrucoes });
            return { ...r.gerado, modelo: r.modelo };
        } catch (err) { toast.error(err?.message || 'Não foi possível gerar.'); return null; }
    };
    const bibVazia = !d.biblioteca.agentes.length && !d.biblioteca.skills.length && !d.biblioteca.pipelines.length;

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <Button id="perso-salvar" onClick={salvar} disabled={!!salvando || !mudou} className="gap-1.5">{salvando === 'salvar' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Salvar</Button>
                {mudou && <span className="text-sm text-amber-700 dark:text-amber-300" role="status">Há mudanças não salvas.</span>}
                <span className="flex-1" />
                <Button variant="outline" className="gap-1.5" disabled={bibVazia || mudou} title={mudou ? 'Salve antes' : bibVazia ? 'A biblioteca da plataforma está vazia' : undefined} onClick={() => setBib({ agentes: [], skills: [], pipelines: [] })}><Library className="h-4 w-4" aria-hidden /> Copiar da biblioteca</Button>
                <Button variant="outline" className="gap-1.5" disabled={!!salvando || mudou} onClick={exportar}><Download className="h-4 w-4" aria-hidden /> Exportar pacote</Button>
                <input ref={arquivo} type="file" accept="application/json,.json,text/markdown,.md" className="hidden" aria-hidden tabIndex={-1} onChange={(e) => importar(e.target.files?.[0])} />
                <Button variant="outline" className="gap-1.5" disabled={!!salvando || mudou} onClick={() => arquivo.current?.click()}><Upload className="h-4 w-4" aria-hidden /> Importar pacote ou SKILL.md</Button>
            </div>
            {!d.modelos.length && <Alert><AlertDescription>O catálogo do órgão não tem modelos: os agentes usarão os do orquestrador. Cadastre modelos na aba Modelos.</AlertDescription></Alert>}
            <PersoEditor perso={perso} mudar={(p) => { setPerso(p); setMudou(true); }} modelos={d.modelos} ferramentas={d.ferramentas} buscarDocs={buscarDocs} nomesDocs={d.nomes_docs} gerar={gerar} baixarSkill={baixarSkill} />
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
                        <DialogTitle>Copiar da biblioteca da plataforma</DialogTitle>
                        <DialogDescription>A cópia é do órgão: entra desligada, com o que cada item usa (agentes de um pipeline, skills de um agente), e pode ser alterada à vontade.</DialogDescription>
                    </DialogHeader>
                    {bib && ['agentes', 'skills', 'pipelines'].map((k) => d.biblioteca[k].length > 0 && (
                        <fieldset key={k} className="space-y-1">
                            <legend className="font-semibold text-slate-900 dark:text-white">{{ agentes: 'Agentes', skills: 'Skills', pipelines: 'Pipelines' }[k]}</legend>
                            <ul className="space-y-1">{d.biblioteca[k].map((x) => (
                                <li key={x.id}><label className="flex items-start gap-2 text-sm text-slate-800 dark:text-slate-100">
                                    <Checkbox className="mt-0.5" checked={bib[k].includes(x.id)} onCheckedChange={(v) => setBib({ ...bib, [k]: v === true ? [...bib[k], x.id] : bib[k].filter((y) => y !== x.id) })} />
                                    <span><span className="font-medium">{x.nome}</span> <span className="text-slate-500 dark:text-slate-400">{x.descricao}</span></span>
                                </label></li>
                            ))}</ul>
                        </fieldset>
                    ))}
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setBib(null)}>Cancelar</Button>
                        <Button id="biblioteca-copiar" disabled={!!salvando || !bib || !(bib.agentes.length + bib.skills.length + bib.pipelines.length)}
                            onClick={async () => { if (await executar('copiar', () => labConversa(orgId, 'biblioteca_copiar', { itens: bib }), (r) => `Copiado: ${r.relatorio.agentes} agente(s), ${r.relatorio.skills} skill(s), ${r.relatorio.pipelines} pipeline(s).`)) setBib(null); }}>Copiar para o órgão</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
