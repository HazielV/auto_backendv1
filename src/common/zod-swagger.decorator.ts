import { applyDecorators, HttpStatus, Type } from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';

// Eliminamos el import de PaginationQueryDTO para desacoplar

export interface ZodSwaggerOptions {
  summary?: string;

  // Ahora param puede ser boolean (usa 'id') o string (usa el nombre que des)
  param?: boolean | string;

  // Query recibe la clase DTO directamente.
  query?: Type<any>;

  body?: Type<any>;
  responses?: HttpStatus[];
}

export function ZodSwagger(options: ZodSwaggerOptions = {}) {
  const decorators: (ClassDecorator | MethodDecorator | PropertyDecorator)[] =
    [];

  // --- Summary ---
  if (options.summary) {
    decorators.push(ApiOperation({ summary: options.summary }));
  }

  // --- Param (URL :id o personalizado) ---
  if (options.param) {
    const paramName = typeof options.param === 'string' ? options.param : 'id';
    decorators.push(
      ApiParam({
        name: paramName,
        required: true,
        type: 'number', // Asumimos number por tus schemas
        description: `Identificador único (${paramName})`,
      }),
    );
  }

  // --- Query Params ---
  if (options.query) {
    // Le pasamos la clase directamente.
    // Si Swagger no te desglosa los campos, aquí es donde iría la lógica de iterar keys.
    decorators.push(ApiQuery({ type: options.query }));
  }

  // --- Request Body ---
  if (options.body) {
    decorators.push(ApiBody({ type: options.body }));
  }

  // --- Responses (Automáticas) ---
  const statusCodes = options.responses || [HttpStatus.OK];

  if (statusCodes.includes(HttpStatus.OK)) {
    decorators.push(
      ApiResponse({ status: 200, description: 'Operación exitosa.' }),
    );
  }
  if (statusCodes.includes(HttpStatus.CREATED)) {
    decorators.push(
      ApiResponse({ status: 201, description: 'Recurso creado exitosamente.' }),
    );
  }
  // Lógica inteligente: Si hay Body, probablemente pueda haber Bad Request
  if (
    options.body ||
    options.query ||
    options.param ||
    statusCodes.includes(HttpStatus.BAD_REQUEST)
  ) {
    decorators.push(
      ApiResponse({
        status: 400,
        description: 'Datos de entrada inválidos (Validación Zod).',
      }),
    );
  }
  if (options.param || statusCodes.includes(HttpStatus.NOT_FOUND)) {
    decorators.push(
      ApiResponse({ status: 404, description: 'Recurso no encontrado.' }),
    );
  }
  if (statusCodes.includes(HttpStatus.UNAUTHORIZED)) {
    decorators.push(
      ApiResponse({ status: 401, description: 'No autorizado.' }),
    );
  }

  return applyDecorators(...decorators);
}
