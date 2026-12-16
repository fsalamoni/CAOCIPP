import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Bot, EyeOff, Loader2, Undo2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLabEstado } from './comum';
import { limparContextoTela, useContextoTela } from '@/lib/contextoTela';
import { createPageUrl } from '@/utils';
import { getUserPreferences, saveUserPreferences } from '@/services/firestoreService';
import { dentroDaTela, lugarDaJanela, lugarDoPersonagem, normalizarLugar, pertoDoPe, pontoJanela, pontoPersonagem, tamanhoJanela } from '@/lib/agenteLugar';

const Assistente = lazy(() => import('./Assistente'));

/** Lados do personagem por tamanho (px). Iguais a TAMANHOS em functions-v2/src/shared/labAgente.ts. */
export const TAMANHOS = { p: 56, m: 80, g: 128 };
const FORMA = { circulo: 'rounded-full', quadrado: 'rounded-2xl', gota: 'rounded-[50%_50%_50%_12%]', livre: '' };
const ATIVOS = ['na_fila', 'rodando'];

// Preferências desta pessoa neste navegador (só conveniência; nada some se o navegador limpar).
const chave = (uid, orgId, k) => `sigo:agente:${k}:${uid}:${orgId}`;
const ler = (k, padrao) => { try { const v = localStorage.getItem(k); return v === null ? padrao : JSON.parse(v); } catch { return padrao; } };
const gravar = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento: segue sem lembrar */ } };
// Lugar do personagem e da janela: é da pessoa (vale em todos os órgãos), guardado no servidor
// (userPreferences/{uid}.agente_tela_lugar) e aqui como cópia rápida para não "pular" ao abrir a página.
const chaveLugar = (uid) => `sigo:agente:lugar:${uid}`;
export const agenteEscondido = (uid, orgId) => ler(chave(uid, orgId, 'escondido'), false) === true;
export const mostrarAgente = (uid, orgId, mostrar) => { gravar(chave(uid, orgId, 'escondido'), mostrar ? null : true); window.dispatchEvent(new Event('sigo-agente')); };

/** Na página do Assistente: traz de volta o personagem que a pessoa escondeu. */
export function MostrarAgenteEscondido({ orgId, uid }) {
    const [escondido, setEscondido] = useState(() => agenteEscondido(uid, orgId));
    useEffect(() => {
        const f = () => setEscondido(agenteEscondido(uid, orgId));
        window.addEventListener('sigo-agente', f);
        return () => window.removeEventListener('sigo-agente', f);
    }, [uid, orgId]);
    if (!escondido) return null;
    return (
        <p className="flex flex-wrap items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            Você escondeu o agente na tela neste navegador.
            <Button size="sm" variant="outline" onClick={() => { mostrarAgente(uid, orgId, true); setEscondido(false); }}>Mostrar o agente</Button>
        </p>
    );
}

/** Imagem do personagem para a situação do turno (com a principal e o ícone como reserva). */
function imagemDe(agente, situacao) {
    const im = agente.imagens || {};
    return im[situacao] || im.principal || null;
}

/** Só o personagem (usado também na prévia do Painel Administrativo). */
export function Personagem({ agente, situacao = 'ocioso', nome, className = '' }) {
    const lado = TAMANHOS[agente.tamanho] || 80;
    const img = imagemDe(agente, situacao);
    const livre = agente.formato === 'livre';
    const mexe = agente.animacao && situacao === 'pensando' ? 'motion-safe:animate-bounce' : '';
    return (
        <span className={`relative inline-flex items-center justify-center overflow-hidden ${FORMA[agente.formato] || ''} ${livre ? '' : 'shadow-lg ring-2 ring-white dark:ring-slate-900'} ${mexe} ${className}`}
            style={{ width: lado, height: lado, background: livre ? 'transparent' : agente.cor }}>
            {img
                ? <img src={img} alt="" className={`h-full w-full ${livre ? 'object-contain' : 'object-cover'}`} draggable={false} />
                : <Bot className="text-white" style={{ width: lado * 0.5, height: lado * 0.5, color: livre ? agente.cor : '#fff' }} aria-hidden />}
            {!img && situacao === 'pensando' && <Loader2 className="absolute bottom-1 right-1 h-4 w-4 animate-spin text-white" aria-hidden />}
            <span className="sr-only">{nome}</span>
        </span>
    );
}

