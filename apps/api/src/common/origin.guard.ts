import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';

function normalizeOrigin(value: string): string {
  return value.trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');
}

@Injectable()
export class OriginGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return true;
    }
    const rawHeaderOrigin = req.headers.origin;
    if (!rawHeaderOrigin) {
      return true;
    }
    const origin = normalizeOrigin(rawHeaderOrigin);
    const rawOrigin = this.config.get<string>('APP_ORIGIN', 'http://localhost:3000');
    const allowedOrigins = rawOrigin
      .split(',')
      .map(normalizeOrigin)
      .filter(Boolean);

    if (process.env.VERCEL === '1') {
      allowedOrigins.push('https://quiz-platform-5kgw.vercel.app');
    }

    if (!allowedOrigins.includes(origin)) {
      throw new ForbiddenException({
        code: 'INVALID_ORIGIN',
        message: 'Origin not allowed',
      });
    }
    return true;
  }
}
