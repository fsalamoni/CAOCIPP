// ============================================================================
// Formulário de autuação por tipo de processo, lado da tela: tipos de campo,
// o que falta preencher e como mostrar os valores. Quem valida de verdade é o
// servidor (functions-v2/src/shared/camposProcesso.ts); isto só orienta quem
// preenche. Testado em src/lib/camposProcesso.test.js.
// ============================================================================

export const TIPOS_CAMPO = [
    ['texto', 'Texto curto'],
    ['texto_longo', 'Texto longo'],
    ['numero', 'Número'],
    ['data', 'Data'],
    ['lista', 'Lista (escolhe uma)'],
    ['multipla', 'Lista (marca várias)'],
    ['sim_nao', 'Sim ou não'],
    ['registro', 'Registro de outro módulo'],
];
/** Módulos do órgão que entram nos processos (espelho de shared/modulos.ts). */
export const MODULOS = [['consultas', 'Consultas'], ['expedientes', 'Expedientes'], ['parcerias', 'Parcerias'], ['juri', 'Júri'], ['paginas', 'Páginas próprias']];
export const ROTULO_MODULO = Object.fromEntries(MODULOS);
/** Integrações que valem: ligadas pelo admin e com o módulo ativo no órgão. */
/** De onde um processo pode nascer: outro processo ('pe') ou registro de outro módulo (espelho de textoOrigem no servidor). */
export const ORIGENS_REF = [['pe', 'Outro processo eletrônico'], ...MODULOS];
export const ROTULO_REF = { pe: 'Processo', consultas: 'Consulta', expedientes: 'Expediente', parcerias: 'Parceria', juri: 'Júri', paginas: 'Registro' };
// Aba do órgão onde cada módulo mostra seus registros (página própria: a lista do tipo, `clist:<id>`).
export const ABA_DO_MODULO = { consultas: 'processes', expedientes: 'expedientes', parcerias: 'parcerias', juri: 'jurimetria', paginas: 'clist' };
export const abaDoRegistro = (r) => (r?.modulo === 'paginas' ? (r.pagina ? `clist:${r.pagina}` : '') : ABA_DO_MODULO[r?.modulo] || '');

/** Registros de outros módulos citados no processo (origem, campos da autuação, ações do rito), sem repetir. */
export function registrosLigados(p, informacoes = []) {
    const out = new Map();
    const juntar = (ref, de) => {
        if (!ref?.id || !ABA_DO_MODULO[ref.modulo]) return;
        const k = `${ref.modulo}:${ref.id}`;
        const atual = out.get(k);
        if (atual) {
            if (!atual.de.includes(de)) atual.de.push(de);
            // Restrito em qualquer citação vale para todas; título que faltava vem da outra.
            if (ref.restrito) atual.restrito = true;
            if (!atual.titulo && ref.titulo) atual.titulo = ref.titulo;
            return;
        }
        out.set(k, { ...ref, de: [de] });
    };
    juntar(p.origem?.ref, 'origem');
    juntar(p.registro_criado, 'Criado na autuação');
    for (const c of p.campos || []) juntar(c.ref, c.rotulo);
    for (const i of informacoes) [i.ref, ...(i.refs || [])].forEach((r) => juntar(r, `${i.rotulo} (${i.fase_nome})`));
    return [...out.values()];
}

/**
 * Painéis que o rito conduz (fase que move o cartão ou ação que leva dado)
 * sem registro deles ligado ao processo: o andamento não chega lá. Páginas
 * próprias contam pela página. [{ modulo, pagina? }].
 */
