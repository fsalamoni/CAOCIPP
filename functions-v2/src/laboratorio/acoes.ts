import * as admin from '../shared/admin';
import { randomBytes } from 'crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import { vinculoBloqueado } from '../shared/vinculo';
import { casa, norm } from '../shared/labFerramentas';
import { NOME_SITUACAO_PE } from '../shared/labFontes';
import * as L from '../shared/labAcoes';
import { AvisoFerramenta, CtxFerramentas, Quadro, acharRegistro, idDoProcesso, linkAba, linkPE, numeroDo, pe } from './ferramentas';

/**
 * O assistente age nos módulos (docs/LABORATORIO.md, seção 6.14; decisão D5).
 *
 * Regra de ouro: cada ação chama a MESMA function que o botão da tela chama
 * (`secretariaProcesso`, `secretariaDocumento`, `updateProcess`,
 * `updateExpediente`, `updateParceria`), com a identidade de quem comandou e o
 * nome "Fulano (pelo assistente)" — é assim que o histórico do módulo e os
 * autos registram o ato. A prévia lê o registro (o PE pela própria tela, que
 * confere quem vê) e guarda a chamada pronta; executar só manda essa chamada,
 * e a function da tela confere a permissão (terceira chave) na hora.
 */

type Db = admin.firestore.Firestore;
type Dados = Record<string, any>;

export interface Chamada { fn: Fn; data: Dados }
export interface ItemProposta {
    registro: string; rotulo: string; link: string;
    mudancas: Array<{ campo: string; antes: string; depois: string }>;
    texto?: string;
    situacao: 'pendente' | 'invalido' | 'feito' | 'erro' | 'recusado' | 'desfeito';
    erro?: string; chamada: Chamada | null; desfazer: Chamada | null; feito_em?: string | null;
}
export interface Proposta {
    id: string; acao: string; nome: string; modulo: L.Modulo; irreversivel: boolean; reversivel: boolean;
    /** `simulada`: preparada numa simulação de ação automática (etapa 14); nunca executa. */
    situacao: 'pendente' | 'executando' | 'executada' | 'parcial' | 'recusada' | 'erro' | 'simulada';
    itens: ItemProposta[]; automatica?: boolean; criada_em: string; executada_em?: string | null;
}

const FNS = {
    secretariaProcesso: async () => (await import('../secretaria/processos')).secretariaProcesso,
    secretariaDocumento: async () => (await import('../secretaria/documentos')).secretariaDocumento,
    updateProcess: async () => (await import('../processes/update')).updateProcess,
    updateExpediente: async () => (await import('../expedientes/update')).updateExpediente,
    updateParceria: async () => (await import('../parcerias/update')).updateParceria,
    laboratorioAcervo: async () => (await import('./acervo')).laboratorioAcervo,
};
type Fn = keyof typeof FNS;
const FN_QUADRO: Record<Quadro, Fn> = { consultas: 'updateProcess', expedientes: 'updateExpediente', parcerias: 'updateParceria' };
const ABA: Record<Quadro, string> = { consultas: 'processes', expedientes: 'expedientes', parcerias: 'parcerias' };

/** Unidades em que a pessoa está lotada (para a atribuição por unidade). */
export async function unidadesDa(db: Db, orgId: string, uid: string): Promise<string[]> {
    const s = await db.collection('secUnidades').where('organization_id', '==', orgId).where('membros_uids', 'array-contains', uid).get();
    return s.docs.filter((d) => d.data().ativa !== false && !d.data().excluida).map((d) => d.id);
}

export async function lerConfigAcoes(db: Db, orgId: string): Promise<L.ConfigAcoes> {
    return L.configAcoesLimpa((await db.collection('labConfig').doc(orgId).get()).data()?.acoes?.itens);
}

/** Membros ativos do órgão (uid e nome; nunca e-mail). */
export async function membrosDo(db: Db, orgId: string): Promise<Array<{ uid: string; nome: string }>> {
    const s = await db.collection('userOrganizations').where('organization_id', '==', orgId).get();
    return s.docs.map((d) => d.data()).filter((x) => !vinculoBloqueado(x) && x.user_id)
        .map((x) => ({ uid: String(x.user_id), nome: String(x.user_name || 'Membro') }));
}

