import React, { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';
import { Bot, CheckCircle2, Circle, Cpu, Gauge, Gavel, Library, Loader2, Lock, Power, Search, ShieldCheck, Workflow } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { useBranding } from '@/lib/BrandingContext';
import { Input } from '@/components/ui/input';
import { labAcervo, labConfig, labIA } from '@/services/laboratorioService';
import { SeloPiloto, useLabEstado, BarraSalvar, podeSairSemSalvar } from './comum';
import { CatalogoIA, OrcamentoIA, ProvedoresIA, UsoIA } from './ConfigIA';
import { ConfigIAAcervo } from './AnaliseIA';
import { ConfigFontes } from './FontesInternas';
import { ConfigPastas } from './PastasAcervo';
import { ConfigAssistente } from './ConfigAssistente';
import { ConfigAgente } from './ConfigAgente';
import { ConfigPerso } from './ConfigPerso';
import { ConfigAvaliacao } from './ConfigAvaliacao';
import { ConfigGovernanca } from './Governanca';
import { ConfigQualidade } from './Qualidade';
import { ConfigAcoes } from './ConfigAcoes';
import { ConfigMemoria } from './Projetos';
import { ConfigRetencao } from './ConversasExtras';
import { ConfigConectores } from './ConfigConectores';
import { ConfigAutomacao } from './ConfigAutomacao';
import { ConfigTribunal } from './ConfigTribunal';
import GuiaLaboratorio, { PASSOS_LABORATORIO } from './GuiaLaboratorio';
import { abaValida, buscarConfig, grupoDaAba, gruposDoOrgao, passosImplantacao, requisitoDaAba } from '@/lib/labConfigGrupos';

// Função reservada: carregada sob demanda, só no órgão concedido (docs/ANALISE_PRELIMINAR.md).
const ConfigApoio = React.lazy(() => import('./ConfigApoio'));

const dataHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');

/**
 * Painel Administrativo › Laboratório: ligar com aceite do termo, desligar e
 * escolher os submódulos. A autorização de verdade é do servidor (laboratorioConfig).
 */
function ModuloLaboratorio({ organization, onOpenSection }) {
    const { nome, acervo: nomeAcervo } = useBranding().modulos.laboratorio;
    const qc = useQueryClient();
    const q = useLabEstado(organization?.id);
    const [termoAberto, setTermoAberto] = useState(false);
    const [aceito, setAceito] = useState(false);
    const [ocupado, setOcupado] = useState('');

    if (q.isLoading) return <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</div>;
    if (q.isError) return <ErroQuery q={q} />;
    const e = q.data;
    const lab = e.laboratorio;

    const executar = async (chave, fn, ok) => {
        setOcupado(chave);
        try {
            await fn();
            await qc.invalidateQueries({ queryKey: ['lab-estado', organization.id] });
            toast.success(ok);
            return true;
        } catch (err) {
            toast.error(err?.message || 'Não foi possível concluir');
            return false;
        } finally { setOcupado(''); }
    };

    const ligar = () => executar('ligar', () => labConfig(organization.id, 'ligar', { aceite_versao: e.termo.versao }), `${nome} ligado.`)
        .then((ok) => { if (ok) { setTermoAberto(false); setAceito(false); } });
    const desligar = () => executar('desligar', () => labConfig(organization.id, 'desligar'), `${nome} desligado. Nada foi apagado.`);
    const sub = (k, v) => executar(k, () => labConfig(organization.id, 'submodulos', { submodulos: { [k]: v } }), 'Salvo.');

    const submodulos = [
        { key: 'acervo', titulo: nomeAcervo, texto: 'Biblioteca de documentos do órgão. Funciona sem o assistente.' },
        { key: 'assistente', titulo: 'Assistente', texto: 'Conversa com o assistente do órgão. Funciona sem o acervo, só com os módulos.' },
        { key: 'agente_tela', titulo: 'Agente na tela', texto: 'O assistente num painel flutuante sobre as páginas. Exige o Assistente ligado.', exige: 'assistente' },
    ];

    return (
        <div className="space-y-5 max-w-4xl">
            {e.situacao !== 'definitivo' && (
                <p className="flex flex-wrap items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                    <SeloPiloto situacao={e.situacao} /> Em fase piloto: prefira documentos sem dados pessoais sensíveis até o RIPD ser concluído.
                </p>
            )}

            {!e.disponivel && <Alert><AlertDescription>{e.motivo}</AlertDescription></Alert>}

            <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900 space-y-3">
                <div className="flex flex-wrap items-start gap-3">
                    <div className="flex-1 min-w-[16rem]">
                        <p className="font-semibold text-slate-900 dark:text-white">Módulo {lab.ativo ? 'ligado' : 'desligado'}</p>
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                            {lab.ativo
                                ? `A página ${nome} aparece para a equipe. Desligar esconde as telas e não apaga nada.`
                                : `Ligar mostra a página ${nome} para a equipe. É preciso ler e aceitar o termo.`}
                        </p>
                        {e.aceite && (
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                Termo (versão {e.aceite.versao}) aceito por {e.aceite.por}{e.aceite.em ? ` em ${dataHora(e.aceite.em)}` : ''}.
                            </p>
                        )}
                    </div>
                    {lab.ativo
                        ? <Button variant="outline" disabled={!!ocupado} onClick={desligar}>{ocupado === 'desligar' && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Desligar</Button>
                        : <Button disabled={!!ocupado || !e.disponivel} onClick={() => setTermoAberto(true)}>Ler o termo e ligar</Button>}
                </div>
                {!lab.ativo && !e.disponivel && <p className="text-sm text-slate-600 dark:text-slate-300">Para ligar, falta a liberação da administração da plataforma.</p>}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                <h4 className="font-semibold text-slate-900 dark:text-white">Partes do módulo</h4>
                <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                    {submodulos.map((s) => {
                        const ligado = lab[s.key].ativo;
                        const faltaExigido = s.exige && !lab[s.exige].ativo;
                        const bloqueado = !!ocupado || (!ligado && (!lab.ativo || !e.disponivel || faltaExigido));
                        const motivo = !ligado && (!lab.ativo ? 'Ligue o módulo primeiro.' : !e.disponivel ? 'Indisponível no momento.' : faltaExigido ? 'Ligue o Assistente primeiro.' : '');
                        return (
                            <li key={s.key} className="flex items-start gap-3 py-3">
                                <div className="flex-1">
                                    <label htmlFor={`lab-${s.key}`} className="font-medium text-slate-900 dark:text-white">{s.titulo}</label>
                                    <p className="text-sm text-slate-600 dark:text-slate-300">{s.texto}</p>
                                    {motivo && <p className="text-xs text-slate-500 dark:text-slate-400">{motivo}</p>}
                                </div>
                                <Switch id={`lab-${s.key}`} checked={ligado} disabled={bloqueado} onCheckedChange={(v) => sub(s.key, v)} />
                            </li>
                        );
                    })}
                </ul>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                <h4 className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white"><ShieldCheck className="w-4 h-4" aria-hidden /> Quem usa</h4>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                    As atribuições do {nome} (configurar, enviar ao acervo, curar o acervo, usar o assistente, criar scripts) se dão em Atribuições especiais, na área "{nome}".
                </p>
                {onOpenSection && <Button variant="outline" size="sm" className="mt-2" onClick={() => onOpenSection('permissions')}>Abrir Atribuições especiais</Button>}
            </section>

            <Dialog open={termoAberto} onOpenChange={(v) => { if (!v) { setTermoAberto(false); setAceito(false); } }}>
                <DialogContent className="w-[calc(100vw-1rem)] sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Termo de uso do {nome}</DialogTitle>
                        <DialogDescription>Versão {e.termo.versao}. O aceite fica registrado na auditoria do órgão.</DialogDescription>
                    </DialogHeader>
                    <ul className="list-disc space-y-2 pl-5 text-sm text-slate-700 dark:text-slate-200">
                        {e.termo.texto.map((t) => <li key={t}>{t}</li>)}
                    </ul>
                    <label className="flex items-start gap-2 text-sm text-slate-900 dark:text-white">
                        <Checkbox checked={aceito} onCheckedChange={(v) => setAceito(v === true)} className="mt-0.5" />
                        Li e aceito o termo em nome do órgão.
                    </label>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setTermoAberto(false)}>Cancelar</Button>
                        <Button disabled={!aceito || !!ocupado} onClick={ligar}>{ocupado === 'ligar' && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Aceitar e ligar</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

/** Padrões do acervo do órgão: tamanho máximo, acesso de quem envia e prazo da lixeira. */
function ConfigAcervo({ organization }) {
    const q = useQuery({ queryKey: ['lab-acervo-estado', organization.id], queryFn: () => labAcervo(organization.id, 'estado'), retry: false });
    const [form, setForm] = useState(null);
    const [salvando, setSalvando] = useState(false);
    const qc = useQueryClient();
    if (q.isLoading) return <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</div>;
    if (q.isError) return <ErroQuery q={q} />;
    const v = form || q.data.config;
    const salvar = async () => {
        setSalvando(true);
        try {
            await labAcervo(organization.id, 'config_salvar', { config: { ...v, max_mb: Number(v.max_mb), lixeira_dias: Number(v.lixeira_dias) } });
            await qc.invalidateQueries({ queryKey: ['lab-acervo-estado', organization.id] });
            setForm(null);
            toast.success('Salvo.');
        } catch (err) { toast.error(err?.message || 'Não foi possível salvar'); } finally { setSalvando(false); }
    };
    return (
        <section className="max-w-2xl space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
            <label className="block text-sm font-medium text-slate-900 dark:text-white">Tamanho máximo por arquivo (MB, até 50)
                <Input id="acervo-max-mb" type="number" min={1} max={50} className="mt-1 w-32" value={v.max_mb} onChange={(e) => setForm({ ...v, max_mb: e.target.value })} />
            </label>
            <label className="block text-sm font-medium text-slate-900 dark:text-white">Quem vê, por padrão, o que for enviado
                <select id="acervo-acesso" className="mt-1 block w-full rounded-md border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                    value={v.acesso_padrao} onChange={(e) => setForm({ ...v, acesso_padrao: e.target.value })}>
                    <option value="orgao">Todo o órgão</option>
                    <option value="restrito">Restrito (quem enviou e quem cura o acervo)</option>
                </select>
                <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">Quem envia pode mudar em cada documento.</span>
            </label>
            <label className="block text-sm font-medium text-slate-900 dark:text-white">Dias na lixeira antes de apagar de vez
                <Input id="acervo-lixeira" type="number" min={1} max={365} className="mt-1 w-32" value={v.lixeira_dias} onChange={(e) => setForm({ ...v, lixeira_dias: e.target.value })} />
            </label>
            <BarraSalvar sujo={!!form}><Button disabled={!form || salvando} onClick={salvar}>{salvando && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Salvar</Button></BarraSalvar>
        </section>
    );
}

const Carregando = () => <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</div>;

const ICONES = { inicio: Power, ia: Cpu, acervo: Library, assistente: Bot, acoes: Workflow, qualidade: Gauge, tribunal: Gavel };

const TOM = {
    ok: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
    pendente: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200',
    off: 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};
const Selo = ({ tom, children }) => <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${TOM[tom]}`}>{children}</span>;

/** O que falta para a IA funcionar, com o atalho para cada passo. */
function Implantacao({ passos, onIr }) {
    const essenciais = passos.filter((p) => p.obrigatorio);
    const feitos = essenciais.filter((p) => p.feito).length;
    return (
        <section aria-labelledby="lab-implantacao" className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex flex-wrap items-baseline gap-2">
                <h4 id="lab-implantacao" className="font-semibold text-slate-900 dark:text-white">Situação da implantação</h4>
                <span className="text-sm text-slate-600 dark:text-slate-300">{feitos} de {essenciais.length} passos essenciais feitos</span>
            </div>
            <div className="mt-2 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden>
                <div className="h-1.5 rounded-full bg-emerald-500" style={{ width: `${(feitos / essenciais.length) * 100}%` }} />
            </div>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {passos.map((p) => (
                    <li key={p.id} className="flex items-center gap-2 rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800">
                        {p.feito
                            ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
                            : <Circle className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />}
                        <span className="min-w-0 flex-1 text-sm text-slate-900 dark:text-white">
                            {p.titulo}
                            <span className="sr-only">{p.feito ? ': feito' : ': pendente'}</span>
                            {!p.obrigatorio && <span className="block text-xs text-slate-500 dark:text-slate-400">Opcional</span>}
                        </span>
                        {p.aba !== 'modulo' && <Button type="button" size="sm" variant={p.feito ? 'ghost' : 'outline'} className="h-7" onClick={() => onIr(p.aba)} aria-label={`${p.feito ? 'Ajustar' : 'Configurar'}: ${p.titulo}`}>{p.feito ? 'Ajustar' : 'Configurar'}</Button>}
                    </li>
                ))}
            </ul>
        </section>
    );
}

/** No lugar de uma aba que pede uma parte desligada: diz o que falta e liga ali mesmo. */
function PedeParte({ requisito, estado, nomes, ocupado, onLigar, onInicio }) {
    const lab = estado?.laboratorio || {};
    let texto; let acao = null;
    if (!lab.ativo) {
        texto = 'O módulo está desligado. Ligue-o em Início, depois de ler e aceitar o termo.';
        acao = <Button type="button" onClick={onInicio}>Ir para Início</Button>;
    } else if (!estado.disponivel) {
        texto = estado.motivo || 'Indisponível no momento.';
    } else {
        const alvo = requisito === 'agente_tela' && !lab.assistente?.ativo ? 'assistente' : requisito;
        texto = alvo === requisito
            ? `Esta configuração pede ${nomes[requisito]} ligado. Ligar não apaga nem muda nada do que já foi configurado.`
            : `${nomes.agente_tela} pede o Assistente ligado antes.`;
        acao = (
            <Button type="button" disabled={!!ocupado} onClick={() => onLigar(alvo)}>
                {ocupado === alvo && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Ligar {nomes[alvo]}
            </Button>
        );
    }
    return (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white p-4 dark:border-slate-600 dark:bg-slate-900">
            <Lock className="h-5 w-5 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden />
            <p className="min-w-[14rem] flex-1 text-sm text-slate-700 dark:text-slate-200">{texto}</p>
            {acao}
        </div>
    );
}

/** Procura uma configuração pelo nome ou pelo que ela faz (texto do guia). */
function BuscaConfig({ grupos, onIr }) {
    const [termo, setTermo] = useState('');
    const textos = useMemo(() => Object.fromEntries(PASSOS_LABORATORIO.filter(([aba]) => aba).map(([aba, , texto]) => [aba, texto])), []);
    const achados = useMemo(() => buscarConfig(grupos, termo, textos).slice(0, 8), [grupos, termo, textos]);
    const ir = (aba) => { setTermo(''); onIr(aba); };
    return (
        <div className="relative w-full sm:w-96">
            <label htmlFor="lab-busca-config" className="sr-only">Procurar uma configuração do Laboratório</label>
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
            <Input id="lab-busca-config" type="search" value={termo} placeholder="Procurar (ex.: orçamento, CPF, lixeira)"
                className="pl-8" autoComplete="off" onChange={(e) => setTermo(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' && achados[0]) { e.preventDefault(); ir(achados[0].aba); }
                    if (e.key === 'Escape') setTermo('');
                }} />
            {termo.trim().length > 1 && (
                <div className="absolute z-20 mt-1 w-full rounded-lg border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                    <p className="sr-only" aria-live="polite">{achados.length} resultado(s)</p>
                    {achados.length
                        ? <ul>{achados.map((r) => (
                            <li key={r.aba}>
                                <button type="button" onClick={() => ir(r.aba)} className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none dark:hover:bg-slate-800 dark:focus-visible:bg-slate-800">
                                    <span className="font-medium text-slate-900 dark:text-white">{r.rotulo}</span>
                                    <span className="block text-xs text-slate-500 dark:text-slate-400">{r.grupo}</span>
                                </button>
                            </li>
                        ))}</ul>
                        : <p className="px-2 py-1.5 text-sm text-slate-600 dark:text-slate-300">Nada encontrado. Tente outra palavra.</p>}
                </div>
            )}
        </div>
    );
}

/**
 * Painel Administrativo › Laboratório, em grupos de configurações conexas
 * (seção 6.66 de docs/LABORATORIO.md): Início, IA e custos, Acervo, Assistente,
 * Ações e integrações, Qualidade e governança. Cada grupo tem suas abas, e a aba
 * continua no endereço (?aba=) com o mesmo id de antes. O servidor confere de novo cada ação.
 */
export default function ConfigLaboratorio({ organization, onOpenSection }) {
    const { acervo: nomeAcervo } = useBranding().modulos.laboratorio;
    const qc = useQueryClient();
    const q = useLabEstado(organization?.id);
    const ligado = !!q.data?.laboratorio?.ativo;
    const liberado = {
        modulo: ligado,
        acervo: ligado && !!q.data?.laboratorio?.acervo?.ativo && !!q.data?.disponivel,
        assistente: ligado && !!q.data?.laboratorio?.assistente?.ativo,
        agente_tela: !!q.data?.agente,
    };
    const ia = useQuery({
        queryKey: ['lab-ia', organization?.id],
        queryFn: () => labIA(organization.id, 'obter'),
        enabled: !!organization?.id && ligado,
        retry: false,
    });
    const chamar = (action, extra) => labIA(organization.id, action, extra);
    // Salvar chave, modelos ou orçamento também refaz o resumo do estado (situação da implantação e dos cartões).
    const recarregar = () => { qc.invalidateQueries({ queryKey: ['lab-estado', organization.id] }); return ia.refetch(); };
    const [ocupado, setOcupado] = useState('');
    const ultimaDoGrupo = useRef({});

    const grupos = useMemo(() => gruposDoOrgao({ apoio: !!q.data?.apoio, tribunal: !!q.data?.tribunal }).map((g) => (g.id === 'acervo' ? { ...g, titulo: nomeAcervo } : g)), [q.data?.apoio, q.data?.tribunal, nomeAcervo]);
    const nomes = { acervo: nomeAcervo, assistente: 'Assistente', agente_tela: 'Agente na tela' };
    const passos = passosImplantacao(q.data);

    // A aba fica no endereço (?aba=): voltar, recarregar ou mandar o link abre a mesma aba.
    const [params, setParams] = useSearchParams();
    const aba = abaValida(grupos, params.get('aba'));
    const grupo = grupoDaAba(grupos, aba);
    ultimaDoGrupo.current[grupo.id] = aba;
    const mudarAba = (v) => {
        // Trocar de aba desmonta o formulário: avisa antes de perder o que não foi salvo.
        if (v === aba || !podeSairSemSalvar()) return;
        const next = new URLSearchParams(params);
        next.set('aba', v);
        setParams(next, { replace: true });
    };

    const ligarParte = async (k, v = true) => {
        setOcupado(k);
        try {
            await labConfig(organization.id, 'submodulos', { submodulos: { [k]: v } });
            await qc.invalidateQueries({ queryKey: ['lab-estado', organization.id] });
            toast.success(v ? `${nomes[k]} ligado.` : `${nomes[k]} desligado. Nada foi apagado.`);
        } catch (err) {
            toast.error(err?.message || 'Não foi possível concluir');
        } finally { setOcupado(''); }
    };

    const situacao = (g) => {
        if (q.isLoading) return null;
        if (g.id === 'inicio') return ligado ? ['ok', 'Ligado'] : ['off', 'Desligado'];
        if (!ligado) return ['off', 'Pede o módulo'];
        if (g.id === 'ia') {
            const falta = passos.filter((p) => ['provedor', 'modelos', 'orcamento'].includes(p.id) && !p.feito).length;
            return falta ? ['pendente', `${falta} pendente${falta > 1 ? 's' : ''}`] : ['ok', 'Pronto'];
        }
        if (g.id === 'assistente' && liberado.assistente && !q.data?.ia?.assistente_pronto) return ['pendente', 'Faltam os modelos'];
        if (g.id === 'tribunal') return ['ok', 'Disponível'];
        if (liberado[g.parte]) return ['ok', 'Ligado'];
        return g.liga ? ['off', 'Desligado'] : ['off', 'Pede o Assistente'];
    };

    const conteudoIA = (filho) => {
        if (ia.isLoading) return <Carregando />;
        if (ia.isError) return <ErroQuery q={ia} />;
        return (
            <div className="space-y-3">
                {ia.data.bloqueio && <Alert><AlertDescription>{ia.data.bloqueio}</AlertDescription></Alert>}
                {filho(ia.data)}
            </div>
        );
    };

    const conteudo = () => {
        if (aba === 'modulo') {
            return (
                <div className="space-y-5">
                    <Implantacao passos={passos} onIr={mudarAba} />
                    <ModuloLaboratorio organization={organization} onOpenSection={onOpenSection} />
                </div>
            );
        }
        if (q.isLoading) return <Carregando />;
        if (q.isError) return <ErroQuery q={q} />;
        const req = requisitoDaAba(grupos, aba);
        if (req && !liberado[req]) {
            return <PedeParte requisito={req} estado={q.data} nomes={nomes} ocupado={ocupado} onLigar={(k) => ligarParte(k, true)} onInicio={() => mudarAba('modulo')} />;
        }
        switch (aba) {
            case 'provedores': return conteudoIA((d) => <ProvedoresIA dados={d} modo="orgao" chamar={chamar} recarregar={recarregar} />);
            case 'modelos': return conteudoIA((d) => <CatalogoIA dados={d} modo="orgao" chamar={chamar} recarregar={recarregar} />);
            case 'orcamento': return conteudoIA((d) => <OrcamentoIA dados={d} chamar={chamar} recarregar={recarregar} />);
            case 'uso': return conteudoIA(() => <UsoIA chamar={chamar} />);
            case 'acervo': return <ConfigAcervo organization={organization} />;
            case 'acervo_ia': return <ConfigIAAcervo organization={organization} />;
            case 'fontes': return <ConfigFontes organization={organization} />;
            case 'pastas': return <ConfigPastas organization={organization} />;
            case 'assistente': return <ConfigAssistente organization={organization} />;
            case 'perso': return <ConfigPerso organization={organization} />;
            case 'memoria': return <div className="space-y-6"><ConfigMemoria organization={organization} /><ConfigRetencao orgId={organization.id} /></div>;
            case 'agente': return <ConfigAgente organization={organization} estado={q.data} />;
            case 'acoes': return <ConfigAcoes organization={organization} />;
            case 'conectores': return <ConfigConectores organization={organization} />;
            case 'automacao': return <ConfigAutomacao organization={organization} />;
            case 'avaliacao': return <ConfigAvaliacao organization={organization} />;
            case 'qualidade': return <ConfigQualidade organization={organization} />;
            case 'governanca': return <ConfigGovernanca organization={organization} />;
            case 'tribunal_jurimetria': return <ConfigTribunal organization={organization} />;
            case 'analise': return <React.Suspense fallback={<Carregando />}><ConfigApoio organization={organization} onIr={mudarAba} /></React.Suspense>;
            default: return null;
        }
    };

    const explicacao = PASSOS_LABORATORIO.find(([v]) => v === aba)?.[2];
    const IconeGrupo = ICONES[grupo.id] || Power;
    const parteDoGrupo = grupo.liga && ligado && q.data?.disponivel;

    return (
        <div className="max-w-7xl space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <BuscaConfig grupos={grupos} onIr={mudarAba} />
                <GuiaLaboratorio orgId={organization.id} className="ml-auto" onIr={mudarAba} />
            </div>

            <nav aria-label="Grupos de configuração do Laboratório">
                <ul className="grid grid-cols-2 gap-2 md:grid-cols-3 2xl:grid-cols-6">
                    {grupos.map((g) => {
                        const Icone = ICONES[g.id] || Power;
                        const atual = g.id === grupo.id;
                        const s = situacao(g);
                        return (
                            <li key={g.id}>
                                <button type="button" aria-current={atual ? 'page' : undefined}
                                    onClick={() => mudarAba(ultimaDoGrupo.current[g.id] || g.abas[0][0])}
                                    className={`flex h-full w-full items-start gap-2 rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${atual
                                        ? 'border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500 dark:border-indigo-400 dark:bg-indigo-950'
                                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800'}`}>
                                    <Icone className={`mt-0.5 h-5 w-5 shrink-0 ${atual ? 'text-indigo-700 dark:text-indigo-300' : 'text-slate-500 dark:text-slate-400'}`} aria-hidden />
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-sm font-semibold text-slate-900 dark:text-white">{g.titulo}</span>
                                        <span className="block text-xs text-slate-500 dark:text-slate-400">{g.id === 'inicio' ? 'Ligar, partes e situação' : g.abas.map(([, r]) => r).join(' · ')}</span>
                                        {s && <span className="mt-1 block"><Selo tom={s[0]}>{s[1]}</Selo></span>}
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            </nav>

            <section aria-labelledby="lab-grupo-titulo" className="space-y-4">
                <header className="flex flex-wrap items-start gap-3 rounded-xl border-l-4 border-indigo-500 bg-indigo-50/60 px-4 py-3 dark:border-indigo-400 dark:bg-indigo-950/40">
                    <IconeGrupo className="mt-1 h-6 w-6 shrink-0 text-indigo-700 dark:text-indigo-300" aria-hidden />
                    <div className="min-w-[14rem] flex-1">
                        <h3 id="lab-grupo-titulo" className="text-lg font-semibold text-slate-900 dark:text-white">{grupo.titulo}</h3>
                        <p className="text-sm text-slate-600 dark:text-slate-300">{grupo.resumo}</p>
                    </div>
                    {parteDoGrupo && (
                        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
                            <label htmlFor={`lab-grupo-${grupo.parte}`} className="text-sm font-medium text-slate-900 dark:text-white">{nomes[grupo.parte]} {liberado[grupo.parte] ? 'ligado' : 'desligado'}</label>
                            <Switch id={`lab-grupo-${grupo.parte}`} checked={liberado[grupo.parte]} disabled={!!ocupado}
                                onCheckedChange={(v) => ligarParte(grupo.parte, v)} />
                        </div>
                    )}
                </header>

                <Tabs value={aba} onValueChange={mudarAba}>
                    {grupo.abas.length > 1 && (
                        <TabsList aria-label={`Configurações de ${grupo.titulo}`} className="flex h-auto flex-wrap justify-start">
                            {grupo.abas.map(([v, rotulo]) => <TabsTrigger key={v} value={v}>{rotulo}</TabsTrigger>)}
                        </TabsList>
                    )}
                    {explicacao && aba !== 'modulo' && <p className="mt-3 max-w-4xl text-sm text-slate-600 dark:text-slate-300">{explicacao}</p>}
                    <TabsContent value={aba} className="mt-4">{conteudo()}</TabsContent>
                </Tabs>
            </section>
        </div>
    );
}
