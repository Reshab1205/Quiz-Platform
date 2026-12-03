import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { Request } from 'express';
import { Model } from 'mongoose';
import { Teacher, TeacherDocument } from '../schemas/teacher.schema';

export const TEACHER_COOKIE_NAME = 'qm_teacher';

interface JwtPayload {
  sub: string;
  tv: number;
}

@Injectable()
export class TeacherAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    @InjectModel(Teacher.name)
    private readonly teacherModel: Model<TeacherDocument>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { teacher?: unknown }>();
    const token = req.cookies?.[TEACHER_COOKIE_NAME];
    if (!token || typeof token !== 'string') {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Authentication required',
      });
    }

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Invalid or expired session',
      });
    }

    const teacher = await this.teacherModel.findById(payload.sub).lean();
    if (!teacher || teacher.tokenVersion !== payload.tv) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Session invalidated',
      });
    }

    req.teacher = {
      id: teacher._id,
      email: teacher.email,
      name: teacher.name,
      timezone: teacher.timezone,
      tokenVersion: teacher.tokenVersion,
    };
    return true;
  }
}
