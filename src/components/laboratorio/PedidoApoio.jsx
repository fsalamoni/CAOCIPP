import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Bot, ChevronDown, Loader2, Paperclip, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { labApoio } from '@/services/laboratorioService';
import { regDocumento } from '@/services/registroDocumentosService';
import { MAX_ENVIO_MB, mimeDoArquivo, prepararEnvio, TIPOS_ENVIO } from '@/services/secretariaService';
import { useLabEstado } from './comum';
import { ResultadoApoioDialog } from './ResultadoApoio';
import { perfilApoio } from './apoioLazy';

/**
 * Pedido da análise preliminar do assistente (função reservada; docs/ANALISE_PRELIMINAR.md, seção 7).
 * Aparece só no órgão concedido, com a função ligada no módulo (Consultas, Expedientes, Parcerias), para quem está em "quem pede".
 * O servidor confere tudo de novo (laboratorioApoio: formulario, estimar, pedir).
 */

/** O formulário do órgão, ou null quando a função não existe para esta pessoa. */
export function useApoioFormulario(orgId, modulo = 'processes') {
    const estado = useLabEstado(orgId);
    const ligada = !!estado.data?.apoio?.modulos?.[modulo]?.ligado;
    const q = useQuery({
        queryKey: ['lab-apoio-formulario', orgId, modulo],
        queryFn: () => labApoio(orgId, 'formulario', { modulo }),
        enabled: !!orgId && ligada,
        retry: false,
        staleTime: 60_000,
    });
    return ligada && q.data?.pode ? q.data : null;
}

/** 14/12/2026: nas Consultas com a triagem ligada, o pedido começa pela triagem (o órgão pode desligá-la). */
export const pedidoVazio = (f, objeto = '') => ({
    tipo: f?.triagem ? 'triagem' : 'parecer', triagem_de: '', triagem_versao: null,
    contexto: f?.triagem ? '' : objeto, objeto, questoes: '', base: f?.base_padrao || 'acervo', profundidade: f?.profundidade || 'padrao',
    incluir_restritos: false, confirmo_restrita: false, colecoes: [],
});

const paraServidor = (v, anexos = []) => ({
    tipo: v.tipo || 'parecer', ...(v.triagem_de ? { triagem_de: v.triagem_de } : {}),
    contexto: v.contexto, questoes: v.questoes.split('\n').map((q) => q.trim()).filter(Boolean), base: v.base,
    profundidade: v.profundidade, incluir_restritos: v.incluir_restritos, confirmo_restrita: v.confirmo_restrita,
    colecoes: v.colecoes, anexos,
});

/** Escolha do primeiro passo: triagem completa (recomendada) ou direto ao parecer. */
function TipoDoPedido({ valor, set }) {
    const opcoes = [
        { id: 'triagem', nome: 'Triagem completa', rec: true, texto: 'Lê os documentos inteiros, página por página: cronologia, pedido feito ao órgão, cruzamento de listas, irregularidades e o enquadramento (devolver ou atender). No fim, você escolhe: começar o parecer ou gerar a minuta de devolução.' },
        { id: 'parecer', nome: 'Direto ao parecer', texto: 'Procura consultas anteriores semelhantes e documentos do acervo e prepara a minuta de parecer preliminar. Lê só o começo de cada documento anexado.' },
    ];
    return (
        <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-800 dark:text-slate-200">O que o assistente faz primeiro</legend>
            <RadioGroup value={valor.tipo} onValueChange={(v) => set({ tipo: v, ...(v === 'parecer' && !valor.contexto.trim() ? { contexto: valor.objeto || '' } : {}) })} className="grid gap-2 md:grid-cols-2">
                {opcoes.map((o) => (
                    <Label key={o.id} htmlFor={`apoio-tipo-${o.id}`} className={`flex cursor-pointer gap-2 rounded-md border p-3 font-normal ${valor.tipo === o.id ? 'border-indigo-500 bg-white ring-1 ring-indigo-500 dark:bg-slate-900' : 'border-slate-200 bg-white/60 dark:border-slate-700 dark:bg-slate-900/60'}`}>
                        <RadioGroupItem id={`apoio-tipo-${o.id}`} value={o.id} className="mt-0.5" />
                        <span>
                            <span className="font-medium text-slate-900 dark:text-slate-100">{o.nome}</span>
                            {o.rec && <span className="ml-1.5 rounded-full bg-indigo-100 px-1.5 py-0.5 text-[11px] font-medium text-indigo-800 dark:bg-indigo-900 dark:text-indigo-100">recomendado</span>}
                            <span className="mt-0.5 block text-xs text-slate-600 dark:text-slate-300">{o.texto}</span>
                        </span>
                    </Label>
                ))}
            </RadioGroup>
        </fieldset>
    );
}

