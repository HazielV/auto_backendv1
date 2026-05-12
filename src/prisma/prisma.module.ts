import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

@Global() // Esto hace que no tengas que importar PrismaModule en cada archivo
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
