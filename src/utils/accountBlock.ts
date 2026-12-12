export const BYCLICK_SUPPORT_WHATSAPP_DIGITS = '244928144032';
export const BYCLICK_SUPPORT_WHATSAPP_DISPLAY = '+244 928 144 032';
export const ACCOUNT_BLOCKED_CODE = 'ACCOUNT_BLOCKED';
export const ACCOUNT_BLOCKED_MESSAGE =
  'A sua conta foi bloqueada por violar as políticas de privacidade ou de utilização da plataforma ByClick. Permanecerá bloqueada até ser desbloqueada pelo administrador.';

export interface AccountBlockedPayload {
  code: string;
  detail: string;
  support_whatsapp: string;
  support_whatsapp_display: string;
  support_whatsapp_url: string;
}

export function buildAccountBlockedPayload(identificador?: string | null): AccountBlockedPayload {
  const cleanId = String(identificador || '').trim();
  const texto = cleanId
    ? `Olá equipa ByClick, a minha conta (${cleanId}) foi bloqueada na plataforma e gostaria de solicitar análise para a sua recuperação.`
    : 'Olá equipa ByClick, a minha conta foi bloqueada na plataforma e gostaria de solicitar análise para a sua recuperação.';

  return {
    code: ACCOUNT_BLOCKED_CODE,
    detail: ACCOUNT_BLOCKED_MESSAGE,
    support_whatsapp: BYCLICK_SUPPORT_WHATSAPP_DIGITS,
    support_whatsapp_display: BYCLICK_SUPPORT_WHATSAPP_DISPLAY,
    support_whatsapp_url: `https://wa.me/${BYCLICK_SUPPORT_WHATSAPP_DIGITS}?text=${encodeURIComponent(texto)}`,
  };
}

export function isAccountActive(user?: { ativo?: boolean | null } | null): boolean {
  return Boolean(user && user.ativo !== false);
}

export function isListingOwnerActive(
  loja?: { ativo?: boolean | null } | null,
  dono?: { ativo?: boolean | null } | null
): boolean {
  if (loja && loja.ativo === false) return false;
  if (dono && dono.ativo === false) return false;
  return true;
}
