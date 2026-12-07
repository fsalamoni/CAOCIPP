# Instalador do Conector de PC do SIGO para Windows (docs/LABORATORIO.md 6.48; tools/conector-pc/README.md).
# Não precisa de administrador: tudo fica em %LOCALAPPDATA%\SIGO\Conector e no menu Iniciar da pessoa.
# O SIGO entrega um "Instalar Conector do SIGO.cmd" pronto (Meus computadores) que baixa e roda este arquivo:
#   powershell -NoProfile -ExecutionPolicy Bypass -Command "& ([scriptblock]::Create((irm SITE/laboratorio/instalar.ps1))) -Site SITE -Codigo X -Servidor URL"
# Também: -Pastas (só autorizar outra pasta) e -Remover (tirar do computador).
# O que faz: usa o Node.js do computador (22+) ou baixa o Node.js portátil oficial, conferido pelo SHA-256; baixa o
# conector do site do SIGO; pareia com o código; abre a janela de escolher pasta; liga o conector, escondido, agora e
# sempre que a pessoa entra no Windows (atalho em Inicializar).
param([string]$Site = '', [string]$Codigo = '', [string]$Servidor = '', [string]$Pasta = '', [switch]$Pastas, [switch]$Remover, [switch]$SemJanela)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
# Proxy da rede que pede login (erro 407, ex.: McAfee Web Gateway): entra com a conta do Windows já logada.
[Net.WebRequest]::DefaultWebProxy.Credentials = [Net.CredentialCache]::DefaultNetworkCredentials

$NodeVer = '24.23.0'
$NodeSha = @{ 'x64' = '7f8cb5585b380e593928948c25f94dedea987f5f5a8d51fbbf3b2a1511cc8772'; 'arm64' = 'aae1d7736df4a9ba8d29aa4e15690b067f3444d19c1988ffddc9edfa7e9fc348' }
$Dir = Join-Path $env:LOCALAPPDATA 'SIGO\Conector'
$Node = Join-Path $Dir 'node\node.exe'
$Conector = Join-Path $Dir 'conector-pc.mjs'
$Inicio = [Environment]::GetFolderPath('Startup')
$Menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'SIGO'

function Diz($t) { Write-Host ''; Write-Host "==> $t" -ForegroundColor Cyan }
function Falha($t) { Write-Host ''; Write-Host "Não deu certo: $t" -ForegroundColor Red; exit 1 }

function Parar {
    Get-CimInstance Win32_Process -Filter "Name='node.exe' OR Name='powershell.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -and $_.CommandLine.Contains($Dir) -and $_.ProcessId -ne $PID } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

function Atalho($arquivo, $alvo, $argumentos, $descricao, $estilo) {
    $w = New-Object -ComObject WScript.Shell
    $a = $w.CreateShortcut($arquivo)
    $a.TargetPath = $alvo; $a.Arguments = $argumentos; $a.WorkingDirectory = $Dir; $a.Description = $descricao; $a.WindowStyle = $estilo
    $a.Save()
}

if ($Remover) {
    Diz 'Tirando o Conector do SIGO deste computador'
    Parar
    Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $Inicio 'Conector do SIGO.lnk')
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $Menu
    Start-Sleep -Seconds 1
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $Dir, (Join-Path $env:USERPROFILE '.sigo-conector')
    Write-Host 'Pronto. Revogue também o computador no SIGO (Laboratório › Automação › Meus computadores).'
    exit 0
}

function EscolherPasta {
    if ($script:Pasta) { $p = $script:Pasta; $script:Pasta = ''; return $p }
    if ($SemJanela) { return '' }
    Add-Type -AssemblyName System.Windows.Forms
    $f = New-Object System.Windows.Forms.FolderBrowserDialog
    $f.Description = 'Escolha a pasta de trabalho que o Conector do SIGO pode usar (para o acervo: a mesma pasta cadastrada no SIGO). Cancelar = pular.'
    $f.ShowNewFolderButton = $false
    $dono = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true }
    if ($f.ShowDialog($dono) -eq [System.Windows.Forms.DialogResult]::OK) { return $f.SelectedPath }
    return ''
}

