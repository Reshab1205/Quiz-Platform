import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import * as crypto from 'crypto';

@Injectable()
export class RequestLoggerMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: Request, res: Response, next: NextFunction) {
    const start = Date.now();
    const requestId =
      (req.headers['x-request-id'] as string) || crypto.randomUUID().slice(0, 8);
    res.setHeader('x-request-id', requestId);

    res.on('finish', () => {
      const ms = Date.now() - start;
      if (process.env.NODE_ENV !== 'test') {
        this.logger.log(
          `[${requestId}] ${req.method} ${req.originalUrl} ${res.statusCode} ${ms}ms`,
        );
      }
    });

    next();
  }
}
