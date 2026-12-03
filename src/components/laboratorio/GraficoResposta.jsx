import React from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

// Laboratório, etapa 13: o bloco ```grafico da resposta do assistente, desenhado na tela.
// Mesmas regras de functions-v2/src/shared/labArtefatos.ts (graficoDe): até 50 itens, rótulo e número.
const CORES = ['#4f46e5', '#0891b2', '#16a34a', '#ca8a04', '#dc2626', '#9333ea', '#db2777', '#475569'];
const num = (v) => Number(v).toLocaleString('pt-BR');

export function graficoDe(json) {
    try {
        const g = JSON.parse(json);
        const dados = (Array.isArray(g?.dados) ? g.dados : []).slice(0, 50)
            .map((d) => ({ rotulo: String(d?.rotulo ?? '').slice(0, 80), valor: Number(d?.valor) }))
            .filter((d) => d.rotulo && Number.isFinite(d.valor));
        if (!dados.length) return null;
        return { tipo: ['barras', 'linhas', 'pizza'].includes(g.tipo) ? g.tipo : 'barras', titulo: String(g.titulo || '').slice(0, 120), dados };
    } catch { return null; }
}

export default function GraficoResposta({ json }) {
    const g = graficoDe(json);
    if (!g) return <pre className="overflow-x-auto rounded bg-slate-100 p-2 text-xs dark:bg-slate-800">{json}</pre>;
    const eixo = { tick: { fill: 'currentColor', fontSize: 12 }, stroke: 'currentColor' };
    const dica = { formatter: (v) => num(v), contentStyle: { fontSize: 12 } };
    return (
        <figure className="my-2 rounded-lg border border-slate-200 p-2 text-slate-600 dark:border-slate-700 dark:text-slate-300">
            {g.titulo && <figcaption className="mb-1 text-sm font-semibold text-slate-900 dark:text-white">{g.titulo}</figcaption>}
            <div role="img" aria-label={`Gráfico de ${g.tipo}${g.titulo ? `: ${g.titulo}` : ''}. ${g.dados.map((d) => `${d.rotulo}, ${num(d.valor)}`).join('; ')}.`} className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                    {g.tipo === 'pizza' ? (
                        <PieChart>
                            <Pie data={g.dados} dataKey="valor" nameKey="rotulo" outerRadius="75%" label={(d) => d.rotulo}>
                                {g.dados.map((d, i) => <Cell key={d.rotulo} fill={CORES[i % CORES.length]} />)}
                            </Pie>
                            <Tooltip {...dica} /><Legend />
                        </PieChart>
                    ) : g.tipo === 'linhas' ? (
                        <LineChart data={g.dados}>
                            <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.3} /><XAxis dataKey="rotulo" {...eixo} /><YAxis {...eixo} tickFormatter={num} />
                            <Tooltip {...dica} /><Line type="monotone" dataKey="valor" name="Valor" stroke={CORES[0]} strokeWidth={2} />
                        </LineChart>
                    ) : (
                        <BarChart data={g.dados}>
                            <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.3} /><XAxis dataKey="rotulo" {...eixo} /><YAxis {...eixo} tickFormatter={num} />
                            <Tooltip {...dica} /><Bar dataKey="valor" name="Valor" fill={CORES[0]} radius={[4, 4, 0, 0]} />
                        </BarChart>
                    )}
                </ResponsiveContainer>
            </div>
            <details className="mt-1 text-xs">
                <summary className="cursor-pointer">Ver os dados</summary>
                <table className="mt-1"><thead><tr><th>Item</th><th>Valor</th></tr></thead>
                    <tbody>{g.dados.map((d) => <tr key={d.rotulo}><td>{d.rotulo}</td><td>{num(d.valor)}</td></tr>)}</tbody></table>
            </details>
        </figure>
    );
}
