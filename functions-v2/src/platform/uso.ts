import * as admin from '../shared/admin';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { REGION, assertPlatformAdmin, writePlatformAudit } from './helpers';
import { googleApi, projeto, noEmulador } from '../shared/googleApi';
import { comRegistro } from '../shared/rotinas';
import { registrarOcorrencia, type Gravidade } from './ocorrencias';

/**
 * Uso e custos da plataforma (só super-admin).
 *
 *  - platformUso painel: operações do banco por dia (30 dias, Cloud
 *    Monitoring) contra a cota gratuita diária do Firestore, chamadas às
 *    funções do SIGO por dia, atividade de cada órgão em 30 dias e o alerta.
 *    Se o Monitoring recusar, devolve o motivo (bancoErro/funcoesErro).
 *    Inclui o resumo (24 h, 7 e 30 dias), o custo estimado em reais acima da
 *    franquia e, por órgão, leituras e custo estimados (repartidos pelas ações).
 *  - platformUso salvarAlerta: limites próprios de leituras e gravações.
 *  - platformUso salvarPrecos: preço por 100 mil operações e cotação do dólar.
 *  - verificarUsoDiario (o nome ficou; roda a cada hora): sensor que registra
 *    ocorrência quando as últimas 24 h passam de um degrau ou de um limite
 *    próprio, ou quando não consegue ler o Monitoring (ver ocorrencias.ts).
 *
 * O banco é o (default) do projeto, compartilhado com outros apps: os números
 * do banco incluem o uso deles. O custo em reais vem do faturamento
 * (getCostReport), quando a exportação para o BigQuery estiver ligada.
 */

/** Cota gratuita diária do Firestore (por projeto, banco default). */
export const COTA_GRATIS = { leituras: 50000, escritas: 20000, exclusoes: 20000 };

const DIA = 86400;

export interface Dia { dia: string; leituras: number; escritas: number; exclusoes: number }

/** Junta as séries diárias do Monitoring por data (aaaa-mm-dd, em UTC). Pura, exportada para teste. */
export function somarPorDia(series: any[]): Map<string, number> {
    const m = new Map<string, number>();
    for (const s of series || []) {
        for (const p of s.points || []) {
            const dia = String(p.interval?.endTime || p.interval?.startTime || '').slice(0, 10);
            if (!dia) continue;
            const v = Number(p.value?.int64Value ?? p.value?.doubleValue ?? 0);
            m.set(dia, (m.get(dia) || 0) + v);
        }
    }
    return m;
}

/**
 * Preço do Firestore acima da franquia, em dólar por 100 mil operações, e a
 * cotação usada para reais. Padrão: tabela de São Paulo (southamerica-east1)
 * na página de preços do Google em 01/12/2026 (0,06 / 0,18 / 0,02, a confirmar);
 * o super-admin corrige em Custos e uso (platformConfig/custos.precos).
 */
export const PRECOS_PADRAO = { leitura: 0.06, escrita: 0.18, exclusao: 0.02, dolar: 5.4 };
export type Precos = typeof PRECOS_PADRAO;

const total3 = (ds: Dia[]) => ({
    leituras: ds.reduce((t, d) => t + d.leituras, 0),
    escritas: ds.reduce((t, d) => t + d.escritas, 0),
    exclusoes: ds.reduce((t, d) => t + d.exclusoes, 0),
});

/**
 * Totais e custo estimado: cada ponto do Monitoring é uma janela de 24 h;
 * só o que passa da franquia diária custa. Pura, exportada para teste.
 */
