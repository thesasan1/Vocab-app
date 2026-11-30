import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { LearningEngineError } from '@vocab/learning-engine';
import { ZodError } from 'zod';
import type { Response } from 'express';
import { currentRequestId } from './request-context';

/**
 * Consistent error envelope: { error: { code, message, details?, requestId } }.
 * Unknown errors are logged and never leak internals to the client.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: { code: string; message: string; details?: unknown } = { code: 'INTERNAL_ERROR', message: 'Something went wrong' };

    if (exception instanceof ZodError) {
      status = HttpStatus.BAD_REQUEST;
      body = { code: 'VALIDATION_ERROR', message: 'Invalid request', details: exception.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) };
    } else if (exception instanceof LearningEngineError) {
      status = exception.code === 'REVIEW_NOT_DUE' ? HttpStatus.UNPROCESSABLE_ENTITY : HttpStatus.CONFLICT;
      body = { code: exception.code, message: exception.message };
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const r = exception.getResponse();
      if (typeof r === 'object' && r !== null && typeof (r as { code?: unknown }).code === 'string') {
        // Our own domain errors: { code, message, details? }
        const o = r as { code: string; message?: string; details?: unknown };
        body = { code: o.code, message: o.message ?? exception.message, ...(o.details !== undefined ? { details: o.details } : {}) };
      } else {
        body = { code: HttpStatus[status] ?? 'ERROR', message: exception.message };
      }
    } else {
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    }
    // The request id lets support match a user's error to the server logs.
    const requestId = currentRequestId();
    res.status(status).json({ error: { ...body, ...(requestId ? { requestId } : {}) } });
  }
}
