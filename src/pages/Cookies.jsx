import React from 'react';
import { Link } from 'react-router-dom';
import Politica, { Secao } from '@/components/politicas/Politica';

// Política de cookies e armazenamento local. Inventário conferido no código
// (grep de localStorage/sessionStorage em src/); ver docs/POLITICAS.md.

const LOCAL = [
    ['Aparência', 'Tema claro ou escuro e menu lateral recolhido.'],
    ['Preferências de tela', 'Colunas visíveis, ordem, filtros e itens por página das tabelas e painéis, guardados por órgão; cartões e avisos que a pessoa fechou ou dispensou.'],
    ['Última busca', 'Termo digitado na busca de Consultas, Expedientes e Parcerias (pode ser um número de registro), para reabrir a tabela no mesmo ponto.'],
    ['Leitura dos autos', 'Quais documentos a pessoa já marcou como lidos no leitor dos autos.'],
    ['Rascunhos', 'Rascunho de proposta de rito ainda não enviado, para não perder o que foi digitado.'],
    ['Entrada por e-mail', 'O e-mail digitado ao pedir o link de entrada, para concluir a entrada quando o link é aberto no mesmo navegador.'],
    ['Assistente', 'Posição e preferências do assistente na tela e da barra de tarefas.'],
];

const SESSAO = [
    ['Verificação em duas etapas', 'Marca que o código já foi conferido nesta aba, para não pedir de novo a cada página.'],
    ['Navegação', 'Último processo aberto na lista, comunicações adiadas e rascunho de página do acervo, enquanto a aba estiver aberta.'],
    ['Atualização do site', 'Evita recarregar a página em repetição quando sai uma versão nova.'],
];

function Tabela({ titulo, linhas }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
                <caption className="sr-only">{titulo}</caption>
                <thead>
                    <tr className="border-b border-slate-300 dark:border-slate-600 text-left">
                        <th scope="col" className="py-2 pr-4 font-semibold">Uso</th>
                        <th scope="col" className="py-2 font-semibold">O que guarda</th>
                    </tr>
                </thead>
                <tbody>
                    {linhas.map(([u, o]) => (
                        <tr key={u} className="border-b border-slate-200 dark:border-slate-700 align-top">
                            <td className="py-2 pr-4 whitespace-nowrap">{u}</td><td className="py-2">{o}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

export default function Cookies() {
    return (
        <Politica
            pagina="Cookies"
            titulo="Cookies e armazenamento no navegador"
            resumo="O SIGO não usa cookies de publicidade, de rastreamento nem de análise de audiência. O que fica no seu navegador serve só para o site funcionar e lembrar preferências."
        >
            <Secao id="cookies" titulo="1. Cookies">
                <p>O próprio SIGO não grava cookies. Cookies podem ser gravados por serviços do Google que o SIGO usa para funcionar:</p>
                <ul>
                    <li><strong>Entrada com conta Google</strong> (Firebase Authentication): a janela de entrada do Google usa os cookies da sua conta Google, sob a política do Google.</li>
                    <li><strong>Google reCAPTCHA v3</strong>, quando a proteção App Check está ativa: avalia se o acesso vem do site do SIGO e pode gravar cookies próprios do Google.</li>
                </ul>
                <p>Por serem necessários à entrada e à segurança, esses cookies não dependem de consentimento para publicidade; bloqueá-los no navegador pode impedir a entrada.</p>
            </Secao>

            <Secao id="sessao" titulo="2. Sessão de acesso">
                <p>O Firebase Authentication guarda a sessão de quem entrou no armazenamento do navegador (IndexedDB), para não pedir a entrada a cada visita. Ela sai quando você clica em Sair.</p>
            </Secao>

            <Secao id="local" titulo="3. Armazenamento local (localStorage)">
                <p>Fica no seu navegador até você limpar os dados do site. Não vai ao servidor e não é lido por outros sites.</p>
                <Tabela titulo="Itens do armazenamento local" linhas={LOCAL} />
            </Secao>

            <Secao id="aba" titulo="4. Armazenamento da aba (sessionStorage)">
                <p>Some quando a aba é fechada.</p>
                <Tabela titulo="Itens do armazenamento da aba" linhas={SESSAO} />
            </Secao>

            <Secao id="controle" titulo="5. Como controlar">
                <ul>
                    <li>Use <strong>Sair</strong> ao terminar, sobretudo em computador compartilhado.</li>
                    <li>Para apagar tudo, limpe os dados do site nas configurações do navegador. O SIGO continua funcionando, só esquece as preferências.</li>
                    <li>Em computador compartilhado, prefira uma janela anônima: o armazenamento some ao fechá-la.</li>
                </ul>
                <p>Veja também a <Link to="/Privacidade">política de privacidade</Link>.</p>
            </Secao>
        </Politica>
    );
}
