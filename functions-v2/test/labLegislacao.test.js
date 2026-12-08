// Legislação dentro do SIGO (docs/LEGISLACAO.md): parte pura (texto aos modelos, link, citações) e o perfil.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../lib/shared/labLegislacao');
const F = require('../lib/shared/labFerramentas');
const P = require('../lib/shared/labPerso');

const doc = (o = {}) => ({
    caminho: 'federal/leis-ordinarias/2021/lei-14133.md', titulo: 'Lei nº 14.133, de 1º de abril de 2021', tipo: 'Lei', numero: '14133', ano: '2021', uf: null,
    esfera: 'federal', ementa: 'Lei de Licitações e Contratos Administrativos.', situacao: null, revogada: false,
    versao: 'compilada', compilada: true, fonte: 'https://www.camara.leg.br/', origem: 'complemento', artigos: 194, ...o,
});
const res = (o = {}) => ({ ...doc(), artigo: '75', ocorrencia: 1, linha_ini: 1, linha_fim: 9, trecho: 'Art. 75. É dispensável a licitação:', ...o });

test('aviso de versão: original, compilado e revogada', () => {
    assert.match(L.avisoVersao(doc({ compilada: false, origem: 'acervo' })), /redação ORIGINAL/);
    assert.match(L.avisoVersao(doc()), /compilado.*fonte oficial/);
    assert.match(L.avisoVersao(doc({ revogada: true })), /REVOGADA/);
});

test('rótulo e link do artigo', () => {
    assert.equal(L.rotuloArtigo('unico'), 'art. único');
    assert.equal(L.rotuloArtigo(null), 'preâmbulo');
    assert.equal(L.linkLei('a/b.md', '5-A'), '/Legislacao?caminho=a%2Fb.md&artigo=5-A');
});

test('busca como fonte: cada artigo com caminho e aviso; vazio diz que não achar não prova', () => {
    const r = L.textoBusca('art. 75 da Lei 14.133', { resultados: [res()] });
    assert.match(r.texto, /caminho: federal\/leis-ordinarias\/2021\/lei-14133\.md/);
    assert.match(r.texto, /art\. 75/);
    assert.equal(r.link, '/Legislacao?caminho=federal%2Fleis-ordinarias%2F2021%2Flei-14133.md&artigo=75');
    const v = L.textoBusca('lei inventada', { resultados: [] });
    assert.match(v.texto, /Não achar não prova/);
    assert.equal(v.link, null);
});

test('leitura: artigo ausente em redação original avisa que pode ter sido acrescentado', () => {
    const r = L.textoLeitura({ documento: doc({ compilada: false }), artigos: [], encontrado: false }, '337-E');
    assert.match(r.texto, /não está no texto.*acrescentado depois/s);
    const t = L.textoLeitura({ documento: doc(), texto: 'Art. 1º Esta Lei...', cortado: true, numeros: ['1', '2'] });
    assert.match(t.texto, /Artigos da norma: 1, 2/);
    assert.match(t.texto, /texto cortado/);
});

test('citações: "art. X da Lei N/AAAA" e "Lei N/AAAA, art. X", sem repetir', () => {
    const c = L.citacoesDe('Conforme o art. 75, inciso II, da Lei 14.133/2021 e a Lei nº 8.666/93, art. 24, e de novo o art. 75 da Lei 14.133/2021.');
    assert.deepEqual(c.map((x) => [x.tipo, x.numero, x.ano, x.artigo]), [['Lei', '14133', '2021', '75'], ['Lei', '8666', '1993', '24']]);
    assert.deepEqual(L.citacoesDe('Lei Complementar 101/2000, art. 42').map((x) => [x.tipo, x.artigo]), [['Lei Complementar', '42']]);
    assert.deepEqual(L.citacoesDe('sem citação nenhuma'), []);
});

test('aviso da conferência: só artigo inexistente em texto compilado e lei revogada', () => {
    assert.match(L.avisoConferida({ tipo: 'Lei', numero: '14133', ano: '2021', artigo: '9999', situacao: 'artigo_nao_encontrado' }), /não existe/);
    assert.match(L.avisoConferida({ tipo: 'Lei', numero: '8666', artigo: '24', situacao: 'confirmado', documento: doc({ revogada: true }) }), /revogada/);
    assert.equal(L.avisoConferida({ tipo: 'Lei', numero: '1', artigo: '1', situacao: 'nao_confirmado' }), null);
    assert.equal(L.avisoConferida({ tipo: 'Lei', numero: '1', artigo: '1', situacao: 'confirmado', documento: doc() }), null);
});

test('ferramenta: grupo legislacao, args caminho/artigo/uf limpos', () => {
    assert.ok(F.GRUPOS.includes('legislacao'));
    assert.deepEqual(F.operacoesDe(['legislacao'], { legislacao: true }).map((o) => o.id), ['legislacao_buscar', 'legislacao_ler']);
    const a = F.argsLimpos({ caminho: 'federal/x.md', artigo: 'Art. 5º', uf: 'rs' });
    assert.deepEqual([a.caminho, a.artigo, a.uf], ['federal/x.md', '5', 'RS']);
    assert.equal(F.argsLimpos({ uf: 'Rio Grande' }).uf, '');
});

test('perfil salvo antes da legislação ganha a ferramenta; desligar depois fica valendo', () => {
    const antigo = P.persoDe({ perfis: [{ id: 'p1', nome: 'P1', ferramentas: ['acervo_buscar'] }] });
    assert.deepEqual(antigo.perfis[0].ferramentas, ['acervo_buscar', 'legislacao']);
    assert.equal(antigo.perfis[0].ferramentas_v, P.VERSAO_FERRAMENTAS);
    const desligou = P.persoDe({ perfis: [{ id: 'p1', nome: 'P1', ferramentas: ['acervo_buscar'], ferramentas_v: 2 }] });
    assert.deepEqual(desligou.perfis[0].ferramentas, ['acervo_buscar']);
});
