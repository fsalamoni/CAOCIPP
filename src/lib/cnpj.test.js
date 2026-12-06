// Rodar: npm run test:lib
import test from 'node:test';
import assert from 'node:assert/strict';
import { cnpjNumerico, resumoCnpj, consultarCnpj } from './cnpj.js';

test('só CNPJ numérico válido vai à consulta', () => {
    assert.equal(cnpjNumerico('11.222.333/0001-81'), '11222333000181');
    assert.equal(cnpjNumerico('11222333000182'), null, 'dígito errado');
    assert.equal(cnpjNumerico('529.982.247-25'), null, 'CPF não sai');
    assert.equal(cnpjNumerico(''), null);
});

test('resumo da resposta', () => {
    assert.equal(resumoCnpj({}), null);
    const r = resumoCnpj({ razao_social: 'EMPRESA X LTDA', descricao_situacao_cadastral: 'Baixada', municipio: 'PORTO ALEGRE', uf: 'RS' });
    assert.equal(r.razao_social, 'EMPRESA X LTDA');
    assert.equal(r.situacao, 'BAIXADA');
    assert.equal(r.ativa, false);
});

test('consulta: acerto, cache e falha', async () => {
    let chamadas = 0;
    const buscar = async (url) => { chamadas += 1; return { ok: url.endsWith('11222333000181'), json: async () => ({ razao_social: 'X LTDA', descricao_situacao_cadastral: 'ATIVA' }) }; };
    assert.equal((await consultarCnpj('11.222.333/0001-81', { buscar })).ativa, true);
    await consultarCnpj('11222333000181', { buscar });
    assert.equal(chamadas, 1, 'a segunda vem do cache');
    assert.equal(await consultarCnpj('529.982.247-25', { buscar }), null);
    assert.equal(chamadas, 1, 'CPF não chama a API');
    assert.equal(await consultarCnpj('11444777000161', { buscar }), null, 'não encontrado');
    assert.equal(await consultarCnpj('11444777000161', { buscar: async () => { throw new Error('rede'); } }), null);
});
