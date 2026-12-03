import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AuthenticatedStudent } from './student-session.guard';

export const CurrentStudent = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedStudent => {
    const req = ctx.switchToHttp().getRequest();
    return req.student as AuthenticatedStudent;
  },
);
