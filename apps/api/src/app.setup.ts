import { INestApplication, StandardSchemaValidationPipe, ValidationPipe } from '@nestjs/common';

/** Configuration commune à main.ts et aux tests e2e. */
export function configureApp(app: INestApplication): void {
  app.useGlobalPipes(
    // DTO classes (class-validator) go through ValidationPipe; shared Zod schemas via @Body({ schema }).
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    new StandardSchemaValidationPipe(),
  );
  // La session est un cookie : refuser les requêtes cross-origin qui modifient l'état.
  // Le rewrite /api du front réécrit Host vers l'API : sans ceci, un navigateur qui n'envoie qu'Origin (sans Sec-Fetch-Site) reçoit 403.
  app.enableCsrfProtection({ trustedOrigins: [new URL(process.env.WEB_URL ?? 'http://localhost:3000').origin] });
}
