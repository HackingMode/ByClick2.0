CREATE TABLE "avaliacoes" (
	"id" serial PRIMARY KEY NOT NULL,
	"avaliador_id" integer NOT NULL,
	"vendedor_id" integer NOT NULL,
	"produto_id" integer,
	"servico_id" integer,
	"nota" integer NOT NULL,
	"comentario" text,
	"criado_em" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "categorias" (
	"id" serial PRIMARY KEY NOT NULL,
	"nome" text NOT NULL,
	"descricao" text,
	"icone_url" text,
	"tipo" text DEFAULT 'produto' NOT NULL,
	"categoria_pai_id" integer,
	"status" text DEFAULT 'ativo' NOT NULL,
	"ordem" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "codigos_pre_registo" (
	"id" serial PRIMARY KEY NOT NULL,
	"tipo" text NOT NULL,
	"destino" text NOT NULL,
	"codigo_hash" text NOT NULL,
	"expira_em" double precision NOT NULL,
	"tentativas" integer DEFAULT 0 NOT NULL,
	"verificado" boolean DEFAULT false NOT NULL,
	"usado" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "codigos_verificacao" (
	"id" serial PRIMARY KEY NOT NULL,
	"utilizador_id" integer NOT NULL,
	"codigo" text NOT NULL,
	"tipo" text NOT NULL,
	"expira_em" double precision NOT NULL,
	"usado" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "enderecos" (
	"id" serial PRIMARY KEY NOT NULL,
	"utilizador_id" integer NOT NULL,
	"provincia" text NOT NULL,
	"municipio" text NOT NULL,
	"bairro" text,
	"endereco_completo" text,
	"latitude" double precision,
	"longitude" double precision,
	"nif" text,
	"criado_em" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "imoveis" (
	"id" serial PRIMARY KEY NOT NULL,
	"vendedor_id" integer NOT NULL,
	"titulo" text NOT NULL,
	"descricao" text,
	"preco" double precision NOT NULL,
	"moeda" text DEFAULT 'AOA' NOT NULL,
	"finalidade" text DEFAULT 'venda' NOT NULL,
	"tipo_imovel" text DEFAULT 'apartamento' NOT NULL,
	"tipologia" text,
	"quartos" integer,
	"casas_de_banho" integer,
	"area_m2" double precision,
	"provincia" text,
	"municipio" text,
	"bairro" text,
	"endereco_completo" text,
	"latitude" double precision,
	"longitude" double precision,
	"ativo" boolean DEFAULT true NOT NULL,
	"destaque" boolean DEFAULT false NOT NULL,
	"avaliacao_media" double precision DEFAULT 0 NOT NULL,
	"total_avaliacoes" integer DEFAULT 0 NOT NULL,
	"criado_em" text NOT NULL,
	"atualizado_em" text NOT NULL,
	"imagens" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "municipios" (
	"id" serial PRIMARY KEY NOT NULL,
	"provincia_id" integer NOT NULL,
	"nome" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notificacoes" (
	"id" serial PRIMARY KEY NOT NULL,
	"utilizador_id" integer NOT NULL,
	"titulo" text NOT NULL,
	"mensagem" text NOT NULL,
	"lida" boolean DEFAULT false NOT NULL,
	"tipo" text DEFAULT 'sistema' NOT NULL,
	"criado_em" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pedidos" (
	"id" serial PRIMARY KEY NOT NULL,
	"comprador_id" integer NOT NULL,
	"numero_pedido" text NOT NULL,
	"status" text DEFAULT 'pendente' NOT NULL,
	"status_pagamento" text DEFAULT 'pendente' NOT NULL,
	"valor_subtotal" double precision DEFAULT 0 NOT NULL,
	"valor_entrega" double precision DEFAULT 0 NOT NULL,
	"valor_total" double precision DEFAULT 0 NOT NULL,
	"moeda" text DEFAULT 'AOA' NOT NULL,
	"endereco_entrega_provincia" text,
	"endereco_entrega_municipio" text,
	"endereco_entrega_bairro" text,
	"notas" text,
	"criado_em" text NOT NULL,
	"atualizado_em" text NOT NULL,
	"itens" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"pagamento" jsonb
);
--> statement-breakpoint
CREATE TABLE "pedidos_promocao" (
	"id" serial PRIMARY KEY NOT NULL,
	"vendedor_id" integer NOT NULL,
	"mensagem_solicitacao" text,
	"status" text DEFAULT 'pendente' NOT NULL,
	"observacoes_admin" text,
	"criado_em" text NOT NULL,
	"atualizado_em" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pedidos_servico" (
	"id" serial PRIMARY KEY NOT NULL,
	"comprador_id" integer NOT NULL,
	"servico_id" integer NOT NULL,
	"numero_pedido" text NOT NULL,
	"status" text DEFAULT 'pendente' NOT NULL,
	"status_pagamento" text DEFAULT 'pendente' NOT NULL,
	"data_agendada" text,
	"descricao_necessidade" text,
	"valor_acordado" double precision DEFAULT 0 NOT NULL,
	"moeda" text DEFAULT 'AOA' NOT NULL,
	"criado_em" text NOT NULL,
	"atualizado_em" text NOT NULL,
	"pagamento" jsonb
);
--> statement-breakpoint
CREATE TABLE "perfis_vendedor" (
	"id" serial PRIMARY KEY NOT NULL,
	"utilizador_id" integer NOT NULL,
	"nome_loja" text NOT NULL,
	"descricao_loja" text,
	"logo_loja_url" text,
	"tipo_vendedor" text DEFAULT 'individual' NOT NULL,
	"tipo_loja" text DEFAULT 'ambos' NOT NULL,
	"whatsapp" text,
	"numero_bi" text,
	"foto_rosto_url" text,
	"certidao_comercial_url" text,
	"aceitou_termos" boolean DEFAULT true,
	"verificado" boolean DEFAULT false NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"avaliacao_media" double precision DEFAULT 0 NOT NULL,
	"total_vendas" integer DEFAULT 0 NOT NULL,
	"iban" text,
	"criado_em" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "produtos" (
	"id" serial PRIMARY KEY NOT NULL,
	"vendedor_id" integer NOT NULL,
	"categoria_id" integer,
	"nome" text NOT NULL,
	"descricao" text,
	"preco" double precision NOT NULL,
	"preco_promocional" double precision,
	"stock" integer DEFAULT 0 NOT NULL,
	"sku" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"destaque" boolean DEFAULT false NOT NULL,
	"avaliacao_media" double precision DEFAULT 0 NOT NULL,
	"total_avaliacoes" integer DEFAULT 0 NOT NULL,
	"criado_em" text NOT NULL,
	"imagens" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "propostas_imovel" (
	"id" serial PRIMARY KEY NOT NULL,
	"imovel_id" integer NOT NULL,
	"comprador_id" integer NOT NULL,
	"mensagem" text NOT NULL,
	"valor_proposto" double precision,
	"status" text DEFAULT 'pendente' NOT NULL,
	"criado_em" text NOT NULL,
	"atualizado_em" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "provincias" (
	"id" serial PRIMARY KEY NOT NULL,
	"nome" text NOT NULL,
	CONSTRAINT "provincias_nome_unique" UNIQUE("nome")
);
--> statement-breakpoint
CREATE TABLE "servicos" (
	"id" serial PRIMARY KEY NOT NULL,
	"vendedor_id" integer NOT NULL,
	"categoria_id" integer,
	"nome" text NOT NULL,
	"descricao" text,
	"preco_base" double precision NOT NULL,
	"duracao_estimada" text,
	"raio_atuacao_km" double precision,
	"locais_prestacao" jsonb,
	"disponivel_online" boolean DEFAULT false NOT NULL,
	"disponivel_presencial" boolean DEFAULT true NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"destaque" boolean DEFAULT false NOT NULL,
	"avaliacao_media" double precision DEFAULT 0 NOT NULL,
	"total_avaliacoes" integer DEFAULT 0 NOT NULL,
	"criado_em" text NOT NULL,
	"imagens" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "utilizadores" (
	"id" serial PRIMARY KEY NOT NULL,
	"uid" text,
	"nome_completo" text NOT NULL,
	"nome_utilizador" text NOT NULL,
	"email" text NOT NULL,
	"numero_telefone" text NOT NULL,
	"senha_hash" text NOT NULL,
	"data_nascimento" text,
	"genero" text,
	"foto_perfil_url" text,
	"tipo_utilizador" text DEFAULT 'comprador' NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"email_verificado" boolean DEFAULT false NOT NULL,
	"telefone_verificado" boolean DEFAULT false NOT NULL,
	"criado_em" text NOT NULL,
	"ultimo_login" text,
	CONSTRAINT "utilizadores_uid_unique" UNIQUE("uid"),
	CONSTRAINT "utilizadores_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "avaliacoes" ADD CONSTRAINT "avaliacoes_avaliador_id_utilizadores_id_fk" FOREIGN KEY ("avaliador_id") REFERENCES "public"."utilizadores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avaliacoes" ADD CONSTRAINT "avaliacoes_vendedor_id_perfis_vendedor_id_fk" FOREIGN KEY ("vendedor_id") REFERENCES "public"."perfis_vendedor"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "codigos_verificacao" ADD CONSTRAINT "codigos_verificacao_utilizador_id_utilizadores_id_fk" FOREIGN KEY ("utilizador_id") REFERENCES "public"."utilizadores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enderecos" ADD CONSTRAINT "enderecos_utilizador_id_utilizadores_id_fk" FOREIGN KEY ("utilizador_id") REFERENCES "public"."utilizadores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imoveis" ADD CONSTRAINT "imoveis_vendedor_id_perfis_vendedor_id_fk" FOREIGN KEY ("vendedor_id") REFERENCES "public"."perfis_vendedor"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "municipios" ADD CONSTRAINT "municipios_provincia_id_provincias_id_fk" FOREIGN KEY ("provincia_id") REFERENCES "public"."provincias"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notificacoes" ADD CONSTRAINT "notificacoes_utilizador_id_utilizadores_id_fk" FOREIGN KEY ("utilizador_id") REFERENCES "public"."utilizadores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_comprador_id_utilizadores_id_fk" FOREIGN KEY ("comprador_id") REFERENCES "public"."utilizadores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos_promocao" ADD CONSTRAINT "pedidos_promocao_vendedor_id_perfis_vendedor_id_fk" FOREIGN KEY ("vendedor_id") REFERENCES "public"."perfis_vendedor"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos_servico" ADD CONSTRAINT "pedidos_servico_comprador_id_utilizadores_id_fk" FOREIGN KEY ("comprador_id") REFERENCES "public"."utilizadores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos_servico" ADD CONSTRAINT "pedidos_servico_servico_id_servicos_id_fk" FOREIGN KEY ("servico_id") REFERENCES "public"."servicos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "perfis_vendedor" ADD CONSTRAINT "perfis_vendedor_utilizador_id_utilizadores_id_fk" FOREIGN KEY ("utilizador_id") REFERENCES "public"."utilizadores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "produtos" ADD CONSTRAINT "produtos_vendedor_id_perfis_vendedor_id_fk" FOREIGN KEY ("vendedor_id") REFERENCES "public"."perfis_vendedor"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "produtos" ADD CONSTRAINT "produtos_categoria_id_categorias_id_fk" FOREIGN KEY ("categoria_id") REFERENCES "public"."categorias"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "propostas_imovel" ADD CONSTRAINT "propostas_imovel_imovel_id_imoveis_id_fk" FOREIGN KEY ("imovel_id") REFERENCES "public"."imoveis"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "propostas_imovel" ADD CONSTRAINT "propostas_imovel_comprador_id_utilizadores_id_fk" FOREIGN KEY ("comprador_id") REFERENCES "public"."utilizadores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "servicos" ADD CONSTRAINT "servicos_vendedor_id_perfis_vendedor_id_fk" FOREIGN KEY ("vendedor_id") REFERENCES "public"."perfis_vendedor"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "servicos" ADD CONSTRAINT "servicos_categoria_id_categorias_id_fk" FOREIGN KEY ("categoria_id") REFERENCES "public"."categorias"("id") ON DELETE set null ON UPDATE no action;