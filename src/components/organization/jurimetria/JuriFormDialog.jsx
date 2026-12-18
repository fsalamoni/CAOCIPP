import React, { useEffect, useMemo, useState } from 'react';
import {
    Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Loader2, Save, Info, CalendarClock, History, Ban } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { toast } from 'sonner';
import { logger } from '@/utils/logger';
import { createJuri, updateJuri } from '@/services/jurimetriaService';
import {
    getJurimetriaFields, getJuriFieldValue,
    JURIMETRIA_REALIZACAO_PADRAO, realizacaoMeta, realizacoesDoOrgao,
    comportamentoDaRealizacao, JURIMETRIA_REALIZACOES_COM_JUSTIFICATIVA,
} from '@/constants/jurimetria';
import {
    formatDateBR, duracaoEmMinutos, formatDuracao, quantidadeDeReus, resultadosDoJuri, resultadoGeral, nomesDosReus,
} from '@/lib/jurimetriaEngine';
import JuriDateHistory from './JuriDateHistory';

// Valor sentinela do Select para "nenhum": o Radix Select não aceita item com
// value="" (string vazia é usada internamente para "sem seleção").
const NENHUM = '__nenhum__';

function emptyFormFor(fields) {
    const form = {
        numero_processo: '',
        data_juri: '',
        realizacao: JURIMETRIA_REALIZACAO_PADRAO,
        realizacao_justificativa: '',
        comarca: '',
        tipo: '',
        resultado: '',
        // Réus julgados na sessão; com mais de um, cada réu tem o seu resultado.
        reus: 1,
        resultados_reus: [],
        reus_nomes: [],
        promotor: '',
        horario_inicio: '',
        horario: '',
        vara: '',
        observacoes: '',
        responsible_user_id: '',
        responsible_user_name: '',
        values: {},
    };
    for (const field of fields.filter((f) => f.custom)) {
        form.values[field.key] = field.type === 'boolean' ? false : '';
    }
    return form;
}

/**
 * Cadastro e edição de um júri. Os campos fixos seguem a lista oficial do
 * órgão; as colunas personalizadas criadas pelo administrador aparecem logo
 * abaixo, com o controle adequado ao tipo de cada uma.
 */
