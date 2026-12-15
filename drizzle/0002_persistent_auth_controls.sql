ALTER TABLE codigos_verificacao ADD COLUMN IF NOT EXISTS tentativas INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS rate_limit_eventos (
  id SERIAL PRIMARY KEY,
  chave TEXT NOT NULL,
  criado_em BIGINT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS rate_limit_eventos_chave_criado_em_idx
  ON rate_limit_eventos (chave, criado_em);
