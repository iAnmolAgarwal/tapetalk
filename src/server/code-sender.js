// How a one-time sign-in code reaches the tailor's phone.
//
// createCodeSender(config) -> { name, showsCode, async send(phone, code) }
//
// - "none" (default): there is no SMS or WhatsApp service on this server yet. Nothing is
//   sent; showsCode is true, so the API returns the code and the screen says plainly
//   that no SMS service is set up and shows the code. This is honest, not secure: it
//   proves only that the person is at this screen, not that they own the number.
// - "whatsapp" and "sms": stubs. They are named so the switch (CODE_PROVIDER) and the
//   error path can be tested now, and they throw until someone fills in the TODO with
//   real keys. The route turns that into 503 "Could not send the code".
//
// A test may pass config.codeSender to replace all of this.
export const CODE_PROVIDERS = ['none', 'whatsapp', 'sms'];

export class SendError extends Error {}

function noneSender() {
  return {
    name: 'none',
    showsCode: true,
    async send() { /* nothing to send: the API shows the code instead */ },
  };
}

function whatsappSender(config) {
  return {
    name: 'whatsapp',
    showsCode: false,
    async send(phone, code) {
      if (!config.whatsappToken || !config.whatsappPhoneId) {
        throw new SendError('WhatsApp is not set up: WHATSAPP_TOKEN and WHATSAPP_PHONE_ID are missing');
      }
      // TODO (when keys exist): POST https://graph.facebook.com/v20.0/<WHATSAPP_PHONE_ID>/messages
      //   with Authorization: Bearer <WHATSAPP_TOKEN> and an approved "authentication"
      //   template carrying `code` for to: `91${phone}`. Throw SendError on any non-2xx.
      throw new SendError(`WhatsApp code sending is not written yet (would send to ...${phone.slice(-4)}, ${code.length} digits)`);
    },
  };
}

function smsSender(config) {
  return {
    name: 'sms',
    showsCode: false,
    async send(phone, code) {
      if (!config.smsApiKey) throw new SendError('SMS is not set up: SMS_API_KEY is missing');
      // TODO (when keys exist): call the chosen Indian SMS gateway (DLT-registered sender
      // id and template are required in India) with SMS_API_KEY, to `91${phone}`, text
      // "<code> is your tapetalk sign-in code. It works for 5 minutes."
      // Throw SendError on any failure.
      throw new SendError(`SMS code sending is not written yet (would send to ...${phone.slice(-4)}, ${code.length} digits)`);
    },
  };
}

export function createCodeSender(config = {}) {
  if (config.codeSender) return config.codeSender;
  const name = String(config.codeProvider ?? 'none').trim().toLowerCase() || 'none';
  if (name === 'whatsapp') return whatsappSender(config);
  if (name === 'sms') return smsSender(config);
  if (name !== 'none') throw new Error(`CODE_PROVIDER must be one of: ${CODE_PROVIDERS.join(', ')}`);
  return noneSender();
}
