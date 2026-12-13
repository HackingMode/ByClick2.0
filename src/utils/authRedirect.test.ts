import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isEmpresaAccount,
  resolveAccountPanelUrl,
  resolvePostLoginRedirect,
} from './authRedirect';

test('detecta conta empresa via tipo_vendedor, perfil_vendedor ou tipo_utilizador', () => {
  assert.equal(isEmpresaAccount({ tipo_utilizador: 'vendedor', tipo_vendedor: 'empresa' }), true);
  assert.equal(
    isEmpresaAccount({ tipo_utilizador: 'vendedor', perfil_vendedor: { tipo_vendedor: 'empresa' } }),
    true
  );
  assert.equal(isEmpresaAccount({ tipo_utilizador: 'empresa' }), true);
  assert.equal(isEmpresaAccount({ tipo_utilizador: 'vendedor', tipo_vendedor: 'individual' }), false);
  assert.equal(isEmpresaAccount({ tipo_utilizador: 'comprador', tipo_vendedor: null }), false);
});

test('redireciona conta empresa para o painel da empresa logo após iniciar sessão', () => {
  assert.equal(
    resolvePostLoginRedirect({ tipo_utilizador: 'vendedor', tipo_vendedor: 'empresa' }),
    '../paineis/painel_empresa/painel_empresa.html'
  );
  assert.equal(
    resolvePostLoginRedirect({
      tipo_utilizador: 'vendedor',
      perfil_vendedor: { tipo_vendedor: 'empresa' },
    }),
    '../paineis/painel_empresa/painel_empresa.html'
  );
});

test('mantém redirecionamento correto para vendedor individual, comprador e admin', () => {
  assert.equal(
    resolvePostLoginRedirect({ tipo_utilizador: 'vendedor', tipo_vendedor: 'individual' }),
    '../paineis/painel_vendedor/painel_vendedor.html'
  );
  assert.equal(
    resolvePostLoginRedirect({ tipo_utilizador: 'comprador', tipo_vendedor: null }),
    '../vitrine/'
  );
  assert.equal(
    resolvePostLoginRedirect({ tipo_utilizador: 'comprador', tipo_vendedor: null }, '../checkout/'),
    '../checkout/'
  );
  assert.equal(
    resolvePostLoginRedirect({ tipo_utilizador: 'admin', tipo_vendedor: null }),
    '../paineis/painel_admin/painel_admin.html'
  );
});

test('resolveAccountPanelUrl direciona cada tipo de conta para o respetivo painel', () => {
  assert.equal(
    resolveAccountPanelUrl({ tipo_utilizador: 'vendedor', tipo_vendedor: 'empresa' }),
    '../paineis/painel_empresa/painel_empresa.html'
  );
  assert.equal(
    resolveAccountPanelUrl({ tipo_utilizador: 'vendedor', tipo_vendedor: 'individual' }),
    '../paineis/painel_vendedor/painel_vendedor.html'
  );
  assert.equal(
    resolveAccountPanelUrl({ tipo_utilizador: 'comprador' }, 'paineis/'),
    'paineis/painel_comprador/painel_comprador.html'
  );
});

test('Anunciante unificado com perfil individual e empresa entra na Minha Conta sem perder acesso à empresa', () => {
  const dualUser = {
    tipo_utilizador: 'vendedor',
    papel_conta: 'anunciante',
    perfil_individual: { id: 1, tipo_vendedor: 'individual' },
    empresas: [{ id: 5, nome_loja: 'Minha Empresa Lda' }],
  };
  assert.equal(isEmpresaAccount(dualUser), false);
  assert.equal(resolvePostLoginRedirect(dualUser), '../paineis/painel_vendedor/painel_vendedor.html');
  assert.equal(resolveAccountPanelUrl(dualUser), '../paineis/painel_vendedor/painel_vendedor.html');
});

