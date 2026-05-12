import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
// 1. Importa Swagger
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { cleanupOpenApiDoc } from 'nestjs-zod';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log', 'debug', 'verbose'],
  });
  const logger = new Logger('HTTP');
  app.setGlobalPrefix('api');
  app.enableCors({
    origin: 'http://localhost:1420', // Tu frontend
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
    credentials: true,
  });

  // 2. Configura las opciones de Swagger
  const config = new DocumentBuilder()
    .setTitle('Backend base')
    .setDescription('La API para el sistema base de backend')
    .setVersion('1.0')
    .addBearerAuth()
    /* .addSecurityRequirements('bearer') */
    .build();

  // 3. Crea el documento
  const document = SwaggerModule.createDocument(app, config);

  // 4. Inicia la UI de Swagger
  // Esto creará tu documentación en la ruta /api
  const patchedDocument = cleanupOpenApiDoc(document);
  SwaggerModule.setup('docs', app, patchedDocument);
  app.use((req, res, next) => {
    const { method, originalUrl } = req;
    const startTime = Date.now();

    // --- Truco para capturar el body de la respuesta ---
    const oldSend = res.send;
    let responseBody: any;

    res.send = function (data) {
      responseBody = data; // Guardamos lo que se va a enviar
      return oldSend.apply(res, arguments);
    };
    // --------------------------------------------------

    res.on('finish', () => {
      const { statusCode } = res;
      const duration = Date.now() - startTime;

      logger.log(`${method} ${originalUrl} ${statusCode} - ${duration}ms`);

      if (method !== 'GET') {
        console.log('📥 Request Body:', req.body);
      }

      // Si el status es de error (400 o 500), imprimimos la respuesta
      if (statusCode >= 400) {
        console.error('📤 Response Error:', responseBody);
      } else {
        console.log('📤 Response Success:', responseBody);
      }
    });

    next();
  });
  await app.listen(3001);
}
void bootstrap();
