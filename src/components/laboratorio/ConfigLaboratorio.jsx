import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';
import { Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { useBranding } from '@/lib/BrandingContext';
import { Input } from '@/components/ui/input';
import { labAcervo, labConfig, labIA } from '@/services/laboratorioService';
import { SeloPiloto, useLabEstado } from './comum';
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
import GuiaLaboratorio from './GuiaLaboratorio';

// Função reservada: carregada sob demanda, só no órgão concedido (docs/ANALISE_PRELIMINAR.md).
const ConfigApoio = React.lazy(() => import('./ConfigApoio'));

/** Abas na ordem da implantação (docs/GUIA_LABORATORIO.md). */
export const ABAS_CONFIG = [
    ['modulo', 'Módulo'], ['provedores', 'Provedores e chaves'], ['modelos', 'Modelos'], ['orcamento', 'Orçamento'],
    ['acervo', 'Acervo'], ['acervo_ia', 'IA do acervo'], ['fontes', 'Fontes internas'], ['pastas', 'Pastas da rede'],
    ['assistente', 'Assistente'], ['perso', 'Agentes e skills'], ['avaliacao', 'Avaliação'], ['qualidade', 'Qualidade'], ['acoes', 'Ações do assistente'], ['memoria', 'Memória e retenção'],
    ['conectores', 'Conectores'], ['automacao', 'Automação'], ['agente', 'Agente na tela'], ['governanca', 'Governança'], ['uso', 'Uso'],
];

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
            <Button disabled={!form || salvando} onClick={salvar}>{salvando && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Salvar</Button>
        </section>
    );
}

/**
 * Painel Administrativo › Laboratório, em abas: o módulo (etapa 1) e a IA do
 * órgão (etapa 2: provedores e chaves, modelos, orçamento e uso). As abas de IA
 * pedem o módulo ligado; o servidor confere de novo cada ação.
 */
