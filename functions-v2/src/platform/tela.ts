import * as admin from '../shared/admin';
import { createHash } from 'crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { REGION } from './helpers';
import { registrarOcorrencia } from './ocorrencias';

/**
 * telaRegistro — o que o navegador de quem usa conta ao servidor, sem
 * conteúdo de processo:
 *
 *  - `erro`: erro de tela que ninguém tratou (o "Ops! Algo deu errado", uma
 *    promessa rejeitada solta). Vira ocorrência da categoria `tela`, agrupada
 *    pela impressão digital (mensagem sem números + primeira linha da pilha).
 *    Baixa (só no painel) até 3 pessoas diferentes terem o mesmo erro; aí
 *    média, que avisa quando se repete (regras das Ocorrências).
 *  - `desempenho`: tempos medidos pelo web-vitals na abertura de uma página
 *    (LCP, FCP, TTFB, INP, CLS), somados por dia, página e aparelho em
 *    `platformDesempenho/{AAAA-MM-DD}`. Diagnóstico e saúde mostra os 7 dias.
 *
 * Só conta autenticada. Nada de texto livre de quem usa é guardado: a
 * mensagem de erro passa por `mascarar` (e-mails e sequências de números) e
 * a página é só o primeiro trecho do endereço. Coleções só das Functions.
 */

export const METRICAS = ['LCP', 'FCP', 'TTFB', 'INP', 'CLS'] as const;
type Metrica = typeof METRICAS[number];
const LIMITE: Record<Metrica, number> = { LCP: 120000, FCP: 120000, TTFB: 120000, INP: 60000, CLS: 50 };
const NOTAS = ['good', 'needs-improvement', 'poor'];
const PESSOAS_PARA_MEDIA = 3;
const MAX_PESSOAS = 20;

/** Tira do texto o que pode identificar alguém ou um processo. Pura. */
export function mascarar(s: unknown, max = 300): string {
    return String(s ?? '')
        .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[e-mail]')
        .replace(/\d{4,}/g, '#')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max);
}

/** Página = primeiro trecho do endereço (as páginas do SIGO são `/<Nome>`). Pura. */
export function paginaDe(caminho: unknown): string {
    const p = String(caminho ?? '').split(/[?#]/)[0].split('/').filter(Boolean)[0] || 'Inicio';
    return /^[A-Za-z][\w-]{0,39}$/.test(p) ? p : 'outra';
}

/** Linhas da pilha que são do próprio site, sem o endereço e sem o hash do arquivo. Pura. */
export function pilhaCurta(pilha: unknown, linhas = 3): string[] {
    return String(pilha ?? '').split('\n')
        .map((l) => l.trim())
        .filter((l) => /\.(js|jsx|ts|tsx)(\?[^:]*)?:\d+/.test(l) && !/node_modules|chrome-extension:|moz-extension:/.test(l))
        .map((l) => l.replace(/https?:\/\/[^/\s)]+/g, '').replace(/-[A-Za-z0-9_]{8}\.js/g, '.js').replace(/\?[^:)\s]*/g, ''))
        .slice(0, linhas)
        .map((l) => mascarar(l, 160));
}

/** Impressão digital do erro: mesma mensagem (sem números) no mesmo lugar do código. Pura. */
export function impressao(mensagem: string, pilha: string[]): string {
    return createHash('sha1').update(`${mascarar(mensagem, 200)}|${pilha[0] || ''}`).digest('hex').slice(0, 16);
}

/** Aparelho pela largura da janela: o computador é o que mais importa. Pura. */
export const aparelhoDe = (largura: unknown) => (Number(largura) >= 1024 ? 'pc' : 'celular');

/** Valida as medidas que chegam; descarta o que não é número plausível. Pura. */
export function medidasValidas(lista: unknown): { nome: Metrica; valor: number; nota: string }[] {
    if (!Array.isArray(lista)) return [];
    const vistas = new Set<string>();
    const ok: { nome: Metrica; valor: number; nota: string }[] = [];
    for (const m of lista.slice(0, 10)) {
        const nome = m?.nome as Metrica;
        const valor = Number(m?.valor);
        if (!METRICAS.includes(nome) || vistas.has(nome) || !Number.isFinite(valor) || valor < 0 || valor > LIMITE[nome]) continue;
        vistas.add(nome);
        ok.push({ nome, valor, nota: NOTAS.includes(m?.nota) ? m.nota : 'needs-improvement' });
    }
    return ok;
}

interface Pedido {
    action?: string;
    mensagem?: string; pilha?: string; pagina?: string; origem?: string; navegador?: string; versao?: string;
    medidas?: unknown; largura?: number;
}

const dia = (ms = Date.now()) => new Date(ms - 3 * 3600000).toISOString().slice(0, 10); // horário de Brasília

