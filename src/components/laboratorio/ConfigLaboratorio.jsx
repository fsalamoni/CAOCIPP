import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';
import { Loader2, Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { useBranding } from '@/lib/BrandingContext';
import { Input } from '@/components/ui/input';
import { labAcervo, labConfig } from '@/services/laboratorioService';
import { SeloPiloto, useLabEstado, BarraSalvar, podeSairSemSalvar } from './comum';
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
import { ConfigAcesso } from './ConfigAcesso';
import { ConfigMemoria } from './Projetos';
import { ConfigRetencao } from './ConversasExtras';
import { ConfigConectores } from './ConfigConectores';
import { ConfigAutomacao } from './ConfigAutomacao';
import GuiaLaboratorio, { PASSOS_LABORATORIO } from './GuiaLaboratorio';
import { abaValida, destinoConfig, gruposDoOrgao, requisitoDaAba } from '@/lib/labConfigGrupos';

// Função reservada: carregada sob demanda, só no órgão concedido (docs/ANALISE_PRELIMINAR.md).
const ConfigApoio = React.lazy(() => import('./ConfigApoio'));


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


const TOM = {
    ok: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
    pendente: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200',
    off: 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};
const Selo = ({ tom, children }) => <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${TOM[tom]}`}>{children}</span>;

/** No lugar de uma aba que pede uma parte desligada: diz o que falta e liga ali mesmo. */
function PedeParte({ requisito, estado, nomes, ocupado, onLigar, onAbrirIA }) {
    const lab = estado?.laboratorio || {};
    const alvo = requisito === 'agente_tela' && !(lab.ativo && lab.assistente?.ativo) ? 'assistente' : requisito;
    let texto; let acao = null;
    if (!estado.disponivel) {
        texto = estado.motivo || 'Indisponível no momento.';
    } else if (!estado.ia_ativa) {
        texto = `Esta configuração pede ${nomes[alvo]} ligado, e ele usa a IA do órgão, que está desligada. Ligue a IA (com o aceite do termo) e volte aqui.`;
        if (onAbrirIA) acao = <Button type="button" onClick={onAbrirIA}>Abrir Inteligência artificial</Button>;
    } else {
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

/**
 * Uma seção do Painel Administrativo (docs/LABORATORIO.md, seção 6.87): Assistente, Acervo, Qualidade e
 * governança ou Automações do assistente (`secao`, a chave da seção). O liga/desliga da parte fica no alto;
 * as abas continuam no endereço (?aba=) com o mesmo id de antes, e uma aba de outra seção leva até ela.
 * O servidor confere de novo cada ação, com a atribuição de cada parte.
 */
export default function ConfigLaboratorio({ organization, onOpenSection, secao = 'assistente' }) {
    const { acervo: nomeAcervo } = useBranding().modulos.laboratorio;
    const qc = useQueryClient();
    const q = useLabEstado(organization?.id);
    const lab = q.data?.laboratorio;
    const ligado = !!lab?.ativo;
    const liberado = {
        acervo: ligado && !!lab?.acervo?.ativo && !!q.data?.disponivel,
        assistente: ligado && !!lab?.assistente?.ativo,
        agente_tela: !!q.data?.agente,
    };
    const [ocupado, setOcupado] = useState('');

    const grupos = useMemo(() => gruposDoOrgao({ apoio: !!q.data?.apoio }).map((g) => (g.id === 'acervo' ? { ...g, titulo: nomeAcervo } : g)), [q.data?.apoio, nomeAcervo]);
    const grupo = grupos.find((g) => g.id === secao) || grupos[0];
    const nomes = { acervo: nomeAcervo, assistente: 'Assistente', agente_tela: 'Agente na tela' };

    // A aba fica no endereço (?aba=): voltar, recarregar ou mandar o link abre a mesma aba.
    const [params, setParams] = useSearchParams();
    const aba = abaValida(grupo, params.get('aba'));
    const mudarAba = (v) => {
        // Trocar de aba desmonta o formulário: avisa antes de perder o que não foi salvo.
        if (v === aba || !podeSairSemSalvar()) return;
        const d = destinoConfig(v);
        const next = new URLSearchParams(params);
        if (d.secao !== grupo.id) next.set('secao', d.secao);
        if (d.aba) next.set('aba', d.aba); else next.delete('aba');
        setParams(next, { replace: d.secao === grupo.id });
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

    const conteudo = () => {
        if (q.isLoading) return <Carregando />;
        if (q.isError) return <ErroQuery q={q} />;
        const req = requisitoDaAba(grupos, aba);
        if (req && !liberado[req]) {
            return <PedeParte requisito={req} estado={q.data} nomes={nomes} ocupado={ocupado} onLigar={(k) => ligarParte(k, true)} onAbrirIA={onOpenSection ? () => onOpenSection('ia') : null} />;
        }
        switch (aba) {
            case 'acervo': return <ConfigAcervo organization={organization} />;
            case 'acervo_ia': return <ConfigIAAcervo organization={organization} />;
            case 'fontes': return <ConfigFontes organization={organization} />;
            case 'pastas': return <ConfigPastas organization={organization} />;
            case 'acesso': return <ConfigAcesso organization={organization} onIr={mudarAba} />;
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
            case 'analise': return <React.Suspense fallback={<Carregando />}><ConfigApoio organization={organization} onIr={mudarAba} /></React.Suspense>;
            default: return null;
        }
    };

    const explicacao = PASSOS_LABORATORIO.find(([v]) => v === aba)?.[2];
    const parte = grupo.liga ? grupo.parte : null;
    const parteLigada = parte ? liberado[parte] : false;
    // Ligar pede a IA do órgão ligada e a plataforma liberando; desligar vale sempre.
    const podeLigar = !!q.data?.disponivel && !!q.data?.ia_ativa;
    const faltaModelos = grupo.id === 'assistente' && liberado.assistente && q.data?.ia && !q.data.ia.assistente_pronto;

    return (
        <div className="max-w-7xl space-y-4">
            {/* O Painel já mostra o nome e o que a seção faz: aqui só a situação, o liga/desliga e os atalhos. */}
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-700 dark:bg-slate-900">
                <div className="flex min-w-[14rem] flex-1 flex-wrap items-center gap-2">
                    {q.data && q.data.situacao !== 'definitivo' && <SeloPiloto situacao={q.data.situacao} />}
                    {faltaModelos && <Selo tom="pendente">Faltam os modelos</Selo>}
                    {parte && q.data && !parteLigada && !podeLigar && (
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                            {!q.data.disponivel ? q.data.motivo : 'Para ligar, a IA do órgão precisa estar ligada (Painel Administrativo › Inteligência artificial), com o aceite do termo.'}
                        </p>
                    )}
                </div>
                {parte && q.data && (
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
                        <label htmlFor={`lab-parte-${parte}`} className="text-sm font-medium text-slate-900 dark:text-white">{nomes[parte]} {parteLigada ? 'ligado' : 'desligado'}</label>
                        <Switch id={`lab-parte-${parte}`} checked={parteLigada} disabled={!!ocupado || (!parteLigada && !podeLigar)}
                            onCheckedChange={(v) => ligarParte(parte, v)} />
                    </div>
                )}
                <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                    <GuiaLaboratorio orgId={organization.id} onIr={mudarAba} />
                    {grupo.id === 'assistente' && aba !== 'acesso' && (
                        <Button type="button" variant="ghost" size="sm" onClick={() => mudarAba('acesso')}>Quem usa e limites</Button>
                    )}
                </div>
            </div>

            <Tabs value={aba} onValueChange={mudarAba}>
                {grupo.abas.length > 1 && (
                    <TabsList aria-label={`Configurações de ${grupo.titulo}`} className="flex h-auto flex-wrap justify-start">
                        {grupo.abas.map(([v, rotulo]) => <TabsTrigger key={v} value={v}>{rotulo}</TabsTrigger>)}
                    </TabsList>
                )}
                {explicacao && <p className="mt-3 max-w-4xl text-sm text-slate-600 dark:text-slate-300">{explicacao}</p>}
                <TabsContent value={aba} className="mt-4">{conteudo()}</TabsContent>
            </Tabs>
        </div>
    );
}