const brl = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Estimativa ao vivo (meio segundo depois da última mudança). */
function Estimativa({ orgId, modulo, registroId, valor, restrita, anexosQtd, anexosIds = [] }) {
    const [chave, setChave] = useState(null);
    const triagem = valor.tipo === 'triagem';
    const pronto = triagem ? anexosQtd > 0 : valor.contexto.trim().length >= 30;
    useEffect(() => {
        const t = setTimeout(() => setChave(JSON.stringify([valor.tipo, valor.contexto.length >> 7, valor.questoes, valor.base, valor.profundidade, valor.incluir_restritos, anexosQtd, restrita, anexosIds])), 500);
        return () => clearTimeout(t);
    }, [valor, anexosQtd, restrita, anexosIds]);
    const q = useQuery({
        queryKey: ['lab-apoio-estimar', orgId, modulo, registroId || 'novo', chave],
        // Na ficha, os anexos já escolhidos vão pelo id (o servidor estima pelo tamanho deles); os arquivos novos, pela quantidade.
        queryFn: () => labApoio(orgId, 'estimar', { modulo, registroId: registroId || undefined, restrita, anexos_qtd: anexosQtd, pedido: { ...paraServidor(valor, registroId ? anexosIds : undefined), confirmo_restrita: true } }),
        enabled: !!chave && pronto,
        retry: false,
        staleTime: 60_000,
    });
    if (!pronto) return <p className="text-xs text-slate-500 dark:text-slate-400">{triagem ? 'A estimativa de custo aparece quando houver ao menos um documento.' : 'A estimativa de custo aparece quando o contexto tiver ao menos 30 caracteres.'}</p>;
    if (q.isFetching && !q.data) return <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400" role="status"><Loader2 className="h-3 w-3 animate-spin" aria-hidden /> Calculando a estimativa…</p>;
    if (q.isError) return <p className="text-xs text-red-700 dark:text-red-300">{q.error?.message || 'Não foi possível estimar.'}</p>;
    if (!q.data) return null;
    return (
        <p className="text-xs text-slate-600 dark:text-slate-300" role="status">
            {q.data.sem_preco ? 'Sem preço cadastrado para os modelos: o custo aparece em Uso depois.' : `Custo estimado: cerca de ${brl(q.data.estimado_brl)}`}
            {` (teto desta ${triagem ? 'triagem' : 'análise'}: ${brl(q.data.teto_brl)}). `}
            {triagem
                ? `Leva de 5 a 30 minutos, conforme o tamanho dos documentos${q.data.caracteres ? ` (cerca de ${Math.round(q.data.caracteres / 2000)} páginas)` : ''}; continua mesmo com a tela fechada e você recebe um aviso no sino.`
                : 'Leva em geral de 2 a 8 minutos; você recebe um aviso no sino quando ficar pronta.'}
            {q.data.restrita && ' A análise ficará restrita a quem pediu, ao responsável e a quem configura o Laboratório.'}
        </p>
    );
}

/**
/**
 * Campos do pedido. `arquivos`/`setArquivos`: arquivos novos, enviados como anexos do registro antes do pedido
 * (no cadastro e na ficha); `anexosDoRegistro`: anexos já no registro (ficha), com `anexosEscolhidos`/`setAnexosEscolhidos`.
 * O limite de documentos (`limites.anexos`) vale para a soma dos dois.
 */
