/**
 * Fechamento do mês pelo modo extensão (docs/AUTOMACOES_TRIBUNAL.md). A tela do SIGO conduz a
 * leitura com o login da pessoa no SIGO: confere a extensão e o login no eproc, reserva um júri,
 * pede à extensão que o leia e entrega o resultado. A extensão nunca fala com o servidor do SIGO.
 * A conversa com a extensão passa por window.postMessage (a ponte da extensão roda nesta página).
 */

/** Versão da extensão que este SIGO espera. */
// Os leitores do eproc vão dentro da extensão: abaixo disto ela lê com regras que já sabemos erradas.
export const EXTENSAO_MINIMA = '1.0.3';

/** a < b em versão x.y.z (vazio conta como antiga). */
export function versaoMenor(a, b) {
    const pa = String(a || '0').split('.').map(Number);
    const pb = String(b).split('.').map(Number);
    for (let i = 0; i < 3; i++) {
        if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) < (pb[i] || 0);
    }
    return false;
}

/** Pede algo à extensão; rejeita com "sem_extensao" se ninguém responder no tempo. */
export function pedirExtensao(tipo, dados = null, tempo = 10_000, janela = window) {
    return new Promise((ok, erro) => {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const ouvir = (ev) => {
            const m = ev.data;
            if (ev.source !== janela || ev.origin !== janela.location.origin || m?.sigoEproc !== 'resposta' || m.id !== id) return;
            clearTimeout(t);
            janela.removeEventListener('message', ouvir);
            ok(m.resposta || {});
        };
        const t = setTimeout(() => { janela.removeEventListener('message', ouvir); erro(new Error('sem_extensao')); }, tempo);
        janela.addEventListener('message', ouvir);
        janela.postMessage({ sigoEproc: 'pedido', id, tipo, dados }, janela.location.origin);
    });
}

/**
 * Avisa a versão da extensão sempre que a ponte dela carrega nesta página (por exemplo, logo depois
 * de instalar ou atualizar a extensão, sem recarregar o SIGO). Devolve a função que para de ouvir.
 */
export function ouvirExtensaoPronta(aoAvisar, janela = window) {
    const ouvir = (ev) => {
        const m = ev.data;
        if (ev.source !== janela || ev.origin !== janela.location.origin || m?.sigoEproc !== 'pronta') return;
        aoAvisar(String(m.versao || ''));
    };
    janela.addEventListener('message', ouvir);
    return () => janela.removeEventListener('message', ouvir);
}

const SEM_EXTENSAO ='A extensão “SIGO — leitor do eproc” não respondeu neste navegador. Instale-a (veja a Central de ajuda) ou recarregue a página.';

/**
 * Lê a fila da leitura, um júri por vez, até `deveParar()` ou a leitura deixar de estar em andamento.
 * servidor(action, extra) chama jurisFechamento com esta leitura; pedir(tipo, dados, tempo) fala com a
 * extensão; avisar(texto, tipo) mostra o andamento ('info' | 'problema'); esperar(ms) dorme.
 * Problema passageiro (sem login, extensão fora, sem resposta) não vira erro do júri: a reserva vence
 * sozinha em 5 minutos e o júri volta para a fila.
 */
export async function lerPelaExtensao({ servidor, pedir, avisar, deveParar, esperar }) {
    const versao = await pedir('versao', null, 3000).catch(() => null);
    if (!versao?.versao) { avisar(SEM_EXTENSAO, 'problema'); return 'sem_extensao'; }
    if (versaoMenor(versao.versao, EXTENSAO_MINIMA)) {
        avisar(`A extensão deste navegador é a versão ${versao.versao}; o SIGO precisa da ${EXTENSAO_MINIMA} ou mais nova. Atualize-a.`, 'problema');
        return 'extensao_antiga';
    }
    const { leitor } = await servidor('proximo', { sondar: true });
    const intervalo = Math.max(3, Number(leitor?.intervaloSegundos) || 8) * 1000;
    while (!deveParar()) {
        const st = await pedir('estado', { eprocUrl: leitor.eprocUrl, campo: leitor.campoPesquisa }, 15_000)
            .catch(() => ({ problema: 'sem_extensao', mensagem: SEM_EXTENSAO }));
        if (st.problema || !st.ok) {
            avisar(st.mensagem || 'A extensão não está pronta.', 'problema');
            await esperar(5000);
            continue;
        }
        if (deveParar()) break;
        const { item } = await servidor('proximo');
        if (!item) {
            // Nada livre agora (um júri pode estar reservado e esperando a reserva vencer).
            avisar('Nenhum júri livre na fila agora; confiro de novo em 30 segundos.', 'info');
            await esperar(30_000);
            continue;
        }
        const quando = String(item.data_juri).split('-').reverse().join('/');
        avisar(`Lendo ${item.numero_processo} (júri de ${quando})…`, 'info');
        const r = await pedir('ler', { item, leitor }, 5 * 60_000)
            .catch(() => ({ problema: 'sem_resposta', mensagem: 'A extensão não respondeu a tempo; o júri volta para a fila em 5 minutos.' }));
        if (r.proposta || r.erro) {
            await servidor('receber', { itemId: item.id, ...(r.proposta ? { proposta: r.proposta } : { erro: String(r.erro).slice(0, 300) }) });
            avisar(r.erro ? `${item.numero_processo}: ${r.erro}` : `${item.numero_processo} lido.`, r.erro ? 'problema' : 'info');
            await esperar(intervalo);
        } else {
            avisar(r.mensagem || 'A extensão não leu este júri; ele volta para a fila em 5 minutos.', 'problema');
            await esperar(5000);
        }
    }
    return 'parado';
}
