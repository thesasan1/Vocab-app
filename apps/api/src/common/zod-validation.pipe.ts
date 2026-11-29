import { PipeTransform } from '@nestjs/common';
import type { ZodSchema } from 'zod';

/** Validates and transforms request input with a shared Zod schema. Errors become 400s via AllExceptionsFilter. */
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodSchema<T>) {}
  transform(value: unknown): T {
    return this.schema.parse(value);
  }
}
