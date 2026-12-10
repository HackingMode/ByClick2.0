import test from 'node:test';
import assert from 'node:assert/strict';
import { store } from '../store.js';
import { needsProvinciasSync } from './persistence.js';

test('store seeds all 21 provinces and 326 municipalities cleanly', () => {
  assert.equal(store.provincias.length, 21);
  assert.equal(store.municipios.length, 326);
  const demoVendor = store.enderecos.find((e) => e.utilizador_id === 2);
  assert.equal(demoVendor?.municipio, 'Ingombota');
});

test('needsProvinciasSync detects legacy 18-province data and skips sync when up-to-date', () => {
  const expectedProvs = store.provincias;
  const expectedMuns = store.municipios;

  assert.equal(needsProvinciasSync(expectedProvs, expectedMuns, expectedProvs, expectedMuns), false);
  assert.equal(
    needsProvinciasSync(
      expectedProvs.slice(0, 18),
      expectedMuns.slice(0, 164),
      expectedProvs,
      expectedMuns
    ),
    true
  );

  // Same counts, different municipality name -> still triggers sync
  const alteredMuns = expectedMuns.map((m, idx) => (idx === 0 ? { ...m, nome: 'Antigo' } : m));
  assert.equal(needsProvinciasSync(expectedProvs, alteredMuns, expectedProvs, expectedMuns), true);
});

test('store.hydrate updates collections and computes safe nextIds across tables and nested arrays', () => {
  const snapshot = {
    provincias: [...store.provincias],
    municipios: [...store.municipios],
    utilizadores: [...store.utilizadores],
    enderecos: [...store.enderecos],
    perfisVendedor: [...store.perfisVendedor],
    categorias: [...store.categorias],
    produtos: [...store.produtos],
    servicos: [...store.servicos],
    pedidos: [...store.pedidos],
    pedidosServico: [...store.pedidosServico],
    avaliacoes: [...store.avaliacoes],
    notificacoes: [...store.notificacoes],
    pedidosPromocao: [...store.pedidosPromocao],
    codigosVerificacao: [...store.codigosVerificacao],
    codigosPreRegisto: [...store.codigosPreRegisto],
    imoveis: [...store.imoveis],
    propostasImovel: [...store.propostasImovel],
  };

  try {
    store.hydrate({
      provincias: [{ id: 10, nome: 'Luanda' }],
      municipios: [{ id: 25, provincia_id: 10, nome: 'Talatona' }],
      utilizadores: [
        {
          id: 42,
          nome_completo: 'Teste Persistência',
          nome_utilizador: 'teste_persistencia',
          email: 'teste@persistencia.ao',
          numero_telefone: '244923111222',
          senha_hash: 'hash',
          tipo_utilizador: 'vendedor',
          ativo: true,
          email_verificado: true,
          telefone_verificado: true,
          criado_em: '2026-12-08T00:00:00.000Z',
        },
      ],
      enderecos: [],
      perfisVendedor: [],
      categorias: [],
      produtos: [
        {
          id: 77,
          vendedor_id: 9,
          nome: 'Produto Persistido',
          preco: 10000,
          stock: 3,
          ativo: true,
          destaque: false,
          avaliacao_media: 5,
          total_avaliacoes: 1,
          criado_em: '2026-12-08T00:00:00.000Z',
          imagens: [{ id: 99, url: '/imagens/demo/phone.jpg', principal: true }],
        },
      ],
      servicos: [],
      pedidos: [],
      pedidosServico: [],
      avaliacoes: [],
      notificacoes: [],
      pedidosPromocao: [],
      codigosVerificacao: [],
      codigosPreRegisto: [],
      imoveis: [],
      propostasImovel: [],
    });

    assert.equal(store.utilizadores.length, 1);
    assert.equal(store.genId('utilizador'), 43);
    assert.equal(store.genId('produto'), 78);
    assert.equal(store.genId('imagem'), 100);
    assert.equal(store.genId('pedido'), 1);
  } finally {
    store.hydrate(snapshot);
  }
});
