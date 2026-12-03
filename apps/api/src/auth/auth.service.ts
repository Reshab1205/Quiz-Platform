import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import * as bcrypt from 'bcryptjs';
import { Model, Types } from 'mongoose';
import { AuditService } from '../audit/audit.module';
import { Teacher, TeacherDocument } from '../schemas/teacher.schema';
import {
  ChangePasswordDto,
  LoginTeacherDto,
  RegisterTeacherDto,
  UpdateProfileDto,
} from './auth.dto';

const BCRYPT_COST = 12;
const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(Teacher.name)
    private readonly teacherModel: Model<TeacherDocument>,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  async register(dto: RegisterTeacherDto, ip: string) {
    const allowed = this.config.get<boolean>('ALLOW_TEACHER_SIGNUP', false);
    if (!allowed) {
      throw new ForbiddenException({
        code: 'SIGNUP_DISABLED',
        message: 'Teacher self-registration is disabled',
      });
    }

    const email = dto.email.trim().toLowerCase();
    const existing = await this.teacherModel.findOne({ email }).lean();
    if (existing) {
      throw new ConflictException({
        code: 'EMAIL_EXISTS',
        message: 'An account with this email already exists',
      });
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_COST);
    const created = await this.teacherModel.create({
      email,
      name: dto.name.trim(),
      passwordHash,
      timezone: dto.timezone?.trim() || 'UTC',
      tokenVersion: 1,
      failedLoginCount: 0,
      lockedUntil: null,
    });

    await this.audit.log(
      'TEACHER',
      String(created._id),
      'TEACHER_REGISTER',
      'teachers',
      String(created._id),
      { email },
      ip,
      created._id,
    );

    const token = await this.signToken(created._id, created.tokenVersion);
    return {
      token,
      teacher: this.toPublicTeacher(created),
    };
  }

  async login(dto: LoginTeacherDto, ip: string) {
    const email = dto.email.trim().toLowerCase();
    const teacher = await this.teacherModel
      .findOne({ email })
      .select('+passwordHash');

    if (!teacher) {
      await this.audit.log('TEACHER', email, 'LOGIN_FAILED', 'auth', null, { reason: 'NOT_FOUND' }, ip);
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    if (teacher.lockedUntil && teacher.lockedUntil.getTime() > Date.now()) {
      await this.audit.log(
        'TEACHER',
        String(teacher._id),
        'LOGIN_LOCKED',
        'auth',
        String(teacher._id),
        {},
        ip,
        teacher._id,
      );
      throw new UnauthorizedException({
        code: 'ACCOUNT_LOCKED',
        message: 'Account temporarily locked due to repeated failed login attempts. Try again later.',
      });
    }

    const valid = await bcrypt.compare(dto.password, teacher.passwordHash);
    if (!valid) {
      const nextCount = (teacher.failedLoginCount || 0) + 1;
      const update: Record<string, unknown> = { failedLoginCount: nextCount };
      if (nextCount >= MAX_FAILED_LOGINS) {
        update.lockedUntil = new Date(Date.now() + LOCKOUT_MS);
      }
      await this.teacherModel.updateOne({ _id: teacher._id }, { $set: update });

      await this.audit.log(
        'TEACHER',
        String(teacher._id),
        'LOGIN_FAILED',
        'auth',
        String(teacher._id),
        { failedCount: nextCount },
        ip,
        teacher._id,
      );
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    if (teacher.failedLoginCount > 0 || teacher.lockedUntil) {
      await this.teacherModel.updateOne(
        { _id: teacher._id },
        { $set: { failedLoginCount: 0, lockedUntil: null } },
      );
    }

    await this.audit.log(
      'TEACHER',
      String(teacher._id),
      'LOGIN_SUCCESS',
      'auth',
      String(teacher._id),
      {},
      ip,
      teacher._id,
    );

    const token = await this.signToken(teacher._id, teacher.tokenVersion);
    return {
      token,
      teacher: this.toPublicTeacher(teacher),
    };
  }

  async logout(teacherId: Types.ObjectId, ip: string) {
    await this.teacherModel.updateOne(
      { _id: teacherId },
      { $inc: { tokenVersion: 1 } },
    );
    await this.audit.log(
      'TEACHER',
      String(teacherId),
      'LOGOUT',
      'auth',
      String(teacherId),
      {},
      ip,
      teacherId,
    );
    return { ok: true };
  }

  async getMe(teacherId: Types.ObjectId) {
    const teacher = await this.teacherModel.findById(teacherId).lean();
    if (!teacher) {
      throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'Teacher not found' });
    }
    return this.toPublicTeacher(teacher);
  }

  async updateMe(teacherId: Types.ObjectId, dto: UpdateProfileDto) {
    const update: Record<string, unknown> = {};
    if (dto.name !== undefined) update.name = dto.name.trim();
    if (dto.timezone !== undefined) update.timezone = dto.timezone.trim() || 'UTC';
    const updated = await this.teacherModel
      .findByIdAndUpdate(teacherId, { $set: update }, { new: true })
      .lean();
    if (!updated) {
      throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'Teacher not found' });
    }
    return this.toPublicTeacher(updated);
  }

  async changePassword(teacherId: Types.ObjectId, dto: ChangePasswordDto, ip: string) {
    const teacher = await this.teacherModel
      .findById(teacherId)
      .select('+passwordHash');
    if (!teacher) {
      throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'Teacher not found' });
    }
    const valid = await bcrypt.compare(dto.currentPassword, teacher.passwordHash);
    if (!valid) {
      throw new BadRequestException({
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'Current password is incorrect',
      });
    }
    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_COST);
    const updated = await this.teacherModel.findByIdAndUpdate(
      teacherId,
      {
        $set: { passwordHash },
        $inc: { tokenVersion: 1 },
      },
      { new: true },
    );
    await this.audit.log(
      'TEACHER',
      String(teacherId),
      'CHANGE_PASSWORD',
      'teachers',
      String(teacherId),
      {},
      ip,
      teacherId,
    );
    const token = await this.signToken(teacherId, updated!.tokenVersion);
    return { token, ok: true };
  }

  private async signToken(teacherId: Types.ObjectId, tokenVersion: number): Promise<string> {
    return this.jwtService.signAsync({
      sub: String(teacherId),
      tv: tokenVersion,
    });
  }

  private toPublicTeacher(t: {
    _id: unknown;
    email: string;
    name: string;
    timezone: string;
  }) {
    return {
      id: String(t._id),
      email: t.email,
      name: t.name,
      timezone: t.timezone,
    };
  }
}
