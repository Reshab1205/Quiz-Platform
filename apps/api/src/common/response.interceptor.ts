import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { StreamableFile } from '@nestjs/common';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export class PaginatedResult<T> {
  constructor(
    public readonly items: T[],
    public readonly meta: PaginationMeta,
  ) {}
}

@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      map((value) => {
        if (value instanceof StreamableFile || Buffer.isBuffer(value)) {
          return value;
        }
        const res = context.switchToHttp().getResponse();
        if (res?.headersSent) {
          return value;
        }
        if (value instanceof PaginatedResult) {
          return { data: value.items, meta: value.meta };
        }
        if (
          value &&
          typeof value === 'object' &&
          'data' in value &&
          'meta' in value &&
          Object.keys(value).length === 2
        ) {
          return value;
        }
        return { data: value };
      }),
    );
  }
}
