import React, { useState } from 'react';
import { BarraSalvar } from './comum';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { labConversa } from '@/services/laboratorioService';
import PropostaInstrucoes from './PropostaInstrucoes';
import { SeletorModelo, TipoIndicado } from './EscolhaModelo';
import { TAREFAS } from '@/lib/labModelos';

const SEL = 'block w-full rounded-md border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white';
const CAIXA = 'space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900';
const ROTULO = 'block text-sm font-medium text-slate-900 dark:text-white';
const PAPEIS = [
    { id: 'orquestrador', nome: 'Orquestrador', texto: 'Entende o pedido, planeja e decide cada passo. Obrigatório.' },
    { id: 'redator', nome: 'Redator', texto: 'Escreve a resposta com as citações. Obrigatório.' },
    { id: 'simples', nome: 'Redator de pedidos simples', texto: 'Liga o roteador: o orquestrador marca cada pedido como simples ou complexo, e os simples (definição, dado pontual) vão a este modelo; o redator principal fica de reserva e reescreve se o crítico reprovar. Vazio, tudo vai ao redator.' },
    { id: 'pesquisador', nome: 'Pesquisador do acervo', texto: 'Resume as páginas longas que o orquestrador manda ler. Sem modelo, o texto vai cortado ao redator.' },
    { id: 'critico', nome: 'Crítico', texto: 'Confere fidelidade às fontes nos esforços com crítico. Sem modelo, usa os do orquestrador.' },
];
const ESFORCO_NOME = { rapido: 'Rápido', medio: 'Médio', profundo: 'Profundo', pesquisa: 'Pesquisa profunda' };
const chave = (m) => (m ? `${m.provedor}::${m.modelo}` : '');
const escolha = (s) => (s ? { provedor: s.split('::')[0], modelo: s.split('::').slice(1).join('::') } : null);

