# ByClick Marketplace — Execução Local

Esta aplicação corre localmente num único servidor **Node.js + Express (`server.ts`)** que serve tanto a API (`/api/v1/*`) como todo o frontend e ficheiros CSS/fontes locais.

> **Nota importante:** A pasta antiga `back-end/` (Python / `uvicorn`) já não existe nesta versão. Execute todos os comandos na **raiz do projeto** (ex.: `C:\xampp\htdocs\ByClick2.0`).

---

## Pré-requisitos

- **Node.js 20+** (inclui `npm`) instalado no computador.

---

## Arranque rápido no Windows

Pode simplesmente fazer duplo clique no ficheiro `iniciar-local.bat` na raiz do projeto, ou executar no PowerShell:

```powershell
cd C:\xampp\htdocs\ByClick2.0
Copy-Item .env.example .env -ErrorAction SilentlyContinue
npm.cmd install
npm.cmd run dev
```

> **Se o PowerShell bloquear `npm` (`npm.ps1 cannot be loaded`):** use `npm.cmd install` e `npm.cmd run dev` (como acima), execute no **Prompt de Comando (CMD)**, ou libere scripts uma única vez no PowerShell com:
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`

Em seguida, abra no navegador:

- **http://localhost:3000**

---

## Arranque rápido no macOS / Linux

```bash
chmod +x iniciar-local.sh
./iniciar-local.sh
```

Ou manualmente:

```bash
cp -n .env.example .env
npm install
npm run dev
```

---

## Estilos CSS e recursos offline

Todos os estilos CSS (`byclick-fonts.css`, `byclick-tailwind.css`, Font Awesome, Leaflet e Chart.js) já estão guardados localmente dentro de `front-end/public/css/`, `front-end/public/fonts/` e `front-end/public/vendor/`.

Se alterar classes Tailwind nos ficheiros HTML/JS, pode recompilar o CSS local com:

```bash
npm run build:css
```

---

## Variáveis de ambiente (`.env`)

O ficheiro `.env` é opcional para uso local básico (o servidor usa a porta `3000` por defeito). Caso queira alterar a porta ou configurar envio real de e-mail (SMTP) ou SMS (Twilio), copie `.env.example` para `.env` e preencha os valores desejados.
