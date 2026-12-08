#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Erro: Node.js não encontrado. Instale o Node.js 20+ primeiro."
  exit 1
fi

if [ ! -f ".env" ] && [ -f ".env.example" ]; then
  cp .env.example .env
  echo "Ficheiro .env criado a partir de .env.example."
fi

if [ ! -d "node_modules" ]; then
  echo "A instalar dependências..."
  npm install
fi

echo "A iniciar ByClick em http://localhost:3000 ..."
npm run dev
