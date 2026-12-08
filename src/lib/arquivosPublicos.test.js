// Arquivos públicos do site: security.txt não pode vencer sem ninguém ver.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ler = (p) => readFileSync(new URL(`../../public/${p}`, import.meta.url), 'utf8');

test('security.txt tem contato e não vence nos próximos 30 dias', () => {
    const t = ler('security.txt');
    assert.match(t, /^Contact: https:\/\//m);
    const vence = new Date(t.match(/^Expires: (.+)$/m)[1]);
    assert.ok(vence - Date.now() > 30 * 864e5, 'renove o Expires de public/security.txt');
});

test('robots.txt libera só as políticas', () => {
    const t = ler('robots.txt');
    for (const p of ['/Terms', '/Privacidade', '/Cookies', '/Acessibilidade']) assert.match(t, new RegExp(`^Allow: ${p}$`, 'm'));
    assert.match(t, /^Disallow: \/$/m);
});
