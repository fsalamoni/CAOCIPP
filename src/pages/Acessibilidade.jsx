import React from 'react';
import Politica, { CanalContato, Secao } from '@/components/politicas/Politica';

// Declaração de acessibilidade. Fatos: scripts/e2e-acessibilidade.mjs,
// docs/DEVELOPMENT_GUIDE.md e limites conhecidos (docs/POLITICAS.md).

export default function Acessibilidade() {
    return (
        <Politica
            pagina="Acessibilidade"
            titulo="Declaração de acessibilidade"
            resumo="O SIGO busca ser usável por todas as pessoas, inclusive quem usa teclado, leitor de tela, ampliação ou alto contraste. Esta página diz o que já é feito, o que ainda falta e como relatar uma barreira."
        >
            <Secao id="referencia" titulo="1. Referência">
                <p>
                    A plataforma toma como referência as Diretrizes de Acessibilidade para Conteúdo Web (WCAG 2.1), níveis A e AA,
                    e o Modelo de Acessibilidade em Governo Eletrônico (eMAG), em atenção à Lei Brasileira de Inclusão (Lei nº
                    13.146/2015, art. 63). A conformidade não foi certificada por auditoria externa.
                </p>
            </Secao>

            <Secao id="feito" titulo="2. O que já é feito">
                <ul>
                    <li>Teste automático com o axe-core (WCAG 2.1 A e AA) nas telas principais, nos temas claro e escuro, que falha com problema sério ou crítico: nome de botão e de campo, contraste e regiões roláveis sem foco.</li>
                    <li>Tema claro e escuro, com contraste mínimo de 4,5:1 nas cores da identidade configurável.</li>
                    <li>Navegação por teclado com foco visível, rótulos para leitores de tela e página declarada em português.</li>
                    <li>Telas pensadas primeiro para o computador e ajustadas ao celular.</li>
                    <li>Documentos e relatórios exportáveis em formatos editáveis (Word, planilha, texto), além do PDF.</li>
                </ul>
            </Secao>

            <Secao id="limites" titulo="3. Limites conhecidos">
                <ul>
                    <li>Nos quadros Kanban, arrastar um cartão entre colunas ainda não tem atalho de teclado; abrir o cartão e mudar a situação pelo formulário funciona pelo teclado.</li>
                    <li>Os gráficos dos painéis (Jurimetria, Panorama, Início) ainda não foram verificados com leitor de tela.</li>
                    <li>PDFs enviados pelos usuários e documentos digitalizados podem não ser acessíveis; o SIGO gera versão de leitura com texto reconhecido (OCR), que pode conter erros.</li>
                    <li>Não houve teste com usuários de tecnologia assistiva.</li>
                </ul>
            </Secao>

            <Secao id="relatar" titulo="4. Como relatar uma barreira">
                <p>Se algo impedir você de usar o SIGO, informe a tela, o que tentou fazer e a tecnologia assistiva usada.</p>
                <p><CanalContato /> O relato recebe resposta com a correção prevista ou uma alternativa de acesso, e as barreiras confirmadas entram nos limites conhecidos acima até serem corrigidas.</p>
            </Secao>
        </Politica>
    );
}
