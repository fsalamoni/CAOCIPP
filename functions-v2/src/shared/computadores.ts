// Computadores do órgão (docs/COMPUTADORES.md): o Conector de PC deixou de ser parte do
// Laboratório. Ligar, parear e revogar valem para qualquer módulo; o que cada computador faz
// depende do módulo que o usa (capacidades abaixo). Regras puras, testadas em test/computadores.test.js.

import { FLAG_LABORATORIO, labDoOrgao } from './laboratorio';
import { FLAG_AUTOMACOES_TRIBUNAL } from './tribunal/fechamentoConfig';

/** Quem configura a seção: a atribuição nova ou quem já configurava o Laboratório. */
export const PERMISSOES_CONFIGURAR = ['configure_integracoes', 'configure_laboratorio'] as const;

/** Ações do servidor sobre computadores (orgComputadores; laboratorioAutomacoes repassa as mesmas). */
export const ACOES_COMPUTADORES = new Set([
    'emergencia', 'pc_config', 'pc_orgao', 'pc_meus', 'pc_codigo', 'pc_revogar', 'pc_politica', 'pc_decidir', 'pc_desfazer',
]);

export interface Capacidade { id: 'eproc' | 'pastas' | 'scripts'; nome: string; onde: string; ligada: boolean; falta: string }

interface Entrada {
    flags: Record<string, unknown>;
    org: Record<string, any> | null | undefined;
    jurimetriaAtiva: boolean;
    fechamento: { ativo: boolean; modos: { pc: boolean } };
}

/**
 * O que os computadores do órgão podem fazer hoje, por módulo. Só entra a capacidade cuja
 * flag da plataforma está ligada; `falta` diz o primeiro passo que a deixa desligada.
 */
export function capacidadesDosComputadores({ flags, org, jurimetriaAtiva, fechamento }: Entrada): Capacidade[] {
    const out: Capacidade[] = [];
    if (flags[FLAG_AUTOMACOES_TRIBUNAL] === true) {
        const falta = !jurimetriaAtiva ? 'A Jurimetria está desligada no órgão.'
            : !fechamento.ativo ? 'Ligue o fechamento do mês em Jurimetria › Fechamento do mês.'
                : !fechamento.modos.pc ? 'Permita o modo "Conector de PC" em Jurimetria › Fechamento do mês.' : '';
        out.push({ id: 'eproc', nome: 'Leitura do eproc no fechamento do mês', onde: 'Jurimetria', ligada: !falta, falta });
    }
    if (flags[FLAG_LABORATORIO] === true) {
        const lab = labDoOrgao(org);
        const faltaPastas = !lab.ativo ? 'O Laboratório está desligado.' : !lab.acervo.ativo ? 'O Acervo do Laboratório está desligado.' : '';
        out.push({ id: 'pastas', nome: 'Pastas da rede no acervo', onde: 'Laboratório › Acervo', ligada: !faltaPastas, falta: faltaPastas });
        const faltaScripts = !lab.ativo ? 'O Laboratório está desligado.' : !lab.assistente.ativo ? 'O Assistente do Laboratório está desligado.' : '';
        out.push({ id: 'scripts', nome: 'Scripts de computador', onde: 'Laboratório › Automação', ligada: !faltaScripts, falta: faltaScripts });
    }
    return out;
}

/** A seção existe quando ao menos um módulo que usa computador está liberado na plataforma. */
export const secaoDisponivel = (flags: Record<string, unknown>) => flags[FLAG_AUTOMACOES_TRIBUNAL] === true || flags[FLAG_LABORATORIO] === true;
