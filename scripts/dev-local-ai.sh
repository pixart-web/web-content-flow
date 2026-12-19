#!/bin/sh
# Development server that generates with the local AI runtime (Ollama), the
# way the desktop app does, instead of the MOCK provider `pnpm dev` uses.
# Starts the generation worker next to Next.js and stops it on exit.
#
#   pnpm dev:local-ai                 # port 4398, gemma4:12b-it-qat, bge-m3
#   PORT=4500 AI_OLLAMA_MODEL=... pnpm dev:local-ai
#
# It never downloads a model: if one is missing it stops and says which.
# Everything stays on this machine (Ollama on loopback).
set -eu

PORT="${PORT:-4398}"
OLLAMA="${AI_OLLAMA_BASE_URL:-http://127.0.0.1:11434}"
MODEL="${AI_OLLAMA_MODEL:-gemma4:12b-it-qat}"
EMBEDDING="${KNOWLEDGE_EMBEDDING_MODEL:-bge-m3}"

case "$OLLAMA" in
  http://127.0.0.1:* | http://localhost:*) ;;
  *) echo "AI_OLLAMA_BASE_URL must be a loopback address, got $OLLAMA" >&2; exit 1 ;;
esac

tags=$(curl -fsS --max-time 5 "$OLLAMA/api/tags") || {
  echo "Ollama is not answering at $OLLAMA. Start it, then retry." >&2
  exit 1
}
for wanted in "$MODEL" "$EMBEDDING"; do
  case "$wanted" in *:*) name="$wanted" ;; *) name="$wanted:latest" ;; esac
  printf '%s' "$tags" | grep -q "\"name\":\"$name\"" || {
    echo "Model $wanted is not installed in Ollama. Install it yourself (this script never downloads models)." >&2
    exit 1
  }
done

export PORT
export NEXT_PUBLIC_APP_URL="http://127.0.0.1:$PORT"
export AUTH_URL="$NEXT_PUBLIC_APP_URL"
export EMAIL_PROVIDER=MOCK
export AI_PROVIDER_DEFAULT=LOCAL
export AI_REAL_GENERATION_ENABLED=true
export AI_FAKE_OPENAI_ENABLED=false
export AI_OLLAMA_BASE_URL="$OLLAMA"
export AI_OLLAMA_MODEL="$MODEL"
export AI_OLLAMA_STRUCTURED_MODE="${AI_OLLAMA_STRUCTURED_MODE:-native_schema}"
export AI_OLLAMA_THINK=false
export KNOWLEDGE_EMBEDDING_MODEL="$EMBEDDING"
# One generation at a time: the runtime may be shared with other local apps.
export AI_MAX_CONCURRENT_REQUESTS="${AI_MAX_CONCURRENT_REQUESTS:-1}"

pnpm run worker &
worker=$!
trap 'kill "$worker" 2>/dev/null || true' EXIT INT TERM

echo "Local AI: $MODEL (embeddings $EMBEDDING) via $OLLAMA, worker pid $worker"
pnpm exec next dev --port "$PORT" --hostname 127.0.0.1
