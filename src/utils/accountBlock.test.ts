import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCOUNT_BLOCKED_CODE,
  BYCLICK_SUPPORT_WHATSAPP_DIGITS,
  BYCLICK_SUPPORT_WHATSAPP_DISPLAY,
  buildAccountBlockedPayload,
  isAccountActive,
  isListingOwnerActive,
} from './accountBlock';

test('buildAccountBlockedPayload inclui mensagem de políticas e link WhatsApp da ByClick', () => {
  const payload = buildAccountBlockedPayload('empresa@exemplo.ao');
  assert.equal(payload.code, ACCOUNT_BLOCKED_CODE);
  assert.match(payload.detail, /políticas de privacidade ou de utilização/i);
  assert.match(payload.detail, /até ser desbloqueada pelo administrador/i);
  assert.equal(payload.support_whatsapp, BYCLICK_SUPPORT_WHATSAPP_DIGITS);
  assert.equal(payload.support_whatsapp_display, BYCLICK_SUPPORT_WHATSAPP_DISPLAY);
  assert.ok(payload.support_whatsapp_url.startsWith(`https://wa.me/${BYCLICK_SUPPORT_WHATSAPP_DIGITS}?text=`));
  assert.ok(payload.support_whatsapp_url.includes(encodeURIComponent('empresa@exemplo.ao')));
});

test('isAccountActive exige utilizador existente e ativo === true', () => {
  assert.equal(isAccountActive(null), false);
  assert.equal(isAccountActive({ ativo: false }), false);
  assert.equal(isAccountActive({ ativo: true }), true);
});

test('isListingOwnerActive oculta anúncios quando loja ou dono está bloqueado', () => {
  assert.equal(isListingOwnerActive({ ativo: true }, { ativo: true }), true);
  assert.equal(isListingOwnerActive({ ativo: false }, { ativo: true }), false);
  assert.equal(isListingOwnerActive({ ativo: true }, { ativo: false }), false);
  assert.equal(isListingOwnerActive(undefined, { ativo: false }), false);
});
