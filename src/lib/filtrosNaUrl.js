// ============================================================================
// filtrosNaUrl — os filtros das listas no endereço da página.
// ----------------------------------------------------------------------------
// Cada filtro diferente do padrão vira um parâmetro "f.<caminho>" (ex.:
// ?f.statusFilter=Pendente&f.dateFilters.entry.start=2026-01-01). Assim o
// endereço copiado, o favorito e o Voltar do navegador trazem a lista como
// estava. Só valores simples (texto, número, sim/não); o resto da URL (id,
// tab, abrir…) não é tocado.
// ============================================================================
import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';

const PREFIXO = 'f.';
const simples = (v) => v === null || ['string', 'number', 'boolean'].includes(typeof v);

/** Pares [chave, valor] dos filtros que diferem do padrão. Pura. */
export function paraParams(atual, padrao, caminho = '') {
    const pares = [];
    for (const k of Object.keys(padrao || {})) {
        const p = padrao[k];
        const v = atual?.[k];
        const c = caminho ? `${caminho}.${k}` : k;
        if (p && typeof p === 'object' && !Array.isArray(p)) pares.push(...paraParams(v || {}, p, c));
        else if (simples(p) && simples(v ?? null) && v !== undefined && v !== p && !(v === '' && p == null)) pares.push([PREFIXO + c, String(v)]);
    }
    return pares;
}

/** Filtros lidos dos parâmetros, sobre o padrão (chave desconhecida é ignorada). Devolve null se não houver nenhum. Pura. */
export function deParams(params, padrao) {
    const entradas = [...params.entries()].filter(([k]) => k.startsWith(PREFIXO));
    if (!entradas.length) return null;
    const saida = structuredClone(padrao);
    for (const [k, texto] of entradas) {
        const partes = k.slice(PREFIXO.length).split('.');
        let alvo = saida;
        let base = padrao;
        for (const p of partes.slice(0, -1)) {
            if (!base || typeof base[p] !== 'object' || base[p] === null) { alvo = null; break; }
            alvo = alvo[p];
            base = base[p];
        }
        const ult = partes[partes.length - 1];
        if (!alvo || !base || !(ult in base) || (base[ult] && typeof base[ult] === 'object')) continue;
        const p = base[ult];
        alvo[ult] = typeof p === 'boolean' ? texto === 'true' : typeof p === 'number' ? (Number(texto) || p) : texto;
    }
    return saida;
}

/**
 * Liga os filtros de uma lista ao endereço. `atual` é o retrato dos filtros, `padrao` o retrato sem filtro e
 * `aplicar(filtros)` põe os filtros na tela. Na abertura, o que vier no endereço vale sobre o que a tela lembrava.
 */
export function useFiltrosNaUrl(atual, padrao, aplicar) {
    const [params, setParams] = useSearchParams();
    const lido = useRef(false);
    useEffect(() => {
        const f = deParams(params, padrao);
        if (f) aplicar(f);
        lido.current = true;
        // Só na abertura: depois, a tela manda no endereço.
    }, []);
    const chave = JSON.stringify(paraParams(atual, padrao));
    useEffect(() => {
        if (!lido.current) return;
        setParams((antes) => {
            const novo = new URLSearchParams([...antes.entries()].filter(([k]) => !k.startsWith(PREFIXO)));
            for (const [k, v] of JSON.parse(chave)) novo.set(k, v);
            return novo.toString() === antes.toString() ? antes : novo;
        }, { replace: true });
    }, [chave, setParams]);
}
