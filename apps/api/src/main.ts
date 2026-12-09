import 'dotenv/config';
import { StandardSchemaValidationPipe, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(
    // DTO classes (class-validator) go through ValidationPipe; shared Zod schemas via @Body({ schema }).
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    new StandardSchemaValidationPipe(),
  );
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3001);
}
await bootstrap();
