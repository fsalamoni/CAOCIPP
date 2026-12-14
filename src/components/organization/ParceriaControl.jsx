import React, { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Loader2, Upload, Plus } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import CreateParceriaDialog from './CreateParceriaDialog';
import EditParceriaDialog from './EditParceriaDialog';
import ParceriaTable from './ParceriaTable';
import ParceriaDetailSheet from './ParceriaDetailSheet';
import ProcessLogDialog from './ProcessLogDialog';
import CreateAditivoDialog from './CreateAditivoDialog';
import ExtinguishConfirmDialog from './ExtinguishConfirmDialog';
import ImportProgressModal from './ImportProgressModal';
import { useAditivos } from '@/hooks/useFirestore';
import { importParceriasFromExcel, deleteParceria } from '@/services/functionsService';
import { useOrgPermission } from '@/lib/OrganizationPermissionsContext';
import { toast } from 'sonner';
import { useAbrirDaUrl } from '@/hooks/useAbrirDaUrl';
import { useMarcarContextoTela } from '@/lib/contextoTela';

/**
 * ParceriaControl — container do módulo de Parcerias (lista + import + criar
 * + visualizar + editar + logar + extinguir + aditivos). Espelha o padrão
 * de ExpedienteControl com todos os recursos disponíveis.
 */