export function paineisSemRegistro(p, informacoes = []) {
    const usados = new Map();
    const usar = (s) => s?.modulo && (s.modulo !== 'paginas' || s.pagina) && usados.set(`${s.modulo}:${s.pagina || ''}`, { modulo: s.modulo, ...(s.pagina ? { pagina: s.pagina } : {}) });
    for (const f of p?.fases || []) {
        usar(f.situacao_registro);
        (f.acoes_regras || []).forEach((r) => usar(r?.ao_registro));
    }
    const lista = registrosLigados(p, informacoes);
    const vinculos = (p?.vinculos || []).map(String);
    return [...usados.values()].filter((u) => (u.modulo === 'paginas'
        ? !lista.some((r) => r.modulo === 'paginas' && (!r.pagina || r.pagina === u.pagina)) && !vinculos.some((v) => v.startsWith('paginas:'))
        : !lista.some((r) => r.modulo === u.modulo) && !vinculos.some((v) => v.startsWith(`${u.modulo}:`))));
}

/** Campos 'registro' do tipo que vêm do mesmo módulo da origem, já preenchidos com ela. */
export function camposDaOrigem(form, ref) {
    if (!ref || ref.modulo === 'pe') return {};
    // A origem preenche os campos de registro do mesmo módulo e, com eles, os dados importados.
    return (form?.campos || []).filter((c) => c.tipo === 'registro' && c.modulo === ref.modulo)
        .reduce((out, c) => importarDados(form, out, c.id, { id: ref.id, numero: ref.numero, titulo: ref.titulo || '', ...(ref.restrito ? { restrito: true } : ref.dados ? { dados: ref.dados } : {}) }), {});
}

/** Dados do registro que um campo próprio pode receber (espelho de DADOS_REGISTRO em shared/modulos.ts): [id, rótulo, tipo]. */
export const DADOS_REGISTRO = {
    consultas: [['consulente', 'Consulente', 'texto'], ['local', 'Local dos fatos', 'texto'], ['materia', 'Matéria', 'texto'], ['entrada', 'Data de entrada', 'data']],
    expedientes: [['origem', 'Origem', 'texto'], ['sistema', 'Sistema', 'texto'], ['objeto', 'Objeto', 'texto'], ['entrada', 'Data de entrada', 'data']],
    parcerias: [['tipo', 'Tipo de parceria', 'texto'], ['objeto', 'Objeto', 'texto'], ['partes', 'Partes', 'texto'], ['assinatura', 'Data da assinatura', 'data'], ['termo_final', 'Termo final', 'data']],
    juri: [['comarca', 'Comarca', 'texto'], ['data_juri', 'Data do júri', 'data']],
    paginas: [],
};
/** Campo que recebe dado deste tipo: data só em data; texto em texto livre ou longo. */
export const aceitaDado = (c, tipoDado) => (tipoDado === 'data' ? c.tipo === 'data' : c.tipo === 'texto_longo' || (c.tipo === 'texto' && !c.formato));
/** Opções de "Preencher com dado de" para o campo `c`: [`de|dado`, rótulo]. */
export const opcoesImportar = (campos, c) => (campos || [])
    .filter((d) => d.tipo === 'registro' && DADOS_REGISTRO[d.modulo])
    .flatMap((d) => DADOS_REGISTRO[d.modulo].filter(([, , t]) => aceitaDado(c, t)).map(([k, rot]) => [`${d.id}|${k}`, `${d.rotulo?.trim() || 'Registro'}: ${rot}`]));

/**
 * Registro escolhido no campo `cid`: grava a escolha e pré-preenche os campos
 * que importam dados dele. Substitui só o que está vazio ou ainda é o que veio
 * do registro anterior (o que a pessoa digitou fica). Registro restrito não traz dados.
 */
