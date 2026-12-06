import React, { useState } from 'react';
import { removeMember, updateMember } from '@/services/functionsService';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Copy,
  Calendar,
  Shield,
  Trash2,
  Edit2,
  Loader2
} from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useFlag } from '@/lib/FeatureFlagsContext';
import { FEATURE_FLAGS } from '@/constants/featureFlags';
import { roleLabel } from '@/constants';
import { parseYear } from '@/lib/dashboardMetrics';
import DashboardMetrics from '@/components/organization/DashboardMetrics';
import EstruturaDoMembro from '@/components/organization/EstruturaDoMembro';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from '@/components/ui/label';
import { logger } from '@/utils/logger';
import { formatPersonName } from '@/utils/nameUtils';
import { getExpedienteField } from '@/utils/expedienteUtils';
import { hasAnyAdminPermission } from '@/constants/orgPermissions';
import { useTrabalhoDoOrgao } from '@/hooks/useTrabalhoDoOrgao';
import { agenda, maisUsados, ordenarFila } from '@/lib/inicio';
import { Agenda, Atalhos, FilaDeTrabalho, ResumoDoDia } from '@/components/inicio/PainelInicio';
import ModulosDoOrgao from '@/components/inicio/ModulosDoOrgao';



export default function GeneralInfo({ organization, members, processes = [], expedientes = [], parcerias = [], juris = [], userRole, membership, userId, membersLoading, membersError, processesLoading, parceriasLoading, userNameMap = {} }) {
  const [isRemoving, setIsRemoving] = useState(false);
  // Início do órgão (docs/INICIO.md): o trabalho da pessoa aqui, a partir das
  // listas que a página do órgão já carregou (sem leitura nova do banco), mais
  // a caixa do Processo Eletrônico, que vem da Function dele.
  const [filtro, setFiltro] = useState('todos');
  const orgDaPessoa = React.useMemo(() => ({
    ...organization, userRole, userFunction: membership?.function, userPermissions: membership?.permissions || {},
  }), [organization, userRole, membership?.function, membership?.permissions]);
  const dadosCarregados = React.useMemo(() => ({ processes, expedientes, parcerias }), [processes, expedientes, parcerias]);
  const trabalho = useTrabalhoDoOrgao(orgDaPessoa, userId, dadosCarregados);
  const fila = React.useMemo(() => ordenarFila(trabalho.itens), [trabalho.itens]);
  const carregandoFila = trabalho.isLoading || processesLoading;
  const podeAdmin = userRole === 'creator' || hasAnyAdminPermission({ role: userRole, permissions: membership?.permissions });
  const atalhos = maisUsados(userId, organization.id, trabalho.tabs.filter((t) => t.key !== 'info' && t.key !== 'admin'), 6)
    .map((a) => ({ ...a, org: organization }));
  const abertas = (lista) => lista.filter((x) => x.status !== 'Na pasta').length;
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const contagens = {
    processes: plural(abertas(processes), 'aberta', 'abertas'),
    expedientes: plural(abertas(expedientes), 'aberto', 'abertos'),
    parcerias: plural(parcerias.filter((p) => p.extinguished !== true).length, 'vigente', 'vigentes'),
    secretaria: trabalho.peLigado ? `${fila.filter((i) => i.modulo === 'pe').length} para você` : undefined,
  };
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(currentYear);
  // Anos descobertos nas páginas personalizadas (reportados pelo DashboardMetrics).
  const [customYears, setCustomYears] = useState([]);
  const customEntitiesOn = useFlag(FEATURE_FLAGS.CUSTOM_ENTITIES.key);
  const parceriasOn = useFlag(FEATURE_FLAGS.PARCERIAS.key);
  const jurimetriaOn = useFlag(FEATURE_FLAGS.JURIMETRIA.key);

  // Available years for filter (dados ordinários + páginas custom + ano atual)
  const years = React.useMemo(() => {
    const yearsSet = new Set([currentYear]);
    processes.forEach(p => { const y = parseYear(p.entry_date); if (y) yearsSet.add(y); });
    expedientes.forEach(e => { const y = parseYear(getExpedienteField(e, 'entry_date')); if (y) yearsSet.add(y); });
    juris.forEach(j => { const y = parseYear(j.data_juri); if (y) yearsSet.add(y); });
    (customYears || []).forEach(y => { if (y) yearsSet.add(y); });
    return Array.from(yearsSet).sort((a, b) => b - a);
  }, [processes, expedientes, juris, customYears, currentYear]);

  const copyInviteCode = () => {
    navigator.clipboard.writeText(organization.invite_code);
    toast.success('Código copiado para a área de transferência!');
  };

  const handleRemoveMember = async (memberUserId, membershipId) => {
    const confirmed = window.confirm('Tem certeza que deseja remover este membro?');
    if (!confirmed) return;

    try {
      setIsRemoving(true);
      await removeMember(organization.id, memberUserId);
      toast.success('Membro removido com sucesso');
      // Refresh will happen automatically via hooks
    } catch (error) {
      logger.error('Error removing member:', error);
      toast.error('Erro ao remover membro: ' + error.message);
    } finally {
      setIsRemoving(false);
    }
  };

  const formatCreatedDate = (timestamp) => {
    if (!timestamp) return 'Data não disponível';
    if (timestamp.seconds) {
      return format(new Date(timestamp.seconds * 1000), "dd/MM/yyyy", { locale: ptBR });
    }
    return format(new Date(timestamp), "dd/MM/yyyy", { locale: ptBR });
  };

  return (
    <div className="space-y-6">
      {/* 1. Seu trabalho aqui: exceção primeiro, fila, agenda e atalhos. */}
      <section aria-label="Seu trabalho neste órgão" className="space-y-5">
        <ResumoDoDia itens={fila} hoje={trabalho.hoje} filtro={filtro} onFiltro={setFiltro} isLoading={carregandoFila && fila.length === 0} />
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem] items-start">
          <FilaDeTrabalho itens={fila} hoje={trabalho.hoje} filtro={filtro} onFiltro={setFiltro} isLoading={carregandoFila} falhas={trabalho.falhas} onRecarregar={trabalho.recarregar}
            vazio="Suas Consultas e Expedientes abertos, Parcerias com aviso perto, processos eletrônicos da sua unidade e o que espera sua decisão aparecem aqui." />
          <div className="space-y-5">
            <Agenda grupos={agenda(fila, trabalho.hoje)} hoje={trabalho.hoje} isLoading={carregandoFila} />
            <Atalhos atalhos={atalhos} />
          </div>
        </div>
      </section>

      {/* 2. O que o órgão tem ligado (e, para quem administra, o que dá para ligar). */}
      <ModulosDoOrgao org={organization} tabs={trabalho.tabs} contagens={contagens} podeAdmin={podeAdmin} />

      {/* 3. Saúde e métricas do órgão por ano. */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
        <div>
          <h2 className="text-lg font-bold text-slate-800 dark:text-white">Saúde e métricas do órgão</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Números do órgão inteiro no ano escolhido, como o administrador definiu em Métricas das páginas.</p>
        </div>
        <div className="flex items-center gap-3">
          <Label htmlFor="year-filter" className="text-sm font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">
            Filtrar por Ano:
          </Label>
          <select
            id="year-filter"
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="h-10 pl-3 pr-8 rounded-lg border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm text-sm font-semibold focus:ring-2 focus:ring-indigo-500 outline-none transition-all cursor-pointer"
          >
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </div>

      {/* Métricas dinâmicas por página habilitada (ordinárias + personalizadas).
          Páginas desligadas não exibem métricas; páginas criadas pelo admin
          aparecem automaticamente. As definições do admin são respeitadas. */}
      <DashboardMetrics
        organization={organization}
        processes={processes}
        expedientes={expedientes}
        parcerias={parcerias}
        juris={juris}
        selectedYear={selectedYear}
        customEntitiesOn={customEntitiesOn}
        parceriasOn={parceriasOn}
        jurimetriaOn={jurimetriaOn}
        onCustomYears={setCustomYears}
      />

      <div className="grid grid-cols-1 gap-6">
        <div className="lg:col-span-1 space-y-6">
          {/* Organization Info */}
          <Card className="shadow-sm border-slate-200 dark:border-slate-700">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg font-bold text-slate-800 dark:text-white">Identificação</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Nome Oficial</p>
                <p className="text-lg font-bold text-slate-900 dark:text-white">
                  {organization.name}
                  {organization.contactInfo?.acronym && (
                    <span className="ml-2 text-sm font-semibold text-slate-500 dark:text-slate-400">({organization.contactInfo.acronym})</span>
                  )}
                </p>
              </div>

              {['email', 'phone', 'address', 'website'].some((k) => organization.contactInfo?.[k]) && (
                <div>
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Contato</p>
                  <ul className="text-sm text-slate-700 dark:text-slate-300 space-y-0.5 break-words">
                    {organization.contactInfo.email && (
                      <li><a className="text-indigo-600 dark:text-indigo-300 hover:underline" href={`mailto:${organization.contactInfo.email}`}>{organization.contactInfo.email}</a></li>
                    )}
                    {organization.contactInfo.phone && <li>{organization.contactInfo.phone}</li>}
                    {organization.contactInfo.address && <li>{organization.contactInfo.address}</li>}
                    {organization.contactInfo.website && (
                      <li><a className="text-indigo-600 dark:text-indigo-300 hover:underline" href={organization.contactInfo.website} target="_blank" rel="noopener noreferrer">{organization.contactInfo.website}</a></li>
                    )}
                  </ul>
                </div>
              )}

              {organization.description && (
                <div>
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Descrição / Competência</p>
                  <p className="text-slate-700 dark:text-slate-300 text-sm leading-relaxed">{organization.description}</p>
                </div>
              )}

              <div className="pt-2">
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Código de Acesso para Convite</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-4 py-3 bg-slate-50 dark:bg-slate-800 rounded-lg font-mono text-lg font-bold text-indigo-600 dark:text-indigo-300 border border-slate-200 dark:border-slate-700">
                    {organization.invite_code}
                  </code>
                  <Button onClick={copyInviteCode} variant="outline" size="icon" aria-label="Copiar o código de convite" className="h-12 w-12 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800">
                    <Copy className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              <div className="flex items-center gap-6 text-xs font-medium text-slate-500 dark:text-slate-400 pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4" />
                  Criada em {formatCreatedDate(organization.created_at)}
                </div>
                {userRole === 'creator' && (
                  <div className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <span className="text-indigo-600 dark:text-indigo-400">Você é o administrador titular</span>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Members Table */}
      <Card className="shadow-sm border-slate-200 dark:border-slate-700">
        <CardHeader>
          <CardTitle className="text-lg">Membros ({members.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {membersLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 dark:border-slate-700">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50 dark:bg-slate-800">
                    <TableHead>Nome</TableHead>
                    <TableHead>E-mail</TableHead>
                    <TableHead>Função</TableHead>
                    <TableHead>Papel</TableHead>
                    <TableHead>Data de Ingresso</TableHead>
                    {userRole === 'creator' && <TableHead className="text-right">Ações</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {members.map(member => (
                    <TableRow key={member.id}>
                      <TableCell className="font-medium">{formatPersonName(member.user_name || '')}</TableCell>
                      <TableCell className="text-slate-600 dark:text-slate-300">{member.user_email}</TableCell>
                      <TableCell>
                        {userRole === 'creator' && member.role !== 'creator' ? (
                          <EditFunctionDialog
                            member={member}
                            organizationId={organization.id}
                          />
                        ) : (
                          <span className="text-slate-600 dark:text-slate-300">{member.function || '-'}</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <span className={`px-2 py-1 rounded-full text-xs font-medium ${member.role === 'creator'
                          ? 'bg-primary/10 text-primary'
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300'
                          }`}>
                          {roleLabel(member.role)}
                        </span>
                      </TableCell>
                      <TableCell className="text-slate-600 dark:text-slate-300">
                        {formatCreatedDate(member.joined_at)}
                      </TableCell>
                      {userRole === 'creator' && (
                        <TableCell className="text-right">
                          {member.role !== 'creator' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRemoveMember(member.user_id, member.id)}
                              disabled={isRemoving}
                              className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:text-red-300 dark:hover:bg-red-950/40"
                            >
                              {isRemoving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                            </Button>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <EstruturaDoMembro orgId={organization.id} />

    </div>
  );
}



function EditFunctionDialog({ member, organizationId }) {
  const [open, setOpen] = useState(false);
  const [functionValue, setFunctionValue] = useState(member.function || '');
  const [isUpdating, setIsUpdating] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setIsUpdating(true);
      await updateMember({
        organizationId: organizationId,
        userIdToUpdate: member.user_id,
        newFunction: functionValue,
        newRole: member.role
      });
      toast.success('Função atualizada');
      setOpen(false);
    } catch (error) {
      logger.error('Error updating function:', error);
      toast.error('Erro ao atualizar função: ' + error.message);
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="h-8 gap-2 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white">
          {member.function || 'Definir função'}
          <Edit2 className="w-3 h-3" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar Função</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 mt-4">
          <div>
            <Label>Membro: {formatPersonName(member.user_name || '')}</Label>
          </div>
          <div>
            <Label htmlFor="function">Função</Label>
            <select
              id="function"
              value={functionValue}
              onChange={(e) => setFunctionValue(e.target.value)}
              className="mt-1 w-full h-10 px-3 py-2 rounded-md border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-primary dark:bg-slate-800 dark:border-slate-700"
            >
              <option value="">Sem função definida</option>
              <option value="assessoria">Assessoria</option>
              <option value="secretaria">Secretaria</option>
              <option value="decisória">Decisória</option>
              {!['', 'assessoria', 'secretaria', 'decisória'].includes(functionValue) && <option value={functionValue}>{functionValue} (antiga, escolha uma da lista)</option>}
            </select>
          </div>
          <Button type="submit" className="w-full" disabled={isUpdating}>
            {isUpdating ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Salvando...
              </>
            ) : (
              'Salvar'
            )}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
