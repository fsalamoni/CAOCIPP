// Laboratório (docs/LABORATORIO.md): regras puras de liga/desliga, autorização
// da plataforma e nomes. Sem Firestore aqui, para o teste rodar sem emulador.
import { HttpsError } from 'firebase-functions/v2/https';

/** Chave da funcionalidade em platformConfig/featureFlags (o super-admin liga em Funcionalidades ou no painel do Laboratório). */
export const FLAG_LABORATORIO = 'laboratorio_enabled';

/** Versão do termo de aceite. Subir a versão faz o administrador aceitar de novo para religar. */
export const TERMO_VERSAO = 1;

/** Termo que o administrador do órgão aceita para ligar o módulo (o mesmo texto aparece na tela). */
export const TERMO_TEXTO = [
    'O Laboratório está em fase piloto.',
    'Quando um provedor de inteligência artificial for configurado, o conteúdo dos documentos e das perguntas enviados ao Acervo e ao Assistente vai a esse provedor para ser processado, conforme o contrato do órgão (ou da plataforma, se autorizado) com ele.',
    'Nada usa inteligência artificial sem provedor, chave e orçamento configurados. Sem orçamento, nenhuma chamada é feita.',
    'O custo é cobrado pelo provedor na conta de quem é dono da chave.',
    'Recomenda-se começar com documentos sem dados pessoais sensíveis até o Relatório de Impacto à Proteção de Dados (RIPD) ser concluído.',
    'O módulo pode ser desligado a qualquer momento nesta mesma tela. Desligar não apaga nada.',
];

export type Situacao = 'piloto' | 'definitivo';

export interface LabPlataforma {
    /** 'todos': qualquer órgão pode ligar; 'lista': só os órgãos em `orgaos`. */
    orgaos_modo: 'todos' | 'lista';
    orgaos: string[];
    situacao: Situacao;
    emergencia: { ativa: boolean; motivo: string };
    /**
     * Etapa 14 (D6): ações automáticas e scripts. `parado` para tudo o que age sozinho em todos os órgãos
     * (as conversas seguem, só propondo); `irreversiveis_automaticas` (começa desligada) deixa o modo
     * "Executar tudo" de uma ação automática executar ações irreversíveis.
     */
    agir: { parado: boolean; motivo: string; irreversiveis_automaticas: boolean };
}

export const PLATAFORMA_PADRAO: LabPlataforma = Object.freeze({
    orgaos_modo: 'lista',
    orgaos: [],
    situacao: 'piloto',
    emergencia: { ativa: false, motivo: '' },
    agir: { parado: false, motivo: '', irreversiveis_automaticas: false },
}) as LabPlataforma;

export const SUBMODULOS = ['acervo', 'assistente', 'agente_tela'] as const;
export type Submodulo = typeof SUBMODULOS[number];

/** Junta o salvo com o padrão (doc ausente = padrão: piloto, nenhum órgão autorizado). */
export function mesclarPlataforma(salvo: Record<string, any> | undefined | null): LabPlataforma {
    const s = salvo || {};
    return {
        orgaos_modo: s.orgaos_modo === 'todos' ? 'todos' : 'lista',
        orgaos: Array.isArray(s.orgaos) ? s.orgaos.filter((x: unknown) => typeof x === 'string') : [],
        situacao: s.situacao === 'definitivo' ? 'definitivo' : 'piloto',
        emergencia: { ativa: s.emergencia?.ativa === true, motivo: String(s.emergencia?.motivo || '') },
        agir: { parado: s.agir?.parado === true, motivo: String(s.agir?.motivo || ''), irreversiveis_automaticas: s.agir?.irreversiveis_automaticas === true },
    };
}

export const orgAutorizado = (p: LabPlataforma, orgId: string): boolean =>
    p.orgaos_modo === 'todos' || p.orgaos.includes(orgId);

/**
 * Por que o órgão não pode usar o Laboratório agora (null = pode).
 * A ordem dá a explicação mais útil primeiro.
 */
export function motivoBloqueio(args: { flagLigada: boolean; plataforma: LabPlataforma; orgId: string; orgSuspensa: boolean }): string | null {
    if (!args.flagLigada) return 'O Laboratório não está disponível na plataforma no momento.';
    if (args.orgSuspensa) return 'O órgão está suspenso pela administração da plataforma.';
    if (!orgAutorizado(args.plataforma, args.orgId)) return 'Este órgão ainda não foi autorizado pela administração da plataforma a usar o Laboratório.';
    if (args.plataforma.emergencia.ativa) return `O Laboratório foi pausado pela administração da plataforma${args.plataforma.emergencia.motivo ? `: ${args.plataforma.emergencia.motivo}` : '.'}`;
    return null;
}

export interface LabOrgao {
    ativo: boolean;
    acervo: { ativo: boolean };
    assistente: { ativo: boolean };
    agente_tela: { ativo: boolean };
}

/**
 * IA do órgão (docs/IA_DO_ORGAO.md): serviço comum a todos os módulos, separado do Laboratório.
 * `organizations.ia.ativo` manda quando existe; sem ele, vale o Laboratório (órgãos de antes da separação).
 */
/** Quem configura a IA do órgão (orgIA e laboratorioIA): a atribuição própria ou quem já configurava o Laboratório. */
export const PERMISSOES_IA = ['configure_ia', 'configure_laboratorio'] as const;
export const MOTIVO_IA_DESLIGADA = 'A inteligência artificial está desligada neste órgão (Painel Administrativo › Inteligência artificial).';
export function iaDoOrgao(org: Record<string, any> | undefined | null): { ativo: boolean; explicita: boolean } {
    const v = org?.ia?.ativo;
    return typeof v === 'boolean' ? { ativo: v, explicita: true } : { ativo: org?.laboratorio?.ativo === true, explicita: false };
}

/** Estado do órgão a partir do documento (ausente = tudo desligado). */
export function labDoOrgao(org: Record<string, any> | undefined | null): LabOrgao {
    const l = org?.laboratorio || {};
    return {
        ativo: l.ativo === true,
        acervo: { ativo: l.acervo?.ativo === true },
        assistente: { ativo: l.assistente?.ativo === true },
        agente_tela: { ativo: l.agente_tela?.ativo === true },
    };
}

/** Aplica o pedido de liga/desliga dos submódulos. O agente na tela exige o assistente. */
export function aplicarSubmodulos(atual: LabOrgao, pedido: Record<string, unknown>): LabOrgao {
    const prox = { ...atual };
    for (const k of SUBMODULOS) {
        if (typeof pedido[k] === 'boolean') prox[k] = { ativo: pedido[k] as boolean };
    }
    if (!prox.assistente.ativo) prox.agente_tela = { ativo: false };
    return prox;
}

/** Texto simples de nome (sem marcação), obrigatório, até `max` caracteres. */
export function nomeSimples(v: unknown, campo: string, max = 40): string {
    const s = String(v ?? '').replace(/\s+/g, ' ').trim();
    if (!s) throw new HttpsError('invalid-argument', `Preencha: ${campo}.`);
    if (s.length > max) throw new HttpsError('invalid-argument', `${campo}: até ${max} caracteres.`);
    if (/[<>{}]/.test(s)) throw new HttpsError('invalid-argument', `${campo}: use só texto, sem os sinais < > { }.`);
    return s;
}
