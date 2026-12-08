// ============================================================================
// CommandPalette — busca rápida por teclado (flag `command_palette`).
// ----------------------------------------------------------------------------
// Ctrl/Cmd + K abre a paleta de comandos (navegação para páginas e órgãos).
// Fora de campos de texto, sempre (mesmo com a flag desligada): "?" abre o
// painel de atalhos, "/" vai à busca da tela e J/K andam nas linhas da lista
// (src/lib/atalhosTeclado.js). Self-contained: não precisa de nenhuma prop.
// ============================================================================

import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { paginaPEVisivel } from '@/lib/organizationModules';
import { useFlag } from '@/lib/FeatureFlagsContext';
import { FEATURE_FLAGS } from '@/constants/featureFlags';
import { useOrganizations } from '@/hooks/useFirestore';
import { usePlatformAdmin } from '@/hooks/usePlatformAdmin';
import { aquecerPE, searchAcrossOrganizations } from '@/lib/globalSearch';
import { ehCampo, focarBusca, moverNaLista } from '@/lib/atalhosTeclado';
import {
    CommandDialog,
    CommandInput,
    CommandList,
    CommandEmpty,
    CommandGroup,
    CommandItem,
    CommandShortcut,
} from '@/components/ui/command';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { LayoutDashboard, User, HelpCircle, FileText, ShieldCheck, Building2, Search, Loader2, Gavel } from 'lucide-react';