export function importarDados(form, campos, cid, registro) {
    const antes = (campos?.[cid] && typeof campos[cid] === 'object' && campos[cid].dados) || {};
    const out = { ...(campos || {}), [cid]: registro };
    for (const c of form?.campos || []) {
        if (c.importar?.de !== cid) continue;
        // Cabe no campo: texto curto vai até 200 (o servidor cortaria sem avisar).
        const cabe = (v) => (c.tipo === 'texto' ? String(v ?? '').slice(0, 200) : v ?? '');
        const atual = out[c.id];
        if (vazio(atual) || atual === cabe(antes[c.importar.dado])) out[c.id] = cabe(registro?.dados?.[c.importar.dado]);
    }
    return out;
}
export const integracoesLigadas =(estado) => Object.fromEntries(MODULOS.map(([m]) => [m, estado?.integracoes?.[m] === true && estado?.modulos_ativos?.[m] === true]));
/** Formatos por tipo (o primeiro é o livre). */
export const FORMATOS = {
    texto: [['', 'Livre'], ['email', 'E-mail'], ['telefone', 'Telefone'], ['cpf_cnpj', 'CPF ou CNPJ'], ['link', 'Endereço da internet']],
    numero: [['', 'Número'], ['moeda', 'Valor em reais']],
};
export const COM_OPCOES = ['lista', 'multipla'];
/** Campos que podem decidir se outro aparece. */
export const CONDICIONANTES = ['lista', 'multipla', 'sim_nao'];
export const USOS_CAMPO = [['opcional', 'Opcional'], ['obrigatorio', 'Obrigatório'], ['oculto', 'Não usar']];
/** Sigilo, urgência e unidade são escolhas: aparecem ou valem o que o tipo define. */
export const USOS_ESCOLHA = [['opcional', 'Quem autua escolhe'], ['oculto', 'Fixo pelo tipo']];
export const MAX_CAMPOS = 40;

/** Campos padrão do "Novo processo", na ordem da tela (espelho de PADROES no servidor). */
export const PADROES = [
    { id: 'assunto', rotulo: 'Assunto', escolha: false, oculto: 'O processo se chama pelo nome do tipo.' },
    { id: 'descricao', rotulo: 'Descrição', escolha: false },
    { id: 'origem', rotulo: 'Origem', escolha: false },
    { id: 'unidade', rotulo: 'Unidade', escolha: true, oculto: 'Autua pela unidade sugerida no tipo (ou a de quem autua).' },
    { id: 'sigilo', rotulo: 'Sigilo', escolha: true, oculto: 'Vale o sigilo padrão do tipo.' },
    { id: 'urgencia', rotulo: 'Tramitação urgente', escolha: true, oculto: 'Urgente só se o tipo for urgente.' },
    { id: 'partes', rotulo: 'Partes e interessados', escolha: false },
];
export const POLOS = [['requerente', 'Requerente'], ['requerido', 'Requerido'], ['interessado', 'Interessado'], ['terceiro', 'Terceiro']];

export const formularioPadrao = () => ({
    assunto: 'obrigatorio', descricao: 'opcional', partes: 'opcional', origem: 'opcional', sigilo: 'opcional', urgencia: 'opcional', unidade: 'opcional',
    rotulos: {}, ajudas: {}, polos: POLOS.map(([id]) => id), nomes_polos: {}, campos: [],
});

/** Nome do polo no processo (o do tipo, gravado na autuação); sem nome próprio, `padrao`. */
export const nomePolo = (nomes, polo, padrao = polo) => (nomes && typeof nomes[polo] === 'string' && nomes[polo]) || padrao;

/** Formulário do tipo, com os padrões para o que faltar. */
export function formularioDe(tipo) {
    const f = tipo?.formulario || {};
    const p = formularioPadrao();
    return { ...p, ...f, rotulos: f.rotulos || {}, ajudas: f.ajudas || {}, polos: f.polos?.length ? f.polos : p.polos, nomes_polos: f.nomes_polos || {}, campos: Array.isArray(f.campos) ? f.campos : [] };
}

/** Nome do campo padrão neste formulário. */
export const rotuloDe = (form, id) => String(form.rotulos?.[id] || '').trim() || PADROES.find((x) => x.id === id)?.rotulo || id;

export const novoCampo = () => ({
    id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    rotulo: '', tipo: 'texto', obrigatorio: false, ajuda: '', opcoes: [], visivel_partes: false,
});

/**
 * Campos de outro tipo para acrescentar a este: id novo (um valor gravado de
 * mesmo id não casa por engano), condição remapeada (sai se o campo de que
 * dependia não veio) e "exigir em" só com as fases do rito deste tipo.
 */