export default function ParceriaControl({
    organization,
    members,
    parcerias,
    userRole,
    userId,
    parceriasLoading,
    parceriasError,
    initialFilter,
}) {
    const canDeleteRecords = useOrgPermission('delete_records');

    const [createOpen, setCreateOpen] = useState(false);
    const [editOpen, setEditOpen] = useState(false);
    const [selectedParceria, setSelectedParceria] = useState(null);

    // DetailSheet (lateral)
    const [detailOpen, setDetailOpen] = useState(false);
    const [detailParceria, setDetailParceria] = useState(null);
    const [aditivoDialogOpen, setAditivoDialogOpen] = useState(false);
    const [aditivoTarget, setAditivoTarget] = useState(null);
    const [extinguishOpen, setExtinguishOpen] = useState(false);
    const [extinguishTarget, setExtinguishTarget] = useState(null);

    // Log de atividades
    const [logOpen, setLogOpen] = useState(false);

    // Import state
    const [uploading, setUploading] = useState(false);
    const [importModalOpen, setImportModalOpen] = useState(false);
    const [importProgress, setImportProgress] = useState({ current: 0, total: 0, created: 0, updated: 0, errors: 0 });
    const [importComplete, setImportComplete] = useState(false);
    const [importStats, setImportStats] = useState(null);

    // Hook reativo para aditivos da Parceria selecionada no DetailSheet.
    const { aditivos = [] } = useAditivos(detailParceria?.id, !!detailParceria);

    const handleEdit = (p) => {
        setSelectedParceria(p);
        setEditOpen(true);
    };

    const handleView = (p) => {
        setDetailParceria(p);
        setDetailOpen(true);
    };
    useAbrirDaUrl({ lista: parcerias, colecao: 'parcerias', orgId: organization?.id, carregando: parceriasLoading, abrir: handleView, aberto: detailOpen ? detailParceria?.id || null : null, fechar: () => setDetailOpen(false) });
    useMarcarContextoTela('parcerias', detailOpen ? detailParceria?.id : null, detailParceria ? `Parceria ${detailParceria.pgea || detailParceria.partnership_number || ''}`.trim() : '');

    const handleDelete = async (p) => {
        if (!p) return;
        const confirmed = window.confirm(`Excluir a Parceria ${p.pgea || p.id}? Esta ação é irreversível.`);
        if (!confirmed) return;
        try {
            await deleteParceria({ id: p.id, organizationId: organization.id });
            toast.success('Parceria excluída com sucesso.');
            if (detailOpen && detailParceria?.id === p.id) setDetailOpen(false);
        } catch (err) {
            toast.error('Erro ao excluir: ' + (err?.message || err));
        }
    };

    // Fecha diálogos ao trocar de órgão.
    const orgIdRef = useRef(organization?.id);
    useEffect(() => {
        if (orgIdRef.current === organization?.id) return;
        orgIdRef.current = organization?.id;
        setEditOpen(false);
        setSelectedParceria(null);
        setDetailOpen(false);
        setDetailParceria(null);
    }, [organization?.id]);

    const handleFileUpload = async (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        const validTypes = [
            'application/vnd.ms-excel',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'text/csv',
            'application/json',
        ];
        if (!validTypes.includes(file.type) && !file.name.match(/\.(xlsx?|csv|json)$/i)) {
            toast.error('Selecione arquivo Excel (.xlsx, .xls), CSV ou JSON');
            event.target.value = '';
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            toast.error('Arquivo muito grande. Máximo: 5MB');
            event.target.value = '';
            return;
        }
        try {
            setImportModalOpen(true);
            setImportComplete(false);
            setImportProgress({ current: 0, total: 0, created: 0, updated: 0, errors: 0 });
            setUploading(true);
            const fileData = await fileToBase64(file);
            const result = await importParceriasFromExcel({ organizationId: organization.id, fileData });
            const res = result;
            setImportStats({
                created: res?.created || 0,
                updated: res?.updated || 0,
                total: res?.total || 0,
                totalErrors: res?.errors || 0,
            });
            setImportProgress({
                current: res?.total || 0,
                total: res?.total || 0,
                created: res?.created || 0,
                updated: res?.updated || 0,
                errors: res?.errors || 0,
            });
            setImportComplete(true);
            if (res?.errors > 0 && res?.errorDetails && res?.errorDetails.length > 0) {
                const errorSummary = res.errorDetails.slice(0, 5).map((err) =>
                    `Linha ${err.row} (PGEA ${err.pgea}): ${err.error}`
                ).join('\n');
                const moreErrors = res.errors > 5 ? `\n... e mais ${res.errors - 5} erros` : '';
                toast.error(`${res.message}\n\nErros:\n${errorSummary}${moreErrors}`, { duration: 10000 });
            } else {
                toast.success(res?.message || `Sucesso! ${res?.created} criadas, ${res?.updated} atualizadas`);
            }
        } catch (error) {
            console.error('[ParceriaControl] Import error:', error);
            toast.error('Erro na importação: ' + error.message, { duration: 8000 });
            setImportModalOpen(false);
            setImportComplete(false);
        } finally {
            event.target.value = '';
            setUploading(false);
        }
    };

    const fileToBase64 = (file) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const r = reader.result;
            if (typeof r === 'string') resolve(r.split(',')[1]);
            else reject(new Error('Failed to read file'));
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });

    return (
        <Card>
            <CardContent className="p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                            Parcerias
                        </h2>
                        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                            {parcerias.length} {parcerias.length === 1 ? 'parceria' : 'parcerias'} cadastradas
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <label htmlFor="parceria-excel-upload" className="cursor-pointer">
                            <Button asChild variant="outline" disabled={uploading || parceriasLoading}>
                                <span>
                                    <Upload className="w-4 h-4 mr-2" />
                                    {uploading ? 'Importando...' : 'Importar Planilha'}
                                </span>
                            </Button>
                            <input
                                id="parceria-excel-upload"
                                type="file"
                                accept=".xlsx,.xls,.csv,.json"
                                onChange={handleFileUpload}
                                className="hidden"
                            />
                        </label>
                        <Button onClick={() => setCreateOpen(true)}>
                            <Plus className="w-4 h-4 mr-2" />
                            Adicionar Parceria
                        </Button>
                    </div>
                </div>

                {parceriasLoading && (
                    <div className="flex items-center justify-center py-12">
                        <Loader2 className="w-8 h-8 animate-spin text-primary" />
                    </div>
                )}

                {parceriasError && (
                    <Alert variant="destructive">
                        <AlertDescription>
                            Erro ao carregar Parcerias: {parceriasError}
                        </AlertDescription>
                    </Alert>
                )}

                {!parceriasError && (
                    <ParceriaTable
                        parcerias={parcerias}
                        members={members}
                        userId={userId}
                        isLoading={parceriasLoading}
                        onEdit={handleEdit}
                        onView={handleView}
                        initialFilter={initialFilter}
                        organization={organization}
                    />
                )}

                <CreateParceriaDialog
                    open={createOpen}
                    setOpen={setCreateOpen}
                    organization={organization}
                    members={members}
                    onSuccess={() => setCreateOpen(false)}
                />

                {selectedParceria && editOpen && (
                    <EditParceriaDialog
                        open={editOpen}
                        setOpen={setEditOpen}
                        parceria={selectedParceria}
                        members={members}
                        organizationId={organization.id}
                        organization={organization}
                        userRole={userRole}
                        onSuccess={() => {
                            setEditOpen(false);
                            setSelectedParceria(null);
                        }}
                    />
                )}

                {/* DetailSheet lateral (padrão ExpedienteDetailSheet) */}
                <ParceriaDetailSheet
                    parceria={detailParceria}
                    open={detailOpen}
                    onClose={() => {
                        setDetailOpen(false);
                        setDetailParceria(null);
                    }}
                    onEdit={(p) => {
                        setDetailOpen(false);
                        setSelectedParceria(p);
                        setEditOpen(true);
                    }}
                    onIncludeAditivo={(p) => {
                        setDetailOpen(false);
                        setAditivoTarget(p);
                        setAditivoDialogOpen(true);
                    }}
                    onExtinguish={(p) => {
                        setDetailOpen(false);
                        setExtinguishTarget(p);
                        setExtinguishOpen(true);
                    }}
                    onDelete={canDeleteRecords || userRole === 'admin' || userRole === 'owner' || userRole === 'creator'
                        ? (p) => { setDetailOpen(false); handleDelete(p); }
                        : null}
                    onViewLog={() => setLogOpen(true)}
                    aditivos={aditivos}
                    currentAdditiveId={detailParceria?.current_additive_id}
                    userRole={userRole}
                    organizationId={organization.id}
                    members={members}
                />

                {/* Aditivo dialog */}
                {aditivoTarget && (
                    <CreateAditivoDialog
                        open={aditivoDialogOpen}
                        onClose={() => { setAditivoDialogOpen(false); setAditivoTarget(null); }}
                        parceria={aditivoTarget}
                        organizationId={organization.id}
                        organization={organization}
                        onSuccess={() => { setAditivoDialogOpen(false); setAditivoTarget(null); }}
                    />
                )}

                {/* Extinção */}
                {extinguishTarget && (
                    <ExtinguishConfirmDialog
                        open={extinguishOpen}
                        onClose={() => { setExtinguishOpen(false); setExtinguishTarget(null); }}
                        parceria={extinguishTarget}
                        organizationId={organization.id}
                        onSuccess={() => { setExtinguishOpen(false); setExtinguishTarget(null); }}
                    />
                )}

                {/* Log de atividades (creator only) */}
                {detailParceria && (
                    <ProcessLogDialog
                        open={logOpen}
                        onClose={() => setLogOpen(false)}
                        process={detailParceria}
                        collectionName="parcerias"
                    />
                )}

                <ImportProgressModal
                    open={importModalOpen}
                    onClose={() => {
                        setImportModalOpen(false);
                        setImportComplete(false);
                    }}
                    progress={importProgress}
                    isComplete={importComplete}
                    stats={importStats}
                />
            </CardContent>
        </Card>
    );
}
