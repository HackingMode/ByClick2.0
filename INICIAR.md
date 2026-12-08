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

## Base de dados PostgreSQL (persistência)

Os utilizadores, empresas, vendedores, produtos, serviços, imóveis, localizações e pedidos ficam guardados de forma permanente em **PostgreSQL** via **Drizzle ORM** (substituindo as migrações antigas em Python/Alembic).

No ambiente local, instale o PostgreSQL, crie uma base de dados (ex.: `byclick`) e configure as variáveis no `.env`:

```env
SECRET_KEY=uma_chave_secreta_longa
SQL_HOST=localhost
SQL_USER=postgres
SQL_PASSWORD=a_sua_password
SQL_DB_NAME=byclick
SQL_ADMIN_USER=postgres
SQL_ADMIN_PASSWORD=a_sua_password
```

Em seguida, instale as dependências do projeto e crie as tabelas no PostgreSQL executando:

```powershell
npm.cmd install
npm.cmd run db:push
```

> **Se usar uma versão mais antiga do PostgreSQL (ex.: PostgreSQL 9.4 / pgAdmin III)** e o `db:push` parar em `Pulling schema from database...`, use `npm.cmd run db:migrate` (ou gere a migração com `npx.cmd drizzle-kit generate --config=src/db/drizzle.config.ts` e aplique o ficheiro `.sql` da pasta `drizzle/`).

Na primeira chamada à API com a base de dados vazia, o servidor insere automaticamente os dados iniciais de demonstração; a partir daí, todas as contas e anúncios criados permanecem guardados mesmo após reiniciar o servidor.

---

## Variáveis de ambiente (`.env`)

O ficheiro `.env` permite configurar a porta (`3000` por defeito), a chave `SECRET_KEY` para manter sessões válidas entre reinícios, as credenciais PostgreSQL (`SQL_*`) e os provedores reais de e-mail (SMTP) ou SMS (Twilio). Copie `.env.example` para `.env` e preencha os valores desejados.