export function copiarCampos(campos, faseIds = [], cabem = MAX_CAMPOS) {
    const lista = (campos || []).slice(0, Math.max(0, cabem));
    const mapa = new Map(lista.map((c) => [c.id, novoCampo().id + Math.random().toString(36).slice(2, 4)]));
    return lista.map((c) => {
        const { condicao, exigir_em: ex, importar, ...resto } = c;
        const alvo = condicao && mapa.get(condicao.campo_id);
        const de = importar && mapa.get(importar.de);
        const exigir = (ex || []).filter((f) => faseIds.includes(f));
        return {
            ...resto, id: mapa.get(c.id), opcoes: [...(c.opcoes || [])],
            ...(alvo ? { condicao: { ...condicao, campo_id: alvo } } : {}),
            ...(de ? { importar: { ...importar, de } } : {}),
            ...(exigir.length ? { exigir_em: exigir } : {}),
        };
    });
}

/**
 * Formulário para corrigir dados já gravados (espelho do servidor): obrigatório
 * que o processo nunca teve e que apareceria não trava; o que só estava oculto
 * pela condição segue cobrado; descrição que ficou obrigatória depois não trava.
 */
export function formParaCorrecao(form, antes = [], descricaoAntes) {
    const tinha = new Set(antes.map((a) => a.id));
    const valores = new Map(antes.map((a) => [a.id, a.valor]));
    const aparecia = (c) => !c.condicao || atendeCondicao(valores.get(c.condicao.campo_id), c.condicao);
    return {
        ...form,
        ...(form.descricao === 'obrigatorio' && descricaoAntes !== undefined && !String(descricaoAntes).trim() ? { descricao: 'opcional' } : {}),
        campos: form.campos.map((c) => (c.obrigatorio && !tinha.has(c.id) && aparecia(c) ? { ...c, obrigatorio: false } : c)),
    };
}

const vazio = (v) => v === undefined || v === null || (Array.isArray(v) ? !v.length : String(v).trim() === '');
const numeroValido = (v) => /^-?\d+(\.\d+)?$/.test(String(v).trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
const digitos = (s) => String(s).replace(/\D/g, '');
// Letra (CNPJ alfanumérico) vale o código ASCII menos 48, como o dígito.
const dv = (d, pesos) => { const r = pesos.reduce((t, p, i) => t + (d.charCodeAt(i) - 48) * p, 0) % 11; return r < 2 ? 0 : 11 - r; };
/** CPF ou CNPJ (também o alfanumérico) com dígitos verificadores certos (espelho do servidor). */
export function cpfCnpjValido(s) {
    const d = String(s).toUpperCase().replace(/[\s./-]/g, '');
    if (/^(.)\1+$/.test(d)) return false;
    if (/^\d{11}$/.test(d)) return dv(d, [10, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[9]) && dv(d, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[10]);
    if (/^[0-9A-Z]{12}\d{2}$/.test(d)) return dv(d, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[12]) && dv(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[13]);
    return false;
}
/** Endereço da internet só http ou https; sem esquema, vale https (espelho de linkValido no servidor). */
export function linkValido(s) {
    let u = null;
    try { u = new URL(/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s) ? s : `https://${s}`); } catch { u = null; }
    return !!u && ['http:', 'https:'].includes(u.protocol) && u.hostname.includes('.') && u.href.length <= 500;
}
/** O que há de errado no valor pelo formato (null = serve). */
export function erroDeFormato(c, v) {
    const s = String(v ?? '').trim();
    if (!s) return null;
    if (c.tipo === 'numero') return numeroValido(s) ? null : `"${c.rotulo}" precisa ser um número`;
    if (c.tipo !== 'texto') return null;
    if (c.formato === 'email' && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) || s.length > 120)) return `"${c.rotulo}" precisa ser um e-mail válido`;
    if (c.formato === 'telefone' && (!/^[\d\s()+.-]+$/.test(s) || s.length > 40 || digitos(s).length < 10 || digitos(s).length > 13)) return `"${c.rotulo}" precisa ser um telefone com DDD`;
    if (c.formato === 'cpf_cnpj' && !cpfCnpjValido(s)) return `"${c.rotulo}" precisa ser um CPF ou CNPJ válido`;
    if (c.formato === 'link' && !linkValido(s)) return `"${c.rotulo}" precisa ser um endereço da internet`;
    return null;
}