export function resumirUso(banco: Dia[], precos: Precos) {
    let usd = 0;
    for (const d of banco) {
        usd += (Math.max(0, d.leituras - COTA_GRATIS.leituras) * precos.leitura
            + Math.max(0, d.escritas - COTA_GRATIS.escritas) * precos.escrita
            + Math.max(0, d.exclusoes - COTA_GRATIS.exclusoes) * precos.exclusao) / 100000;
    }
    const t30 = total3(banco);
    // O que custaria sem a franquia: mostra quanto falta para pesar no bolso.
    const usdSemFranquia = (t30.leituras * precos.leitura + t30.escritas * precos.escrita + t30.exclusoes * precos.exclusao) / 100000;
    return {
        ultimas24h: total3(banco.slice(-1)),
        ultimos7d: total3(banco.slice(-7)),
        ultimos30d: t30,
        dias: banco.length,
        custoReais: usd * precos.dolar,
        semFranquiaReais: usdSemFranquia * precos.dolar,
    };
}

/**
 * Leituras e custo por órgão: estimativa. O Google não separa o uso do banco
 * por órgão, então o total é repartido pela parte de cada órgão nas ações da
 * auditoria em 30 dias. Pura, exportada para teste.
 */
export function repartirPorOrgao<T extends { acoes30d: number | null }>(orgaos: T[], leituras30d: number, custoReais: number) {
    const total = orgaos.reduce((t, o) => t + (o.acoes30d || 0), 0);
    return orgaos.map((o) => {
        const parte = total ? (o.acoes30d || 0) / total : 0;
        return { ...o, parte, leiturasEstimadas: Math.round(leituras30d * parte), custoEstimadoReais: custoReais * parte };
    });
}

/** Quais limites o dia passou. Pura, exportada para teste. */
export function limitesPassados(d: Pick<Dia, 'leituras' | 'escritas'>, alerta: { leiturasDia?: number; escritasDia?: number }) {
    const fora: string[] = [];
    if (alerta.leiturasDia && d.leituras > alerta.leiturasDia) fora.push(`leituras: ${d.leituras} (limite ${alerta.leiturasDia})`);
    if (alerta.escritasDia && d.escritas > alerta.escritasDia) fora.push(`gravações: ${d.escritas} (limite ${alerta.escritasDia})`);
    return fora;
}

async function serieDiaria(metrica: string, filtroExtra: string, dias: number, groupBy?: string) {
    const fim = new Date();
    const ini = new Date(fim.getTime() - dias * DIA * 1000);
    const q = new URLSearchParams({
        filter: `metric.type="${metrica}"${filtroExtra}`,
        'interval.startTime': ini.toISOString(),
        'interval.endTime': fim.toISOString(),
        'aggregation.alignmentPeriod': `${DIA}s`,
        'aggregation.perSeriesAligner': 'ALIGN_SUM',
        'aggregation.crossSeriesReducer': 'REDUCE_SUM',
    });
    if (groupBy) q.append('aggregation.groupByFields', groupBy);
    const r = await googleApi(`https://monitoring.googleapis.com/v3/projects/${projeto()}/timeSeries?${q}`);
    return (r.timeSeries || []) as any[];
}

/** Lança Error quando o Monitoring não responde (o motivo vai para a tela e para a ocorrência). */
async function usoDoBanco(dias: number): Promise<Dia[] | null> {
    if (noEmulador() || !projeto()) return null;
    // Métrica nova por banco (recurso firestore.googleapis.com/Database, rótulo database_id);
    // se o Google recusar a combinação (400), cai na antiga do projeto inteiro
    // (document/read_count, recurso firestore_instance, sem rótulo de banco).
    // Em 01/12/2026 a antiga com database_id deu 400 "not a valid combination".
    const serie = (tipo: 'read' | 'write' | 'delete') =>
        serieDiaria(`firestore.googleapis.com/document/${tipo}_ops_count`,
            ' AND resource.type="firestore.googleapis.com/Database" AND resource.labels.database_id="(default)"', dias)
            .catch((err) => {
                if ((err as { status?: number })?.status !== 400) throw err;
                return serieDiaria(`firestore.googleapis.com/document/${tipo}_count`, '', dias);
            });
    const [l, e, x] = await Promise.all([serie('read'), serie('write'), serie('delete')].map((p) => p.then(somarPorDia)));
    const datas = [...new Set([...l.keys(), ...e.keys(), ...x.keys()])].sort();
    return datas.map((dia) => ({ dia, leituras: l.get(dia) || 0, escritas: e.get(dia) || 0, exclusoes: x.get(dia) || 0 }));
}

