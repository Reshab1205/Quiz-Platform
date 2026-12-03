import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import mongoose from 'mongoose';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'An unexpected error occurred';
    let details: unknown = undefined;

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const resBody = exception.getResponse();
      if (typeof resBody === 'string') {
        message = resBody;
        code = this.defaultCodeForStatus(statusCode);
      } else if (typeof resBody === 'object' && resBody !== null) {
        const obj = resBody as Record<string, unknown>;
        if (Array.isArray(obj.message)) {
          code = 'VALIDATION_ERROR';
          message = 'Validation failed';
          details = obj.message;
        } else {
          message = String(obj.message || exception.message);
          code = String(obj.code || this.defaultCodeForStatus(statusCode));
          if (obj.details !== undefined) {
            details = obj.details;
          }
        }
      }
    } else if (exception instanceof mongoose.Error.CastError) {
      statusCode = HttpStatus.NOT_FOUND;
      code = 'NOT_FOUND';
      message = 'Resource not found';
    } else if (this.isMongoDuplicateKey(exception)) {
      statusCode = HttpStatus.CONFLICT;
      code = 'DUPLICATE_KEY';
      message = 'A record with the same unique key already exists';
    } else if (exception instanceof Error) {
      this.logger.error(
        `${request.method} ${request.originalUrl} -> ${exception.name}: ${exception.message}`,
      );
      if (process.env.NODE_ENV !== 'production') {
        message = exception.message;
      }
    }

    response.status(statusCode).json({
      statusCode,
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    });
  }

  private isMongoDuplicateKey(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    const rec = err as { code?: number; name?: string };
    return rec.code === 11000 || (rec.name === 'MongoServerError' && rec.code === 11000);
  }

  private defaultCodeForStatus(status: number): string {
    switch (status) {
      case 400:
        return 'BAD_REQUEST';
      case 401:
        return 'UNAUTHORIZED';
      case 403:
        return 'FORBIDDEN';
      case 404:
        return 'NOT_FOUND';
      case 409:
        return 'CONFLICT';
      case 429:
        return 'RATE_LIMITED';
      default:
        return 'ERROR';
    }
  }
}
