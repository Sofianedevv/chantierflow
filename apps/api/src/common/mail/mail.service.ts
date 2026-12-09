import { Injectable, Logger } from '@nestjs/common';
import { Resend } from 'resend';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

  /** Renvoie true si l'email est parti. Un échec est logué, jamais propagé : l'appelant a déjà fait son travail. */
  async send(mail: Mail): Promise<boolean> {
    if (!this.resend) {
      this.logger.log(`RESEND_API_KEY absente, email non envoyé :\nÀ : ${mail.to}\nObjet : ${mail.subject}\n\n${mail.text}`);
      return false;
    }
    try {
      const { error } = await this.resend.emails.send({ from: process.env.MAIL_FROM ?? 'ChantierFlow <onboarding@resend.dev>', ...mail });
      if (!error) return true;
      this.logger.error(`Échec d'envoi Resend : ${error.message}`);
    } catch (e) {
      this.logger.error(`Échec d'envoi Resend : ${e instanceof Error ? e.message : String(e)}`);
    }
    return false;
  }
}
