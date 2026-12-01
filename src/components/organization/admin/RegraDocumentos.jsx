import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FileSignature, Loader2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { secConfig } from '@/services/secretariaService';
import { salvarRegraDocumentos } from '@/services/registroDocumentosService';
import { FASES_DOCUMENTOS, listaDeAtribuicoes, nomeDaFase, regraDocumentos } from '@/lib/registroDocumentos';

const NOME = { processes: 'Consultas', expedientes: 'Expedientes', parcerias: 'Parcerias' };
const REDIGE = [
    ['responsavel', 'Só o responsável pelo registro'],
    ['equipe', 'O responsável e quem está lotado com ele numa unidade'],
    ['membros', 'Qualquer membro do órgão'],
];
const APROVA = [
    ['gestor', 'Quem gere uma unidade onde o responsável está lotado'],
    ['decisoria', 'Quem tem a função decisória ou gere uma unidade que decide (gabinete)'],
    ['membros', 'Qualquer membro do órgão'],
];
const ASSINA = [
    ['nao', 'Sem assinatura da plataforma'],
    ['opcional', 'Quem aprova escolhe se assina'],
    ['obrigatoria', 'Sempre assinado por quem aprova'],
];

function Opcoes({ nome, valor, opcoes, onChange, legenda }) {
    return (
        <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium text-slate-900 dark:text-white mb-1">{legenda}</legend>
            {opcoes.map(([v, r]) => (
                <label key={v} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                    <input type="radio" name={nome} value={v} checked={valor === v} onChange={() => onChange(v)} className="h-4 w-4 accent-indigo-600" /> {r}
                </label>
            ))}
        </fieldset>
    );
}

function Fases({ modulo, legenda, valor, onChange }) {
    return (
        <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium text-slate-900 dark:text-white mb-1">{legenda}</legend>
            {FASES_DOCUMENTOS[modulo].map((f) => (
                <label key={f} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                    <Checkbox checked={valor.includes(f)} onCheckedChange={(c) => onChange(c === true ? [...valor, f] : valor.filter((x) => x !== f))} /> {nomeDaFase(modulo, f)}
                </label>
            ))}
        </fieldset>
    );
}

/**
 * Chave e regras dos documentos (minuta, anexos e aprovação) de um módulo, no
 * Painel Administrativo. Só quem configura o módulo salva (o servidor confere).
 */
