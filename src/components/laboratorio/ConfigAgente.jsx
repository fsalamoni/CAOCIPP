import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bot, Loader2, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { labConfig } from '@/services/laboratorioService';
import { useOrganizationTabs } from '@/hooks/useOrganizationTabs';
import { Personagem } from './AgenteNaTela';

const SEL = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-white';
const FORMATOS = [['circulo', 'Círculo'], ['quadrado', 'Quadrado'], ['gota', 'Gota'], ['livre', 'Livre (só a imagem, sem fundo)']];
const IMAGENS = [
    ['principal', 'Principal', 'Usada quando não houver a do estado.'],
    ['ocioso', 'Parado', 'Esperando a pergunta.'],
    ['pensando', 'Pensando', 'Enquanto responde.'],
    ['erro', 'Erro', 'Quando a resposta falhou.'],
    ['concluido', 'Pronto', 'Alguns segundos depois da resposta.'],
];
const MAX_BYTES = 220 * 1024;

/** Contraste WCAG com o branco (o mesmo cálculo do servidor, em functions-v2/src/shared/labAgente.ts). */
function contraste(hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return 0;
    const c = (i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 1.05 / (0.2126 * c(1) + 0.7152 * c(3) + 0.0722 * c(5) + 0.05);
}

/**
 * Painel Administrativo › Assistente › Agente na tela: aparência do personagem,
 * balão de saudação, páginas onde aparece e imagens por estado, com prévia ao vivo.
 */
export function ConfigAgente({ organization, estado }) {
    const qc = useQueryClient();
    const salvo = estado.agente;
    const [f, setF] = useState(salvo);
    const [imagens, setImagens] = useState({}); // novas (data URL) ou null (tirar)
    const [previa, setPrevia] = useState('ocioso');
    const [salvando, setSalvando] = useState(false);
    useEffect(() => { setF(salvo); setImagens({}); }, [salvo]);
    const abas = useOrganizationTabs(organization, { role: 'creator' }).filter((t) => t.key && t.key !== 'assistente');
    const mudar = (k, v) => setF((x) => ({ ...x, [k]: v }));
    const imgsPrevia = { ...salvo.imagens };
    Object.entries(imagens).forEach(([k, v]) => { if (v === null) delete imgsPrevia[k]; else imgsPrevia[k] = v; });
    const ctr = contraste(f.cor);
    const ctrBarra = f.cor_barra ? contraste(f.cor_barra) : 0;
    const escolhidas = f.paginas === 'todas' ? null : f.paginas;

    const lerImagem = (k, file) => {
        if (!file) return;
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { toast.error('Use PNG, JPEG ou WebP.'); return; }
        if (file.size > MAX_BYTES) { toast.error('A imagem passa de 220 KB. Reduza e envie de novo.'); return; }
        const r = new FileReader();
        r.onload = () => setImagens((x) => ({ ...x, [k]: String(r.result) }));
        r.readAsDataURL(file);
    };
    const salvar = async () => {
        setSalvando(true);
        try {
            const { imagens: _i, atualizado_em: _a, atualizado_por: _p, ...resto } = f;
            await labConfig(organization.id, 'agente_salvar', { agente: { ...resto, imagens } });
            await qc.invalidateQueries({ queryKey: ['lab-estado', organization.id] });
            toast.success('Agente na tela salvo.');
        } catch (err) { toast.error(err?.message || 'Não foi possível salvar.'); } finally { setSalvando(false); }
    };

    return (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <div className="space-y-6">
                <fieldset className="space-y-2">
                    <legend className="font-semibold text-slate-900 dark:text-white">Formato</legend>
                    <div className="flex flex-wrap gap-3">
                        {FORMATOS.map(([v, n]) => (
                            <label key={v} className="flex items-center gap-1.5 text-sm text-slate-800 dark:text-slate-100">
                                <input type="radio" name="agente-formato" value={v} checked={f.formato === v} onChange={() => mudar('formato', v)} /> {n}
                            </label>
                        ))}
                    </div>
                </fieldset>
                <div className="flex flex-wrap items-end gap-4">
                    <label className="space-y-1 text-sm text-slate-800 dark:text-slate-100">
                        <span className="block font-medium">Cor do personagem</span>
                        <span className="flex items-center gap-2">
                            <input type="color" aria-label="Escolher a cor" value={/^#[0-9a-f]{6}$/i.test(f.cor) ? f.cor : '#4338ca'} onChange={(ev) => mudar('cor', ev.target.value)} className="h-9 w-12 cursor-pointer rounded border border-slate-300 dark:border-slate-600" />
                            <Input id="agente-cor" value={f.cor} maxLength={7} onChange={(ev) => mudar('cor', ev.target.value.trim())} className="w-28" aria-describedby="agente-cor-ajuda" />
                        </span>
                    </label>
                    <div className="space-y-1 text-sm text-slate-800 dark:text-slate-100">
                        <label htmlFor="agente-cor-barra" className="block font-medium">Cor da barra do painel</label>
                        <span className="flex items-center gap-2">
                            <input type="color" aria-label="Escolher a cor da barra do painel" value={/^#[0-9a-f]{6}$/i.test(f.cor_barra || '') ? f.cor_barra : (/^#[0-9a-f]{6}$/i.test(f.cor) ? f.cor : '#4338ca')} onChange={(ev) => mudar('cor_barra', ev.target.value)} className="h-9 w-12 cursor-pointer rounded border border-slate-300 dark:border-slate-600" />
                            <Input id="agente-cor-barra" value={f.cor_barra || ''} maxLength={7} placeholder="igual à do personagem" onChange={(ev) => mudar('cor_barra', ev.target.value.trim())} className="w-44" aria-describedby="agente-cor-ajuda" />
                            {f.cor_barra && <Button type="button" size="sm" variant="ghost" onClick={() => mudar('cor_barra', '')}>Usar a do personagem</Button>}
                        </span>
                    </div>
                    <label className="space-y-1 text-sm text-slate-800 dark:text-slate-100">
                        <span className="block font-medium">Tamanho</span>
                        <select id="agente-tamanho" className={SEL} value={f.tamanho} onChange={(ev) => mudar('tamanho', ev.target.value)}>
                            <option value="p">Pequeno</option><option value="m">Médio</option><option value="g">Grande</option>
                        </select>
                    </label>
                    <label className="space-y-1 text-sm text-slate-800 dark:text-slate-100">
                        <span className="block font-medium">Canto da tela</span>
                        <select id="agente-posicao" className={SEL} value={f.posicao} onChange={(ev) => mudar('posicao', ev.target.value)}>
                            <option value="direita">Direito</option><option value="esquerda">Esquerdo</option>
                        </select>
                    </label>
                    <label className="flex items-center gap-2 pb-2 text-sm text-slate-800 dark:text-slate-100">
                        <Checkbox checked={f.animacao} onCheckedChange={(v) => mudar('animacao', v === true)} /> Animar enquanto pensa
                    </label>
                </div>
                <p id="agente-cor-ajuda" className={`text-xs ${(ctr && ctr < 4.5) || (ctrBarra && ctrBarra < 4.5) ? 'text-red-700 dark:text-red-300' : 'text-slate-500 dark:text-slate-400'}`}>
                    {ctr && ctr < 4.5 ? `Contraste com o branco: ${ctr.toFixed(1)}:1. Precisa de 4,5:1; escolha um tom mais escuro.`
                        : ctrBarra && ctrBarra < 4.5 ? `Cor da barra: contraste com o branco de ${ctrBarra.toFixed(1)}:1. Precisa de 4,5:1; escolha um tom mais escuro.`
                        : 'A cor é o fundo do personagem; a barra do painel do chat pode ter outra cor. Ícone e texto são brancos.'}
                </p>

                <fieldset className="space-y-2">
                    <legend className="font-semibold text-slate-900 dark:text-white">Balão de saudação</legend>
                    <Input id="agente-balao" value={f.balao.texto} maxLength={140} placeholder="Ex.: Posso ajudar a achar um documento?" onChange={(ev) => mudar('balao', { ...f.balao, texto: ev.target.value })} aria-label="Texto do balão" />
                    <label className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100">Mostrar
                        <select id="agente-balao-quando" className={SEL} value={f.balao.quando} onChange={(ev) => mudar('balao', { ...f.balao, quando: ev.target.value })}>
                            <option value="nunca">Nunca</option><option value="dia">Uma vez por dia</option><option value="sempre">Ao abrir cada página</option>
                        </select>
                    </label>
                </fieldset>

                <fieldset className="space-y-2">
                    <legend className="font-semibold text-slate-900 dark:text-white">Onde aparece</legend>
                    <label className="flex items-center gap-1.5 text-sm text-slate-800 dark:text-slate-100"><input type="radio" name="agente-paginas" checked={!escolhidas} onChange={() => mudar('paginas', 'todas')} /> Em todas as páginas do órgão</label>
                    <label className="flex items-center gap-1.5 text-sm text-slate-800 dark:text-slate-100"><input type="radio" name="agente-paginas" checked={!!escolhidas} onChange={() => mudar('paginas', abas.slice(0, 1).map((t) => t.key))} /> Só nestas páginas:</label>
                    {escolhidas && (
                        <ul className="grid gap-1 pl-6 sm:grid-cols-2">
                            {abas.map((t) => (
                                <li key={t.key}>
                                    <label className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100">
                                        <Checkbox checked={escolhidas.includes(t.key)} onCheckedChange={(v) => mudar('paginas', v === true ? [...escolhidas, t.key] : escolhidas.filter((x) => x !== t.key))} /> {t.label}
                                    </label>
                                </li>
                            ))}
                        </ul>
                    )}
                </fieldset>

                <fieldset className="space-y-2">
                    <legend className="font-semibold text-slate-900 dark:text-white">Imagens (opcional)</legend>
                    <p className="text-sm text-slate-600 dark:text-slate-300">PNG, JPEG ou WebP até 220 KB. O servidor reduz para até 256 px. Sem imagem, aparece o ícone do assistente na cor escolhida.</p>
                    <ul className="space-y-2">
                        {IMAGENS.map(([k, n, ajuda]) => (
                            <li key={k} className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 p-2 dark:border-slate-700">
                                <span className="flex h-10 w-10 items-center justify-center overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
                                    {imgsPrevia[k] ? <img src={imgsPrevia[k]} alt="" className="h-full w-full object-contain" /> : <span className="text-xs text-slate-400">—</span>}
                                </span>
                                <span className="min-w-0 flex-1 text-sm"><span className="font-medium text-slate-900 dark:text-white">{n}</span> <span className="text-slate-500 dark:text-slate-400">{ajuda}</span></span>
                                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 px-2 py-1 text-sm text-slate-800 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-indigo-400 dark:border-slate-600 dark:text-slate-100 dark:hover:bg-slate-800">
                                    <Upload className="h-4 w-4" aria-hidden /> Enviar
                                    <input id={`agente-img-${k}`} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label={`Imagem ${n}`} onChange={(ev) => { lerImagem(k, ev.target.files?.[0]); ev.target.value = ''; }} />
                                </label>
                                {imgsPrevia[k] && <Button size="sm" variant="ghost" className="gap-1" aria-label={`Tirar a imagem ${n}`} onClick={() => setImagens((x) => ({ ...x, [k]: null }))}><Trash2 className="h-4 w-4" aria-hidden /> Tirar</Button>}
                            </li>
                        ))}
                    </ul>
                </fieldset>

                <Button id="agente-salvar" onClick={salvar} disabled={salvando || (ctr > 0 && ctr < 4.5) || (ctrBarra > 0 && ctrBarra < 4.5)} className="gap-1.5">
                    {salvando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Salvar
                </Button>
            </div>

            <aside aria-label="Prévia" className="space-y-3 lg:sticky lg:top-4 lg:self-start">
                <h3 className="font-semibold text-slate-900 dark:text-white">Prévia</h3>
                <div data-previa-barra className="flex items-center gap-2 rounded-t-lg px-3 py-2 text-sm font-semibold text-white" style={{ background: f.cor_barra || f.cor }}>
                    <Bot className="h-4 w-4" aria-hidden /> Barra do painel
                </div>
                <div className="flex min-h-[12rem] flex-col items-center justify-end gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 dark:border-slate-600 dark:bg-slate-950" style={{ alignItems: f.posicao === 'esquerda' ? 'flex-start' : 'flex-end' }}>
                    {f.balao.texto && f.balao.quando !== 'nunca' && <div className="max-w-[14rem] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">{f.balao.texto}</div>}
                    <Personagem agente={{ ...f, imagens: imgsPrevia }} situacao={previa} nome="Prévia do personagem" />
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100">Estado
                    <select className={SEL} value={previa} onChange={(ev) => setPrevia(ev.target.value)}>
                        {IMAGENS.slice(1).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                    </select>
                </label>
                <p className="text-xs text-slate-500 dark:text-slate-400">O canto vale como lugar inicial: cada pessoa pode arrastar o personagem e o painel para qualquer ponto da tela (fica gravado para ela), redimensionar o painel, abrir e fechar com Alt+L e esconder o personagem só para si.</p>
            </aside>
        </div>
    );
}
