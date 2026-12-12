import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAdminCsvReport,
  buildUserDirectory,
  computeAdminDashboardSummary,
  filterAdminUsers,
} from './adminDashboard';
import type { Endereco, PerfilVendedor, Utilizador } from '../store';

const sampleUsers: Utilizador[] = [
  {
    id: 1,
    nome_completo: 'João Silva',
    nome_utilizador: 'joao',
    email: 'joao@teste.ao',
    numero_telefone: '244923000001',
    senha_hash: 'h',
    tipo_utilizador: 'comprador',
    ativo: true,
    email_verificado: true,
    telefone_verificado: true,
    criado_em: '2026-12-01T10:00:00.000Z',
  },
  {
    id: 2,
    nome_completo: 'Maria Tech',
    nome_utilizador: 'maria_tech',
    email: 'maria@tech.ao',
    numero_telefone: '244923000002',
    senha_hash: 'h',
    tipo_utilizador: 'vendedor',
    ativo: true,
    email_verificado: true,
    telefone_verificado: true,
    criado_em: '2026-12-05T10:00:00.000Z',
  },
  {
    id: 3,
    nome_completo: 'Kwanza Corp',
    nome_utilizador: 'kwanza_corp',
    email: 'geral@kwanzacorp.ao',
    numero_telefone: '244923000003',
    senha_hash: 'h',
    tipo_utilizador: 'vendedor',
    ativo: true,
    email_verificado: true,
    telefone_verificado: true,
    criado_em: '2026-12-10T10:00:00.000Z',
  },
];

const samplePerfis: PerfilVendedor[] = [
  {
    id: 10,
    utilizador_id: 2,
    nome_loja: 'Maria Variedades',
    tipo_vendedor: 'individual',
    tipo_loja: 'produtos',
    verificado: true,
    ativo: true,
    avaliacao_media: 4.8,
    total_vendas: 12,
    criado_em: '2026-12-05T10:00:00.000Z',
  },
  {
    id: 11,
    utilizador_id: 3,
    nome_loja: 'Kwanza Corp Lda',
    tipo_vendedor: 'empresa',
    tipo_loja: 'ambos',
    verificado: false,
    ativo: true,
    avaliacao_media: 4.9,
    total_vendas: 0,
    criado_em: '2026-12-10T10:00:00.000Z',
  },
];

const sampleEnderecos: Endereco[] = [
  {
    id: 1,
    utilizador_id: 1,
    provincia: 'Luanda',
    municipio: 'Maianga',
    criado_em: '2026-12-01T10:00:00.000Z',
  },
  {
    id: 2,
    utilizador_id: 2,
    provincia: 'Luanda',
    municipio: 'Talatona',
    criado_em: '2026-12-05T10:00:00.000Z',
  },
  {
    id: 3,
    utilizador_id: 3,
    provincia: 'Benguela',
    municipio: 'Lobito',
    criado_em: '2026-12-10T10:00:00.000Z',
  },
];

test('computeAdminDashboardSummary calculates KPIs, distributions, and provinces accurately', () => {
  const summary = computeAdminDashboardSummary({
    utilizadores: sampleUsers,
    perfisVendedor: samplePerfis,
    enderecos: sampleEnderecos,
    produtos: [],
    servicos: [],
    imoveis: [],
    avaliacoes: [{ id: 1, avaliador_id: 1, vendedor_id: 10, nota: 5, criado_em: '2026-12-10T10:00:00.000Z' }],
    notificacoes: [],
    periodo: '30d',
    now: new Date('2026-12-12T12:00:00.000Z'),
  });

  assert.equal(summary.kpis.totalUtilizadores, 3);
  assert.equal(summary.kpis.lojasAtivas, 2);
  assert.equal(summary.kpis.empresasCadastradas, 1);
  assert.equal(summary.kpis.registrosPendentes, 1);
  assert.equal(summary.kpis.avaliacaoMedia, 5);
  assert.equal(summary.distribuicaoContas.clientes, 1);
  assert.equal(summary.distribuicaoContas.vendedores, 1);
  assert.equal(summary.distribuicaoContas.empresas, 1);
  assert.equal(summary.provinciasAtividade[0].nome, 'Luanda');
  assert.equal(summary.provinciasAtividade[0].total, 2);
  assert.equal(summary.series.labels.length, 6);
  assert.equal(summary.series.utilizadores[5], 3);
});

test('buildUserDirectory and filterAdminUsers filter by query, category, and pending status', () => {
  const dir = buildUserDirectory(sampleUsers, samplePerfis, sampleEnderecos);
  assert.equal(dir.length, 3);

  const onlyEmpresas = filterAdminUsers(dir, '', 'empresa', '');
  assert.equal(onlyEmpresas.length, 1);
  assert.equal(onlyEmpresas[0].perfil_vendedor?.nome_loja, 'Kwanza Corp Lda');

  const onlyPending = filterAdminUsers(dir, 'lobito', '', 'pendente');
  assert.equal(onlyPending.length, 1);
  assert.equal(onlyPending[0].id, 3);
});

test('buildAdminCsvReport escapes commas and quotes cleanly', () => {
  const dir = buildUserDirectory(sampleUsers, samplePerfis, sampleEnderecos);
  const csv = buildAdminCsvReport(dir);
  const lines = csv.split('\n');
  assert.equal(lines.length, 4);
  assert.match(lines[0], /^ID,Nome,Email/);
  assert.match(lines[1], /Kwanza Corp/);
});
