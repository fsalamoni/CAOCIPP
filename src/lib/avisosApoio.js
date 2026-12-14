// Avisos × observações da análise preliminar (espelho de functions-v2/src/laboratorio/apoioMotor.ts, que desde
// 14/12/2026 grava os dois separados). Análises antigas tinham tudo em `avisos`: os pontos de revisão conhecidos
// viram observação na tela, sem alarme.
const OBSERVACAO = /modelo de estilo|conferência apontou|entre aspas não conferem|checagem da peça apontou|não foi achado palavra por palavra|não achei .* semelhantes|"não pertinente" numa versão anterior|com restrição de acesso ficaram de fora|tirado do relatório|a triagem, que leu o documento inteiro/i;

/** Avisos (falhou ou ficou incompleto, em amarelo) e observações (pontos de revisão). */
export function separarAvisos(a) {
    const todos = a?.avisos || [];
    return {
        avisos: todos.filter((x) => !OBSERVACAO.test(x)),
        obs: [...new Set([...(a?.observacoes || []), ...todos.filter((x) => OBSERVACAO.test(x))])],
    };
}
