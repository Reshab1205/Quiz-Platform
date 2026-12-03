import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';

@Injectable()
export class OriginGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return true;
    }
    const origin = req.headers.origin;
    if (!origin) {
      return true;
    }
    const rawOrigin = this.config.get<string>('APP_ORIGIN', 'http://localhost:3000');
    const allowedOrigins = rawOrigin
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);
    if (!allowedOrigins.includes(origin)) {
      throw new ForbiddenException({
        code: 'INVALID_ORIGIN',
        message: 'Origin not allowed',
      });
    }
    return true;
  }
}
