import { Injectable, Logger } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { Resend } from 'resend';

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly env = process.env;
  // Gmail (sans nom de domaine, ~500 destinataires/jour), sinon Resend (domaine vérifié), sinon console.
  private readonly gmail = this.env.GMAIL_USER && this.env.GMAIL_APP_PASSWORD ? createTransport({ service: 'gmail', auth: { user: this.env.GMAIL_USER, pass: this.env.GMAIL_APP_PASSWORD } }) : null;
  private readonly resend = !this.gmail && this.env.RESEND_API_KEY ? new Resend(this.env.RESEND_API_KEY) : null;
  // Gmail remplace de toute façon l'adresse d'expédition par celle du compte : seul le nom affiché compte.
  private readonly from = this.env.MAIL_FROM || (this.env.GMAIL_USER ? `Telio <${this.env.GMAIL_USER}>` : 'Telio <onboarding@resend.dev>');

  /** Renvoie true si l'email est parti. Un échec est logué, jamais propagé : l'appelant a déjà fait son travail. */
  async send(mail: Mail): Promise<boolean> {
    if (!this.gmail && !this.resend) {
      this.logger.log(`Ni GMAIL_USER/GMAIL_APP_PASSWORD ni RESEND_API_KEY, email non envoyé :\nÀ : ${mail.to}\nObjet : ${mail.subject}\n\n${mail.text}`);
      return false;
    }
    try {
      if (this.gmail) {
        await this.gmail.sendMail({ from: this.from, ...mail });
        return true;
      }
      const { error } = await this.resend!.emails.send({ from: this.from, ...mail });
      if (!error) return true;
      this.logger.error(`Échec d'envoi Resend : ${error.message}`);
    } catch (e) {
      this.logger.error(`Échec d'envoi ${this.gmail ? 'Gmail' : 'Resend'} : ${e instanceof Error ? e.message : String(e)}`);
    }
    return false;
  }
}
