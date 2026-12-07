import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Plus, Trash2, RotateCcw, ArrowUp, ArrowDown, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { JURIMETRIA_FECHAMENTO_PADRAO as P } from '@/constants/jurimetria';

/**
 * Configuração do "Fechamento do mês" (Painel Administrativo → Jurimetria).
 * Só aparece com a flag da plataforma `automacoes_tribunal_enabled` ligada.
 * O servidor valida tudo de novo (sanitizeFechamento em
 * functions-v2/src/shared/tribunal/fechamentoConfig.ts): o que estiver fora do
 * aceito volta ao padrão. As mesmas regras de validação são mostradas aqui
 * para a pessoa ver o erro antes de salvar.
 */

const ID_HTML = /^[A-Za-z][A-Za-z0-9_-]{0,79}$/;
const NENHUM = '__nenhum';

function urlJusBr(raw) {
    try {
        const u = new URL(String(raw ?? '').trim());
        return u.protocol === 'https:' && !u.username && !u.password && !u.port && u.hostname.toLowerCase().endsWith('.jus.br');
    } catch {
        return false;
    }
}

/** Mesma checagem do servidor (padraoSeguro). */
export function padraoSeguro(p) {
    if (!p || p.length > 300) return false;
    if (/\([^)]*[+*][^)]*\)[+*{]/.test(p)) return false;
    try { new RegExp(p, 'i'); return true; } catch { return false; }
}

const SITUACOES = [
    ['realizado', 'Sessão realizada'],
    ['redesignado', 'Sessão redesignada ou adiada'],
    ['cancelado', 'Sessão cancelada'],
    ['pendente', 'Sessão só designada (ainda não ocorreu)'],
];

const DOCUMENTOS = [
    ['docAta', 'Ata da sessão', 'Promotor(a), pedido do MP nos debates, dissolução e horário de término.'],
    ['docSentenca', 'Sentença', 'Condenação, absolvição, desclassificação e qualificadora afastada.'],
    ['docDenuncia', 'Denúncia', 'Matéria (tipo do júri), lida no Evento 1.'],
    ['docDigitalizado', 'Processo digitalizado', 'Usado para a denúncia quando ela não está em documento próprio (pode precisar de OCR).'],
];

function Linha({ titulo, children, descricao }) {
    return (
        <div className="flex items-start justify-between gap-4 rounded-lg border border-slate-200 dark:border-slate-700 p-3">
            <div className="min-w-0">
                <p className="text-sm font-medium">{titulo}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{descricao}</p>
            </div>
            {children}
        </div>
    );
}

function CampoComPadrao({ id, label, value, padrao, onChange, valido, erro, dica }) {
    return (
        <div className="space-y-1.5">
            <Label htmlFor={id}>{label}</Label>
            <div className="flex gap-2">
                <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} className="font-mono text-xs" />
                <Button
                    variant="outline" size="sm" className="shrink-0 gap-1.5"
                    disabled={value === padrao}
                    onClick={() => onChange(padrao)}
                >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Padrão
                </Button>
            </div>
            {!valido && <p className="text-xs text-rose-600 dark:text-rose-400">{erro}</p>}
            {dica && <p className="text-xs text-slate-500 dark:text-slate-400">{dica}</p>}
        </div>
    );
}

/** Lista de prefixos digitada com vírgulas; só vira lista ao sair do campo. */
function Prefixos({ id, value, onChange }) {
    const [texto, setTexto] = useState(value.join(', '));
    useEffect(() => { setTexto(value.join(', ')); }, [value]);
    const aplicar = () => {
        const lista = [...new Set(texto.split(/[\s,;]+/).map((x) => x.trim().toUpperCase()).filter((x) => /^[A-Z0-9]{1,20}$/.test(x)))].slice(0, 10);
        if (!lista.length) {
            toast.error('Informe ao menos um prefixo (letras e números, ex.: ATAJURI).');
            setTexto(value.join(', '));
            return;
        }
        onChange(lista);
    };
    return (
        <Input
            id={id}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onBlur={aplicar}
            onKeyDown={(e) => { if (e.key === 'Enter') aplicar(); }}
            className="font-mono text-xs"
        />
    );
}

function Numero({ id, value, min, max, onChange }) {
    return (
        <Input
            id={id}
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            value={value}
            onChange={(e) => onChange(e.target.value === '' ? min : Number(e.target.value))}
            onBlur={() => onChange(Math.min(max, Math.max(min, Math.round(Number(value) || min))))}
            className="w-28 tabular-nums"
        />
    );
}