export const telaRegistro = onCall<Pedido>({ region: REGION, timeoutSeconds: 30, maxInstances: 5 }, async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Entre na plataforma.');
    const p = request.data || {};
    const db = admin.firestore();
    const pagina = paginaDe(p.pagina);

    if (p.action === 'erro') {
        const mensagem = mascarar(p.mensagem, 200) || 'Erro sem mensagem';
        const pilha = pilhaCurta(p.pilha);
        const id = impressao(mensagem, pilha);
        const pessoa = createHash('sha256').update(uid).digest('hex').slice(0, 16);
        const ref = db.collection('platformTelaErros').doc(id);
        const pessoas = await db.runTransaction(async (t) => {
            const atual = (await t.get(ref)).data() || {};
            const lista: string[] = Array.isArray(atual.pessoas) ? atual.pessoas : [];
            const nova = lista.includes(pessoa) || lista.length >= MAX_PESSOAS ? lista : [...lista, pessoa];
            t.set(ref, { pessoas: nova, contagem: FieldValue.increment(1), ultima_em: Timestamp.now(), pagina }, { merge: true });
            return nova.length;
        });
        const navegador = mascarar(p.navegador, 60);
        const versao = String(p.versao || '').replace(/[^\w.-]/g, '').slice(0, 12);
        await registrarOcorrencia({
            chave: `tela:${id}`,
            categoria: 'tela',
            gravidade: pessoas >= PESSOAS_PARA_MEDIA ? 'media' : 'baixa',
            titulo: `Erro na tela ${pagina}: ${mensagem}`,
            detalhe: [
                `Onde: ${p.origem === 'tela' ? 'a tela parou (Ops! Algo deu errado)' : 'erro sem tratamento, a tela seguiu'}.`,
                pilha.length ? `Código: ${pilha.join(' | ')}.` : '',
                `Pessoas diferentes com este erro: ${pessoas >= MAX_PESSOAS ? `${MAX_PESSOAS} ou mais` : pessoas}.`,
                navegador ? `Navegador: ${navegador}.` : '',
                versao ? `Versão do site: ${versao}.` : '',
            ].filter(Boolean).join(' '),
        });
        return { ok: true };
    }

    if (p.action === 'desempenho') {
        const medidas = medidasValidas(p.medidas);
        if (!medidas.length) return { ok: true };
        const aparelho = aparelhoDe(p.largura);
        const campo: Record<string, unknown> = {};
        for (const m of medidas) {
            campo[m.nome] = {
                n: FieldValue.increment(1),
                soma: FieldValue.increment(m.valor),
                [m.nota === 'good' ? 'bom' : m.nota === 'poor' ? 'ruim' : 'melhorar']: FieldValue.increment(1),
            };
        }
        await db.collection('platformDesempenho').doc(dia()).set({ paginas: { [pagina]: { [aparelho]: campo } }, atualizado_em: Timestamp.now() }, { merge: true });
        return { ok: true };
    }

    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
});

export interface LinhaDesempenho { pagina: string; aparelho: string; medidas: Record<string, { media: number; n: number; bom: number }> }

/** Soma os dias de `platformDesempenho` por página e aparelho. Pura, exportada para teste. */
export function resumirDesempenho(dias: any[]): LinhaDesempenho[] {
    const acc = new Map<string, LinhaDesempenho & { brutos: Record<string, { n: number; soma: number; bom: number }> }>();
    for (const d of dias) {
        for (const [pagina, porAparelho] of Object.entries<any>(d?.paginas || {})) {
            for (const [aparelho, porMetrica] of Object.entries<any>(porAparelho || {})) {
                const k = `${pagina}|${aparelho}`;
                const linha = acc.get(k) || { pagina, aparelho, medidas: {}, brutos: {} };
                for (const [nome, v] of Object.entries<any>(porMetrica || {})) {
                    const b = linha.brutos[nome] || { n: 0, soma: 0, bom: 0 };
                    b.n += Number(v?.n) || 0; b.soma += Number(v?.soma) || 0; b.bom += Number(v?.bom) || 0;
                    linha.brutos[nome] = b;
                }
                acc.set(k, linha);
            }
        }
    }
    return [...acc.values()].map(({ brutos, ...l }) => ({
        ...l,
        medidas: Object.fromEntries(Object.entries(brutos).filter(([, b]) => b.n > 0).map(([nome, b]) => [nome, { media: b.soma / b.n, n: b.n, bom: b.bom / b.n }])),
    })).sort((a, b) => (a.aparelho === b.aparelho ? (b.medidas.LCP?.n || 0) - (a.medidas.LCP?.n || 0) : a.aparelho === 'pc' ? -1 : 1));
}

/** Últimos 7 dias, para o Diagnóstico e saúde. Nunca lança. */
export async function lerDesempenho(): Promise<LinhaDesempenho[] | null> {
    try {
        const db = admin.firestore();
        const ids = Array.from({ length: 7 }, (_, i) => dia(Date.now() - i * 86400000));
        const docs = await db.getAll(...ids.map((id) => db.collection('platformDesempenho').doc(id)));
        return resumirDesempenho(docs.map((d) => d.data()).filter(Boolean));
    } catch (e) {
        console.error('[tela] desempenho', (e as Error)?.message);
        return null;
    }
}
