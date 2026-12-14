// Revisar e enxugar a personalização do Laboratório (agentes, skills, pipelines e perfis do órgão).
// Tudo aqui é sem IA e sem efeito: recebe o `perso` da tela e devolve um novo; só vale depois de Salvar.

export const MAX_INSTRUCOES_SKILL = 8000;
export const MAX_REFERENCIAS = 3;

const PALAVRAS_VAZIAS = new Set('a o as os de da do das dos e em no na nos nas um uma para por com sem que se ao aos ou como mais the of and to'.split(' '));

/** Palavras de nome + descrição, sem acento, sem palavras vazias. */
export function palavras(item) {
    return new Set(String(`${item?.nome || ''} ${item?.descricao || ''}`)
        .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
        .split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !PALAVRAS_VAZIAS.has(w)));
}

/** Semelhança de Jaccard entre as palavras de dois itens (0 a 1). */
export function semelhanca(a, b) {
    const pa = palavras(a); const pb = palavras(b);
    if (!pa.size || !pb.size) return 0;
    let comuns = 0;
    for (const w of pa) if (pb.has(w)) comuns += 1;
    return comuns / (pa.size + pb.size - comuns);
}

/** Pares de skills ativas parecidas (nome e "quando usar"), da mais parecida para a menos. */
export function skillsParecidas(skills, limiar = 0.35) {
    const ativas = (skills || []).filter((s) => s.ativo);
    const pares = [];
    for (let i = 0; i < ativas.length; i += 1) {
        for (let j = i + 1; j < ativas.length; j += 1) {
            const v = semelhanca(ativas[i], ativas[j]);
            if (v >= limiar) pares.push({ a: ativas[i].id, b: ativas[j].id, semelhanca: Math.round(v * 100) / 100 });
        }
    }
    return pares.sort((x, y) => y.semelhanca - x.semelhanca);
}

/** Onde cada item é usado por outro item (agentes → skills; pipelines → agentes e skill; perfis → tudo). */
export function referenciasDe(perso) {
    const ref = {};
    const marca = (id, por) => { if (id) (ref[id] ||= []).push(por); };
    for (const a of perso?.agentes || []) for (const s of a.skills || []) marca(s, `agente ${a.nome}`);
    for (const p of perso?.pipelines || []) {
        marca(p.skill, `pipeline ${p.nome}`);
        for (const passo of p.passos || []) marca(passo.agente, `pipeline ${p.nome}`);
    }
    for (const f of perso?.perfis || []) for (const id of [...(f.agentes || []), ...(f.skills || []), ...(f.pipelines || [])]) marca(id, `perfil ${f.nome}`);
    for (const k of Object.keys(ref)) ref[k] = [...new Set(ref[k])];
    return ref;
}

/**
 * Linhas da revisão: um item por agente, skill e pipeline, com o uso medido (labPersoUso) e a sugestão.
 * `sugestao`: 'longa' (skill acima do limite de instruções: condensar antes de Salvar), 'sem_uso' (ativo e nunca usado), 'nota_baixa' (média do crítico abaixo de 6), 'desligado' ou null.
 */
export function revisao(perso, uso = {}) {
    const ref = referenciasDe(perso);
    const linhas = [];
    const tipos = [['agente', perso?.agentes], ['skill', perso?.skills], ['pipeline', perso?.pipelines]];
    for (const [tipo, lista] of tipos) {
        for (const x of lista || []) {
            const u = uso?.[x.id] || {};
            const usos = Number(u.usos) || 0;
            const criticas = Number(u.criticas) || 0;
            const nota = criticas ? Math.round(((Number(u.nota_soma) || 0) / criticas) * 10) / 10 : null;
            const longa = tipo === 'skill' && String(x.instrucoes || '').length > MAX_INSTRUCOES_SKILL;
            const sugestao = longa ? 'longa' : !x.ativo ? 'desligado' : !usos ? 'sem_uso' : nota !== null && nota < 6 ? 'nota_baixa' : null;
            linhas.push({ tipo, id: x.id, nome: x.nome, ativo: !!x.ativo, usos, nota, util: Number(u.util) || 0, nao_util: Number(u.nao_util) || 0, usado_por: ref[x.id] || [], sugestao });
        }
    }
    return linhas;
}

/** Liga ou desliga um item (agente, skill ou pipeline) sem apagar. */
export function alternar(perso, tipo, id, ativo) {
    const campo = { agente: 'agentes', skill: 'skills', pipeline: 'pipelines' }[tipo];
    if (!campo) return perso;
    return { ...perso, [campo]: perso[campo].map((x) => (x.id === id ? { ...x, ativo } : x)) };
}

const unicos = (l) => [...new Set(l.filter(Boolean))];

/**
 * Junta skills em uma nova: instruções por seção (uma por skill de origem), checagem e referências somadas
 * (referências até 3), e toda menção às originais (agentes, pipelines, perfis) passa a apontar para a nova.
 * As originais ficam desligadas, não apagadas. Devolve `{ perso, skill, excede }`; `excede` avisa que as
 * instruções passam do limite e devem ser condensadas ("Melhorar com IA") antes de Salvar.
 */
export function juntarSkills(perso, ids, { id, nome, descricao } = {}) {
    const origens = (perso?.skills || []).filter((s) => ids.includes(s.id));
    if (origens.length < 2) throw new Error('Escolha ao menos duas skills para juntar.');
    const existentes = new Set(perso.skills.map((s) => s.id));
    let novoId = id || `${origens[0].id}-unida`;
    for (let n = 2; existentes.has(novoId); n += 1) novoId = `${origens[0].id}-unida-${n}`;
    const instrucoes = origens.map((s) => `## ${s.nome}\n\n${String(s.instrucoes || '').trim()}`).join('\n\n');
    const modelos = origens.filter((s) => String(s.modelo_saida || '').trim());
    const chaves = new Set();
    const checagem = origens.flatMap((s) => s.checagem || []).filter((r) => {
        const k = JSON.stringify(r);
        if (chaves.has(k)) return false;
        chaves.add(k);
        return true;
    });
    const skill = {
        id: novoId,
        nome: String(nome || origens.map((s) => s.nome).join(' + ')).slice(0, 60),
        descricao: String(descricao || origens.map((s) => s.descricao).filter(Boolean).join(' / ')).slice(0, 300),
        instrucoes,
        modelo_saida: modelos.length === 1 ? modelos[0].modelo_saida : modelos.map((s) => `## ${s.nome}\n\n${s.modelo_saida.trim()}`).join('\n\n'),
        referencias: unicos(origens.flatMap((s) => s.referencias || [])).slice(0, MAX_REFERENCIAS),
        ativo: true,
        checagem,
    };
    const troca = (l) => unicos((l || []).map((x) => (ids.includes(x) ? novoId : x)));
    const novo = {
        ...perso,
        skills: [...perso.skills.map((s) => (ids.includes(s.id) ? { ...s, ativo: false } : s)), skill],
        agentes: perso.agentes.map((a) => ({ ...a, skills: troca(a.skills) })),
        pipelines: perso.pipelines.map((p) => (ids.includes(p.skill) ? { ...p, skill: novoId } : p)),
        perfis: perso.perfis.map((f) => ({ ...f, skills: troca(f.skills) })),
    };
    return { perso: novo, skill, excede: instrucoes.length > MAX_INSTRUCOES_SKILL };
}