export function CamposPedidoApoio({ orgId, modulo = 'processes', form, valor, onChange, registroId, restrita, arquivos, setArquivos, anexosDoRegistro, anexosEscolhidos, setAnexosEscolhidos, semEnvio }) {
    const [avancado, setAvancado] = useState(false);
    const pf = perfilApoio(modulo);
    const triagem = valor.tipo === 'triagem';
    const set = (patch) => onChange({ ...valor, ...patch });
    const lim = form.limites;
    const nQuestoes = valor.questoes.split('\n').filter((q) => q.trim()).length;
    const anexosQtd = (arquivos?.length || 0) + (anexosEscolhidos?.length || 0);
    const cabe = lim.anexos - anexosQtd;
    const aceitos = Object.keys(TIPOS_ENVIO).map((x) => `.${x}`).join(',');
    const escolher = (lista) => {
        const bons = [];
        for (const f of lista) {
            if (!Object.values(TIPOS_ENVIO).includes(mimeDoArquivo(f))) toast.error(`${f.name}: tipo de arquivo não aceito.`);
            else if (f.size > MAX_ENVIO_MB * 1024 * 1024) toast.error(`${f.name} passa de ${MAX_ENVIO_MB} MB.`);
            else if (!f.size) toast.error(`${f.name} está vazio.`);
            else bons.push(f);
        }
        if (bons.length > cabe) toast.warning(`Cabem mais ${cabe} documento(s) neste pedido (até ${lim.anexos} no total).`);
        setArquivos([...arquivos, ...bons.slice(0, Math.max(0, cabe))]);
    };
    return (
        <div className="space-y-3">
            {form.impedimento && <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100" role="alert">{form.impedimento}</p>}
            {valor.triagem_de ? (
                <p className="rounded-md border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm text-indigo-950 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-100">
                    Parecer a partir da triagem{valor.triagem_versao ? ` (versão ${valor.triagem_versao})` : ''}: o relatório e o enquadramento vão como base, e as questões implícitas já estão abaixo. Ajuste o que quiser.
                </p>
            ) : form.triagem && <TipoDoPedido valor={valor} set={set} />}
            <div className="space-y-1">
                <Label htmlFor="apoio-contexto">{triagem ? 'Observações para a triagem (opcional)' : 'Contexto para o assistente *'}</Label>
                <Textarea id="apoio-contexto" rows={triagem ? 2 : 4} maxLength={lim.contexto} value={valor.contexto} onChange={(e) => set({ contexto: e.target.value })}
                    placeholder={triagem
                        ? 'Algo que o assistente deva saber ou olhar com atenção (ex.: conferir as contratações temporárias contra a lista de aprovados).'
                        : modulo === 'processes'
                            ? 'O que o consulente pergunta, os fatos e o que já se sabe. Quanto mais claro, melhor a busca das consultas anteriores.'
                            : `O que se pede, os fatos e o que já se sabe. Quanto mais claro, melhor a busca de ${pf.plural} anteriores.`} />
                <p className="text-xs text-slate-500 dark:text-slate-400">{valor.contexto.length} de {lim.contexto} caracteres{triagem ? '' : ` (mínimo ${lim.contexto_min})`}.</p>
            </div>
            <div className="space-y-1">
                <Label htmlFor="apoio-questoes">{triagem ? 'Pontos que você quer ver respondidos (um por linha; opcional)' : 'Questões (uma por linha; opcional)'}</Label>
                <Textarea id="apoio-questoes" rows={3} value={valor.questoes} onChange={(e) => set({ questoes: e.target.value })}
                    placeholder={'Pode prorrogar o contrato emergencial?\nQual o prazo máximo?'} aria-describedby="apoio-questoes-ajuda" />
                <p id="apoio-questoes-ajuda" className={nQuestoes > lim.questoes ? 'text-xs text-red-700 dark:text-red-300' : 'text-xs text-slate-500 dark:text-slate-400'}>
                    {nQuestoes} de até {lim.questoes} questões. Sem questões, o assistente deduz do contexto.
                </p>
            </div>
            <fieldset className="space-y-2 rounded-md border border-slate-200 p-3 dark:border-slate-800">
                <legend className="px-1 text-sm font-medium text-slate-800 dark:text-slate-200">
                    {triagem ? `Documentos da consulta para a triagem (ao menos 1, até ${lim.anexos}) *` : `Documentos para o assistente ler (opcional, até ${lim.anexos})`}
                </legend>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                    {triagem
                        ? 'O expediente que chegou (inquérito civil, notícia de fato, PGEA), na íntegra. A triagem lê cada documento inteiro, com a página de cada achado.'
                        : `O documento ${pf.da}, provas, questões ou o que ajude a entender o caso. O assistente usa esses documentos como fatos do caso, não como fonte do acervo.`}
                </p>
                {anexosDoRegistro && anexosDoRegistro.length > 0 && (
                    <div className="space-y-1">
                        <p className="text-xs font-medium text-slate-700 dark:text-slate-300">Já anexados {pf.da}</p>
                        {anexosDoRegistro.map((a) => {
                            const marcado = anexosEscolhidos.includes(a.id);
                            return (
                                <label key={a.id} className="flex items-center gap-2 text-sm">
                                    <Checkbox checked={marcado} disabled={!marcado && cabe <= 0}
                                        onCheckedChange={() => setAnexosEscolhidos(marcado ? anexosEscolhidos.filter((x) => x !== a.id) : [...anexosEscolhidos, a.id])} />
                                    <span className="min-w-0 flex-1 truncate">{a.rotulo ? `${a.rotulo}: ` : ''}{a.titulo}</span>
                                    {a.texto_caracteres === 0 && <span className="shrink-0 text-xs text-amber-700 dark:text-amber-300">sem texto lido</span>}
                                </label>
                            );
                        })}
                    </div>
                )}
                {semEnvio && <p className="text-xs text-amber-800 dark:text-amber-200">{semEnvio}</p>}
                {setArquivos && (
                    <div className="space-y-1">
                        <input id="apoio-arquivos" type="file" multiple accept={aceitos} className="peer sr-only"
                            onChange={(e) => { escolher(Array.from(e.target.files || [])); e.target.value = ''; }} />
                        {cabe > 0 && (
                            <label htmlFor="apoio-arquivos" className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50 peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800">
                                <Paperclip className="h-4 w-4" aria-hidden /> {anexosDoRegistro?.length ? 'Enviar outros arquivos' : 'Escolher arquivos'}
                            </label>
                        )}
                        {arquivos.length > 0 && (
                            <ul className="space-y-1" aria-label="Arquivos que serão enviados">
                                {arquivos.map((f, i) => (
                                    <li key={`${f.name}-${i}`} className="flex items-center gap-2 text-sm">
                                        <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden />
                                        <span className="min-w-0 flex-1 truncate">{f.name}</span>
                                        <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">{f.size < 1024 * 1024 ? `${Math.max(1, Math.round(f.size / 1024))} KB` : `${(f.size / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`}</span>
                                        <Button type="button" size="sm" variant="ghost" className="h-6 px-1.5" aria-label={`Tirar ${f.name}`} onClick={() => setArquivos(arquivos.filter((_, j) => j !== i))}><X className="h-3.5 w-3.5" /></Button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            PDF, Word, planilha, texto ou imagem, até {MAX_ENVIO_MB} MB cada. Os arquivos entram como anexos {pf.da} (Documentos): o original fica guardado intacto e compactado, e o texto é lido uma vez e guardado em páginas e parágrafos para o assistente. Imagem sem texto não é lida.
                        </p>
                    </div>
                )}
            </fieldset>
            {!triagem && <fieldset className="space-y-1">
                <legend className="text-sm font-medium text-slate-800 dark:text-slate-200">Base da análise</legend>
                <RadioGroup value={valor.base} onValueChange={(v) => set({ base: v })} className="gap-1.5">
                    {form.bases.map((b) => (
                        <div key={b.id} className="flex items-center gap-2"><RadioGroupItem id={`apoio-pedido-base-${b.id}`} value={b.id} /><Label htmlFor={`apoio-pedido-base-${b.id}`} className="font-normal">{b.nome}</Label></div>
                    ))}
                </RadioGroup>
            </fieldset>}
            {restrita && (
                <label className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
                    <Checkbox className="mt-0.5" checked={valor.confirmo_restrita} onCheckedChange={(v) => set({ confirmo_restrita: v === true })} />
                    <span>Esta {pf.singular} tem restrição de acesso. Confirmo enviá-la ao assistente (a análise ficará restrita).</span>
                </label>
            )}
            {!triagem && <div>
                <Button type="button" variant="ghost" size="sm" className="h-8 px-2" aria-expanded={avancado} onClick={() => setAvancado(!avancado)}>
                    <ChevronDown className={`mr-1 h-4 w-4 transition-transform ${avancado ? 'rotate-180' : ''}`} aria-hidden />Opções avançadas
                </Button>
                {avancado && (
                    <div className="mt-2 space-y-3 rounded-md border p-3 dark:border-slate-800">
                        <fieldset className="space-y-1">
                            <legend className="text-sm font-medium text-slate-800 dark:text-slate-200">Profundidade</legend>
                            <RadioGroup value={valor.profundidade} onValueChange={(v) => set({ profundidade: v })} className="gap-1.5">
                                <div className="flex items-center gap-2"><RadioGroupItem id="apoio-pedido-padrao" value="padrao" /><Label htmlFor="apoio-pedido-padrao" className="font-normal">Padrão</Label></div>
                                <div className="flex items-center gap-2"><RadioGroupItem id="apoio-pedido-profunda" value="profunda" /><Label htmlFor="apoio-pedido-profunda" className="font-normal">Profunda (confere cada citação com outro modelo; custa mais)</Label></div>
                            </RadioGroup>
                        </fieldset>
                        {form.colecoes.length > 0 && (
                            <fieldset className="space-y-1">
                                <legend className="text-sm font-medium text-slate-800 dark:text-slate-200">Coleções onde procurar outros documentos (nenhuma = as do órgão)</legend>
                                {form.colecoes.map((col) => (
                                    <label key={col.id} className="flex items-center gap-2 text-sm">
                                        <Checkbox checked={valor.colecoes.includes(col.id)} onCheckedChange={() => set({ colecoes: valor.colecoes.includes(col.id) ? valor.colecoes.filter((x) => x !== col.id) : [...valor.colecoes, col.id] })} /> {col.nome}
                                    </label>
                                ))}
                            </fieldset>
                        )}
                        <label className="flex items-start gap-2 text-sm">
                            <Checkbox className="mt-0.5" checked={valor.incluir_restritos} onCheckedChange={(v) => set({ incluir_restritos: v === true })} />
                            <span>Incluir {pf.plural} e documentos restritos que eu vejo. A análise fica restrita a quem pediu, ao responsável e a quem configura o Laboratório.</span>
                        </label>
                    </div>
                )}
            </div>}
            <Estimativa orgId={orgId} modulo={modulo} registroId={registroId} valor={valor} restrita={restrita} anexosQtd={anexosQtd} anexosIds={anexosEscolhidos} />
        </div>
    );
}

/** O pedido não pode sair? Devolve o motivo para a tela (o servidor confere de novo). `anexosQtd`: escolhidos + novos. */
export function faltaNoPedido(form, valor, restrita, anexosQtd = 0) {
    if (form.impedimento) return form.impedimento;
    if (valor.tipo === 'triagem') {
        if (!anexosQtd) return 'A triagem lê os documentos da consulta: escolha ou envie ao menos um.';
    } else if (valor.contexto.trim().length < form.limites.contexto_min) return `Escreva o contexto para o assistente (ao menos ${form.limites.contexto_min} caracteres).`;
    if (valor.questoes.split('\n').filter((q) => q.trim()).length > form.limites.questoes) return `Até ${form.limites.questoes} questões.`;
    if (restrita && !valor.confirmo_restrita) return 'Confirme o envio do registro restrito ao assistente.';
    return null;
}

/**
 * Envia os arquivos como anexos da consulta, pede a análise e já a põe para rodar (a rotina continua se a tela fechar).
 * Devolve { ok, id, avisos } e nunca lança: a consulta já existe, então a tela só diz o que não deu certo.
 */
export async function enviarPedidoApoio(orgId, registroId, valor, { arquivos = [], anexos = [], modulo = 'processes', onEtapa } = {}) {
    const avisos = [];
    const ids = [...anexos];
    for (const [i, f] of arquivos.entries()) {
        onEtapa?.(`Enviando ${i + 1} de ${arquivos.length}: ${f.name}`);
        try {
            const r = await regDocumento(orgId, { modulo, registroId }, 'upload', { papel: 'anexo', titulo: f.name.replace(/\.[^.]+$/, ''), ...await prepararEnvio(f) });
            if (r?.id) ids.push(r.id);
        } catch (e) { avisos.push(`O arquivo ${f.name} não foi anexado (${e?.message || 'erro'}); a análise segue sem ele.`); }
    }
    onEtapa?.('Pedindo a análise…');
    try {
        const { id } = await labApoio(orgId, 'pedir', { modulo, registroId, pedido: paraServidor(valor, ids) });
        labApoio(orgId, 'rodar', { modulo, id }).catch(() => undefined);
        return { ok: true, id, avisos };
    } catch (e) {
        return { ok: false, motivo: e?.message || 'Não foi possível pedir a análise.', avisos };
    }
}

/** Pedido pela ficha, para registro já cadastrado: escolhe anexos que já estão nele e/ou envia arquivos novos. */
/** `inicial`: pedido já preenchido (o parecer começado de uma triagem: tipo, triagem_de, contexto, questões e anexos). */
export function PedirApoioDialog({ open, onOpenChange, orgId, modulo = 'processes', form, registro, onPedido, inicial }) {
    const pf = perfilApoio(modulo);
    const restrita = modulo === 'processes' && (String(registro?.access_restriction || '').toLowerCase().trim() === 'sim' || registro?.access_restriction === true);
    const [valor, setValor] = useState(() => pedidoVazio(form, registro?.[pf.objeto] || ''));
    const [escolhidos, setEscolhidos] = useState([]);
    const [arquivos, setArquivos] = useState([]);
    const [enviando, setEnviando] = useState(null);
    const qc = useQueryClient();
    const alvo = useMemo(() => ({ modulo, registroId: registro?.id }), [modulo, registro?.id]);
    const anexosQ = useQuery({
        queryKey: ['reg-docs', orgId, modulo, registro?.id],
        queryFn: () => regDocumento(orgId, alvo, 'listar'),
        enabled: open && !!registro?.id,
        retry: false,
    });
    useEffect(() => {
        if (!open) return;
        const { anexos: anexosIniciais = [], ...resto } = inicial || {};
        setValor({ ...pedidoVazio(form, registro?.[pf.objeto] || ''), ...resto });
        setEscolhidos(anexosIniciais);
        setArquivos([]);
    }, [open, form, registro?.id, registro, pf.objeto, inicial]);
    const anexos = (anexosQ.data?.documentos || []).filter((d) => d.papel === 'anexo');
    // Enviar arquivo novo é inserir anexo no registro: vale a regra dos Documentos do módulo (o servidor confere de novo).
    const pd = anexosQ.data?.pode;
    const podeEnviar = !!(pd?.redige && (pd.elaboracao || pd.aprovacao));
    const semEnvio = !anexosQ.data?.config?.enabled
        ? `Para enviar arquivos novos, o administrador do órgão liga os Documentos neste módulo.`
        : `Você não pode inserir anexos ${pf.nesta} na fase "${anexosQ.data?.fase}"; escolha entre os já anexados.`;
    const falta = faltaNoPedido(form, valor, restrita, escolhidos.length + arquivos.length);
    const triagem = valor.tipo === 'triagem';
    const pedir = async () => {
        setEnviando('Preparando…');
        const r = await enviarPedidoApoio(orgId, registro.id, valor, { anexos: escolhidos, arquivos, modulo, onEtapa: setEnviando });
        setEnviando(null);
        if (arquivos.length) qc.invalidateQueries({ queryKey: ['reg-docs', orgId, modulo, registro.id] });
        r.avisos.forEach((a) => toast.warning(a));
        if (!r.ok) { toast.error(`${triagem ? 'A triagem' : 'A análise'} não começou: ${r.motivo}`); return; }
        toast.success(`${triagem ? 'Triagem' : 'Análise preliminar'} pedida. Pode fechar esta janela: acompanhe e reabra pela barra IA, no alto da tela; o sino avisa quando ficar pronta.`);
        onOpenChange(false);
        onPedido?.(r.id);
    };
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{valor.triagem_de ? 'Começar o parecer a partir da triagem' : 'Pedir análise preliminar ao assistente'}</DialogTitle>
                    <DialogDescription>
                        {pf.Singular} {pf.numero(registro) || ''}. {triagem
                            ? 'O assistente lê os documentos inteiros e faz a triagem; no fim, você decide entre o parecer e a devolução.'
                            : `O assistente procura ${pf.plural} anteriores semelhantes e documentos do acervo e prepara uma ${pf.peca}, para quem tem atribuição revisar e continuar.`}
                    </DialogDescription>
                </DialogHeader>
                <CamposPedidoApoio orgId={orgId} modulo={modulo} form={form} valor={valor} onChange={setValor} registroId={registro?.id} restrita={restrita}
                    anexosDoRegistro={anexos} anexosEscolhidos={escolhidos} setAnexosEscolhidos={setEscolhidos} arquivos={arquivos} setArquivos={podeEnviar ? setArquivos : null}
                    semEnvio={anexosQ.data && !podeEnviar ? semEnvio : null} />
                {enviando && <p className="flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300" role="status"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {enviando}</p>}
                <DialogFooter className="gap-2">
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={!!enviando}>Cancelar</Button>
                    <Button onClick={pedir} disabled={!!enviando || !!falta} title={falta || undefined}>
                        {enviando && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}{triagem ? 'Fazer a triagem' : valor.triagem_de ? 'Começar o parecer' : 'Pedir análise'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

/**
 * Seção recolhida no fim do "Nova Consulta". Aberta, entrega ao cadastro (por `onPedido`) o que ele precisa:
 * `falta` (motivo para não criar ainda) e `enviar(registroId)`, chamado depois que a consulta é criada.
 */
export function SecaoPedidoNoCadastro({ orgId, objeto, onPedido }) {
    const form = useApoioFormulario(orgId);
    const [aberta, setAberta] = useState(false);
    const [valor, setValor] = useState(null);
    const [arquivos, setArquivos] = useState([]);
    const [editouContexto, setEditouContexto] = useState(false);
    // O contexto começa com o objeto da consulta e o acompanha até a pessoa mexer nele.
    useEffect(() => {
        if (aberta && valor && valor.objeto !== objeto) setValor((v) => ({ ...v, objeto, ...(!editouContexto && v.tipo !== 'triagem' ? { contexto: objeto || '' } : {}) }));
    }, [objeto, aberta, valor, editouContexto]);
    useEffect(() => {
        if (!aberta || !valor || !form) { onPedido(null); return; }
        onPedido({ falta: faltaNoPedido(form, valor, false, arquivos.length), enviar: (registroId) => enviarPedidoApoio(orgId, registroId, valor, { arquivos }) });
    }, [aberta, valor, arquivos, form, orgId, onPedido]);
    if (!form) return null;
    const abrir = (v) => { setAberta(v); if (v && !valor) setValor(pedidoVazio(form, objeto || '')); };
    return (
        <section aria-labelledby="apoio-cadastro" className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-4 dark:border-indigo-900 dark:bg-indigo-950/40">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <h3 id="apoio-cadastro" className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100"><Bot className="h-4 w-4" aria-hidden /> Pedir análise preliminar ao assistente</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                        {form.triagem
                            ? 'Opcional. Depois de cadastrar, o assistente faz a triagem dos documentos que você anexar (leitura integral, cronologia, cruzamento e enquadramento) ou vai direto à minuta de parecer preliminar.'
                            : 'Opcional. Depois de cadastrar, o assistente procura consultas anteriores semelhantes e documentos do acervo e prepara uma minuta de parecer preliminar para quem tem atribuição continuar. Leva em geral de 2 a 8 minutos.'}
                    </p>
                </div>
                <Button type="button" size="sm" variant={aberta ? 'ghost' : 'outline'} aria-expanded={aberta} onClick={() => abrir(!aberta)}>{aberta ? 'Não pedir' : 'Pedir'}</Button>
            </div>
            {aberta && valor && (
                <div className="mt-3">
                    <CamposPedidoApoio orgId={orgId} form={form} valor={valor} onChange={(v) => { if (v.contexto !== valor.contexto) setEditouContexto(true); setValor(v); }}
                        restrita={false} arquivos={arquivos} setArquivos={setArquivos} />
                </div>
            )}
        </section>
    );
}

const NOME_STATUS = {
    na_fila: 'Na fila', rodando: 'Em andamento', parada: 'Parada', concluida: 'Pronta', concluida_aviso: 'Pronta, com avisos',
    erro: 'Erro', cancelada: 'Cancelada',
};
const PASSOS = {
    parecer: ['preparo', 'entendimento', 'semelhantes', 'fichas', 'outros', 'questoes', 'estilo', 'minuta', 'conferencia', 'entrega'],
    triagem: ['preparo', 'leitura', 'cruzamento', 'triagem', 'enquadramento', 'entrega'],
};
/** O selo guarda o nome do passo (e, desde a triagem, o tipo e o total); a tela mostra "passo N de M". */
const passosDoSelo = (s) => PASSOS[s?.tipo === 'triagem' ? 'triagem' : 'parecer'];
const passoDoSelo = (s) => (typeof s.passo === 'number' ? s.passo : Math.max(0, passosDoSelo(s).indexOf(s.passo))) + 1;

/** Bloco da ficha: situação da última análise, o resultado e o botão de pedir. */
export function ApoioNaFicha({ organization, registro, modulo = 'processes' }) {
    const orgId = organization?.id;
    const form = useApoioFormulario(orgId, modulo);
    const qc = useQueryClient();
    const [aberto, setAberto] = useState(false);
    const [vendo, setVendo] = useState(false);
    const [inicial, setInicial] = useState(null);
    const [versaoDaUrl, setVersaoDaUrl] = useState(null);
    const selo = registro?.ia_analise;
    // Barra de tarefas da IA ("Abrir a análise"): `&analise=<id>` abre a janela da análise já na versão da tarefa.
    const [params, setParams] = useSearchParams();
    const analiseDaUrl = params.get('analise');
    useEffect(() => {
        if (!analiseDaUrl || !registro?.id || !/^[A-Za-z0-9_-]{1,64}$/.test(analiseDaUrl)) return;
        setVersaoDaUrl(analiseDaUrl);
        setVendo(true);
        setParams((prev) => { const n = new URLSearchParams(prev); n.delete('analise'); return n; }, { replace: true });
    }, [analiseDaUrl, registro?.id, setParams]);
    if (!form && !selo) return null;
    const ativa = selo && ['na_fila', 'rodando'].includes(selo.status);
    const nome = selo?.tipo === 'triagem' ? 'Triagem' : 'Análise preliminar';
    const pedirNova = () => { setInicial(null); setAberto(true); };
    return (
        <section aria-labelledby="apoio-ficha" className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50/60 p-3 dark:border-indigo-900 dark:bg-indigo-950/40">
            <h3 id="apoio-ficha" className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100"><Bot className="h-4 w-4" aria-hidden /> Análise preliminar do assistente</h3>
            <p className="text-sm text-slate-700 dark:text-slate-300">
                {selo ? `${nome}, versão ${selo.versao}: ${NOME_STATUS[selo.status] || selo.status}${ativa ? ` (passo ${passoDoSelo(selo)} de ${selo.total || passosDoSelo(selo).length})` : ''}.` : 'Nenhuma análise pedida.'}
            </p>
            <div className="flex flex-wrap gap-2">
                {selo && <Button size="sm" onClick={() => setVendo(true)}>{ativa ? `Acompanhar a ${nome.toLowerCase()}` : `Ver a ${nome.toLowerCase()}`}</Button>}
                {form && !ativa && (
                    <Button size="sm" variant="outline" onClick={pedirNova}>{selo ? 'Pedir nova versão' : form.triagem ? 'Fazer a triagem ou pedir o parecer' : 'Pedir análise preliminar'}</Button>
                )}
            </div>
            {selo && <ResultadoApoioDialog open={vendo} onOpenChange={(v) => { setVendo(v); if (!v) setVersaoDaUrl(null); }} orgId={orgId} modulo={modulo} registro={registro} versaoInicial={versaoDaUrl}
                onComecarParecer={form ? (ini) => { setVendo(false); setInicial(ini); setAberto(true); } : null} />}
            {form && <PedirApoioDialog open={aberto} onOpenChange={setAberto} orgId={orgId} modulo={modulo} form={form} registro={registro} inicial={inicial}
                onPedido={() => {
                    qc.invalidateQueries({ queryKey: [modulo] });
                    qc.invalidateQueries({ queryKey: ['lab-apoio-obter', orgId, registro?.id] });
                    // Parecer pedido da triagem: volta à triagem, onde a minuta aparece logo abaixo do próximo passo.
                    if (inicial?.triagem_de) { setVersaoDaUrl(inicial.triagem_de); setVendo(true); }
                }} />}
        </section>
    );
}
