// ============================================================================
// checkPartnershipNoticeDeadlines — Cloud Function agendada
// ----------------------------------------------------------------------------
// Itens 7, 8, 9 do plano de Parcerias:
//
// 7. Aviso de RENOVAÇÃO: vale SEMPRE (independe de vigência determinada/
//    indeterminada). Com renewal_notice_period/units configurados e a data
//    renewal_notice_date atingida, cria um aditivo automático de PRORROGAÇÃO em
//    'pendentes', com urgência ligada. Após uma prorrogação, a renewal_notice_date
//    é RENOVADA (recalculada a partir do novo termo final).
//
// 8. Aviso de REVISÃO: parcerias com prazo de vigência INDETERMINADO +
//    review_notice_period/units configurados. Quando a data review_notice_date
//    é atingida, cria um aditivo automático de OBJETO em 'pendentes', com
//    urgência ligada.
//
// 9. As datas renewal_notice_date e review_notice_date são PREENCHIDAS
//    AUTOMATICAMENTE (no frontend + backend) conforme item 7/8.
//
// Schedule: 1x por dia, às 03:00 (horário de Brasília) — minimiza carga.
// Sem índice Firestore especial (apenas varredura simples em parcerias).
// ============================================================================
import * as admin from '../shared/admin';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import { comRegistro } from '../shared/rotinas';

const UNIDADES = new Set(['dias', 'meses', 'anos']);

function fmtDate(dt: Date): string | null {
    if (Number.isNaN(dt.getTime())) return null;
    const yy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
}

/**
 * Soma uma duração a uma data (yyyy-MM-dd), devolvendo yyyy-MM-dd.
 * Espelha addDurationToDate em src/lib/dateUtils.js e
 * addDurationToDate em concludeAditivo.ts.
 */
function addDurationToDate(dateStr: string, valor: number, unidade: string): string | null {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || '').trim());
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]) - 1;
    const d = Number(m[3]);
    if (unidade === 'dias') {
        return fmtDate(new Date(y, mo, d + valor, 12, 0, 0));
    }
    if (unidade === 'meses' || unidade === 'anos') {
        const monthsToAdd = unidade === 'anos' ? valor * 12 : valor;
        const total = mo + monthsToAdd;
        const targetYear = y + Math.floor(total / 12);
        const targetMonth = ((total % 12) + 12) % 12;
        const lastDay = new Date(targetYear, targetMonth + 1, 0).getDate();
        const day = Math.min(d, lastDay);
        return fmtDate(new Date(targetYear, targetMonth, day, 12, 0, 0));
    }
    return null;
}

/**
 * Verifica se a vigência é "Indeterminada".
 */
function isIndeterminate(validity: unknown): boolean {
    if (!validity) return false;
    const s = String(validity).toLowerCase().trim();
    return s.startsWith('indeterm');
}

/**
 * Qual aviso a parceria deve hoje, ou null. Cada data de aviso dispara uma vez
 * só: depois de tratada (…_handled_date igual à data), só volta quando a data
 * mudar (por exemplo, a prorrogação recalcula a do aviso de renovação).
 * Pura, exportada para teste.
 */
export function avisoDevido(data: Record<string, any>, today: string): 'renewal_notice' | 'review_notice' | null {
    if (data.extinguished !== false || data.current_additive_id || data.status === 'Extintos') return null;
    const renov = String(data.renewal_notice_date || '').trim();
    if (renov && renov <= today && Number(data.renewal_notice_period) > 0
        && renov !== data.renewal_notice_handled_date) return 'renewal_notice';
    const revis = String(data.review_notice_date || '').trim();
    if (revis && revis <= today && isIndeterminate(data.validity_period) && Number(data.review_notice_period) > 0
        && revis !== data.review_notice_handled_date) return 'review_notice';
    return null;
}

/**
 * Cria um aditivo automático em "Pendente" para a Parceria, com urgência.
 * Retorna o ID do aditivo criado, ou null se falhar.
 */
