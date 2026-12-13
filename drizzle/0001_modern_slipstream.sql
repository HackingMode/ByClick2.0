CREATE TABLE "conversas_chat" (
	"id" serial PRIMARY KEY NOT NULL,
	"comprador_id" integer NOT NULL,
	"vendedor_id" integer NOT NULL,
	"categoria" text DEFAULT 'produto' NOT NULL,
	"anuncio_id" integer NOT NULL,
	"titulo_anuncio" text NOT NULL,
	"preco_resumo" text,
	"modalidade_resumo" text,
	"imagem_anuncio_url" text,
	"ultima_mensagem" text,
	"ultima_mensagem_em" text NOT NULL,
	"nao_lidas_comprador" integer DEFAULT 0 NOT NULL,
	"nao_lidas_vendedor" integer DEFAULT 0 NOT NULL,
	"criado_em" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "empresa_membros" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"utilizador_id" integer NOT NULL,
	"papel" text DEFAULT 'funcionario' NOT NULL,
	"lojas_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "funcionarios_empresa" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"nome" text NOT NULL,
	"cargo" text NOT NULL,
	"especialidade" text,
	"telefone" text,
	"email" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lojas_empresa" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"nome" text NOT NULL,
	"provincia" text,
	"municipio" text,
	"bairro" text,
	"endereco_completo" text,
	"latitude" double precision,
	"longitude" double precision,
	"telefone" text,
	"whatsapp" text,
	"horario_funcionamento" text,
	"imagem_url" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"principal" boolean DEFAULT false NOT NULL,
	"criado_em" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mensagens_chat" (
	"id" serial PRIMARY KEY NOT NULL,
	"conversa_id" integer NOT NULL,
	"remetente_utilizador_id" integer NOT NULL,
	"remetente_papel" text DEFAULT 'comprador' NOT NULL,
	"tipo_mensagem" text DEFAULT 'texto' NOT NULL,
	"texto" text NOT NULL,
	"card_meta" jsonb,
	"criado_em" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "imoveis" ADD COLUMN "proprietario_tipo" text DEFAULT 'proprio' NOT NULL;--> statement-breakpoint
ALTER TABLE "imoveis" ADD COLUMN "autorizacao_terceiro_info" text;--> statement-breakpoint
ALTER TABLE "perfis_vendedor" ADD COLUMN "telefone_comercial" text;--> statement-breakpoint
ALTER TABLE "perfis_vendedor" ADD COLUMN "email_comercial" text;--> statement-breakpoint
ALTER TABLE "perfis_vendedor" ADD COLUMN "nif" text;--> statement-breakpoint
ALTER TABLE "perfis_vendedor" ADD COLUMN "provincia" text;--> statement-breakpoint
ALTER TABLE "perfis_vendedor" ADD COLUMN "municipio" text;--> statement-breakpoint
ALTER TABLE "perfis_vendedor" ADD COLUMN "bairro" text;--> statement-breakpoint
ALTER TABLE "perfis_vendedor" ADD COLUMN "endereco_completo" text;--> statement-breakpoint
ALTER TABLE "perfis_vendedor" ADD COLUMN "latitude" double precision;--> statement-breakpoint
ALTER TABLE "perfis_vendedor" ADD COLUMN "longitude" double precision;--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "lojas_stock" jsonb;--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "condicao" text DEFAULT 'novo' NOT NULL;--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "estado_disponibilidade" text DEFAULT 'disponivel' NOT NULL;--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "entrega_disponivel" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "entrega_gratuita" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "taxa_entrega" double precision;--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "zonas_entrega" text;--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "aceita_estafeta" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "recolha_disponivel" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "zona_preferencial" text;--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "ponto_encontro_fixo" text;--> statement-breakpoint
ALTER TABLE "produtos" ADD COLUMN "localizacao_publica" text;--> statement-breakpoint
ALTER TABLE "servicos" ADD COLUMN "funcionarios_ids" jsonb;--> statement-breakpoint
ALTER TABLE "conversas_chat" ADD CONSTRAINT "conversas_chat_comprador_id_utilizadores_id_fk" FOREIGN KEY ("comprador_id") REFERENCES "public"."utilizadores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversas_chat" ADD CONSTRAINT "conversas_chat_vendedor_id_perfis_vendedor_id_fk" FOREIGN KEY ("vendedor_id") REFERENCES "public"."perfis_vendedor"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "empresa_membros" ADD CONSTRAINT "empresa_membros_empresa_id_perfis_vendedor_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."perfis_vendedor"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "empresa_membros" ADD CONSTRAINT "empresa_membros_utilizador_id_utilizadores_id_fk" FOREIGN KEY ("utilizador_id") REFERENCES "public"."utilizadores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "funcionarios_empresa" ADD CONSTRAINT "funcionarios_empresa_empresa_id_perfis_vendedor_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."perfis_vendedor"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lojas_empresa" ADD CONSTRAINT "lojas_empresa_empresa_id_perfis_vendedor_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."perfis_vendedor"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensagens_chat" ADD CONSTRAINT "mensagens_chat_conversa_id_conversas_chat_id_fk" FOREIGN KEY ("conversa_id") REFERENCES "public"."conversas_chat"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensagens_chat" ADD CONSTRAINT "mensagens_chat_remetente_utilizador_id_utilizadores_id_fk" FOREIGN KEY ("remetente_utilizador_id") REFERENCES "public"."utilizadores"("id") ON DELETE cascade ON UPDATE no action;