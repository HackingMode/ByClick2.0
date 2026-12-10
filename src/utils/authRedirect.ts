export interface AuthRedirectUser {
  tipo_utilizador?: string | null;
  tipo_vendedor?: string | null;
  perfil_vendedor?: {
    tipo_vendedor?: string | null;
  } | null;
}

export function isEmpresaAccount(user: AuthRedirectUser | null | undefined): boolean {
  if (!user || typeof user !== 'object') return false;
  return (
    user.tipo_utilizador === 'empresa' ||
    user.tipo_vendedor === 'empresa' ||
    user.perfil_vendedor?.tipo_vendedor === 'empresa'
  );
}

export function resolveAccountPanelUrl(
  user: AuthRedirectUser | null | undefined,
  panelsPrefix = '../paineis/'
): string {
  if (isEmpresaAccount(user)) {
    return `${panelsPrefix}painel_empresa/painel_empresa.html`;
  }
  if (user?.tipo_utilizador === 'admin') {
    return `${panelsPrefix}painel_admin/painel_admin.html`;
  }
  if (user?.tipo_utilizador === 'vendedor') {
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
  if (user?.tipo_utilizador === 'admin') {
    return '../paineis/painel_admin/painel_admin.html';
  }
  if (user?.tipo_utilizador === 'vendedor') {
    return '../paineis/painel_vendedor/painel_vendedor.html';
  }
  return '../vitrine/';
}
