import type { LoggerService, LogLevel } from '@nestjs/common';
import { currentRequestId } from './request-context';

/**
 * One JSON object per line for production log pipelines (D-031):
 * {"time","level","context","msg",...fields,"requestId"}. Objects passed as the
 * message are merged as fields. Never log secrets, tokens or learner content.
 */
export class JsonLogger implements LoggerService {
  constructor(private readonly levels: LogLevel[] = ['log', 'warn', 'error', 'fatal']) {}

  private write(level: LogLevel, message: unknown, rest: unknown[]) {
    if (!this.levels.includes(level)) return;
    // Nest passes (message, context) or (message, stack, context) for errors.
    const context = typeof rest.at(-1) === 'string' ? (rest.at(-1) as string) : undefined;
    const stack = level === 'error' && rest.length > 1 && typeof rest[0] === 'string' ? (rest[0] as string) : undefined;
    const fields = typeof message === 'object' && message !== null && !(message instanceof Error) ? (message as Record<string, unknown>) : { msg: message instanceof Error ? message.message : String(message) };
    const line = { time: new Date().toISOString(), level: level === 'log' ? 'info' : level, ...(context ? { context } : {}), ...fields, ...(stack ? { stack } : {}), ...(currentRequestId() ? { requestId: currentRequestId() } : {}) };
    (level === 'error' || level === 'fatal' ? process.stderr : process.stdout).write(JSON.stringify(line) + '\n');
  }

  log(message: unknown, ...rest: unknown[]) {
    this.write('log', message, rest);
  }
  error(message: unknown, ...rest: unknown[]) {
    this.write('error', message, rest);
  }
  warn(message: unknown, ...rest: unknown[]) {
    this.write('warn', message, rest);
  }
  debug(message: unknown, ...rest: unknown[]) {
    this.write('debug', message, rest);
  }
  verbose(message: unknown, ...rest: unknown[]) {
    this.write('verbose', message, rest);
  }
  fatal(message: unknown, ...rest: unknown[]) {
    this.write('fatal', message, rest);
  }
}