async function chamadasDasFuncoes(dias: number): Promise<{ dia: string; chamadas: number }[] | null> {
    if (noEmulador() || !projeto()) return null;
    const nossas = new Set(Object.keys(require('../index')).map((n) => n.toLowerCase()));
    const series = await serieDiaria('run.googleapis.com/request_count', ' AND resource.type="cloud_run_revision"', dias, 'resource.labels.service_name');
    const so = series.filter((s) => nossas.has(String(s.resource?.labels?.service_name || '').toLowerCase()));
    return [...somarPorDia(so).entries()].sort(([a], [b]) => a.localeCompare(b)).map(([dia, chamadas]) => ({ dia, chamadas }));
}

/** Motivo de o Monitoring não responder, em palavras do painel. Pura, exportada para teste. */
export function explicarFalha(err: unknown): string {
    const status = (err as { status?: number })?.status;
    const bruto = String((err as Error)?.message || err || '').slice(0, 200);
    if (status === 403) {
        return 'O Google recusou a leitura do monitoramento (403). A conta de serviço das funções precisa do papel "Leitor do Monitoring" (roles/monitoring.viewer) no projeto, ou a API Cloud Monitoring está desligada. Passo a passo em docs/OCORRENCIAS.md. Resposta: ' + bruto;
    }
    if (status === 401) return 'A conta de serviço das funções não conseguiu se autenticar no Google Cloud (401). Resposta: ' + bruto;
    return `O monitoramento do Google Cloud não respondeu. Resposta: ${bruto || 'sem detalhe'}`;
}

async function usoPorOrgao(db: admin.firestore.Firestore) {
    const desde = Timestamp.fromMillis(Date.now() - 30 * DIA * 1000);
    const orgs = await db.collection('organizations').select('name', 'stats').limit(500).get();
    const linhas = await Promise.all(orgs.docs.map(async (o) => {
        const [acoes, membros] = await Promise.all([
            // orderBy desc: usa o índice (organization_id, timestamp desc) que já existe;
            // sem ele o Firestore pedia um índice ascendente e a tela mostrava "não disponível".
            db.collection('auditLogs').where('organization_id', '==', o.id).where('timestamp', '>=', desde).orderBy('timestamp', 'desc').count().get()
                .then((s) => s.data().count).catch((err) => { console.warn('[uso] contagem de ações falhou:', o.id, err?.message); return null; }),
            db.collection('userOrganizations').where('organization_id', '==', o.id).count().get().then((s) => s.data().count).catch(() => null),
        ]);
        return { id: o.id, nome: String(o.get('name') || 'Sem nome'), acoes30d: acoes, membros };
    }));
    return linhas.sort((a, b) => (b.acoes30d || 0) - (a.acoes30d || 0));
}

const lerAlerta = async (db: admin.firestore.Firestore) => (await db.collection('platformConfig').doc('custos').get()).data() || {};

interface Pedido { action?: string; leiturasDia?: number; escritasDia?: number; ativo?: boolean; precos?: Partial<Precos> }

const lerPrecos = (cfg: { precos?: Partial<Precos> }): Precos => ({ ...PRECOS_PADRAO, ...(cfg.precos || {}) });

