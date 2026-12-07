// Janela do ícone: versão e, se o SIGO pediu um eproc fora da lista do manifesto, o botão para permitir.
const $ = (id) => document.getElementById(id);
$('versao').textContent = `Versão ${chrome.runtime.getManifest().version}`;

async function mostrar() {
    const { pedirPermissao } = await chrome.storage.session.get('pedirPermissao');
    const pendente = pedirPermissao && !(await chrome.permissions.contains({ origins: [`${pedirPermissao}/*`] }));
    $('pedido').hidden = !pendente;
    if (pendente) $('origem').textContent = pedirPermissao;
}

$('permitir').addEventListener('click', async () => {
    const { pedirPermissao } = await chrome.storage.session.get('pedirPermissao');
    if (!pedirPermissao) return;
    const ok = await chrome.permissions.request({ origins: [`${pedirPermissao}/*`] }).catch(() => false);
    $('resultado').hidden = false;
    $('resultado').textContent = ok ? 'Permitido. Volte à tela do SIGO: a leitura continua sozinha.' : 'Não foi permitido.';
    await mostrar();
});

mostrar();