/**
 * Agente na tela (docs/LABORATORIO.md, etapa 8): personagem flutuante que abre o
 * assistente num painel por cima da página, com o registro aberto como contexto.
 * Aparece com o Laboratório, o Assistente e o Agente ligados no órgão, a atribuição
 * "Usar o assistente" e a página escolhida pelo administrador. Alt+L abre e fecha.
 * O personagem e a janela se arrastam para qualquer ponto da tela; a janela abre e
 * fecha onde o personagem está, e o lugar fica guardado para a pessoa (src/lib/agenteLugar.js).
 */
// Páginas que eram entradas próprias do menu e viraram a vista Quadro (ou Resumos) de outra: configuração antiga continua valendo.
const PAGINA_ANTIGA = { processes: 'kanban', expedientes: 'kanban-expedientes', parcerias: 'kanban-parcerias', info: 'summary', 'fluxo-recursal': 'fluxo-recursal-painel' };

export default function AgenteNaTela({ organization, uid, pagina }) {
    const orgId = organization.id;
    const navigate = useNavigate();
    const estado = useLabEstado(orgId);
    const agente = estado.data?.agente;
    const nomeIA = estado.data?.nome_assistente || 'Assistente';
    const contextoTela = useContextoTela();
    const [aberto, setAberto] = useState(false);
    const [escondido, setEscondido] = useState(() => agenteEscondido(uid, orgId));
    const [conversa, setConversa] = useState(() => ler(chave(uid, orgId, 'conversa'), null));
    const [situacao, setSituacao] = useState('ocioso');
    const [semContexto, setSemContexto] = useState(null); // id do registro que a pessoa tirou do contexto
    const [balao, setBalao] = useState(false);
    // O tamanho antigo da janela (guardado por órgão antes do lugar da pessoa) serve de ponto de partida.
    const [lugar, setLugar] = useState(() => normalizarLugar(ler(chaveLugar(uid), null)) || normalizarLugar(ler(chave(uid, orgId, 'caixa'), null)));
    const [tela, setTela] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
    const [vivo, setVivo] = useState(null); // { alvo: 'p' (personagem) | 'j' (janela), left, top } enquanto arrasta
    const botao = useRef(null);
    const painel = useRef(null);
    const mexeu = useRef(false);
    const envio = useRef(null);
    const pendente = useRef(null);
    const arrastou = useRef(false);
    const soltouEm = useRef(0); // fim do último arrasto: o clique que o navegador dispara logo depois não abre a janela
    // Lugares na barra do topo (Layout: PC e celular) onde fica o botão fixo do assistente.
    const [slots, setSlots] = useState([]);
    useEffect(() => { setSlots([...document.querySelectorAll('[data-slot-agente]')]); }, []);

    useEffect(() => {
        const f = () => setEscondido(agenteEscondido(uid, orgId));
        window.addEventListener('sigo-agente', f);
        return () => window.removeEventListener('sigo-agente', f);
    }, [uid, orgId]);

    useEffect(() => {
        const f = () => setTela({ w: window.innerWidth, h: window.innerHeight });
        window.addEventListener('resize', f);
        return () => window.removeEventListener('resize', f);
    }, []);

    // O lugar guardado no servidor vale em qualquer computador: chega depois da cópia do navegador e a
    // substitui, a menos que a pessoa já tenha mexido nesta página.
    useEffect(() => {
        let ativo = true;
        getUserPreferences(uid).then((p) => {
            const l = normalizarLugar(p?.agente_tela_lugar);
            if (ativo && l && !mexeu.current) { setLugar(l); gravar(chaveLugar(uid), l); }
        });
        return () => { ativo = false; };
    }, [uid]);
    // Guarda na hora no navegador e, parado o movimento, no servidor (uma gravação por lugar, não por pixel).
    const guardarLugar = useCallback((l) => {
        mexeu.current = true;
        setLugar(l); gravar(chaveLugar(uid), l);
        clearTimeout(envio.current);
        pendente.current = () => {
            pendente.current = null;
            saveUserPreferences(uid, { agente_tela_lugar: l }).catch(() => { /* fica no navegador; vai no próximo movimento */ });
        };
        envio.current = setTimeout(() => pendente.current?.(), 800);
    }, [uid]);
    // Saiu da página antes do envio: manda já.
    useEffect(() => () => { clearTimeout(envio.current); pendente.current?.(); }, []);

    // O contexto é o último registro aberto NESTA página: trocar de página limpa.
    useEffect(() => () => limparContextoTela(), [pagina]);

    // Na própria página do Assistente ele já está aberto inteiro: o personagem não aparece (não cobre a trilha).
    const aparece = !!agente && pagina !== 'assistente' && (agente.paginas === 'todas' || agente.paginas.includes(pagina) || agente.paginas.includes(PAGINA_ANTIGA[pagina]));

    // Onde estão o personagem e a janela (px): o lugar guardado ou o canto escolhido pelo órgão.
    const lado = TAMANHOS[agente?.tamanho] || 80;
    const tam = tamanhoJanela(lugar, tela);
    const pP = vivo?.alvo === 'p' ? vivo : pontoPersonagem(lugar, tela, lado, agente?.posicao === 'esquerda');
    const pJ = vivo?.alvo === 'j' ? vivo : pontoJanela(lugar, tela, tam, pP, lado);
    const atual = useRef({});
    atual.current = { tela, lado, tam, pP, pJ };

    // Balão de saudação: sempre, uma vez por dia ou nunca.
    useEffect(() => {
        if (!aparece || escondido || !agente.balao.texto || agente.balao.quando === 'nunca') return;
        const hoje = new Date().toISOString().slice(0, 10);
        const k = chave(uid, orgId, 'balao');
        if (agente.balao.quando === 'dia' && ler(k, '') === hoje) return;
        gravar(k, hoje);
        setBalao(true);
        const t = setTimeout(() => setBalao(false), 12_000);
        return () => clearTimeout(t);
    }, [aparece, escondido, agente?.balao?.texto, agente?.balao?.quando]);

    const alternar = useCallback(() => { setBalao(false); setAberto((a) => !a); }, []);
    // Fechado, o painel não acompanha o turno: o personagem volta a ocioso (a resposta segue no servidor).
    // O foco volta ao personagem; escondido, ao botão do topo que estiver visível.
    const fechar = useCallback(() => {
        setAberto(false); setSituacao('ocioso');
        setTimeout(() => (botao.current || [...document.querySelectorAll('[data-agente-topo]')].find((b) => b.offsetParent))?.focus(), 0);
    }, []);
    // Botão do topo: se o personagem estava escondido, desfaz a escolha e abre o painel.
    const chamar = useCallback(() => {
        if (agenteEscondido(uid, orgId)) { mostrarAgente(uid, orgId, true); setBalao(false); setAberto(true); return; }
        alternar();
    }, [uid, orgId, alternar]);

    useEffect(() => {
        if (!aparece) return undefined;
        const tecla = (ev) => {
            if (ev.altKey && !ev.ctrlKey && !ev.metaKey && (ev.key === 'l' || ev.key === 'L')) { ev.preventDefault(); alternar(); }
        };
        window.addEventListener('keydown', tecla);
        return () => window.removeEventListener('keydown', tecla);
    }, [aparece, alternar]);

    useEffect(() => { if (aberto) setTimeout(() => painel.current?.querySelector('#assistente-pergunta')?.focus(), 50); }, [aberto]);

    // Personagem perto do pé da tela (visível e com a janela fechada): a página ganha um respiro embaixo do
    // tamanho dele (o <main> do Layout lê --agente-reserva), para a última linha ou coluna rolar para fora dele.
    const reserva = aparece && !escondido && !aberto && pertoDoPe(pP, lado, tela) ? lado + 32 : 0;
    useEffect(() => {
        const raiz = document.documentElement;
        if (reserva) raiz.style.setProperty('--agente-reserva', `${reserva}px`);
        else raiz.style.removeProperty('--agente-reserva');
        return () => raiz.style.removeProperty('--agente-reserva');
    }, [reserva]);

    // Turno terminou: mostra "concluído" uns segundos e volta a ocioso.
    const aoStatus = useCallback((st) => {
        if (ATIVOS.includes(st)) setSituacao('pensando');
        else if (st === 'erro') setSituacao('erro');
        else if (st === 'concluido') setSituacao((s) => (s === 'pensando' ? 'concluido' : s === 'concluido' ? s : 'ocioso'));
        else setSituacao('ocioso');
    }, []);
    useEffect(() => {
        if (situacao !== 'concluido') return undefined;
        const t = setTimeout(() => setSituacao('ocioso'), 6000);
        return () => clearTimeout(t);
    }, [situacao]);

    // Arrastar o personagem (pelo próprio personagem) ou a janela (pelo cabeçalho). Clique sem arrastar abre.
    const arrastar = (alvo) => (ev) => {
        if (ev.button !== 0 || (alvo === 'j' && ev.target.closest('button,select,input,textarea'))) return;
        const r = (alvo === 'p' ? botao.current : painel.current)?.getBoundingClientRect();
        if (!r) return;
        const { lado: l, tela: t } = atual.current;
        const w = alvo === 'p' ? l : Math.round(r.width);
        const h = alvo === 'p' ? l : Math.round(r.height);
        const dx = ev.clientX - r.left; const dy = ev.clientY - r.top; const x0 = ev.clientX; const y0 = ev.clientY;
        let ultimo = null;
        arrastou.current = false;
        const mover = (e) => {
            if (!arrastou.current && Math.hypot(e.clientX - x0, e.clientY - y0) < 5) return;
            arrastou.current = true;
            ultimo = dentroDaTela({ left: e.clientX - dx, top: e.clientY - dy }, w, h, t);
            setVivo({ alvo, ...ultimo });
        };
        const soltar = () => {
            window.removeEventListener('pointermove', mover);
            window.removeEventListener('pointerup', soltar);
            window.removeEventListener('pointercancel', soltar);
            setVivo(null);
            if (arrastou.current) soltouEm.current = Date.now();
            arrastou.current = false;
            if (ultimo) guardarLugar(alvo === 'p' ? lugarDoPersonagem(ultimo, l, atual.current.tam, t) : lugarDaJanela(ultimo, { w, h }, l, t));
        };
        window.addEventListener('pointermove', mover);
        window.addEventListener('pointerup', soltar);
        window.addEventListener('pointercancel', soltar);
    };
    // Pelo teclado: com o foco no personagem ou na alça da janela, as setas movem 16 px (com Shift, 64).
    const setas = (alvo) => (ev) => {
        const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
        if (!d || ev.altKey || ev.ctrlKey || ev.metaKey) return;
        ev.preventDefault();
        const passo = ev.shiftKey ? 64 : 16;
        const { lado: l, tela: t, tam: tm, pP: p, pJ: j } = atual.current;
        const base = alvo === 'p' ? p : j;
        const novo = { left: base.left + d[0] * passo, top: base.top + d[1] * passo };
        guardarLugar(alvo === 'p' ? lugarDoPersonagem(novo, l, tm, t) : lugarDaJanela(novo, tm, l, t));
    };
    // O tamanho muda pelo canto da janela (resize do navegador): guarda junto com o lugar.
    useEffect(() => {
        if (!aberto || !painel.current || typeof ResizeObserver === 'undefined') return undefined;
        const ro = new ResizeObserver(([e]) => {
            const r = e.target.getBoundingClientRect();
            const { tam: tm, lado: l, tela: t } = atual.current;
            if (Math.abs(tm.w - r.width) < 2 && Math.abs(tm.h - r.height) < 2) return;
            guardarLugar(lugarDaJanela({ left: r.left, top: r.top }, { w: Math.round(r.width), h: Math.round(r.height) }, l, t));
        });
        ro.observe(painel.current);
        return () => ro.disconnect();
    }, [aberto, guardarLugar]);

    if (!aparece) return null;
    const contexto = contextoTela && contextoTela.id !== semContexto ? contextoTela : null;
    const abrirCheia = (id) => {
        setAberto(false);
        navigate(`${createPageUrl('Organization')}?id=${encodeURIComponent(orgId)}&tab=assistente${id ? `&conversa=${encodeURIComponent(id)}` : ''}`);
    };
    const escolherConversa = (id) => { setConversa(id); gravar(chave(uid, orgId, 'conversa'), id); };
    const esconder = () => {
        mostrarAgente(uid, orgId, false); setAberto(false);
        toast(`Personagem escondido. Para chamar ${nomeIA} de novo, use o botão "${nomeIA}" no topo da tela ou Alt+L.`);
    };
    const movido = lugar?.px !== null && lugar?.px !== undefined;
    const voltarAoCanto = () => guardarLugar({ px: null, py: null, jx: null, jy: null, w: tam.w, h: tam.h });
    // Balão ao lado do personagem, virado para o meio da tela.
    const direita = pP.left + lado / 2 > tela.w / 2;
    const embaixo = pP.top + lado / 2 > tela.h / 2;
    const lugarBalao = {
        ...(direita ? { right: Math.max(8, tela.w - pP.left - lado) } : { left: pP.left }),
        ...(embaixo ? { bottom: tela.h - pP.top + 8 } : { top: pP.top + lado + 8 }),
    };
    const botaoCab = 'h-7 w-7 text-white hover:bg-white/20 hover:text-white';

    return (
        <>
            {slots.map((slot, i) => createPortal(
                <Button key={i} type="button" variant={escondido ? 'outline' : 'ghost'} size="sm" onClick={chamar} data-agente-topo
                    title={`${aberto ? 'Fechar' : 'Abrir'} ${nomeIA} (Alt+L)${escondido ? '. O personagem volta a aparecer.' : ''}`}
                    aria-label={`${aberto ? 'Fechar' : 'Abrir'} ${nomeIA} (Alt+L)`} aria-haspopup="dialog" aria-expanded={aberto}
                    className="gap-1.5 px-2">
                    <Bot className="h-4 w-4" aria-hidden />
                    <span className="hidden max-w-[10rem] truncate lg:inline">{nomeIA}</span>
                </Button>, slot))}
            {!escondido && !aberto && balao && (
                <div role="status" className="fixed z-40 max-w-xs rounded-xl border border-slate-200 bg-white px-3 py-2 pr-7 text-sm text-slate-800 shadow-lg dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" style={lugarBalao}>
                    {agente.balao.texto}
                    <button type="button" className="absolute right-1 top-1 rounded p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Fechar o balão" onClick={() => setBalao(false)}><X className="h-3.5 w-3.5" /></button>
                </div>
            )}
            {!escondido && !aberto && (
                <button ref={botao} type="button" data-agente
                    onPointerDown={arrastar('p')} onKeyDown={setas('p')}
                    onClick={() => { if (Date.now() - soltouEm.current > 300) alternar(); }}
                    title={`${nomeIA} (Alt+L). Arraste para levar a outro lugar da tela.`}
                    aria-label={`Abrir ${nomeIA} (Alt+L)`} aria-describedby="agente-mover-dica" aria-haspopup="dialog" aria-expanded={aberto}
                    className={`fixed z-40 flex rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-400 ${vivo?.alvo === 'p' ? 'cursor-grabbing' : 'cursor-grab'}`}
                    style={{ left: pP.left, top: pP.top, touchAction: 'none' }}>
                    <Personagem agente={agente} situacao={situacao} nome={nomeIA} />
                    <span id="agente-mover-dica" className="sr-only">Arraste ou use as setas para mudar o lugar; com Shift, passos maiores.</span>
                </button>
            )}
            {aberto && (
                <div ref={painel} role="dialog" aria-modal="false" aria-label={nomeIA} data-agente-painel
                    onKeyDown={(ev) => { if (ev.key === 'Escape' && painel.current?.contains(ev.target)) { ev.stopPropagation(); fechar(); } }}
                    className="fixed z-50 flex resize flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
                    style={{ left: pJ.left, top: pJ.top, width: tam.w, height: tam.h, maxWidth: 'calc(100vw - 16px)', maxHeight: 'calc(100vh - 16px)' }}>
                    <div className={`flex select-none items-center gap-2 px-3 py-2 text-white ${vivo?.alvo === 'j' ? 'cursor-grabbing' : 'cursor-move'}`} data-agente-cabecalho
                        style={{ background: agente.cor_barra || agente.cor, touchAction: 'none' }} onPointerDown={arrastar('j')}>
                        <span tabIndex={0} role="button" data-alca onKeyDown={setas('j')} className="rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                            title="Arraste o cabeçalho para mover a janela; com o foco aqui, as setas também movem" aria-label="Mover a janela (setas; com Shift, passos maiores)">
                            <Personagem agente={{ ...agente, tamanho: 'p', animacao: false }} situacao={situacao} nome="" className="!h-7 !w-7 !ring-0 !shadow-none" />
                        </span>
                        <span className="min-w-0 flex-1 truncate font-semibold">{nomeIA}</span>
                        {movido && <Button size="icon" variant="ghost" className={botaoCab} title="Voltar ao canto padrão" aria-label="Voltar ao canto padrão" onClick={voltarAoCanto}><Undo2 className="h-4 w-4" /></Button>}
                        <Button size="icon" variant="ghost" className={botaoCab} title={`Esconder o personagem (chame de novo pelo botão "${nomeIA}" no topo da tela)`} aria-label="Esconder o personagem" onClick={esconder}><EyeOff className="h-4 w-4" /></Button>
                        <Button size="icon" variant="ghost" className={botaoCab} title="Fechar (Esc)" aria-label="Fechar" onClick={fechar}><X className="h-4 w-4" /></Button>
                    </div>
                    <div className="flex min-h-0 flex-1 flex-col">
                        <Suspense fallback={<div role="status" className="flex items-center gap-2 p-4 text-sm text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</div>}>
                            <Assistente organization={organization} compacto conversaInicial={conversa} aoConversa={escolherConversa}
                                contexto={contexto} tirarContexto={() => setSemContexto(contextoTela?.id || null)} aoStatus={aoStatus} abrirCheia={abrirCheia} />
                        </Suspense>
                    </div>
                </div>
            )}
        </>
    );
}
