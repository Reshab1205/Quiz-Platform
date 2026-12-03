import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerRequest } from '@nestjs/throttler';
import { Request } from 'express';

@Injectable()
export class ProxyAwareThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, unknown>): Promise<string> {
    const expressReq = req as unknown as Request;
    const ip = expressReq.ip || '';
    const isLoopback =
      ip === '127.0.0.1' ||
      ip === '::1' ||
      ip === '::ffff:127.0.0.1';
    const xff = expressReq.headers?.['x-forwarded-for'];
    if (isLoopback && xff) {
      const first = Array.isArray(xff) ? xff[0] : xff.split(',')[0];
      if (first && first.trim()) {
        return first.trim();
      }
    }
    return ip || 'unknown';
  }
}

@Injectable()
export class AccessThrottlerGuard extends ProxyAwareThrottlerGuard {
  @Inject(ConfigService)
  private readonly configService!: ConfigService;

  protected override async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    const limit = Number(this.configService?.get('THROTTLE_ACCESS_LIMIT', 10) ?? 10);
    return super.handleRequest({
      ...requestProps,
      limit,
      ttl: 60000,
      blockDuration: 60000,
    });
  }
}

@Injectable()
export class LoginThrottlerGuard extends ProxyAwareThrottlerGuard {
  @Inject(ConfigService)
  private readonly configService!: ConfigService;

  protected override async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    const limit = Number(this.configService?.get('THROTTLE_LOGIN_LIMIT', 10) ?? 10);
    return super.handleRequest({
      ...requestProps,
      limit,
      ttl: 60000,
      blockDuration: 60000,
    });
  }
}
