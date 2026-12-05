// OCR no próprio computador (docs/LABORATORIO.md 6.77): imagem e PDF digitalizado viram texto sem IA e sem o
// arquivo sair da rede. Nada é instalado pelo conector: ele usa o que o computador já tem.
//   1. Tesseract, se estiver instalado (comando `tesseract`; para PDF, também o `pdftoppm` do Poppler).
//   2. No Windows 10 ou 11, o leitor do próprio sistema (Windows.Media.Ocr), pelo PowerShell.
// Qualquer falha devolve null com o motivo: o arquivo entra só pelo nome, como antes.
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const MAX_PAGINAS_OCR = 50;
const ESPERA = 180_000;

function rodar(cmd, args, espera = ESPERA) {
    return new Promise((ok) => {
        const saida = []; let erro = '';
        let p;
        try { p = spawn(cmd, args, { windowsHide: true }); } catch (e) { ok({ cod: -1, saida: '', erro: e.message }); return; }
        const t = setTimeout(() => { erro += ' (tempo esgotado)'; p.kill(); }, espera);
        p.stdout.on('data', (d) => saida.push(d));
        p.stderr.on('data', (d) => { erro += d; });
        p.on('error', (e) => { clearTimeout(t); ok({ cod: -1, saida: '', erro: e.message }); });
        p.on('close', (c) => { clearTimeout(t); ok({ cod: c ?? -1, saida: Buffer.concat(saida).toString('utf8'), erro: String(erro).trim().slice(0, 300) }); });
    });
}