/** Uma pessoa do órgão pelo nome (igual primeiro; depois a única que contém as palavras). */
function acharPessoa(membros: Array<{ uid: string; nome: string }>, q: string) {
    const iguais = membros.filter((m) => norm(m.nome) === norm(q));
    if (iguais.length === 1) return iguais[0];
    const parecidos = membros.filter((m) => casa(q, m.nome));
    if (parecidos.length === 1) return parecidos[0];
    throw new L.InvalidoAcao(parecidos.length ? `Mais de uma pessoa combina com "${q}": ${parecidos.slice(0, 5).map((m) => m.nome).join(', ')}. Diga o nome completo.` : `Não achei "${q}" entre os membros do órgão.`);
}

const comNome = (c: CtxFerramentas): CtxFerramentas => ({ ...c, nome: c.rotulo || `${c.nome} (pelo assistente)` });

/** Chama a function da tela com quem comandou; erro da tela vira a mensagem dela. */
async function chamar(c: CtxFerramentas, ch: Chamada): Promise<any> {
    const fn = await FNS[ch.fn]();
    const data = JSON.parse(JSON.stringify(ch.data)); // a function da tela pode mexer no objeto (ex.: apagar campos protegidos)
    try {
        return await (fn as any).run({ data: { organizationId: c.orgId, ...data }, auth: { uid: c.uid, token: { name: c.nome } }, rawRequest: {}, acceptsStreaming: false });
    } catch (e) {
        if (e instanceof HttpsError) throw new AvisoFerramenta(e.message);
        throw e;
    }
}

const txt = (v: unknown) => (v === true ? 'sim' : v === false ? 'não' : v === null || v === undefined ? '' : String(v));
const item = (registro: string, rotulo: string, link: string): ItemProposta => ({ registro, rotulo, link, mudancas: [], situacao: 'pendente', chamada: null, desfazer: null });

// ---------------------------------------------------------------- prévia

