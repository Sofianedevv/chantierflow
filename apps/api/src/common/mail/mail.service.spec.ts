import { createTransport } from 'nodemailer';
import { MailService } from './mail.service.js';

vi.mock('nodemailer', () => ({ createTransport: vi.fn(() => ({ sendMail: vi.fn().mockResolvedValue({}) })) }));

const mail = { to: 'client@example.fr', subject: 'Objet', text: 'Corps' };

describe('MailService', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('passe par Gmail quand GMAIL_USER et GMAIL_APP_PASSWORD sont définis, expéditeur au nom de Telio', async () => {
    vi.stubEnv('GMAIL_USER', 'moi@gmail.com');
    vi.stubEnv('GMAIL_APP_PASSWORD', 'abcd efgh ijkl mnop');
    vi.stubEnv('MAIL_FROM', '');
    expect(await new MailService().send(mail)).toBe(true);
    expect(createTransport).toHaveBeenLastCalledWith({ service: 'gmail', auth: { user: 'moi@gmail.com', pass: 'abcd efgh ijkl mnop' } });
    const { sendMail } = vi.mocked(createTransport).mock.results.at(-1)!.value as { sendMail: ReturnType<typeof vi.fn> };
    expect(sendMail).toHaveBeenCalledWith({ from: 'Telio <moi@gmail.com>', ...mail });
  });

  it("sans configuration : n'envoie rien et renvoie false", async () => {
    for (const key of ['GMAIL_USER', 'GMAIL_APP_PASSWORD', 'RESEND_API_KEY']) vi.stubEnv(key, '');
    expect(await new MailService().send(mail)).toBe(false);
  });
});