// O leitor do Windows: decodifica a imagem (ou desenha a página do PDF), reduz ao tamanho que o leitor aceita e lê.
const PS1 = String.raw`param([string]$Arquivo, [int]$MaxPaginas = 50)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
$metodos = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
$comRetorno = ($metodos | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + '`' + String.raw`1' })[0]
$semRetorno = ($metodos | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
function Esperar($op, [Type]$tipo) { $t = $comRetorno.MakeGenericMethod($tipo).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
function EsperarAcao($op) { $t = $semRetorno.Invoke($null, @($op)); $t.Wait(-1) | Out-Null }
$motor = $null
try { $motor = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('pt-BR')) } catch {}
if ($null -eq $motor) { $motor = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
if ($null -eq $motor) { throw 'O Windows nao tem idioma de leitura (OCR) instalado.' }
$max = [double][Windows.Media.Ocr.OcrEngine]::MaxImageDimension
function LerFluxo($fluxo) {
    $dec = Esperar ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($fluxo)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $maior = [Math]::Max([double]$dec.PixelWidth, [double]$dec.PixelHeight)
    if ($maior -gt $max) {
        $f = $max / $maior
        $tr = [Windows.Graphics.Imaging.BitmapTransform]::new()
        $tr.ScaledWidth = [uint32][Math]::Floor($dec.PixelWidth * $f)
        $tr.ScaledHeight = [uint32][Math]::Floor($dec.PixelHeight * $f)
        $bmp = Esperar ($dec.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8, [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied, $tr, [Windows.Graphics.Imaging.ExifOrientationMode]::RespectExifOrientation, [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage)) ([Windows.Graphics.Imaging.SoftwareBitmap])
    } else {
        $bmp = Esperar ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    }
    $r = Esperar ($motor.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
    ($r.Lines | ForEach-Object { $_.Text }) -join "` + '`' + String.raw`n"
}
$arq = Esperar ([Windows.Storage.StorageFile]::GetFileFromPathAsync($Arquivo)) ([Windows.Storage.StorageFile])
$paginas = New-Object System.Collections.Generic.List[string]
if ($Arquivo -match '\.pdf$') {
    $pdf = Esperar ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($arq)) ([Windows.Data.Pdf.PdfDocument])
    $n = [Math]::Min([int]$pdf.PageCount, $MaxPaginas)
    for ($i = 0; $i -lt $n; $i++) {
        $pg = $pdf.GetPage($i)
        $fluxo = [Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
        $op = [Windows.Data.Pdf.PdfPageRenderOptions]::new()
        $lado = [Math]::Max([double]$pg.Size.Width, [double]$pg.Size.Height)
        $escala = [Math]::Min(2000, $max) / $lado
        $op.DestinationWidth = [uint32][Math]::Floor($pg.Size.Width * $escala)
        $op.DestinationHeight = [uint32][Math]::Floor($pg.Size.Height * $escala)
        EsperarAcao ($pg.RenderToStreamAsync($fluxo, $op))
        $paginas.Add([string](LerFluxo $fluxo))
        $pg.Dispose(); $fluxo.Dispose()
    }
} else {
    $fluxo = Esperar ($arq.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $paginas.Add([string](LerFluxo $fluxo))
}
ConvertTo-Json -Compress -InputObject @{ paginas = $paginas.ToArray() }
`;

let motor; // undefined = ainda não procurado; null = este computador não tem leitor
let idiomaTesseract = '';

/** Qual leitor este computador tem: 'tesseract', 'windows' ou null. SIGO_OCR=nenhum|tesseract|windows força (testes e suporte). */
export async function motorDeOcr() {
    if (motor !== undefined) return motor;
    const forcado = process.env.SIGO_OCR;
    if (forcado === 'nenhum') return (motor = null);
    if (forcado !== 'windows') {
        const v = await rodar('tesseract', ['--list-langs'], 15_000);
        if (v.cod === 0) {
            const langs = `${v.saida}\n${v.erro}`.split(/\r?\n/).map((l) => l.trim());
            idiomaTesseract = langs.includes('por') ? 'por' : langs.includes('eng') ? 'eng' : '';
            return (motor = 'tesseract');
        }
    }
    return (motor = (process.platform === 'win32' && forcado !== 'tesseract') || forcado === 'windows' ? 'windows' : null);
}

async function comTesseract(arquivo, ehPdf, dirTemp) {
    const ler = async (img) => {
        const r = await rodar('tesseract', [img, 'stdout', ...(idiomaTesseract ? ['-l', idiomaTesseract] : [])]);
        if (r.cod !== 0) throw new Error(r.erro || 'o Tesseract não leu a imagem');
        return r.saida;
    };
    if (!ehPdf) return [await ler(arquivo)];
    const r = await rodar('pdftoppm', ['-r', '200', '-png', '-l', String(MAX_PAGINAS_OCR), arquivo, path.join(dirTemp, 'p')]);
    if (r.cod !== 0) throw new Error(r.cod === -1 ? 'para ler PDF digitalizado com o Tesseract falta o pdftoppm (Poppler)' : r.erro || 'o pdftoppm não abriu o PDF');
    const imgs = (await fs.readdir(dirTemp)).filter((n) => n.endsWith('.png')).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const paginas = [];
    for (const n of imgs) paginas.push(await ler(path.join(dirTemp, n)));
    return paginas;
}

async function comWindows(arquivo, dirTemp) {
    const ps1 = path.join(dirTemp, 'ocr.ps1');
    await fs.writeFile(ps1, `﻿${PS1}`, 'utf8');
    const r = await rodar('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ps1, '-Arquivo', arquivo, '-MaxPaginas', String(MAX_PAGINAS_OCR)]);
    if (r.cod !== 0) throw new Error(r.erro || 'o leitor do Windows não respondeu');
    const j = JSON.parse(r.saida.slice(r.saida.indexOf('{')));
    return [].concat(j.paginas || []).map(String);
}

/**
 * Lê imagem ou PDF digitalizado. Devolve { motor, texto } (texto no formato do acervo, uma página por imagem) ou
 * { motor, erro }. `motor` null = este computador não tem leitor.
 */
export async function ocr(arquivo) {
    const m = await motorDeOcr();
    if (!m) return { motor: null, erro: 'Este computador não tem leitor de imagens (Windows 10 ou 11, ou o Tesseract instalado).' };
    const dirTemp = await fs.mkdtemp(path.join(os.tmpdir(), 'sigo-ocr-'));
    try {
        const ehPdf = /\.pdf$/i.test(arquivo);
        const paginas = (m === 'tesseract' ? await comTesseract(arquivo, ehPdf, dirTemp) : await comWindows(arquivo, dirTemp))
            .map((t) => String(t || '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n'));
        if (!paginas.some((t) => t.replace(/\s/g, '').length >= 10)) return { motor: m, erro: 'O leitor não achou texto na imagem.' };
        return { motor: m, texto: { versao: 2, paginas: paginas.map((t, i) => ({ n: i + 1, blocos: t ? [{ t: 'p', texto: t }] : [] })) } };
    } catch (e) {
        return { motor: m, erro: `O leitor de imagens (${m === 'windows' ? 'Windows' : 'Tesseract'}) falhou: ${e.message}`.slice(0, 300) };
    } finally {
        await fs.rm(dirTemp, { recursive: true, force: true }).catch(() => undefined);
    }
}
