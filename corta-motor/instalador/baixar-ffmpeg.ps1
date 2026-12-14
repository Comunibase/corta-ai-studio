<#
Baixa o FFmpeg Windows (build LGPL do BtbN) e deixa só o necessário
em bin/: ffmpeg.exe, ffprobe.exe e LICENSE.txt.

Licença: build LGPL — pode redistribuir os binários mantendo a
licença junto (bin/LICENSE.txt vai no instalador). Não usar build
GPL sem cumprir as obrigações da GPL.

Verificação: se $env:FFMPEG_SHA256 estiver definido, o download só
é aceito se o hash bater. Antes de vender, fixe a URL numa versão
datada e o hash correspondente (a URL "latest" muda).
#>
$ErrorActionPreference = "Stop"
$Url = if ($env:FFMPEG_URL) { $env:FFMPEG_URL } else {
  "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-lgpl.zip"
}
$Raiz = Split-Path -Parent $PSScriptRoot
$Bin = Join-Path $Raiz "bin"
$Zip = Join-Path $env:TEMP "ffmpeg-win64-lgpl.zip"
$Extraido = Join-Path $env:TEMP "ffmpeg-extraido"

Write-Host "Baixando FFmpeg (LGPL) de $Url"
Invoke-WebRequest -Uri $Url -OutFile $Zip

$Hash = (Get-FileHash $Zip -Algorithm SHA256).Hash.ToLower()
Write-Host "SHA256 do download: $Hash"
if ($env:FFMPEG_SHA256 -and $Hash -ne $env:FFMPEG_SHA256.ToLower()) {
  throw "Hash do FFmpeg nao confere. Esperado $($env:FFMPEG_SHA256), veio $Hash. Download descartado."
}

if (Test-Path $Extraido) { Remove-Item $Extraido -Recurse -Force }
Expand-Archive $Zip -DestinationPath $Extraido
New-Item -ItemType Directory -Force $Bin | Out-Null
foreach ($nome in @("ffmpeg.exe", "ffprobe.exe")) {
  $origem = Get-ChildItem $Extraido -Recurse -Filter $nome | Select-Object -First 1
  if (-not $origem) { throw "$nome nao encontrado no pacote baixado." }
  Copy-Item $origem.FullName (Join-Path $Bin $nome) -Force
}
$licenca = Get-ChildItem $Extraido -Recurse -Filter "LICENSE*" | Select-Object -First 1
if ($licenca) { Copy-Item $licenca.FullName (Join-Path $Bin "LICENSE.txt") -Force }

& (Join-Path $Bin "ffmpeg.exe") -version | Select-Object -First 1
Write-Host "FFmpeg pronto em $Bin"
