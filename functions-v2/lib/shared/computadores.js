"use strict";
// Computadores do órgão (docs/COMPUTADORES.md): o Conector de PC deixou de ser parte do
// Laboratório. Ligar, parear e revogar valem para qualquer módulo; o que cada computador faz
// depende do módulo que o usa (capacidades abaixo). Regras puras, testadas em test/computadores.test.js.
Object.defineProperty(exports, "__esModule", { value: true });
exports.secaoDisponivel = exports.ACOES_COMPUTADORES = exports.PERMISSOES_CONFIGURAR = void 0;
exports.capacidadesDosComputadores = capacidadesDosComputadores;
const laboratorio_1 = require("./laboratorio");
const fechamentoConfig_1 = require("./tribunal/fechamentoConfig");
/** Quem configura a seção: a atribuição nova ou quem já configurava o Laboratório. */
exports.PERMISSOES_CONFIGURAR = ['configure_integracoes', 'configure_laboratorio'];
/** Ações do servidor sobre computadores (orgComputadores; laboratorioAutomacoes repassa as mesmas). */
exports.ACOES_COMPUTADORES = new Set([
    'emergencia', 'pc_config', 'pc_orgao', 'pc_meus', 'pc_codigo', 'pc_revogar', 'pc_politica', 'pc_decidir', 'pc_desfazer',
]);
/**
 * O que os computadores do órgão podem fazer hoje, por módulo. Só entra a capacidade cuja
 * flag da plataforma está ligada; `falta` diz o primeiro passo que a deixa desligada.
 */
function capacidadesDosComputadores({ flags, org, jurimetriaAtiva, fechamento }) {
    const out = [];
    if (flags[fechamentoConfig_1.FLAG_AUTOMACOES_TRIBUNAL] === true) {
        const falta = !jurimetriaAtiva ? 'A Jurimetria está desligada no órgão.'
            : !fechamento.ativo ? 'Ligue o fechamento do mês em Jurimetria › Fechamento do mês.'
                : !fechamento.modos.pc ? 'Permita o modo "Conector de PC" em Jurimetria › Fechamento do mês.' : '';
        out.push({ id: 'eproc', nome: 'Leitura do eproc no fechamento do mês', onde: 'Jurimetria', ligada: !falta, falta });
    }
    if (flags[laboratorio_1.FLAG_LABORATORIO] === true) {
        const lab = (0, laboratorio_1.labDoOrgao)(org);
        const faltaPastas = !lab.ativo ? 'O Laboratório está desligado.' : !lab.acervo.ativo ? 'O Acervo do Laboratório está desligado.' : '';
        out.push({ id: 'pastas', nome: 'Pastas da rede no acervo', onde: 'Laboratório › Acervo', ligada: !faltaPastas, falta: faltaPastas });
        const faltaScripts = !lab.ativo ? 'O Laboratório está desligado.' : !lab.assistente.ativo ? 'O Assistente do Laboratório está desligado.' : '';
        out.push({ id: 'scripts', nome: 'Scripts de computador', onde: 'Laboratório › Automação', ligada: !faltaScripts, falta: faltaScripts });
    }
    return out;
}
/** A seção existe quando ao menos um módulo que usa computador está liberado na plataforma. */
const secaoDisponivel = (flags) => flags[fechamentoConfig_1.FLAG_AUTOMACOES_TRIBUNAL] === true || flags[laboratorio_1.FLAG_LABORATORIO] === true;
exports.secaoDisponivel = secaoDisponivel;
//# sourceMappingURL=computadores.js.map