import React from 'react';
import { Link } from 'react-router-dom';
import { useBranding } from '@/lib/BrandingContext';
import Politica, { CanalContato, Secao } from '@/components/politicas/Politica';

// Termos publicados pela administração da plataforma (Admin › Identidade)
// substituem o texto padrão; o aceite obrigatório fica no TermosGate.
export default function Terms() {
    const { termos } = useBranding();
    if (!termos?.texto) return <TermosPadrao />;
    const data = termos.publicado_em?.toDate?.();
    return (
        <Politica
            pagina="Terms" titulo="Termos de uso"
            resumo={`Versão ${termos.versao}${data ? `, publicada em ${data.toLocaleDateString('pt-BR')}` : ''}.`}
        >
            <div className="whitespace-pre-wrap leading-relaxed text-slate-800 dark:text-slate-100">{termos.texto}</div>
        </Politica>
    );
}

function TermosPadrao() {
    return (
        <Politica
            pagina="Terms"
            titulo="Termos de uso"
            resumo="Regras para usar o SIGO. Ao entrar na plataforma, você declara que leu e concorda com estes termos e com a política de privacidade."
        >
            <Secao id="plataforma" titulo="1. A plataforma">
                <p>
                    O SIGO é uma plataforma de gestão de processos e procedimentos (consultas, expedientes, parcerias, processo
                    eletrônico, fluxo recursal, jurimetria, panorama e laboratório de IA). Ela é criada e mantida por seu autor, uma
                    pessoa física, e não é sistema oficial de nenhuma instituição. Cada órgão usuário decide quais módulos usa e quem
                    participa da sua equipe.
                </p>
                <p>
                    O autor é o titular dos direitos sobre o programa (Lei nº 9.609/1998). O uso é cedido aos órgãos de forma
                    gratuita, não exclusiva e revogável, sem transferência de titularidade, do código-fonte ou de outros direitos
                    sobre o software. Os dados registrados pertencem a cada órgão, que é o controlador deles; o autor é o operador
                    (ver a <Link to="/Privacidade#quem">política de privacidade</Link>).
                </p>
            </Secao>

            <Secao id="acesso" titulo="2. Acesso e conta">
                <ul>
                    <li>A entrada é pessoal, com conta Google ou e-mail e senha. Não compartilhe sua conta.</li>
                    <li>O acesso aos dados de um órgão depende de convite e vínculo ativo com ele; o papel, a lotação e as atribuições definidos pelo órgão limitam o que cada pessoa vê e faz.</li>
                    <li>Partes, advogados e participantes de disputas de preços acessam só o que lhes foi enviado pelo órgão, pelo portal.</li>
                    <li>Avise a administração do seu órgão se suspeitar de uso indevido da sua conta.</li>
                </ul>
            </Secao>

            <Secao id="uso" titulo="3. Uso adequado">
                <ul>
                    <li>Use a plataforma só para as atribuições do seu órgão e conforme a lei, inclusive as regras de sigilo e de proteção de dados aplicáveis.</li>
                    <li>Registre apenas os dados pessoais necessários à finalidade de cada registro.</li>
                    <li>Não tente acessar dados de outros órgãos, burlar controles de acesso ou sobrecarregar o serviço.</li>
                    <li>Quem registra responde pelo conteúdo que insere, envia ou exporta.</li>
                </ul>
            </Secao>

            <Secao id="ia" titulo="4. Inteligência artificial">
                <p>
                    O Laboratório usa inteligência artificial só quando o órgão o liga e escolhe o provedor. Respostas, sugestões e
                    análises da IA são apoio: podem conter erros, inclusive em citações de normas e fatos, e devem ser conferidas por
                    quem as usa. Nenhuma decisão é tomada só pela IA. Os dados enviados à IA seguem a{' '}
                    <Link to="/Privacidade#ia">política de privacidade</Link>.
                </p>
            </Secao>

            <Secao id="disponibilidade" titulo="5. Disponibilidade e limites">
                <ul>
                    <li>O SIGO é oferecido como está, sem garantia de funcionamento ininterrupto. Pode haver manutenção, com aviso na tela quando possível.</li>
                    <li>Prazos processuais e obrigações legais continuam sendo responsabilidade de quem os acompanha; alertas e cálculos da plataforma são auxiliares.</li>
                    <li>Os limites técnicos conhecidos estão descritos na <Link to="/Privacidade#seguranca">política de privacidade</Link>.</li>
                </ul>
                <ul>
                    <li>O autor responde, como operador, nos limites dos arts. 42 e 43 da LGPD. Não responde pelo conteúdo que os usuários inserem nem pelas decisões tomadas com base na plataforma, que cabem a quem as toma.</li>
                    <li>O suporte é prestado pelo canal da plataforma, sem prazo garantido. <CanalContato /></li>
                    <li>O órgão pode deixar de usar o SIGO a qualquer momento. O autor pode encerrar a cessão com aviso de 30 dias, ou de imediato por motivo de segurança, garantido ao órgão o tempo para exportar seus dados.</li>
                </ul>
            </Secao>

            <Secao id="mudancas" titulo="6. Mudanças">
                <p>Estes termos podem mudar. Quando a administração da plataforma publica uma nova versão com aceite obrigatório, a pessoa vê o texto novo ao entrar e só continua depois de aceitar.</p>
                <p>Aplica-se a legislação brasileira.</p>
            </Secao>
        </Politica>
    );
}
