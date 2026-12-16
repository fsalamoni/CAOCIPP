import React, { useState, useEffect, lazy, Suspense } from 'react';
import OrgSuspensaAviso from '@/components/organization/OrgSuspensaAviso';
import { useQuery } from '@tanstack/react-query';
import { secProcesso } from '@/services/secretariaService';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { irParaEntrar, useVoltar } from '@/lib/voltar';
import { useAuth } from '@/lib/FirebaseAuthContext';
import { useOrganizations, useProcesses, useExpedientes, useParcerias, useOrganizationMembers, useOrganizationRealtime, useOrganizationUserNameMap } from '@/hooks/useFirestore';
import { useFlag, useFeatureFlags } from '@/lib/FeatureFlagsContext';
import { FEATURE_FLAGS } from '@/constants/featureFlags';
import { vistaEscolhida, isTabVisible, FLUXO_RECURSAL_TABS, PROCESSO_ELETRONICO_TAB, LABORATORIO_TAB, ASSISTENTE_TAB, ACERVO_TAB, destinoLaboratorio, abaAtiva } from '@/lib/organizationModules';
import VistasDaAba from '@/components/organization/VistasDaAba';
import { useOrganizationTabs } from '@/hooks/useOrganizationTabs';
import { registrarUso } from '@/lib/inicio';
import { destinoConfig } from '@/lib/labConfigGrupos';
import { useEntityTypes } from '@/hooks/useCustomEntities';
import { useJuris } from '@/hooks/useJuris';
import { hasAnyAdminPermission } from '@/constants/orgPermissions';
import { OrganizationPermissionsProvider } from '@/lib/OrganizationPermissionsContext';
import { TooltipProvider } from "@/components/ui/tooltip";
import { ArrowLeft, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';

// Import organization components
import GeneralInfo from '../components/organization/GeneralInfo';
import ProcessControl from '../components/organization/ProcessControl';
import ExpedienteControl from '../components/organization/ExpedienteControl';
import ParceriaControl from '../components/organization/ParceriaControl';
// Abas pesadas (gráficos, exportação para Excel e PDF) carregadas quando abertas.
const JurimetriaControl = lazy(() => import('../components/organization/JurimetriaControl'));
const PanoramaControl = lazy(() => import('@/components/organization/PanoramaControl'));
const IntelligentSummary = lazy(() => import('../components/organization/IntelligentSummary'));
const DeadlineCalendar = lazy(() => import('../components/organization/DeadlineCalendar'));
import OnboardingTour from '../components/organization/OnboardingTour';
import OrgTabBar from '../components/organization/OrgTabBar';

import KanbanBoard from '../components/organization/KanbanBoard';
import ExpedienteKanbanBoard from '../components/organization/ExpedienteKanbanBoard';
import ParceriaKanbanBoard from '../components/organization/ParceriaKanbanBoard';
const AdminManagement = lazy(() => import('../components/organization/admin/AdminManagement'));
const CustomEntityView = lazy(() => import('../components/organization/custom/CustomEntityView'));
const FluxoRecursal = lazy(() => import('@/components/fluxoRecursal/FluxoRecursal'));
const Laboratorio = lazy(() => import('@/components/laboratorio/Laboratorio'));

export default function Organization() {
  const navigate = useNavigate();
  const location = useLocation();
  const voltar = useVoltar();
  const [searchParams] = useSearchParams();
  const { user, isLoadingAuth, isAuthenticated } = useAuth();
  const { organizations, suspendedOrganizations, isLoading: orgsLoading } = useOrganizations();

  // Get organization ID and tab from URL params
  const urlOrgId = searchParams.get('id');
  const activeTab = searchParams.get('tab') || 'info';
  const [selectedOrgId, setSelectedOrgId] = useState(urlOrgId);

  // Redirect if not authenticated
  useEffect(() => {
    if (!isLoadingAuth && !isAuthenticated) {
      irParaEntrar(navigate, location);
    }
  }, [isLoadingAuth, isAuthenticated, navigate]);

  // Auto-select organization
  useEffect(() => {
    if (organizations.length === 0) {
      return;
    }
    // Órgão suspenso no endereço: fica nele para mostrar o aviso.
    if (urlOrgId && suspendedOrganizations.some((o) => o.id === urlOrgId)) {
      return;
    }

    const hasUrlOrganization = urlOrgId && organizations.some(org => org.id === urlOrgId);
    const hasSelectedOrganization = selectedOrgId && organizations.some(org => org.id === selectedOrgId);

    if (urlOrgId && urlOrgId !== selectedOrgId && hasUrlOrganization) {
      setSelectedOrgId(urlOrgId);
      return;
    }

    if (!hasSelectedOrganization) {
      const fallbackOrgId = hasUrlOrganization
        ? urlOrgId
        : organizations[0].id;

      setSelectedOrgId(fallbackOrgId);
      if (fallbackOrgId !== urlOrgId) {
        navigate(`/Organization?id=${fallbackOrgId}&tab=${activeTab}`, { replace: true });
      }
    }
  }, [organizations, suspendedOrganizations, selectedOrgId, urlOrgId, activeTab, navigate]);

  // Fetch organization data (real-time)
  const { organization, isLoading: orgLoading } = useOrganizationRealtime(selectedOrgId);

  // Fetch members
  const { members, isLoading: membersLoading, error: membersError, reload: reloadMembers } = useOrganizationMembers(selectedOrgId);
  const { nameMap: userNameMap } = useOrganizationUserNameMap(selectedOrgId);

  // Carregamento por aba (flag): quando ligado, assina apenas os dados que a
  // aba ativa realmente usa. Flag DESLIGADO = comportamento atual (assina tudo).
  const perTabLoading = useFlag(FEATURE_FLAGS.PER_TAB_LOADING.key);
  const customEntitiesOn = useFlag(FEATURE_FLAGS.CUSTOM_ENTITIES.key);
  const isV2 = useFlag(FEATURE_FLAGS.FRONTEND_V2.key);
  const deadlineCalendarOn = useFlag(FEATURE_FLAGS.DEADLINE_CALENDAR.key);
  // Prazos do Processo Eletrônico no calendário: a mesma lista do Painel do PE
  // (só os processos que a pessoa vê), lida só com a aba do calendário aberta.
  const peLigado = organization?.secretariaConfig?.enabled === true && organization?.secretariaConfig?.suspensa_plataforma !== true;
  const peCalendario = useQuery({
    queryKey: ['sec-processos', organization?.id, 'todos'],
    queryFn: () => secProcesso(organization.id, 'listar', { escopo: 'todos' }),
    enabled: !!organization?.id && peLigado && deadlineCalendarOn && activeTab === 'calendar',
    retry: false, staleTime: 60_000,
  });
  // Flag global do módulo de Parcerias: quando DESLIGADA, as abas e a página
  // de Parcerias não aparecem em nenhum órgão, mesmo que o órgão tenha a
  // chave `moduleConfig.parcerias.enabled = true` (defesa em profundidade).
  const parceriasOn = useFlag(FEATURE_FLAGS.PARCERIAS.key);
  // Mesma defesa em profundidade da flag de Parcerias: com `jurimetria_enabled`
  // desligada, a aba de Jurimetria não aparece em nenhum órgão.
  const jurimetriaOn = useFlag(FEATURE_FLAGS.JURIMETRIA.key);
  const panoramaOn = useFlag(FEATURE_FLAGS.PANORAMA.key);
  const laboratorioOn = useFlag(FEATURE_FLAGS.LABORATORIO.key);

  // Tipos de entidade personalizados (apenas quando a flag está ligada).
  const { entityTypes: customTypes } = useEntityTypes(customEntitiesOn ? selectedOrgId : null);

  // Parse de aba customizada: "cpanel:<id>", "clist:<id>", "csummary:<id>".
  const customTab = React.useMemo(() => {
    if (!customEntitiesOn) return null;
    const m = /^(cpanel|clist|csummary):(.+)$/.exec(activeTab || '');
    if (!m) return null;
    const modeMap = { cpanel: 'panel', clist: 'list', csummary: 'summary' };
    return { mode: modeMap[m[1]], typeId: m[2] };
  }, [activeTab, customEntitiesOn]);

  const TABS_NEEDING_PROCESSES = ['info', 'kanban', 'processes', 'summary', 'calendar'];
  const TABS_NEEDING_EXPEDIENTES = ['info', 'kanban-expedientes', 'expedientes', 'summary', 'calendar'];
  const TABS_NEEDING_PARCERIAS = ['info', 'kanban-parcerias', 'parcerias', 'summary', 'calendar'];
  // 'info' também precisa dos júris: as métricas do painel do órgão podem
  // incluir cartões da página de Jurimetria (ver dashboardMetrics).
  const TABS_NEEDING_JURIS = ['info', 'jurimetria'];
  const wantProcesses = !perTabLoading || TABS_NEEDING_PROCESSES.includes(activeTab);
  const wantExpedientes = !perTabLoading || TABS_NEEDING_EXPEDIENTES.includes(activeTab);
  const wantParcerias = !perTabLoading || TABS_NEEDING_PARCERIAS.includes(activeTab);
  // Júris só são assinados quando a flag global está ligada — com ela
  // desligada, o módulo não existe e não há leitura nenhuma no Firestore.
  const wantJuris = jurimetriaOn && (!perTabLoading || TABS_NEEDING_JURIS.includes(activeTab));
  const processesOrgId = wantProcesses ? selectedOrgId : null;
  const expedientesOrgId = wantExpedientes ? selectedOrgId : null;
  const parceriasOrgId = wantParcerias ? selectedOrgId : null;
  const jurisOrgId = wantJuris ? selectedOrgId : null;

  // Paginação no banco (flag): quando ligado, as ABAS DE LISTA (processos /
  // expedientes / parcerias) carregam apenas os N mais recentes, com um botão
  // para carregar o restante sob demanda. Kanban/Resumo/Info continuam
  // carregando tudo para não esconder dados.
  const dbPagination = useFlag(FEATURE_FLAGS.DB_PAGINATION.key);
  const DB_PAGE_LIMIT = 500;
  const [loadAllProcesses, setLoadAllProcesses] = useState(false);
  const [loadAllExpedientes, setLoadAllExpedientes] = useState(false);
  const [loadAllParcerias, setLoadAllParcerias] = useState(false);

  // Ao trocar de órgão, volta ao carregamento limitado.
  useEffect(() => {
    setLoadAllProcesses(false);
    setLoadAllExpedientes(false);
    setLoadAllParcerias(false);
  }, [selectedOrgId]);

  const processesLimit = (dbPagination && !loadAllProcesses && activeTab === 'processes')
    ? DB_PAGE_LIMIT : undefined;
  const expedientesLimit = (dbPagination && !loadAllExpedientes && activeTab === 'expedientes')
    ? DB_PAGE_LIMIT : undefined;
  const parceriasLimit = (dbPagination && !loadAllParcerias && activeTab === 'parcerias')
    ? DB_PAGE_LIMIT : undefined;

  // Fetch processes
  const { processes, isLoading: processesLoading, error: processesError, hasMore: processesHasMore } = useProcesses(processesOrgId, {}, { limitTo: processesLimit });

  // Fetch expedientes
  const { expedientes, isLoading: expedientesLoading, error: expedientesError, hasMore: expedientesHasMore } = useExpedientes(expedientesOrgId, { limitTo: expedientesLimit });

  // Fetch parcerias
  const { parcerias, isLoading: parceriasLoading, error: parceriasError, hasMore: parceriasHasMore } = useParcerias(parceriasOrgId, { limitTo: parceriasLimit });

  // Fetch júris (módulo de Jurimetria). Sem paginação: relatórios e a tabela
  // dinâmica precisam do conjunto completo do órgão para os totais fecharem.
  const { juris, isLoading: jurisLoading, error: jurisError } = useJuris(jurisOrgId);

  // Filter active members for general views and process management
  const activeMembers = React.useMemo(() => {
    return members.filter(m => m.active !== false);
  }, [members]);

  // Find user's membership to determine role
  const userMembership = members.find(m => m.user_id === user?.uid);
  const userRole = userMembership?.role || 'member';

  // Abas internas do órgão para a barra de navegação em página (Novo design
  // V2) — mesma fonte e mesmo filtro de permissão usados no sub-menu da sidebar.
  // Só com o documento ao vivo DESTE órgão: logo após trocar de órgão, o
  // estado ainda guarda o anterior por um render, e as páginas dele (que
  // podem estar desligadas aqui) apareceriam por um instante.
  // O tour de onboarding (flag `onboarding_tour`) usa a mesma lista, com ou sem V2.
  const tourTabs = useOrganizationTabs(organization?.id === selectedOrgId ? organization : null, userMembership);
  const orgTabs = isV2 ? tourTabs : [];

  // "Você mais usa" do início: conta a página aberta, só neste navegador (src/lib/inicio.js).
  useEffect(() => {
    if (selectedOrgId && activeTab && activeTab !== 'info') registrarUso(user?.uid, selectedOrgId, activeTab);
  }, [user?.uid, selectedOrgId, activeTab]);

  // Lista ou Quadro: vale a vista que a pessoa escolheu por último. Um link de outro lugar (tarefa, análise
  // preliminar, busca, Panorama, calendário) aponta para a Lista; aqui ele abre na vista escolhida, com a
  // ficha pedida (`?abrir=`) e o resto do endereço. Troca a entrada, para a seta do navegador não voltar à Lista.
  useEffect(() => {
    const t = tourTabs.find((x) => x.vistas?.some((v) => v.key === activeTab));
    const escolhida = vistaEscolhida(t);
    if (!escolhida || escolhida === activeTab) return;
    const p = new URLSearchParams(searchParams);
    p.set('tab', escolhida);
    navigate(`/Organization?${p.toString()}`, { replace: true });
  }, [activeTab, tourTabs, searchParams, navigate]);

  // O Processo Eletrônico tem página própria: um link antigo ou digitado com
  // ?tab=processo-eletronico vai para ela em vez de mostrar a área vazia.
  useEffect(() => {
    if (activeTab === PROCESSO_ELETRONICO_TAB && selectedOrgId) {
      navigate(`/ProcessoEletronico?org=${selectedOrgId}`, { replace: true });
    }
  }, [activeTab, selectedOrgId, navigate]);

  // A página do Laboratório saiu (docs/LABORATORIO.md 6.88): o link antigo abre o Assistente
  // (com a conversa pedida) ou o Acervo (&lab=acervo).
  useEffect(() => {
    if (activeTab !== LABORATORIO_TAB || !organization || !selectedOrgId) return;
    const p = new URLSearchParams(searchParams);
    p.set('tab', destinoLaboratorio(organization, p.get('lab')));
    if (p.get('lab') !== 'automacao') p.delete('lab');
    navigate(`/Organization?${p.toString()}`, { replace: true });
  }, [activeTab, organization, selectedOrgId, navigate, searchParams]);

  // Guarda de aba (flag CUSTOM_ENTITIES): se a aba ativa pertence a um módulo
  // desligado, volta para "Informações Gerais". Com a flag OFF, isTabVisible
  // devolve true para todas as abas built-in (nada muda). O `parceriasOn` é
  // incluído para que uma eventual desativação da flag global redirecione o
  // usuário de uma aba de Parceria para Informações Gerais.
  // Espera as flags: antes delas as opcionais valem desligadas e um link para a Jurimetria caía no início.
  const { isLoading: flagsLoading } = useFeatureFlags();
  useEffect(() => {
    if (flagsLoading || !customEntitiesOn || !organization || activeTab === LABORATORIO_TAB) return;
    const visible = isTabVisible(activeTab, organization, { customEntitiesOn, customTypes, deadlineCalendarOn, parceriasOn, jurimetriaOn, panoramaOn, laboratorioOn });
    // 'admin' depende do papel; mantém o comportamento atual (só creator vê).
    if (!visible && activeTab !== 'admin') {
      navigate(`/Organization?id=${selectedOrgId}&tab=info`, { replace: true });
    }
  }, [flagsLoading, customEntitiesOn, organization, activeTab, selectedOrgId, navigate, customTypes, deadlineCalendarOn, parceriasOn, jurimetriaOn, panoramaOn, laboratorioOn]);

  // Loading state
  if (isLoadingAuth || orgsLoading || orgLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-12 h-12 animate-spin text-primary mx-auto mb-4" />
          <p className="text-slate-600 dark:text-slate-300">Carregando organização...</p>
        </div>
      </div>
    );
  }

  // Órgão do endereço suspenso pela plataforma (ou só há órgãos suspensos).
  const suspensoDaUrl = suspendedOrganizations.find((o) => o.id === urlOrgId);
  if (suspensoDaUrl || (organizations.length === 0 && suspendedOrganizations.length > 0)) {
    return (
      <div className="max-w-3xl mx-auto p-4 sm:p-8 space-y-4">
        <OrgSuspensaAviso orgs={suspensoDaUrl ? [suspensoDaUrl] : suspendedOrganizations} />
        {organizations.length > 0 && (
          <Button variant="outline" onClick={() => navigate(`/Organization?id=${organizations[0].id}`)}>Abrir {organizations[0].name}</Button>
        )}
      </div>
    );
  }

  // No organizations
  if (organizations.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center p-8">
        <Alert>
          <AlertDescription>
            Você ainda não faz parte de nenhuma organização.
            <Button
              variant="link"
              onClick={() => navigate('/Profile')}
              className="px-2"
            >
              Ir para Perfil
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  // Organization not found
  if (!organization) {
    return (
      <div className="min-h-screen flex items-center justify-center p-8">
        <div className="text-center">
          <p className="text-slate-600 dark:text-slate-300 mb-4">Organização não encontrada</p>
          <Button onClick={() => navigate('/Profile')}>
            Voltar ao Perfil
          </Button>
        </div>
      </div>
    );
  }

  return (
    <TooltipProvider delayDuration={400}>
      <OrganizationPermissionsProvider membership={userMembership}>
      <div className="min-h-full flex flex-col min-w-0">
        {/* Header */}
        <header className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0 rounded-xl mb-6 shadow-sm">
          <div className="flex min-w-0 max-w-full items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="shrink-0"
              onClick={() => voltar('/Profile')}
              aria-label="Voltar à página anterior"
              title="Voltar à página anterior"
            >
              <ArrowLeft className="w-5 h-5 text-slate-700 dark:text-slate-300" />
            </Button>
            <div className="min-w-0">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white truncate">
                {organization.name}
              </h1>
              {organization.description && (
                <p className="text-slate-600 dark:text-slate-400 mt-0.5 text-sm truncate hidden md:block">
                  {organization.description}
                </p>
              )}
            </div>
          </div>

          <div className="flex-1" />

          {/* Organization Selector (if multiple) */}
          {organizations.length > 1 && (
            <select
              value={selectedOrgId || ''}
              onChange={(e) => {
                setSelectedOrgId(e.target.value);
                navigate(`/Organization?id=${e.target.value}&tab=${activeTab}`);
              }}
              className="w-full sm:w-auto px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-sm outline-none focus:ring-2 focus:ring-primary/50"
            >
              {organizations.map(org => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          )}
        </header>

        {isV2 && <OrgTabBar tabs={orgTabs} activeTab={activeTab} orgId={selectedOrgId} ocultaComMenu />}

        <OnboardingTour organization={organization} orgTabs={tourTabs} />

        {/* Main Content Area */}
        <div className="flex-1 min-h-0">
          {/* Lista e Quadro (ou Visão geral e Resumos) da mesma entrada do menu. */}
          <VistasDaAba tab={tourTabs.find((t) => t.vistas && abaAtiva(t, activeTab))} activeTab={activeTab} orgId={selectedOrgId} />
          <Suspense fallback={<div role="status" className="py-8 flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</div>}>
          {activeTab === 'info' && (
            <GeneralInfo
              organization={organization}
              members={activeMembers}
              processes={processes}
              expedientes={expedientes}
              parcerias={parcerias}
              juris={juris}
              userRole={userRole}
              membership={userMembership}
              userId={user?.uid}
              membersLoading={membersLoading}
              membersError={membersError}
              processesLoading={processesLoading}
              parceriasLoading={parceriasLoading}
              userNameMap={userNameMap}
            />
          )}

          {activeTab === 'kanban' && (
            <KanbanBoard
              organization={organization}
              members={activeMembers}
              processes={processes}
              userRole={userRole}
              userId={user?.uid}
              processesLoading={processesLoading}
            />
          )}

          {activeTab === 'processes' && (
            <>
              {dbPagination && !loadAllProcesses && processesHasMore && (
                <Alert className="mb-3">
                  <AlertDescription className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <span>
                      Exibindo os {DB_PAGE_LIMIT} processos mais recentes. Para buscar em todos os registros, carregue a lista completa.
                    </span>
                    <Button size="sm" variant="outline" onClick={() => setLoadAllProcesses(true)}>
                      Carregar todos
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
              <ProcessControl
                organization={organization}
                members={activeMembers}
                processes={processes}
                userRole={userRole}
                userId={user?.uid}
                processesLoading={processesLoading}
                processesError={processesError}
                initialFilter={searchParams.get('filter')}
              />
            </>
          )}

          {activeTab === 'kanban-expedientes' && (
            <ExpedienteKanbanBoard
              organization={organization}
              members={activeMembers}
              expedientes={expedientes}
              userRole={userRole}
              userId={user?.uid}
              expedientesLoading={expedientesLoading}
            />
          )}

          {activeTab === 'expedientes' && (
            <>
              {dbPagination && !loadAllExpedientes && expedientesHasMore && (
                <Alert className="mb-3">
                  <AlertDescription className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <span>
                      Exibindo os {DB_PAGE_LIMIT} expedientes mais recentes. Para buscar em todos os registros, carregue a lista completa.
                    </span>
                    <Button size="sm" variant="outline" onClick={() => setLoadAllExpedientes(true)}>
                      Carregar todos
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
              <ExpedienteControl
                organization={organization}
                members={activeMembers}
                expedientes={expedientes}
                userRole={userRole}
                userId={user?.uid}
                expedientesLoading={expedientesLoading}
                expedientesError={expedientesError}
                initialFilter={searchParams.get('filter')}
              />
            </>
          )}

          {activeTab === 'kanban-parcerias' && (
            <ParceriaKanbanBoard
              organization={organization}
              members={activeMembers}
              parcerias={parcerias}
              userRole={userRole}
              userId={user?.uid}
              parceriasLoading={parceriasLoading}
            />
          )}

          {activeTab === 'parcerias' && (
            <>
              {dbPagination && !loadAllParcerias && parceriasHasMore && (
                <Alert className="mb-3">
                  <AlertDescription className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <span>
                      Exibindo as {DB_PAGE_LIMIT} Parcerias mais recentes. Para buscar em todos os registros, carregue a lista completa.
                    </span>
                    <Button size="sm" variant="outline" onClick={() => setLoadAllParcerias(true)}>
                      Carregar todos
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
              <ParceriaControl
                organization={organization}
                members={activeMembers}
                parcerias={parcerias}
                userRole={userRole}
                userId={user?.uid}
                parceriasLoading={parceriasLoading}
                parceriasError={parceriasError}
                initialFilter={searchParams.get('filter')}
              />
            </>
          )}

          {activeTab === 'jurimetria' && jurimetriaOn && (
            <JurimetriaControl
              organization={organization}
              members={activeMembers}
              userRole={userRole}
              juris={juris}
              jurisLoading={jurisLoading}
              jurisError={jurisError}
              onGoToAdmin={() => navigate(`/Organization?id=${selectedOrgId}&tab=admin&secao=jurimetria`)}
            />
          )}

          {activeTab === 'panorama' && panoramaOn && (
            <PanoramaControl
              organization={organization}
              userRole={userRole}
              onGoToAdmin={() => navigate(`/Organization?id=${selectedOrgId}&tab=admin&secao=panorama`)}
              onGoHome={() => navigate(`/Organization?id=${selectedOrgId}&tab=info`)}
            />
          )}

          {activeTab === 'summary' && (
            <IntelligentSummary
              processes={processes}
              expedientes={expedientes}
              parcerias={parcerias}
              members={activeMembers}
              organization={organization}
            />
          )}

          {/* Mesma regra de visibilidade da aba (flag + Páginas e Módulos): sem
              isto, um link salvo para o calendário desligado o montaria por um
              instante antes do redirecionamento para Informações Gerais. */}
          {activeTab === 'calendar' && deadlineCalendarOn
            && isTabVisible('calendar', organization, { customEntitiesOn, customTypes, deadlineCalendarOn, parceriasOn, jurimetriaOn, panoramaOn, laboratorioOn }) && (
            <DeadlineCalendar
              organization={organization}
              processes={processes}
              expedientes={expedientes}
              parcerias={parcerias}
              pe={peCalendario.data?.processos || []}
              peEstado={!peCalendario.isFetched && peCalendario.fetchStatus === 'fetching' ? 'carregando' : peCalendario.isError ? 'erro' : 'ok'}
            />
          )}

          {(activeTab === FLUXO_RECURSAL_TABS.painel || activeTab === FLUXO_RECURSAL_TABS.planilha) && (
            <FluxoRecursal key={activeTab} organization={organization} vista={activeTab === FLUXO_RECURSAL_TABS.painel ? 'painel' : 'planilha'} />
          )}

          {(activeTab === ASSISTENTE_TAB || activeTab === ACERVO_TAB) && laboratorioOn && (
            <Laboratorio key={activeTab} parte={activeTab} organization={organization} membership={userRole === 'creator' ? { ...userMembership, role: 'creator' } : userMembership}
              onGoToAdmin={(aba) => {
                const d = destinoConfig(typeof aba === 'string' ? aba : null);
                navigate(`/Organization?id=${selectedOrgId}&tab=admin&secao=${d.secao}${d.aba ? `&aba=${encodeURIComponent(d.aba)}` : ''}`);
              }} />
          )}

          {activeTab === 'admin' && (userRole === 'creator' || hasAnyAdminPermission(userMembership) || tourTabs.some((t) => t.key === 'admin')) && (
            <AdminManagement
              organization={organization}
              members={members}
              onReloadMembers={reloadMembers}
              userRole={userRole}
              userMembership={userMembership}
            />
          )}

          {customTab && (
            <CustomEntityView
              mode={customTab.mode}
              entityTypeId={customTab.typeId}
              organizationId={selectedOrgId}
              organization={organization}
              members={activeMembers}
              userRole={userRole}
            />
          )}
          </Suspense>
        </div>
      </div>
      </OrganizationPermissionsProvider>
    </TooltipProvider>
  );
}
