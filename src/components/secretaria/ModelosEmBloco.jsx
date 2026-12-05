import React, { useRef, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, Files, FileUp, Loader2, Save, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { arquivoParaBase64, secConfig } from '@/services/secretariaService';
import { chaveCampo } from '@/lib/camposProcesso';
import { MAX_DOCS, MIN_DOCS, modeloDeDocumentos, renomearCampos } from '@/lib/modeloDeDocumentos';

const MAX_MB = 5;
export const MAX_ARQUIVOS = 20;
const MIME_POR_EXT = {
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pdf: 'application/pdf',
    html: 'text/html', htm: 'text/html', txt: 'text/plain',
};
const semExt = (n) => n.replace(/\.[a-z0-9]{2,5}$/i, '');

/**
 * Modelos em bloco (docs/PROCESSO_ELETRONICO.md, "Modelos em bloco"), sem IA:
 * - "Um modelo por arquivo": cada arquivo é lido como na importação de um só e vira um modelo editável.
 * - "Um modelo do que os arquivos têm em comum": de 2 a 10 documentos parecidos; o que muda vira campo.
 * Usa as mesmas ações de sempre (`importarModelo` para ler, `salvarModelo` para gravar), com as mesmas permissões.
 */
export default function ModelosEmBloco({ aberto, orgId, unidadeId, orgaoId = null, onEditar, onSalvo, onFechar }) {
    const entrada = useRef(null);
    const [itens, setItens] = useState([]); // { arquivo, nome, estado: 'lendo'|'ok'|'erro', proposta, erro, salvo }
    const [ocupado, setOcupado] = useState('');
    const [modo, setModo] = useState('cada');
    const [comum, setComum] = useState(null); // { conteudo, campos, blocos, comuns, erro }
    const [nomes, setNomes] = useState({});
    const [nomeModelo, setNomeModelo] = useState('');

    const fechar = () => { if (ocupado) return; setItens([]); setComum(null); setNomes({}); setNomeModelo(''); setModo('cada'); onFechar(); };
    const lidos = itens.filter((x) => x.estado === 'ok');
    const pendentes = lidos.filter((x) => !x.salvo);

    const escolher = async (files) => {
        const lista = [...(files || [])];
        if (!lista.length) return;
        if (lista.length > MAX_ARQUIVOS) { toast.error(`Até ${MAX_ARQUIVOS} arquivos por vez.`); return; }
        setComum(null); setNomes({});
        const novos = lista.map((file) => ({ arquivo: file, nome: semExt(file.name), estado: 'lendo' }));
        setItens(novos);
        // Um por vez: cada leitura é uma chamada ao servidor, a mesma da importação de um arquivo.
        for (let i = 0; i < novos.length; i++) {
            const file = novos[i].arquivo;
            setOcupado(`Lendo ${file.name} (${i + 1} de ${novos.length})…`);
            let fim;
            try {
                const mime = MIME_POR_EXT[file.name.split('.').pop().toLowerCase()];
                if (!mime) throw new Error('Tipo não aceito: use Word (.docx), PDF, HTML ou TXT.');
                if (file.size > MAX_MB * 1024 * 1024) throw new Error(`Arquivo acima de ${MAX_MB} MB.`);
                const proposta = await secConfig(orgId, 'importarModelo', { unidade_id: unidadeId || null, arquivo: { base64: await arquivoParaBase64(file), mime, nome: file.name } });
                fim = { estado: 'ok', proposta };
            } catch (e) { fim = { estado: 'erro', erro: e?.message || 'Não foi possível ler o arquivo' }; }
            novos[i] = { ...novos[i], ...fim };
            setItens([...novos]);
        }
        setOcupado('');
    };

    const criarTodos = async () => {
        const copia = [...itens];
        let feitos = 0;
        for (let i = 0; i < copia.length; i++) {
            const x = copia[i];
            if (x.estado !== 'ok' || x.salvo || !x.nome.trim()) continue;
            setOcupado(`Criando o modelo "${x.nome}"…`);
            try {
                await secConfig(orgId, 'salvarModelo', { modelo: { nome: x.nome.trim().slice(0, 120), tipo_documento: '', descricao: `Importado de ${x.arquivo.name}`.slice(0, 500), ativo: true, conteudo: x.proposta.conteudo, unidade_id: unidadeId || null, orgao_id: orgaoId } });
                copia[i] = { ...x, salvo: true }; feitos++;
            } catch (e) { copia[i] = { ...x, erroSalvar: e?.message || 'Não foi possível salvar' }; }
            setItens([...copia]);
        }
        setOcupado('');
        if (feitos) { toast.success(`${feitos} ${feitos === 1 ? 'modelo criado' : 'modelos criados'}`); onSalvo(); }
    };

    const comparar = () => {
        try {
            const r = modeloDeDocumentos(lidos.slice(0, MAX_DOCS).map((x) => x.proposta.conteudo));
            setComum(r); setNomes({});
            setNomeModelo((n) => n || lidos[0].nome);
        } catch (e) { setComum({ erro: e?.message || 'Não foi possível comparar' }); }
    };
    const escolherModo = (m) => { setModo(m); if (m === 'comum' && !comum && lidos.length >= MIN_DOCS) comparar(); };
    const chaves = Object.fromEntries(Object.entries(nomes).map(([k, v]) => [k, chaveCampo(v)]).filter(([, v]) => v));
    const revisar = () => {
        onEditar({
            nome: nomeModelo.trim().slice(0, 120), tipo_documento: '', descricao: `Criado de ${Math.min(lidos.length, MAX_DOCS)} documentos parecidos`, ativo: true,
            conteudo: renomearCampos(comum.conteudo, chaves), unidade_id: unidadeId || null, orgao_id: orgaoId,
        });
        fechar();
    };

    return (
        <Dialog open={aberto} onOpenChange={(o) => !o && fechar()}>
            <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto w-[calc(100vw-1rem)] sm:w-full" data-modelos-bloco>
                <DialogHeader>
                    <DialogTitle>Importar vários arquivos</DialogTitle>
                    <DialogDescription>
                        Envie até {MAX_ARQUIVOS} arquivos (Word .docx, PDF, HTML ou TXT, até {MAX_MB} MB cada). Cada um pode virar um modelo, ou documentos parecidos podem virar um modelo só, com campos no lugar do que muda de um para o outro. Sem IA.
                    </DialogDescription>
                </DialogHeader>

                <input ref={entrada} id="bloco-arquivos" type="file" multiple accept=".docx,.pdf,.html,.htm,.txt" className="sr-only" onChange={(e) => { escolher(e.target.files); e.target.value = ''; }} />
                <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Button type="button" variant="outline" className="gap-2" disabled={!!ocupado} onClick={() => entrada.current?.click()}><FileUp className="w-4 h-4" aria-hidden /> {itens.length ? 'Trocar os arquivos' : 'Escolher os arquivos'}</Button>
                    {ocupado && <span role="status" aria-live="polite" className="flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> {ocupado}</span>}
                </div>

                {itens.length > 0 && (
                    <div className="space-y-4 text-sm">
                        <fieldset className="grid gap-2 sm:grid-cols-2">
                            <legend className="sr-only">O que fazer com os arquivos</legend>
                            {[['cada', Files, 'Um modelo por arquivo', 'Cada arquivo vira um modelo editável, com o nome que você conferir.'],
                                ['comum', Wand2, 'Um modelo do que eles têm em comum', `De ${MIN_DOCS} a ${MAX_DOCS} documentos do mesmo tipo: o texto igual fica, o que muda vira campo.`]].map(([id, Icone, titulo, texto]) => (
                                <label key={id} className={`flex items-start gap-2 rounded-md border p-3 cursor-pointer ${modo === id ? 'border-indigo-400 bg-indigo-50/60 dark:bg-indigo-950/40' : 'border-slate-200 dark:border-slate-700'}`}>
                                    <input type="radio" name="bloco-modo" value={id} className="mt-1" checked={modo === id} disabled={!!ocupado} onChange={() => escolherModo(id)} />
                                    <span><span className="flex items-center gap-1 font-medium"><Icone className="w-4 h-4" aria-hidden /> {titulo}</span>
                                        <span className="block text-slate-600 dark:text-slate-400">{texto}</span></span>
                                </label>
                            ))}
                        </fieldset>

                        {modo === 'cada' && (
                            <ul className="space-y-2" data-bloco-lista>
                                {itens.map((x, i) => (
                                    <li key={i} className="rounded-md border border-slate-200 dark:border-slate-700 p-2 space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            {x.estado === 'lendo' ? <Loader2 className="w-4 h-4 animate-spin text-slate-500" aria-hidden />
                                                : x.estado === 'erro' || x.erroSalvar ? <AlertTriangle className="w-4 h-4 text-amber-600" aria-hidden /> : <CheckCircle2 className={`w-4 h-4 ${x.salvo ? 'text-emerald-600' : 'text-slate-400'}`} aria-hidden />}
                                            <Input aria-label={`Nome do modelo de ${x.arquivo.name}`} className="h-8 flex-1 min-w-[12rem]" value={x.nome} disabled={x.estado !== 'ok' || x.salvo || !!ocupado}
                                                onChange={(e) => setItens(itens.map((y, j) => (j === i ? { ...y, nome: e.target.value } : y)))} />
                                            <span className="text-xs text-slate-600 dark:text-slate-400">{x.arquivo.name}</span>
                                        </div>
                                        {x.estado === 'erro' && <p className="text-xs text-amber-800 dark:text-amber-200">{x.erro} Este arquivo fica de fora.</p>}
                                        {x.erroSalvar && <p className="text-xs text-amber-800 dark:text-amber-200">{x.erroSalvar}</p>}
                                        {x.salvo && <p className="text-xs text-emerald-800 dark:text-emerald-200">Modelo criado.</p>}
                                        {x.estado === 'ok' && !x.salvo && (
                                            <p className="text-xs text-slate-600 dark:text-slate-400">
                                                {x.proposta.campos.length ? `Campos automáticos: ${x.proposta.campos.join(', ')}.` : 'Sem campos automáticos.'}
                                                {(x.proposta.avisos || []).length > 0 && ` ${x.proposta.avisos.join(' ')}`}
                                            </p>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}

                        {modo === 'comum' && (
                            <div className="space-y-3" data-bloco-comum>
                                {lidos.length < MIN_DOCS && <p className="text-amber-800 dark:text-amber-200">São precisos ao menos {MIN_DOCS} arquivos lidos para comparar.</p>}
                                {lidos.length > MAX_DOCS && <p className="text-amber-800 dark:text-amber-200">Entram na comparação os {MAX_DOCS} primeiros arquivos lidos.</p>}
                                {comum?.erro && <p role="alert" className="rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-red-900 dark:text-red-100">{comum.erro}</p>}
                                {comum && !comum.erro && (
                                    <>
                                        <p>
                                            O modelo sai do primeiro arquivo ({lidos[0].arquivo.name}). {comum.comuns} de {comum.blocos} parágrafos existem em todos os documentos;
                                            {comum.blocos > comum.comuns ? ` os outros ${comum.blocos - comum.comuns} ficam como estão no primeiro, para você conferir.` : ' nenhum ficou de fora.'}
                                            {' '}{comum.campos.length ? `${comum.campos.length} ${comum.campos.length === 1 ? 'campo encontrado' : 'campos encontrados'}: dê um nome a cada um.` : 'Nenhuma diferença encontrada: os documentos são iguais.'}
                                        </p>
                                        <label className="block space-y-1"><span className="font-medium">Nome do modelo</span>
                                            <Input id="bloco-nome" value={nomeModelo} onChange={(e) => setNomeModelo(e.target.value)} />
                                        </label>
                                        {comum.campos.length > 0 && (
                                            <div className="max-h-72 overflow-auto rounded-md border border-slate-200 dark:border-slate-700">
                                                <table className="w-full text-left text-xs">
                                                    <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800"><tr><th className="px-2 py-1.5 w-56">Nome do campo</th><th className="px-2 py-1.5">O que aparece em cada documento</th></tr></thead>
                                                    <tbody>
                                                        {comum.campos.map((c) => (
                                                            <tr key={c.chave} className="border-t border-slate-100 dark:border-slate-800 align-top">
                                                                <td className="px-2 py-1.5">
                                                                    <Input aria-label={`Nome do ${c.chave}`} className="h-8" placeholder={c.chave} value={nomes[c.chave] || ''} onChange={(e) => setNomes({ ...nomes, [c.chave]: e.target.value })} />
                                                                    <span className="font-mono text-slate-600 dark:text-slate-400">{`{{${chaves[c.chave] || c.chave}}}`}</span>
                                                                </td>
                                                                <td className="px-2 py-1.5">{c.exemplos.map((e, i) => <span key={i} className="block">{e || <span className="text-slate-500 dark:text-slate-400">(nada)</span>}</span>)}</td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        )}
                                        <p className="text-xs text-slate-600 dark:text-slate-400">
                                            Nomes como &quot;numero&quot;, &quot;assunto&quot;, &quot;partes&quot; e &quot;data&quot; são preenchidos sozinhos com os dados do processo; outros nomes são preenchidos por coluna da planilha na mala direta ou à mão.
                                            A comparação é de palavras: confira o texto no editor antes de salvar.
                                        </p>
                                    </>
                                )}
                            </div>
                        )}
                    </div>
                )}

                <DialogFooter className="gap-2">
                    <Button variant="ghost" onClick={fechar} disabled={!!ocupado}>{itens.some((x) => x.salvo) ? 'Fechar' : 'Cancelar'}</Button>
                    {modo === 'cada' && <Button className="gap-1" disabled={!!ocupado || !pendentes.length || pendentes.some((x) => !x.nome.trim())} onClick={criarTodos}><Save className="w-4 h-4" aria-hidden /> Criar {pendentes.length} {pendentes.length === 1 ? 'modelo' : 'modelos'}</Button>}
                    {modo === 'comum' && <Button className="gap-1" disabled={!!ocupado || !comum || !!comum.erro || !nomeModelo.trim()} onClick={revisar}><Wand2 className="w-4 h-4" aria-hidden /> Revisar no editor</Button>}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
