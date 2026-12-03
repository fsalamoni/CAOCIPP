import ProcedimentosVinculados from './ProcedimentosVinculados';
import SeloVinculo from './SeloVinculo';
import ProcessosVinculados from '@/components/secretaria/ProcessosVinculados';
import { registroDe } from '@/lib/registrosModulos';
import { ApoioNaFichaLazy } from '@/components/laboratorio/apoioLazy';
import React from 'react';
import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
    SheetDescription,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import StatusBadge from "@/components/ui/StatusBadge";
import {
    Pencil,
    MapPin,
    Calendar,
    User,
    FileText,
    FolderOpen,
    Lock,
    Clock,
    CheckCircle2,
    CheckCheck,
    Circle,
    ArrowRight,
    Send
} from "lucide-react";
import { format, isValid } from "date-fns";
import { ptBR } from "date-fns/locale";
import { parseLocalDate } from "@/lib/dateUtils";
import { calculateDerivedStatus, isProcessUrgent } from "@/utils/processUtils";

/**
 * ProcessDetailSheet — Side panel for viewing all details of a process.
 *
 * Uses the Sheet (Radix Dialog side="right") component for a smooth, non-blocking overlay.
 * Provides a timeline of the workflow, full observation text, and all metadata.
 *
 * Props:
 * - process: The process object to display
 * - open: boolean controlling open state
 * - onClose: callback when the sheet should close
 * - onEdit: callback to open the edit dialog
 * - getProcessField: the field alias resolver function
 */