async function itemPE(c: CtxFerramentas, acao: L.Acao, a: L.ArgsAcao, ref: string, membros: () => Promise<Array<{ uid: string; nome: string }>>): Promise<ItemProposta> {
    const id = await idDoProcesso(c, ref);
    const r = await pe(c, { action: 'obter', id });
    const p = r.processo as Dados;
    if (p.sigilo === 'restrito' && !c.restrito) throw new AvisoFerramenta(`O processo ${p.numero} tem sigilo restrito: o órgão não liberou o envio dele à IA.`);
    const it = item(id, `Processo ${p.numero}`, linkPE(c, id));
    const v = typeof p.version === 'number' ? { version: p.version } : {};
    const proc = (data: Dados): Chamada => ({ fn: 'secretariaProcesso', data: { id, ...data } });
    const nomeDe = async (uid: unknown) => (uid ? (await membros()).find((m) => m.uid === uid)?.nome || 'outra pessoa' : '(ninguém)');
    switch (acao.id) {
        case 'pe_atribuir': {
            const alvo = a.pessoa ? acharPessoa(await membros(), a.pessoa) : null;
            if ((alvo?.uid || null) === (p.responsavel_uid || null)) throw new L.InvalidoAcao(`${it.rotulo} já está com ${alvo?.nome || 'ninguém'}.`);
            it.mudancas.push({ campo: 'Responsável', antes: await nomeDe(p.responsavel_uid), depois: alvo?.nome || '(ninguém)' });
            it.chamada = proc({ action: 'atribuir', responsavel_uid: alvo?.uid || null, ...v });
            it.desfazer = proc({ action: 'atribuir', responsavel_uid: p.responsavel_uid || null });
            break;
        }
        case 'pe_urgencia': {
            if (a.urgente === (p.urgente === true)) throw new L.InvalidoAcao(`${it.rotulo} ${a.urgente ? 'já é urgente' : 'não está marcado como urgente'}.`);
            it.mudancas.push({ campo: 'Urgente', antes: p.urgente ? 'sim' : 'não', depois: a.urgente ? 'sim' : 'não' });
            it.chamada = proc({ action: 'urgencia', urgente: a.urgente, motivo: a.motivo, ...v });
            it.desfazer = proc({ action: 'urgencia', urgente: !a.urgente, motivo: 'Ação do assistente desfeita.' });
            break;
        }
        case 'pe_minuta': {
            if (p.documentos_desligados) throw new L.InvalidoAcao('Neste processo a redação de documentos está desligada pelo órgão.');
            it.mudancas.push({ campo: 'Nova minuta', antes: '', depois: `${a.titulo}${a.tipo ? ` (${a.tipo})` : ''}` });
            it.texto = a.texto.slice(0, 20_000);
            it.chamada = { fn: 'secretariaDocumento', data: { action: 'criarMinuta', processoId: id, titulo: a.titulo, tipo: a.tipo || 'Documento', conteudo: L.docDoTexto(a.texto) } };
            break;
        }
        case 'pe_pendencia':
            it.mudancas.push({ campo: 'Pendência para o decisor', antes: '', depois: a.descricao });
            it.chamada = proc({ action: 'abrirPendencia', descricao: a.descricao, ...v });
            break;
        case 'pe_avancar_fase': {
            const fases = (p.fases || []) as Dados[];
            const alvo = a.fase ? fases.find((f) => f.id === a.fase) || fases.find((f) => norm(f.nome) === norm(a.fase)) || fases.find((f) => casa(a.fase, String(f.nome || ''))) : null;
            if (a.fase && !alvo) throw new L.InvalidoAcao(`O rito de ${it.rotulo} não tem a fase "${a.fase}". Fases: ${fases.map((f) => f.nome).join(', ')}.`);
            it.mudancas.push({ campo: 'Fase', antes: String(p.fase_nome || p.fase_atual || ''), depois: alvo ? String(alvo.nome) : 'a seguinte do rito' });
            it.chamada = proc({ action: 'avancarFase', ...(alvo ? { fase_id: alvo.id } : {}), ...(a.motivo ? { motivo: a.motivo } : {}), ...v });
            break;
        }
        case 'pe_tramitar': {
            const us = (await c.db.collection('secUnidades').where('organization_id', '==', c.orgId).get()).docs
                .map((d) => ({ id: d.id, ...d.data() } as Dados)).filter((u) => u.ativa !== false && !u.excluida);
            const igual = us.filter((u) => norm(u.nome) === norm(a.unidade));
            const parecidas = igual.length ? igual : us.filter((u) => casa(a.unidade, String(u.nome || '')));
            if (parecidas.length !== 1) throw new L.InvalidoAcao(parecidas.length ? `Mais de uma unidade combina com "${a.unidade}": ${parecidas.slice(0, 5).map((u) => u.nome).join(', ')}.` : `Não achei a unidade "${a.unidade}".`);
            const atual = us.find((u) => u.id === p.unidade_atual)?.nome || '';
            it.mudancas.push({ campo: 'Unidade', antes: String(atual), depois: String(parecidas[0].nome) });
            it.chamada = proc({ action: 'tramitar', unidade_destino: parecidas[0].id, ...(a.motivo ? { motivo: a.motivo } : {}), ...v });
            break;
        }
        default: throw new L.InvalidoAcao('Ação desconhecida.');
    }
    if (p.status && p.status !== 'em_tramitacao' && acao.id !== 'pe_minuta') it.mudancas.push({ campo: 'Atenção', antes: '', depois: `processo ${NOME_SITUACAO_PE[p.status] || p.status}` });
    return it;
}

