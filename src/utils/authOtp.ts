import crypto from 'node:crypto';

export function hashOtp(codigo: string): string {
  return crypto.createHash('sha256').update(String(codigo).trim()).digest('hex');
}

export function compararOtpHash(codigoInformado: string, hashArmazenado: string): boolean {
  const hashInformado = hashOtp(codigoInformado);
  const a = Buffer.from(hashInformado, 'hex');
  const b = Buffer.from(hashArmazenado, 'hex');
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

export function decidirRateLimit(
  timestamps: number[], now: number, limit: number, windowMs: number, minimumMs = 0
): { waitSeconds: number; timestamps: number[] } {
  const active = timestamps.filter(at => now - at < windowMs);
  const wait = active.length >= limit
    ? windowMs - (now - active[0])
    : active.length && minimumMs ? minimumMs - (now - active[active.length - 1]) : 0;
  return { waitSeconds: wait > 0 ? Math.ceil(wait / 1000) : 0, timestamps: active };
}

export function verificarOtpComTentativas(codigo: string, hash: string, tentativas: number, maxTentativas = 5) {
  if (tentativas >= maxTentativas) return { valido: false, tentativas, bloqueado: true };
  const corresponde = compararOtpHash(codigo, hash);
  if (/^\d{6}$/.test(codigo) && corresponde) return { valido: true, tentativas, bloqueado: false };
  const novasTentativas = tentativas + 1;
  return { valido: false, tentativas: novasTentativas, bloqueado: novasTentativas >= maxTentativas };
}
