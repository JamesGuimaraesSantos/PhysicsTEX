<#
.SYNOPSIS
    Instala o PhysicsTEX no Windows para o usuário atual.
.DESCRIPTION
    Verifica Python 3.10+, instala o pywebview (janela nativa Edge WebView2),
    verifica o ambiente LaTeX (MiKTeX ou TeX Live), cria o atalho no Menu Iniciar
    e o comando `physicstex` no terminal.
#>
[CmdletBinding()]
param(
    [switch]$SemAtalho,
    [switch]$NaoPerguntar
)

$ErrorActionPreference = 'Stop'
$Aqui = Split-Path -Parent $MyInvocation.MyCommand.Path

function Achar-Python {
    foreach ($cand in @(
        (Join-Path $env:LOCALAPPDATA 'Programs\Python\Python313\python.exe'),
        (Join-Path $env:LOCALAPPDATA 'Programs\Python\Python312\python.exe'),
        (Join-Path $env:LOCALAPPDATA 'Programs\Python\Python311\python.exe'),
        (Join-Path $env:LOCALAPPDATA 'Programs\Python\Python310\python.exe')
    )) {
        if (Test-Path $cand) { return $cand }
    }
    $py = Get-Command python -ErrorAction SilentlyContinue
    if ($py -and $py.Source -notmatch 'WindowsApps\\python\.exe$') {
        return $py.Source
    }
    $pyLauncher = Get-Command py -ErrorAction SilentlyContinue
    if ($pyLauncher) {
        try {
            $exe = & py -3 -c "import sys; print(sys.executable)" 2>$null
            if ($exe -and (Test-Path $exe)) { return $exe.Trim() }
        } catch {}
    }
    return $null
}

Write-Host '== PhysicsTEX (Windows): verificando dependências' -ForegroundColor Cyan

$Python = Achar-Python
if (-not $Python) {
    Write-Host 'Python 3 não encontrado.' -ForegroundColor Yellow
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        $resp = if ($NaoPerguntar) { 'S' } else { Read-Host 'Instalar Python 3.12 via winget agora? [S/n]' }
        if ($resp -eq '' -or $resp -match '^[sSyY]') {
            winget install --id Python.Python.3.12 --exact --silent --accept-package-agreements --accept-source-agreements --scope user
            $Python = Achar-Python
        }
    }
}

if (-not $Python) {
    Write-Error 'Instale o Python 3.10+ (https://www.python.org/downloads/) e rode .\instalar.ps1 novamente.'
    exit 1
}

$PythonW = Join-Path (Split-Path -Parent $Python) 'pythonw.exe'
if (-not (Test-Path $PythonW)) { $PythonW = $Python }

Write-Host "Python encontrado: $Python" -ForegroundColor Green

Write-Host '== Verificando pywebview (janela nativa Edge WebView2)' -ForegroundColor Cyan
$temWebview = $false
try {
    & $Python -c "import webview" 2>$null
    if ($LASTEXITCODE -eq 0) { $temWebview = $true }
} catch {}

if (-not $temWebview) {
    Write-Host 'Instalando pywebview via pip...'
    & $Python -m pip install --upgrade pywebview
    if ($LASTEXITCODE -ne 0) {
        Write-Error 'Falha ao instalar o pywebview.'
        exit 1
    }
}

Write-Host '== Verificando LaTeX (MiKTeX / TeX Live)' -ForegroundColor Cyan
$temLatex = (Get-Command latexmk -ErrorAction SilentlyContinue) -and (Get-Command pdflatex -ErrorAction SilentlyContinue)
if ($temLatex) {
    Write-Host 'LaTeX (pdflatex + latexmk) encontrado!' -ForegroundColor Green
} else {
    Write-Host 'Aviso: pdflatex/latexmk não encontrados no PATH.' -ForegroundColor Yellow
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        $resp = if ($NaoPerguntar) { 'n' } else { Read-Host 'Deseja instalar o MiKTeX via winget agora? [s/N]' }
        if ($resp -match '^[sSyY]') {
            winget install --id MiKTeX.MiKTeX --exact --accept-package-agreements --accept-source-agreements
        }
    } else {
        Write-Host 'Instale o MiKTeX (https://miktex.org) ou TeX Live para compilar documentos .tex.'
    }
}

# Comando `physicstex` no PATH do usuário
$BinDir = Join-Path $env:LOCALAPPDATA 'PhysicsTEX\bin'
New-Item -ItemType Directory -Force -Path $BinDir | Out-Null

$CmdPath = Join-Path $BinDir 'physicstex.cmd'
@"
@echo off
start "" "$PythonW" "$Aqui\physicstex.pyw" %*
"@ | Set-Content -Path $CmdPath -Encoding ASCII

$UserPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if ($UserPath -notlike "*$BinDir*") {
    $NovoPath = if ($UserPath) { "$UserPath;$BinDir" } else { $BinDir }
    [Environment]::SetEnvironmentVariable('Path', $NovoPath, 'User')
    Write-Host "Adicionado ao PATH do usuário: $BinDir" -ForegroundColor Green
}

if (-not $SemAtalho) {
    Write-Host '== Criando atalho no Menu Iniciar' -ForegroundColor Cyan
    $StartMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
    $LnkPath = Join-Path $StartMenu 'PhysicsTEX.lnk'
    $Wsh = New-Object -ComObject WScript.Shell
    $Atalho = $Wsh.CreateShortcut($LnkPath)
    $Atalho.TargetPath = $PythonW
    $Atalho.Arguments = "`"$Aqui\physicstex.pyw`""
    $Atalho.WorkingDirectory = $Aqui
    $Atalho.Description = 'PhysicsTEX — Editor de LaTeX com PDF ao lado'
    $Ico = Join-Path $Aqui 'dados\icone.ico'
    if (Test-Path $Ico) { $Atalho.IconLocation = $Ico }
    $Atalho.Save()
    Write-Host "Atalho criado: $LnkPath" -ForegroundColor Green
}

Write-Host ''
Write-Host 'Pronto! Procure "PhysicsTEX" no Menu Iniciar ou rode: physicstex [pasta-do-projeto]' -ForegroundColor Green
Write-Host '(Mantenha esta pasta onde está, pois o atalho aponta para ela.)' -ForegroundColor DarkGray