async function createAutoAditivo(
    db: admin.firestore.Firestore,
    parceria: admin.firestore.DocumentSnapshot,
    reason: 'renewal_notice' | 'review_notice',
): Promise<string | null> {
    const data = parceria.data() || {};
    const parceriaId = parceria.id;
    const organizationId = data.organization_id;
    if (!organizationId) return null;

    // Re-validação: a Parceria pode ter mudado entre o query e a escrita.
    // Pula se: extinguida, com aditivo em andamento, ou status terminal.
    if (data.extinguished === true) return null;
    if (data.current_additive_id) return null;
    if (data.status === 'Extintos') return null;

    const aditivoNumber = (data.aditivo_count || 0) + 1;
    const aditivoRef = parceria.ref.collection('aditivos').doc();
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    const nowIso = now.toISOString();

    // Escopo derivado da reason:
    //   - aviso de RENOVAÇÃO  → aditivo de PRORROGAÇÃO (amplia prazo)
    //   - aviso de REVISÃO    → aditivo de OBJETO (revisão do objeto)
    const isProrrogacao = reason === 'renewal_notice';
    const isObjeto = reason === 'review_notice';
    // Rótulo alinhado ao escopo (mesmo do fluxo manual: 'Prorrogação'/'Objeto').
    const label = isProrrogacao ? 'Prorrogação' : 'Objeto';

    const aditivoData: Record<string, unknown> = {
        id: aditivoRef.id,
        parceria_id: parceriaId,
        organization_id: organizationId,
        aditivo_number: aditivoNumber,
        aditivo_type: label,
        aditivo_type_label: label,
        // Escopo conforme o tipo de aviso (pode ser ajustado manualmente depois).
        is_prorrogacao: isProrrogacao,
        is_objeto: isObjeto,
        is_auto: true,
        auto_reason: reason,
        // Aditivo automático é criado com URGÊNCIA ligada.
        urgency_request: true,
        pgea: data.pgea || '',
        pgea_at_additive_creation: data.pgea || null,
        partnership_type_at_additive_creation: data.partnership_type || null,
        partnership_number_at_additive_creation: data.partnership_number || null,
        partnership_type: null,
        partnership_number: null,
        signature_date: null,
        validity_period: null,
        end_date: null,
        renewal_notice_date: null,
        subject: data.subject || '',
        object: data.object || '',
        parties: data.parties || '',
        responsible_user_id: null,
        responsible_user_name: null,
        responsibility_date: null,
        network_folder: '',
        observations: '',
        review_conclusion_date: null,
        third_party: null,
        status: 'Pendente',
        created_by: 'system:checkPartnershipNoticeDeadlines',
        created_at: admin.firestore.FieldValue.serverTimestamp(),
        updated_at: admin.firestore.FieldValue.serverTimestamp(),
        activity_log: [{
            date: todayStr,
            time: now.toTimeString().split(' ')[0],
            user_id: 'system',
            user_name: 'Sistema (aviso automático)',
            action:
                `Aditivo #${aditivoNumber} criado automaticamente — `
                + (reason === 'renewal_notice'
                    ? 'aviso de renovação atingido'
                    : 'aviso de revisão atingido'),
            timestamp: nowIso,
            details: { aditivo_id: aditivoRef.id, reason },
        }],
    };

    // Transação: cria o aditivo e atualiza a Parceria. Espelha o fluxo manual
    // (addAditivo): a Parceria original "desce" para "Pendente" (o aditivo é o
    // que prossegue) e o escopo do aditivo corrente é espelhado no pai (para o
    // diálogo de conclusão restringir os efeitos). Assim o aditivo automático é
    // tratado como qualquer outro.
    await db.runTransaction(async (t) => {
        const fresh = await t.get(parceria.ref);
        const fData = fresh.data() || {};
        if (fData.current_additive_id) {
            // Outra CF/instância criou no intervalo. Aborta silenciosamente.
            throw new Error('Aditivo já em andamento (race).');
        }
        t.set(aditivoRef, aditivoData);
        // Revisão periódica marcada por quem cadastrou: já agenda a próxima.
        const proxima: Record<string, string> = {};
        if (isObjeto && fData.review_notice_recurring === true) {
            const atual = String(fData.review_notice_date || '').trim();
            const base = String((fData.validity_starts_from === 'demp' ? fData.demp : fData.signature_date) || '').trim();
            const p = proximaRevisao(base, Number(fData.review_notice_period), String(fData.review_notice_period_unit || ''), atual)
                || addDurationToDate(atual, Number(fData.review_notice_period), String(fData.review_notice_period_unit || ''));
            if (p) proxima.review_notice_date = p;
        }
        t.update(parceria.ref, {
            ...proxima,
            aditivo_count: (fData.aditivo_count || 0) + 1,
            current_additive_id: aditivoRef.id,
            current_additive_prorrogacao: isProrrogacao,
            current_additive_objeto: isObjeto,
            // Marca o aviso desta data como tratado: sem isto, ao concluir o
            // aditivo sem mudar a data (revisão de objeto, ou prorrogação sem
            // prazo), a rotina da madrugada seguinte criava outro igual.
            [isProrrogacao ? 'renewal_notice_handled_date' : 'review_notice_handled_date']:
                String((isProrrogacao ? fData.renewal_notice_date : fData.review_notice_date) || '').trim() || null,
            status: 'Pendente',
            updated_at: admin.firestore.FieldValue.serverTimestamp(),
        });
    });

    return aditivoRef.id;
}

