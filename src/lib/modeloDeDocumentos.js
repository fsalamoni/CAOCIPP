// Modelo a partir de documentos prontos (docs/PROCESSO_ELETRONICO.md, "Modelos em bloco"): compara de 2 a 10
// documentos parecidos, já convertidos para o formato do editor; o que se repete em todos fica como texto fixo e
// o que muda vira campo {{campo_n}}. Sem IA: é comparação de palavras. Parte pura da tela.

export const MIN_DOCS = 2;
export const MAX_DOCS = 10;
const MAX_BLOCOS = 1500;

/** Blocos de texto (parágrafo, título) do documento, na ordem, onde quer que estejam (lista, tabela). */
function blocosDe(doc) {
    const out = [];
    const andar = (n) => {
        if (Array.isArray(n?.content) && n.content.some((c) => c.type === 'text')) out.push(n);
        else (n?.content || []).forEach(andar);
    };
    andar(doc);
    return out;
}
const textoDe = (b) => (b.content || []).map((c) => (c.type === 'text' ? c.text || '' : c.type === 'hardBreak' ? '\n' : '')).join('');

/** Palavras do texto com a posição; a pontuação das pontas vira palavra à parte ("Silva," → "Silva" e ","). */
export function palavras(texto) {
    const out = [];
    for (const m of texto.matchAll(/\S+/g)) {
        const [, antes, meio, depois] = /^([("'“‘[]*)(.*?)([)"'”’\].,;:!?]*)$/su.exec(m[0]);
        let i = m.index;
        for (const ch of antes) { out.push({ t: ch, i, f: i + ch.length }); i += ch.length; }
        if (meio) { out.push({ t: meio, i, f: i + meio.length }); i += meio.length; }
        for (const ch of depois) { out.push({ t: ch, i, f: i + ch.length }); i += ch.length; }
    }
    return out;
}

/** Maior subsequência comum: pares [i, j] de itens iguais, na ordem. */
function lcs(a, b, igual) {
    const n = a.length; const m = b.length;
    const d = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) d[i][j] = igual(a[i], b[j]) ? d[i + 1][j + 1] + 1 : Math.max(d[i + 1][j], d[i][j + 1]);
    const pares = [];
    let i = 0; let j = 0;
    while (i < n && j < m) {
        if (igual(a[i], b[j])) { pares.push([i, j]); i++; j++; } else if (d[i + 1][j] >= d[i][j + 1]) i++; else j++;
    }
    return pares;
}

const chavePalavra = (p) => p.t.toLowerCase();
/** Dois blocos são "o mesmo parágrafo" quando ao menos metade das palavras do menor aparece no outro. */
function parecidos(a, b) {
    if (!a.pal.length || !b.pal.length) return a.pal.length === b.pal.length;
    const sa = new Set(a.pal.map(chavePalavra));
    const comuns = b.pal.filter((p) => sa.has(chavePalavra(p))).length;
    return comuns / Math.min(a.pal.length, b.pal.length) >= 0.5 && comuns >= Math.min(2, a.pal.length, b.pal.length);
}

// Palavra de ligação sozinha entre dois trechos que mudam ("João da Silva" e "Maria da Costa"): fica dentro do campo.
const LIGACAO = /^(de|da|do|das|dos|e|d'|del)$/i;

/**
 * Compara os documentos (o primeiro é a base do modelo). Devolve:
 * - `conteudo`: o primeiro documento com {{campo_n}} no lugar do que muda;
 * - `campos`: [{ chave, exemplos }] com o valor de cada documento, na ordem dos documentos;
 * - `blocos`, `comuns`: parágrafos da base e quantos existem em todos; os outros ficam como estão na base.
 * Lança Error com mensagem para a tela.
 */
export function modeloDeDocumentos(docs) {
    if (!Array.isArray(docs) || docs.length < MIN_DOCS) throw new Error(`Escolha ao menos ${MIN_DOCS} documentos parecidos.`);
    if (docs.length > MAX_DOCS) throw new Error(`Até ${MAX_DOCS} documentos por vez.`);
    const listas = docs.map((d) => blocosDe(d).map((no) => { const texto = textoDe(no); return { no, texto, pal: palavras(texto) }; }).filter((b) => b.pal.length));
    if (listas.some((l) => !l.length)) throw new Error('Um dos documentos não tem texto.');
    if (listas.some((l) => l.length > MAX_BLOCOS)) throw new Error('Documento grande demais para comparar (mais de 1.500 parágrafos).');
    const [base, ...outros] = listas;
    // Para cada parágrafo da base, o parágrafo correspondente em cada outro documento (ou nada).
    const par = base.map(() => []);
    outros.forEach((o, k) => { for (const [i, j] of lcs(base, o, parecidos)) par[i][k] = o[j]; });

    const porValores = new Map(); // mesmos valores em todos os documentos = o mesmo campo (nome que se repete)
    const campos = [];
    const campoDe = (exemplos) => {
        const k = JSON.stringify(exemplos);
        if (!porValores.has(k)) { const c = { chave: `campo_${campos.length + 1}`, exemplos }; campos.push(c); porValores.set(k, c); }
        return porValores.get(k).chave;
    };
    const trocas = new Map(); // nó da base → [{ i, f, texto }]
    let comuns = 0;
    base.forEach((b, bi) => {
        const pares = outros.map((_, k) => par[bi][k]);
        if (pares.some((x) => !x)) return;
        comuns++;
        // Palavras da base que existem, na ordem, em todos os outros; para cada uma, a posição em cada documento.
        let fixas = b.pal.map((p, i) => ({ i, onde: [] }));
        pares.forEach((o) => {
            const m = lcs(fixas.map((x) => b.pal[x.i]), o.pal, (x, y) => x.t === y.t);
            fixas = m.map(([a, j]) => ({ i: fixas[a].i, onde: [...fixas[a].onde, j] }));
        });
        // Palavra de ligação isolada entre dois trechos que mudam deixa de ser fixa.
        fixas = fixas.filter((x, n) => {
            if (!LIGACAO.test(b.pal[x.i].t)) return true;
            const ant = fixas[n - 1]; const prox = fixas[n + 1];
            const mudaAntes = x.i > 0 && (!ant || ant.i < x.i - 1);
            const mudaDepois = x.i < b.pal.length - 1 && (!prox || prox.i > x.i + 1);
            return !(mudaAntes && mudaDepois);
        });
        // Trechos entre as fixas: se algum documento difere ali, é campo.
        const lista = [];
        const limites = [{ i: -1, onde: pares.map(() => -1) }, ...fixas, { i: b.pal.length, onde: pares.map((o) => o.pal.length) }];
        for (let n = 0; n < limites.length - 1; n++) {
            const a = limites[n]; const z = limites[n + 1];
            const trecho = (texto, pal, de, ate) => (ate - de <= 1 ? '' : texto.slice(pal[de + 1].i, pal[ate - 1].f));
            const exemplos = [trecho(b.texto, b.pal, a.i, z.i), ...pares.map((o, k) => trecho(o.texto, o.pal, a.onde[k], z.onde[k]))];
            if (exemplos.every((e) => e === exemplos[0])) continue;
            const nome = `{{${campoDe(exemplos)}}}`;
            if (z.i - a.i > 1) lista.push({ i: b.pal[a.i + 1].i, f: b.pal[z.i - 1].f, texto: nome });
            else {
                // A base não tem nada aqui e outro documento tem: o campo entra entre as duas palavras.
                const pos = a.i >= 0 ? b.pal[a.i].f : 0;
                lista.push({ i: pos, f: pos, texto: a.i >= 0 ? ` ${nome}` : `${nome} ` });
            }
        }
        if (lista.length) trocas.set(b.no, lista);
    });
    if (!comuns) throw new Error('Os documentos não têm parágrafos em comum: escolha documentos do mesmo tipo.');

    const refazer = (n) => {
        const lista = trocas.get(n);
        if (!lista) return Array.isArray(n?.content) ? { ...n, content: n.content.map(refazer) } : n;
        let pos = 0;
        const content = [];
        const ultimoTexto = n.content.map((c) => c.type).lastIndexOf('text');
        n.content.forEach((c, idx) => {
            const tam = c.type === 'text' ? (c.text || '').length : c.type === 'hardBreak' ? 1 : 0;
            const fim = pos + tam;
            if (c.type !== 'text') {
                // Quebra de linha dentro de um campo some com ele.
                if (!lista.some((t) => t.i <= pos && pos < t.f)) content.push(c);
                pos = fim; return;
            }
            let novo = ''; let k = pos;
            for (const t of lista) {
                // O nome do campo entra no nó em que o trecho começa; o resto do trecho some dos nós seguintes.
                if ((t.i >= pos && t.i < fim) || (t.i === fim && idx === ultimoTexto)) { novo += c.text.slice(k - pos, t.i - pos) + t.texto; k = Math.min(t.f, fim); }
                else if (t.i < pos && t.f > pos) k = Math.max(k, Math.min(t.f, fim));
            }
            novo += c.text.slice(k - pos);
            if (novo) content.push({ ...c, text: novo });
            pos = fim;
        });
        return { ...n, content };
    };
    return { conteudo: refazer(docs[0]), campos, blocos: base.length, comuns };
}

/** Troca os nomes provisórios pelos escolhidos: { campo_1: 'nome_do_servidor' }. Nome vazio mantém o provisório. */
export function renomearCampos(conteudo, nomes) {
    const andar = (n) => (n.type === 'text' && typeof n.text === 'string'
        ? { ...n, text: n.text.replace(/\{\{(campo_\d+)\}\}/g, (m, k) => (nomes[k] ? `{{${nomes[k]}}}` : m)) }
        : Array.isArray(n.content) ? { ...n, content: n.content.map(andar) } : n);
    return andar(conteudo);
}
