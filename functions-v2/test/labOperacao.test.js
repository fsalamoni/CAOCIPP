// Laboratório, etapa 15: operação (retenção, saúde dos modelos, fontes para compartilhar, RIPD).
const test = require('node:test');
const assert = require('node:assert/strict');
const O = require('../lib/shared/labOperacao');

test('retenção: limites de 30 a 1825 dias, padrão de 365 e cortes', () => {
    assert.deepEqual(O.retencaoLimpa({ conversas_dias: '90.4' }), { conversas_dias: 90 });
    assert.throws(() => O.retencaoLimpa({ conversas_dias: 10 }), O.InvalidoOperacao);
    assert.throws(() => O.retencaoLimpa({ conversas_dias: 4000 }), O.InvalidoOperacao);
    assert.throws(() => O.retencaoLimpa(null), O.InvalidoOperacao);
    assert.equal(O.diasDeConversa(undefined), 365);
    assert.equal(O.diasDeConversa({ conversas_dias: 5 }), 365);
    assert.equal(O.diasDeConversa({ conversas_dias: 60 }), 60);
    const agora = Date.UTC(2026, 11, 3);
    const c = O.cortes(agora, 60);
    assert.equal(agora - c.conversas, 60 * O.DIA_MS);
    assert.equal(agora - c.lixeira, 30 * O.DIA_MS);
    assert.equal(agora - c.anexos, 30 * O.DIA_MS);
    assert.ok(agora - c.uso > 5 * 365 * O.DIA_MS);
});

test('saúde: funcionando, instável e fora do ar por modelo', () => {
    const l = (modelo, erro, org = 'a') => ({ provedor: 'p', modelo, erro, ms: 1000, em: 1, organization_id: org });
    const s = O.saudeDe([
        l('bom', null), l('bom', null, 'b'),
        l('meio', 'x'), l('meio', 'y'), ...Array.from({ length: 8 }, () => l('meio', null)),
        l('ruim', 'z'), l('ruim', 'z'), l('ruim', 'z'), l('ruim', null),
    ]);
    const por = Object.fromEntries(s.map((x) => [x.modelo, x]));
    assert.equal(por.bom.situacao, 'ok');
    assert.equal(por.bom.orgaos, 2);
    assert.equal(por.bom.ms_medio, 1000);
    assert.equal(por.meio.situacao, 'instavel');
    assert.equal(por.ruim.situacao, 'fora');
    assert.equal(por.ruim.ultimo_erro, 'z');
    assert.equal(s[0].modelo, 'ruim', 'o pior vem primeiro');
});

test('fontes: documento, registro de módulo, conector e lista que não dá para conferir', () => {
    assert.deepEqual(O.registroDaFonte('/ProcessoEletronico?org=o&p=abc'), { modulo: 'pe', registro: 'abc' });
    assert.deepEqual(O.registroDaFonte('/Organization?id=o&tab=consultas&abrir=c1'), { modulo: 'consultas', registro: 'c1' });
    assert.equal(O.registroDaFonte('/Organization?id=o&tab=panorama'), null);
    assert.equal(O.registroDaFonte('https://fora.example/x'), null);
    const r = O.classificarFontes([
        { doc_id: 'd1' }, { doc_id: 'd1' },
        { link: '/ProcessoEletronico?p=abc', titulo: 'Processo 1' },
        { link: 'https://www.planalto.gov.br/x', externa: true },
        { link: '/Organization?id=o&tab=panorama', titulo: 'Panorama' },
        { titulo: 'Anexo da conversa' },
    ]);
    assert.deepEqual(r.docs, ['d1']);
    assert.equal(r.registros.length, 1);
    assert.deepEqual(r.semConferencia, ['Panorama']);
});

test('mês do painel e totais', () => {
    assert.equal(O.mesValido('2026-11', '2026-12'), '2026-11');
    assert.equal(O.mesValido('2027-01', '2026-12'), '2026-12', 'mês futuro vira o atual');
    assert.equal(O.mesValido('2026-13', '2026-12'), '2026-12');
    const t = O.totais([
        { gasto_orgao_brl: 1.1, gasto_plataforma_brl: 2, chamadas: 3, docs: 4, conversas: 5, automacoes: 1, dispositivos: 0 },
        { gasto_orgao_brl: 2.2, gasto_plataforma_brl: 0, chamadas: 1, docs: 0, conversas: 1, automacoes: 0, dispositivos: 2 },
    ]);
    assert.equal(t.gasto_orgao_brl, 3.3);
    assert.equal(t.chamadas, 4);
    assert.equal(t.dispositivos, 2);
});

test('RIPD: resumo com transferências, retenção e pontos a completar, sem conteúdo', () => {
    const md = O.ripdMarkdown({
        gerado_em: '2026-12-03T10:00:00Z', situacao: 'piloto', inicio_piloto: '2026-12-02', disponivel: true,
        orgaos: [{ nome: 'Promotoria X', ligado: true, partes: ['acervo', 'assistente'], provedores: [{ nome: 'Provedor A', fonte: 'orgao' }], conectores: ['LexML'], pc: true, automacoes: 2, retencao_dias: 90, restrito: false, docs: 10, conversas: 3 }],
        plataforma: { provedores: ['Provedor B'], irreversiveis: false },
    });
    assert.match(md, /RIPD/);
    assert.match(md, /piloto/);
    assert.match(md, /Promotoria X/);
    assert.match(md, /Provedor A/);
    assert.match(md, /LexML/);
    assert.match(md, /90 dias/);
    assert.match(md, /completar/i);
});

test('RIPD: IA local e pseudonimização de nomes aparecem conforme o serviço', () => {
    const base = { gerado_em: 'x', situacao: 'piloto', inicio_piloto: null, disponivel: true, orgaos: [], plataforma: { provedores: [], irreversiveis: false } };
    const sem = O.ripdMarkdown(base);
    assert.match(sem, /IA local do SIGO .* no ar: não\./);
    assert.ok(!/nomes de pessoas e endereços reconhecidos/.test(sem));
    const com = O.ripdMarkdown({ ...base, plataforma: { ...base.plataforma, ia_local: true } });
    assert.match(com, /no ar: sim\./);
    assert.match(com, /nomes de pessoas e endereços reconhecidos pela IA local/);
    assert.match(com, /Red team da IA/);
    assert.match(sem, /Legislação do SIGO .* no ar: não\./);
    assert.match(O.ripdMarkdown({ ...base, plataforma: { ...base.plataforma, legislacao: true } }), /Legislação do SIGO .* no ar: sim\./);
});

test('RIPD: a análise preliminar só aparece quando há órgão concedido', () => {
    const base = { gerado_em: 'x', situacao: 'piloto', inicio_piloto: null, disponivel: true, orgaos: [], plataforma: { provedores: [], irreversiveis: false } };
    assert.ok(!/Análise preliminar/.test(O.ripdMarkdown(base)));
    assert.match(O.ripdMarkdown({ ...base, apoio: [] }), /## 6\. Pontos a completar/);
    const md = O.ripdMarkdown({ ...base, apoio: [{ nome: 'Promotoria Y', modulos: ['Consultas', 'Expedientes'], analises_mes: 4 }] });
    assert.match(md, /## 6\. Análise preliminar do assistente \(função reservada\)/);
    assert.match(md, /\| Promotoria Y \| Consultas, Expedientes \| 4 \|/);
    assert.match(md, /## 7\. Pontos a completar/);
});
