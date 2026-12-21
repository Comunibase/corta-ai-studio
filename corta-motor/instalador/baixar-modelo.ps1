<# Baixa o modelo base do faster-whisper (142 MB) direto por HTTPS.
   O download automatico do Hugging Face pode travar no protocolo
   Xet em algumas redes; HTTPS direto e o caminho provado. #>
$ErrorActionPreference = "Stop"
$Raiz = Split-Path -Parent $PSScriptRoot
$Destino = Join-Path $Raiz "modelos\faster-whisper-base"
New-Item -ItemType Directory -Force $Destino | Out-Null
foreach ($f in @("config.json", "tokenizer.json", "vocabulary.txt", "model.bin")) {
  $alvo = Join-Path $Destino $f
  if (-not (Test-Path $alvo)) {
    Write-Host "Baixando $f..."
    Invoke-WebRequest "https://huggingface.co/Systran/faster-whisper-base/resolve/main/$f" -OutFile $alvo
  }
}
Write-Host "Modelo base pronto em $Destino"
