import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileSpreadsheet, Loader2, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { secProcesso } from '@/services/secretariaService';
import { autoMatchColumns, normalizeHeader, parseDateCell, parseNumberCell, parseSpreadsheetFile } from '@/lib/spreadsheet';
import { campoDoCaso, dataBr } from '@/lib/fluxoRecursal';

const MAX_LINHAS = 500;
const SIM = ['sim', 's', 'true', 'verdadeiro', 'yes', 'x', '1'];
const NAO = ['nao', 'n', 'false', 'falso', 'no', '0'];

/** Valor da célula no formato que o campo do tipo aceita; '' quando não dá para converter (e o aviso). */
export function valorDoCampo(campo, cru) {
    if (cru === null || cru === undefined || String(cru).trim() === '') return { valor: '' };
    const s = String(cru).trim();
    switch (campo.tipo) {
        case 'data': { const d = parseDateCell(cru); return d ? { valor: d } : { valor: '', aviso: `"${campo.rotulo}": data não reconhecida (${s})` }; }
        case 'numero': { const n = parseNumberCell(cru); return n === null ? { valor: '', aviso: `"${campo.rotulo}": não é número (${s})` } : { valor: n }; }
        case 'sim_nao': {
            const n = normalizeHeader(s);
            if (SIM.includes(n)) return { valor: 'sim' };
            if (NAO.includes(n)) return { valor: 'nao' };
            return { valor: '', aviso: `"${campo.rotulo}": responda sim ou não (${s})` };
        }
        case 'lista': {
            const o = (campo.opcoes || []).find((x) => normalizeHeader(x) === normalizeHeader(s));
            return o ? { valor: o } : { valor: '', aviso: `"${campo.rotulo}": "${s}" não é uma das opções` };
        }
        case 'multipla': {
            const partes = s.split(/[;,|]/).map((p) => p.trim()).filter(Boolean);
            const ok = partes.map((p) => (campo.opcoes || []).find((x) => normalizeHeader(x) === normalizeHeader(p))).filter(Boolean);
            return { valor: ok, ...(ok.length < partes.length ? { aviso: `"${campo.rotulo}": opções não reconhecidas foram deixadas de fora` } : {}) };
        }
        default: return { valor: s };
    }
}

/**
 * De qual coluna vem cada dado: o nome igual primeiro; depois, para o que
 * sobrar, um nome que contém o outro ("Processo" casa com "Processo judicial
 * (número)", "Prazo fatal" com "Prazo fatal (SGR)"), sem usar a mesma coluna duas vezes.
 */
export function casarColunas(alvos, colunas) {
    const mapa = autoMatchColumns(alvos, colunas);
    const usadas = new Set(Object.values(mapa));
    const sem = (s) => normalizeHeader(String(s).replace(/\(.*?\)/g, ''));
    for (const a of alvos) {
        if (mapa[a.key] !== undefined) continue;
        const r = sem(a.label);
        const c = colunas.find((x) => !usadas.has(x.index) && sem(x.name).length >= 4 && (r.startsWith(sem(x.name)) || sem(x.name).startsWith(r)));
        if (c) { mapa[a.key] = c.index; usadas.add(c.index); }
    }
    return mapa;
}

/** Chave que identifica o mesmo caso: processo judicial + data de envio (só os dígitos do processo). */
export const chaveCaso = (proc, envio) => (proc ? `${String(proc).replace(/\D/g, '')}|${envio || ''}` : '');

/**
 * Importar casos de uma planilha (Excel, CSV, ODS): cada linha vira um caso do
 * Fluxo Recursal, autuado pelo servidor como qualquer processo (mesmas regras,
 * número e timeline). Casos que já existem (mesmo processo judicial e data de
 * envio) ficam de fora. Todos entram na primeira etapa do rito.
 */
