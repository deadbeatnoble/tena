$ErrorActionPreference = "Stop"
Set-Location "d:\Tena"
Get-Content .env | ForEach-Object {
  if ($_ -match "^\s*$" -or $_ -match "^\s*#") { return }
  $i = $_.IndexOf("=")
  if ($i -lt 1) { return }
  Set-Item -Path ("Env:" + $_.Substring(0, $i)) -Value $_.Substring($i + 1)
}
$env:LLM_PROVIDER = "ollama"
$env:LLM_MODEL = "qwen2.5:3b"
$env:EMBEDDING_PROVIDER = "ollama"
$env:EMBEDDING_MODEL = "nomic-embed-text"
$env:EMBEDDING_DIMENSIONS = "768"
$env:OLLAMA_BASE_URL = "http://127.0.0.1:11434"
$env:EMBEDDING_TIMEOUT_MS = "120000"
"provider=$($env:LLM_PROVIDER) embed=$($env:EMBEDDING_PROVIDER) model=$($env:EMBEDDING_MODEL)" | Out-File -FilePath "d:\Tena\tmp-neon-ingest.log" -Encoding utf8
if ($env:DATABASE_URL -match "neon\.tech") { "database=neon" | Out-File -FilePath "d:\Tena\tmp-neon-ingest.log" -Append -Encoding utf8 } else { "database=not-neon" | Out-File -FilePath "d:\Tena\tmp-neon-ingest.log" -Append -Encoding utf8 }
npm run ingest *>> "d:\Tena\tmp-neon-ingest.log"
"exit=$LASTEXITCODE" | Out-File -FilePath "d:\Tena\tmp-neon-ingest.log" -Append -Encoding utf8
