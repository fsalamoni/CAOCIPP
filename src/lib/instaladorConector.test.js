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
    assert.ok(t.indexOf('DefaultNetworkCredentials') > 0 && t.indexOf('DefaultNetworkCredentials') < t.indexOf('Invoke-WebRequest'), 'login no proxy antes de baixar');
});

test('conector passa pelo proxy da rede quando o instalador acha um', async () => {
    const { execFileSync, spawn } = await import('node:child_process');
    const http = await import('node:http');
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    execFileSync(process.execPath, ['tools/conector-pc/build.mjs']);
    const pedidos = [];
    const proxy = http.createServer((req, res) => {
        let corpo = ''; req.on('data', (d) => { corpo += d; });
        req.on('end', () => {
            pedidos.push({ url: req.url, corpo });
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ result: { dispositivo: 'd1', token: 't1', nome: 'PC teste' } }));
        });
    });
    await new Promise((ok) => proxy.listen(0, '127.0.0.1', ok));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sigo-proxy-'));
    const cfgArq = path.join(dir, 'config.json');
    const rodar = (...a) => new Promise((ok) => {
        const p = spawn(process.execPath, ['public/laboratorio/conector-pc.mjs', ...a, '--config', cfgArq]);
        p.on('close', ok);
    });
    try {
        const px = `http://127.0.0.1:${proxy.address().port}`;
        assert.equal(await rodar('parear', 'ABCD2345', '--servidor', 'http://sigo.invalido/laboratorioPC', '--proxy', px), 0);
        assert.equal(pedidos[0].url, 'http://sigo.invalido/laboratorioPC', 'o pedido foi ao proxy com o endereço completo');
        assert.equal(JSON.parse(pedidos[0].corpo).data.codigo, 'ABCD2345');
        assert.equal(JSON.parse(fs.readFileSync(cfgArq, 'utf8')).proxy, px, 'proxy guardado para as próximas chamadas');
        // "nenhum" limpa (instalação nova fora da rede com proxy): a chamada direta falha, mas a config já não tem proxy.
        await rodar('parear', 'ABCD2345', '--servidor', 'http://127.0.0.1:1/x', '--proxy', 'nenhum');
        assert.equal(pedidos.length, 1);
    } finally {
        proxy.close();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('valores estranhos não entram no script', () => {
    assert.throws(() => linhaUnix({ ...base, codigo: 'ABCD234; rm -rf ~' }), /Código/);
    assert.throws(() => arquivoWindows({ ...base, servidor: "https://x/'; calc; '" }), /Endereço/);
    assert.throws(() => linhaUnix({ ...base, site: 'https://x $(id)' }), /Endereço/);
});
