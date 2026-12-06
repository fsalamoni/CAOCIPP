import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { REGION, assertPlatformAdmin, writePlatformAudit } from './helpers';
import { FLAG_LABORATORIO, labDoOrgao, mesclarPlataforma, nomeSimples } from '../shared/laboratorio';
import { FERRAMENTAS, InvalidoPerso, NOME_FERRAMENTA, persoDe, persoLimpa } from '../shared/labPerso';
import { DONO_PLATAFORMA } from '../shared/labProvedores';
import { RESERVADA_APOIO, apoioConcedido } from '../shared/labApoio';

/**
 * platformLaboratorio — controles do super-admin sobre o Laboratório (docs/LABORATORIO.md).
 *
 * - obter:      chave geral, órgãos autorizados, situação (piloto/definitivo),
 *               pausa de emergência, nomes e o estado de cada órgão. Não lê
 *               conteúdo de acervo nem conversas: só números e situação.
 * - salvar:     chave geral (flag `laboratorio_enabled`), quem pode ligar, situação e nomes.
 * - emergencia: pausa (ou retoma) o Laboratório em todos os órgãos, com motivo.
 * - agir:       para (ou retoma) o que age sozinho em todos os órgãos e liga a chave
 *               "irreversíveis em ações automáticas" (etapa 14; começa desligada).
 * - biblioteca_obter / biblioteca_salvar: biblioteca de agentes, skills e pipelines (e perfis)
 *               que os órgãos copiam (etapa 9). Sem modelos nem documentos: são de cada órgão.
 * - operacao, saude, ripd, excluir_dados: operação da plataforma (etapa 15, laboratorioOperacao.ts).
 * - reservada:  concede ou revoga, por órgão, uma função reservada (hoje só a análise preliminar,
 *               docs/ANALISE_PRELIMINAR.md). Revogar esconde as telas e recusa pedidos; não apaga nada.
 *
 * platformConfig/laboratorio fica fechado ao navegador; o nome do módulo vai em
 * platformConfig/branding.modulos.laboratorio (público, lido pelo BrandingContext).
 */

interface Pedido {
    action?: 'obter' | 'salvar' | 'emergencia' | 'agir' | 'biblioteca_obter' | 'biblioteca_salvar' | 'operacao' | 'saude' | 'ripd' | 'excluir_dados' | 'reservada';
    funcao?: string;
    conceder?: boolean;
    mes?: string;
    dias?: number;
    orgId?: string;
    confirmacao?: string;
    parado?: boolean;
    irreversiveis_automaticas?: boolean;
    biblioteca?: unknown;
    disponivel?: boolean;
    orgaos_modo?: string;
    orgaos?: unknown;
    situacao?: string;
    nome?: string;
    nome_acervo?: string;
    ativa?: boolean;
    motivo?: string;
}