export const platformUso = onCall<Pedido>({ region: REGION, timeoutSeconds: 120 }, async (request) => {
    const ator = await assertPlatformAdmin(request);
    const db = admin.firestore();
    const p = request.data || {};
    if (p.action === 'salvarAlerta') {
        const num = (v: unknown, campo: string) => {
            if (v === undefined || v === null || v === '') return 0;
            const n = Math.round(Number(v));
            if (!Number.isFinite(n) || n < 0 || n > 1e9) throw new HttpsError('invalid-argument', `${campo}: use um número entre 0 e 1 bilhão.`);
            return n;
        };
        const alerta = { ativo: p.ativo !== false, leiturasDia: num(p.leiturasDia, 'Leituras por dia'), escritasDia: num(p.escritasDia, 'Gravações por dia') };
        await db.collection('platformConfig').doc('custos').set({ alerta: { ...alerta, por: ator.name, em: FieldValue.serverTimestamp() } }, { merge: true });
        await writePlatformAudit(ator.uid, ator.name, 'PLATFORM_USAGE_ALERT_SET', alerta);
        return { success: true };
    }
    if (p.action === 'salvarPrecos') {
        const precos = {} as Precos;
        for (const k of Object.keys(PRECOS_PADRAO) as (keyof Precos)[]) {
            const n = Number(p.precos?.[k]);
            if (!Number.isFinite(n) || n <= 0 || n > 1000) throw new HttpsError('invalid-argument', 'Use números maiores que zero (até 1000).');
            precos[k] = n;
        }
        await db.collection('platformConfig').doc('custos').set({ precos: { ...precos, por: ator.name, em: FieldValue.serverTimestamp() } }, { merge: true });
        await writePlatformAudit(ator.uid, ator.name, 'PLATFORM_USAGE_PRICES_SET', precos);
        return { success: true };
    }
    if (p.action !== 'painel') throw new HttpsError('invalid-argument', 'Ação desconhecida.');
    let bancoErro: string | null = null;
    let funcoesErro: string | null = null;
    const [banco, funcoes, orgaos, cfg] = await Promise.all([
        usoDoBanco(30).catch((e) => { bancoErro = explicarFalha(e); console.warn('platformUso: banco', (e as Error).message); return null; }),
        chamadasDasFuncoes(30).catch((e) => { funcoesErro = explicarFalha(e); console.warn('platformUso: funções', (e as Error).message); return null; }),
        usoPorOrgao(db), lerAlerta(db),
    ]);
    const iso = (v: any) => (v?.toDate ? v.toDate().toISOString() : null);
    const precos = lerPrecos(cfg);
    const resumo = banco?.length ? resumirUso(banco, precos) : null;
    return {
        precos: { leitura: precos.leitura, escrita: precos.escrita, exclusao: precos.exclusao, dolar: precos.dolar },
        precosAjustados: cfg.precos ? { por: cfg.precos.por || null, em: iso(cfg.precos.em) } : null,
        resumo,
        geradoEm: new Date().toISOString(),
        cotaGratis: COTA_GRATIS,
        niveis: NIVEIS_USO,
        banco,
        bancoErro: noEmulador() ? 'No emulador não há monitoramento do Google Cloud.' : bancoErro,
        funcoes,
        funcoesErro,
        orgaos: repartirPorOrgao(orgaos, resumo?.ultimos30d.leituras || 0, resumo?.custoReais || 0),
        alerta: cfg.alerta ? { ativo: cfg.alerta.ativo !== false, leiturasDia: cfg.alerta.leiturasDia || 0, escritasDia: cfg.alerta.escritasDia || 0, por: cfg.alerta.por || null, em: iso(cfg.alerta.em) } : null,
        ultimoAviso: cfg.ultimo_aviso ? { ...cfg.ultimo_aviso, em: iso(cfg.ultimo_aviso.em) } : null,
    };
});

/**
 * Degraus do sensor, sobre as últimas 24 h do projeto inteiro (os outros apps
 * do projeto entram na conta). Passar da franquia gratuita é média (começa a
 * cobrar); 5 vezes é alta; 20 vezes é crítica (uso fora do normal: erro em
 * laço ou abuso). Funções: a franquia mensal de 2 milhões dividida por 30.
 */
