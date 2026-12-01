import { roleLabel } from '@/constants';
import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { secConfig } from '@/services/secretariaService';
import { lotacoesPorPessoa } from '@/lib/estruturaOrgao';
import { membrosProvisorios, removeMember, updateMember } from '@/services/functionsService';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
    AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Copy, Crown, Edit2, Loader2, Search, ShieldCheck, Trash2, UserCheck, UserPlus } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { logger } from '@/utils/logger';
import { formatPersonName } from '@/utils/nameUtils';
import { ORG_PERMISSION_KEYS } from '@/constants/orgPermissions';

// As funções alimentam regras dos painéis (quem é assessoria, quem decide),
// por isso a lista é fixa e não um texto livre.
const FUNCOES = [
    { value: '', label: 'Sem função definida', hint: 'A pessoa participa do órgão sem um lugar fixo no fluxo.' },
    { value: 'secretaria', label: 'Secretaria', hint: 'Recebe, cadastra e encaminha o que entra.' },
    { value: 'assessoria', label: 'Assessoria', hint: 'Elabora as minutas. Aparece na lista de assessores dos painéis, para distribuição e filtros. Quem está lotado numa unidade de assessoria, ou tem atribuição de assessor, também aparece.' },
    { value: 'decisória', label: 'Decisória', hint: 'Revisa e decide o que a assessoria elabora. Aprova minutas quando a regra dos documentos pede a função decisória, assim como quem gere uma unidade que decide (gabinete).' },
];
const funcaoLabel = (value) => FUNCOES.find((f) => f.value === (value || ''))?.label || value;

const FILTROS = [
    { value: 'ativos', label: 'Ativos' },
    { value: 'inativos', label: 'Ex-membros' },
    { value: 'todos', label: 'Todos' },
];

const formatDate = (timestamp) => {
    if (!timestamp) return '-';
    const date = timestamp.seconds ? new Date(timestamp.seconds * 1000) : new Date(timestamp);
    return format(date, 'dd/MM/yyyy', { locale: ptBR });
};