function AutorizarPastas {
    Diz 'Pasta de trabalho'
    Write-Host 'O conector só lê e mexe nas pastas que você autorizar aqui. Uma janela vai abrir para escolher a pasta.'
    # Pastas da rede que o SIGO deu a este computador: pergunta uma a uma.
    $pedidas = @(& $Node $Conector pastas pedidas | Where-Object { $_ })
    foreach ($p in $pedidas) {
        $sim = $SemJanela
        if (-not $SemJanela) {
            Add-Type -AssemblyName System.Windows.Forms
            $sim = ([System.Windows.Forms.MessageBox]::Show("O SIGO pediu para este computador ler a pasta:`n`n$p`n`nAutorizar?", 'Conector do SIGO', 'YesNo', 'Question') -eq 'Yes')
        }
        if ($sim) { & $Node $Conector pastas adicionar $p; if ($LASTEXITCODE -ne 0) { Write-Host "Não deu para autorizar $p." } }
    }
    while ($true) {
        $p = EscolherPasta
        if (-not $p) { break }
        & $Node $Conector pastas adicionar $p
        if ($LASTEXITCODE -ne 0) { Write-Host 'Essa pasta não foi aceita; escolha outra.' }
        if ($SemJanela) { break }
        Add-Type -AssemblyName System.Windows.Forms
        $mais = [System.Windows.Forms.MessageBox]::Show('Autorizar mais uma pasta?', 'Conector do SIGO', 'YesNo', 'Question')
        if ($mais -ne 'Yes') { break }
    }
}

if ($Pastas) {
    if (-not (Test-Path $Conector)) { Falha 'o conector não está instalado neste computador.' }
    AutorizarPastas
    exit 0
}

if (-not $Site -or -not $Codigo -or -not $Servidor) { Falha 'faltam o site, o código e o servidor: baixe o instalador de novo em Meus computadores.' }
$Site = $Site.TrimEnd('/')
New-Item -ItemType Directory -Force -Path $Dir | Out-Null

