import { PipeTransform, BadRequestException } from '@nestjs/common';
import * as z from 'zod';

export class ZodValidationPipe implements PipeTransform {
  constructor(private schema: z.ZodType) {}

  transform(value: unknown) {
    try {
      const parsedValue = this.schema.parse(value);
      return parsedValue;
    } catch (error) {
      if (error instanceof z.ZodError) {
        throw new BadRequestException({
          message: 'Datos de entrada inválidos',
          errors: error.flatten().fieldErrors, // Esto organiza los errores por campo
        });
      }
      console.log(error);
      throw new BadRequestException('Error de validación inesperado');
    }
  }
}
