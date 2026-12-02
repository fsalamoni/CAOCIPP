import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileSpreadsheet, Loader2, TriangleAlert, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { secProcesso } from '@/services/secretariaService';
import { membrosProvisorios } from '@/services/functionsService';
import { parseSpreadsheetSheets } from '@/lib/spreadsheet';
import { ARQUIVAR, LOTE, MAX_OPCAO, brutosDoCampo, colunaDoProcesso, comoEsta, consolidar, distintos, montarCaso, norm, novasOpcoes, opcaoIgual, sugerirFase, sugerirMembro, valorTraduzido } from '@/lib/importarBase';
import { casarColunas } from './ImportarCasos';

const sel = 'h-8 max-w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 text-sm';
const TRADUZIVEIS = ['lista', 'multipla', 'sim_nao'];
const MAX_DISTINTOS = 60;

const Passo = ({ titulo, children }) => (
    <section className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-700 p-3">
        <h3 className="font-semibold text-slate-900 dark:text-white">{titulo}</h3>
        {children}
    </section>
);

/**
 * Importar a base (responsável pelo órgão): um arquivo com várias abas vira um
 * caso por processo judicial. Cada aba diz de que coluna vem o número do processo,
 * cada dado do tipo, a situação e o responsável; as situações viram a fase do caso
 * ou "arquivar"; o que não cabe nos dados vai ao histórico nos autos. O servidor
 * grava em lotes (importarLote) e não repete o que já foi importado.
 */