async function itemQuadro(c: CtxFerramentas, q: Quadro, a: L.ArgsAcao, ref: string, membros: () => Promise<Array<{ uid: string; nome: string }>>): Promise<ItemProposta> {
    const { id, d } = await acharRegistro(c, q, ref);
    const it = item(id, `${{ consultas: 'Consulta', expedientes: 'Expediente', parcerias: 'Parceria' }[q]} ${numeroDo(q, d)}`, linkAba(c, ABA[q], id));
    const changes: Dados = {}; const antes: Dados = {};
    for (const [k, v] of Object.entries(a.campos)) {
        if (k === 'responsavel') {
            const alvo = String(v) ? acharPessoa(await membros(), String(v)) : null;
            if ((alvo?.uid || '') === String(d.responsible_user_id || '')) continue;
            it.mudancas.push({ campo: 'Responsável', antes: txt(d.responsible_user_name) || '(ninguém)', depois: alvo?.nome || '(ninguém)' });
            Object.assign(changes, { responsible_user_id: alvo?.uid || '', responsible_user_name: alvo?.nome || '' });
            Object.assign(antes, { responsible_user_id: d.responsible_user_id ?? '', responsible_user_name: d.responsible_user_name ?? '' });
            continue;
        }
        const atual = d[k] ?? (typeof v === 'boolean' ? false : '');
        if (txt(atual) === txt(v)) continue;
        it.mudancas.push({ campo: L.CAMPOS[q][k], antes: txt(atual), depois: txt(v) });
        changes[k] = v; antes[k] = atual;
    }
    if (!it.mudancas.length) throw new L.InvalidoAcao(`${it.rotulo}: nada muda (os valores já são esses).`);
    it.chamada = { fn: FN_QUADRO[q], data: { id, changes } };
    it.desfazer = { fn: FN_QUADRO[q], data: { id, changes: antes } };
    return it;
}

/**
 * 6.71: ações sobre a IA do órgão. A prévia diz quantos documentos entram e a estimativa de custo; executar chama a
 * mesma ação do botão do acervo (`enfileirar`, `tarefa_cancelar`), que confere de novo quem pode.
 */
async function itemLab(c: CtxFerramentas, acao: L.Acao, a: L.ArgsAcao): Promise<ItemProposta> {
    const { previaRetomar, tarefaParaCancelar } = await import('./central');
    const link = `/Organization?id=${encodeURIComponent(c.orgId)}&tab=laboratorio&lab=acervo`;
    if (acao.id === 'ia_cancelar') {
        const t = await tarefaParaCancelar(c, a.tarefa);
        const it = item(t.id, `Análise «${t.nome || t.id}»`, link);
        const faltam = Math.max(0, (Number(t.total) || 0) - (Number(t.feitos) || 0) - (Number(t.erros) || 0) - (Number(t.cancelados) || 0));
        it.mudancas.push({ campo: 'Documentos que ainda esperam', antes: `${faltam} na fila ou em análise`, depois: 'cancelados (o que já está em análise termina)' });
        it.chamada = { fn: 'laboratorioAcervo', data: { action: 'tarefa_cancelar', id: t.id } };
        return it;
    }
    const p = await previaRetomar(c, a.escopo);
    const it = item(a.escopo, a.escopo === 'erros' ? 'Documentos do acervo com erro' : 'Documentos do acervo sem análise', link);
    it.mudancas.push({ campo: 'Fila da IA', antes: `${p.documentos} documento(s) parado(s)`, depois: 'de volta à fila de análise' });
    it.mudancas.push({ campo: 'Custo estimado', antes: '', depois: p.sem_preco ? 'sem preço cadastrado para o modelo (não dá para estimar)' : `R$ ${p.estimativa.toFixed(2).replace('.', ',')}` });
    it.chamada = { fn: 'laboratorioAcervo', data: { action: 'enfileirar', ...p.data } };
    return it;
}

/** Monta a proposta: um item por registro, com o que muda. Registro que não dá vira item inválido (fica fora da execução). */
export async function prepararProposta(c: CtxFerramentas, acao: L.Acao, a: L.ArgsAcao): Promise<Proposta> {
    let cache: Array<{ uid: string; nome: string }> | null = null;
    const membros = async () => (cache ||= await membrosDo(c.db, c.orgId));
    const itens: ItemProposta[] = [];
    for (const ref of a.registros) {
        try {
            itens.push(acao.modulo === 'laboratorio' ? await itemLab(c, acao, a) : acao.modulo === 'processo_eletronico' ? await itemPE(c, acao, a, ref, membros) : await itemQuadro(c, acao.modulo, a, ref, membros));
        } catch (e) {
            if (!(e instanceof L.InvalidoAcao || e instanceof AvisoFerramenta)) throw e;
            if (a.registros.length === 1) throw e;
            itens.push({ ...item(ref, ref, ''), situacao: 'invalido', erro: e.message });
        }
    }
    if (!itens.some((x) => x.situacao === 'pendente')) throw new L.InvalidoAcao(`Nenhum dos registros pode receber "${acao.nome}": ${itens.map((x) => `${x.rotulo}: ${x.erro}`).join('; ')}`);
    return {
        id: randomBytes(6).toString('hex'), acao: acao.id, nome: acao.nome, modulo: acao.modulo, irreversivel: acao.irreversivel, reversivel: acao.reversivel,
        situacao: 'pendente', itens, criada_em: new Date().toISOString(),
    };
}