/**
 * O valor atende a condição? Na tela, sim ou não vem como 'sim'/'nao';
 * gravado, como true/false. Múltipla: a opção está entre as marcadas.
 */
export function atendeCondicao(v, cond) {
    if (Array.isArray(v)) return v.includes(String(cond.valor));
    if (typeof cond.valor === 'boolean') return v === cond.valor || v === (cond.valor ? 'sim' : 'nao');
    return v === cond.valor;
}
/** Ids dos campos que aparecem com estes valores (condição em cadeia: o campo de que depende também precisa aparecer). */
export function visiveis(campos, valores) {
    const out = new Set();
    for (const c of campos || []) {
        if (!c.condicao || (out.has(c.condicao.campo_id) && atendeCondicao(valores?.[c.condicao.campo_id], c.condicao))) out.add(c.id);
    }
    return out;
}
/** Texto curto da condição, para o editor e a prévia. */
export function textoCondicao(campos, c) {
    const alvo = (campos || []).find((d) => d.id === c.condicao?.campo_id);
    if (!alvo) return '';
    const v = typeof c.condicao.valor === 'boolean' ? (c.condicao.valor ? 'Sim' : 'Não') : c.condicao.valor;
    return alvo.tipo === 'multipla' ? `quando "${alvo.rotulo}" incluir ${v}` : `quando "${alvo.rotulo}" for ${v}`;
}

/** O que impede de autuar: lista de frases (vazia = pode). `f` = { assunto, descricao, origem, partes, campos: {id: valor} }. */
export function faltando(form, f) {
    const out = [];
    if (form.assunto === 'obrigatorio' && vazio(f.assunto)) out.push(`Preencha "${rotuloDe(form, 'assunto')}"`);
    if (form.descricao === 'obrigatorio' && vazio(f.descricao)) out.push(`Preencha "${rotuloDe(form, 'descricao')}"`);
    if (form.origem === 'obrigatorio' && !f.origem?.ref && vazio(f.origem?.tipo) && vazio(f.origem?.descricao)) out.push(`Informe "${rotuloDe(form, 'origem')}"`);
    if (form.partes === 'obrigatorio' && !(f.partes || []).some((p) => !vazio(p.nome) && !p.retirada)) out.push(`Informe ao menos um item em "${rotuloDe(form, 'partes')}"`);
    const aparecem = visiveis(form.campos, f.campos);
    for (const c of form.campos) {
        if (!aparecem.has(c.id)) continue;
        const v = f.campos?.[c.id];
        if (vazio(v)) { if (c.obrigatorio && !c.exigir_em?.length) out.push(`Preencha "${c.rotulo}"`); continue; }
        const erro = erroDeFormato(c, v);
        if (erro) out.push(erro);
    }
    return out;
}