export default function ImportarBase({ orgId, cfg, estado, onFechar }) {
    const qc = useQueryClient();
    const tipos = (estado.tipos || []).filter((t) => cfg.tipos.includes(t.id) && t.ativo !== false);
    const [tipoId, setTipoId] = useState(tipos[0]?.id || '');
    const tipo = tipos.find((t) => t.id === tipoId);
    const campos = useMemo(() => (tipo?.formulario?.campos || []).filter((c) => c.tipo !== 'registro'), [tipo]);
    const fases = useMemo(() => (estado.ritos || []).find((r) => r.id === tipo?.rito_id)?.fases || [], [estado.ritos, tipo]);
    const unidades = (estado.unidades || []).filter((u) => u.ativa !== false);
    const [unidadeId, setUnidadeId] = useState(tipo?.unidade_inicial || unidades[0]?.id || '');
    const membros = estado.membros || [];

    const [abas, setAbas] = useState(null); // [{ sheetName, columns, rows, usar, processo, mapa, situacao, responsavel }]
    const [lendo, setLendo] = useState(false);
    const [erro, setErro] = useState('');
    const [regras, setRegras] = useState({ situacao: {}, semSituacao: fases[0]?.id || '', traducoes: {}, responsaveis: {} });
    const [andamento, setAndamento] = useState(null); // { feitos, total, criados, repetidos, erros: [] }

    const ler = async (file) => {
        setErro(''); setLendo(true); setAbas(null); setAndamento(null);
        try {
            const lidas = await parseSpreadsheetSheets(file);
            if (!lidas.length) throw new Error('O arquivo não tem abas com dados.');
            const alvos = campos.map((c) => ({ key: c.id, label: c.rotulo }));
            setAbas(lidas.map((a) => {
                const processo = colunaDoProcesso(a);
                // Situação e responsável primeiro: "Situação" não pode virar o dado "Situação da intimação".
                const achar = (re, fora) => a.columns.find((c) => re.test(norm(c.name)) && !fora.includes(c.index))?.index ?? null;
                const fase = achar(/^fase/, [processo]);
                const situacao = achar(/^(situacao|providencia|triagem)/, [processo, fase]);
                const responsavel = achar(/responsavel|membro|promotor/, [processo, situacao, fase]);
                const mapa = processo === null ? {} : casarColunas(alvos, a.columns.filter((c) => ![processo, situacao, responsavel, fase].includes(c.index)));
                if (processo !== null && campos.some((c) => c.id === 'processo_judicial')) mapa.processo_judicial = processo;
                return { ...a, usar: processo !== null, processo, mapa, situacao, responsavel, fase };
            }));
        } catch (e) { setErro(e?.message || 'Não foi possível ler o arquivo'); }
        finally { setLendo(false); }
    };
    const mudaAba = (i, parcial) => setAbas((l) => l.map((a, j) => (j === i ? { ...a, ...parcial } : a)));

    // Vale a data mais recente: as colunas dos campos de data (e as que têm "data" no nome) datam cada linha.
    const camposData = useMemo(() => campos.filter((c) => c.tipo === 'data').map((c) => c.id), [campos]);
    const casos = useMemo(() => (abas ? consolidar(abas.filter((a) => a.usar), camposData) : []), [abas, camposData]);
    // Coluna "Fase no fluxo" (nome de fase ou "Arquivar…") decide o caso; as situações da planilha valem para os demais.
    const pelaFase = useMemo(() => casos.filter((c) => c.fases.some((f) => sugerirFase(fases, f))), [casos, fases]);
    const situacoes = useMemo(() => {
        const decididos = new Set(pelaFase);
        return distintos(casos.filter((c) => !decididos.has(c)), (c) => c.situacoes.map((s) => s.valor)).slice(0, MAX_DISTINTOS);
    }, [casos, pelaFase]);
    const nomes = useMemo(() => distintos(casos, (c) => c.responsaveis).slice(0, MAX_DISTINTOS), [casos]);
    const traduziveis = useMemo(() => campos.filter((c) => TRADUZIVEIS.includes(c.tipo)).map((c) => ({
        campo: c, valores: distintos(casos, brutosDoCampo(c)).slice(0, MAX_DISTINTOS),
    })).filter((x) => x.valores.length), [campos, casos]);

    // Listas: o mesmo nome da lista (só muda maiúscula, acento ou espaço) usa a opção que já existe; o resto
    // entra na lista como está na planilha. Grafias do mesmo nome com espaço partido viram uma opção só,
    // a mais frequente. Nada é trocado por um nome "parecido": os nomes valem em outras ferramentas.
    const canonico = useMemo(() => Object.fromEntries(traduziveis.map(({ campo, valores }) => {
        const m = new Map();
        for (const v of valores) { const k = norm(v.valor).replace(/\s/g, ''); if (!m.has(k)) m.set(k, v.valor); }
        return [campo.id, m];
    })), [traduziveis]);
    const sugestaoLista = (campo, v) => opcaoIgual(campo.opcoes, v) || comoEsta(canonico[campo.id]?.get(norm(v).replace(/\s/g, '')) ?? v);
    const traducaoDe = (campo, v) => regras.traducoes[campo.id]?.[norm(v)] ?? (campo.tipo === 'sim_nao' ? valorTraduzido(campo, v) || '' : sugestaoLista(campo, v));
    const exatamenteComoEsta = (campo, valores) => setRegras((r) => ({ ...r, traducoes: { ...r.traducoes, [campo.id]: Object.fromEntries(valores.map((v) => [norm(v.valor), comoEsta(v.valor)])) } }));
    const membroDe = (v) => regras.responsaveis[norm(v)] ?? sugerirMembro(membros, v);
    const faseDe = (v) => regras.situacao[norm(v)] ?? sugerirFase(fases, v);
    const regrasFinais = () => ({
        ...regras,
        fases,
        situacao: Object.fromEntries(situacoes.map((s) => [norm(s.valor), faseDe(s.valor)])),
        traducoes: Object.fromEntries(traduziveis.map(({ campo, valores }) => [campo.id, Object.fromEntries(valores.map((v) => [norm(v.valor), traducaoDe(campo, v.valor)]))])),
        responsaveis: Object.fromEntries(nomes.map((v) => [norm(v.valor), membroDe(v.valor)]).filter(([, u]) => u)),
    });
    const prontos = useMemo(() => (andamento ? [] : casos.map((c) => montarCaso(c, campos, regrasFinais()))),
        [casos, campos, regras, traduziveis, canonico, nomes, situacoes, fases, andamento]);
    // Valores escolhidos que ainda não estão nas listas do tipo: entram nelas antes de importar.
    const novas = useMemo(() => novasOpcoes(campos, regrasFinais().traducoes),
        [campos, regras, traduziveis, canonico]);
    const resumo = useMemo(() => {
        const porFase = new Map();
        for (const c of prontos) { const k = c.arquivado ? 'Arquivados' : fases.find((f) => f.id === c.fase_id)?.nome || fases[0]?.nome || '?'; porFase.set(k, (porFase.get(k) || 0) + 1); }
        return [...porFase.entries()];
    }, [prontos, fases]);

    const importar = async () => {
        const total = prontos.length;
        const st = { feitos: 0, total, criados: 0, repetidos: 0, erros: [] };
        setAndamento({ ...st });
        if (Object.keys(novas).length) {
            try {
                await secProcesso(orgId, 'ampliarListas', { tipo_id: tipoId, opcoes: novas });
                await qc.invalidateQueries({ queryKey: ['sec-estado', orgId] });
            } catch (e) {
                setAndamento({ ...st, parou: true, erros: [`Listas do tipo: ${e?.message || 'erro'}. Nada foi importado.`] });
                return;
            }
        }
        for (let i = 0; i < total; i += LOTE) {
            const lote = prontos.slice(i, i + LOTE);
            try {
                const r = await secProcesso(orgId, 'importarLote', { tipo_id: tipoId, unidade_id: unidadeId, casos: lote });
                st.criados += r.criados; st.repetidos += r.repetidos;
            } catch (e) {
                st.erros.push(`Casos ${i + 1} a ${i + lote.length}: ${e?.message || 'erro'}`);
                // Erro de configuração (numeração, tipo, permissão) vale para todos: para aqui.
                if (['failed-precondition', 'permission-denied', 'invalid-argument'].some((k) => String(e?.code || '').endsWith(k))) { st.feitos = i + lote.length; setAndamento({ ...st, parou: true }); break; }
            }
            st.feitos = i + lote.length;
            setAndamento({ ...st });
        }
        qc.invalidateQueries({ queryKey: ['sec-processos', orgId] });
    };

    // Nomes sem membro viram membros provisórios, lotados nas unidades do rito (e na dos casos),
    // para valerem como responsáveis; depois a gestão os torna definitivos em Membros.
    const semMembro = nomes.filter((v) => !membroDe(v.valor));
    const [criandoProv, setCriandoProv] = useState(false);
    const criarProvisorios = async () => {
        setCriandoProv(true); setErro('');
        try {
            const limpo = (v) => v.replace(/^dra?\.?\s+/i, '').trim();
            const unidadesRito = [...new Set([unidadeId, ...fases.map((f) => f.unidade_id)].filter((id) => unidades.some((u) => u.id === id)))];
            const r = await membrosProvisorios({ organizationId: orgId, action: 'criar', nomes: semMembro.map((v) => limpo(v.valor)), unidade_ids: unidadesRito });
            const porNome = new Map(r.membros.map((m) => [norm(m.nome), m.uid]));
            setRegras((rg) => ({ ...rg, responsaveis: { ...rg.responsaveis, ...Object.fromEntries(semMembro.map((v) => [norm(v.valor), porNome.get(norm(limpo(v.valor))) || ''])) } }));
            await qc.invalidateQueries({ queryKey: ['sec-estado', orgId] });
        } catch (e) { setErro(e?.message || 'Não foi possível criar os provisórios'); }
        finally { setCriandoProv(false); }
    };

    const rodando = andamento && andamento.feitos < andamento.total && !andamento.parou;
    const fim = andamento && !rodando;
    const opcoesFase = (
        <>
            <option value="">Sem regra</option>
            {fases.map((f) => <option key={f.id} value={f.id}>Fase: {f.nome}</option>)}
            <option value={ARQUIVAR}>Arquivar (finalizado)</option>
        </>
    );

    return (
        <Dialog open onOpenChange={(v) => { if (!v && !rodando) onFechar(); }}>
            <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Importar a base</DialogTitle>
                    <DialogDescription>
                        Um arquivo com várias abas vira um caso por processo judicial, direto na fase em que está ou arquivado. Toda linha das abas
                        entra no histórico do caso. Importar o mesmo arquivo de novo não duplica: o processo que já está na base fica de fora.
                    </DialogDescription>
                </DialogHeader>

                {!andamento && (
                    <div className="space-y-3">
                        <div className="flex flex-wrap items-end gap-3">
                            {tipos.length > 1 && (
                                <label className="text-sm space-y-1"><span className="block font-medium">Tipo de processo</span>
                                    <select className={sel} value={tipoId} onChange={(e) => { setTipoId(e.target.value); setAbas(null); }}>{tipos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</select>
                                </label>
                            )}
                            <label className="text-sm space-y-1"><span className="block font-medium">Unidade dos casos</span>
                                <select className={sel} value={unidadeId} onChange={(e) => setUnidadeId(e.target.value)}>{unidades.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select>
                                <span className="block text-xs text-slate-600 dark:text-slate-400">Fase que tem unidade própria no rito leva o caso para ela.</span>
                            </label>
                            <label className="text-sm space-y-1"><span className="block font-medium">Arquivo (Excel ou ODS)</span>
                                <input type="file" accept=".xlsx,.xls,.ods" onChange={(e) => e.target.files?.[0] && ler(e.target.files[0])} className="block text-sm" />
                            </label>
                            {lendo && <span role="status" className="flex items-center gap-2 text-sm"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Lendo as abas…</span>}
                        </div>
                        {erro && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{erro}</p>}

                        {abas && (
                            <Passo titulo="1. Abas e colunas">
                                <p className="text-sm text-slate-600 dark:text-slate-300">Marque as abas que entram. Quando o mesmo processo aparece mais de uma vez, vale a linha de <strong>data mais recente</strong> (pelas colunas de data), seja qual for a aba; as linhas mais antigas ficam no histórico do caso, em ordem cronológica.</p>
                                <ul className="space-y-2">
                                    {abas.map((a, i) => (
                                        <li key={a.sheetName} className="rounded-md border border-slate-200 dark:border-slate-700 p-2 space-y-2">
                                            <label className="flex items-center gap-2 text-sm font-medium">
                                                <input type="checkbox" checked={a.usar} onChange={() => mudaAba(i, { usar: !a.usar })} />
                                                {a.sheetName} <span className="font-normal text-slate-600 dark:text-slate-400">({a.rows.length} linhas)</span>
                                            </label>
                                            {a.usar && (
                                                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 text-sm">
                                                    {[['processo', 'Número do processo (obrigatório)'], ['situacao', 'Situação (vira fase ou arquivo)'], ['fase', 'Fase no fluxo (já decidida, opcional)'], ['responsavel', 'Responsável (membro)']].map(([k, rot]) => (
                                                        <label key={k} className="space-y-0.5"><span className="block text-xs font-medium">{rot}</span>
                                                            <select className={sel} value={a[k] ?? ''} onChange={(e) => mudaAba(i, { [k]: e.target.value === '' ? null : Number(e.target.value) })}>
                                                                <option value="">Nenhuma</option>
                                                                {a.columns.map((c) => <option key={c.index} value={c.index}>{c.letter}: {c.name}</option>)}
                                                            </select>
                                                        </label>
                                                    ))}
                                                    {campos.map((c) => (
                                                        <label key={c.id} className="space-y-0.5"><span className="block text-xs">{c.rotulo}</span>
                                                            <select className={sel} value={a.mapa[c.id] ?? ''} onChange={(e) => mudaAba(i, { mapa: { ...a.mapa, [c.id]: e.target.value === '' ? undefined : Number(e.target.value) } })}>
                                                                <option value="">Não vem desta aba</option>
                                                                {a.columns.map((col) => <option key={col.index} value={col.index}>{col.letter}: {col.name}</option>)}
                                                            </select>
                                                        </label>
                                                    ))}
                                                </div>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                                <p className="text-sm font-medium" role="status">{casos.length} processos distintos nas abas marcadas.</p>
                            </Passo>
                        )}

                        {casos.length > 0 && (
                            <Passo titulo="2. Situação: fase ou arquivo">
                                <p className="text-sm text-slate-600 dark:text-slate-300">
                                    A situação de cada linha entra no histórico do caso exatamente como está na planilha; aqui se escolhe só a fase.
                                    {pelaFase.length > 0 && <> <strong>{pelaFase.length} casos</strong> já vêm com a fase pela coluna "Fase no fluxo"; as regras abaixo valem para os outros {casos.length - pelaFase.length}.</>}
                                </p>
                                <div className="grid gap-1.5 sm:grid-cols-2 text-sm">
                                    {situacoes.map((s) => (
                                        <label key={norm(s.valor)} className="flex items-center justify-between gap-2">
                                            <span className="truncate" title={s.valor}>{s.valor} <span className="text-slate-500">({s.n})</span></span>
                                            <select className={sel} value={faseDe(s.valor)} onChange={(e) => setRegras((r) => ({ ...r, situacao: { ...r.situacao, [norm(s.valor)]: e.target.value } }))}>{opcoesFase}</select>
                                        </label>
                                    ))}
                                </div>
                                <label className="flex flex-wrap items-center gap-2 text-sm font-medium">Caso sem situação com regra:
                                    <select className={sel} value={regras.semSituacao} onChange={(e) => setRegras((r) => ({ ...r, semSituacao: e.target.value }))}>{opcoesFase}</select>
                                </label>
                            </Passo>
                        )}

                        {traduziveis.map(({ campo, valores }) => (
                            <Passo key={campo.id} titulo={`3. ${campo.rotulo}: valores da planilha`}>
                                {campo.tipo !== 'sim_nao' && (
                                    <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                                        <span>
                                            O mesmo nome da lista (só muda maiúscula, acento ou espaço) usa a opção que já existe. Os demais entram na lista como estão na planilha.
                                            {novas[campo.id] && <> <strong>{novas[campo.id].length} {novas[campo.id].length === 1 ? 'valor novo entra' : 'valores novos entram'} na lista</strong> ao importar.</>}
                                        </span>
                                        <Button type="button" size="sm" variant="outline" onClick={() => exatamenteComoEsta(campo, valores)}>Usar todos exatamente como na planilha</Button>
                                    </div>
                                )}
                                <div className="grid gap-1.5 sm:grid-cols-2 text-sm">
                                    {valores.map((v) => {
                                        const valor = traducaoDe(campo, v.valor);
                                        const proprio = campo.tipo !== 'sim_nao' ? comoEsta(v.valor) : '';
                                        const novo = valor && campo.tipo !== 'sim_nao' && !(campo.opcoes || []).includes(valor);
                                        const ops = campo.tipo === 'sim_nao' ? [['sim', 'Sim'], ['nao', 'Não']]
                                            : [...new Set([...(proprio ? [proprio] : []), ...(novo ? [valor] : []), ...(campo.opcoes || [])])]
                                                .map((o) => [o, (campo.opcoes || []).includes(o) ? o : `Incluir na lista: ${o}`]);
                                        return (
                                            <label key={norm(v.valor)} className="flex items-center justify-between gap-2">
                                                <span className="truncate" title={v.valor}>
                                                    {v.valor} <span className="text-slate-500">({v.n})</span>
                                                    {novo && <span className="ml-1 rounded bg-amber-100 dark:bg-amber-900/40 px-1 text-xs text-amber-900 dark:text-amber-200">novo</span>}
                                                    {campo.tipo !== 'sim_nao' && !proprio && <span className="block text-xs text-amber-800 dark:text-amber-200">Mais de {MAX_OPCAO} caracteres: fica no histórico.</span>}
                                                </span>
                                                <select className={sel} value={valor} onChange={(e) => setRegras((r) => ({ ...r, traducoes: { ...r.traducoes, [campo.id]: { ...(r.traducoes[campo.id] || {}), [norm(v.valor)]: e.target.value } } }))}>
                                                    <option value="">Não usar (vai ao histórico)</option>
                                                    {ops.map(([val, rot]) => <option key={val} value={val}>{rot}</option>)}
                                                </select>
                                            </label>
                                        );
                                    })}
                                </div>
                            </Passo>
                        ))}

                        {nomes.length > 0 && (
                            <Passo titulo="4. Responsáveis">
                                <p className="text-sm text-slate-600 dark:text-slate-300">Só vale quem está lotado na unidade do caso; os demais nomes ficam no histórico.</p>
                                {semMembro.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-2 text-sm">
                                        <Button type="button" size="sm" variant="outline" className="gap-2" onClick={criarProvisorios} disabled={criandoProv || !unidadeId}>
                                            {criandoProv ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <UserPlus className="w-4 h-4" aria-hidden />}
                                            Incluir {semMembro.length} {semMembro.length === 1 ? 'nome' : 'nomes'} sem membro como provisórios
                                        </Button>
                                        <span className="text-slate-600 dark:text-slate-300">Ficam lotados nas unidades do rito; em Membros, viram definitivos com o e-mail.</span>
                                    </div>
                                )}
                                <div className="grid gap-1.5 sm:grid-cols-2 text-sm">
                                    {nomes.map((v) => (
                                        <label key={norm(v.valor)} className="flex items-center justify-between gap-2">
                                            <span className="truncate">{v.valor} <span className="text-slate-500">({v.n})</span></span>
                                            <select className={sel} value={membroDe(v.valor)} onChange={(e) => setRegras((r) => ({ ...r, responsaveis: { ...r.responsaveis, [norm(v.valor)]: e.target.value } }))}>
                                                <option value="">Ninguém</option>
                                                {membros.map((m) => <option key={m.uid} value={m.uid}>{m.nome}{m.provisorio ? ' (provisório)' : ''}</option>)}
                                            </select>
                                        </label>
                                    ))}
                                </div>
                            </Passo>
                        )}

                        {prontos.length > 0 && (
                            <p className="text-sm" role="status">
                                <strong>{prontos.length} casos</strong>: {resumo.map(([k, n]) => `${k} ${n}`).join(' · ')}. Enviados em lotes de {LOTE}.
                            </p>
                        )}
                    </div>
                )}

                {andamento && (
                    <div className="space-y-2" role="status" aria-live="polite">
                        <div className="h-2 rounded bg-slate-200 dark:bg-slate-700 overflow-hidden"><div className="h-full bg-indigo-600" style={{ width: `${Math.round((andamento.feitos / Math.max(andamento.total, 1)) * 100)}%` }} /></div>
                        <p className="text-sm flex items-center gap-2">
                            {rodando ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : andamento.erros.length ? <TriangleAlert className="w-4 h-4 text-amber-600" aria-hidden /> : <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden />}
                            {andamento.feitos} de {andamento.total} conferidos: {andamento.criados} importados, {andamento.repetidos} já estavam na base.
                        </p>
                        {andamento.erros.map((e) => <p key={e} className="text-sm text-red-700 dark:text-red-300">{e}</p>)}
                        {fim && andamento.erros.length > 0 && <p className="text-sm">Corrija o que o aviso diz e importe o mesmo arquivo de novo: o que já entrou não se repete.</p>}
                    </div>
                )}

                <DialogFooter>
                    <Button variant="outline" onClick={onFechar} disabled={rodando}>{fim ? 'Fechar' : 'Cancelar'}</Button>
                    {!andamento && (
                        <Button className="gap-2" onClick={importar} disabled={!prontos.length || !unidadeId || !tipoId}>
                            <FileSpreadsheet className="w-4 h-4" aria-hidden /> Importar {prontos.length || ''} casos
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
