// Instalador do Conector de PC sem administrador (docs/LABORATORIO.md 6.48): o que a tela "Parear um computador" entrega.
// Windows: um .cmd pronto (duplo clique) que baixa public/laboratorio/instalar.ps1 do próprio SIGO e o roda com o código.
// macOS e Linux: uma linha para colar no Terminal, que baixa public/laboratorio/instalar.sh.

/** 'windows' | 'mac' | 'linux', pelo navegador (o padrão é Windows, o mais comum no órgão). */
export function sistemaDoNavegador(ua = '', plataforma = '') {
    const t = `${ua} ${plataforma}`.toLowerCase();
    if (/windows|win32|win64/.test(t)) return 'windows';
    if (/mac|iphone|ipad/.test(t)) return 'mac';
    if (/linux|x11|cros/.test(t) && !/android/.test(t)) return 'linux';
    return 'windows';
}

// Só entram no script valores com forma conhecida: nada de aspas, espaços ou comandos vindos de fora.
const urlLimpa = (u) => {
    const s = String(u || '').replace(/\/+$/, '');
    if (!/^https?:\/\/[A-Za-z0-9.:\-/_]+$/.test(s)) throw new Error('Endereço inválido para o instalador.');
    return s;
};
const codigoLimpo = (c) => {
    const s = String(c || '').toUpperCase();
    if (!/^[A-Z0-9]{8}$/.test(s)) throw new Error('Código de pareamento inválido.');
    return s;
};

/** Linha para o Terminal (macOS e Linux). */
export function linhaUnix({ site, codigo, servidor }) {
    const s = urlLimpa(site);
    return `curl -fsSL ${s}/laboratorio/instalar.sh | sh -s -- --site ${s} --codigo ${codigoLimpo(codigo)} --servidor ${urlLimpa(servidor)}`;
}

/** Conteúdo do "Instalar Conector do SIGO.cmd" (Windows, sem administrador). */
export function arquivoWindows({ site, codigo, servidor }) {
    const s = urlLimpa(site);
    const ps = [
        '[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072',
        // Proxy da rede que pede login (erro 407): entra com a conta do Windows já logada.
        '[Net.WebRequest]::DefaultWebProxy.Credentials = [Net.CredentialCache]::DefaultNetworkCredentials',
        "$f = Join-Path $env:TEMP 'sigo-instalar.ps1'",
        `Invoke-WebRequest -UseBasicParsing '${s}/laboratorio/instalar.ps1' -OutFile $f`,
        `& $f -Site '${s}' -Codigo '${codigoLimpo(codigo)}' -Servidor '${urlLimpa(servidor)}'`,
    ].join('; ');
    return [
        '@echo off',
        'chcp 65001 >nul',
        'title Instalar o Conector do SIGO',
        'echo Instalando o Conector do SIGO (sem precisar de administrador)...',
        `powershell -NoProfile -ExecutionPolicy Bypass -Command "${ps}"`,
        'echo.',
        'pause',
        '',
    ].join('\r\n');
}