export default function RegraDocumentos({ organization, modulo }) {
    const salvo = useMemo(() => regraDocumentos(organization, modulo), [organization, modulo]);
    const [r, setR] = useState(salvo);
    const [redigeTxt, setRedigeTxt] = useState(salvo.atribuicoes_redige.join(', '));
    const [aprovaTxt, setAprovaTxt] = useState(salvo.atribuicoes_aprova.join(', '));
    const [ocupado, setOcupado] = useState(false);
    useEffect(() => { setR(salvo); setRedigeTxt(salvo.atribuicoes_redige.join(', ')); setAprovaTxt(salvo.atribuicoes_aprova.join(', ')); }, [salvo]);
    // Atribuições já usadas na Estrutura e equipes, como sugestão.
    const estrutura = useQuery({ queryKey: ['sec-estado', organization.id, 'estrutura'], queryFn: () => secConfig(organization.id, 'estrutura'), staleTime: 60_000, retry: false });
    const sugestoes = [...new Set((estrutura.data?.unidades || []).flatMap((u) => (u.lotacoes || []).map((l) => (l.atribuicao || '').trim())).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const mudar = (campo, v) => setR((x) => ({ ...x, [campo]: v }));

    const salvar = async () => {
        setOcupado(true);
        try {
            await salvarRegraDocumentos(organization.id, modulo, { ...r, atribuicoes_redige: listaDeAtribuicoes(redigeTxt), atribuicoes_aprova: listaDeAtribuicoes(aprovaTxt) });
            toast.success(`Regra dos documentos de ${NOME[modulo]} salva`);
        } catch (e) { toast.error(e?.message || 'Não foi possível salvar'); } finally { setOcupado(false); }
    };

    return (
        <Card>
            <CardHeader>
                <div className="flex flex-wrap items-start gap-3">
                    <FileSignature className="w-5 h-5 text-indigo-600 mt-0.5" aria-hidden />
                    <div className="flex-1 min-w-[14rem]">
                        <CardTitle className="text-base">Documentos: minuta, anexos e aprovação</CardTitle>
                        <CardDescription>
                            Na fase de elaboração, quem tem a atribuição redige a minuta no editor ou envia arquivos (minuta ou anexo). Na fase de aprovação, quem tem a atribuição
                            aprova a minuta ou a devolve para correção. Tudo fica no registro, para ver e baixar em PDF, Word, Markdown, JSON, texto ou no arquivo original.
                        </CardDescription>
                    </div>
                    <label className="flex items-center gap-2 text-sm font-medium">
                        <Switch checked={r.enabled} onCheckedChange={(v) => mudar('enabled', v)} aria-label={`Ligar os documentos em ${NOME[modulo]}`} />
                        {r.enabled ? 'Ligado' : 'Desligado'}
                    </label>
                </div>
            </CardHeader>
            <CardContent className="space-y-5">
                <div className="grid md:grid-cols-2 gap-5">
                    <Fases modulo={modulo} legenda="Fases em que se redige e insere" valor={r.fases_elaboracao} onChange={(v) => mudar('fases_elaboracao', v)} />
                    <Fases modulo={modulo} legenda="Fases em que se aprova" valor={r.fases_aprovacao} onChange={(v) => mudar('fases_aprovacao', v)} />
                    <div className="space-y-2">
                        <Opcoes nome={`redige-${modulo}`} legenda="Quem redige e insere" valor={r.quem_redige} opcoes={REDIGE} onChange={(v) => mudar('quem_redige', v)} />
                        <div>
                            <Label htmlFor={`redige-atr-${modulo}`} className="text-xs">Também redige quem tem estas atribuições (separadas por vírgula)</Label>
                            <Input id={`redige-atr-${modulo}`} value={redigeTxt} onChange={(e) => setRedigeTxt(e.target.value)} placeholder="Ex.: Analista, Assessor" list={`atr-${modulo}`} />
                        </div>
                    </div>
                    <div className="space-y-2">
                        <Opcoes nome={`aprova-${modulo}`} legenda="Quem aprova" valor={r.quem_aprova} opcoes={APROVA} onChange={(v) => mudar('quem_aprova', v)} />
                        <div>
                            <Label htmlFor={`aprova-atr-${modulo}`} className="text-xs">Também aprova quem tem estas atribuições (separadas por vírgula)</Label>
                            <Input id={`aprova-atr-${modulo}`} value={aprovaTxt} onChange={(e) => setAprovaTxt(e.target.value)} placeholder="Ex.: Coordenador" list={`atr-${modulo}`} />
                        </div>
                    </div>
                    <Opcoes nome={`assina-${modulo}`} legenda="Assinatura da plataforma no documento aprovado" valor={r.assinatura} opcoes={ASSINA} onChange={(v) => mudar('assinatura', v)} />
                </div>
                <datalist id={`atr-${modulo}`}>{sugestoes.map((s) => <option key={s} value={s} />)}</datalist>
                {sugestoes.length > 0 && <p className="text-xs text-slate-600 dark:text-slate-400">Atribuições usadas na Estrutura e equipes: {sugestoes.join(', ')}.</p>}
                <p className="text-xs text-slate-600 dark:text-slate-400">Quem configura {NOME[modulo]} redige e aprova sempre que a fase permite. Quem aprova também ajusta a minuta e insere anexos na fase de aprovação.</p>
                <div className="flex justify-end">
                    <Button type="button" className="gap-1" disabled={ocupado} onClick={salvar}>{ocupado ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Save className="w-4 h-4" aria-hidden />} Salvar regra</Button>
                </div>
            </CardContent>
        </Card>
    );
}
