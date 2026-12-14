// Entrada do SIM na tela. Rodar: npm run test:lib (dados inventados)
import test from 'node:test';
import assert from 'node:assert/strict';
import { urlDoPgea, paraFormulario, lerPgea, lerListaDoSim, pedirPeloConector, ProblemaExtensao } from './entradaSim.js';

const cfg = { listaUrl: 'https://sim.exemplo.gov.br/lista', procedimentoUrl: 'https://sim.exemplo.gov.br/p.xhtml?procedimentoId={numero}' };

test('endereço do PGEA mantém a barra do número', () => {
    assert.equal(urlDoPgea(cfg, '01111.000.001/2026'), 'https://sim.exemplo.gov.br/p.xhtml?procedimentoId=01111.000.001/2026');
});

const campo = (valor) => ({ valor, certeza: 'provavel', trecho: '' });
const proposta = {
    numero: '01111.000.001/2026',
    campos: {
        consulente: campo('Promotoria de Justiça de Ijuí'), local: campo('Ijuí'), entrada: campo('2026-12-10'),
        materia_categoria: campo('Cível'), materia_subcategoria: campo('Família'), objeto: campo('Pede parecer.'),
    },
};

test('formulário da consulta e do expediente', () => {
    const t = { numero: '01111.000.001/2026' };
    assert.deepEqual(paraFormulario('consulta', t, proposta), {
        process_number: '01111.000.001/2026', consultant: 'Promotoria de Justiça de Ijuí', location: 'Ijuí', entry_date: '2026-12-10',
        matter_category: 'Cível', matter_subcategory: 'Família', matter_object: 'Pede parecer.',
    });
    assert.deepEqual(paraFormulario('expediente', t, proposta, { sistema: 'SIM' }), {
        expediente_number: '01111.000.001/2026', system: 'SIM', entry_date: '2026-12-10', object: 'Pede parecer.',
    });
    const ia = { materia_categoria: 'Processual', materia_subcategoria: '', objeto: 'Outro objeto.' };
    const f = paraFormulario('consulta', t, proposta, { ia });
    assert.deepEqual([f.matter_category, f.matter_subcategory, f.matter_object, f.consultant], ['Processual', '', 'Outro objeto.', 'Promotoria de Justiça de Ijuí']);
});

test('leitura de um PGEA: página, documentos e proposta', async () => {
    const pedidos = [];
    const pedir = async (tipo, dados) => {
        pedidos.push([tipo, dados.url || dados.href]);
        if (tipo === 'sim_pagina') return { html: '<html></html>' };
        if (dados.href.endsWith('2')) return { erro: 'O SIM respondeu 500 ao documento.' };
        return { texto: 'Solicito parecer.' };
    };
    const servidor = async (action, extra) => {
        if (action === 'plano') return { documentos: [{ nome: 'Registro', href: 'https://sim.exemplo.gov.br/download?1', evento: '0002' }, { nome: 'Juntada', href: 'https://sim.exemplo.gov.br/download?2', evento: '0003' }], max_paginas: 5 };
        assert.equal(action, 'analisar');
        assert.equal(extra.documentos.length, 1);
        return { proposta: { avisos: ['do servidor'] } };
    };
    const r = await lerPgea({ tarefa: { numero: '01111.000.001/2026' }, cfg, pedir, servidor });
    assert.deepEqual(r.proposta.avisos, ['Juntada: O SIM respondeu 500 ao documento.', 'do servidor']);
    assert.equal(pedidos[0][1], 'https://sim.exemplo.gov.br/p.xhtml?procedimentoId=01111.000.001/2026');
    // Login caído para tudo (não vira aviso do PGEA).
    await assert.rejects(lerPgea({ tarefa: { numero: '1' }, cfg, pedir: async () => ({ problema: 'login', mensagem: 'Entre no SIM.' }), servidor }), ProblemaExtensao);
});

test('lista: o pedido leva o endereço do SIM em base (a extensão confere por ele)', async () => {
    let visto = null;
    await lerListaDoSim({ cfg, pedir: async (tipo, dados) => { visto = { tipo, dados }; return {}; } });
    assert.equal(visto.tipo, 'sim_lista');
    assert.equal(visto.dados.base, cfg.listaUrl);
    assert.equal(visto.dados.url, cfg.listaUrl);
});

test('Conector de PC: pede na fila e espera a resposta', async () => {
    const chamadas = [];
    let voltas = 0;
    const servidor = async (action, extra) => {
        chamadas.push([action, extra]);
        if (action === 'pc_pedir') return { pedido: 'p1' };
        voltas += 1;
        return voltas < 3 ? { pronto: false, estado: 'lendo' } : { pronto: true, resposta: { texto: 'lista' } };
    };
    const pedir = pedirPeloConector({ servidor, dispositivo: 'd1', passo: 1 });
    assert.deepEqual(await pedir('sim_lista', { url: cfg.listaUrl, base: cfg.listaUrl }, 1000), { texto: 'lista' });
    assert.deepEqual(chamadas[0], ['pc_pedir', { dispositivo: 'd1', tipo: 'sim_lista', dados: { url: cfg.listaUrl, base: cfg.listaUrl } }]);
    assert.deepEqual(chamadas[1], ['pc_resposta', { pedido: 'p1' }]);
});

test('Conector de PC: pedido sumido vira problema que para a leitura', async () => {
    const servidor = async (action) => (action === 'pc_pedir' ? { pedido: 'p1' } : { pronto: false, sumiu: true });
    await assert.rejects(pedirPeloConector({ servidor, dispositivo: 'd1', passo: 1 })('sim_lista', {}, 1000), ProblemaExtensao);
});