export const platformLaboratorio = onCall<Pedido>({ region: REGION, timeoutSeconds: 300, memory: '512MiB' }, async (request) => {
    const ator = await assertPlatformAdmin(request);
    const db = admin.firestore();
    const cfgRef = db.collection('platformConfig').doc('laboratorio');
    const flagsRef = db.collection('platformConfig').doc('featureFlags');
    const brandRef = db.collection('platformConfig').doc('branding');
    const p = request.data || {};

    if (p.action === 'obter') {
        const [cfg, flags, brand, orgs] = await Promise.all([
            cfgRef.get(), flagsRef.get(), brandRef.get(),
            db.collection('organizations').select('name', 'laboratorio', 'platform_suspension').limit(1000).get(),
        ]);
        const plataforma = mesclarPlataforma(cfg.data());
        const reservadas = cfg.data()?.reservadas;
        return {
            reservadas: { [RESERVADA_APOIO]: { orgaos: (reservadas?.[RESERVADA_APOIO]?.orgaos || []).filter((x: unknown) => typeof x === 'string') } },
            disponivel: flags.data()?.flags?.[FLAG_LABORATORIO] === true,
            ...plataforma,
            nome: brand.data()?.modulos?.laboratorio?.nome || '',
            nome_acervo: brand.data()?.modulos?.laboratorio?.acervo || '',
            orgs: orgs.docs.map((d) => {
                const lab = labDoOrgao(d.data());
                return {
                    id: d.id,
                    nome: String(d.data().name || d.id),
                    autorizado: plataforma.orgaos_modo === 'todos' || plataforma.orgaos.includes(d.id),
                    ligado: lab.ativo,
                    acervo: lab.acervo.ativo,
                    assistente: lab.assistente.ativo,
                    suspenso: d.data().platform_suspension?.ativa === true,
                    apoio: apoioConcedido(reservadas, d.id),
                };
            }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
        };
    }

    if (p.action === 'salvar') {
        const orgaos = Array.isArray(p.orgaos) ? [...new Set(p.orgaos.filter((x): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x)))] : [];
        if (orgaos.length > 1000) throw new HttpsError('invalid-argument', 'Lista de órgãos grande demais.');
        const cfg = {
            orgaos_modo: p.orgaos_modo === 'todos' ? 'todos' : 'lista',
            orgaos,
            situacao: p.situacao === 'definitivo' ? 'definitivo' : 'piloto',
        };
        const nome = nomeSimples(p.nome || 'Laboratório', 'Nome do módulo');
        const nomeAcervo = nomeSimples(p.nome_acervo || 'Acervo', 'Nome do acervo');
        const disponivel = p.disponivel === true;
        await Promise.all([
            cfgRef.set({ ...cfg, atualizado_em: FieldValue.serverTimestamp(), atualizado_por: ator.name }, { merge: true }),
            flagsRef.set({ flags: { [FLAG_LABORATORIO]: disponivel }, updated_at: FieldValue.serverTimestamp(), updated_by: ator.name, updated_by_uid: ator.uid }, { merge: true }),
            brandRef.set({ modulos: { laboratorio: { nome, acervo: nomeAcervo } } }, { merge: true }),
        ]);
        await writePlatformAudit(ator.uid, ator.name, 'PLATFORM_LABORATORIO_UPDATED', {
            disponivel, orgaos_modo: cfg.orgaos_modo, orgaos: orgaos.length, situacao: cfg.situacao, nome, nome_acervo: nomeAcervo,
        });
        return { success: true };
    }

    if (p.action === 'emergencia') {
        const ativa = p.ativa === true;
        const motivo = String(p.motivo || '').trim().slice(0, 300);
        if (ativa && !motivo) throw new HttpsError('invalid-argument', 'Escreva o motivo da pausa (aparece para os órgãos).');
        await cfgRef.set({ emergencia: { ativa, motivo: ativa ? motivo : '', em: FieldValue.serverTimestamp(), por: ator.name } }, { merge: true });
        await writePlatformAudit(ator.uid, ator.name, ativa ? 'PLATFORM_LABORATORIO_PAUSADO' : 'PLATFORM_LABORATORIO_RETOMADO', { motivo });
        return { success: true };
    }

    // Etapa 14: o que age sozinho (ações automáticas, scripts, Conector de PC e o modo automático das conversas).
    if (p.action === 'agir') {
        const parado = p.parado === true;
        const motivo = String(p.motivo || '').trim().slice(0, 300);
        if (parado && !motivo) throw new HttpsError('invalid-argument', 'Escreva o motivo da parada (aparece para os órgãos).');
        const agir = { parado, motivo: parado ? motivo : '', irreversiveis_automaticas: p.irreversiveis_automaticas === true };
        await cfgRef.set({ agir: { ...agir, em: FieldValue.serverTimestamp(), por: ator.name } }, { merge: true });
        await writePlatformAudit(ator.uid, ator.name, 'PLATFORM_LABORATORIO_AGIR', agir);
        return { success: true };
    }

    if (p.action === 'biblioteca_obter' || p.action === 'biblioteca_salvar') {
        const ref = db.collection('labConfig').doc(DONO_PLATAFORMA);
        if (p.action === 'biblioteca_obter') return { biblioteca: persoDe((await ref.get()).data()?.biblioteca), ferramentas: FERRAMENTAS.map((id) => ({ id, nome: NOME_FERRAMENTA[id] })) };
        let bib;
        try { bib = persoLimpa(p.biblioteca, null); } catch (e) {
            if (e instanceof InvalidoPerso) throw new HttpsError('invalid-argument', e.message);
            throw e;
        }
        await ref.set({ biblioteca: bib }, { merge: true });
        await writePlatformAudit(ator.uid, ator.name, 'PLATFORM_LABORATORIO_BIBLIOTECA', { agentes: bib.agentes.length, skills: bib.skills.length, pipelines: bib.pipelines.length, perfis: bib.perfis.length });
        return { success: true, biblioteca: bib };
    }

    // Função reservada (docs/ANALISE_PRELIMINAR.md): só o super-admin concede, órgão a órgão.
    if (p.action === 'reservada') {
        if (p.funcao !== RESERVADA_APOIO) throw new HttpsError('invalid-argument', 'Função reservada desconhecida.');
        const orgId = String(p.orgId || '');
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(orgId)) throw new HttpsError('invalid-argument', 'Órgão inválido.');
        const org = await db.collection('organizations').doc(orgId).get();
        if (!org.exists) throw new HttpsError('not-found', 'Órgão não encontrado.');
        const conceder = p.conceder === true;
        const motivo = String(p.motivo || '').trim().slice(0, 300);
        await cfgRef.set({
            reservadas: {
                [RESERVADA_APOIO]: {
                    orgaos: conceder ? FieldValue.arrayUnion(orgId) : FieldValue.arrayRemove(orgId),
                    em: FieldValue.serverTimestamp(),
                    por: ator.name,
                },
            },
        }, { merge: true });
        await writePlatformAudit(ator.uid, ator.name, conceder ? 'PLATFORM_RESERVADA_CONCEDIDA' : 'PLATFORM_RESERVADA_REVOGADA', {
            funcao: RESERVADA_APOIO, orgId, orgNome: String(org.data()?.name || orgId), motivo,
        });
        return { success: true };
    }

    // Etapa 15: operação (uso e custo por órgão, saúde dos modelos, RIPD, exclusão dos dados de um órgão).
    if (['operacao', 'saude', 'ripd', 'excluir_dados'].includes(String(p.action))) {
        const { acaoOperacao } = await import('./laboratorioOperacao');
        return acaoOperacao(db, ator, p as Record<string, unknown>);
    }

    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
});
