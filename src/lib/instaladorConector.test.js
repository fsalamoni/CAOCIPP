import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sistemaDoNavegador, linhaUnix, arquivoWindows } from './instaladorConector.js';

const base = { site: 'https://sigo.exemplo.app/', codigo: 'abcd2345', servidor: 'https://southamerica-east1-p.cloudfunctions.net/laboratorioPC' };

test('sistema pelo navegador', () => {
    assert.equal(sistemaDoNavegador('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Win32'), 'windows');
    assert.equal(sistemaDoNavegador('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)', 'MacIntel'), 'mac');
    assert.equal(sistemaDoNavegador('Mozilla/5.0 (X11; Linux x86_64)', 'Linux x86_64'), 'linux');
    assert.equal(sistemaDoNavegador('Mozilla/5.0 (Linux; Android 14)', ''), 'windows');
    assert.equal(sistemaDoNavegador(), 'windows');
});

test('linha do Terminal', () => {
    assert.equal(linhaUnix(base), 'curl -fsSL https://sigo.exemplo.app/laboratorio/instalar.sh | sh -s -- --site https://sigo.exemplo.app --codigo ABCD2345 --servidor https://southamerica-east1-p.cloudfunctions.net/laboratorioPC');
});

test('arquivo do Windows', () => {
    const t = arquivoWindows(base);
    assert.match(t, /^@echo off\r\n/);
    assert.match(t, /-ExecutionPolicy Bypass/);
    assert.match(t, /Invoke-WebRequest -UseBasicParsing 'https:\/\/sigo\.exemplo\.app\/laboratorio\/instalar\.ps1'/);
    assert.match(t, /-Codigo 'ABCD2345' -Servidor 'https:\/\/southamerica-east1-p\.cloudfunctions\.net\/laboratorioPC'/);
    assert.ok(!t.includes('%'), 'sem % (o cmd expandiria)');
});

test('valores estranhos não entram no script', () => {
    assert.throws(() => linhaUnix({ ...base, codigo: 'ABCD234; rm -rf ~' }), /Código/);
    assert.throws(() => arquivoWindows({ ...base, servidor: "https://x/'; calc; '" }), /Endereço/);
    assert.throws(() => linhaUnix({ ...base, site: 'https://x $(id)' }), /Endereço/);
});