export default function CommandPalette() {
    const enabled = useFlag(FEATURE_FLAGS.COMMAND_PALETTE.key);
    const isGlobalSearchOn = useFlag(FEATURE_FLAGS.GLOBAL_SEARCH.key);
    const jurimetriaOn = useFlag(FEATURE_FLAGS.JURIMETRIA.key);
    const navigate = useNavigate();
    const { organizations } = useOrganizations();
    const { isPlatformAdmin } = usePlatformAdmin();
    const [open, setOpen] = useState(false);
    const [shortcutsOpen, setShortcutsOpen] = useState(false);
    const [searchValue, setSearchValue] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [searching, setSearching] = useState(false);
    const searchRequestId = useRef(0);

    // Busca global entre órgãos (flag `global_search`): consulta debounced
    // (300ms) disparada a partir de 2 caracteres digitados na própria paleta.
    useEffect(() => {
        if (!enabled || !isGlobalSearchOn || !open) return undefined;
        const term = searchValue.trim();
        if (term.length < 2) {
            setSearchResults([]);
            setSearching(false);
            return undefined;
        }
        setSearching(true);
        const requestId = ++searchRequestId.current;
        const timer = setTimeout(async () => {
            const results = await searchAcrossOrganizations(organizations, term, { includeJuris: jurimetriaOn });
            if (searchRequestId.current === requestId) {
                setSearchResults(results);
                setSearching(false);
            }
        }, 300);
        return () => clearTimeout(timer);
    }, [searchValue, enabled, isGlobalSearchOn, open, organizations, jurimetriaOn]);

    useEffect(() => {
        if (!open) {
            setSearchValue('');
            setSearchResults([]);
        }
    }, [open]);

    useEffect(() => {
        if (open && enabled && isGlobalSearchOn) aquecerPE(organizations);
    }, [open, enabled, isGlobalSearchOn, organizations]);

    // Ctrl/Cmd + K só com a flag; "?", "/" e J/K valem sempre (atalhosTeclado.js).
    useEffect(() => {
        const handleKeyDown = (e) => {
            const isModK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k';
            if (isModK && enabled) {
                e.preventDefault();
                setOpen((prev) => !prev);
                return;
            }
            if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || ehCampo(e.target)) return;
            // Com um diálogo aberto, só o "?" (que fecha o próprio painel de atalhos).
            const dialogoAberto = !!document.querySelector('[role="dialog"]');
            if (e.key === '?') {
                if (dialogoAberto && !shortcutsOpenRef.current) return;
                e.preventDefault();
                setShortcutsOpen((prev) => !prev);
                return;
            }
            // O processo aberto usa J para "ir às pendências" (ProcessoView.jsx); lá J/K não andam na lista.
            if (dialogoAberto || ((e.key === 'j' || e.key === 'J' || e.key === 'k' || e.key === 'K') && document.querySelector('[data-atalho-j-proprio]'))) return;
            if (e.key === '/' && focarBusca()) e.preventDefault();
            else if ((e.key === 'j' || e.key === 'J') && moverNaLista(1)) e.preventDefault();
            else if ((e.key === 'k' || e.key === 'K') && moverNaLista(-1)) e.preventDefault();
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [enabled]);
    const shortcutsOpenRef = useRef(false);
    shortcutsOpenRef.current = shortcutsOpen;

    const goTo = (path) => {
        setOpen(false);
        navigate(path);
    };

    const goToResult = (result) => {
        // A ficha do registro abre direto (useAbrirDaUrl na aba).
        const abrir = result.id ? `&abrir=${encodeURIComponent(result.id)}` : '';
        if (result.kind === 'pe') {
            goTo(`${createPageUrl('ProcessoEletronico')}?org=${result.orgId}&p=${encodeURIComponent(result.id)}`);
        } else if (result.kind === 'processo') {
            localStorage.setItem('processSearchTerm', result.number || '');
            goTo(`${createPageUrl('Organization')}?id=${result.orgId}&tab=processes${abrir}`);
        } else if (result.kind === 'parceria') {
            localStorage.setItem('parceriaSearchTerm', result.number || '');
            goTo(`${createPageUrl('Organization')}?id=${result.orgId}&tab=parcerias${abrir}`);
        } else if (result.kind === 'juri') {
            goTo(`${createPageUrl('Organization')}?id=${result.orgId}&tab=jurimetria${abrir}`);
        } else {
            localStorage.setItem('expedienteSearchTerm', result.number || '');
            goTo(`${createPageUrl('Organization')}?id=${result.orgId}&tab=expedientes${abrir}`);
        }
    };

    const pages = useMemo(() => {
        const list = [
            { key: 'Dashboard', label: 'Início', icon: LayoutDashboard },
            { key: 'Profile', label: 'Meu Perfil', icon: User },
            { key: 'Help', label: 'Ajuda', icon: HelpCircle },
            { key: 'Terms', label: 'Termos de Uso', icon: FileText },
            { key: 'Privacidade', label: 'Privacidade e LGPD', icon: ShieldCheck },
            { key: 'Acessibilidade', label: 'Acessibilidade', icon: HelpCircle },
        ];
        if (isPlatformAdmin) {
            list.push({ key: 'Admin', label: 'Administração da plataforma', icon: ShieldCheck });
        }
        return list;
    }, [isPlatformAdmin]);

    // Com `global_search` ligado, o cmdk deixa de filtrar sozinho (shouldFilter
    // desligado) porque os resultados de Consultas/Expedientes já vêm
    // pré-filtrados do servidor por substring (não por fuzzy-match, e podem
    // bater num campo — ex. consulente — que não aparece no texto do item).
    // Para não perder o filtro de "Navegar"/"Meus Órgãos" nesse modo, filtramos
    // essas duas listas manualmente pelo mesmo termo digitado.
    const term = searchValue.trim().toLowerCase();
    const displayPages = isGlobalSearchOn
        ? pages.filter((p) => term.length === 0 || p.label.toLowerCase().includes(term))
        : pages;
    const displayOrgs = isGlobalSearchOn
        ? organizations.filter((o) => term.length === 0 || (o.name || '').toLowerCase().includes(term))
        : organizations;

    return (
        <>
            {enabled && <CommandDialog open={open} onOpenChange={setOpen} commandProps={{ shouldFilter: !isGlobalSearchOn }}>
                <CommandInput
                    placeholder={isGlobalSearchOn
                        ? "Buscar página, órgão, processo eletrônico, Consulta, Expediente, Parceria ou Júri... (Esc para fechar)"
                        : "Buscar página ou órgão... (Esc para fechar)"}
                    value={searchValue}
                    onValueChange={setSearchValue}
                />
                <CommandList>
                    <CommandEmpty>Nenhum resultado encontrado.</CommandEmpty>
                    {isGlobalSearchOn && searchValue.trim().length >= 2 && (
                        <CommandGroup heading="Processos eletrônicos, Consultas, Expedientes, Parcerias e Júris">
                            {searching && searchResults.length === 0 && (
                                <CommandItem disabled value="__searching__">
                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                    Buscando em todos os órgãos...
                                </CommandItem>
                            )}
                            {searchResults.map((result) => (
                                <CommandItem
                                    key={`${result.kind}-${result.orgId}-${result.id}`}
                                    value={`${result.number || ''} ${result.subtitle || ''} ${result.orgName || ''}`}
                                    onSelect={() => goToResult(result)}
                                >
                                    {result.kind === 'pe' ? <Gavel className="w-4 h-4 mr-2 shrink-0" aria-label="Processo eletrônico" /> : <FileText className="w-4 h-4 mr-2 shrink-0" />}
                                    <span className="flex-1 min-w-0 truncate">
                                        <span className="font-semibold">{result.number || '(sem número)'}</span>
                                        {result.subtitle && <span className="text-muted-foreground"> — {result.subtitle}</span>}
                                    </span>
                                    <CommandShortcut className="normal-case tracking-normal">{result.orgName}</CommandShortcut>
                                </CommandItem>
                            ))}
                        </CommandGroup>
                    )}
                    {displayPages.length > 0 && (
                        <CommandGroup heading="Navegar">
                            {displayPages.map((page) => {
                                const Icon = page.icon;
                                return (
                                    <CommandItem key={page.key} onSelect={() => goTo(createPageUrl(page.key))}>
                                        <Icon className="w-4 h-4 mr-2" />
                                        {page.label}
                                    </CommandItem>
                                );
                            })}
                        </CommandGroup>
                    )}
                    {displayOrgs.length > 0 && (
                        <CommandGroup heading="Meus Órgãos">
                            {displayOrgs.map((org) => (
                                <CommandItem key={org.id} onSelect={() => goTo(`${createPageUrl('Organization')}?id=${org.id}`)}>
                                    <Building2 className="w-4 h-4 mr-2" />
                                    {org.name}
                                </CommandItem>
                            ))}
                            {displayOrgs.filter((org) => paginaPEVisivel(org)).map((org) => (
                                <CommandItem key={`pe-${org.id}`} onSelect={() => goTo(`${createPageUrl('ProcessoEletronico')}?org=${org.id}`)}>
                                    <Gavel className="w-4 h-4 mr-2" />
                                    Processo Eletrônico · {org.name}
                                </CommandItem>
                            ))}
                        </CommandGroup>
                    )}
                </CommandList>
            </CommandDialog>}

            <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Search className="w-4 h-4" aria-hidden /> Atalhos de teclado
                        </DialogTitle>
                        <DialogDescription>Fora de campos de texto. Valem em qualquer tela, menos onde está dito.</DialogDescription>
                    </DialogHeader>
                    {[
                        ['Em qualquer tela', [
                            ...(enabled ? [['Abrir busca rápida', 'Ctrl/Cmd + K']] : []),
                            ['Ir para o campo de busca da tela', '/'],
                            ['Descer e subir nas linhas da lista', 'J / K'],
                            ['Abrir a linha escolhida', 'Enter'],
                            ['Mostrar estes atalhos', '?'],
                            ['Fechar diálogo ou busca', 'Esc'],
                        ]],
                        ['Num processo eletrônico aberto', [
                            ['Novo documento', 'N'],
                            ['Enviar (tramitar)', 'T'],
                            ['Ir às pendências', 'J'],
                        ]],
                    ].map(([grupo, itens]) => (
                        <section key={grupo} className="space-y-2 text-sm">
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{grupo}</h3>
                            {itens.map(([o, tecla]) => (
                                <div key={o} className="flex items-center justify-between gap-4">
                                    <span className="text-slate-700 dark:text-slate-300">{o}</span>
                                    <kbd className="rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-xs text-slate-700 dark:text-slate-200">{tecla}</kbd>
                                </div>
                            ))}
                        </section>
                    ))}
                </DialogContent>
            </Dialog>
        </>
    );
}