export default function ConfigLaboratorio({ organization, onOpenSection }) {
    const q = useLabEstado(organization?.id);
    const ligado = !!q.data?.laboratorio?.ativo;
    const acervoLigado = ligado && !!q.data?.laboratorio?.acervo?.ativo && !!q.data?.disponivel;
    const assistenteLigado = ligado && !!q.data?.laboratorio?.assistente?.ativo;
    const ia = useQuery({
        queryKey: ['lab-ia', organization?.id],
        queryFn: () => labIA(organization.id, 'obter'),
        enabled: !!organization?.id && ligado,
        retry: false,
    });
    const chamar = (action, extra) => labIA(organization.id, action, extra);
    const recarregar = () => ia.refetch();
    // A aba fica no endereço (?aba=): voltar, recarregar ou mandar o link abre a mesma aba.
    const [params, setParams] = useSearchParams();
    // Função reservada: a aba só existe no órgão a que o super-admin concedeu (o `estado` só traz `apoio` aí).
    const abas = q.data?.apoio ? [...ABAS_CONFIG.slice(0, -1), ['analise', 'Análise preliminar'], ABAS_CONFIG[ABAS_CONFIG.length - 1]] : ABAS_CONFIG;
    const aba = abas.some(([v]) => v === params.get('aba')) ? params.get('aba') : 'modulo';
    const mudarAba = (v) => {
        const next = new URLSearchParams(params);
        next.set('aba', v);
        setParams(next, { replace: true });
    };
    const conteudoIA = (filho) => {
        if (!ligado) return <p className="text-sm text-slate-600 dark:text-slate-300">Ligue o módulo na aba Módulo para configurar a IA.</p>;
        if (ia.isLoading) return <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</div>;
        if (ia.isError) return <ErroQuery q={ia} />;
        return (
            <div className="space-y-3">
                {ia.data.bloqueio && <Alert><AlertDescription>{ia.data.bloqueio}</AlertDescription></Alert>}
                {filho(ia.data)}
            </div>
        );
    };
    return (
        <div className="max-w-5xl space-y-3">
        <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm text-slate-600 dark:text-slate-300">As abas seguem a ordem da implantação: primeiro o módulo e a IA, depois cada parte.</p>
            <GuiaLaboratorio orgId={organization.id} className="ml-auto" onIr={mudarAba} />
        </div>
        <Tabs value={aba} onValueChange={mudarAba}>
            <TabsList className="flex h-auto flex-wrap justify-start">
                {abas.map(([v, rotulo]) => <TabsTrigger key={v} value={v}>{rotulo}</TabsTrigger>)}
            </TabsList>
            <TabsContent value="modulo"><ModuloLaboratorio organization={organization} onOpenSection={onOpenSection} /></TabsContent>
            <TabsContent value="acervo">{acervoLigado ? <ConfigAcervo organization={organization} /> : <p className="text-sm text-slate-600 dark:text-slate-300">Ligue o módulo e o Acervo na aba Módulo para configurar o acervo.</p>}</TabsContent>
            <TabsContent value="acervo_ia">{acervoLigado ? <ConfigIAAcervo organization={organization} /> : <p className="text-sm text-slate-600 dark:text-slate-300">Ligue o módulo e o Acervo na aba Módulo para configurar a IA do acervo.</p>}</TabsContent>
            <TabsContent value="fontes">{acervoLigado ? <ConfigFontes organization={organization} /> : <p className="text-sm text-slate-600 dark:text-slate-300">Ligue o módulo e o Acervo na aba Módulo para configurar as fontes internas.</p>}</TabsContent>
            <TabsContent value="pastas">{acervoLigado ? <ConfigPastas organization={organization} /> : <p className="text-sm text-slate-600 dark:text-slate-300">Ligue o módulo e o Acervo na aba Módulo para ligar pastas da rede.</p>}</TabsContent>
            <TabsContent value="perso">{assistenteLigado ? <ConfigPerso organization={organization} /> : <p className="text-sm text-slate-600 dark:text-slate-300">Ligue o módulo e o Assistente na aba Módulo para criar agentes, skills e pipelines.</p>}</TabsContent>
            <TabsContent value="governanca">{assistenteLigado ? <ConfigGovernanca organization={organization} /> : <p className="text-sm text-slate-600 dark:text-slate-300">Ligue o módulo e o Assistente na aba Módulo para cuidar da governança.</p>}</TabsContent>
            <TabsContent value="qualidade">{assistenteLigado ? <ConfigQualidade organization={organization} /> : <p className="text-sm text-slate-600 dark:text-slate-300">Ligue o módulo e o Assistente na aba Módulo para acompanhar a qualidade.</p>}</TabsContent>
            <TabsContent value="avaliacao">{assistenteLigado ? <ConfigAvaliacao organization={organization} /> : <p className="text-sm text-slate-600 dark:text-slate-300">Ligue o módulo e o Assistente na aba Módulo para avaliar o assistente.</p>}</TabsContent>
            <TabsContent value="acoes">{assistenteLigado ? <ConfigAcoes organization={organization} /> : <p className="text-sm text-slate-600 dark:text-slate-300">Ligue o módulo e o Assistente na aba Módulo para configurar as ações do assistente.</p>}</TabsContent>
            <TabsContent value="memoria">{assistenteLigado ? <div className="space-y-6"><ConfigMemoria organization={organization} /><ConfigRetencao orgId={organization.id} /></div> : <p className="text-sm text-slate-600 dark:text-slate-300">Ligue o módulo e o Assistente na aba Módulo para configurar a memória do assistente.</p>}</TabsContent>
            <TabsContent value="conectores">{assistenteLigado ? <ConfigConectores organization={organization} /> : <p className="text-sm text-slate-600 dark:text-slate-300">Ligue o módulo e o Assistente na aba Módulo para configurar os conectores.</p>}</TabsContent>
            <TabsContent value="automacao">{assistenteLigado ? <ConfigAutomacao organization={organization} /> : <p className="text-sm text-slate-600 dark:text-slate-300">Ligue o módulo e o Assistente na aba Módulo para configurar ações automáticas, scripts e o Conector de PC.</p>}</TabsContent>
            <TabsContent value="agente">{q.data?.agente ? <ConfigAgente organization={organization} estado={q.data} /> : <p className="text-sm text-slate-600 dark:text-slate-300">Ligue o módulo, o Assistente e o Agente na tela na aba Módulo para configurar o personagem.</p>}</TabsContent>
            <TabsContent value="assistente">{assistenteLigado ? <ConfigAssistente organization={organization} /> : <p className="text-sm text-slate-600 dark:text-slate-300">Ligue o módulo e o Assistente na aba Módulo para configurar o assistente.</p>}</TabsContent>
            <TabsContent value="provedores">{conteudoIA((d) => <ProvedoresIA dados={d} modo="orgao" chamar={chamar} recarregar={recarregar} />)}</TabsContent>
            <TabsContent value="modelos">{conteudoIA((d) => <CatalogoIA dados={d} modo="orgao" chamar={chamar} recarregar={recarregar} />)}</TabsContent>
            <TabsContent value="orcamento">{conteudoIA((d) => <OrcamentoIA dados={d} chamar={chamar} recarregar={recarregar} />)}</TabsContent>
            <TabsContent value="uso">{conteudoIA(() => <UsoIA chamar={chamar} />)}</TabsContent>
            {q.data?.apoio && (
                <TabsContent value="analise">
                    <React.Suspense fallback={<div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</div>}>
                        <ConfigApoio organization={organization} onIr={mudarAba} />
                    </React.Suspense>
                </TabsContent>
            )}
        </Tabs>
        </div>
    );
}
