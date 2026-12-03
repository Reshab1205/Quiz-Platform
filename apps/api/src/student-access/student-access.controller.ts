import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { ParseObjectIdPipe } from '../common/parse-objectid.pipe';
import { AccessThrottlerGuard } from '../common/proxy-throttler.guard';
import {
  RequestQuizAccessDto,
  SaveAnswersDto,
  SubmitAttemptDto,
} from './student-access.dto';
import { StudentAccessService } from './student-access.service';
import {
  AuthenticatedStudent,
  STUDENT_COOKIE_NAME,
  StudentSessionGuard,
} from './student-session.guard';
import { CurrentStudent } from './student.decorator';

@Controller('student/quizzes/:accessCode')
export class StudentAccessController {
  constructor(
    private readonly studentService: StudentAccessService,
    private readonly config: ConfigService,
  ) {}

  @Get()
  getPublicInfo(@Param('accessCode') accessCode: string) {
    return this.studentService.getPublicQuizInfo(accessCode);
  }

  @Post('access')
  @HttpCode(200)
  @UseGuards(AccessThrottlerGuard)
  async requestAccess(
    @Param('accessCode') accessCode: string,
    @Body() dto: RequestQuizAccessDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.studentService.requestAccess(
      accessCode,
      dto.email,
      req.ip || '',
      String(req.headers['user-agent'] || ''),
    );

    const isProd = this.config.get<string>('NODE_ENV') === 'production';
    res.cookie(STUDENT_COOKIE_NAME, result.token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      path: `/api/v1/student/quizzes/${result.accessCode}`,
      expires: result.expiresAt,
    });

    return result.payload;
  }

  @Get('session')
  @UseGuards(StudentSessionGuard)
  getSession(
    @CurrentStudent() student: AuthenticatedStudent,
    @Req() req: Request,
  ) {
    return this.studentService.getSessionInfo(student, req.ip || '');
  }

  @Post('attempts')
  @HttpCode(201)
  @UseGuards(StudentSessionGuard)
  startAttempt(
    @CurrentStudent() student: AuthenticatedStudent,
    @Req() req: Request,
  ) {
    return this.studentService.startOrResumeAttempt(student, req.ip || '');
  }

  @Get('attempts/:attemptId')
  @UseGuards(StudentSessionGuard)
  getAttemptState(
    @CurrentStudent() student: AuthenticatedStudent,
    @Param('attemptId', ParseObjectIdPipe) attemptId: Types.ObjectId,
    @Req() req: Request,
  ) {
    return this.studentService.getAttemptState(student, attemptId, req.ip || '');
  }

  @Post('attempts/:attemptId/answers')
  @HttpCode(200)
  @UseGuards(StudentSessionGuard)
  saveAnswers(
    @CurrentStudent() student: AuthenticatedStudent,
    @Param('attemptId', ParseObjectIdPipe) attemptId: Types.ObjectId,
    @Body() dto: SaveAnswersDto,
    @Req() req: Request,
  ) {
    return this.studentService.saveAnswers(
      student,
      attemptId,
      dto.answers,
      req.ip || '',
    );
  }

  @Post('attempts/:attemptId/submit')
  @HttpCode(200)
  @UseGuards(StudentSessionGuard)
  submitAttempt(
    @CurrentStudent() student: AuthenticatedStudent,
    @Param('attemptId', ParseObjectIdPipe) attemptId: Types.ObjectId,
    @Body() dto: SubmitAttemptDto,
    @Req() req: Request,
  ) {
    return this.studentService.submitAttempt(
      student,
      attemptId,
      dto.answers,
      req.ip || '',
    );
  }

  @Get('attempts/:attemptId/result')
  @UseGuards(StudentSessionGuard)
  getResult(
    @CurrentStudent() student: AuthenticatedStudent,
    @Param('attemptId', ParseObjectIdPipe) attemptId: Types.ObjectId,
    @Req() req: Request,
  ) {
    return this.studentService.getAttemptResult(student, attemptId, req.ip || '');
  }
}