/** Problemas na configuração do formulário (vazia = pode salvar). */
/** Problemas na configuração do formulário (vazia = pode salvar). `faseIds`: as do rito do tipo, para "Exigir para sair das fases". */
export function problemasFormulario(form, faseIds = null) {
    const out = [];
    const nomes = new Set();
    // Nomes dos campos padrão: só no formulário do tipo (o da ação do rito não tem campos padrão).
    const reservados = 'assunto' in form ? [...Object.values(form.rotulos || {}).map((s) => String(s).trim().toLowerCase()).filter(Boolean), 'assunto', 'descrição', 'descricao', 'partes'] : [];
    if (form.assunto === 'oculto' && form.descricao === 'oculto' && form.partes === 'oculto' && !form.campos.length) {
        out.push('O formulário ficaria sem nada para identificar o processo: use ao menos o assunto, a descrição, as partes ou um campo próprio');
    }
    if (form.polos && !form.polos.length) out.push('Escolha ao menos um polo para as partes');
    if (form.polos) {
        const nomes = form.polos.map((p) => String(nomePolo(form.nomes_polos, p)).trim().toLowerCase());
        const rep = nomes.find((n, i) => nomes.indexOf(n) !== i);
        if (rep) out.push(`Dois polos com o mesmo nome ("${rep}"): dê nomes diferentes`);
    }
    form.campos.forEach((c, i) => {
        const nome = String(c.rotulo || '').trim().toLowerCase();
        if (!nome) out.push(`Dê um nome ao campo ${i + 1}`);
        else if (nomes.has(nome)) out.push(`Há dois campos chamados "${c.rotulo.trim()}"`);
        else if (reservados.includes(nome)) out.push(`"${c.rotulo.trim()}" já é um campo padrão do processo`);
        nomes.add(nome);
        const nomeC = c.rotulo?.trim() || `Campo ${i + 1}`;
        const opcoes = (c.opcoes || []).map((o) => o.trim()).filter(Boolean);
        if (COM_OPCOES.includes(c.tipo) && new Set(opcoes).size < 2) out.push(`"${nomeC}": informe ao menos duas opções`);
        if (c.tipo === 'registro' && !ROTULO_MODULO[c.modulo]) out.push(`"${nomeC}": escolha de que módulo vem o registro`);
        if (c.importar) {
            const fonte = form.campos.find((d) => d.id === c.importar.de && d.tipo === 'registro');
            const t = fonte && (DADOS_REGISTRO[fonte.modulo] || []).find(([k]) => k === c.importar.dado)?.[2];
            if (!t) out.push(`"${nomeC}": o registro de onde vem o dado mudou ou saiu; escolha o dado de novo`);
            else if (!aceitaDado(c, t)) out.push(`"${nomeC}" não combina com o dado escolhido`);
        }
        if (faseIds && c.exigir_em?.length && !c.exigir_em.some((f) => faseIds.includes(f))) {
            out.push(`"${nomeC}": as fases marcadas para exigir o campo não existem no rito deste tipo`);
        }
        if (c.condicao) {
            const alvo = form.campos.slice(0, i).find((d) => d.id === c.condicao.campo_id);
            const opcoesAlvo = (alvo?.opcoes || []).map((o) => o.trim());
            if (!alvo || !CONDICIONANTES.includes(alvo.tipo)) out.push(`"${nomeC}" só pode depender de um campo de lista ou de sim ou não que venha antes dele`);
            else if (alvo.tipo === 'sim_nao' ? typeof c.condicao.valor !== 'boolean' : !opcoesAlvo.includes(c.condicao.valor)) out.push(`Escolha quando "${nomeC}" aparece`);
        }
    });
    return out;
}

/**
 * O valor da tela como o servidor gravaria (null = vazio ou inválido): para a
 * prévia mostrar o que as partes veriam. Espelho de valorDe no servidor.
 */
export function valorComoGravado(c, v) {
    if (vazio(v)) return null;
    // Registro: o processo guarda o número (as partes veem só ele).
    if (c.tipo === 'registro') return v?.id ? String(v.numero || '') || null : null;
    const opcoes = c.opcoes || [];
    if (c.tipo === 'multipla') {
        const l = [...new Set((Array.isArray(v) ? v : [v]).map(String))];
        return l.every((x) => opcoes.includes(x)) ? opcoes.filter((x) => l.includes(x)) : null;
    }
    if (c.tipo === 'sim_nao') return v === 'sim' || v === true ? true : v === 'nao' || v === false ? false : null;
    if (Array.isArray(v)) return null;
    const s = String(v).trim();
    if (c.tipo === 'lista') return opcoes.includes(s) ? s : null;
    if (c.tipo === 'data') return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
    if (erroDeFormato(c, s)) return null;
    if (c.tipo === 'numero') {
        const n = Number(s.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
        return c.formato === 'moeda' ? Math.round(n * 100) / 100 : n;
    }
    if (c.tipo !== 'texto') return s;
    if (c.formato === 'email') return s.toLowerCase();
    if (c.formato === 'link') return new URL(/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s) ? s : `https://${s}`).href;
    if (c.formato === 'cpf_cnpj') {
        const d = s.toUpperCase().replace(/[\s./-]/g, '');
        return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
    }
    return s;
}