# 1) Node.js: o do computador (22+) ou o portátil oficial, conferido.
Diz 'Preparando o Node.js'
if (-not (Test-Path $Node)) {
    $sistema = Get-Command node.exe -ErrorAction SilentlyContinue
    $ok = $false
    if ($sistema) { & $sistema.Source -e 'process.exit(+process.versions.node.split(''.'')[0] >= 22 ? 0 : 1)'; $ok = ($LASTEXITCODE -eq 0) }
    if ($ok) {
        New-Item -ItemType Directory -Force -Path (Split-Path $Node) | Out-Null
        Copy-Item $sistema.Source $Node
        Write-Host "Usando o Node.js já instalado ($($sistema.Source))."
    } else {
        $arq = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
        $zip = Join-Path $Dir 'node.zip'
        Write-Host "Baixando o Node.js $NodeVer portátil (cerca de 35 MB, uma vez só)..."
        try { Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/v$NodeVer/node-v$NodeVer-win-$arq.zip" -OutFile $zip }
        catch { Falha 'não deu para baixar o Node.js de nodejs.org (a rede pode bloquear; peça à TI para liberar nodejs.org ou instalar o Node.js 22+).' }
        if ((Get-FileHash -Algorithm SHA256 $zip).Hash.ToLower() -ne $NodeSha[$arq]) { Remove-Item $zip; Falha 'o Node.js baixado não confere (SHA-256); nada foi instalado.' }
        $tmp = Join-Path $Dir 'node-tmp'
        Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $tmp, (Join-Path $Dir 'node')
        Expand-Archive -Path $zip -DestinationPath $tmp -Force
        Move-Item (Join-Path $tmp "node-v$NodeVer-win-$arq") (Join-Path $Dir 'node')
        Remove-Item -Recurse -Force $tmp, $zip
    }
}

# 2) O conector e este instalador, do site do SIGO.
Diz 'Baixando o conector do SIGO'
Parar
try {
    Invoke-WebRequest -UseBasicParsing -Uri "$Site/laboratorio/conector-pc.mjs" -OutFile $Conector
    Invoke-WebRequest -UseBasicParsing -Uri "$Site/laboratorio/instalar.ps1" -OutFile (Join-Path $Dir 'instalar.ps1')
} catch { Falha "não deu para baixar o conector de $Site." }
Set-Content -Path (Join-Path $Dir 'site.txt') -Value $Site -Encoding ASCII

# 3) Pareamento.
Diz 'Pareando com o SIGO'
# Proxy do sistema para o endereço do SIGO (também o de arquivo PAC). Havendo, o conector passa por ele com o curl
# do Windows e a conta já logada; sem proxy, "nenhum" limpa o de uma instalação anterior.
$Proxy = 'nenhum'
try {
    $u = [Uri]$Servidor
    $px = [Net.WebRequest]::GetSystemWebProxy().GetProxy($u)
    if ($px -and $px.Authority -ne $u.Authority -and (Get-Command curl.exe -ErrorAction SilentlyContinue)) { $Proxy = "$($px.Scheme)://$($px.Authority)" }
} catch { }
if ($Proxy -ne 'nenhum') { Write-Host "Rede com proxy: $Proxy (o conector entra com a sua conta do Windows)." }
& $Node $Conector parear $Codigo --servidor $Servidor --proxy $Proxy
if ($LASTEXITCODE -ne 0) { Falha 'o pareamento não deu certo. Se o código venceu, gere outro em Meus computadores e baixe o instalador de novo.' }

# 4) Pastas.
AutorizarPastas

# 5) Ligar agora e ao entrar no Windows, escondido. O iniciar.ps1 atualiza o conector e, se cair, volta em 30 s
#    (para se o computador for revogado no SIGO).
@'
$Dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
[Net.WebRequest]::DefaultWebProxy.Credentials = [Net.CredentialCache]::DefaultNetworkCredentials
$m = New-Object System.Threading.Mutex($false, 'Local\SIGO-Conector')
if (-not $m.WaitOne(0)) { exit 0 }
while ($true) {
    try {
        $site = (Get-Content (Join-Path $Dir 'site.txt') -ErrorAction Stop | Select-Object -First 1).Trim()
        $novo = Join-Path $Dir 'conector-pc.mjs.novo'
        Invoke-WebRequest -UseBasicParsing -TimeoutSec 60 -Uri "$site/laboratorio/conector-pc.mjs" -OutFile $novo
        if ((Get-Item $novo).Length -gt 0) { Move-Item -Force $novo (Join-Path $Dir 'conector-pc.mjs') }
    } catch { }
    & (Join-Path $Dir 'node\node.exe') (Join-Path $Dir 'conector-pc.mjs') *>> (Join-Path $Dir 'conector.log')
    if ($LASTEXITCODE -eq 2) { exit 0 }
    Start-Sleep -Seconds 30
}
'@ | Set-Content -Path (Join-Path $Dir 'iniciar.ps1') -Encoding UTF8

$ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$iniciar = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Dir\iniciar.ps1`""
Atalho (Join-Path $Inicio 'Conector do SIGO.lnk') $ps $iniciar 'Liga o Conector do SIGO ao entrar no Windows' 7
New-Item -ItemType Directory -Force -Path $Menu | Out-Null
Atalho (Join-Path $Menu 'Conector do SIGO - autorizar pasta.lnk') $ps "-NoProfile -ExecutionPolicy Bypass -File `"$Dir\instalar.ps1`" -Pastas" 'Autoriza outra pasta para o Conector do SIGO' 1
Atalho (Join-Path $Menu 'Conector do SIGO - remover.lnk') $ps "-NoProfile -ExecutionPolicy Bypass -File `"$Dir\instalar.ps1`" -Remover" 'Tira o Conector do SIGO deste computador' 1
Atalho (Join-Path $Menu 'Conector do SIGO - ligar.lnk') $ps $iniciar 'Liga o Conector do SIGO' 7

Diz 'Ligando o conector'
Start-Process -FilePath $ps -ArgumentList $iniciar -WindowStyle Hidden

Diz 'Pronto'
Write-Host 'O Conector do SIGO está ligado e volta sozinho quando você entrar no Windows. Ele aparece em'
Write-Host 'Laboratório › Automação › Meus computadores em alguns segundos.'
Write-Host 'No menu Iniciar, pasta SIGO: autorizar outra pasta, ligar ou remover o conector.'
