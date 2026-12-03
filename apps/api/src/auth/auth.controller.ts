import {
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import {
  LoginThrottlerGuard,
  ProxyAwareThrottlerGuard,
} from '../common/proxy-throttler.guard';
import {
  ChangePasswordDto,
  LoginTeacherDto,
  RegisterTeacherDto,
  UpdateProfileDto,
} from './auth.dto';
import { AuthService } from './auth.service';
import { TEACHER_COOKIE_NAME, TeacherAuthGuard } from './teacher-auth.guard';
import { AuthenticatedTeacher, CurrentTeacher } from './teacher.decorator';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
  ) {}

  private setAuthCookie(res: Response, token: string) {
    const isProd = this.config.get<string>('NODE_ENV') === 'production';
    res.cookie(TEACHER_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      path: '/',
      maxAge: 8 * 60 * 60 * 1000,
    });
  }

  @Post('register')
  @UseGuards(ProxyAwareThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async register(
    @Body() dto: RegisterTeacherDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.register(dto, req.ip || '');
    this.setAuthCookie(res, result.token);
    return { teacher: result.teacher };
  }

  @Post('login')
  @HttpCode(200)
  @UseGuards(LoginThrottlerGuard)
  async login(
    @Body() dto: LoginTeacherDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(dto, req.ip || '');
    this.setAuthCookie(res, result.token);
    return { teacher: result.teacher };
  }

  @Post('logout')
  @HttpCode(200)
  @UseGuards(TeacherAuthGuard)
  async logout(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logout(teacher.id, req.ip || '');
    res.clearCookie(TEACHER_COOKIE_NAME, { path: '/' });
    return { ok: true };
  }

  @Get('me')
  @UseGuards(TeacherAuthGuard)
  async me(@CurrentTeacher() teacher: AuthenticatedTeacher) {
    return this.authService.getMe(teacher.id);
  }

  @Patch('me')
  @UseGuards(TeacherAuthGuard)
  async updateMe(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.authService.updateMe(teacher.id, dto);
  }

  @Post('change-password')
  @HttpCode(200)
  @UseGuards(TeacherAuthGuard)
  async changePassword(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.changePassword(teacher.id, dto, req.ip || '');
    this.setAuthCookie(res, result.token);
    return { ok: true };
  }
}
