import twilio from 'twilio';
import { carregarEnv } from '../env.js';

export interface TwilioConfig {
  accountSid: string;
  authToken: string;
  fromNumber: string;
  messagingServiceSid: string;
}

export interface TwilioSendResult {
  sid: string;
  status: string;
  to: string;
}

export interface TwilioMessagesClient {
  messages: {
    create: (params: {
      to: string;
      body: string;
      from?: string;
      messagingServiceSid?: string;
    }) => Promise<{ sid: string; status: string }>;
  };
}

export type TwilioClientFactory = (accountSid: string, authToken: string) => TwilioMessagesClient;

export type TwilioErrorCode =
  | 'TWILIO_NAO_CONFIGURADO'
  | 'TWILIO_REMETENTE_AUSENTE'
  | 'TWILIO_CODIGO_INVALIDO'
  | 'TWILIO_ENVIO_FALHOU';

export class TwilioServiceError extends Error {
  code: TwilioErrorCode;
  httpStatus: number;
  twilioCode?: number;

  constructor(code: TwilioErrorCode, message: string, httpStatus = 502, twilioCode?: number) {
    super(message);
    this.name = 'TwilioServiceError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.twilioCode = twilioCode;
  }
}

export function obterConfiguracaoTwilio(): TwilioConfig {
  carregarEnv();
  return {
    accountSid: process.env.TWILIO_ACCOUNT_SID?.trim() || '',
    authToken: process.env.TWILIO_AUTH_TOKEN?.trim() || '',
    fromNumber: process.env.TWILIO_FROM?.trim() || '',
    messagingServiceSid: process.env.TWILIO_MESSAGING_SERVICE_SID?.trim() || '',
  };
}

export function isTwilioCredenciaisDefinidas(config: TwilioConfig = obterConfiguracaoTwilio()): boolean {
  return Boolean(config.accountSid && config.authToken);
}

export function isTwilioConfigurado(config: TwilioConfig = obterConfiguracaoTwilio()): boolean {
  return Boolean(
    config.accountSid &&
      config.authToken &&
      (config.fromNumber || config.messagingServiceSid)
  );
}

export function formatarDestinoE164(telefoneNormalizado: string): string {
  const limpo = String(telefoneNormalizado || '').trim();
  if (!limpo) return '';
  return limpo.startsWith('+') ? limpo : `+${limpo}`;
}

export function traduzirErroTwilio(err: unknown): { message: string; twilioCode?: number } {
  const errObj = err as { code?: number; status?: number; message?: string } | null;
  const code = typeof errObj?.code === 'number' ? errObj.code : undefined;

  switch (code) {
    case 20003:
      return {
        twilioCode: code,
        message: 'Credenciais Twilio inválidas (verifique TWILIO_ACCOUNT_SID e TWILIO_AUTH_TOKEN no .env).',
      };
    case 21211:
    case 21614:
      return {
        twilioCode: code,
        message: 'Número de telemóvel inválido para receber SMS.',
      };
    case 21408:
      return {
        twilioCode: code,
        message: 'Envio de SMS para Angola (+244) não está habilitado nas Geo Permissions da sua conta Twilio.',
      };
    case 21608:
      return {
        twilioCode: code,
        message: 'Conta Twilio em modo Trial: valide este número em Verified Caller IDs ou atualize a conta.',
      };
    case 21606:
      return {
        twilioCode: code,
        message: 'O remetente TWILIO_FROM configurado não está autorizado para envio de SMS.',
      };
    default:
      return {
        twilioCode: code,
        message: 'Não foi possível enviar o código por SMS através da Twilio.',
      };
  }
}

export async function enviarCodigoSmsTwilio(
  telefoneNormalizado: string,
  codigo: string,
  clientFactory: TwilioClientFactory = (sid, token) => twilio(sid, token)
): Promise<TwilioSendResult> {
  const codigoLimpo = String(codigo || '').trim();
  if (!/^\d{6}$/.test(codigoLimpo)) {
    throw new TwilioServiceError(
      'TWILIO_CODIGO_INVALIDO',
      'O código de verificação SMS deve conter exatamente 6 dígitos.',
      422
    );
  }

  const config = obterConfiguracaoTwilio();
  if (!isTwilioCredenciaisDefinidas(config)) {
    throw new TwilioServiceError(
      'TWILIO_NAO_CONFIGURADO',
      'Serviço de envio de SMS (Twilio) não configurado no servidor. Defina TWILIO_ACCOUNT_SID e TWILIO_AUTH_TOKEN no .env.',
      503
    );
  }

  if (!config.fromNumber && !config.messagingServiceSid) {
    throw new TwilioServiceError(
      'TWILIO_REMETENTE_AUSENTE',
      'Defina TWILIO_FROM ou TWILIO_MESSAGING_SERVICE_SID no .env para enviar SMS pela Twilio.',
      503
    );
  }

  const destinoE164 = formatarDestinoE164(telefoneNormalizado);
  const mensagem = `ByClick: O seu código de verificação é ${codigoLimpo}. Válido por 15 minutos.`;

  try {
    const client = clientFactory(config.accountSid, config.authToken);
    const payload = config.messagingServiceSid
      ? { to: destinoE164, messagingServiceSid: config.messagingServiceSid, body: mensagem }
      : { to: destinoE164, from: config.fromNumber, body: mensagem };

    const result = await client.messages.create(payload);
    return {
      sid: result.sid,
      status: result.status,
      to: destinoE164,
    };
  } catch (err) {
    const traduzido = traduzirErroTwilio(err);
    throw new TwilioServiceError('TWILIO_ENVIO_FALHOU', traduzido.message, 502, traduzido.twilioCode);
  }
}