/** Chave de variável de modelo para um rótulo (espelho de sem() em importarModelo.ts). */
export const chaveCampo = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

/**
 * Valores do processo para os modelos, além dos fixos. Só entra o que as
 * partes podem ver (a minuta juntada vai aos autos que elas leem): campo ou
 * informação marcada para as partes, registro só pelo número e só se não
 * estiver restrito hoje, e partes por polo. A origem é dado interno e não
 * entra. Precedência: polos > campos do tipo > informações (a mais recente ganha).
 */
export function variaveisDoProcesso(p, informacoes = []) {
    const out = {};
    const por = (k, v) => { if (k && !vazio(v)) out[k] = String(v); };
    [...informacoes].filter((i) => i.visivel_partes === true && !i.restrito).sort((a, b) => (a.seq || 0) - (b.seq || 0))
        .forEach((i) => por(chaveCampo(i.rotulo), i.valor_texto));
    for (const c of p?.campos || []) {
        if (c.visivel_partes !== true || vazio(c.valor) || (c.tipo === 'registro' && c.ref?.restrito)) continue;
        por(chaveCampo(c.rotulo), c.tipo === 'registro' ? String(c.valor) : valorTexto(c));
    }
    for (const [polo] of POLOS) por(`partes_${polo}`, (p?.partes || []).filter((x) => !x.retirada && x.polo === polo).map((x) => x.nome).join('; '));
    return out;
}

/**
 * Todos os valores que um modelo recebe de um processo: os fixos (número, assunto, partes, unidade, data…) e os
 * campos e informações de `variaveisDoProcesso`. O fixo ganha de campo com a mesma chave. `estado` é o do
 * Processo Eletrônico; `nomeUnidade` resolve o nome da unidade atual.
 */
export function valoresDoProcesso(p, informacoes, estado, nomeUnidade, agora = new Date()) {
    const fixos = {
        numero: p.numero, assunto: p.assunto, tipo_processo: p.tipo_nome || '', unidade: nomeUnidade(p.unidade_atual), fase: p.fase_nome,
        partes: (p.partes || []).filter((x) => !x.retirada).map((x) => `${x.nome} (${nomePolo(p.nomes_polos, x.polo)})`).join('; '), orgao: estado.orgao || '',
        usuario: (estado.membros || []).find((m) => m.uid === estado.uid)?.nome || '',
        data: agora.toLocaleDateString('pt-BR'), data_extenso: agora.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }),
    };
    // Fixos primeiro: o servidor corta por ordem e o fixo ganha de campo com a mesma chave.
    return { ...fixos, ...Object.fromEntries(Object.entries(variaveisDoProcesso(p, informacoes)).filter(([k]) => !(k in fixos))) };
}

