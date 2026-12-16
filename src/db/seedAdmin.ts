import '../env.js';
import 'dotenv/config';
import { createPool, hasSqlConfig } from './index.js';
import { ensureAdminInPostgres, promoteExtraAdminsInPostgres, PRIMARY_ADMIN_CONFIG } from './adminSeed.js';

async function main() {
  if (!hasSqlConfig()) {
    console.error('ERRO: Variáveis SQL_HOST, SQL_USER/SQL_ADMIN_USER, SQL_PASSWORD/SQL_ADMIN_PASSWORD e SQL_DB_NAME não configuradas no .env.');
    process.exit(1);
  }

  try {
    const status = await ensureAdminInPostgres();
    console.log(
      `Admin ${PRIMARY_ADMIN_CONFIG.email} sincronizado com sucesso na base de dados (${status}).`
    );
    const extraStatus = await promoteExtraAdminsInPostgres();
    console.log(`Administradores adicionais: ${JSON.stringify(extraStatus)}.`);
  } finally {
    await createPool().end();
  }
}

main().catch((err) => {
  console.error('Erro ao configurar administrador na base de dados:', err);
  process.exit(1);
});