/**
 * Recalcula renewal_notice_date se o usuário mudou o período.
 * Chamado quando o admin atualiza renewal_notice_period/unit.
 *
 * O aviso acontece ANTES do termo final (é um aviso de renovação), então a
 * data é o termo final MENOS o período configurado — mesma fórmula de
 * calculateRenewalNoticeDate em src/lib/dateUtils.js.
 */
export function computeRenewalNoticeDate(
    endDate: string | null | undefined,
    period: number | null | undefined,
    unit: string | null | undefined,
): string | null {
    if (!endDate || !period || !unit) return null;
    if (!UNIDADES.has(unit)) return null;
    if (Number(period) <= 0) return null;
    return addDurationToDate(endDate, -Number(period), unit);
}

/**
 * Recalcula review_notice_date se o usuário mudou o período.
 * (Base: signature_date, ou demp se validity_starts_from === 'demp'.)
 */
export function computeReviewNoticeDate(
    signatureDate: string | null | undefined,
    demp: string | null | undefined,
    startsFrom: string | null | undefined,
    period: number | null | undefined,
    unit: string | null | undefined,
): string | null {
    if (!period || !unit) return null;
    if (!UNIDADES.has(unit)) return null;
    if (Number(period) <= 0) return null;
    const base = startsFrom === 'demp' ? demp : signatureDate;
    if (!base) return null;
    return addDurationToDate(base, Number(period), unit);
}

/**
 * Revisão periódica (opção da parceria, review_notice_recurring): a próxima
 * data, base + k períodos, depois da última tratada. Conta sempre da base para
 * o dia do mês não escorregar. Espelha calculateReviewNoticeDate em
 * src/lib/dateUtils.js. Pura, exportada para teste.
 */
export function proximaRevisao(base: string, period: number, unit: string, depoisDe: string | null): string | null {
    if (!base || !(Number(period) > 0) || !UNIDADES.has(unit)) return null;
    let k = 1;
    let d = addDurationToDate(base, Number(period), unit);
    while (depoisDe && d && d <= depoisDe && k < 1000) {
        k += 1;
        d = addDurationToDate(base, Number(period) * k, unit);
    }
    return d;
}

/**
 * Cloud Function agendada — 1x por dia às 03:00 horário de Brasília.
 *
 * Varre todas as Organizações, todas as Parcerias, e:
 *  - Se a Parceria tem renewal_notice_date <= hoje e aditivo_count==0 e
 *    status='Parcerias' e não-extinguida e renewal_notice_period > 0
 *    → cria aditivo automático (renewal_notice).
 *  - Se a Parceria tem review_notice_date <= hoje e aditivo_count==0 e
 *    status='Parcerias' e não-extinguida e review_notice_period > 0
 *    → cria aditivo automático (review_notice).
 */