/** Valor gravado, como texto para mostrar. */
export function valorTexto(c) {
    if (c.tipo === 'registro' && c.ref?.titulo) return `${c.valor} (${c.ref.titulo})`;
    if (Array.isArray(c.valor)) return c.valor.join(', ');
    if (c.tipo === 'sim_nao') return c.valor ? 'Sim' : 'Não';
    if (c.tipo === 'data') return String(c.valor).split('-').reverse().join('/');
    if (c.tipo === 'numero' && c.formato === 'moeda') return `R$ ${Number(c.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (c.tipo === 'numero') return Number(c.valor).toLocaleString('pt-BR', { maximumFractionDigits: 10 });
    return String(c.valor);
}

/**
 * Campos gravados no processo → valores do formulário ({ id: valor }), para
 * editar. Com `form` (o do tipo hoje), o campo que virou lista de uma ou de
 * várias opções recebe o valor no jeito novo (só as opções que existem).
 */
export function valoresDe(campos, form = null) {
    const defs = new Map((form?.campos || []).map((d) => [d.id, d]));
    return Object.fromEntries((campos || []).map((c) => {
        const d = defs.get(c.id);
        if (d?.tipo === 'multipla' && !Array.isArray(c.valor)) return [c.id, (d.opcoes || []).filter((o) => o === String(c.valor))];
        if (c.tipo === 'registro' && d && d.tipo !== 'registro') return [c.id, String(c.valor ?? '')];
        if (c.tipo === 'registro') return [c.id, c.ref ? { id: c.ref.id, numero: c.ref.numero, titulo: c.ref.titulo || '' } : ''];
        if (d && d.tipo !== 'multipla' && Array.isArray(c.valor)) return [c.id, c.valor.find((o) => (d.opcoes || []).includes(o)) || ''];
        return [c.id, Array.isArray(c.valor) ? c.valor : c.tipo === 'sim_nao' ? (c.valor ? 'sim' : 'nao') : c.tipo === 'numero' ? String(c.valor).replace('.', ',') : String(c.valor)];
    }));
}

/**
 * Campos que o tipo exige para sair da fase atual e o processo ainda não tem
 * (espelho de camposFaltando no servidor). Com `form` (o do tipo hoje), só
 * conta o que o tipo ainda pede, com o nome e a condição de agora.
 */
export function camposFaltandoNaFase(p, form = null) {
    const exigidos = p?.campos_exigidos?.[p.fase_atual] || [];
    const tem = Object.fromEntries((p?.campos || []).map((c) => [c.id, c.valor]));
    const atuais = form ? new Map(form.campos.map((c) => [c.id, c])) : null;
    return exigidos.flatMap((e) => {
        const def = atuais ? atuais.get(e.id) : e;
        if (!def || e.id in tem || (def.condicao && !atendeCondicao(tem[def.condicao.campo_id], def.condicao))) return [];
        return [{ id: e.id, rotulo: def.rotulo, ...(def.condicao ? { condicao: def.condicao } : {}) }];
    });
}

/** Partes do processo como a tela de correção as edita (a posição de cada uma nunca muda). */
export const partesParaCorrecao = (partes = []) => partes.map((x) => ({
    nome: x.nome || '', documento: x.documento || '', email: x.email || '', polo: x.polo, existente: true, ja_retirada: !!x.retirada, retirada: !!x.retirada,
    portal: x.portal || ((x.representantes || []).some((r) => r.portal) ? 'representante' : null),
    orig: { nome: x.nome || '', documento: x.documento || '', email: x.email || '', polo: x.polo },
}));

/**
 * O que a tela de correção manda além da descrição e dos campos: só o dado da
 * autuação que mudou (assunto, origem, sigilo, partes). `retifica` diz se é
 * retificação (pede motivo e gera termo nos autos). Espelho de `alterarDados`.
 */
export function pedidoDeCorrecao(p, f, form) {
    const out = {};
    const t = (v) => String(v || '').trim();
    if (form.assunto !== 'oculto' && t(f.assunto) !== t(p.assunto)) out.assunto = t(f.assunto);
    if (form.sigilo !== 'oculto' && (f.sigilo || 'normal') !== (p.sigilo || 'normal')) out.sigilo = f.sigilo;
    const o = p.origem || null;
    if (form.origem !== 'oculto' && (t(f.origem?.tipo) !== t(o?.tipo) || t(f.origem?.descricao) !== t(o?.descricao))) {
        out.origem = { tipo: t(f.origem?.tipo), descricao: t(f.origem?.descricao) };
    }
    if (form.partes !== 'oculto') {
        const linha = (x) => JSON.stringify([t(x.nome), t(x.documento), t(x.email), x.polo]);
        const antes = p.partes || [];
        const partes = f.partes || [];
        const mudou = partes.some((x, i) => (i < antes.length ? !x.ja_retirada && (x.retirada || linha(x) !== linha(antes[i])) : !!t(x.nome)));
        if (mudou) out.partes = partes.map((x) => ({ nome: t(x.nome), documento: t(x.documento), email: t(x.email), polo: x.polo, ...(x.retirada && !x.ja_retirada ? { retirada: true } : {}) }));
    }
    return { pedido: out, retifica: Object.keys(out).length > 0 };
}