export const NIVEIS_USO = {
    leituras: { media: COTA_GRATIS.leituras, alta: COTA_GRATIS.leituras * 5, critica: COTA_GRATIS.leituras * 20 },
    escritas: { media: COTA_GRATIS.escritas, alta: COTA_GRATIS.escritas * 5, critica: COTA_GRATIS.escritas * 20 },
    chamadas: { media: 66000, alta: 330000, critica: 1300000 },
};

/** Degrau que um total de 24 h alcança, ou null. Pura, exportada para teste. */
export function nivelDoUso(total: number, n: { media: number; alta: number; critica: number }): Gravidade | null {
    if (total > n.critica) return 'critica';
    if (total > n.alta) return 'alta';
    if (total > n.media) return 'media';
    return null;
}

const soma = (dias: { [k: string]: any }[] | null, campo: string) => (dias || []).reduce((t, d) => t + (Number(d[campo]) || 0), 0);
const fmt = (n: number) => n.toLocaleString('pt-BR');

/**
 * Sensor de uso e custo, a cada hora. Não avisa por horário: só registra uma
 * ocorrência quando as últimas 24 h passam de um degrau (NIVEIS_USO) ou do
 * limite que o super-admin definiu, ou quando o próprio sensor fica cego.
 * Quem decide se avisa é a política das ocorrências.
 */
export const verificarUsoDiario = onSchedule(
    { schedule: 'every 1 hours', timeZone: 'America/Sao_Paulo', region: REGION },
    comRegistro('verificarUsoDiario', async () => {
        if (noEmulador() || !projeto()) return;
        const db = admin.firestore();
        let banco: Dia[] | null = null;
        let funcoes: { dia: string; chamadas: number }[] | null = null;
        try {
            [banco, funcoes] = await Promise.all([usoDoBanco(1), chamadasDasFuncoes(1)]);
        } catch (e) {
            await registrarOcorrencia({
                chave: 'custos:sensor-cego', categoria: 'custos', gravidade: 'alta',
                titulo: 'O sensor de uso e custo não consegue ler o Google Cloud',
                detalhe: explicarFalha(e),
            });
            return;
        }
        const totais = { leituras: soma(banco, 'leituras'), escritas: soma(banco, 'escritas'), chamadas: soma(funcoes, 'chamadas') };
        const nomes = { leituras: 'Leituras do banco', escritas: 'Gravações no banco', chamadas: 'Chamadas às funções do SIGO' } as const;
        for (const k of Object.keys(nomes) as (keyof typeof nomes)[]) {
            const g = nivelDoUso(totais[k], NIVEIS_USO[k]);
            if (!g) continue;
            await registrarOcorrencia({
                chave: `custos:${k}`, categoria: 'custos', gravidade: g,
                titulo: `${nomes[k]} nas últimas 24 h: ${fmt(totais[k])}`,
                detalhe: `Degraus: franquia ${fmt(NIVEIS_USO[k].media)}, alta ${fmt(NIVEIS_USO[k].alta)}, crítica ${fmt(NIVEIS_USO[k].critica)}. Inclui os outros apps do projeto.`,
            });
        }
        const alerta = (await lerAlerta(db)).alerta;
        if (!alerta || alerta.ativo === false) return;
        const fora = limitesPassados({ leituras: totais.leituras, escritas: totais.escritas }, alerta);
        if (!fora.length) return;
        await registrarOcorrencia({
            chave: 'custos:limite-definido', categoria: 'custos', gravidade: 'alta',
            titulo: 'O banco passou do limite definido em Custos e uso', detalhe: `Últimas 24 h: ${fora.join('; ')}.`,
        });
        await db.collection('platformConfig').doc('custos').set({ ultimo_aviso: { dia: new Date().toISOString().slice(0, 10), fora, em: FieldValue.serverTimestamp() } }, { merge: true });
    })
);
