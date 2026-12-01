<#
.SYNOPSIS
    Remove o atalho do Menu Iniciar e o comando `physicstex` do Windows.
.DESCRIPTION
    Não apaga a pasta do projeto nem as configurações em %APPDATA%\physicstex.
#>
$ErrorActionPreference = 'SilentlyContinue'

$LnkPath = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\PhysicsTEX.lnk'
if (Test-Path $LnkPath) {
    Remove-Item -Force $LnkPath
    Write-Host "Atalho removido: $LnkPath"
}

$BinDir = Join-Path $env:LOCALAPPDATA 'PhysicsTEX\bin'
if (Test-Path $BinDir) {
    Remove-Item -Recurse -Force $BinDir
    Write-Host "Comando removido: $BinDir"
}

$UserPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if ($UserPath -and $UserPath -like "*$BinDir*") {
    $Limpo = ($UserPath -split ';' | Where-Object { $_ -and $_ -ne $BinDir }) -join ';'
    [Environment]::SetEnvironmentVariable('Path', $Limpo, 'User')
}

Write-Host 'PhysicsTEX desinstalado. Para apagar também configurações e cache, remova %APPDATA%\physicstex e %LOCALAPPDATA%\physicstex.'
