import React, { useState, useEffect, useRef } from 'react';
import DocumentosDoRegistro from '@/components/organization/DocumentosDoRegistro';
import ItensResponsavel from '@/components/organization/ItensResponsavel';
import { useAuth } from '@/lib/FirebaseAuthContext';
import { useOrgPermission } from '@/lib/OrganizationPermissionsContext';
import {
    updateParceria,
    updateAditivo,
    deleteAditivo,
    deleteParceria,
} from '@/services/functionsService';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from 'sonner';
import { Loader2, CheckCircle2, Lock, Trash2, Archive, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { format, isValid } from 'date-fns';
import { parseLocalDate, parseValidityPeriod, formatValidityPeriod, VIGENCIA_UNITS, calculateEndDate, isIndeterminateValidity, calculateRenewalNoticeDate, calculateReviewNoticeDate } from '@/lib/dateUtils';
import { getAutoDateForPhase } from '@/lib/phaseDates';
import { logger } from '@/utils/logger';
import { hasAdditives, calculateParceriaDerivedStatus } from '@/utils/parceriaUtils';
import { getMissingPhaseFields, PARCERIA_FIELD_LABELS } from '@/utils/parceriaPhases';
import { useAditivos } from '@/hooks/useFirestore';
import ProcessLogDialog from './ProcessLogDialog';
import EntityComments from './EntityComments';
import { LivePresenceIndicator } from '@/lib/LivePresence';
import { useFlag } from '@/lib/FeatureFlagsContext';
import { FEATURE_FLAGS } from '@/constants/featureFlags';

// Defaults alinhados com sanitizeParceriaSettings no backend.
const DEFAULT_TIPOS = ['Convênio', 'Termo de Cooperação', 'Termo de Fomento'];
const DEFAULT_ADITIVO_TIPOS = [
    'Aditivo de Prazo',
    'Aditivo de Valor',
    'Aditivo de Alteração',
    'Aditivo de Reequilíbrio',
    'Aditivo de Execução',
];
const DEFAULT_THIRD_PARTIES = ['Parceiro', 'Convenente', 'Outro Órgão Público', 'Terceiro'];

// Fases (espelhadas em functions-v2/src/shared/status.ts).
const PARCERIA_STATUSES = [
    'Pendente',
    'Em análise',
    'Em revisão',
    'Revisadas',
    'Aguarda Terceiros',
    'Parcerias',
    'Extintos',
];

// Fases selecionáveis do ADITIVO no modal. A CONCLUSÃO (fase "Parcerias") e a
// "Extintos" NÃO são definidas por aqui: a conclusão do aditivo é feita
// arrastando-o para "Parcerias" no Kanban (concludeAditivo), e o backend
// (updateAditivo) rejeita esses status. Por isso o seletor oferece apenas as
// fases anteriores à conclusão. Espelha PARCERIA_PHASE_REQUIREMENTS do backend.
const ADITIVO_STATUSES = [
    'Pendente',
    'Em análise',
    'Em revisão',
    'Revisadas',
    'Aguarda Terceiros',
];

/**
 * Opções do seletor de fase do ADITIVO. Se o aditivo já está numa fase fora da
 * lista (ex.: "Concluído" ou "Parcerias", definidas por concludeAditivo),
 * acrescenta a fase atual como item histórico para o Select não ficar vazio.
 */
function aditivoStatusOptions(currentStatus) {
    if (!currentStatus || ADITIVO_STATUSES.includes(currentStatus)) return ADITIVO_STATUSES;
    return [...ADITIVO_STATUSES, currentStatus];
}

// Campos de FASE da Parceria — os únicos que continuam gravaveis quando ela já
// teve aditivo. Nenhum deles está em FROZEN_WHEN_HAS_ADITIVO (backend:
// functions-v2/src/parcerias/update.ts), que congela a substância da Parceria
// (assunto, objeto, partes, tipo/número, assinatura, vigência, termo final e
// aviso de renovação) a partir do primeiro aditivo.
const PHASE_ONLY_FIELDS = [
    'status',
    'responsible_user_id', 'responsible_user_name', 'responsibility_date', 'distribution_date',
    'review_start_date', 'review_submission_date', 'reviewed_date', 'review_conclusion_date',
    'network_folder', 'observations',
    'third_party', 'third_party_referral_date', 'third_party_return_date',
    'archived_date', 'extinguished',
];

/** Recorta um objeto de mudanças deixando apenas os campos de fase. */
function pickPhaseFields(changes) {
    const out = {};
    for (const k of PHASE_ONLY_FIELDS) {
        if (changes && Object.prototype.hasOwnProperty.call(changes, k)) out[k] = changes[k];
    }
    return out;
}

// Rollback de marcadores por fase do ADITIVO (espelha PHASE_MARKER_FIELDS da
// Parceria, sem a fase "Parcerias" que não é atingida por aqui). Ao voltar o
// status para uma fase anterior, limpamos os marcadores de TODAS as fases
// posteriores — mesma lógica aplicada à Parceria original.
const ADITIVO_PHASE_MARKER_FIELDS = {
    'Em análise': { responsible_user_id: '', responsible_user_name: '', responsibility_date: '', distribution_date: '' },
    // Observações NÃO entram: são conteúdo, não marcador da fase.
    'Em revisão': { review_start_date: '', network_folder: '' },
    'Revisadas': { reviewed_date: '', review_conclusion_date: '' },
    'Aguarda Terceiros': { third_party_referral_date: '', third_party: '' },
};
const ADITIVO_PHASE_SEQUENCE = ['Pendente', 'Em análise', 'Em revisão', 'Revisadas', 'Aguarda Terceiros'];

/**
 * EditParceriaDialog — diálogo de edição no padrão de EditExpedienteDialog.
 *
 * Mesma estrutura visual de Tabs:
 *   - Dados Básicos: PGEA, Assunto, Partes, Objeto, Tipo/Número, Categoria, Urgência
 *   - Formalização: Tipo, Número, Assinatura, Vigência, Termo Final, Aviso Renovação
 *   - Fluxo de Trabalho: Assessor Responsável, Datas de Análise/Revisão/Terceiros, Observações, Status
 *   - Revisão e Arquivo: Pasta na Rede, Datas de Revisão, Conclusão
 *   - Colaboração (condicional): Comentários + Presença (flags)
 *
 * Suporta Parceria original (com lock se tem aditivos) OU aditivo (sempre
 * editável). Quando `isAdditive === true`, o `formData` é carregado a partir
 * de `additiveData` em vez de `parceria`.
 *
 * Permissões:
 *   - canDeleteRecords (config) || userRole admin/owner/creator → pode excluir
 *   - userRole === 'creator' → botão "Verificar Log"
 *
 * Log de acesso (flag access_audit_log): a Parceria não tem mais restrição
 * de acesso; o registro de log de auditoria é feito em outros pontos.
 */
export default function EditParceriaDialog({
    open,
    setOpen,
    parceria,
    members = [],
    organizationId,
    organization,
    userRole,
    isAdditive = false,
    additiveData = null,
    onSuccess,
}) {
    const { user } = useAuth();
    const canDeleteRecords = useOrgPermission('delete_records');
    const isCommentsOn = useFlag(FEATURE_FLAGS.PROCESS_COMMENTS.key);
    const isPresenceOn = useFlag(FEATURE_FLAGS.LIVE_PRESENCE.key);
    const showCollabTab = isCommentsOn || isPresenceOn;

    const [isSaving, setIsSaving] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [logOpen, setLogOpen] = useState(false);
    const [formData, setFormData] = useState({});
    // Item 6: termo final pode ser editado manualmente; após edição manual
    // paramos de sobrescrever com o cálculo automático.
    const [endDateTouched, setEndDateTouched] = useState(false);
    // Mesma ideia para as datas dos avisos: enquanto o usuário não editar a
    // data à mão, ela é derivada do período informado.
    const [renewalNoticeTouched, setRenewalNoticeTouched] = useState(false);
    const [reviewNoticeTouched, setReviewNoticeTouched] = useState(false);

    // Aba ativa (controlada) — o aviso de campos faltantes leva o usuário
    // direto para a aba onde o campo é preenchido.
    const [activeTab, setActiveTab] = useState('basic');

    // Aviso de fase: { title, message, missing: [{label, tabLabel}] }. Quando
    // preenchido, o formulário NÃO é enviado e o bloco de aviso é exibido.
    const [phaseWarning, setPhaseWarning] = useState(null);

    // Fase com que o formulário foi carregado — serve para saber se o usuário
    // realmente mexeu no seletor de status nesta sessão de edição.
    const [loadedStatus, setLoadedStatus] = useState('');

    // O aviso fica no topo do modal; ao aparecer, trazemos ele para a vista
    // (o usuário costuma estar rolado até o botão Salvar).
    const warningRef = useRef(null);
    useEffect(() => {
        if (phaseWarning && warningRef.current) {
            try {
                warningRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } catch { /* browsers antigos: ignora */ }
        }
    }, [phaseWarning]);

    // Formulários das abas de aditivo — mantidos AQUI (no pai) e não dentro do
    // painel, porque o Radix Tabs DESMONTA o conteúdo da aba inativa; se o
    // estado vivesse no painel, as edições de uma aba seriam perdidas ao trocar
    // de aba. Mantendo no pai, o botão principal "Salvar Alterações" persiste
    // TODAS as abas de uma vez (não há mais botão de salvar por aditivo).
    const [aditivoForms, setAditivoForms] = useState({});   // { [aditivoId]: formData }
    const [aditivoDirty, setAditivoDirty] = useState({});   // { [aditivoId]: bool }
    const anyAditivoDirty = Object.values(aditivoDirty).some(Boolean);

    // Lock: a Parceria ORIGINAL fica read-only quando tem aditivos. Para o
    // aditivo em si, nunca há lock.
    const isLocked = !isAdditive && hasAdditives(parceria);

    // Fonte da entidade (parceria original ou aditivo). Disponível no escopo
    // do componente para uso no render (abas de colaboração) e espelhando a
    // mesma expressão usada no useEffect que carrega o formData.
    const entitySource = isAdditive && additiveData ? additiveData : parceria;
    // Minuta, anexos e documento aprovado (da Parceria ou do aditivo): com o módulo ligado ou se já há documentos.
    const showDocsTab = !!parceria?.id && (!isAdditive || !!additiveData?.id) && (organization?.documentosRegistros?.parcerias?.enabled === true || Object.values(entitySource?.documentos_resumo || {}).some((n) => n > 0));

    // Aditivos da Parceria (somente ao editar a original): cada um vira uma
    // aba própria, somente leitura, com todas as informações do aditivo.
    const { aditivos } = useAditivos(parceria?.id, open && !isAdditive);

    // Quem "caminha" pelas fases: com um aditivo EM ANDAMENTO, é o ADITIVO que
    // muda de fase e o backend espelha a fase de volta na Parceria pai (mesma
    // regra do Kanban — ParceriaKanbanBoard.applyPhaseChange). Sem aditivo em
    // andamento (nenhum ainda, ou o último já concluído), é a própria Parceria.
    const hasPendingAditivo = !isAdditive && isLocked && !!parceria?.current_additive_id;
    const currentAditivo = hasPendingAditivo
        ? aditivos.find((a) => a.id === parceria.current_additive_id) || null
        : null;
    const statusGoesToAditivo = !!currentAditivo;
    // O doc do aditivo corrente ainda não chegou (ou sumiu): não dá para
    // decidir o alvo da fase, então o seletor fica desabilitado em vez de
    // fingir que salva.
    const statusSelectDisabled = hasPendingAditivo && !currentAditivo;

    // Parceria congelada e SEM aditivo em andamento: a substância continua
    // congelada, mas a FASE volta a ser da própria Parceria — é ela que o
    // Kanban move. Então o modal também pode movê-la, enviando SOMENTE os
    // campos de fase (PHASE_ONLY_FIELDS).
    const lockedPhaseOnly = isLocked && !hasPendingAditivo;
    const lockedPhaseChanged = lockedPhaseOnly && (formData.status || '') !== loadedStatus;

    // Campos de FASE (PHASE_ONLY_FIELDS) na tela: só ficam bloqueados quando a
    // tramitação é do aditivo em andamento — aí eles são preenchidos na aba
    // dele. Com a Parceria congelada mas sem aditivo em andamento, eles
    // continuam editáveis (é o que o backend aceita e o que a fase exige).
    const phaseFieldsDisabled = hasPendingAditivo;

    // Configurações do módulo vindas do banco do órgão.
    const tipos = organization?.parceriaSettings?.tipos?.length
        ? organization.parceriaSettings.tipos
        : DEFAULT_TIPOS;
    const aditivoTipos = organization?.parceriaSettings?.aditivoTipos?.length
        ? organization.parceriaSettings.aditivoTipos
        : DEFAULT_ADITIVO_TIPOS;
    const categorias = organization?.parceriaSettings?.categorias || [];
    const thirdParties = organization?.thirdPartiesSettingsParcerias?.length
        ? organization.thirdPartiesSettingsParcerias
        : DEFAULT_THIRD_PARTIES;

    // Helper: formata data para input type="date"
    const formatDateForInput = (value) => {
        if (!value) return '';
        try {
            const d = parseLocalDate(value);
            if (isValid(d)) return format(d, 'yyyy-MM-dd');
        } catch { /* fallthrough */ }
        return '';
    };

    // Helper: formata data para exibição (dd/MM/yyyy) nas abas de aditivo.
    const formatDateDisplay = (value) => {
        if (!value) return '—';
        try {
            const d = parseLocalDate(value);
            if (isValid(d)) return format(d, 'dd/MM/yyyy');
        } catch { /* fallthrough */ }
        return '—';
    };

    // Carrega o formData a partir da fonte (parceria ou aditivo).
    useEffect(() => {
        if (!open) return;
        const src = isAdditive && additiveData ? additiveData : parceria;
        if (!src) return;

        const srcStatus = src.status || calculateDerivedStatus(src) || 'Pendente';
        setLoadedStatus(srcStatus);

        // Resolve o assessor responsável por nome legados (mesma estratégia do
        // EditExpedienteDialog).
        let respId = src.responsible_user_id || '';
        const respName = src.responsible_user_name || '';
        if (!respId && respName && members?.length) {
            const found = members.find(
                (m) => m.user_id === respName
                    || m.user_name?.toLowerCase().trim() === respName.toString().toLowerCase().trim()
            );
            if (found) respId = found.user_id;
        }
        if (!respId && respName) respId = 'historical__advisor__placeholder';

        setFormData({
            pgea: src.pgea || '',
            subject: src.subject || '',
            object: src.object || '',
            parties: src.parties || '',
            partnership_type: src.partnership_type || '',
            partnership_number: src.partnership_number || '',
            categoria: src.categoria || '',
            signature_date: formatDateForInput(src.signature_date),
            demp: formatDateForInput(src.demp),
            validity_period: src.validity_period || '',
            // Vigência estruturada (número + unidade). Usa os campos próprios
            // quando existem; caso contrário, tenta interpretar o texto legado.
            ...(() => {
                if (Number(src.validity_value) > 0) {
                    return {
                        validity_value: String(src.validity_value),
                        validity_unit: VIGENCIA_UNITS.includes(src.validity_unit) ? src.validity_unit : 'meses',
                    };
                }
                const parsed = parseValidityPeriod(src.validity_period);
                return {
                    validity_value: parsed ? String(parsed.value) : '',
                    validity_unit: parsed ? parsed.unit : 'meses',
                };
            })(),
            // Item 4: 'vigência a contar de' — base do cálculo do termo final.
            // Default: assinatura (preserva comportamento atual).
            validity_starts_from: src.validity_starts_from || 'signature_date',
            end_date: formatDateForInput(src.end_date),
            // Itens 7/8/9: avisos automáticos.
            renewal_notice_period: src.renewal_notice_period || '',
            renewal_notice_period_unit: ['dias','meses','anos'].includes(src.renewal_notice_period_unit)
                ? src.renewal_notice_period_unit : 'dias',
            renewal_notice_date: formatDateForInput(src.renewal_notice_date),
            review_notice_period: src.review_notice_period || '',
            review_notice_period_unit: ['dias','meses','anos'].includes(src.review_notice_period_unit)
                ? src.review_notice_period_unit : 'meses',
            review_notice_date: formatDateForInput(src.review_notice_date),
            review_notice_recurring: src.review_notice_recurring === true,
            responsible_user_id: respId,
            responsible_user_name: respName,
            responsibility_date: formatDateForInput(src.responsibility_date),
            // Marcadores de fase que alimentam o Timeline da Parceria. Antes
            // não eram carregados: além de o Timeline ficar furado, as datas
            // automáticas por fase sobrescreviam valores já gravados.
            distribution_date: formatDateForInput(src.distribution_date),
            review_start_date: formatDateForInput(src.review_start_date),
            third_party_return_date: formatDateForInput(src.third_party_return_date),
            network_folder: src.network_folder || '',
            observations: src.observations || '',
            review_conclusion_date: formatDateForInput(src.review_conclusion_date),
            third_party: src.third_party || '',
            third_party_referral_date: formatDateForInput(src.third_party_referral_date),
            review_submission_date: formatDateForInput(src.review_submission_date),
            reviewed_date: formatDateForInput(src.reviewed_date),
            archived_date: formatDateForInput(src.archived_date),
            urgency_request: src.urgency_request === true
                || String(src.urgency_request).toLowerCase().trim() === 'sim',
            status: srcStatus,
            // Campos só de aditivo.
            aditivo_type: src.aditivo_type || '',
            aditivo_number: src.aditivo_number || 0,
        });
        // `members` é resolvido a partir do nome legados e não deve resetar o form
        // a cada mudança no roster.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, isAdditive, additiveData, parceria]);

    // Estado de UI reiniciado a cada abertura (aba, aviso de fase e os
    // marcadores de "editei esta data à mão").
    useEffect(() => {
        if (!open) return;
        setActiveTab('basic');
        setPhaseWarning(null);
        setEndDateTouched(false);
        setRenewalNoticeTouched(false);
        setReviewNoticeTouched(false);
    }, [open]);

    // (Re)inicializa os formulários das abas de aditivo a partir dos docs.
    // Preserva as abas com edições pendentes (dirty) para não descartar o que o
    // usuário digitou quando o Firestore devolve um snapshot novo. Também
    // remove entradas de aditivos que deixaram de existir.
    useEffect(() => {
        if (!open || isAdditive) return;
        setAditivoForms((prev) => {
            const next = { ...prev };
            for (const a of aditivos) {
                if (!aditivoDirty[a.id]) next[a.id] = buildAditivoForm(a);
            }
            for (const id of Object.keys(next)) {
                if (!aditivos.some((a) => a.id === id)) delete next[id];
            }
            return next;
        });
    }, [open, isAdditive, aditivos]);

    // Item 6: recalcula o Termo Final automaticamente quando os campos de
    // vigência mudam. Se o usuário já editou o end_date manualmente
    // (endDateTouched=true), paramos de sobrescrever.
    useEffect(() => {
        if (!open || endDateTouched) return;
        const computed = calculateEndDate({
            signatureDate: formData.signature_date,
            demp: formData.demp,
            validityStartsFrom: formData.validity_starts_from || 'signature_date',
            validityPeriod: formData.validity_period,
            validityValue: formData.validity_value,
            validityUnit: formData.validity_unit,
            endDate: formData.end_date,
        });
        // Se o cálculo mudou o end_date, atualiza o form.
        if (computed !== formData.end_date) {
            setFormData((prev) => ({ ...prev, end_date: computed || null }));
        }
    }, [
        open,
        endDateTouched,
        formData.signature_date,
        formData.demp,
        formData.validity_starts_from,
        formData.validity_period,
        formData.validity_value,
        formData.validity_unit,
    ]);

    // Itens 7/8/9: recalcula as datas dos avisos automáticos quando o período
    // (ou a data-base) muda.
    //
    // Regras — nesta ordem:
    //   1. Se o usuário editou a data à mão (…Touched), não mexemos mais nela.
    //   2. Com período > 0 e data-base disponível, a data é derivada.
    //   3. Se o cálculo não é possível (sem Termo Final, por exemplo), a data
    //      existente é PRESERVADA — nunca apagamos um valor já gravado por não
    //      conseguir recalculá-lo.
    useEffect(() => {
        if (!open) return;
        // Aviso de Renovação: Termo Final MENOS o período informado.
        if (!renewalNoticeTouched && Number(formData.renewal_notice_period) > 0) {
            const newRenewal = calculateRenewalNoticeDate(
                formData.end_date,
                formData.renewal_notice_period,
                formData.renewal_notice_period_unit,
            );
            if (newRenewal && newRenewal !== formData.renewal_notice_date) {
                setFormData((prev) => ({ ...prev, renewal_notice_date: newRenewal }));
            }
        }
        // Aviso de Revisão: data-base (assinatura ou DEMP) MAIS o período.
        if (!reviewNoticeTouched && Number(formData.review_notice_period) > 0) {
            const newReview = calculateReviewNoticeDate(
                formData.signature_date,
                formData.demp,
                formData.validity_starts_from || 'signature_date',
                formData.review_notice_period,
                formData.review_notice_period_unit,
                formData.review_notice_recurring === true,
                parceria?.review_notice_handled_date || null,
            );
            if (newReview && newReview !== formData.review_notice_date) {
                setFormData((prev) => ({ ...prev, review_notice_date: newReview }));
            }
        }
    }, [
        open,
        renewalNoticeTouched,
        reviewNoticeTouched,
        formData.end_date,
        formData.signature_date,
        formData.demp,
        formData.validity_starts_from,
        formData.renewal_notice_period,
        formData.renewal_notice_period_unit,
        formData.review_notice_period,
        formData.review_notice_period_unit,
        formData.review_notice_recurring,
    ]);

    // Status derivado — usa a função canônica (com aliases e prioridade do
    // campo `status`) para não divergir do Kanban/planilha.
    function calculateDerivedStatus(p) {
        return calculateParceriaDerivedStatus(p);
    }

    // Rollback de campos ao voltar o status para uma fase anterior: limpa os
    // marcadores de TODAS as fases posteriores à fase escolhida. Espelha o
    // rollback do Kanban (ParceriaKanbanBoard.PHASE_MARKER_FIELDS).
    const PHASE_MARKER_FIELDS = {
        'Em análise': { responsible_user_id: null, responsible_user_name: null, responsibility_date: null, distribution_date: null },
        // Observações NÃO entram: são conteúdo, não marcador da fase (ver `object`).
        'Em revisão': { review_start_date: null, network_folder: '' },
        'Revisadas': { reviewed_date: null, review_conclusion_date: null },
        'Aguarda Terceiros': { third_party_referral_date: null, third_party: null },
        'Parcerias': {
            third_party_return_date: null, partnership_type: null, partnership_number: null,
            signature_date: null, publication_date: null, demp: null, validity_period: null,
            end_date: null, renewal_notice_date: null,
        },
    };
    const PHASE_SEQUENCE = ['Pendente', 'Em análise', 'Em revisão', 'Revisadas', 'Aguarda Terceiros', 'Parcerias', 'Extintos'];
    const getRollbackByStatus = (status) => {
        const targetIdx = PHASE_SEQUENCE.indexOf(status);
        if (targetIdx < 0) return {};
        const rollback = {};
        PHASE_SEQUENCE.forEach((phase, idx) => {
            if (idx > targetIdx && PHASE_MARKER_FIELDS[phase]) {
                Object.assign(rollback, PHASE_MARKER_FIELDS[phase]);
            }
        });
        return rollback;
    };

    // Mapa de fases → data automática. Espelhado em:
    //   - functions-v2/src/shared/phaseDates.ts (backend — update.ts, updateAditivo.ts)
    //   - src/lib/phaseDates.js (este frontend)
    // Centralizado em lib/phaseDates.js para evitar divergência.
    // Quando o user troca o status, injetamos a data atual do campo
    // correspondente SE ele ainda não estiver preenchido (preserva edição manual).
    // Assim o user VÊ a data no formulário e o backend não precisa recalcular
    // (evita a sensação de "salvei e a data apareceu magicamente").

    // Monta o objeto `changes` da Parceria/aditivo (modo principal) a partir do
    // formData, com as mesmas normalizações de sempre (vigência, sentinelas,
    // responsável). Extraído para reuso.
    const buildMainChanges = () => {
        const changes = { ...formData };
        // Vigência: compõe o texto ('N unidade') a partir do número +
        // unidade quando informado. Sem número válido, preserva o valor
        // legado de validity_period e não grava os campos estruturados.
        const vv = Number(changes.validity_value);
        if (Number.isFinite(vv) && vv > 0) {
            changes.validity_value = vv;
            changes.validity_unit = VIGENCIA_UNITS.includes(changes.validity_unit) ? changes.validity_unit : 'meses';
            changes.validity_period = formatValidityPeriod(vv, changes.validity_unit);
        } else {
            delete changes.validity_value;
            delete changes.validity_unit;
        }
        // Limpar campos vazios para null (exceto strings "")
        for (const k of Object.keys(changes)) {
            if (changes[k] === '') changes[k] = null;
        }
        // Normalizar sentinelas de Select (Radix não permite value=""):
        // o usuário escolheu "—" => voltamos para string vazia, que o
        // backend normaliza como null.
        for (const k of ['partnership_type', 'categoria', 'third_party']) {
            if (changes[k] === '__none__') changes[k] = null;
        }
        // Valida validity_starts_from — se vazio, default signature_date.
        if (!changes.validity_starts_from) {
            changes.validity_starts_from = 'signature_date';
        }
        // responsible_user_name baseado no member selecionado
        if (changes.responsible_user_id) {
            const m = members.find((mm) => mm.user_id === changes.responsible_user_id);
            if (m) changes.responsible_user_name = m.user_name;
        }
        return changes;
    };

    // Checa, ANTES de chamar a Cloud Function, se a fase escolhida tem todos os
    // campos obrigatórios (mesmo mapa do backend — parceriaPhases espelha
    // PARCERIA_PHASE_REQUIREMENTS). Devolve `true` quando está tudo certo;
    // quando falta algo, monta o aviso dizendo EXATAMENTE o que preencher,
    // abre a aba do primeiro campo faltante e devolve `false` (nada é enviado).
    const validatePhaseBeforeSave = (mainChanges) => {
        // 1) Entidade principal (Parceria ou, no modo aditivo, o próprio aditivo).
        if (mainChanges?.status) {
            const currentStored = entitySource?.status || '';
            if (mainChanges.status !== currentStored) {
                const merged = { ...(entitySource || {}), ...mainChanges };
                const missing = getMissingPhaseFields(merged, mainChanges.status, { isAditivo: isAdditive });
                if (missing.length > 0) {
                    setPhaseWarning({
                        title: `Faltam dados para a fase "${mainChanges.status}"`,
                        message: isAdditive
                            ? 'Preencha os campos abaixo para o aditivo entrar nesta fase:'
                            : 'Preencha os campos abaixo para a Parceria entrar nesta fase:',
                        missing,
                    });
                    if (missing[0]?.tab) setActiveTab(missing[0].tab);
                    return false;
                }
            }
        }

        // 2) Abas de aditivo com alterações pendentes.
        if (!isAdditive) {
            for (const a of aditivos) {
                if (!aditivoDirty[a.id]) continue;
                const form = aditivoForms[a.id] || buildAditivoForm(a);
                if (!form?.status || form.status === (a.status || '')) continue;
                const merged = { ...a, ...form };
                const missing = getMissingPhaseFields(merged, form.status, { isAditivo: true });
                if (missing.length > 0) {
                    setPhaseWarning({
                        title: `Aditivo ${a.aditivo_number}: faltam dados para a fase "${form.status}"`,
                        message: 'Preencha os campos abaixo na aba do aditivo para ele entrar nesta fase:',
                        missing: missing.map((m) => ({ ...m, tabLabel: `Aditivo ${a.aditivo_number}` })),
                    });
                    setActiveTab(`aditivo-${a.id}`);
                    return false;
                }
            }
        }

        setPhaseWarning(null);
        return true;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        // Parceria congelada (já teve aditivo) e sem aditivo corrente: só a
        // FASE vai para o backend — os campos congelados seriam recusados por
        // updateParceria e não devem ser tocados.
        let mainChanges = null;
        if (isAdditive || !isLocked) mainChanges = buildMainChanges();
        else if (lockedPhaseChanged) mainChanges = pickPhaseFields(buildMainChanges());
        if (!validatePhaseBeforeSave(mainChanges)) {
            toast.error('Não foi possível salvar: há campos obrigatórios em branco para a fase escolhida.');
            return;
        }
        try {
            setIsSaving(true);
            let savedCount = 0;

            // 1) Entidade principal do modal:
            //    - modo aditivo direto (isAdditive): salva o aditivo;
            //    - modo Parceria SEM aditivos (editável): salva a Parceria;
            //    - modo Parceria COM aditivos (isLocked): a substância continua
            //      congelada; salva as abas de aditivo e, quando não há aditivo
            //      corrente, também a FASE da Parceria (só PHASE_ONLY_FIELDS).
            if (isAdditive) {
                await updateAditivo({
                    parceriaId: parceria.id,
                    aditivoId: additiveData.id,
                    organizationId,
                    changes: mainChanges,
                });
                savedCount += 1;
            } else if (mainChanges) {
                await updateParceria({
                    id: parceria.id,
                    organizationId,
                    changes: mainChanges,
                });
                savedCount += 1;
            }

            // 2) Abas de aditivo: salva TODAS as que têm alterações pendentes.
            //    Cada painel expõe { isDirty(), save() } via ref. Um único botão
            //    "Salvar Alterações" persiste todas as abas.
            if (!isAdditive) {
                for (const a of aditivos) {
                    if (!aditivoDirty[a.id]) continue;
                    const res = await saveAditivoDoc(a, aditivoForms[a.id] || buildAditivoForm(a));
                    if (res.saved) savedCount += 1;
                }
                if (savedCount > 0) setAditivoDirty({});
            }

            if (savedCount === 0) {
                toast.info('Nenhuma alteração para salvar.');
                return;
            }
            toast.success(savedCount > 1 ? 'Alterações salvas!' : (isAdditive ? 'Aditivo atualizado!' : 'Alterações salvas!'));
            setOpen(false);
            if (onSuccess) onSuccess();
        } catch (error) {
            logger.error('Error saving parceria/aditivo:', error);
            // Regra de fase recusada pelo backend (última linha de defesa): o
            // texto já diz o que falta — mostramos no mesmo bloco de aviso, que
            // fica visível no modal, em vez de só num toast que some.
            if (error?.code === 'functions/failed-precondition' || /preencha|congelado|EXTINGUIR/i.test(error?.message || '')) {
                setPhaseWarning({
                    title: 'A alteração não foi aceita',
                    message: error.message,
                    missing: [],
                });
            }
            toast.error('Erro ao salvar: ' + error.message);
        } finally {
            setIsSaving(false);
        }
    };

    const handleDelete = async () => {
        if (isAdditive) {
            const msg = `Excluir o Aditivo #${additiveData?.aditivo_number}? Esta ação é irreversível.`;
            if (!window.confirm(msg)) return;
            try {
                setIsDeleting(true);
                await deleteAditivo({ parceriaId: parceria.id, aditivoId: additiveData.id, organizationId });
                toast.success('Aditivo excluído!');
                setOpen(false);
                if (onSuccess) onSuccess();
            } catch (error) {
                logger.error('Error deleting aditivo:', error);
                toast.error('Erro ao excluir: ' + error.message);
            } finally {
                setIsDeleting(false);
            }
        } else {
            const msg = `Excluir a Parceria ${parceria.pgea}? Esta ação apaga também todos os aditivos.`;
            if (!window.confirm(msg)) return;
            try {
                setIsDeleting(true);
                await deleteParceria({ id: parceria.id, organizationId });
                toast.success('Parceria excluída!');
                setOpen(false);
                if (onSuccess) onSuccess();
            } catch (error) {
                logger.error('Error deleting parceria:', error);
                toast.error('Erro ao excluir: ' + error.message);
            } finally {
                setIsDeleting(false);
            }
        }
    };

    // Voltar de fase LIMPA os marcadores das fases posteriores (mesma regra do
    // Kanban). Como aqui isso acontece com um clique no seletor, pedimos
    // confirmação listando o que realmente será apagado — só os campos que hoje
    // têm conteúdo. Devolve false se o usuário cancelar.
    const confirmRollback = (rollback, current, toStatus, entityLabel) => {
        const willClear = Object.keys(rollback || {}).filter((k) => {
            const v = current?.[k];
            return v !== null && v !== undefined && String(v).trim() !== '';
        });
        if (willClear.length === 0) return true;
        const labels = willClear.map((k) => PARCERIA_FIELD_LABELS[k] || k);
        return window.confirm(
            `Voltar ${entityLabel} para a fase "${toStatus}" vai APAGAR os dados das fases seguintes:\n\n`
            + `• ${labels.join('\n• ')}\n\nDeseja continuar?`
        );
    };

    const handleStatusChange = (status) => {
        // A extinção é uma ação terminal, com confirmação própria (o backend
        // exige digitar "EXTINGUIR" e só aceita a partir da fase "Parcerias").
        // Por isso ela NÃO é definida por este seletor.
        if (status === 'Extintos' && formData.status !== 'Extintos') {
            setPhaseWarning({
                title: 'A fase "Extintos" não é definida por aqui',
                message: 'Use a ação "Extinguir Parceria" (no painel da Parceria ou no Kanban): ela exige confirmação e registra a extinção corretamente.',
                missing: [],
            });
            return;
        }
        // Com a Parceria congelada (já teve aditivo), o rollback fica restrito
        // aos campos de fase: os campos congelados não são enviados ao backend,
        // então também não podem sumir da tela.
        const rollback = lockedPhaseOnly
            ? pickPhaseFields(getRollbackByStatus(status))
            : getRollbackByStatus(status);
        if (!confirmRollback(rollback, formData, status, 'a Parceria')) return;
        setPhaseWarning(null);
        // 1) Rollback dos marcadores das fases posteriores (limpa se voltou)
        // 2) Injeta a data automática da fase alvo (se ainda não existir)
        // Resultado: o user VÊ a data no formulário imediatamente após trocar
        // o status, sem precisar salvar para "descobrir" que o backend gravou.
        setFormData((prev) => {
            const autoDate = getAutoDateForPhase(status, prev);
            // Sair de "Extintos" para uma fase anterior "des-extingue" a
            // Parceria (mesma regra do handleBackwardMove do Kanban); sem isso
            // o registro continuaria aparecendo como extinto em toda a UI.
            const undoExtinction = prev.status === 'Extintos'
                ? { extinguished: false, archived_date: null }
                : {};
            return { ...prev, status, ...rollback, ...autoDate, ...undoExtinction };
        });
    };

    const handleResponsibleChange = (userId) => {
        if (userId === 'historical__advisor__placeholder') return;
        if (userId === '__none__') {
            setFormData((prev) => ({
                ...prev,
                responsible_user_id: '',
                responsible_user_name: '',
            }));
            return;
        }
        const member = members.find((m) => m.user_id === userId);
        setFormData((prev) => ({
            ...prev,
            responsible_user_id: userId,
            responsible_user_name: member?.user_name || '',
        }));
    };

    // ---- Handlers das abas de aditivo (estado mantido no pai) -------------
    const handleAditivoChange = (id, patch) => {
        setAditivoForms((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
        setAditivoDirty((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
    };

    // Troca de fase do aditivo: injeta a data automática da fase-alvo (se ainda
    // não houver) e faz rollback dos marcadores das fases posteriores. Mesma
    // lógica de handleStatusChange da Parceria.
    const handleAditivoStatusChange = (id, status) => {
        const aditivoLabel = `o Aditivo ${aditivos.find((a) => a.id === id)?.aditivo_number ?? ''}`.trim();
        if (!confirmRollback(getAditivoRollback(status), aditivoForms[id], status, aditivoLabel)) return;
        setPhaseWarning(null);
        setAditivoForms((prev) => {
            const cur = prev[id] || {};
            const rollback = getAditivoRollback(status);
            const autoDate = getAutoDateForPhase(status, cur);
            return { ...prev, [id]: { ...cur, status, ...rollback, ...autoDate } };
        });
        setAditivoDirty((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
    };

    // Salva um aditivo: monta o diff (só o que mudou vs. o doc original) e chama
    // updateAditivo (que gera o log). Lança em erro para o handler principal.
    const saveAditivoDoc = async (a, form) => {
        const changes = {};
        const compare = (key, current, original) => {
            const c = (current === '' || current === null || current === undefined) ? null : current;
            const o = (original === '' || original === null || original === undefined) ? null : original;
            if (c !== o) changes[key] = c;
        };
        compare('pgea', form.pgea, a.pgea);
        compare('subject', form.subject, a.subject);
        compare('object', form.object, a.object);
        compare('parties', form.parties, a.parties);
        compare('responsible_user_id', form.responsible_user_id, a.responsible_user_id);
        compare('responsible_user_name', form.responsible_user_name, a.responsible_user_name);
        compare('responsibility_date', form.responsibility_date, a.responsibility_date);
        compare('distribution_date', form.distribution_date, a.distribution_date);
        compare('review_start_date', form.review_start_date, a.review_start_date);
        compare('review_submission_date', form.review_submission_date, a.review_submission_date);
        compare('review_conclusion_date', form.review_conclusion_date, a.review_conclusion_date);
        compare('reviewed_date', form.reviewed_date, a.reviewed_date);
        compare('network_folder', form.network_folder, a.network_folder);
        compare('observations', form.observations, a.observations);
        compare('third_party', form.third_party, a.third_party);
        compare('third_party_referral_date', form.third_party_referral_date, a.third_party_referral_date);
        compare('status', form.status, a.status);

        if (Object.keys(changes).length === 0) return { saved: false };

        // Data de distribuição ao (re)atribuir assessor (o backend também aplica;
        // mantemos por consistência/visibilidade com a Parceria).
        if (changes.responsible_user_id
            && changes.responsible_user_id !== a.responsible_user_id
            && !changes.distribution_date) {
            changes.distribution_date = new Date().toISOString().split('T')[0];
        }

        await updateAditivo({
            parceriaId: parceria.id,
            aditivoId: a.id,
            organizationId,
            changes,
        });
        return { saved: true };
    };

    const canDelete = (userRole === 'admin' || userRole === 'owner' || userRole === 'creator' || canDeleteRecords)
        && !isLocked;

    const renderValidationSignal = (field) => {
        if (formData[field] && String(formData[field]).trim() !== '') {
            return <CheckCircle2 className="w-4 h-4 text-emerald-500 animate-in zoom-in duration-300" />;
        }
        return null;
    };

    if (!parceria) return null;

    const title = isAdditive
        ? `Editar Aditivo #${additiveData?.aditivo_number} (${additiveData?.aditivo_type_label || additiveData?.aditivo_type})`
        : `Editar Parceria ${parceria.pgea || ''}`;

    return (
        <>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className={cn(
                    'max-h-[90vh] overflow-y-auto',
                    !isAdditive && aditivos.length > 0 ? 'max-w-5xl' : 'max-w-3xl'
                )}>
                    <DialogHeader>
                        <div className="flex items-center justify-between gap-2">
                            <DialogTitle>{title}</DialogTitle>
                            {isLocked && (
                                <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-amber-100 text-amber-700 border border-amber-200">
                                    <Lock className="w-3 h-3" />
                                    Bloqueado (possui {parceria.aditivo_count} aditivo{parceria.aditivo_count > 1 ? 's' : ''})
                                </span>
                            )}
                        </div>
                    </DialogHeader>

                    <form onSubmit={handleSubmit} className="mt-4">
                        {/* Aviso de fase: aparece ao tentar salvar uma mudança de
                            status sem os campos obrigatórios daquela fase. */}
                        {phaseWarning && (
                            <div
                                ref={warningRef}
                                role="alert"
                                className="mb-4 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-4"
                            >
                                <div className="flex items-start gap-3">
                                    <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">
                                            {phaseWarning.title}
                                        </p>
                                        <p className="text-xs text-amber-800 dark:text-amber-200 mt-1">
                                            {phaseWarning.message}
                                        </p>
                                        {phaseWarning.missing?.length > 0 && (
                                            <ul className="mt-2 space-y-1">
                                                {phaseWarning.missing.map((m) => (
                                                    <li key={m.field} className="text-xs text-amber-900 dark:text-amber-100 flex items-start gap-1.5">
                                                        <span className="mt-1 w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                                                        <span>
                                                            <strong>{m.label}</strong>
                                                            {m.tabLabel ? <span className="text-amber-700 dark:text-amber-300"> — aba "{m.tabLabel}"</span> : null}
                                                        </span>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                    </div>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="shrink-0 h-7 px-2 text-amber-700 dark:text-amber-300"
                                        onClick={() => setPhaseWarning(null)}
                                    >
                                        Fechar
                                    </Button>
                                </div>
                            </div>
                        )}
                        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                            <TabsList className="flex w-full flex-wrap h-auto">
                                <TabsTrigger value="basic" className="flex-1 min-w-[8rem]">Dados Básicos</TabsTrigger>
                                <TabsTrigger value="workflow" className="flex-1 min-w-[8rem]">Fluxo de Trabalho</TabsTrigger>
                                <TabsTrigger value="archive" className="flex-1 min-w-[8rem]">Revisão e Arquivo</TabsTrigger>
                                {showDocsTab && <TabsTrigger value="docs" className="flex-1 min-w-[8rem]">Documentos</TabsTrigger>}
                                {showCollabTab && <TabsTrigger value="collab" className="flex-1 min-w-[8rem]">Colaboração</TabsTrigger>}
                                {!isAdditive && aditivos.map((a) => (
                                    <TabsTrigger
                                        key={a.id}
                                        value={`aditivo-${a.id}`}
                                        className="flex-1 min-w-[8rem] text-amber-700 data-[state=active]:text-amber-800"
                                    >
                                        Aditivo {a.aditivo_number}
                                    </TabsTrigger>
                                ))}
                            </TabsList>

                            {/* ===================== DADOS BÁSICOS ===================== */}
                            <TabsContent value="basic" className="space-y-4 mt-4">
                                {!isAdditive && (
                                    <div>
                                        <div className="flex items-center justify-between">
                                            <Label htmlFor="pgea">PGEA</Label>
                                            {renderValidationSignal('pgea')}
                                        </div>
                                        <Input
                                            id="pgea"
                                            value={formData.pgea || ''}
                                            disabled={isLocked}
                                            onChange={(e) => setFormData({ ...formData, pgea: e.target.value })}
                                            className="mt-1 font-mono"
                                        />
                                    </div>
                                )}

                                {isAdditive && (
                                    <div>
                                        <div className="flex items-center justify-between">
                                            <Label>Tipo do Aditivo</Label>
                                            {renderValidationSignal('aditivo_type')}
                                        </div>
                                        <Select
                                            value={formData.aditivo_type || ''}
                                            onValueChange={(val) => setFormData({ ...formData, aditivo_type: val })}
                                        >
                                            <SelectTrigger className="mt-1">
                                                <SelectValue placeholder="Selecione" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {aditivoTipos.map((t) => (
                                                    <SelectItem key={t} value={t}>{t}</SelectItem>
                                                ))}
                                                {formData.aditivo_type && !aditivoTipos.includes(formData.aditivo_type) && (
                                                    <SelectItem value={formData.aditivo_type}>{formData.aditivo_type} (Histórico)</SelectItem>
                                                )}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                )}

                                <div>
                                    <div className="flex items-center justify-between">
                                        <Label htmlFor="subject">Assunto</Label>
                                        {renderValidationSignal('subject')}
                                    </div>
                                    <Input
                                        id="subject"
                                        value={formData.subject || ''}
                                        disabled={isLocked}
                                        onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                                        className="mt-1"
                                    />
                                </div>

                                <div>
                                    <div className="flex items-center justify-between">
                                        <Label htmlFor="parties">Partes</Label>
                                        {renderValidationSignal('parties')}
                                    </div>
                                    <Input
                                        id="parties"
                                        value={formData.parties || ''}
                                        disabled={isLocked}
                                        onChange={(e) => setFormData({ ...formData, parties: e.target.value })}
                                        className="mt-1"
                                    />
                                </div>

                                <div>
                                    <Label htmlFor="object">Objeto</Label>
                                    <Textarea
                                        id="object"
                                        value={formData.object || ''}
                                        disabled={isLocked}
                                        onChange={(e) => setFormData({ ...formData, object: e.target.value })}
                                        rows={3}
                                        className="mt-1"
                                    />
                                </div>

                                <div className="grid md:grid-cols-2 gap-4">
                                    <div>
                                        <div className="flex items-center justify-between">
                                            <Label>Tipo de Parceria</Label>
                                            {renderValidationSignal('partnership_type')}
                                        </div>
                                        <Select
                                            value={formData.partnership_type || '__none__'}
                                            onValueChange={(val) => setFormData({ ...formData, partnership_type: val })}
                                            disabled={isLocked}
                                        >
                                            <SelectTrigger className="mt-1">
                                                <SelectValue placeholder="Selecione" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="__none__">—</SelectItem>
                                                {tipos.map((t) => (
                                                    <SelectItem key={t} value={t}>{t}</SelectItem>
                                                ))}
                                                {formData.partnership_type && !tipos.includes(formData.partnership_type) && (
                                                    <SelectItem value={formData.partnership_type}>{formData.partnership_type} (Histórico)</SelectItem>
                                                )}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div>
                                        <div className="flex items-center justify-between">
                                            <Label>Número da Parceria</Label>
                                            {renderValidationSignal('partnership_number')}
                                        </div>
                                        <Input
                                            value={formData.partnership_number || ''}
                                            disabled={isLocked}
                                            onChange={(e) => setFormData({ ...formData, partnership_number: e.target.value })}
                                            placeholder="Ex.: 001/2024 (vazio = 'Sem número')"
                                            className="mt-1 font-mono"
                                        />
                                    </div>
                                </div>

                                {categorias.length > 0 && (
                                    <div className="grid md:grid-cols-2 gap-4">
                                        <div>
                                            <div className="flex items-center justify-between">
                                                <Label>Categoria</Label>
                                                {renderValidationSignal('categoria')}
                                            </div>
                                            <Select
                                                value={formData.categoria || '__none__'}
                                                onValueChange={(val) => setFormData({ ...formData, categoria: val })}
                                                disabled={isLocked}
                                            >
                                                <SelectTrigger className="mt-1">
                                                    <SelectValue placeholder="Selecione" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="__none__">—</SelectItem>
                                                    {categorias.map((c) => (
                                                        <SelectItem key={c} value={c}>{c}</SelectItem>
                                                    ))}
                                                    {formData.categoria && !categorias.includes(formData.categoria) && (
                                                        <SelectItem value={formData.categoria}>{formData.categoria} (Histórico)</SelectItem>
                                                    )}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </div>
                                )}

                                <div className="grid md:grid-cols-2 gap-4">
                                    <div>
                                        <div className="flex items-center justify-between">
                                            <Label>Data da Assinatura</Label>
                                            {renderValidationSignal('signature_date')}
                                        </div>
                                        <Input
                                            type="date"
                                            value={formData.signature_date || ''}
                                            disabled={isLocked}
                                            onChange={(e) => setFormData({ ...formData, signature_date: e.target.value })}
                                            className={cn(
                                                "mt-1 transition-all duration-300",
                                                formData.signature_date ? "border-emerald-200 focus-visible:ring-emerald-500" : ""
                                            )}
                                        />
                                    </div>
                                    <div>
                                        <div className="flex items-center justify-between">
                                            <Label>Publicação no DEMP</Label>
                                            {renderValidationSignal('demp')}
                                        </div>
                                        <Input
                                            type="date"
                                            value={formData.demp || ''}
                                            disabled={isLocked}
                                            onChange={(e) => setFormData({ ...formData, demp: e.target.value })}
                                            className="mt-1"
                                        />
                                        <p className="text-[10px] text-slate-400 mt-0.5">Data de publicação no Diário Eletrônico do MP</p>
                                    </div>
                                </div>

                                <div className="grid md:grid-cols-2 gap-4">
                                    <div>
                                        <div className="flex items-center justify-between">
                                            <Label>Vigência</Label>
                                            {renderValidationSignal('validity_value')}
                                        </div>
                                        <div className="flex gap-2 mt-1">
                                            <Input
                                                type="number"
                                                min="0"
                                                value={formData.validity_value || ''}
                                                disabled={isLocked}
                                                onChange={(e) => setFormData({ ...formData, validity_value: e.target.value })}
                                                placeholder="Ex.: 12"
                                                className="w-24"
                                            />
                                            <Select
                                                value={formData.validity_unit || 'meses'}
                                                onValueChange={(val) => setFormData({ ...formData, validity_unit: val })}
                                                disabled={isLocked}
                                            >
                                                <SelectTrigger className="flex-1">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {VIGENCIA_UNITS.map((u) => (
                                                        <SelectItem key={u} value={u}>{u}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        {formData.validity_period && !(Number(formData.validity_value) > 0) && (
                                            <p className="text-[10px] text-slate-400 mt-0.5">Vigência atual: {formData.validity_period}</p>
                                        )}
                                    </div>
                                    <div>
                                        <div className="flex items-center justify-between">
                                            <Label>Vigência a contar de</Label>
                                        </div>
                                        <Select
                                            value={formData.validity_starts_from || 'signature_date'}
                                            onValueChange={(val) => setFormData({ ...formData, validity_starts_from: val })}
                                            disabled={isLocked}
                                        >
                                            <SelectTrigger className="mt-1">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="signature_date">Data da Assinatura</SelectItem>
                                                <SelectItem value="demp">Publicação no DEMP</SelectItem>
                                            </SelectContent>
                                        </Select>
                                        <p className="text-[10px] text-slate-400 mt-0.5">Base para o cálculo do Termo Final.</p>
                                    </div>
                                </div>

                                <div className="flex items-center justify-between p-4 bg-slate-50 dark:bg-slate-800 rounded-lg">
                                    <div>
                                        <Label htmlFor="urgency_request" className="cursor-pointer">Pedido de Urgência</Label>
                                        <p className="text-xs text-slate-500 dark:text-slate-400">Marcar esta Parceria como urgente</p>
                                    </div>
                                    <Switch
                                        id="urgency_request"
                                        checked={formData.urgency_request || false}
                                        disabled={isLocked}
                                        onCheckedChange={(checked) => setFormData({ ...formData, urgency_request: checked })}
                                    />
                                </div>

                            </TabsContent>

                            {/* ===================== FLUXO DE TRABALHO ===================== */}
                            <TabsContent value="workflow" className="space-y-4 mt-4">
                                <div className="grid md:grid-cols-2 gap-4">
                                    <div>
                                        <Label>Assessor Responsável</Label>
                                        <Select
                                            value={formData.responsible_user_id || '__none__'}
                                            onValueChange={handleResponsibleChange}
                                            disabled={phaseFieldsDisabled}
                                        >
                                            <SelectTrigger className="mt-1">
                                                <SelectValue placeholder="Selecione" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="__none__">Sem assessor responsável</SelectItem>
                                                <ItensResponsavel orgId={organizationId || organization?.id} members={members} />
                                                {formData.responsible_user_id && !members.find((m) => m.user_id === formData.responsible_user_id) && formData.responsible_user_name && (
                                                    <SelectItem value={formData.responsible_user_id}>
                                                        {formData.responsible_user_name}
                                                    </SelectItem>
                                                )}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div>
                                        <Label>Data de Responsabilidade</Label>
                                        <Input
                                            type="date"
                                            value={formData.responsibility_date || ''}
                                            disabled={phaseFieldsDisabled}
                                            onChange={(e) => setFormData({ ...formData, responsibility_date: e.target.value })}
                                            className="mt-1"
                                        />
                                    </div>
                                </div>

                                <div className="grid md:grid-cols-2 gap-4">
                                    <div>
                                        <Label>Distribuição</Label>
                                        <Input
                                            type="date"
                                            value={formData.distribution_date || ''}
                                            disabled={phaseFieldsDisabled}
                                            onChange={(e) => setFormData({ ...formData, distribution_date: e.target.value })}
                                            className="mt-1"
                                        />
                                        <p className="text-[10px] text-slate-400 mt-0.5">Primeiro marco do Timeline da Parceria.</p>
                                    </div>
                                </div>

                                <div className="grid md:grid-cols-2 gap-4 p-4 bg-cyan-50/50 dark:bg-cyan-950/30 rounded-lg border border-cyan-100 dark:border-cyan-800">
                                    <div>
                                        <Label>Data da Remessa a Terceiros</Label>
                                        <Input
                                            type="date"
                                            value={formData.third_party_referral_date || ''}
                                            disabled={phaseFieldsDisabled}
                                            onChange={(e) => setFormData({ ...formData, third_party_referral_date: e.target.value })}
                                            className="mt-1"
                                        />
                                    </div>
                                    <div>
                                        <Label>Remetido para</Label>
                                        <Select
                                            value={formData.third_party || '__none__'}
                                            onValueChange={(val) => setFormData({ ...formData, third_party: val })}
                                            disabled={phaseFieldsDisabled}
                                        >
                                            <SelectTrigger className="mt-1">
                                                <SelectValue placeholder="Selecione o destinatário" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="__none__">—</SelectItem>
                                                {thirdParties.map((name) => (
                                                    <SelectItem key={name} value={name}>{name}</SelectItem>
                                                ))}
                                                {formData.third_party && !thirdParties.includes(formData.third_party) && (
                                                    <SelectItem value={formData.third_party}>{formData.third_party} (Histórico)</SelectItem>
                                                )}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div>
                                        <Label>Data de Retorno de Terceiros</Label>
                                        <Input
                                            type="date"
                                            value={formData.third_party_return_date || ''}
                                            disabled={phaseFieldsDisabled}
                                            onChange={(e) => setFormData({ ...formData, third_party_return_date: e.target.value })}
                                            className="mt-1"
                                        />
                                        <p className="text-[10px] text-slate-400 mt-0.5">Exigida para a fase "Parcerias".</p>
                                    </div>
                                </div>

                                <div>
                                    <Label>Conclusão da Revisão</Label>
                                    <Input
                                        type="date"
                                        value={formData.review_conclusion_date || ''}
                                        disabled={phaseFieldsDisabled}
                                        onChange={(e) => setFormData({ ...formData, review_conclusion_date: e.target.value })}
                                        className="mt-1"
                                    />
                                </div>

                                <div>
                                    <Label>Observações</Label>
                                    <Textarea
                                        value={formData.observations || ''}
                                        disabled={phaseFieldsDisabled}
                                        onChange={(e) => setFormData({ ...formData, observations: e.target.value })}
                                        placeholder="Observações sobre a Parceria..."
                                        rows={4}
                                        className="mt-1"
                                    />
                                </div>

                                <div>
                                    <Label>Status da Parceria</Label>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                        O status é a FASE da Parceria: ao salvar, ela muda de coluna no Kanban e de
                                        situação na tabela.
                                        {statusGoesToAditivo && (
                                            <> Como há um aditivo em andamento, quem caminha pelas fases é o
                                                <strong> Aditivo {currentAditivo.aditivo_number}</strong> — a Parceria
                                                acompanha a fase dele.</>
                                        )}
                                    </p>
                                    <Select
                                        value={statusGoesToAditivo
                                            ? (aditivoForms[currentAditivo.id]?.status || currentAditivo.status || 'Pendente')
                                            : (formData.status || 'Pendente')}
                                        onValueChange={statusGoesToAditivo
                                            ? ((s) => handleAditivoStatusChange(currentAditivo.id, s))
                                            : handleStatusChange}
                                        disabled={statusSelectDisabled}
                                    >
                                        <SelectTrigger className="mt-1">
                                            <SelectValue placeholder="Selecione o status" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {(statusGoesToAditivo ? aditivoStatusOptions(aditivoForms[currentAditivo.id]?.status || currentAditivo.status) : PARCERIA_STATUSES).map((s) => (
                                                <SelectItem key={s} value={s}>{s}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    {statusSelectDisabled && (
                                        <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-1">
                                            Carregando o aditivo em andamento — a fase é dele e pode ser alterada assim
                                            que a aba do aditivo abrir.
                                        </p>
                                    )}
                                    {lockedPhaseOnly && (
                                        <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-1">
                                            Esta Parceria já teve aditivo: os dados da Parceria ficam congelados, mas a
                                            fase continua sendo dela — só a mudança de fase é salva por aqui.
                                        </p>
                                    )}
                                    {statusGoesToAditivo && (
                                        <p className="text-[10px] text-slate-400 mt-1">
                                            A conclusão do aditivo (fase "Parcerias") e a extinção têm fluxo próprio no
                                            Kanban e não aparecem nesta lista.
                                        </p>
                                    )}
                                </div>
                            </TabsContent>

                            {/* ===================== REVISÃO E ARQUIVO ===================== */}
                            <TabsContent value="archive" className="space-y-4 mt-4">
                                {/* Item 7: Aviso de Renovação — vale SEMPRE (independe da vigência).
                                    Ao atingir a data, cria automaticamente um aditivo de Prorrogação. */}
                                {(
                                    <div className="p-4 bg-amber-50/40 dark:bg-amber-950/20 rounded-lg border border-amber-200 dark:border-amber-800 space-y-3">
                                        <div>
                                            <Label>Aviso de Renovação (período)</Label>
                                            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                                                Quando esta data for atingida, a Parceria cria automaticamente um aditivo de Prorrogação em "Pendentes" com urgência ligada.
                                            </p>
                                        </div>
                                        <div className="grid grid-cols-2 gap-3">
                                            <Input
                                                type="number"
                                                min="0"
                                                value={formData.renewal_notice_period || ''}
                                                disabled={isLocked}
                                                onChange={(e) => {
                                                    setRenewalNoticeTouched(false);
                                                    setFormData({ ...formData, renewal_notice_period: e.target.value });
                                                }}
                                                placeholder="Ex.: 30"
                                                className="mt-1"
                                            />
                                            <Select
                                                value={formData.renewal_notice_period_unit || 'dias'}
                                                onValueChange={(val) => {
                                                    setRenewalNoticeTouched(false);
                                                    setFormData({ ...formData, renewal_notice_period_unit: val });
                                                }}
                                                disabled={isLocked}
                                            >
                                                <SelectTrigger className="mt-1">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {VIGENCIA_UNITS.map((u) => (
                                                        <SelectItem key={u} value={u}>{u}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div>
                                            <Label className="text-xs text-slate-500">Data do Aviso (calculada automaticamente: Termo Final menos o período acima)</Label>
                                            <Input
                                                type="date"
                                                value={formData.renewal_notice_date || ''}
                                                disabled={isLocked}
                                                onChange={(e) => {
                                                    setRenewalNoticeTouched(true);
                                                    setFormData({ ...formData, renewal_notice_date: e.target.value });
                                                }}
                                                className="mt-1"
                                            />
                                            {Number(formData.renewal_notice_period) > 0 && !formData.end_date && (
                                                <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">
                                                    Informe o Termo Final (ou a Vigência) para a data do aviso ser calculada.
                                                </p>
                                            )}
                                            {renewalNoticeTouched && (
                                                <p className="text-[10px] text-slate-400 mt-0.5">
                                                    Data editada manualmente — o cálculo automático não vai sobrescrevê-la.
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* Item 8: Aviso de Revisão — só se a vigência É Indeterminada */}
                                {isIndeterminateValidity(formData.validity_period) && (
                                    <div className="p-4 bg-cyan-50/40 dark:bg-cyan-950/20 rounded-lg border border-cyan-200 dark:border-cyan-800 space-y-3">
                                        <div>
                                            <Label>Aviso de Revisão (período)</Label>
                                            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                                                Quando esta data for atingida, a Parceria cria automaticamente um aditivo de Objeto em "Pendentes" com urgência ligada.
                                            </p>
                                        </div>
                                        <div className="grid grid-cols-2 gap-3">
                                            <Input
                                                type="number"
                                                min="0"
                                                value={formData.review_notice_period || ''}
                                                disabled={isLocked}
                                                onChange={(e) => {
                                                    setReviewNoticeTouched(false);
                                                    setFormData({ ...formData, review_notice_period: e.target.value });
                                                }}
                                                placeholder="Ex.: 12"
                                                className="mt-1"
                                            />
                                            <Select
                                                value={formData.review_notice_period_unit || 'meses'}
                                                onValueChange={(val) => {
                                                    setReviewNoticeTouched(false);
                                                    setFormData({ ...formData, review_notice_period_unit: val });
                                                }}
                                                disabled={isLocked}
                                            >
                                                <SelectTrigger className="mt-1">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {VIGENCIA_UNITS.map((u) => (
                                                        <SelectItem key={u} value={u}>{u}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div>
                                            <Label className="text-xs text-slate-500">Data do Aviso (calculada a partir da data-base: {formData.validity_starts_from === 'demp' ? 'Publicação no DEMP' : 'Assinatura'})</Label>
                                            <Input
                                                type="date"
                                                value={formData.review_notice_date || ''}
                                                disabled={isLocked}
                                                onChange={(e) => {
                                                    setReviewNoticeTouched(true);
                                                    setFormData({ ...formData, review_notice_date: e.target.value });
                                                }}
                                                className="mt-1"
                                            />
                                        </div>
                                        <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
                                            <input
                                                type="checkbox"
                                                checked={formData.review_notice_recurring === true}
                                                disabled={isLocked}
                                                onChange={(e) => {
                                                    setReviewNoticeTouched(false);
                                                    setFormData({ ...formData, review_notice_recurring: e.target.checked });
                                                }}
                                                className="mt-0.5 w-4 h-4 accent-cyan-600"
                                            />
                                            <span>
                                                Repetir a revisão a cada período
                                                <span className="block text-[11px] text-slate-500 dark:text-slate-400">Marcado: depois de cada aviso, a próxima revisão fica para o período seguinte, enquanto a vigência for indeterminada. Desmarcado: avisa uma vez só.</span>
                                            </span>
                                        </label>
                                    </div>
                                )}

                                <div className="grid md:grid-cols-2 gap-4">
                                    <div>
                                        <Label>Termo Final {isIndeterminateValidity(formData.validity_period) && <span className="text-xs text-slate-500 ml-1">(Indeterminado — bloqueado)</span>}</Label>
                                        <Input
                                            type="date"
                                            value={formData.end_date || ''}
                                            disabled={isLocked || isIndeterminateValidity(formData.validity_period)}
                                            onChange={(e) => {
                                                setFormData({ ...formData, end_date: e.target.value });
                                                setEndDateTouched(true);
                                            }}
                                            className="mt-1"
                                        />
                                    </div>
                                </div>

                                <div className="grid md:grid-cols-2 gap-4">
                                    <div>
                                        <Label>Início da Revisão</Label>
                                        <Input
                                            type="date"
                                            value={formData.review_start_date || ''}
                                            disabled={phaseFieldsDisabled}
                                            onChange={(e) => setFormData({ ...formData, review_start_date: e.target.value })}
                                            className="mt-1"
                                        />
                                        <p className="text-[10px] text-slate-400 mt-0.5">Exigida para a fase "Em revisão".</p>
                                    </div>
                                    <div>
                                        <Label>Remessa para Revisão</Label>
                                        <Input
                                            type="date"
                                            value={formData.review_submission_date || ''}
                                            disabled={phaseFieldsDisabled}
                                            onChange={(e) => setFormData({ ...formData, review_submission_date: e.target.value })}
                                            className="mt-1"
                                        />
                                    </div>
                                </div>

                                <div className="grid md:grid-cols-2 gap-4">
                                    <div>
                                        <Label>Revisão Concluída</Label>
                                        <Input
                                            type="date"
                                            value={formData.reviewed_date || ''}
                                            disabled={phaseFieldsDisabled}
                                            onChange={(e) => setFormData({ ...formData, reviewed_date: e.target.value })}
                                            className="mt-1"
                                        />
                                        <p className="text-[10px] text-slate-400 mt-0.5">Exigida para a fase "Revisadas".</p>
                                    </div>
                                    <div>
                                        <Label>Data de Arquivamento</Label>
                                        <Input
                                            type="date"
                                            value={formData.archived_date || ''}
                                            disabled={phaseFieldsDisabled}
                                            onChange={(e) => setFormData({ ...formData, archived_date: e.target.value })}
                                            className="mt-1"
                                        />
                                    </div>
                                </div>

                                <div>
                                    <Label>Pasta na Rede</Label>
                                    <Input
                                        value={formData.network_folder || ''}
                                        disabled={phaseFieldsDisabled}
                                        onChange={(e) => setFormData({ ...formData, network_folder: e.target.value })}
                                        placeholder="Caminho da pasta na rede..."
                                        className="mt-1"
                                    />
                                </div>
                            </TabsContent>

                            {/* ===================== COLABORAÇÃO (condicional) ===================== */}
                            {showDocsTab && (
                                <TabsContent value="docs" className="mt-4">
                                    <DocumentosDoRegistro orgId={organizationId || organization?.id} modulo="parcerias" registroId={parceria.id} aditivoId={isAdditive ? additiveData?.id : undefined} />
                                </TabsContent>
                            )}

                            {showCollabTab && (
                                <TabsContent value="collab" className="space-y-4 mt-4">
                                    {isPresenceOn && entitySource?.id && (
                                        <LivePresenceIndicator
                                            organizationId={organizationId}
                                            entityType="parceria"
                                            entityId={entitySource.id}
                                            userName={user?.displayName}
                                        />
                                    )}
                                    {isCommentsOn && entitySource?.id ? (
                                        <EntityComments
                                            organizationId={organizationId}
                                            entityType="parceria"
                                            entityId={entitySource.id}
                                            members={members}
                                        />
                                    ) : isCommentsOn && (
                                        <p className="text-sm text-slate-400 dark:text-slate-500 text-center py-6">
                                            Salve a Parceria antes de adicionar comentários.
                                        </p>
                                    )}
                                </TabsContent>
                            )}

                            {/* ===================== ABAS DE ADITIVO (editável) ===================== */}
                            {!isAdditive && aditivos.map((a) => (
                                <TabsContent key={a.id} value={`aditivo-${a.id}`} className="space-y-4 mt-4">
                                    <AditivoEditablePanel
                                        aditivo={a}
                                        formatDate={formatDateDisplay}
                                        members={members}
                                        thirdParties={thirdParties}
                                        value={aditivoForms[a.id] || buildAditivoForm(a)}
                                        dirty={!!aditivoDirty[a.id]}
                                        onChange={(patch) => handleAditivoChange(a.id, patch)}
                                        onStatusChange={(status) => handleAditivoStatusChange(a.id, status)}
                                    />
                                    {(organization?.documentosRegistros?.parcerias?.enabled === true || Object.values(a.documentos_resumo || {}).some((n) => n > 0)) && (
                                        <section aria-label={`Documentos do aditivo ${a.aditivo_number || ''}`} className="rounded-md border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                                            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Documentos do aditivo</h3>
                                            <DocumentosDoRegistro orgId={organizationId || organization?.id} modulo="parcerias" registroId={parceria.id} aditivoId={a.id} />
                                        </section>
                                    )}
                                </TabsContent>
                            ))}
                        </Tabs>

                        <div className="flex justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
                            <div className="flex">
                                {canDelete && (
                                    <Button
                                        type="button"
                                        variant="destructive"
                                        onClick={handleDelete}
                                        disabled={isDeleting || isSaving}
                                    >
                                        {isDeleting ? (
                                            <>
                                                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                                Excluindo...
                                            </>
                                        ) : (
                                            <>
                                                <Trash2 className="w-4 h-4 mr-2" />
                                                Excluir {isAdditive ? 'Aditivo' : 'Parceria'}
                                            </>
                                        )}
                                    </Button>
                                )}
                            </div>
                            <div className="flex items-center gap-2">
                                {userRole === 'creator' && !isAdditive && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setLogOpen(true)}
                                        className="text-indigo-600 border-indigo-200 hover:bg-indigo-50"
                                    >
                                        <Archive className="w-3.5 h-3.5 mr-1" />
                                        Verificar Log
                                    </Button>
                                )}
                            </div>
                            <div className="flex gap-2">
                                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                                    Cancelar
                                </Button>
                                <Button
                                    type="submit"
                                    className="bg-primary"
                                    /* Quando a Parceria está congelada (tem aditivos), o botão
                                       continua salvando as abas de aditivo — e a fase da própria
                                       Parceria, quando não há aditivo corrente. */
                                    disabled={isSaving || isDeleting || (isLocked && !anyAditivoDirty && !lockedPhaseChanged)}
                                >
                                    {isSaving ? (
                                        <>
                                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                            Salvando...
                                        </>
                                    ) : (
                                        'Salvar Alterações'
                                    )}
                                </Button>
                            </div>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Log de atividades (reusa ProcessLogDialog, mesmo padrão). */}
            {!isAdditive && (
                <ProcessLogDialog
                    open={logOpen}
                    onClose={() => setLogOpen(false)}
                    process={parceria}
                    collectionName="parcerias"
                />
            )}
        </>
    );
}

/**
 * Escopo declarado do aditivo em texto legível (prorrogação/objeto).
 */
function aditivoScopeLabel(aditivo) {
    const p = aditivo?.is_prorrogacao === true;
    const o = aditivo?.is_objeto === true;
    if (p && o) return 'Prorrogação e Objeto';
    if (p) return 'Prorrogação';
    if (o) return 'Objeto';
    return aditivo?.aditivo_type_label || aditivo?.aditivo_type || '—';
}

// Parser permissivo p/ <input type="date"> a partir de valores de aditivo
// (ISO com/sem tempo, dd/MM/yyyy, Date, string vazia).
function aditivoDateInput(value) {
    if (!value) return '';
    if (typeof value === 'string') {
        if (value.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
        const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(value);
        if (m) return `${m[3]}-${m[2]}-${m[1]}`;
        return '';
    }
    try {
        const d = new Date(value);
        if (!isValid(d)) return '';
        return format(d, 'yyyy-MM-dd');
    } catch {
        return '';
    }
}

// Snapshot de um aditivo em formato de formulário (mesmos nomes de campo do
// backend; espelha os campos da Parceria original). Function declaration =>
// hoisted, disponível dentro do componente e do painel.
function buildAditivoForm(a) {
    return {
        pgea: a?.pgea || '',
        subject: a?.subject || '',
        object: a?.object || '',
        parties: a?.parties || '',
        responsible_user_id: a?.responsible_user_id || '',
        responsible_user_name: a?.responsible_user_name || '',
        responsibility_date: aditivoDateInput(a?.responsibility_date),
        distribution_date: aditivoDateInput(a?.distribution_date),
        review_start_date: aditivoDateInput(a?.review_start_date),
        review_submission_date: aditivoDateInput(a?.review_submission_date),
        review_conclusion_date: aditivoDateInput(a?.review_conclusion_date),
        reviewed_date: aditivoDateInput(a?.reviewed_date),
        network_folder: a?.network_folder || '',
        observations: a?.observations || '',
        third_party: a?.third_party || '',
        third_party_referral_date: aditivoDateInput(a?.third_party_referral_date),
        status: a?.status || 'Pendente',
    };
}

// Rollback dos marcadores das fases posteriores do ADITIVO (mesma lógica da
// Parceria). Ao voltar para uma fase anterior, limpa marcadores de todas as
// fases seguintes.
function getAditivoRollback(status) {
    const targetIdx = ADITIVO_PHASE_SEQUENCE.indexOf(status);
    if (targetIdx < 0) return {};
    const rollback = {};
    ADITIVO_PHASE_SEQUENCE.forEach((phase, idx) => {
        if (idx > targetIdx && ADITIVO_PHASE_MARKER_FIELDS[phase]) {
            Object.assign(rollback, ADITIVO_PHASE_MARKER_FIELDS[phase]);
        }
    });
    return rollback;
}

/**
 * AditivoEditablePanel — painel EDITÁVEL do aditivo, dentro da aba própria
 * do aditivo no modal de edição da Parceria.
 *
 * Item 14: aberto a TODOS os membros da organização. Cada campo tem o mesmo
 * padrão visual das demais abas do EditParceriaDialog (Label + Input/Textarea
 * + Select) e o aditivo segue o MESMO fluxo de fases da Parceria original,
 * inclusive com preenchimento automático de datas por fase (getAutoDateForPhase)
 * e rollback dos marcadores ao voltar de fase.
 *
 * NÃO há botão de salvar próprio nem estado interno: o painel é CONTROLADO
 * pelo pai (props `value` + `onChange` + `onStatusChange`). O estado vive no
 * pai porque o Radix Tabs desmonta a aba inativa — assim as edições sobrevivem
 * à troca de abas e o botão principal "Salvar Alterações" persiste todas as
 * abas de uma vez. `updateAditivo` gera o log automático em `activity_log`.
 *
 * Campos FIXOS (imutáveis): Nº do Aditivo, Escopo e PGEA da Parceria (origem).
 * O PGEA do próprio Aditivo é EDITÁVEL. A CONCLUSÃO (assinatura, DEMP, prazo,
 * objeto_aditivo) permanece read-only — é feita pela `concludeAditivo`.
 */
function AditivoEditablePanel({
    aditivo,
    formatDate,
    members = [],
    thirdParties = [],
    value,
    dirty = false,
    onChange,
    onStatusChange,
}) {
    if (!aditivo) return null;
    const formData = value || buildAditivoForm(aditivo);
    const update = (patch) => onChange?.(patch);

    const isConcluded = aditivo.status === 'Concluído';
    const hasConclusion = isConcluded
        || aditivo.aditivo_signature_date
        || aditivo.demp
        || aditivo.prazo_valor
        || aditivo.objeto_aditivo;
    // Opções de status: fases pré-conclusão (+ fase atual, se for histórica).
    const statusOptions = aditivoStatusOptions(formData.status);

    return (
        <div className="space-y-5">
            <div className="flex items-center justify-between gap-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-4 py-3">
                <div>
                    <p className="text-sm font-semibold text-amber-800 dark:text-amber-200">
                        Aditivo nº {aditivo.aditivo_number} — {aditivoScopeLabel(aditivo)}
                    </p>
                    <p className="text-xs text-amber-700/80 dark:text-amber-300/80 mt-0.5">
                        Segue o mesmo fluxo da Parceria original. Cada alteração gera um registro de
                        log. Use o botão <strong>Salvar Alterações</strong> abaixo para gravar todas as abas.
                    </p>
                </div>
                <span className="shrink-0 inline-flex items-center rounded-full bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-700 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-200">
                    {aditivo.status || 'Pendente'}
                </span>
            </div>

            {/* ===================== IDENTIFICAÇÃO ===================== */}
            {/* Fixos: nº, escopo e PGEA da Parceria (origem). PGEA do Aditivo é editável. */}
            <div>
                <h4 className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-2">
                    Identificação
                </h4>
                <div className="grid md:grid-cols-2 gap-x-6 gap-y-3">
                    <ReadOnlyField label="Nº do Aditivo" value={aditivo.aditivo_number} />
                    <ReadOnlyField label="Escopo" value={aditivoScopeLabel(aditivo)} />
                    <div>
                        <Label>PGEA do Aditivo</Label>
                        <Input
                            value={formData.pgea}
                            onChange={(e) => update({ pgea: e.target.value })}
                            className="mt-1 font-mono"
                            placeholder="PGEA próprio do aditivo"
                        />
                    </div>
                    <ReadOnlyField label="PGEA da Parceria (origem)" value={aditivo.pgea_at_additive_creation} mono />
                </div>
            </div>

            {/* ===================== DADOS BÁSICOS (editável) ===================== */}
            <Section title="Dados Básicos">
                <div className="md:col-span-2">
                    <Label>Assunto</Label>
                    <Input
                        value={formData.subject}
                        onChange={(e) => update({ subject: e.target.value })}
                        className="mt-1"
                        placeholder="Assunto do aditivo"
                    />
                </div>
                <div className="md:col-span-2">
                    <Label>Partes</Label>
                    <Input
                        value={formData.parties}
                        onChange={(e) => update({ parties: e.target.value })}
                        className="mt-1"
                        placeholder="Partes envolvidas no aditivo"
                    />
                </div>
                <div className="md:col-span-2">
                    <Label>Objeto</Label>
                    <Textarea
                        value={formData.object}
                        onChange={(e) => update({ object: e.target.value })}
                        className="mt-1"
                        rows={4}
                        placeholder="Descrição detalhada do objeto do aditivo"
                    />
                </div>
            </Section>

            {/* ===================== FLUXO DE TRABALHO (editável) ===================== */}
            <Section title="Fluxo de Trabalho">
                <div>
                    <Label>Assessor Responsável</Label>
                    <Select
                        value={formData.responsible_user_id || '__none__'}
                        onValueChange={(val) => {
                            const id = val === '__none__' ? '' : val;
                            const m = members.find((mm) => mm.user_id === id);
                            update({
                                responsible_user_id: id,
                                responsible_user_name: m ? m.user_name : (id ? formData.responsible_user_name : ''),
                            });
                        }}
                    >
                        <SelectTrigger className="mt-1">
                            <SelectValue placeholder="Selecione o assessor" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="__none__">— Sem responsável —</SelectItem>
                            <ItensResponsavel orgId={organizationId || organization?.id} members={members} />
                            {formData.responsible_user_id
                                && !members.find((m) => m.user_id === formData.responsible_user_id)
                                && formData.responsible_user_name && (
                                <SelectItem value={formData.responsible_user_id}>
                                    {formData.responsible_user_name}
                                </SelectItem>
                            )}
                        </SelectContent>
                    </Select>
                </div>
                <div>
                    <Label>Data de Responsabilidade</Label>
                    <Input
                        type="date"
                        value={formData.responsibility_date}
                        onChange={(e) => update({ responsibility_date: e.target.value })}
                        className="mt-1"
                    />
                </div>
                <div>
                    <Label>Data de Distribuição</Label>
                    <Input
                        type="date"
                        value={formData.distribution_date}
                        onChange={(e) => update({ distribution_date: e.target.value })}
                        className="mt-1"
                    />
                </div>
                <div>
                    <Label>Remessa a Terceiros</Label>
                    <Input
                        type="date"
                        value={formData.third_party_referral_date}
                        onChange={(e) => update({ third_party_referral_date: e.target.value })}
                        className="mt-1"
                    />
                </div>
                <div className="md:col-span-2">
                    <Label>Remetido para</Label>
                    <Select
                        value={formData.third_party || '__none__'}
                        onValueChange={(val) => update({ third_party: val === '__none__' ? '' : val })}
                    >
                        <SelectTrigger className="mt-1">
                            <SelectValue placeholder="Selecione o destinatário" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="__none__">—</SelectItem>
                            {thirdParties.map((name) => (
                                <SelectItem key={name} value={name}>{name}</SelectItem>
                            ))}
                            {formData.third_party && !thirdParties.includes(formData.third_party) && (
                                <SelectItem value={formData.third_party}>{formData.third_party} (Histórico)</SelectItem>
                            )}
                        </SelectContent>
                    </Select>
                </div>
                <div className="md:col-span-2">
                    <Label>Observações</Label>
                    <Textarea
                        value={formData.observations}
                        onChange={(e) => update({ observations: e.target.value })}
                        className="mt-1"
                        rows={3}
                        placeholder="Anotações livres sobre o aditivo"
                    />
                </div>
                <div className="md:col-span-2">
                    <Label>Status do Aditivo</Label>
                    <Select
                        value={formData.status || 'Pendente'}
                        onValueChange={(val) => onStatusChange?.(val)}
                        disabled={isConcluded}
                    >
                        <SelectTrigger className="mt-1">
                            <SelectValue placeholder="Selecione a fase" />
                        </SelectTrigger>
                        <SelectContent>
                            {statusOptions.map((s) => (
                                <SelectItem key={s} value={s}>{s}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                        {isConcluded
                            ? 'Aditivo concluído — a fase não pode ser alterada por aqui.'
                            : 'A conclusão (fase “Parcerias”) é feita arrastando o aditivo no Kanban.'}
                    </p>
                </div>
            </Section>

            {/* ===================== REVISÃO E ARQUIVO (editável) ===================== */}
            <Section title="Revisão e Arquivo">
                <div>
                    <Label>Início da Revisão</Label>
                    <Input
                        type="date"
                        value={formData.review_start_date}
                        onChange={(e) => update({ review_start_date: e.target.value })}
                        className="mt-1"
                    />
                </div>
                <div>
                    <Label>Remessa para Revisão</Label>
                    <Input
                        type="date"
                        value={formData.review_submission_date}
                        onChange={(e) => update({ review_submission_date: e.target.value })}
                        className="mt-1"
                    />
                </div>
                <div>
                    <Label>Conclusão da Revisão</Label>
                    <Input
                        type="date"
                        value={formData.review_conclusion_date}
                        onChange={(e) => update({ review_conclusion_date: e.target.value })}
                        className="mt-1"
                    />
                </div>
                <div>
                    <Label>Revisão Concluída</Label>
                    <Input
                        type="date"
                        value={formData.reviewed_date}
                        onChange={(e) => update({ reviewed_date: e.target.value })}
                        className="mt-1"
                    />
                </div>
                <div className="md:col-span-2">
                    <Label>Pasta na Rede</Label>
                    <Input
                        value={formData.network_folder}
                        onChange={(e) => update({ network_folder: e.target.value })}
                        className="mt-1 font-mono"
                        placeholder="Caminho da pasta de rede"
                    />
                </div>
            </Section>

            {/* ===================== CONCLUSÃO (read-only, via concludeAditivo) ===================== */}
            {hasConclusion && (
                <ReadOnlySection title="Conclusão do Aditivo">
                    <ReadOnlyField label="Assinatura do Aditivo" value={formatDate(aditivo.aditivo_signature_date)} />
                    <ReadOnlyField label="Publicação no DEMP" value={formatDate(aditivo.demp)} />
                    {aditivo.prazo_valor ? (
                        <ReadOnlyField
                            label="Prazo de Prorrogação"
                            value={`+${aditivo.prazo_valor} ${aditivo.prazo_unidade || ''}`.trim()}
                        />
                    ) : null}
                    <ReadOnlyField label="Objeto do Aditivo" value={aditivo.objeto_aditivo} full multiline />
                </ReadOnlySection>
            )}

            {/* Dica de alterações pendentes (o salvamento é feito pelo botão principal). */}
            {dirty && (
                <p className="text-xs text-amber-600 dark:text-amber-400 pt-1">
                    Há alterações não salvas neste aditivo. Clique em <strong>Salvar Alterações</strong> para gravar.
                </p>
            )}
        </div>
    );
}

function Section({ title, children }) {
    return (
        <div>
            <h4 className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-2">
                {title}
            </h4>
            <div className="grid md:grid-cols-2 gap-x-6 gap-y-3">
                {children}
            </div>
        </div>
    );
}

function ReadOnlySection({ title, children }) {
    return (
        <div>
            <h4 className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-2">
                {title}
            </h4>
            <div className="grid md:grid-cols-2 gap-x-6 gap-y-3">
                {children}
            </div>
        </div>
    );
}

function ReadOnlyField({ label, value, full = false, multiline = false, mono = false }) {
    const isEmpty = value === null || value === undefined || String(value).trim() === '' || String(value).trim() === '—';
    return (
        <div className={full ? 'md:col-span-2' : ''}>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</p>
            {isEmpty ? (
                <p className="text-sm text-slate-300 dark:text-slate-600">—</p>
            ) : multiline ? (
                <p className={cn(
                    'text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap bg-slate-50 dark:bg-slate-800 rounded-md p-2.5 border border-slate-100 dark:border-slate-700 mt-0.5',
                    mono && 'font-mono break-all'
                )}>
                    {value}
                </p>
            ) : (
                <p className={cn('text-sm text-slate-700 dark:text-slate-200', mono && 'font-mono break-all')}>
                    {value}
                </p>
            )}
        </div>
    );
}
