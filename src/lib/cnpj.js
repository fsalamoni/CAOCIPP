// ============================================================================
// cnpj — dados públicos da empresa pelo CNPJ (BrasilAPI, Receita Federal).
// ----------------------------------------------------------------------------
// Só o CNPJ numérico vai à BrasilAPI (https://brasilapi.com.br/docs#tag/CNPJ);
// CPF nunca sai do navegador. Falha (rede, CNPJ inexistente, limite) devolve
// null e a tela segue como antes: a pessoa digita o nome.
// ============================================================================
import { cpfCnpjValido } from './camposProcesso.js';

const API = 'https://brasilapi.com.br/api/cnpj/v1/';
const cache = new Map();

/** Os 14 dígitos do CNPJ numérico válido, ou null (CPF, alfanumérico, inválido). Pura. */
export function cnpjNumerico(s) {
    const d = String(s ?? '').replace(/[\s./-]/g, '');
    return /^\d{14}$/.test(d) && cpfCnpjValido(d) ? d : null;
}

/** O que a tela usa da resposta da BrasilAPI. Pura. */
export function resumoCnpj(r) {
    if (!r?.razao_social) return null;
    const situacao = String(r.descricao_situacao_cadastral || '').toUpperCase();
    return {
        razao_social: r.razao_social,
        nome_fantasia: r.nome_fantasia || '',
        situacao,
        ativa: situacao === 'ATIVA',
        municipio: r.municipio || '',
        uf: r.uf || '',
    };
}

/** Consulta o CNPJ (com cache da sessão). null se não for CNPJ numérico válido ou se a consulta falhar. */
export async function consultarCnpj(s, { buscar = globalThis.fetch, espera = 6000 } = {}) {
    const d = cnpjNumerico(s);
    if (!d) return null;
    if (!cache.has(d)) {
        cache.set(d, (async () => {
            try {
                const r = await buscar(API + d, { signal: AbortSignal.timeout(espera) });
                return r.ok ? resumoCnpj(await r.json()) : null;
            } catch { return null; }
        })());
    }
    const v = await cache.get(d);
    if (!v) cache.delete(d); // falha não fica guardada: tenta de novo na próxima vez
    return v;
}
