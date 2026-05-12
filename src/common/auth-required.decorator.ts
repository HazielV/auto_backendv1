import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
} from '@nestjs/swagger';

/**
 * Decorador compuesto que:
 * 1. Añade el candado en Swagger (ApiBearerAuth).
 * 2. Documenta las respuestas de error comunes.
 */
export function AuthRequired() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiUnauthorizedResponse({
      description: 'No autenticado (Token inválido o ausente)',
    }),
    ApiForbiddenResponse({
      description: 'No autorizado (Faltan permisos de rol o bitmask)',
    }),
  );
}
