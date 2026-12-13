export interface AuthRedirectUser {
  tipo_utilizador?: string | null;
  papel_conta?: string | null;
  tipo_vendedor?: string | null;
  perfil_vendedor?: {
    tipo_vendedor?: string | null;
  } | null;
  perfil_individual?: {
    id?: number | null;
    tipo_vendedor?: string | null;
  } | null;
  empresas?: Array<{
    id: number;
    nome_loja?: string;
  }> | null;
}

export function isEmpresaAccount(user: AuthRedirectUser | null | undefined): boolean {
  if (!user || typeof user !== 'object') return false;
  if (user.perfil_individual && user.perfil_individual.id) {
    return false;
  }
  return (
    user.tipo_utilizador === 'empresa' ||
    user.tipo_vendedor === 'empresa' ||
    user.perfil_vendedor?.tipo_vendedor === 'empresa' ||
    (Array.isArray(user.empresas) && user.empresas.length > 0 && !user.perfil_individual)
  );
}

export function isAdvertiserAccount(user: AuthRedirectUser | null | undefined): boolean {
  if (!user || typeof user !== 'object') return false;
  return (
    user.tipo_utilizador === 'vendedor' ||
    user.tipo_utilizador === 'anunciante' ||
    user.papel_conta === 'anunciante' ||
    Boolean(user.perfil_individual) ||
    (Array.isArray(user.empresas) && user.empresas.length > 0)
  );
}

export function resolveAccountPanelUrl(
  user: AuthRedirectUser | null | undefined,
  panelsPrefix = '../paineis/'
): string {
  if (isEmpresaAccount(user)) {
    return `${panelsPrefix}painel_empresa/painel_empresa.html`;
  }
  if (user?.tipo_utilizador === 'admin' || user?.papel_conta === 'admin') {
    return `${panelsPrefix}painel_admin/painel_admin.html`;
  }
  if (isAdvertiserAccount(user)) {
    return `${panelsPrefix}painel_vendedor/painel_vendedor.html`;
  }
  return `${panelsPrefix}painel_comprador/painel_comprador.html`;
}

export function resolvePostLoginRedirect(
  user: AuthRedirectUser | null | undefined,
  requestedRedirect?: string | null
): string {
  if (requestedRedirect === '../checkout/' && !isEmpresaAccount(user)) {
    return '../checkout/';
  }
  if (isEmpresaAccount(user)) {
    return '../paineis/painel_empresa/painel_empresa.html';
  }
  if (user?.tipo_utilizador === 'admin' || user?.papel_conta === 'admin') {
    return '../paineis/painel_admin/painel_admin.html';
  }
  if (isAdvertiserAccount(user)) {
    return '../paineis/painel_vendedor/painel_vendedor.html';
  }
  return '../vitrine/';
}

