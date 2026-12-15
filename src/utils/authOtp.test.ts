import test from 'node:test';
import assert from 'node:assert/strict';
import { decidirRateLimit, hashOtp, verificarOtpComTentativas } from './authOtp.js';

test('rate limiter enforces cooldown and rolling window', () => {
  assert.deepEqual(decidirRateLimit([1000], 2000, 3, 600000, 60000).waitSeconds, 59);
  assert.deepEqual(decidirRateLimit([1000, 2000, 3000], 4000, 3, 600000).waitSeconds, 597);
  assert.deepEqual(decidirRateLimit([1000], 61000, 3, 600000, 60000).waitSeconds, 0);
});

test('reset OTP validation uses hashed values and invalidates at five failures', () => {
  const hash = hashOtp('123456');
  assert.equal(verificarOtpComTentativas('123456', hash, 0).valido, true);
  assert.deepEqual(verificarOtpComTentativas('000000', hash, 4), { valido: false, tentativas: 5, bloqueado: true });
  assert.deepEqual(verificarOtpComTentativas('123456', hash, 5), { valido: false, tentativas: 5, bloqueado: true });
});
