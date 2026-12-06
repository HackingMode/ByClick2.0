import test from 'node:test';
import assert from 'node:assert/strict';
import {
  enviarCodigoSmsTwilio,
  formatarDestinoE164,
  traduzirErroTwilio,
  TwilioServiceError,
} from '../src/services/twilioService.js';

function withEnv(vars: Record<string, string | undefined>, fn: () => Promise<void> | void) {
  const backup: Record<string, string | undefined> = {};
  for (const key of Object.keys(vars)) {
    backup[key] = process.env[key];
    if (vars[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = vars[key];
    }
  }
  return Promise.resolve(fn()).finally(() => {
    for (const key of Object.keys(vars)) {
      if (backup[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = backup[key];
      }
    }
  });
}

test('formatarDestinoE164 garante prefixo +', () => {
  assert.equal(formatarDestinoE164('244928144032'), '+244928144032');
  assert.equal(formatarDestinoE164('+244928144032'), '+244928144032');
});

test('enviarCodigoSmsTwilio falha com 503 se TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN faltarem', async () => {
  await withEnv(
    {
      TWILIO_ACCOUNT_SID: '',
      TWILIO_AUTH_TOKEN: '',
      TWILIO_FROM: '',
      TWILIO_MESSAGING_SERVICE_SID: '',
    },
    async () => {
      await assert.rejects(
        () => enviarCodigoSmsTwilio('244928144032', '482910'),
        (err: unknown) =>
          err instanceof TwilioServiceError &&
          err.code === 'TWILIO_NAO_CONFIGURADO' &&
          err.httpStatus === 503
      );
    }
  );
});

test('enviarCodigoSmsTwilio envia SMS com 6 digitos usando TWILIO_FROM', async () => {
  const calls: Array<{ sid: string; token: string; to: string; from?: string; body: string }> = [];

  await withEnv(
    {
      TWILIO_ACCOUNT_SID: 'AC_TEST_SID',
      TWILIO_AUTH_TOKEN: 'TEST_AUTH_TOKEN',
      TWILIO_FROM: '+15550001111',
      TWILIO_MESSAGING_SERVICE_SID: '',
    },
    async () => {
      const res = await enviarCodigoSmsTwilio('244928144032', '654321', (sid, token) => ({
        messages: {
          create: async (params) => {
            calls.push({ sid, token, to: params.to, from: params.from, body: params.body });
            return { sid: 'SM_TEST_123', status: 'queued' };
          },
        },
      }));

      assert.equal(res.sid, 'SM_TEST_123');
      assert.equal(res.to, '+244928144032');
      assert.equal(calls.length, 1);
      assert.equal(calls[0].sid, 'AC_TEST_SID');
      assert.equal(calls[0].token, 'TEST_AUTH_TOKEN');
      assert.equal(calls[0].from, '+15550001111');
      assert.match(calls[0].body, /654321/);
    }
  );
});

test('traduzirErroTwilio traduz codigos comuns da Twilio para portugues', () => {
  assert.match(traduzirErroTwilio({ code: 21408 }).message, /Geo Permissions/i);
  assert.match(traduzirErroTwilio({ code: 20003 }).message, /TWILIO_ACCOUNT_SID/i);
  assert.match(traduzirErroTwilio({ code: 21608 }).message, /Trial/i);
});