export default function JuriFormDialog({
    open,
    onOpenChange,
    organization,
    settings,
    members = [],
    juri = null,
    onSaved,
}) {
    const isEdit = Boolean(juri?.id);
    const fields = useMemo(() => getJurimetriaFields(settings), [settings]);
    const customFields = useMemo(() => fields.filter((f) => f.custom), [fields]);
    const visibleCore = useMemo(() => new Set(fields.filter((f) => !f.custom).map((f) => f.key)), [fields]);
    const labelOf = (key, fallback) => fields.find((f) => f.key === key)?.label || fallback;

    const [form, setForm] = useState(() => emptyFormFor(fields));
    const [saving, setSaving] = useState(false);

    // Data que estava gravada ao abrir o modal. Serve de referência visual na
    // redesignação ("de 10/03 para ...") e não muda enquanto o modal está aberto.
    const dataAnterior = isEdit ? (juri?.data_juri || '') : '';
    const realizacaoAnterior = isEdit
        ? (juri?.realizacao || JURIMETRIA_REALIZACAO_PADRAO)
        : JURIMETRIA_REALIZACAO_PADRAO;

    const realizacao = form.realizacao || JURIMETRIA_REALIZACAO_PADRAO;
    const meta = realizacaoMeta(realizacao, settings);
    // As regras seguem o COMPORTAMENTO da opção; o órgão pode ter várias
    // opções com o mesmo comportamento (ex.: "Cancelado — óbito do réu").
    const comportamento = meta.comportamento;
    const comportamentoAnterior = comportamentoDaRealizacao(realizacaoAnterior);
    const mudouRealizacao = realizacao !== realizacaoAnterior;
    const exigeJustificativa = JURIMETRIA_REALIZACOES_COM_JUSTIFICATIVA.includes(comportamento);

    // Opções ativas do órgão; a opção já gravada entra mesmo se foi
    // desativada depois, para a ficha abrir sem trocar a realização sozinha.
    const realizacaoOptions = useMemo(
        () => realizacoesDoOrgao(settings).filter((r) => r.ativa || r.value === realizacaoAnterior),
        [settings, realizacaoAnterior]
    );

    // Duração mostrada enquanto se digita: erro de horário aparece aqui, antes
    // de virar uma média errada no relatório.
    const duracaoPrevia = duracaoEmMinutos({
        horario_inicio: form.horario_inicio,
        horario: form.horario,
    });

    /**
     * Trocar a realização mexe na data, então o ajuste acontece aqui (e não num
     * efeito): ao redesignar, o campo de data é esvaziado para o usuário digitar
     * a NOVA data — a anterior continua visível como referência e vai para o
     * histórico ao salvar. Ao cancelar, a data deixa de existir.
     */
    const handleRealizacaoChange = (proxima) => {
        const c = comportamentoDaRealizacao(proxima);
        setForm((prev) => {
            const next = { ...prev, realizacao: proxima };
            if (proxima === realizacaoAnterior) {
                // Voltou ao estado original: restaura a data gravada.
                next.data_juri = dataAnterior;
            } else if (c === 'cancelado') {
                next.data_juri = '';
            } else if (c === 'redesignado' && c !== comportamentoAnterior) {
                next.data_juri = '';
            } else if (comportamentoAnterior === 'cancelado') {
                next.data_juri = '';
            }
            if (!JURIMETRIA_REALIZACOES_COM_JUSTIFICATIVA.includes(c)) {
                next.realizacao_justificativa = '';
            }
            return next;
        });
    };

    useEffect(() => {
        if (!open) return;
        if (isEdit) {
            const base = emptyFormFor(fields);
            for (const key of Object.keys(base)) {
                if (key === 'values') continue;
                base[key] = juri[key] ?? '';
            }
            // Júri anterior à coluna "realização" conta como realizado.
            base.realizacao = base.realizacao || JURIMETRIA_REALIZACAO_PADRAO;
            base.reus = quantidadeDeReus(juri);
            base.resultados_reus = base.reus > 1 ? resultadosDoJuri(juri) : [];
            base.reus_nomes = base.reus > 1 ? nomesDosReus(juri) : [];
            for (const field of customFields) {
                base.values[field.key] = getJuriFieldValue(juri, field.key)
                    ?? (field.type === 'boolean' ? false : '');
            }
            setForm(base);
        } else {
            setForm(emptyFormFor(fields));
        }
    }, [open, isEdit, juri, fields, customFields]);

    const set = (patch) => setForm((prev) => ({ ...prev, ...patch }));
    const setValue = (key, value) => setForm((prev) => ({
        ...prev, values: { ...prev.values, [key]: value },
    }));

    const activeMembers = useMemo(
        () => members.filter((m) => m.active !== false),
        [members]
    );

    // Um júri antigo pode ter uma matéria ou espécie que o administrador
    // removeu depois da lista oficial. Nesse caso o valor gravado entra como
    // opção extra — sem isso, abrir a ficha para editar outro campo apagaria
    // silenciosamente o resultado do júri.
    const tipoOptions = useMemo(() => {
        const base = settings?.tipos || [];
        if (!form.tipo || base.some((t) => t.sigla === form.tipo)) return base;
        return [...base, { sigla: form.tipo, descricao: 'fora da lista atual', legacy: true }];
    }, [settings, form.tipo]);

    const resultadoOptions = useMemo(() => {
        const base = settings?.resultados || [];
        const extras = [form.resultado, ...(form.resultados_reus || [])]
            .filter((r) => r && !base.includes(r));
        return [...base, ...new Set(extras)];
    }, [settings, form.resultado, form.resultados_reus]);

    const variosReus = Number(form.reus) > 1;
    // Mudar a quantidade de réus ajusta a lista de resultados: os novos réus
    // começam com o resultado geral; voltar a 1 réu fica com o resultado geral.
    const setReus = (valor) => setForm((prev) => {
        const n = Math.min(50, Math.max(1, Math.trunc(Number(valor)) || 1));
        if (n === 1) {
            const lista = (prev.resultados_reus || []).filter(Boolean);
            const geral = lista.length && lista.every((r) => r === lista[0]) ? lista[0] : prev.resultado;
            return { ...prev, reus: 1, resultados_reus: [], reus_nomes: [], resultado: geral || '' };
        }
        const atual = prev.resultados_reus?.length ? prev.resultados_reus : [];
        const lista = Array.from({ length: n }, (_, i) => atual[i] ?? prev.resultado ?? '');
        const nomes = Array.from({ length: n }, (_, i) => prev.reus_nomes?.[i] ?? '');
        return { ...prev, reus: n, resultados_reus: lista, reus_nomes: nomes };
    });
    const setNomeDoReu = (i, valor) => setForm((prev) => {
        const nomes = Array.from({ length: prev.resultados_reus.length }, (_, k) => prev.reus_nomes?.[k] ?? '');
        nomes[i] = valor;
        return { ...prev, reus_nomes: nomes };
    });
    const setResultadoDoReu = (i, valor) => setForm((prev) => {
        const lista = [...prev.resultados_reus];
        lista[i] = valor;
        return { ...prev, resultados_reus: lista };
    });

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (!form.numero_processo.trim()) {
            toast.error('Informe o número do processo.');
            return;
        }
        if (comportamento !== 'cancelado' && !form.data_juri) {
            toast.error(comportamento === 'redesignado'
                ? 'Informe a nova data do júri.'
                : comportamento === 'pendente'
                    ? 'Informe a data prevista do júri.'
                    : 'Informe a data do júri.');
            return;
        }
        if (exigeJustificativa && mudouRealizacao && !form.realizacao_justificativa.trim()) {
            toast.error(comportamento === 'cancelado'
                ? 'Informe a justificativa do cancelamento.'
                : 'Informe a justificativa da redesignação.');
            return;
        }
        if (comportamento === 'redesignado' && comportamento !== comportamentoAnterior
            && dataAnterior && form.data_juri === dataAnterior) {
            toast.error('A nova data da redesignação deve ser diferente da anterior.');
            return;
        }
        for (const field of customFields) {
            if (!field.required) continue;
            const value = form.values[field.key];
            if (value === '' || value === null || value === undefined) {
                toast.error(`O campo "${field.label}" é obrigatório.`);
                return;
            }
        }

        setSaving(true);
        try {
            const payload = {
                numero_processo: form.numero_processo.trim(),
                data_juri: form.data_juri,
                realizacao,
                realizacao_justificativa: form.realizacao_justificativa.trim(),
                comarca: form.comarca,
                tipo: form.tipo,
                // Vários réus: o resultado geral é o comum a todos ('' se diferem).
                resultado: variosReus ? resultadoGeral({ reus: Number(form.reus), resultados_reus: form.resultados_reus }) : form.resultado,
                reus: variosReus ? Number(form.reus) : 1,
                resultados_reus: variosReus ? form.resultados_reus : [],
                reus_nomes: variosReus ? (form.reus_nomes || []).map((n) => String(n || '').trim()) : [],
                promotor: form.promotor.trim(),
                horario_inicio: form.horario_inicio.trim(),
                horario: form.horario.trim(),
                vara: form.vara.trim(),
                observacoes: form.observacoes.trim(),
                responsible_user_id: form.responsible_user_id || '',
                responsible_user_name: form.responsible_user_name || '',
                values: form.values,
            };

            if (isEdit) {
                await updateJuri(organization.id, juri.id, payload);
                toast.success('Júri atualizado.');
            } else {
                await createJuri(organization.id, payload);
                toast.success('Júri cadastrado.');
            }
            onOpenChange(false);
            if (onSaved) onSaved();
        } catch (error) {
            logger.error('[jurimetria] erro ao salvar júri:', error);
            toast.error(error?.message || 'Não foi possível salvar o júri.');
        } finally {
            setSaving(false);
        }
    };

    const renderCustomField = (field) => {
        const value = form.values[field.key];
        switch (field.type) {
            case 'textarea':
                return (
                    <Textarea
                        value={value || ''}
                        onChange={(e) => setValue(field.key, e.target.value)}
                        rows={3}
                    />
                );
            case 'number':
                return (
                    <Input
                        type="number"
                        value={value ?? ''}
                        onChange={(e) => setValue(field.key, e.target.value)}
                    />
                );
            case 'date':
                return (
                    <Input
                        type="date"
                        value={value || ''}
                        onChange={(e) => setValue(field.key, e.target.value)}
                    />
                );
            case 'boolean':
                return (
                    <div className="flex items-center h-10">
                        <Switch
                            checked={value === true}
                            onCheckedChange={(checked) => setValue(field.key, checked)}
                        />
                        <span className="ml-2 text-sm text-slate-500 dark:text-slate-400">
                            {value === true ? 'Sim' : 'Não'}
                        </span>
                    </div>
                );
            case 'select':
                return (
                    <Select
                        value={value || NENHUM}
                        onValueChange={(v) => setValue(field.key, v === NENHUM ? '' : v)}
                    >
                        <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value={NENHUM}>— não informado —</SelectItem>
                            {(field.options || []).map((option) => (
                                <SelectItem key={option} value={option}>{option}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                );
            default:
                return (
                    <Input
                        value={value || ''}
                        onChange={(e) => setValue(field.key, e.target.value)}
                    />
                );
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl max-h-[92vh] flex flex-col p-0 gap-0">
                <DialogHeader className="px-6 pt-6 pb-3">
                    <DialogTitle>{isEdit ? 'Editar júri' : 'Novo júri'}</DialogTitle>
                    <DialogDescription>
                        {isEdit
                            ? 'As alterações ficam registradas no histórico do júri.'
                            : 'O número do processo é a chave do registro: não é possível cadastrar dois júris com o mesmo número neste órgão.'}
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
                    <ScrollArea className="flex-1 px-6">
                        <div className="space-y-4 pb-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <Label htmlFor="juri-numero">
                                        {labelOf('numero_processo', 'Número do processo (CNJ)')} *
                                    </Label>
                                    <Input
                                        id="juri-numero"
                                        value={form.numero_processo}
                                        onChange={(e) => set({ numero_processo: e.target.value })}
                                        placeholder="0001234-56.2026.8.21.0001"
                                        className="font-mono"
                                        required
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label>{labelOf('realizacao', 'Realização')} *</Label>
                                    <Select value={realizacao} onValueChange={handleRealizacaoChange}>
                                        <SelectTrigger><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            {realizacaoOptions.map((r) => (
                                                <SelectItem key={r.value} value={r.value}>
                                                    <span className="flex items-center gap-2">
                                                        <span className={`w-2 h-2 rounded-full ${r.dot}`} />
                                                        {r.label}
                                                        {!r.ativa && <span className="text-[11px] text-slate-400">(desativada)</span>}
                                                    </span>
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <p className="text-[11px] text-slate-400">{meta.description}</p>
                                </div>
                            </div>

                            {/* Bloco da data — muda conforme o desfecho da sessão. */}
                            {comportamento === 'cancelado' ? (
                                <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/30 p-3 space-y-3">
                                    <p className="text-sm font-medium text-rose-800 dark:text-rose-200 flex items-center gap-2">
                                        <Ban className="w-4 h-4" />
                                        Júri cancelado — sem data
                                    </p>
                                    {dataAnterior && (
                                        <p className="text-xs text-rose-700 dark:text-rose-300">
                                            A data <strong>{formatDateBR(dataAnterior)}</strong> será removida do
                                            júri e guardada no histórico de datas, com a justificativa abaixo.
                                        </p>
                                    )}
                                </div>
                            ) : comportamento === 'redesignado' ? (
                                <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/30 p-3 space-y-3">
                                    <p className="text-sm font-medium text-amber-800 dark:text-amber-200 flex items-center gap-2">
                                        <CalendarClock className="w-4 h-4" />
                                        Júri redesignado
                                    </p>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div className="space-y-1.5">
                                            <Label className="text-xs">Data anterior</Label>
                                            <Input
                                                value={dataAnterior ? formatDateBR(dataAnterior) : '—'}
                                                readOnly
                                                disabled
                                                className="bg-white/60 dark:bg-slate-900/60"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="juri-data" className="text-xs">Nova data do júri *</Label>
                                            <Input
                                                id="juri-data"
                                                type="date"
                                                value={form.data_juri}
                                                onChange={(e) => set({ data_juri: e.target.value })}
                                                required
                                            />
                                        </div>
                                    </div>
                                    <p className="text-xs text-amber-700 dark:text-amber-300">
                                        A nova data passa a ser a data do júri. A anterior é guardada no
                                        histórico de datas, com a justificativa abaixo.
                                    </p>
                                </div>
                            ) : (
                                <div className="space-y-1.5">
                                    <Label htmlFor="juri-data">
                                        {comportamento === 'pendente'
                                            ? 'Data prevista do júri'
                                            : labelOf('data_juri', 'Data do júri')} *
                                    </Label>
                                    <Input
                                        id="juri-data"
                                        type="date"
                                        value={form.data_juri}
                                        onChange={(e) => set({ data_juri: e.target.value })}
                                        required
                                    />
                                    {comportamentoAnterior === 'cancelado' && mudouRealizacao && (
                                        <p className="text-xs text-amber-600 dark:text-amber-400">
                                            Este júri estava cancelado: informe a
                                            {comportamento === 'pendente' ? ' data prevista da sessão.' : ' data em que a sessão ocorreu.'}
                                        </p>
                                    )}
                                    {comportamento === 'pendente' && (
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                            Quando a sessão acontecer, troque a realização para a opção de sessão realizada.
                                        </p>
                                    )}
                                </div>
                            )}

                            {/* Justificativa — obrigatória ao entrar em redesignado/cancelado. */}
                            {exigeJustificativa && (
                                <div className="space-y-1.5">
                                    <Label htmlFor="juri-justificativa">
                                        {comportamento === 'cancelado'
                                            ? 'Justificativa do cancelamento'
                                            : 'Justificativa da redesignação'}
                                        {mudouRealizacao ? ' *' : ''}
                                    </Label>
                                    <Textarea
                                        id="juri-justificativa"
                                        value={form.realizacao_justificativa}
                                        onChange={(e) => set({ realizacao_justificativa: e.target.value })}
                                        rows={2}
                                        placeholder={comportamento === 'cancelado'
                                            ? 'Ex.: óbito do réu; extinção da punibilidade'
                                            : 'Ex.: réu não intimado; ausência de testemunha essencial'}
                                        required={mudouRealizacao}
                                    />
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                        Fica registrada no histórico do júri junto com a mudança de data.
                                    </p>
                                </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {visibleCore.has('comarca') && (
                                    <div className="space-y-1.5">
                                        <Label htmlFor="juri-comarca">{labelOf('comarca', 'Comarca')}</Label>
                                        <Input
                                            id="juri-comarca"
                                            value={form.comarca}
                                            onChange={(e) => set({ comarca: e.target.value })}
                                            list="juri-comarcas"
                                            placeholder="Selecione ou digite"
                                        />
                                        <datalist id="juri-comarcas">
                                            {(settings?.comarcas || []).map((c) => <option key={c} value={c} />)}
                                        </datalist>
                                    </div>
                                )}
                                {visibleCore.has('tipo') && (
                                    <div className="space-y-1.5">
                                        <Label>{labelOf('tipo', 'Matéria / Tipo de júri')}</Label>
                                        <Select
                                            value={form.tipo || NENHUM}
                                            onValueChange={(v) => set({ tipo: v === NENHUM ? '' : v })}
                                        >
                                            <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value={NENHUM}>— não informado —</SelectItem>
                                                {tipoOptions.map((t) => (
                                                    <SelectItem key={t.sigla} value={t.sigla}>
                                                        {t.sigla} — {t.descricao}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                )}
                            </div>

                            {visibleCore.has('resultado') && (
                                <div className="space-y-1.5">
                                    <div className="flex items-end gap-3">
                                        <div className="space-y-1.5 w-32 shrink-0">
                                            <Label htmlFor="juri-reus">Réus no júri</Label>
                                            <Input id="juri-reus" type="number" min={1} max={50} step={1}
                                                value={form.reus}
                                                onChange={(e) => setReus(e.target.value)} />
                                        </div>
                                        {!variosReus && (
                                            <div className="space-y-1.5 flex-1 min-w-0">
                                                <Label>{labelOf('resultado', 'Espécie de resultado')}</Label>
                                                <Select
                                                    value={form.resultado || NENHUM}
                                                    onValueChange={(v) => set({ resultado: v === NENHUM ? '' : v })}
                                                >
                                                    <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value={NENHUM}>— não informado —</SelectItem>
                                                        {resultadoOptions.map((r) => (
                                                            <SelectItem key={r} value={r}>
                                                                {r}
                                                                {!(settings?.resultados || []).includes(r) && ' (fora da lista atual)'}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                        )}
                                    </div>
                                    {variosReus && (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-sky-200 dark:border-sky-900 p-3">
                                            <p className="sm:col-span-2 text-xs text-slate-600 dark:text-slate-300">
                                                Cada réu tem o seu resultado, e as métricas contam um resultado por réu.
                                                O nome (ou as iniciais) só identifica o réu neste júri.
                                            </p>
                                            {form.resultados_reus.map((valor, i) => (
                                                <div key={i} className="space-y-1">
                                                    <Label htmlFor={`juri-reu-nome-${i}`} className="text-xs">Réu {i + 1}</Label>
                                                    <Input
                                                        id={`juri-reu-nome-${i}`}
                                                        className="h-9"
                                                        maxLength={120}
                                                        placeholder="Nome ou iniciais (opcional)"
                                                        value={form.reus_nomes?.[i] || ''}
                                                        onChange={(e) => setNomeDoReu(i, e.target.value)}
                                                    />
                                                    <Select
                                                        value={valor || NENHUM}
                                                        onValueChange={(v) => setResultadoDoReu(i, v === NENHUM ? '' : v)}
                                                    >
                                                        <SelectTrigger
                                                            className="h-9"
                                                            aria-label={`${labelOf('resultado', 'Espécie de resultado')} do réu ${i + 1}`}
                                                        >
                                                            <SelectValue placeholder="Selecione" />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value={NENHUM}>— não informado —</SelectItem>
                                                            {resultadoOptions.map((r) => (
                                                                <SelectItem key={r} value={r}>{r}</SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                    {(settings?.dissolucaoResultados || []).includes(form.resultado) && !variosReus && (
                                        <p className="text-xs text-amber-600 dark:text-amber-400 flex items-start gap-1.5">
                                            <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                                            Este resultado é tratado como dissolução: entra no total de júris, mas fica
                                            fora do cálculo de espécies, matérias e aproveitamento.
                                        </p>
                                    )}
                                </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {visibleCore.has('promotor') && (
                                    <div className="space-y-1.5">
                                        <Label htmlFor="juri-promotor">{labelOf('promotor', 'Promotor(a)')}</Label>
                                        <Input
                                            id="juri-promotor"
                                            value={form.promotor}
                                            onChange={(e) => set({ promotor: e.target.value })}
                                        />
                                    </div>
                                )}
                            </div>

                            {/* Horários da sessão — a duração sai da diferença entre os dois. */}
                            {(visibleCore.has('horario_inicio') || visibleCore.has('horario')) && (
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                                    {visibleCore.has('horario_inicio') && (
                                        <div className="space-y-1.5">
                                            <Label htmlFor="juri-horario-inicio">
                                                {labelOf('horario_inicio', 'Horário de início')}
                                            </Label>
                                            <Input
                                                id="juri-horario-inicio"
                                                value={form.horario_inicio}
                                                onChange={(e) => set({ horario_inicio: e.target.value })}
                                                placeholder="13h00"
                                            />
                                        </div>
                                    )}
                                    {visibleCore.has('horario') && (
                                        <div className="space-y-1.5">
                                            <Label htmlFor="juri-horario">
                                                {labelOf('horario', 'Horário de conclusão')}
                                            </Label>
                                            <Input
                                                id="juri-horario"
                                                value={form.horario}
                                                onChange={(e) => set({ horario: e.target.value })}
                                                placeholder="18h30"
                                            />
                                        </div>
                                    )}
                                    <div className="space-y-1.5">
                                        <Label className="text-xs text-slate-400">Duração</Label>
                                        <div className="h-9 flex items-center px-3 rounded-md border border-dashed border-slate-200 dark:border-slate-700 text-sm tabular-nums text-slate-600 dark:text-slate-300">
                                            {duracaoPrevia === null ? '—' : formatDuracao(duracaoPrevia)}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {visibleCore.has('vara') && (
                                <div className="space-y-1.5">
                                    <Label htmlFor="juri-vara">{labelOf('vara', 'Vara / Órgão julgador')}</Label>
                                    <Input
                                        id="juri-vara"
                                        value={form.vara}
                                        onChange={(e) => set({ vara: e.target.value })}
                                    />
                                </div>
                            )}

                            <div className="space-y-1.5">
                                <Label>Responsável no órgão</Label>
                                <Select
                                    value={form.responsible_user_id || NENHUM}
                                    onValueChange={(value) => {
                                        if (value === NENHUM) {
                                            set({ responsible_user_id: '', responsible_user_name: '' });
                                            return;
                                        }
                                        const member = activeMembers.find((m) => m.user_id === value);
                                        set({
                                            responsible_user_id: value,
                                            responsible_user_name: member?.user_name || member?.user_email || '',
                                        });
                                    }}
                                >
                                    <SelectTrigger><SelectValue placeholder="Sem responsável" /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={NENHUM}>— sem responsável —</SelectItem>
                                        {activeMembers.map((member) => (
                                            <SelectItem key={member.user_id} value={member.user_id}>
                                                {member.user_name || member.user_email}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                {settings?.requireResponsible && !form.responsible_user_id && (
                                    <p className="text-xs text-rose-600 dark:text-rose-400">
                                        Este órgão exige um responsável para cada júri.
                                    </p>
                                )}
                            </div>

                            {visibleCore.has('observacoes') && (
                                <div className="space-y-1.5">
                                    <Label htmlFor="juri-obs">{labelOf('observacoes', 'Observações')}</Label>
                                    <Textarea
                                        id="juri-obs"
                                        value={form.observacoes}
                                        onChange={(e) => set({ observacoes: e.target.value })}
                                        rows={3}
                                        placeholder="Motivo da dissolução, particularidades da sessão, etc."
                                    />
                                </div>
                            )}

                            {customFields.length > 0 && (
                                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-4">
                                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                                        Colunas do órgão
                                    </p>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        {customFields.map((field) => (
                                            <div
                                                key={field.key}
                                                className={`space-y-1.5 ${field.type === 'textarea' ? 'sm:col-span-2' : ''}`}
                                            >
                                                <Label>
                                                    {field.label}{field.required ? ' *' : ''}
                                                </Label>
                                                {renderCustomField(field)}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Histórico de datas: quem vai redesignar precisa ver quantas
                                vezes este júri já foi adiado antes de adiar de novo. */}
                            {isEdit && (juri?.date_history?.length || 0) > 0 && (
                                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 flex items-center gap-1.5">
                                        <History className="w-3.5 h-3.5" />
                                        Histórico de datas ({juri.date_history.length})
                                    </p>
                                    <JuriDateHistory settings={settings} entries={juri.date_history} compact emptyHint={false} />
                                </div>
                            )}

                            {isEdit && juri?.source === 'import' && (
                                <Alert>
                                    <AlertDescription className="text-xs">
                                        Este júri veio da importação de <strong>{juri.imported_from || 'uma planilha'}</strong>.
                                        Editar aqui não altera o arquivo original; se a planilha for reimportada, a política de
                                        conflito do órgão decide se o dado editado é mantido.
                                    </AlertDescription>
                                </Alert>
                            )}
                        </div>
                    </ScrollArea>

                    <DialogFooter className="px-6 py-4 border-t border-slate-100 dark:border-slate-800">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                            disabled={saving}
                        >
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={saving} className="gap-2">
                            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                            {isEdit ? 'Salvar alterações' : 'Cadastrar júri'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