/** Painel Administrativo › Laboratório › Assistente: identidade, modelos por papel (com reservas) e esforço. */
export function ConfigAssistente({ organization }) {
    const qc = useQueryClient();
    const q = useQuery({ queryKey: ['lab-assist-estado', organization.id], queryFn: () => labConversa(organization.id, 'estado'), retry: false });
    const [form, setForm] = useState(null);
    const [salvando, setSalvando] = useState(false);
    // G3: engenheiro de prompts para as instruções gerais (o texto só entra no formulário; vale depois de Salvar).
    const [proposta, setProposta] = useState(null);
    const [gerando, setGerando] = useState(false);
    if (q.isLoading) return <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</div>;
    if (q.isError) return <ErroQuery q={q} />;
    if (!q.data.config) return <Alert><AlertDescription>Só quem tem a atribuição "Configurar o Laboratório" configura o assistente.</AlertDescription></Alert>;
    const cfg = q.data.config;
    const modelos = q.data.modelos || [];
    const v = form || {
        ...cfg.identidade,
        sugestoes: cfg.identidade.sugestoes.join('\n'),
        modelos: Object.fromEntries(PAPEIS.map((p) => [p.id, [0, 1, 2].map((i) => chave((cfg.modelos[p.id] || [])[i]))])),
        esforcos: cfg.esforcos, esforco_padrao: cfg.esforco_padrao, nota_minima: cfg.nota_minima, cache_respostas: !!cfg.cache_respostas, conferencia: cfg.conferencia || 'regras', cache_semantico: cfg.cache_semantico || { ligado: false, limiar: 0.95 },
        esclarecer: cfg.esclarecer !== false, pseudonimizar: !!cfg.pseudonimizar, replanejar: !!cfg.replanejar, fora_termos: (cfg.fora_escopo?.termos || []).join('\n'), fora_mensagem: cfg.fora_escopo?.mensagem || '',
    };
    const set = (k, x) => setForm({ ...v, [k]: x });
    const setModelo = (papel, i, x) => set('modelos', { ...v.modelos, [papel]: v.modelos[papel].map((m, j) => (j === i ? x : m)) });
    const setEsforco = (id, k, x) => set('esforcos', { ...v.esforcos, [id]: { ...v.esforcos[id], [k]: x } });
    const salvar = async () => {
        setSalvando(true);
        try {
            await labConversa(organization.id, 'config_salvar', {
                config: {
                    identidade: { nome: v.nome, descricao: v.descricao, saudacao: v.saudacao, sugestoes: v.sugestoes.split('\n'), tom: v.tom, instrucoes: v.instrucoes, limites: v.limites },
                    modelos: Object.fromEntries(PAPEIS.map((p) => [p.id, v.modelos[p.id].map(escolha).filter(Boolean)])),
                    esforcos: Object.fromEntries(Object.entries(v.esforcos).map(([id, x]) => [id, { ...x, iteracoes: Number(x.iteracoes), teto_brl: Number(String(x.teto_brl).replace(',', '.')), fontes: Number(x.fontes), max_tokens: Number(x.max_tokens) }])),
                    esforco_padrao: v.esforco_padrao, nota_minima: Number(v.nota_minima), cache_respostas: !!v.cache_respostas, conferencia: v.conferencia, cache_semantico: { ligado: !!v.cache_semantico?.ligado, limiar: Number(v.cache_semantico?.limiar) },
                    esclarecer: !!v.esclarecer, pseudonimizar: !!v.pseudonimizar, replanejar: !!v.replanejar, fora_escopo: { termos: v.fora_termos.split('\n'), mensagem: v.fora_mensagem },
                },
            });
            setForm(null);
            await qc.invalidateQueries({ queryKey: ['lab-assist-estado', organization.id] });
            await qc.invalidateQueries({ queryKey: ['lab-estado', organization.id] });
            toast.success('Assistente salvo.');
        } catch (e) { toast.error(e?.message || 'Não foi possível salvar'); } finally { setSalvando(false); }
    };
    const melhorar = async () => {
        setGerando(true);
        try {
            const r = await labConversa(organization.id, 'perso_gerar', { tipo: 'assistente', rascunho: v.instrucoes });
            setProposta({ ...r.gerado, modelo: r.modelo, evidencias: r.evidencias });
        } catch (e) { toast.error(e?.message || 'Não foi possível gerar.'); } finally { setGerando(false); }
    };

    return (
        <div className="max-w-4xl space-y-4">
            {!q.data.disponivel && <Alert><AlertDescription>{q.data.motivo} A configuração pode ser feita assim mesmo.</AlertDescription></Alert>}
            {!modelos.length && <Alert><AlertDescription>Nenhum modelo no catálogo do órgão. Configure um provedor e marque modelos em Painel Administrativo › Inteligência artificial (Provedores e chaves e Modelos).</AlertDescription></Alert>}

            <section className={CAIXA} aria-labelledby="asst-identidade">
                <h4 id="asst-identidade" className="font-semibold text-slate-900 dark:text-white">Identidade</h4>
                <div className="grid gap-3 md:grid-cols-2">
                    <label className={ROTULO}>Nome<Input id="asst-nome" className="mt-1" maxLength={40} value={v.nome} onChange={(e) => set('nome', e.target.value)} /></label>
                    <label className={ROTULO}>Tom
                        <select id="asst-tom" className={`${SEL} mt-1`} value={v.tom} onChange={(e) => set('tom', e.target.value)}>
                            <option value="formal">Formal</option><option value="cordial">Cordial</option><option value="direto">Direto</option>
                        </select>
                    </label>
                </div>
                <label className={ROTULO}>Descrição curta<Input className="mt-1" maxLength={300} value={v.descricao} onChange={(e) => set('descricao', e.target.value)} /></label>
                <label className={ROTULO}>Saudação (aparece na conversa nova)<Textarea className="mt-1" rows={2} maxLength={500} value={v.saudacao} onChange={(e) => set('saudacao', e.target.value)} /></label>
                <label className={ROTULO}>Sugestões de perguntas (uma por linha, até 6)<Textarea id="asst-sugestoes" className="mt-1" rows={3} value={v.sugestoes} onChange={(e) => set('sugestoes', e.target.value)} /></label>
                <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <label htmlFor="asst-instrucoes" className={ROTULO}>Instruções gerais (o "manual" do assistente: escopo, como citar, padrões do órgão)</label>
                        <Button id="asst-melhorar" type="button" size="sm" variant="outline" className="gap-1.5" disabled={gerando || !cfg.modelos.redator?.length}
                            title={!cfg.modelos.redator?.length ? 'Escolha e salve o redator antes: o engenheiro de prompts usa os modelos dele' : undefined} onClick={melhorar}>
                            {gerando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />} {v.instrucoes ? 'Melhorar com IA' : 'Escrever com IA'}
                        </Button>
                    </div>
                    <Textarea id="asst-instrucoes" rows={4} maxLength={6000} value={v.instrucoes} onChange={(e) => set('instrucoes', e.target.value)} />
                    <p className="text-xs text-slate-500 dark:text-slate-400">A IA confere o texto contra uma lista de boas práticas e usa as falhas dos casos de teste (aba Avaliação). Mostra o diagnóstico e o antes e depois; nada vale sem Salvar. Para medir a melhora, rode a avaliação antes e depois.</p>
                    {proposta && <PropostaInstrucoes proposta={proposta} antes={v.instrucoes} usar={() => { set('instrucoes', proposta.instrucoes); setProposta(null); }} descartar={() => setProposta(null)} />}
                </div>
                <label className={ROTULO}>Limites de escopo (o que recusar)<Textarea className="mt-1" rows={2} maxLength={3000} value={v.limites} onChange={(e) => set('limites', e.target.value)} /></label>
                <p className="text-xs text-slate-500 dark:text-slate-400">"Quem é você?" é respondida por esta identidade, sem gastar IA.</p>
            </section>

            <section className={CAIXA} aria-labelledby="asst-modelos">
                <h4 id="asst-modelos" className="font-semibold text-slate-900 dark:text-white">Modelos por papel</h4>
                <p className="text-sm text-slate-600 dark:text-slate-300">O primeiro é o principal. As reservas entram só quando o modelo anterior está fora do ar, limitado ou demora demais; recusa por orçamento nunca troca de modelo. Toda troca aparece na trilha.</p>
                {PAPEIS.map((p) => (
                    <fieldset key={p.id} className="space-y-1">
                        <legend className="text-sm font-medium text-slate-900 dark:text-white">{p.nome}</legend>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{p.texto}</p>
                        <TipoIndicado tarefa={TAREFAS[p.id]} />
                        <div className="grid gap-2 md:grid-cols-3">
                            {[0, 1, 2].map((i) => (
                                <SeletorModelo key={i} id={`asst-${p.id}-${i}`} rotulo={`${p.nome}, ${i ? `reserva ${i}` : 'principal'}`} modelos={modelos} tarefa={TAREFAS[p.id]}
                                    valor={v.modelos[p.id][i]} onChange={(x) => setModelo(p.id, i, x)} vazio={i ? `Reserva ${i}: nenhuma` : 'Principal: nenhum'} />
                            ))}
                        </div>
                    </fieldset>
                ))}
            </section>

            <section className={CAIXA} aria-labelledby="asst-esforco">
                <h4 id="asst-esforco" className="font-semibold text-slate-900 dark:text-white">Esforço</h4>
                <p className="text-sm text-slate-600 dark:text-slate-300">A pessoa escolhe o esforço a cada pergunta. O teto em reais vale para a pesquisa do turno: ao chegar nele, o assistente para de pesquisar e redige com o que tem (a redação final sempre acontece). O orçamento do mês continua valendo por cima de tudo.</p>
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead><tr className="text-left text-slate-600 dark:text-slate-300"><th className="p-1">Nível</th><th className="p-1">Passos</th><th className="p-1">Teto (R$)</th><th className="p-1">Fontes por busca</th><th className="p-1">Tamanho da resposta (tokens)</th><th className="p-1">Crítico</th></tr></thead>
                        <tbody>
                            {Object.keys(ESFORCO_NOME).map((id) => (
                                <tr key={id} className="border-t border-slate-200 dark:border-slate-700">
                                    <th scope="row" className="p-1 text-left font-medium text-slate-900 dark:text-white">{ESFORCO_NOME[id]}</th>
                                    <td className="p-1"><Input type="number" min={1} max={20} aria-label={`${ESFORCO_NOME[id]}: passos`} value={v.esforcos[id].iteracoes} onChange={(e) => setEsforco(id, 'iteracoes', e.target.value)} /></td>
                                    <td className="p-1"><Input inputMode="decimal" aria-label={`${ESFORCO_NOME[id]}: teto em reais`} value={v.esforcos[id].teto_brl} onChange={(e) => setEsforco(id, 'teto_brl', e.target.value)} /></td>
                                    <td className="p-1"><Input type="number" min={1} max={20} aria-label={`${ESFORCO_NOME[id]}: fontes por busca`} value={v.esforcos[id].fontes} onChange={(e) => setEsforco(id, 'fontes', e.target.value)} /></td>
                                    <td className="p-1"><Input type="number" min={300} max={16000} step={100} aria-label={`${ESFORCO_NOME[id]}: tamanho da resposta`} value={v.esforcos[id].max_tokens} onChange={(e) => setEsforco(id, 'max_tokens', e.target.value)} /></td>
                                    <td className="p-1 text-center"><Checkbox aria-label={`${ESFORCO_NOME[id]}: crítico`} checked={!!v.esforcos[id].critico} onCheckedChange={(x) => setEsforco(id, 'critico', !!x)} /></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                    <label className={ROTULO}>Esforço padrão
                        <select className={`${SEL} mt-1`} value={v.esforco_padrao} onChange={(e) => set('esforco_padrao', e.target.value)}>
                            {Object.entries(ESFORCO_NOME).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
                        </select>
                    </label>
                    <label className={ROTULO}>Nota mínima do crítico (0 a 10; abaixo dela, reescreve uma vez)
                        <Input type="number" min={0} max={10} className="mt-1" value={v.nota_minima} onChange={(e) => set('nota_minima', e.target.value)} />
                    </label>
                </div>
                <label className="flex items-start gap-3 text-sm text-slate-900 dark:text-white">
                    <Checkbox id="asst-replanejar" className="mt-0.5" checked={!!v.replanejar} onCheckedChange={(x) => set('replanejar', !!x)} />
                    <span>Quando o crítico apontar que falta conteúdo, pesquisar mais antes de reescrever<span className="block text-xs text-slate-500 dark:text-slate-400">Desligado por padrão. Vale nos esforços com crítico. Se a nota de completude ficar abaixo da mínima, o orquestrador recebe as lacunas (e as que os agentes declararam) e faz até 2 passos de pesquisa (busca, leitura ou agente) dentro do teto e do tempo do esforço; o que vier entra na reescrita. Custa até 2 chamadas a mais ao orquestrador, além da pesquisa.</span></span>
                </label>
                <label className="flex items-start gap-3 text-sm text-slate-900 dark:text-white">
                    <Checkbox id="asst-cache"className="mt-0.5" checked={!!v.cache_respostas} onCheckedChange={(x) => set('cache_respostas', !!x)} />
                    <span>Reaproveitar a resposta de um pedido repetido (até 24 horas)<span className="block text-xs text-slate-500 dark:text-slate-400">Só para a mesma pessoa, com o mesmo pedido, a mesma conversa até ali e as mesmas fontes (lidas de novo, com o acesso de agora). A pesquisa roda; o redator não é chamado. A trilha avisa quando a resposta foi reaproveitada.</span></span>
                </label>
                <div className="space-y-2">
                    <label className="flex items-start gap-3 text-sm text-slate-900 dark:text-white">
                        <Checkbox id="asst-cache-semantico" className="mt-0.5" checked={!!v.cache_semantico?.ligado} onCheckedChange={(x) => set('cache_semantico', { ...v.cache_semantico, ligado: !!x })} />
                        <span>Reaproveitar a resposta de uma pergunta parecida (até 7 dias)<span className="block text-xs text-slate-500 dark:text-slate-400">Desligado por padrão. Só a primeira pergunta de uma conversa, da mesma pessoa, sem anexos nem tela aberta, com o mesmo esforço, perfil, projeto, memória e instruções. Compara o sentido (usa o modelo de vetores da IA do acervo, custo pequeno) e confere de novo cada fonte: se alguma mudou ou a pessoa não a vê mais, responde de novo. A resposta mostra a pergunta original e o botão "Responder de novo".</span></span>
                    </label>
                    {v.cache_semantico?.ligado && (
                        <label className={ROTULO}>Semelhança mínima: {Math.round((v.cache_semantico.limiar || 0.95) * 100)}%
                            <input id="asst-cache-limiar" type="range" min="0.85" max="0.99" step="0.01" className="mt-1 block w-full max-w-sm" value={v.cache_semantico.limiar || 0.95} onChange={(e) => set('cache_semantico', { ...v.cache_semantico, limiar: Number(e.target.value) })} />
                            <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">Quanto mais alto, menos reaproveita e menor o risco de devolver a resposta de outra pergunta. Recomendado: 95%.</span>
                        </label>
                    )}
                </div>
                <label className={ROTULO}>Conferência das citações, frase a frase
                    <select id="asst-conferencia" className="mt-1 block w-full rounded-md border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white" value={v.conferencia || 'regras'} onChange={(e) => set('conferencia', e.target.value)}>
                        <option value="desligada">Desligada</option>
                        <option value="regras">Só regras (sem custo)</option>
                        <option value="ia">Regras e IA (usa os modelos do crítico)</option>
                    </select>
                    <span className="mt-1 block text-xs font-normal text-slate-500 dark:text-slate-400">Cada frase que cita [N] é conferida: números, datas, artigos, normas e número de processo precisam estar na fonte citada. Com IA, um verificador também diz se a fonte sustenta a frase. Com o crítico ligado, o que não for confirmado leva a uma reescrita; o que restar aparece marcado abaixo da resposta.</span>
                </label>
            </section>

            <section className={CAIXA} aria-labelledby="asst-economia">
                <h4 id="asst-economia" className="font-semibold text-slate-900 dark:text-white">Economia e proteção</h4>
                <label className="flex items-start gap-3 text-sm text-slate-900 dark:text-white">
                    <Checkbox id="asst-esclarecer" className="mt-0.5" checked={!!v.esclarecer} onCheckedChange={(x) => set('esclarecer', !!x)} />
                    <span>Perguntar antes quando o pedido for ambíguo<span className="block text-xs text-slate-500 dark:text-slate-400">No primeiro passo, o orquestrador pode devolver uma pergunta curta com opções em vez de pesquisar no escuro. Custa uma chamada pequena e evita uma resposta inteira errada. Nunca pergunta duas vezes seguidas, nem em pipeline, avaliação ou ação automática.</span></span>
                </label>
                <label className="flex items-start gap-3 text-sm text-slate-900 dark:text-white">
                    <Checkbox id="asst-pseudonimizar" className="mt-0.5" checked={!!v.pseudonimizar} onCheckedChange={(x) => set('pseudonimizar', !!x)} />
                    <span>Trocar dados pessoais por marcas antes de enviar à IA<span className="block text-xs text-slate-500 dark:text-slate-400">CPF, CNPJ, e-mail e telefone vão ao provedor como [CPF_1], [EMAIL_2]… e voltam ao lugar na resposta; a lista de trocas fica só no servidor, durante a resposta. Com a IA local do SIGO no ar, nomes de pessoas e endereços também viram marcas ([NOME_3], [END_4]), reconhecidos no próprio projeto, sem IA de fora; sem ela, nomes não são trocados. Imagens não são trocadas. Vale para o assistente (orquestrador, agentes, redator e crítico), não para a análise do acervo.</span></span>
                </label>
                <label className={ROTULO}>Termos fora do escopo (um por linha, até 40)
                    <Textarea id="asst-fora-termos" className="mt-1" rows={3} value={v.fora_termos} placeholder={'Ex.:\nprevisão do tempo\nreceita de bolo'} onChange={(e) => set('fora_termos', e.target.value)} />
                    <span className="mt-1 block text-xs font-normal text-slate-500 dark:text-slate-400">Pedido que tiver um destes termos (a palavra ou a expressão inteira; acento e maiúscula não importam) recebe a mensagem abaixo na hora, sem gastar IA. Prefira expressões específicas: uma palavra comum pode barrar pedidos legítimos. Vazio, nada é barrado aqui.</span>
                </label>
                <label className={ROTULO}>Mensagem para o que está fora do escopo
                    <Textarea id="asst-fora-mensagem" className="mt-1" rows={2} maxLength={600} value={v.fora_mensagem} placeholder="Este assunto está fora do que este assistente atende. Posso ajudar com os documentos do acervo e o trabalho do órgão." onChange={(e) => set('fora_mensagem', e.target.value)} />
                </label>
            </section>

            <BarraSalvar sujo={!!form}>
                <Button id="asst-salvar" onClick={salvar} disabled={salvando}>{salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}Salvar</Button>
                {form && <Button variant="outline" onClick={() => setForm(null)} disabled={salvando}>Descartar alterações</Button>}
            </BarraSalvar>
        </div>
    );
}
