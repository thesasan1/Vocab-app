import { PipeTransform } from '@nestjs/common';
import type { output, ZodType } from 'zod';

/** Validates and transforms request input with a shared Zod schema. Errors become 400s via AllExceptionsFilter. */
export class ZodValidationPipe<S extends ZodType> implements PipeTransform<unknown, output<S>> {
  constructor(private readonly schema: S) {}
  transform(value: unknown): output<S> {
    return this.schema.parse(value);
  }
}