export const checkPartnershipNoticeDeadlines = onSchedule(
    {
        schedule: '0 3 * * *',
        timeZone: 'America/Sao_Paulo',
        region: 'southamerica-east1',
    },
    comRegistro('checkPartnershipNoticeDeadlines', async () => {
        const db = admin.firestore();
        const now = new Date();
        const today = fmtDate(now);
        if (!today) return;

        let totalChecked = 0;
        let renewalCreated = 0;
        let reviewCreated = 0;
        const errors: string[] = [];

        try {
            // Só as parcerias com alguma data de aviso já atingida: a leitura
            // acompanha os avisos do dia, não o acervo inteiro (antes lia todos
            // os órgãos e todas as parcerias ativas toda madrugada). Faixa num
            // campo só dispensa índice composto. As datas são texto aaaa-mm-dd;
            // valor de outro tipo nunca passava na comparação de texto abaixo.
            const [renov, revis] = await Promise.all([
                db.collection('parcerias').where('renewal_notice_date', '<=', today).get(),
                db.collection('parcerias').where('review_notice_date', '<=', today).get(),
            ]);
            const candidatas = new Map<string, admin.firestore.QueryDocumentSnapshot>();
            for (const d of [...renov.docs, ...revis.docs]) {
                if (d.get('extinguished') === false) candidatas.set(d.id, d);
            }
            // Como antes: só parcerias de órgão que existe.
            const orgIds = [...new Set([...candidatas.values()].map((d) => String(d.get('organization_id') || '')))].filter(Boolean);
            const orgsExistentes = new Set<string>();
            for (const id of orgIds) {
                if ((await db.collection('organizations').doc(id).get()).exists) orgsExistentes.add(id);
            }

            {
                const parceriasSnap = { docs: [...candidatas.values()].filter((d) => orgsExistentes.has(String(d.get('organization_id')))) };
                for (const parDoc of parceriasSnap.docs) {
                    totalChecked += 1;
                    const data = parDoc.data() || {};

                    // Pular: com aditivo em andamento, em extinção.
                    if (data.current_additive_id) continue;
                    if (data.status === 'Extintos') continue;

                    const aviso = avisoDevido(data, today);
                    // === Aviso de Renovação (item 7) ===
                    // Vale SEMPRE (independe de vigência determinada/indeterminada):
                    // basta ter renewal_notice_date atingida e período configurado.
                    if (aviso === 'renewal_notice') {
                        try {
                            const aditivoId = await createAutoAditivo(db, parDoc, 'renewal_notice');
                            if (aditivoId) renewalCreated += 1;
                        } catch (e: any) {
                            errors.push(`renewal_notice ${parDoc.id}: ${e?.message || e}`);
                        }
                        continue; // não processa o outro aviso no mesmo loop
                    }

                    // === Aviso de Revisão (item 8) ===
                    if (aviso === 'review_notice') {
                        try {
                            const aditivoId = await createAutoAditivo(db, parDoc, 'review_notice');
                            if (aditivoId) reviewCreated += 1;
                        } catch (e: any) {
                            errors.push(`review_notice ${parDoc.id}: ${e?.message || e}`);
                        }
                    }
                }
            }

            logger.info(
                `[checkPartnershipNoticeDeadlines] checked=${totalChecked} renewal=${renewalCreated} review=${reviewCreated} errors=${errors.length}`,
            );
            if (errors.length > 0) {
                logger.warn(`[checkPartnershipNoticeDeadlines] errors: ${errors.slice(0, 10).join(' | ')}`);
            }
        } catch (e: any) {
            logger.error('[checkPartnershipNoticeDeadlines] fatal', e?.message || e);
            throw e; // o painel de diagnóstico registra a falha
        }
    })
);
