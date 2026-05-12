import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const PaginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(10),

  page: z.coerce.number().int().min(1).default(1),

  searchString: z.string().optional(),

  orderBy: z.enum(['asc', 'desc']).default('desc'),
});

export const ParamIdSchema = z.object({
  id: z.coerce.number().int().positive('El ID debe ser un número positivo'),
});
export const MessageResponseSchema = z.object({
  message: z.string(),
});

/* export type PaginationQueryDTO = z.infer<typeof PaginationQuerySchema>;
export type ParamIdDTO = z.infer<typeof ParamIdSchema>; */

export class PaginationQueryDTO extends createZodDto(PaginationQuerySchema) {}
export class ParamIdDTO extends createZodDto(ParamIdSchema) {}
