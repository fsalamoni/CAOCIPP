import { useEffect, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { toast } from 'sonner';
import { db } from '@/config/firebase';

/** Id de documento aceito em `?abrir` (um só segmento do caminho). */
const idValido = (id) => id.length <= 1500 && !id.includes('/') && id !== '.' && id !== '..';

/**
 * Abre o registro pedido em `?abrir=<id>` (link do processo eletrônico, da busca).
 * Espera a aba estar com o órgão do endereço (`?id`). Procura na lista já carregada;
 * se não estiver nela (paginação), lê o documento, conferindo o órgão (as regras do
 * Firestore continuam decidindo quem lê).
 *
 * Com `aberto` (id da ficha aberta agora, ou null) e `fechar`, a ficha também entra no
 * histórico do navegador: abrir pela lista acrescenta `?abrir=<id>` ao endereço, a seta
 * do navegador fecha a ficha (e a seta de avançar a reabre), e fechar pela tela volta à
 * entrada anterior em vez de empilhar outra. Sem eles, o parâmetro sai do endereço ao abrir.
 */
export function useAbrirDaUrl({ lista, colecao, orgId, carregando, abrir, aberto = null, fechar }) {
    const [params, setParams] = useSearchParams();
    const navigate = useNavigate();
    const location = useLocation();
    const id = params.get('abrir');
    const orgDaUrl = params.get('id');
    const noHistorico = typeof fechar === 'function';
    const feito = useRef(null);
    // Id da ficha que já está aberta E no endereço (para saber quando a seta do navegador a tirou).
    const naUrl = useRef(null);
    const abrirRef = useRef(abrir);
    abrirRef.current = abrir;
    const fecharRef = useRef(fechar);
    fecharRef.current = fechar;
    const montado = useRef(true);
    useEffect(() => () => { montado.current = false; }, []);

    useEffect(() => {
        // Sem pedido: o mesmo registro pode ser pedido de novo depois.
        if (!id) { feito.current = null; return; }
        // A ficha pedida já está aberta (foi aberta pela lista).
        if (noHistorico && id === aberto) { feito.current = id; return; }
        // Troca de órgão em andamento (busca em outro órgão): espera a aba ficar com o órgão do endereço.
        if (!orgId || orgId !== orgDaUrl || feito.current === id) return;
        const achado = (lista || []).find((r) => r.id === id);
        if (!achado && carregando) return;
        feito.current = id;
        if (!noHistorico) {
            setParams((prev) => {
                const n = new URLSearchParams(prev);
                n.delete('abrir');
                return n;
            }, { replace: true });
        }
        if (achado) { abrirRef.current(achado); return; }
        if (!idValido(id)) { toast.error('Endereço de registro inválido.'); return; }
        getDoc(doc(db, colecao, id))
            .then((s) => {
                if (!montado.current) return;
                const d = s.exists() ? s.data() : null;
                if (d && d.organization_id === orgId) abrirRef.current({ id: s.id, ...d });
                else toast.error('Registro não encontrado neste órgão.');
            })
            .catch((e) => {
                if (!montado.current) return;
                toast.error(e?.code === 'permission-denied' ? 'Você não tem acesso a esse registro.' : 'Não foi possível abrir o registro. Tente de novo.');
            });
    }, [id, orgId, orgDaUrl, carregando, lista, colecao, setParams, noHistorico, aberto]);

    // Entradas do histórico que esta tela empilhou para fichas (índice do React Router → id).
    // Fica numa ref, e não no `state` da entrada, porque outros ajustes do endereço (filtros) trocam a
    // entrada e apagam o `state`.
    const empilhadas = useRef(new Map());
    const idxAtual = () => window.history.state?.idx ?? 0;
    const empilhar = (n) => {
        empilhadas.current.set(idxAtual() + 1, n.get('abrir'));
        navigate(`${location.pathname}?${n}`);
    };

    // Ficha ↔ histórico do navegador.
    useEffect(() => {
        if (!noHistorico) return;
        if (aberto && id === aberto) { naUrl.current = aberto; return; }
        if (aberto && id && id !== aberto) {
            // A seta do navegador voltou de uma ficha (aberta de dentro de outra) para a anterior:
            // fecha a atual e deixa o efeito de cima reabrir a do endereço.
            if (naUrl.current === aberto) { naUrl.current = null; feito.current = null; fecharRef.current(); return; }
            // Uma ficha abriu outra: a nova também entra no histórico.
            if (naUrl.current === id) {
                const n = new URLSearchParams(params);
                n.set('abrir', aberto);
                empilhar(n);
            }
            return;
        }
        if (aberto && !id) {
            // Estava no endereço e saiu: a pessoa usou a seta do navegador. Fecha a ficha.
            if (naUrl.current === aberto) { naUrl.current = null; fecharRef.current(); return; }
            // Aberta pela lista: entra no histórico.
            const n = new URLSearchParams(params);
            n.set('abrir', aberto);
            empilhar(n);
            return;
        }
        if (!aberto && id && naUrl.current === id) {
            // Fechada pela tela: volta à entrada de antes da primeira ficha (a lista), sem empilhar outra.
            naUrl.current = null;
            let prof = 0;
            const agora = idxAtual();
            while (prof < agora && empilhadas.current.has(agora - prof)) prof++;
            if (prof > 0 && empilhadas.current.get(agora) === id) {
                for (let i = 0; i < prof; i++) empilhadas.current.delete(agora - i);
                navigate(-prof);
                return;
            }
            const n = new URLSearchParams(params);
            n.delete('abrir');
            navigate(`${location.pathname}?${n}`, { replace: true });
        }
    }, [noHistorico, aberto, id, params, location.pathname, navigate]);
}