export default function ProcessDetailSheet({ process, open, onClose, onEdit, getProcessField, organization, members = [], onAbrirRegistro }) {
    if (!process) return null;

    const formatDate = (dateStr) => {
        if (!dateStr) return null;
        const date = parseLocalDate(dateStr);
        if (!isValid(date)) return null;
        try {
            return format(date, "dd/MM/yyyy", { locale: ptBR });
        } catch {
            return null;
        }
    };

    const field = (key) => getProcessField(process, key);

    const isUrgent = isProcessUrgent(process);

    // Absolute v1.13.0 Resolution: Derived status avoids stale labels in the UI
    const derivedStatus = calculateDerivedStatus(process);

    const isRestricted = (() => {
        const val = field('access_restriction');
        return val === true || String(val).toLowerCase().trim() === 'sim';
    })();

    // Liga/desliga a fase "Aguarda retorno de terceiros" (Painel Administrativo
    // → Classificação (matérias)). Ausente/undefined = habilitada. Mesmo
    // desligada, o passo continua visível se este processo já tiver a data
    // preenchida — nunca esconde dados já preenchidos.
    const thirdPartyPhaseEnabled = organization?.thirdPartyPhaseEnabledConsultas !== false;
    const showThirdPartyPhase = thirdPartyPhaseEnabled || Boolean(field('third_party_referral_date'));

    // Timeline steps — each step has a label, date field key, and icon
    const timelineSteps = [
        { label: 'Entrada no CAO', key: 'entry_date', icon: Calendar },
        { label: 'Distribuição', key: 'distribution_date', icon: ArrowRight },
        { label: 'Início da Análise', key: 'analysis_start_date', icon: FileText },
        ...(showThirdPartyPhase ? [{ label: 'Remessa a Terceiros', key: 'third_party_referral_date', icon: Send }] : []),
        { label: 'Remessa p/ Revisão', key: 'review_submission_date', icon: Clock },
        { label: 'Revisão Concluída', key: 'reviewed_date', icon: CheckCheck },
        { label: 'Devolução após Revisão', key: 'review_return_date', icon: CheckCircle2 },
        { label: 'Arquivamento', key: 'archived_date', icon: FolderOpen },
    ];

    return (
        <Sheet open={open} onOpenChange={onClose}>
            <SheetContent side="right" className="w-full sm:max-w-lg overflow-y-auto p-0">
                {/* Header */}
                <SheetHeader className="px-6 pt-6 pb-4 border-b border-slate-100 dark:border-slate-800 bg-gradient-to-br from-slate-50 to-white dark:from-slate-900 dark:to-slate-950">
                    <div className="flex items-start justify-between gap-4">
                        <div className="space-y-2">
                            <div className="flex items-center gap-2">
                                <SheetTitle className="text-xl font-bold text-slate-900 dark:text-white">
                                    {field('process_number')}
                                </SheetTitle>
                                <SeloVinculo registro={process} contagem />
                                {isUrgent && (
                                    <Badge variant="destructive" className="text-[10px] px-2 py-0.5 h-5 border-none bg-rose-500 animate-pulse">
                                        URGENTE
                                    </Badge>
                                )}
                                {isRestricted && (
                                    <Badge variant="outline" className="text-[10px] px-2 py-0.5 h-5 border-amber-300 dark:border-amber-500 text-amber-600 dark:text-amber-100 bg-amber-50 dark:bg-amber-800">
                                        <Lock className="w-3 h-3 mr-1" />
                                        RESTRITO
                                    </Badge>
                                )}
                            </div>
                            <SheetDescription className="text-sm text-slate-500 dark:text-slate-400 line-clamp-1">
                                {field('consultant')}
                            </SheetDescription>
                        </div>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => { onEdit(process); onClose(false); }}
                            className="shrink-0 gap-1.5"
                        >
                            <Pencil className="w-3.5 h-3.5" />
                            Editar
                        </Button>
                    </div>
                    <div className="mt-3">
                        <StatusBadge status={derivedStatus} className="" />
                    </div>
                    {process.aditivo_de && (
                        <p className="mt-3 rounded-md border border-violet-200 dark:border-violet-700 bg-violet-50 dark:bg-violet-950/50 px-3 py-2 text-xs text-violet-900 dark:text-violet-100">
                            <strong>Aditivo nº {process.aditivo_numero}</strong> da consulta original, com tramitação própria. A fase e a linha do tempo abaixo são só deste aditivo.
                        </p>
                    )}
                </SheetHeader>

                {/* Content */}
                <div className="px-6 py-5 space-y-6">

                    {/* Dados Principais */}
                    <Section title="Dados Principais">
                        <DetailItem icon={User} label="Consulente" value={field('consultant')} />
                        <DetailItem icon={MapPin} label="Local dos Fatos" value={field('location')} />
                        {field('matter_category') && (
                            <div className="pt-2">
                                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Matéria da Consulta</p>
                                <div className="text-sm text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 rounded-lg p-3 border border-slate-100 dark:border-slate-700 space-y-1">
                                    <p><span className="font-medium">Geral:</span> {field('matter_category')}</p>
                                    {field('matter_subcategory') && (
                                        <p><span className="font-medium">Específica:</span> {field('matter_subcategory')}</p>
                                    )}
                                </div>
                            </div>
                        )}
                        <div className="pt-2">
                            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Objeto da Consulta</p>
                            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-800 rounded-lg p-3 border border-slate-100 dark:border-slate-700">
                                {field('matter_object') || <span className="text-slate-400 dark:text-slate-500 italic">Não informado</span>}
                            </p>
                        </div>
                        {field('responsible_user_name') && (
                            <DetailItem icon={User} label="Assessor Responsável" value={field('responsible_user_name')} />
                        )}
                    </Section>

                    <ApoioNaFichaLazy organization={organization} registro={process} />

                    {/* Timeline do Workflow */}
                    <Section title={process.aditivo_de ? `Linha do tempo do aditivo ${process.aditivo_numero}` : (Number(process.aditivos_count) > 0 ? 'Linha do tempo do original' : 'Timeline do Processo')}>
                        <div className="space-y-0">
                            {timelineSteps.map((step, idx) => {
                                const dateVal = field(step.key);
                                const formattedDate = formatDate(dateVal);
                                const isCompleted = !!formattedDate;
                                const isLast = idx === timelineSteps.length - 1;
                                const StepIcon = step.icon;

                                return (
                                    <div key={step.key} className="flex gap-3">
                                        {/* Timeline connector */}
                                        <div className="flex flex-col items-center">
                                            <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors ${isCompleted
                                                ? 'bg-indigo-100 dark:bg-indigo-800 text-indigo-600 dark:text-indigo-100'
                                                : 'bg-slate-100 dark:bg-slate-800 text-slate-300 dark:text-slate-600'
                                                }`}>
                                                {isCompleted
                                                    ? <StepIcon className="w-3.5 h-3.5" />
                                                    : <Circle className="w-3 h-3" />
                                                }
                                            </div>
                                            {!isLast && (
                                                <div className={`w-0.5 h-6 ${isCompleted ? 'bg-indigo-200 dark:bg-indigo-900' : 'bg-slate-100 dark:bg-slate-800'}`} />
                                            )}
                                        </div>
                                        {/* Step content */}
                                        <div className="pb-4 pt-0.5">
                                            <p className={`text-sm font-medium ${isCompleted ? 'text-slate-700 dark:text-slate-300' : 'text-slate-400 dark:text-slate-600'}`}>
                                                {step.label}
                                            </p>
                                            {formattedDate && (
                                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{formattedDate}</p>
                                            )}
                                            {step.key === 'third_party_referral_date' && isCompleted && field('third_party_recipient') && (
                                                <p className="text-xs text-cyan-600 dark:text-cyan-300 mt-0.5">
                                                    Remetido para: {field('third_party_recipient')}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </Section>

                    {/* Observações */}
                    {field('observations') && (
                        <Section title="Observações">
                            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap bg-slate-50 dark:bg-slate-800 rounded-lg p-3 border border-slate-100 dark:border-slate-700">
                                {field('observations')}
                            </p>
                        </Section>
                    )}

                    {/* Pasta na Rede */}
                    {field('network_folder') && (
                        <Section title="Pasta na Rede">
                            <p className="text-xs text-blue-600 dark:text-blue-200 font-mono bg-blue-50 dark:bg-blue-900 rounded-lg p-3 border border-blue-100 dark:border-blue-600 break-all">
                                {field('network_folder')}
                            </p>
                        </Section>
                    )}

                    {/* Processos eletrônicos ligados (integração do Processo Eletrônico) */}
                    {process?.id && process.organization_id && (
                        <ProcedimentosVinculados modulo="consultas" registro={process} organization={organization} members={members} onAbrir={onAbrirRegistro} />
                    )}

                    {process?.id && process.organization_id && <ProcessosVinculados orgId={process.organization_id} registro={{ modulo: 'consultas', ...registroDe('consultas', process.id, process) }} />}
                </div>
            </SheetContent>
        </Sheet>
    );
}

// ── Helper Components ──

function Section({ title, children }) {
    return (
        <div>
            <h3 className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-3">{title}</h3>
            {children}
        </div>
    );
}

function DetailItem({ icon: Icon, label, value }) {
    return (
        <div className="flex items-start gap-2.5 py-1.5">
            <Icon className="w-4 h-4 text-slate-400 dark:text-slate-500 mt-0.5 shrink-0" />
            <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
                <p className="text-sm text-slate-700 dark:text-slate-200 font-medium">
                    {value || <span className="text-slate-400 dark:text-slate-500 italic font-normal">Não informado</span>}
                </p>
            </div>
        </div>
    );
}

function MetaItem({ label, value }) {
    return (
        <div className="bg-slate-50 dark:bg-slate-800 rounded-md p-2">
            <p className="text-slate-400 dark:text-slate-500 font-medium">{label}</p>
            <p className="text-slate-600 dark:text-slate-300 font-mono mt-0.5 truncate" title={value || ''}>
                {value || '-'}
            </p>
        </div>
    );
}
