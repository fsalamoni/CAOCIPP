// ============================================================================
// ics — arquivo de calendário (iCalendar, RFC 5545) gerado no navegador.
// ----------------------------------------------------------------------------
// Eventos de dia inteiro, para abrir no Outlook, Google Agenda ou no celular.
// Nada sai do navegador: a pessoa baixa o arquivo e decide onde importar.
// ============================================================================

const escapar = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const enc = new TextEncoder();

/** Dobra a linha em pedaços de até 75 bytes (continuação começa com espaço). Pura. */
export function dobrar(linha) {
    const partes = [];
    let atual = '';
    let bytes = 0;
    for (const ch of linha) {
        const n = enc.encode(ch).length;
        if (bytes + n > (partes.length ? 74 : 75)) { partes.push(atual); atual = ''; bytes = 0; }
        atual += ch;
        bytes += n;
    }
    partes.push(atual);
    return partes.join('\r\n ');
}

const diaIcs = (iso) => iso.replace(/-/g, '');
const diaSeguinte = (iso) => {
    const [a, m, d] = iso.split('-').map(Number);
    const x = new Date(Date.UTC(a, m - 1, d + 1));
    return x.toISOString().slice(0, 10);
};

/**
 * Texto do arquivo .ics. `eventos` = [{ uid, dia: 'aaaa-mm-dd', titulo, descricao? }]. Pura
 * (o `agora` entra por parâmetro para o teste).
 */
export function gerarIcs(eventos, { nome = 'SIGO', agora = new Date() } = {}) {
    const stamp = agora.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const linhas = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SIGO//Calendario//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${escapar(nome)}`];
    for (const e of eventos) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(e.dia)) continue;
        linhas.push(
            'BEGIN:VEVENT',
            `UID:${escapar(e.uid)}@sigo`,
            `DTSTAMP:${stamp}`,
            `DTSTART;VALUE=DATE:${diaIcs(e.dia)}`,
            `DTEND;VALUE=DATE:${diaIcs(diaSeguinte(e.dia))}`,
            `SUMMARY:${escapar(e.titulo)}`,
            ...(e.descricao ? [`DESCRIPTION:${escapar(e.descricao)}`] : []),
            'TRANSP:TRANSPARENT',
            'END:VEVENT',
        );
    }
    linhas.push('END:VCALENDAR');
    return `${linhas.map(dobrar).join('\r\n')}\r\n`;
}

/** Baixa o .ics (navegador). */
export function baixarIcs(texto, arquivo) {
    const url = URL.createObjectURL(new Blob([texto], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = arquivo;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
