import React, { useMemo, useState } from 'react';
import {
    Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Loader2, Wand2, AlertTriangle, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { logger } from '@/utils/logger';
import { bulkUpdateJuris } from '@/services/jurimetriaService';
import {
    getJurimetriaFields, realizacoesDoOrgao, JURIMETRIA_REALIZACOES_COM_JUSTIFICATIVA,
} from '@/constants/jurimetria';

const NENHUM = '__nenhum__';

/** Campos fixos que podem ser alterados em massa (espelha BULK_ALLOWED_CORE). */
const CAMPOS_FIXOS = [
    { key: 'realizacao', label: 'Realização' },
    { key: 'responsible_user_id', label: 'Responsável no órgão' },
    { key: 'data_juri', label: 'Data do júri' },
    { key: 'comarca', label: 'Comarca' },
    { key: 'tipo', label: 'Matéria / Tipo de júri' },
    { key: 'resultado', label: 'Espécie de resultado' },
    { key: 'promotor', label: 'Promotor(a)' },
    { key: 'vara', label: 'Vara / Órgão julgador' },
    { key: 'horario_inicio', label: 'Horário de início' },
    { key: 'horario', label: 'Horário de conclusão' },
    { key: 'observacoes', label: 'Observações' },
];

/**
 * Aplica a MESMA alteração a vários júris selecionados, em um ou mais campos
 * de uma vez: a realização (ex.: marcar vários como Pendente), o responsável,
 * a comarca, a espécie, colunas personalizadas…
 *
 * Só os campos escolhidos são enviados — os demais permanecem intactos em cada
 * registro, e cada júri recebe sua própria entrada de histórico. A realização
 * passa pela mesma regra da edição individual, júri a júri: quem não puder
 * receber a mudança (ex.: redesignar para a mesma data) fica de fora e o
 * motivo aparece ao final.
 */
export default function JuriBulkDialog({
    open, onOpenChange, organization, settings, members = [], selectedIds = [], onDone,
}) {
    const fields = useMemo(() => getJurimetriaFields(settings), [settings]);
    const customFields = useMemo(() => fields.filter((f) => f.custom), [fields]);
    const opcoesRealizacao = useMemo(
        () => realizacoesDoOrgao(settings).filter((r) => r.ativa),
        [settings]
    );
    const labelOf = (key, fallback) => fields.find((f) => f.key === key)?.label || fallback;

    const camposDisponiveis = useMemo(() => [
        ...CAMPOS_FIXOS.map((c) => ({ ...c, label: c.key === 'responsible_user_id' ? c.label : labelOf(c.key, c.label) })),
        ...customFields.map((f) => ({ key: f.key, label: f.label, custom: f })),
    ], [customFields, fields]);

    // Campos escolhidos, na ordem em que foram adicionados, com o valor de cada um.
    const [linhas, setLinhas] = useState([{ key: 'realizacao', value: '' }]);
    const [justificativa, setJustificativa] = useState('');
    const [saving, setSaving] = useState(false);
    const [falhas, setFalhas] = useState([]);

    const activeMembers = useMemo(() => members.filter((m) => m.active !== false), [members]);
    const escolhidos = new Set(linhas.map((l) => l.key));
    const linhaDe = (key) => linhas.find((l) => l.key === key);

    const realizacaoEscolhida = opcoesRealizacao.find((r) => r.value === linhaDe('realizacao')?.value);
    const comportamento = realizacaoEscolhida?.comportamento;
    const exigeJustificativa = JURIMETRIA_REALIZACOES_COM_JUSTIFICATIVA.includes(comportamento);
    const pedeData = comportamento === 'redesignado';

    const reset = () => {
        setLinhas([{ key: 'realizacao', value: '' }]);
        setJustificativa('');
        setFalhas([]);
    };

    const handleOpenChange = (next) => {
        if (!next) reset();
        onOpenChange(next);
    };

    const setLinha = (index, patch) => setLinhas((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));

    const addLinha = () => {
        const livre = camposDisponiveis.find((c) => !escolhidos.has(c.key));
        if (livre) setLinhas((prev) => [...prev, { key: livre.key, value: livre.custom?.type === 'boolean' ? false : '' }]);
    };

    // Redesignar exige a nova data: a linha da data entra sozinha.
    const escolherRealizacao = (index, value) => {
        setLinha(index, { value });
        const opcao = opcoesRealizacao.find((r) => r.value === value);
        if (opcao?.comportamento === 'redesignado' && !escolhidos.has('data_juri')) {
            setLinhas((prev) => [...prev, { key: 'data_juri', value: '' }]);
        }
    };

    const valorPreenchido = (linha) => {
        const campo = camposDisponiveis.find((c) => c.key === linha.key);
        if (campo?.custom?.type === 'boolean') return true;
        return linha.value !== '' && linha.value !== undefined && linha.value !== null;
    };

    const handleSubmit = async () => {
        if (selectedIds.length === 0) return;
        const pendente = linhas.find((l) => !valorPreenchido(l));
        if (pendente) {
            toast.error(`Informe o novo valor de "${camposDisponiveis.find((c) => c.key === pendente.key)?.label}".`);
            return;
        }
        if (pedeData && !linhaDe('data_juri')?.value) {
            toast.error('Informe a nova data do júri para a redesignação.');
            return;
        }
        if (exigeJustificativa && !justificativa.trim()) {
            toast.error(comportamento === 'cancelado'
                ? 'Informe a justificativa do cancelamento.'
                : 'Informe a justificativa da redesignação.');
            return;
        }

        const data = {};
        const values = {};
        for (const linha of linhas) {
            const campo = camposDisponiveis.find((c) => c.key === linha.key);
            const valor = linha.value === NENHUM ? '' : linha.value;
            if (linha.key === 'responsible_user_id') {
                const member = activeMembers.find((m) => m.user_id === valor);
                data.responsible_user_id = valor;
                data.responsible_user_name = valor ? (member?.user_name || member?.user_email || '') : '';
            } else if (campo?.custom) {
                values[linha.key] = valor;
            } else {
                data[linha.key] = valor;
            }
        }
        if (Object.keys(values).length > 0) data.values = values;
        if (escolhidos.has('realizacao') && exigeJustificativa) {
            data.realizacao_justificativa = justificativa.trim();
        }
        if (escolhidos.has('data_juri') && justificativa.trim()) data.justificativa = justificativa.trim();

        setSaving(true);
        try {
            const result = await bulkUpdateJuris(organization.id, selectedIds, data);
            const updated = result?.updated ?? 0;
            const naoAplicados = Array.isArray(result?.falhas) ? result.falhas : [];
            if (naoAplicados.length > 0) {
                setFalhas(naoAplicados);
                toast.warning(`${updated} júri(s) atualizado(s); ${naoAplicados.length} não puderam receber a alteração.`);
                if (onDone) onDone();
                return;
            }
            toast.success(
                `${updated} júri(s) atualizado(s).`
                + (result?.skipped ? ` ${result.skipped} ignorado(s).` : '')
            );
            handleOpenChange(false);
            if (onDone) onDone();
        } catch (error) {
            logger.error('[jurimetria] erro na atualização em massa:', error);
            toast.error(error?.message || 'Não foi possível aplicar a alteração.');
        } finally {
            setSaving(false);
        }
    };

    const renderValueInput = (linha, index) => {
        const id = `bulk-valor-${linha.key}`;
        const value = linha.value;
        const setValue = (v) => setLinha(index, { value: v });

        if (linha.key === 'realizacao') {
            return (
                <Select value={value} onValueChange={(v) => escolherRealizacao(index, v)}>
                    <SelectTrigger id={id}><SelectValue placeholder="Selecione a realização" /></SelectTrigger>
                    <SelectContent>
                        {opcoesRealizacao.map((r) => (
                            <SelectItem key={r.value} value={r.value}>
                                <span className="flex items-center gap-2">
                                    <span className={`w-2 h-2 rounded-full ${r.dot}`} />
                                    {r.label}
                                </span>
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            );
        }

        if (linha.key === 'responsible_user_id') {
            return (
                <Select value={value} onValueChange={setValue}>
                    <SelectTrigger id={id}><SelectValue placeholder="Selecione o responsável" /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value={NENHUM}>— remover responsável —</SelectItem>
                        {activeMembers.map((member) => (
                            <SelectItem key={member.user_id} value={member.user_id}>
                                {member.user_name || member.user_email}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            );
        }

        if (linha.key === 'data_juri') {
            return <Input id={id} type="date" value={value} onChange={(e) => setValue(e.target.value)} />;
        }

        if (linha.key === 'comarca') {
            return (
                <>
                    <Input
                        id={id}
                        value={value}
                        onChange={(e) => setValue(e.target.value)}
                        list="bulk-comarcas"
                        placeholder="Selecione ou digite a comarca"
                    />
                    <datalist id="bulk-comarcas">
                        {(settings?.comarcas || []).map((c) => <option key={c} value={c} />)}
                    </datalist>
                </>
            );
        }

        if (linha.key === 'tipo') {
            return (
                <Select value={value} onValueChange={setValue}>
                    <SelectTrigger id={id}><SelectValue placeholder="Selecione a matéria" /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value={NENHUM}>— limpar campo —</SelectItem>
                        {(settings?.tipos || []).map((t) => (
                            <SelectItem key={t.sigla} value={t.sigla}>{t.sigla} — {t.descricao}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            );
        }

        if (linha.key === 'resultado') {
            return (
                <Select value={value} onValueChange={setValue}>
                    <SelectTrigger id={id}><SelectValue placeholder="Selecione a espécie" /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value={NENHUM}>— limpar campo —</SelectItem>
                        {(settings?.resultados || []).map((r) => (
                            <SelectItem key={r} value={r}>{r}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            );
        }

        if (linha.key === 'observacoes') {
            return (
                <Textarea
                    id={id}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    rows={3}
                    placeholder="O texto substitui a observação atual de todos os selecionados."
                />
            );
        }

        const customField = customFields.find((f) => f.key === linha.key);
        if (customField) {
            switch (customField.type) {
                case 'boolean':
                    return (
                        <div className="flex items-center gap-2 h-10">
                            <Switch id={id} checked={value === true} onCheckedChange={setValue} />
                            <span className="text-sm text-slate-500">{value === true ? 'Sim' : 'Não'}</span>
                        </div>
                    );
                case 'date':
                    return <Input id={id} type="date" value={value} onChange={(e) => setValue(e.target.value)} />;
                case 'number':
                    return <Input id={id} type="number" value={value} onChange={(e) => setValue(e.target.value)} />;
                case 'select':
                    return (
                        <Select value={value} onValueChange={setValue}>
                            <SelectTrigger id={id}><SelectValue placeholder="Selecione" /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value={NENHUM}>— limpar campo —</SelectItem>
                                {(customField.options || []).map((option) => (
                                    <SelectItem key={option} value={option}>{option}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    );
                default:
                    return <Input id={id} value={value} onChange={(e) => setValue(e.target.value)} />;
            }
        }

        return <Input id={id} value={value} onChange={(e) => setValue(e.target.value)} />;
    };

    const canSubmit = selectedIds.length > 0 && linhas.length > 0 && linhas.every(valorPreenchido);

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent className="max-w-2xl max-h-[92vh] flex flex-col p-0 gap-0">
                <DialogHeader className="px-6 pt-6 pb-3">
                    <DialogTitle className="flex items-center gap-2">
                        <Wand2 className="w-5 h-5 text-indigo-500" />
                        Alterar em massa
                    </DialogTitle>
                    <DialogDescription>
                        Os campos escolhidos abaixo serão alterados nos <strong>{selectedIds.length}</strong> júri(s)
                        selecionado(s). Os demais campos não são tocados.
                    </DialogDescription>
                </DialogHeader>

                <ScrollArea className="flex-1 px-6">
                    <div className="space-y-3 pb-4">
                        {linhas.map((linha, index) => (
                            <div
                                key={linha.key}
                                className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 grid grid-cols-1 sm:grid-cols-[13rem_minmax(0,1fr)_auto] gap-2 sm:items-start"
                            >
                                <div className="space-y-1">
                                    <Label className="text-xs">Campo</Label>
                                    <Select
                                        value={linha.key}
                                        onValueChange={(key) => {
                                            const campo = camposDisponiveis.find((c) => c.key === key);
                                            setLinha(index, { key, value: campo?.custom?.type === 'boolean' ? false : '' });
                                        }}
                                    >
                                        <SelectTrigger aria-label={`Campo ${index + 1}`}><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            {camposDisponiveis
                                                .filter((c) => c.key === linha.key || !escolhidos.has(c.key))
                                                .map((c) => (
                                                    <SelectItem key={c.key} value={c.key}>{c.label}</SelectItem>
                                                ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1">
                                    <Label htmlFor={`bulk-valor-${linha.key}`} className="text-xs">
                                        {linha.key === 'data_juri' && pedeData ? 'Nova data do júri' : 'Novo valor'}
                                    </Label>
                                    {renderValueInput(linha, index)}
                                    {linha.key === 'realizacao' && realizacaoEscolhida && (
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                            {realizacaoEscolhida.description}
                                        </p>
                                    )}
                                </div>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-9 w-9 sm:mt-5 justify-self-end text-slate-500"
                                    onClick={() => setLinhas((prev) => prev.filter((_, i) => i !== index))}
                                    disabled={linhas.length === 1}
                                    aria-label="Tirar este campo da alteração"
                                >
                                    <X className="w-4 h-4" />
                                </Button>
                            </div>
                        ))}

                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="gap-1.5"
                            onClick={addLinha}
                            disabled={linhas.length >= camposDisponiveis.length}
                        >
                            <Plus className="w-4 h-4" />
                            Alterar outro campo
                        </Button>

                        {(exigeJustificativa || escolhidos.has('data_juri')) && (
                            <div className="space-y-1.5">
                                <Label htmlFor="bulk-justificativa">
                                    {comportamento === 'cancelado'
                                        ? 'Justificativa do cancelamento *'
                                        : comportamento === 'redesignado'
                                            ? 'Justificativa da redesignação *'
                                            : 'Justificativa da mudança de data (opcional)'}
                                </Label>
                                <Textarea
                                    id="bulk-justificativa"
                                    value={justificativa}
                                    onChange={(e) => setJustificativa(e.target.value)}
                                    rows={2}
                                    placeholder="Vale para todos os selecionados e fica no histórico de cada júri."
                                />
                            </div>
                        )}

                        {escolhidos.has('realizacao') && comportamento === 'cancelado' && (
                            <Alert>
                                <AlertTriangle className="w-4 h-4" />
                                <AlertDescription className="text-xs">
                                    Cancelar apaga a data de cada júri selecionado; a data anterior vai para o
                                    histórico de datas de cada um.
                                </AlertDescription>
                            </Alert>
                        )}

                        {escolhidos.has('resultado') && (
                            <Alert>
                                <AlertTriangle className="w-4 h-4" />
                                <AlertDescription className="text-xs">
                                    Alterar a espécie muda o aproveitamento calculado nos relatórios, porque cada espécie
                                    tem um peso próprio na tabela de pontuação do órgão.
                                </AlertDescription>
                            </Alert>
                        )}

                        {falhas.length > 0 && (
                            <Alert variant="destructive">
                                <AlertTriangle className="w-4 h-4" />
                                <AlertDescription className="text-xs space-y-1">
                                    <p className="font-medium">
                                        {falhas.length} júri(s) não receberam a alteração:
                                    </p>
                                    <ul className="list-disc pl-4 space-y-0.5 max-h-40 overflow-y-auto">
                                        {falhas.map((f) => (
                                            <li key={f.id}>
                                                <span className="font-mono">{f.numero_processo || f.id}</span>: {f.motivo}
                                            </li>
                                        ))}
                                    </ul>
                                </AlertDescription>
                            </Alert>
                        )}
                    </div>
                </ScrollArea>

                <DialogFooter className="px-6 py-4 border-t border-slate-100 dark:border-slate-800">
                    <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={saving}>
                        {falhas.length > 0 ? 'Fechar' : 'Cancelar'}
                    </Button>
                    <Button onClick={handleSubmit} disabled={!canSubmit || saving} className="gap-2">
                        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                        Aplicar a {selectedIds.length} júri(s)
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