// ---------------------------------------------------------------- execução

/** Executa os itens pendentes, um a um, pela function da tela. Devolve a proposta atualizada. */
export async function executarProposta(c: CtxFerramentas, p: Proposta): Promise<Proposta> {
    const cc = comNome(c);
    const itens: ItemProposta[] = [];
    for (const it of p.itens) {
        if (it.situacao !== 'pendente' || !it.chamada) { itens.push(it); continue; }
        try {
            const r = await chamar(cc, it.chamada);
            const desfazer = p.acao === 'pe_minuta' && r?.id
                ? { fn: 'secretariaDocumento' as Fn, data: { action: 'excluirMinuta', processoId: it.registro, docId: String(r.id) } }
                : it.desfazer;
            itens.push({ ...it, situacao: 'feito', feito_em: new Date().toISOString(), desfazer: p.reversivel ? desfazer : null });
        } catch (e) {
            if (!(e instanceof AvisoFerramenta)) throw e;
            itens.push({ ...it, situacao: 'erro', erro: e.message });
        }
    }
    const feitos = itens.filter((x) => x.situacao === 'feito').length;
    const tentados = itens.filter((x) => x.situacao === 'feito' || x.situacao === 'erro').length;
    return { ...p, itens, situacao: feitos === tentados && feitos ? 'executada' : feitos ? 'parcial' : 'erro', executada_em: new Date().toISOString() };
}

/** Desfaz os itens feitos há menos de 24 horas (todos ou um). */
export async function desfazerProposta(c: CtxFerramentas, p: Proposta, so: number | null): Promise<{ proposta: Proposta; feitos: number; erros: string[] }> {
    const cc = comNome(c);
    const agora = Date.now();
    const erros: string[] = [];
    let feitos = 0;
    const itens: ItemProposta[] = [];
    for (let i = 0; i < p.itens.length; i++) {
        const it = p.itens[i];
        if ((so !== null && so !== i) || it.situacao !== 'feito' || !it.desfazer || !L.podeDesfazer(it.feito_em, agora)) { itens.push(it); continue; }
        try {
            await chamar(cc, it.desfazer);
            itens.push({ ...it, situacao: 'desfeito' });
            feitos++;
        } catch (e) {
            if (!(e instanceof AvisoFerramenta)) throw e;
            erros.push(`${it.rotulo}: ${e.message}`);
            itens.push(it);
        }
    }
    return { proposta: { ...p, itens }, feitos, erros };
}

/** Resumo da proposta para o redator (o que foi preparado ou feito). */
export function resumoProposta(p: Proposta): string {
    const ok = p.itens.filter((x) => x.situacao !== 'invalido');
    const estado = p.situacao === 'pendente' ? 'PREPARADA, aguardando a aprovação da pessoa no cartão abaixo da resposta' : p.situacao === 'executada' ? 'FEITA automaticamente' : `situação: ${p.situacao}`;
    return `${p.nome} (${estado}) em ${ok.length} registro(s): ${ok.slice(0, 10).map((x) => `${x.rotulo} — ${x.mudancas.map((m) => `${m.campo}: ${m.antes || '(vazio)'} → ${m.depois}`).join('; ')}`).join(' | ')}${p.itens.length > ok.length ? `. ${p.itens.length - ok.length} registro(s) ficaram de fora: ${p.itens.filter((x) => x.situacao === 'invalido').map((x) => `${x.rotulo} (${x.erro})`).join('; ')}` : ''}`;
}