// Painel Administrativo → Membros e convite (só o criador).
export default function MemberManagement({ organization, members, onOpenSection, onReloadMembers }) {
    const [busca, setBusca] = useState('');
    const [filtro, setFiltro] = useState('ativos');
    const [removendo, setRemovendo] = useState(null); // membro aguardando confirmação
    const [isRemoving, setIsRemoving] = useState(false);

    // Lotações vêm da estrutura do órgão (Estrutura e equipes); falhar aqui não impede a lista.
    const estruturaQ = useQuery({ queryKey: ['sec-estado', organization.id, 'estrutura'], queryFn: () => secConfig(organization.id, 'estrutura'), staleTime: 30_000 });
    const lotacoes = useMemo(() => new Map(lotacoesPorPessoa(estruturaQ.data).map((p) => [p.uid, p.lotacoes])), [estruturaQ.data]);
    const ativos = members.filter((m) => m.active !== false).length;
    const contagem = { ativos, inativos: members.length - ativos, todos: members.length };

    const visiveis = useMemo(() => {
        const termo = busca.trim().toLowerCase();
        return members
            .filter((m) => filtro === 'todos' || (filtro === 'ativos') === (m.active !== false))
            .filter((m) => !termo || `${m.user_name || ''} ${m.user_email || ''}`.toLowerCase().includes(termo));
    }, [members, busca, filtro]);

    const copiarCodigo = async () => {
        try {
            await navigator.clipboard.writeText(organization.invite_code);
            toast.success('Código copiado.');
        } catch {
            toast.error('Não foi possível copiar. Selecione o código e copie manualmente.');
        }
    };

    const confirmarRemocao = async () => {
        try {
            setIsRemoving(true);
            await removeMember(organization.id, removendo.user_id);
            toast.success('Membro removido.');
            setRemovendo(null);
            onReloadMembers?.();
        } catch (error) {
            logger.error('Error removing member:', error);
            toast.error('Erro ao remover membro: ' + error.message);
        } finally {
            setIsRemoving(false);
        }
    };

    return (
        <div className="space-y-6">
            <section className="bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950 flex items-center justify-center shrink-0">
                            <UserPlus className="w-5 h-5 text-indigo-600 dark:text-indigo-400" aria-hidden />
                        </div>
                        <div>
                            <h3 className="text-lg font-medium">Convidar pessoas</h3>
                            <p className="text-sm text-slate-500 dark:text-slate-400">
                                Envie este código a quem deve entrar. A pessoa cria a conta, abre o próprio Perfil e informa o
                                código em &quot;Entrar em uma organização&quot;. Ela entra como membro, sem atribuições especiais.
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <code className="px-4 py-2 bg-slate-50 dark:bg-slate-800 rounded-lg font-mono text-lg font-bold text-indigo-600 dark:text-indigo-300 border border-slate-200 dark:border-slate-700 select-all">
                            {organization.invite_code || '-'}
                        </code>
                        <Button onClick={copiarCodigo} variant="outline" size="icon" aria-label="Copiar código de convite" disabled={!organization.invite_code}>
                            <Copy className="w-4 h-4" />
                        </Button>
                    </div>
                </div>
            </section>

            <section className="bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-lg border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                    <div className="relative flex-1">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden />
                        <Input
                            value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-9"
                            placeholder="Buscar por nome ou e-mail" aria-label="Buscar membros por nome ou e-mail"
                        />
                    </div>
                    <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 self-start" role="group" aria-label="Filtrar por situação">
                        {FILTROS.map((f) => (
                            <button
                                key={f.value} type="button" onClick={() => setFiltro(f.value)} aria-pressed={filtro === f.value}
                                className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${filtro === f.value
                                    ? 'bg-white dark:bg-slate-950 text-indigo-700 dark:text-indigo-300 shadow-sm'
                                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'}`}
                            >
                                {f.label} <span className="tabular-nums opacity-70">{contagem[f.value]}</span>
                            </button>
                        ))}
                    </div>
                    <NovosProvisorios organizationId={organization.id} onFeito={onReloadMembers} />
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                    Provisório é quem consta só pelo nome (de uma planilha importada, por exemplo): pode ser lotado e ser responsável por
                    processos, mas não entra. Vira definitivo quando entra no órgão com o e-mail anotado, ou quando você o liga a um membro com conta.
                </p>

                {visiveis.length === 0 ? (
                    <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                        {busca.trim() ? 'Ninguém encontrado com essa busca.' : 'Ninguém nesta situação.'}
                    </p>
                ) : (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-700">
                        <Table>
                            <TableHeader>
                                <TableRow className="bg-slate-50 dark:bg-slate-800">
                                    <TableHead>Pessoa</TableHead>
                                    <TableHead>Função</TableHead>
                                    <TableHead>Lotação</TableHead>
                                    <TableHead>Papel</TableHead>
                                    <TableHead>Atribuições</TableHead>
                                    <TableHead>Entrada</TableHead>
                                    <TableHead>Saída</TableHead>
                                    <TableHead className="text-right">Ações</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {visiveis.map((member) => {
                                    const isActive = member.active !== false;
                                    const isCreator = member.role === 'creator';
                                    const provisorio = member.provisorio === true;
                                    const nome = formatPersonName(member.user_name || '') || 'Sem nome';
                                    const concedidas = ORG_PERMISSION_KEYS.filter((k) => member.permissions?.[k] === true).length;
                                    return (
                                        <TableRow key={member.id} className={!isActive ? 'bg-slate-50 dark:bg-slate-800/50' : ''}>
                                            <TableCell className="min-w-[12rem]">
                                                <p className="font-medium text-slate-900 dark:text-white">
                                                    {nome}
                                                    {!isActive && <span className="ml-2 text-xs font-normal italic text-slate-500 dark:text-slate-400">ex-membro</span>}
                                                    {provisorio && isActive && <span className="ml-2 px-1.5 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200">provisório</span>}
                                                </p>
                                                <p className="text-sm text-slate-600 dark:text-slate-300 break-all">
                                                    {provisorio ? (member.email_pendente ? `Aguarda entrar com ${member.email_pendente}` : 'Sem conta') : member.user_email}
                                                </p>
                                            </TableCell>
                                            <TableCell>
                                                {!isCreator && isActive ? (
                                                    <EditFunctionDialog member={member} nome={nome} organizationId={organization.id} />
                                                ) : (
                                                    <span className="text-slate-600 dark:text-slate-300">{funcaoLabel(member.function) || '-'}</span>
                                                )}
                                            </TableCell>
                                            <TableCell className="min-w-[10rem]">
                                                <Lotacoes lista={isActive ? lotacoes.get(member.user_id) : []} carregando={estruturaQ.isLoading} onAbrir={() => onOpenSection?.('estrutura')} />
                                            </TableCell>
                                            <TableCell>
                                                <span className={`px-2 py-1 rounded-full text-xs font-medium ${isCreator
                                                    ? 'bg-primary/10 text-primary'
                                                    : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300'}`}>
                                                    {roleLabel(member.role)}
                                                </span>
                                            </TableCell>
                                            <TableCell>
                                                {isCreator ? (
                                                    <span className="text-sm text-slate-600 dark:text-slate-300">Todas</span>
                                                ) : !isActive ? (
                                                    <span className="text-sm text-slate-500 dark:text-slate-400">-</span>
                                                ) : (
                                                    <Button
                                                        variant="ghost" size="sm" className="h-8 gap-1.5 -ml-2"
                                                        onClick={() => onOpenSection?.('permissions')}
                                                        aria-label={`Ver atribuições especiais de ${nome}`}
                                                    >
                                                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden />
                                                        {concedidas === 0 ? 'Nenhuma' : `${concedidas} de ${ORG_PERMISSION_KEYS.length}`}
                                                    </Button>
                                                )}
                                            </TableCell>
                                            <TableCell className="text-slate-600 dark:text-slate-300 tabular-nums">{formatDate(member.joined_at)}</TableCell>
                                            <TableCell className="text-slate-600 dark:text-slate-300 tabular-nums">{formatDate(member.left_at)}</TableCell>
                                            <TableCell className="text-right whitespace-nowrap">
                                                {provisorio && isActive && (
                                                    <TornarDefinitivo member={member} nome={nome} organizationId={organization.id} membros={members} onFeito={onReloadMembers} />
                                                )}
                                                {!isCreator && isActive && (
                                                    <Button
                                                        variant="ghost" size="sm" onClick={() => setRemovendo(member)}
                                                        className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950"
                                                        aria-label={`Remover ${nome}`}
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </Button>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </div>
                )}
            </section>

            <AlertDialog open={Boolean(removendo)} onOpenChange={(open) => !open && !isRemoving && setRemovendo(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Remover {formatPersonName(removendo?.user_name || '') || 'este membro'}?</AlertDialogTitle>
                        <AlertDialogDescription>
                            A pessoa perde o acesso ao órgão agora e passa a constar como ex-membro. O que ela registrou
                            continua no histórico. Para voltar, ela precisa entrar de novo com o código de convite.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={isRemoving}>Cancelar</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => { e.preventDefault(); confirmarRemocao(); }}
                            disabled={isRemoving}
                            className="bg-red-600 hover:bg-red-700 text-white gap-2"
                        >
                            {isRemoving && <Loader2 className="w-4 h-4 animate-spin" />}
                            Remover do órgão
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}

/** Lotações da pessoa (unidade, atribuição, gestão), com o caminho para a Estrutura e equipes. */
function Lotacoes({ lista, carregando, onAbrir }) {
    if (carregando) return <span className="text-sm text-slate-500 dark:text-slate-400">…</span>;
    if (!lista || lista.length === 0) return <span className="text-sm text-slate-500 dark:text-slate-400">Sem lotação</span>;
    return (
        <button type="button" onClick={onAbrir} className="text-left text-sm rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 hover:underline" aria-label="Abrir Estrutura e equipes">
            {lista.map((l) => (
                <span key={l.unidade_id} className="flex items-center gap-1 text-slate-700 dark:text-slate-200">
                    {l.gestor && <Crown className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-label="Gestão" />}
                    <span>{l.unidade}{l.atribuicao ? ` · ${l.atribuicao}` : ''}{l.ativa ? '' : ' (inativa)'}</span>
                </span>
            ))}
        </button>
    );
}

function EditFunctionDialog({ member, nome, organizationId }) {
    const [open, setOpen] = useState(false);
    const [functionValue, setFunctionValue] = useState(member.function || '');
    const [isUpdating, setIsUpdating] = useState(false);
    // Função gravada fora da lista (ex.: vinda do Perfil) continua selecionável.
    const opcoes = FUNCOES.some((f) => f.value === (member.function || ''))
        ? FUNCOES
        : [...FUNCOES, { value: member.function, label: member.function, hint: 'Função antiga, de texto livre. Escolha uma da lista para ela valer nas regras dos painéis.' }];

    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            setIsUpdating(true);
            await updateMember({ organizationId, userIdToUpdate: member.user_id, newFunction: functionValue, newRole: member.role });
            toast.success('Função atualizada.');
            setOpen(false);
        } catch (error) {
            logger.error('Error updating function:', error);
            toast.error('Erro ao atualizar função: ' + error.message);
        } finally {
            setIsUpdating(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={(next) => { if (next) setFunctionValue(member.function || ''); setOpen(next); }}>
            <DialogTrigger asChild>
                <Button variant="ghost" size="sm" className="h-8 gap-2 -ml-2 text-slate-700 dark:text-slate-200" aria-label={`Alterar a função de ${nome}`}>
                    {funcaoLabel(member.function) || 'Definir função'}
                    <Edit2 className="w-3 h-3" aria-hidden />
                </Button>
            </DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Função de {nome}</DialogTitle>
                    <DialogDescription>
                        A função diz onde a pessoa atua no fluxo de trabalho do órgão. Ela não concede poderes de administração.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit} className="space-y-4">
                    <fieldset className="space-y-2">
                        <legend className="sr-only">Função</legend>
                        {opcoes.map((f) => (
                            <Label
                                key={f.value || 'nenhuma'}
                                className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer font-normal ${functionValue === f.value
                                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950'
                                    : 'border-slate-200 dark:border-slate-700'}`}
                            >
                                <input
                                    type="radio" name="function" value={f.value} checked={functionValue === f.value}
                                    onChange={() => setFunctionValue(f.value)} className="mt-1 accent-indigo-600"
                                />
                                <span>
                                    <span className="block font-medium text-slate-900 dark:text-white">{f.label}</span>
                                    <span className="block text-sm text-slate-600 dark:text-slate-300">{f.hint}</span>
                                </span>
                            </Label>
                        ))}
                    </fieldset>
                    <Button type="submit" className="w-full gap-2" disabled={isUpdating}>
                        {isUpdating && <Loader2 className="w-4 h-4 animate-spin" />}
                        Salvar
                    </Button>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/** Adicionar provisórios: um nome por linha (quem já é membro com o mesmo nome não se repete). */
function NovosProvisorios({ organizationId, onFeito }) {
    const [open, setOpen] = useState(false);
    const [texto, setTexto] = useState('');
    const [salvando, setSalvando] = useState(false);
    const nomes = [...new Set(texto.split('\n').map((n) => n.trim()).filter(Boolean))];
    const salvar = async (e) => {
        e.preventDefault();
        setSalvando(true);
        try {
            const r = await membrosProvisorios({ organizationId, action: 'criar', nomes });
            const novos = r.membros.filter((m) => m.criado).length;
            toast.success(`${novos} provisório(s) incluído(s)${novos < r.membros.length ? `; ${r.membros.length - novos} já eram membros` : ''}.`);
            setOpen(false); setTexto('');
            onFeito?.();
        } catch (error) {
            toast.error('Não foi possível incluir: ' + error.message);
        } finally { setSalvando(false); }
    };
    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button variant="outline" className="gap-2 self-start"><UserPlus className="w-4 h-4" aria-hidden />Adicionar provisórios</Button>
            </DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Adicionar membros provisórios</DialogTitle>
                    <DialogDescription>
                        Um nome por linha. A pessoa passa a constar do órgão para lotação e para ser responsável por processos, sem conta.
                        Depois, anote o e-mail dela (ou ligue a um membro com conta) para torná-la definitiva.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={salvar} className="space-y-3">
                    <Label htmlFor="nomes-provisorios">Nomes</Label>
                    <textarea
                        id="nomes-provisorios" rows={6} value={texto} onChange={(e) => setTexto(e.target.value)}
                        className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 p-2 text-sm"
                        placeholder={'Maria da Silva\nJoão Souza'}
                    />
                    <Button type="submit" className="w-full gap-2" disabled={salvando || !nomes.length || nomes.length > 200}>
                        {salvando && <Loader2 className="w-4 h-4 animate-spin" />}
                        Incluir {nomes.length || ''} {nomes.length === 1 ? 'pessoa' : 'pessoas'}
                    </Button>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/** Tornar definitivo: anotar o e-mail (vale quando a pessoa entrar) ou ligar a um membro que já tem conta. */
function TornarDefinitivo({ member, nome, organizationId, membros, onFeito }) {
    const [open, setOpen] = useState(false);
    const [email, setEmail] = useState(member.email_pendente || '');
    const [alvo, setAlvo] = useState('');
    const [salvando, setSalvando] = useState(false);
    const comConta = membros.filter((m) => m.active !== false && m.provisorio !== true).sort((a, b) => String(a.user_name || '').localeCompare(String(b.user_name || '')));
    const enviar = async (dados) => {
        setSalvando(true);
        try {
            const r = await membrosProvisorios({ organizationId, uid: member.user_id, ...dados });
            toast.success(r.efetivado
                ? `${nome} agora é definitivo: ${r.unidades} lotação(ões) e ${r.processos} processo(s) passaram para a conta.`
                : (dados.email ? `E-mail anotado. Quando ${nome} entrar no órgão com ele, vira definitivo.` : 'E-mail retirado.'));
            setOpen(false);
            onFeito?.();
        } catch (error) {
            toast.error('Não foi possível: ' + error.message);
        } finally { setSalvando(false); }
    };
    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-1.5" aria-label={`Tornar ${nome} definitivo`}><UserCheck className="w-4 h-4" aria-hidden />Tornar definitivo</Button>
            </DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Tornar {nome} definitivo</DialogTitle>
                    <DialogDescription>
                        As lotações e os processos de que é responsável passam para a conta da pessoa, e o provisório deixa de existir.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={(e) => { e.preventDefault(); enviar({ action: 'email', email: email.trim() }); }} className="space-y-2">
                    <Label htmlFor="email-provisorio">E-mail da pessoa</Label>
                    <Input id="email-provisorio" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nome@mprs.mp.br" />
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        Se já houver membro com conta e esse e-mail, liga agora. Senão, envie a ela o código de convite: ao entrar com esse e-mail, vira definitiva.
                    </p>
                    <Button type="submit" className="w-full gap-2" disabled={salvando}>{salvando && <Loader2 className="w-4 h-4 animate-spin" />}Salvar e-mail</Button>
                </form>
                {comConta.length > 0 && (
                    <form onSubmit={(e) => { e.preventDefault(); enviar({ action: 'efetivar', membro_uid: alvo }); }} className="space-y-2 border-t border-slate-200 dark:border-slate-700 pt-3">
                        <Label htmlFor="membro-provisorio">Ou é alguém que já tem conta no órgão</Label>
                        <select id="membro-provisorio" value={alvo} onChange={(e) => setAlvo(e.target.value)} className="h-9 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 text-sm">
                            <option value="">Escolha o membro</option>
                            {comConta.map((m) => <option key={m.user_id} value={m.user_id}>{formatPersonName(m.user_name || '') || m.user_email}</option>)}
                        </select>
                        <Button type="submit" variant="outline" className="w-full gap-2" disabled={salvando || !alvo}>Ligar a este membro</Button>
                    </form>
                )}
            </DialogContent>
        </Dialog>
    );
}
