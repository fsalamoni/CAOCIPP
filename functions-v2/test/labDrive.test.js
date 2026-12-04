// Google Drive no acervo (docs/LABORATORIO.md 6.49): regras puras.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../lib/shared/labDrive');
const P = require('../lib/shared/labPastas');

const ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz012345';

test('id da pasta a partir do link, do ?id= ou do próprio id', () => {
    assert.equal(D.idDaPastaDrive(`https://drive.google.com/drive/folders/${ID}?usp=sharing`), ID);
    assert.equal(D.idDaPastaDrive(`https://drive.google.com/drive/u/1/folders/${ID}`), ID);
    assert.equal(D.idDaPastaDrive(`https://drive.google.com/open?id=${ID}`), ID);
    assert.equal(D.idDaPastaDrive(ID), ID);
    for (const ruim of ['', 'https://exemplo.com', "1Ab' or 1=1", 'curto']) assert.equal(D.idDaPastaDrive(ruim), '');
});

test('regra do Drive: link vira id, sem computador, sem "Buscar o original"', () => {
    const r = P.regraPastaLimpa({ origem: 'drive', nome: 'Pareceres', caminho: `https://drive.google.com/drive/folders/${ID}`, dispositivo_id: 'x', permitir_original: true });
    assert.deepEqual([r.origem, r.drive_pasta_id, r.dispositivo_id, r.caminho, r.permitir_original], ['drive', ID, '', `https://drive.google.com/drive/folders/${ID}`, false]);
    assert.throws(() => P.regraPastaLimpa({ origem: 'drive', nome: 'x', caminho: 'pasta' }), P.InvalidoPasta);
});

test('caminho relativo: exporta os tipos do Google, põe extensão que falta, recusa o que o acervo não aceita', () => {
    assert.equal(D.relDoDrive(['Pareceres', '2024'], 'Parecer 1', 'application/vnd.google-apps.document', 'a1'), 'Pareceres/2024/Parecer 1.docx');
    assert.equal(D.relDoDrive([], 'Valores', 'application/vnd.google-apps.spreadsheet', 'a1'), 'Valores.xlsx');
    assert.equal(D.relDoDrive([], 'Ofício', 'application/pdf', 'a1'), 'Ofício.pdf', 'sem extensão: a do tipo');
    assert.equal(D.relDoDrive([], 'a/b..pdf', 'application/pdf', 'a1'), 'a-b..pdf', 'barra no nome não cria pasta');
    assert.equal(D.relDoDrive(['..'], 'x.pdf', 'application/pdf', 'a1'), '_/x.pdf', 'pasta ".." não sobe');
    assert.equal(D.relDoDrive([], 'Formulário', 'application/vnd.google-apps.form', 'a1'), '', 'formulário do Google fica de fora');
    assert.equal(D.relDoDrive([], 'video.mp4', 'video/mp4', 'a1'), '');
    assert.equal(D.relDoDrive([], 'pacote.zip', 'application/zip', 'a1'), '', 'zip fica de fora no Drive');
    const usados = new Set();
    assert.equal(D.relDoDrive([], 'nota.txt', 'text/plain', 'abcdef123', usados), 'nota.txt');
    assert.equal(D.relDoDrive([], 'nota.txt', 'text/plain', 'zyxwvu987', usados), 'nota (zyxwvu).txt', 'mesmo nome na mesma pasta');
});

test('assinatura muda com data, tamanho ou conteúdo', () => {
    const a = D.assinaturaDrive({ modifiedTime: '2026-12-01T10:00:00Z', size: '10', md5Checksum: 'x' });
    assert.notEqual(a, D.assinaturaDrive({ modifiedTime: '2026-12-01T10:00:01Z', size: '10', md5Checksum: 'x' }));
    assert.equal(D.assinaturaDrive({ modifiedTime: 't', version: '7' }), 't||7', 'Documento do Google: versão');
});

test('login do Google: PKCE, acesso permanente, só leitura do Drive; origem só https ou localhost', () => {
    const u = new URL(D.urlDeAutorizacao({ client_id: 'c.apps.googleusercontent.com', redirect_uri: 'https://sigo.app/laboratorio/google-retorno.html', state: 's', desafio: 'd' }));
    assert.equal(u.origin, 'https://accounts.google.com');
    const q = Object.fromEntries(u.searchParams);
    assert.deepEqual([q.code_challenge_method, q.access_type, q.prompt, q.response_type], ['S256', 'offline', 'consent', 'code']);
    assert.match(q.scope, /drive\.readonly/);
    assert.doesNotMatch(q.scope, /auth\/drive( |$)/, 'nunca o Drive inteiro com escrita');
    assert.equal(D.origemLimpa('https://sigo-caocipp.web.app/'), 'https://sigo-caocipp.web.app');
    assert.equal(D.origemLimpa('http://localhost:5173'), 'http://localhost:5173');
    for (const ruim of ['http://exemplo.com', 'https://a.com/caminho', 'javascript:alert(1)', '']) assert.equal(D.origemLimpa(ruim), '');
});
