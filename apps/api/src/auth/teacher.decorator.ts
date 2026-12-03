import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Types } from 'mongoose';

export interface AuthenticatedTeacher {
  id: Types.ObjectId;
  email: string;
  name: string;
  timezone: string;
  tokenVersion: number;
}

export const CurrentTeacher = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedTeacher => {
    const req = ctx.switchToHttp().getRequest();
    return req.teacher as AuthenticatedTeacher;
  },
);