export default function ImportarCasos({ orgId, cfg, estado, casos, onFechar }) {
    const qc = useQueryClient();
    const tipos = (estado.tipos || []).filter((t) => cfg.tipos.includes(t.id) && t.ativo !== false);
    const [tipoId, setTipoId] = useState(tipos[0]?.id || '');
    const tipo = tipos.find((t) => t.id === tipoId);
    const campos = useMemo(() => (tipo?.formulario?.campos || []).filter((c) => c.tipo !== 'registro'), [tipo]);
    const unidades = (estado.unidades || []).filter((u) => estado.minhasUnidades.includes(u.id) && u.ativa !== false);
    const [unidadeId, setUnidadeId] = useState(() => (tipo?.unidade_inicial && estado.minhasUnidades.includes(tipo.unidade_inicial) ? tipo.unidade_inicial : unidades[0]?.id || ''));
    const [planilha, setPlanilha] = useState(null);
    const [mapa, setMapa] = useState({});
    const [erro, setErro] = useState('');
    const [lendo, setLendo] = useState(false);
    const [andamento, setAndamento] = useState(null); // { feitos, total, erros: [{linha, msg}], criados }

    const alvos = useMemo(() => [{ key: 'assunto', label: tipo?.formulario?.rotulos?.assunto || 'Resumo do caso' }, ...campos.map((c) => ({ key: c.id, label: c.rotulo }))], [campos, tipo]);

    const ler = async (file) => {
        setErro(''); setLendo(true);
        try {
            const p = await parseSpreadsheetFile(file);
            if (p.rows.length > MAX_LINHAS) throw new Error(`A planilha tem ${p.rows.length} linhas. Importe até ${MAX_LINHAS} por vez.`);
            setPlanilha(p);
            setMapa(casarColunas(alvos, p.columns));
        } catch (e) { setErro(e.message || 'Não foi possível ler a planilha.'); setPlanilha(null); } finally { setLendo(false); }
    };

    // Linhas prontas para autuar, com avisos e a marca de repetido.
    const linhas = useMemo(() => {
        if (!planilha) return [];
        const existentes = new Set(casos.map((c) => chaveCaso(campoDoCaso(c, 'processo_judicial')?.valor, campoDoCaso(c, 'data_envio')?.valor)).filter(Boolean));
        const vistas = new Set();
        return planilha.rows.map((row, i) => {
            const valores = {}; const avisos = [];
            for (const c of campos) {
                if (mapa[c.id] === undefined || mapa[c.id] === '') continue;
                const r = valorDoCampo(c, row[mapa[c.id]]);
                if (r.aviso) avisos.push(r.aviso);
                if (r.valor !== '' && !(Array.isArray(r.valor) && !r.valor.length)) valores[c.id] = r.valor;
            }
            const faltam = campos.filter((c) => c.obrigatorio && !c.exigir_em?.length && !c.condicao && valores[c.id] === undefined).map((c) => c.rotulo);
            const assunto = mapa.assunto !== undefined && mapa.assunto !== '' ? String(row[mapa.assunto] ?? '').trim().slice(0, 300) : '';
            const k = chaveCaso(valores.processo_judicial, valores.data_envio);
            const repetido = k && (existentes.has(k) || vistas.has(k));
            if (k) vistas.add(k);
            return { n: i + 2, valores, assunto, avisos, faltam, repetido };
        });
    }, [planilha, mapa, campos, casos]);
    const validas = linhas.filter((l) => !l.repetido && !l.faltam.length);

    const importar = async () => {
        const st = { feitos: 0, total: validas.length, erros: [], criados: 0 };
        setAndamento({ ...st });
        for (const l of validas) {
            try {
                await secProcesso(orgId, 'autuar', { tipo_id: tipoId, unidade_id: unidadeId, assunto: l.assunto, campos: l.valores });
                st.criados += 1;
            } catch (e) { st.erros.push({ linha: l.n, msg: e.message || 'Erro' }); }
            st.feitos += 1;
            setAndamento({ ...st, erros: [...st.erros] });
        }
        qc.invalidateQueries({ queryKey: ['sec-processos', orgId] });
    };
    const rodando = andamento && andamento.feitos < andamento.total;

    return (
        <Dialog open onOpenChange={(o) => !o && !rodando && onFechar()}>
            <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Importar casos de planilha</DialogTitle>
                    <DialogDescription>
                        Cada linha vira um caso, com número, timeline e documentos como qualquer processo. Os casos entram na primeira etapa do rito.
                        Linhas com o mesmo processo judicial e a mesma data de envio de um caso que já existe ficam de fora.
                    </DialogDescription>
                </DialogHeader>
                {!tipos.length ? <p className="text-sm">Nenhum tipo de processo ativo no Fluxo Recursal. Ajuste em Configurar.</p> : andamento ? (
                    <div className="space-y-3" role="status" aria-live="polite">
                        <p className="flex items-center gap-2 text-sm">
                            {rodando ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden />}
                            {rodando ? `Importando ${andamento.feitos + 1} de ${andamento.total}…` : `${andamento.criados} caso(s) criado(s).`}
                        </p>
                        {andamento.erros.length > 0 && (
                            <div className="rounded-md border border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40 p-3 text-sm">
                                <p className="font-medium text-red-800 dark:text-red-200 mb-1">{andamento.erros.length} linha(s) não entraram:</p>
                                <ul className="list-disc pl-5 text-red-800 dark:text-red-200">{andamento.erros.map((e) => <li key={e.linha}>Linha {e.linha}: {e.msg}</li>)}</ul>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="space-y-4">
                        <div className="grid gap-3 sm:grid-cols-2">
                            {tipos.length > 1 && (
                                <label className="text-sm">Tipo de processo
                                    <select className="mt-1 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1.5" value={tipoId} onChange={(e) => { setTipoId(e.target.value); setPlanilha(null); }}>
                                        {tipos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                                    </select>
                                </label>
                            )}
                            <label className="text-sm">Unidade que autua
                                <select className="mt-1 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1.5" value={unidadeId} onChange={(e) => setUnidadeId(e.target.value)}>
                                    {unidades.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
                                </select>
                            </label>
                        </div>
                        {!unidades.length && <p className="text-sm text-red-700 dark:text-red-300">Você não está lotado em nenhuma unidade ativa. Peça a lotação ao administrador.</p>}
                        <label className="flex items-center gap-2 text-sm">
                            <FileSpreadsheet className="w-4 h-4" aria-hidden />
                            <span>Planilha (Excel, CSV ou ODS):</span>
                            <input type="file" accept=".xlsx,.xls,.csv,.ods" onChange={(e) => e.target.files?.[0] && ler(e.target.files[0])} />
                        </label>
                        {lendo && <p className="text-sm flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Lendo…</p>}
                        {erro && <p className="text-sm text-red-700 dark:text-red-300" role="alert">{erro}</p>}
                        {planilha && (
                            <>
                                <fieldset className="space-y-1">
                                    <legend className="text-sm font-medium mb-1">De qual coluna vem cada dado</legend>
                                    <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                                        {alvos.map((a) => (
                                            <label key={a.key} className="flex items-center justify-between gap-2 text-sm">
                                                <span className="truncate">{a.label}{campos.find((c) => c.id === a.key)?.obrigatorio ? ' *' : ''}</span>
                                                <select className="w-48 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-1.5 py-1" value={mapa[a.key] ?? ''}
                                                    onChange={(e) => setMapa((m) => ({ ...m, [a.key]: e.target.value === '' ? '' : Number(e.target.value) }))}>
                                                    <option value="">Não importar</option>
                                                    {planilha.columns.map((c) => <option key={c.index} value={c.index}>{c.letter}: {c.name}</option>)}
                                                </select>
                                            </label>
                                        ))}
                                    </div>
                                </fieldset>
                                <div className="text-sm">
                                    <p><strong>{validas.length}</strong> de {linhas.length} linha(s) prontas. {linhas.filter((l) => l.repetido).length} repetida(s), {linhas.filter((l) => !l.repetido && l.faltam.length).length} sem dado obrigatório.</p>
                                    <ul className="mt-2 max-h-56 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-700 rounded-md border border-slate-200 dark:border-slate-700">
                                        {linhas.slice(0, 200).map((l) => (
                                            <li key={l.n} className="px-2 py-1.5 flex gap-2">
                                                <span className="font-mono text-xs w-10 shrink-0">L{l.n}</span>
                                                <span className="flex-1 min-w-0">
                                                    <span className="truncate block">{l.valores.processo_judicial || l.assunto || '(sem identificação)'}{l.valores.data_envio ? ` · ${dataBr(l.valores.data_envio)}` : ''}</span>
                                                    {l.repetido && <span className="text-xs text-slate-600 dark:text-slate-300">Já existe: fica de fora.</span>}
                                                    {!l.repetido && l.faltam.length > 0 && <span className="text-xs text-red-700 dark:text-red-300">Falta: {l.faltam.join(', ')}</span>}
                                                    {l.avisos.map((a) => <span key={a} className="flex items-center gap-1 text-xs text-amber-800 dark:text-amber-200"><TriangleAlert className="w-3 h-3" aria-hidden />{a}</span>)}
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            </>
                        )}
                    </div>
                )}
                <DialogFooter>
                    <Button variant="outline" onClick={onFechar} disabled={rodando}>{andamento && !rodando ? 'Fechar' : 'Cancelar'}</Button>
                    {!andamento && <Button onClick={importar} disabled={!validas.length || !unidadeId}>Importar {validas.length || ''} caso(s)</Button>}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
