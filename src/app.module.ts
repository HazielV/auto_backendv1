import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ConfigModule } from '@nestjs/config';

import { APP_PIPE } from '@nestjs/core';
import { ZodValidationPipe } from 'nestjs-zod';
import { CacheModule } from '@nestjs/cache-manager';

import { SyncModule } from './sync/sync.module.js';

@Module({
  imports: [
    CacheModule.register({
      isGlobal: true, // Para usarlo en cualquier servicio sin importar nada más
      ttl: 60000, // Tiempo de vida por defecto (1 min, ajustable)
    }),
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    SyncModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_PIPE,
      useClass: ZodValidationPipe,
    },
  ],
})
export class AppModule {}