export default function JurimetriaFechamentoConfig({ value, tipos, realizacoes, onChange }) {
    const v = value || P;
    const patch = (p) => onChange({ ...v, ...p });
    const patchRegras = (p) => patch({ regras: { ...v.regras, ...p } });
    const siglas = (tipos || []).map((t) => t.sigla);
    const valoresRealizacao = realizacoes.map((r) => r.value);

    const regras = v.regras.tipos;
    const setRegra = (i, p) => patchRegras({ tipos: regras.map((r, j) => (j === i ? { ...r, ...p } : r)) });
    const mover = (i, d) => {
        const j = i + d;
        if (j < 0 || j >= regras.length) return;
        const nova = [...regras];
        [nova[i], nova[j]] = [nova[j], nova[i]];
        patchRegras({ tipos: nova });
    };
    const livres = siglas.filter((s) => !regras.some((r) => r.sigla === s));
    const [novaSigla, setNovaSigla] = useState('');
    const adicionarRegra = () => {
        if (!novaSigla) return;
        patchRegras({ tipos: [...regras, { sigla: novaSigla, padroes: [''] }] });
        setNovaSigla('');
    };

    return (
        <div className="space-y-4">
            <Card className="border-slate-200 dark:border-slate-700">
                <CardHeader className="pb-3">
                    <CardTitle className="text-base">Fechamento do mês pelo eproc</CardTitle>
                    <CardDescription>
                        No fim do mês, para cada júri ainda Pendente, o computador de quem inicia abre o processo no eproc
                        com o login dessa pessoa e propõe realização, resultado, promotor(a), horário de término e
                        matéria, cada um com o trecho de onde saiu. Ninguém grava nada sem conferir: as propostas passam
                        pela conferência e pela prévia da importação.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <Alert className="border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40">
                        <ShieldCheck className="h-4 w-4 text-emerald-600" />
                        <AlertDescription className="text-xs">
                            A senha do eproc nunca passa pelo SIGO e o servidor do SIGO nunca entra no eproc. Os documentos
                            são lidos no computador da pessoa; ao SIGO chegam só os campos e trechos curtos, apagados no
                            prazo de retenção abaixo. A leitura é só de consulta, um processo por vez, no ritmo definido aqui.
                        </AlertDescription>
                    </Alert>
                    <Linha
                        titulo="Usar o fechamento do mês neste órgão"
                        descricao="Desligado, o cartão “Fim do mês” não aparece na Jurimetria e o servidor recusa novas execuções."
                    >
                        <Switch checked={v.ativo} onCheckedChange={(ativo) => patch({ ativo })} aria-label="Usar o fechamento do mês" />
                    </Linha>
                    <div className="grid sm:grid-cols-2 gap-3">
                        <Linha titulo="Pelo Conector de PC" descricao="O conector instalado no computador abre um navegador próprio, em que a pessoa entra no eproc.">
                            <Switch
                                checked={v.modos.pc}
                                onCheckedChange={(pc) => patch({ modos: { ...v.modos, pc } })}
                                aria-label="Permitir pelo Conector de PC"
                            />
                        </Linha>
                        <Linha titulo="Pela extensão do navegador" descricao="A extensão do SIGO no Edge ou no Chrome lê o eproc já aberto na mesma janela.">
                            <Switch
                                checked={v.modos.extensao}
                                onCheckedChange={(extensao) => patch({ modos: { ...v.modos, extensao } })}
                                aria-label="Permitir pela extensão do navegador"
                            />
                        </Linha>
                    </div>
                    {v.ativo && !v.modos.pc && !v.modos.extensao && (
                        <p className="text-xs text-amber-700 dark:text-amber-300">
                            Com os dois modos desligados, ninguém consegue iniciar o fechamento.
                        </p>
                    )}
                </CardContent>
            </Card>

            <Card className="border-slate-200 dark:border-slate-700">
                <CardHeader className="pb-3">
                    <CardTitle className="text-base">Endereço e tela do eproc</CardTitle>
                    <CardDescription>
                        Só mude se o tribunal mudar a tela. Os nomes abaixo são os identificadores dos elementos da página
                        do processo; com o padrão, a leitura segue a tela atual do eproc 1º grau do TJRS.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <CampoComPadrao
                        id="fech-url" label="Endereço do eproc (com login)"
                        value={v.eprocUrl} padrao={P.eprocUrl} onChange={(eprocUrl) => patch({ eprocUrl })}
                        valido={urlJusBr(v.eprocUrl)}
                        erro="Use um endereço https de tribunal (terminado em .jus.br). Outro endereço volta ao padrão ao salvar."
                    />
                    <div className="grid xl:grid-cols-3 gap-4">
                        <CampoComPadrao
                            id="fech-pesquisa" label="Campo de pesquisa rápida"
                            value={v.campoPesquisa} padrao={P.campoPesquisa} onChange={(campoPesquisa) => patch({ campoPesquisa })}
                            valido={ID_HTML.test(v.campoPesquisa)} erro="Só letras, números, - e _ (começando por letra)."
                        />
                        <CampoComPadrao
                            id="fech-tabela" label="Tabela de eventos"
                            value={v.seletores.tabelaEventos} padrao={P.seletores.tabelaEventos}
                            onChange={(tabelaEventos) => patch({ seletores: { ...v.seletores, tabelaEventos } })}
                            valido={ID_HTML.test(v.seletores.tabelaEventos)} erro="Só letras, números, - e _ (começando por letra)."
                        />
                        <CampoComPadrao
                            id="fech-doc" label="Classe dos links de documento"
                            value={v.seletores.classeDocumento} padrao={P.seletores.classeDocumento}
                            onChange={(classeDocumento) => patch({ seletores: { ...v.seletores, classeDocumento } })}
                            valido={ID_HTML.test(v.seletores.classeDocumento)} erro="Só letras, números, - e _ (começando por letra)."
                        />
                    </div>
                </CardContent>
            </Card>

            <Card className="border-slate-200 dark:border-slate-700">
                <CardHeader className="pb-3">
                    <CardTitle className="text-base">Como o processo é lido</CardTitle>
                    <CardDescription>
                        A leitura parte do evento mais recente da sessão do júri na data do júri (nunca da pronúncia) e
                        usa só os documentos juntados a partir dele. Os documentos são reconhecidos pelo começo do nome
                        no eproc (ATAJURI1, SENT1…).
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="grid sm:grid-cols-[1fr_auto] gap-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="fech-evento">Texto do evento da sessão</Label>
                            <Input
                                id="fech-evento"
                                value={v.regras.eventoSessao}
                                onChange={(e) => patchRegras({ eventoSessao: e.target.value })}
                            />
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Sem diferença de acento ou maiúsculas. O complemento (realizada, redesignada, cancelada,
                                designada) diz a situação. Mínimo de 5 letras.
                            </p>
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="fech-tolerancia">Tolerância de data (dias)</Label>
                            <Numero id="fech-tolerancia" value={v.regras.toleranciaDias} min={0} max={30}
                                onChange={(toleranciaDias) => patchRegras({ toleranciaDias })} />
                            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-[14rem]">
                                Diferença aceita entre a data do júri no SIGO e a data do evento.
                            </p>
                        </div>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-4">
                        {DOCUMENTOS.map(([k, rotulo, dica]) => (
                            <div key={k} className="space-y-1.5">
                                <Label htmlFor={`fech-${k}`}>{rotulo}</Label>
                                <Prefixos id={`fech-${k}`} value={v.regras[k]} onChange={(lista) => patchRegras({ [k]: lista })} />
                                <p className="text-xs text-slate-500 dark:text-slate-400">{dica} Separe por vírgula.</p>
                            </div>
                        ))}
                    </div>
                </CardContent>
            </Card>

            <Card className="border-slate-200 dark:border-slate-700">
                <CardHeader className="pb-3">
                    <CardTitle className="text-base">Matéria (tipo do júri) pela denúncia</CardTitle>
                    <CardDescription>
                        Cada matéria tem expressões procuradas na denúncia (uma por linha, sem diferença de acento ou
                        maiúsculas). A primeira da lista que for encontrada vence; se duas matérias diferentes forem
                        encontradas, o campo fica “a conferir” com as duas. Sem nenhuma, um homicídio recebe a matéria
                        padrão como provável.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    {regras.length === 0 && (
                        <p className="text-xs text-amber-700 dark:text-amber-300">
                            Nenhuma regra: a matéria só é proposta pela matéria padrão.
                        </p>
                    )}
                    <ul className="space-y-3">
                        {regras.map((r, i) => {
                            const invalidos = r.padroes.filter((p) => p.trim() && !padraoSeguro(p.trim()));
                            const foraDaLista = siglas.length && !siglas.includes(r.sigla);
                            return (
                                <li key={`${r.sigla}-${i}`} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs text-slate-500 tabular-nums w-5">{i + 1}.</span>
                                        <span className="font-mono text-sm font-semibold">{r.sigla}</span>
                                        <span className="text-xs text-slate-500 truncate flex-1">
                                            {(tipos || []).find((t) => t.sigla === r.sigla)?.descricao}
                                        </span>
                                        <Button variant="ghost" size="icon" className="h-8 w-8" disabled={i === 0}
                                            aria-label={`Subir a regra ${r.sigla}`} onClick={() => mover(i, -1)}>
                                            <ArrowUp className="w-4 h-4" />
                                        </Button>
                                        <Button variant="ghost" size="icon" className="h-8 w-8" disabled={i === regras.length - 1}
                                            aria-label={`Descer a regra ${r.sigla}`} onClick={() => mover(i, 1)}>
                                            <ArrowDown className="w-4 h-4" />
                                        </Button>
                                        <Button variant="ghost" size="icon" className="h-8 w-8"
                                            aria-label={`Tirar a regra ${r.sigla}`}
                                            onClick={() => patchRegras({ tipos: regras.filter((_, j) => j !== i) })}>
                                            <Trash2 className="w-4 h-4 text-rose-500" />
                                        </Button>
                                    </div>
                                    <Textarea
                                        value={r.padroes.join('\n')}
                                        onChange={(e) => setRegra(i, { padroes: e.target.value.split('\n') })}
                                        rows={Math.min(6, Math.max(2, r.padroes.length))}
                                        className="font-mono text-xs"
                                        aria-label={`Expressões da matéria ${r.sigla}`}
                                    />
                                    {foraDaLista ? (
                                        <p className="text-xs text-rose-600 dark:text-rose-400">
                                            Esta sigla não está nas Listas oficiais do órgão: a regra é descartada ao salvar.
                                        </p>
                                    ) : null}
                                    {invalidos.length > 0 && (
                                        <p className="text-xs text-rose-600 dark:text-rose-400">
                                            Expressão inválida ou arriscada (descartada ao salvar): {invalidos.join(' · ')}
                                        </p>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                    <div className="flex flex-col sm:flex-row gap-2">
                        <Select value={novaSigla} onValueChange={setNovaSigla} disabled={!livres.length}>
                            <SelectTrigger className="sm:w-64" aria-label="Matéria da nova regra">
                                <SelectValue placeholder={livres.length ? 'Escolha a matéria' : 'Todas as matérias têm regra'} />
                            </SelectTrigger>
                            <SelectContent>
                                {livres.map((s) => (
                                    <SelectItem key={s} value={s}>
                                        {s} — {(tipos || []).find((t) => t.sigla === s)?.descricao}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <Button variant="outline" onClick={adicionarRegra} disabled={!novaSigla} className="gap-1.5 shrink-0">
                            <Plus className="w-4 h-4" />
                            Adicionar regra
                        </Button>
                        <Button
                            variant="ghost" className="gap-1.5 shrink-0 sm:ml-auto"
                            onClick={() => patchRegras({ tipos: P.regras.tipos.filter((t) => !siglas.length || siglas.includes(t.sigla)).map((t) => ({ ...t, padroes: [...t.padroes] })) })}
                        >
                            <RotateCcw className="w-4 h-4" />
                            Regras padrão
                        </Button>
                    </div>
                    <div className="space-y-1.5">
                        <Label>Matéria padrão (homicídio sem outra matéria encontrada)</Label>
                        <Select
                            value={v.regras.tipoPadrao || NENHUM}
                            onValueChange={(s) => patchRegras({ tipoPadrao: s === NENHUM ? '' : s })}
                        >
                            <SelectTrigger className="sm:w-64"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value={NENHUM}>Nenhuma (fica a conferir)</SelectItem>
                                {siglas.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                </CardContent>
            </Card>

            <Card className="border-slate-200 dark:border-slate-700">
                <CardHeader className="pb-3">
                    <CardTitle className="text-base">Realização, ritmo e retenção</CardTitle>
                    <CardDescription>
                        Qual valor da Realização do órgão cada situação lida no eproc propõe, o intervalo entre um
                        processo e outro e por quanto tempo os trechos-fonte ficam guardados.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="grid sm:grid-cols-2 gap-4">
                        {SITUACOES.map(([k, rotulo]) => (
                            <div key={k} className="space-y-1.5">
                                <Label>{rotulo}</Label>
                                <Select
                                    value={valoresRealizacao.includes(v.realizacoes[k]) ? v.realizacoes[k] : P.realizacoes[k]}
                                    onValueChange={(x) => patch({ realizacoes: { ...v.realizacoes, [k]: x } })}
                                >
                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        {realizacoes.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                        ))}
                    </div>
                    <div className="grid sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="fech-intervalo">Intervalo entre processos (segundos)</Label>
                            <Numero id="fech-intervalo" value={v.intervaloSegundos} min={3} max={120}
                                onChange={(intervaloSegundos) => patch({ intervaloSegundos })} />
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                De 3 a 120. Ritmo de uma pessoa consultando, para não sobrecarregar o eproc.
                            </p>
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="fech-retencao">Guardar os trechos-fonte por (dias)</Label>
                            <Numero id="fech-retencao" value={v.retencaoDias} min={7} max={365}
                                onChange={(retencaoDias) => patch({ retencaoDias })} />
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                De 7 a 365. Depois disso, a rotina diária apaga os trechos; os valores conferidos ficam.
                            </p>
                        </div>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
