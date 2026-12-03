import {
  Controller,
  Get,
  Param,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { TeacherAuthGuard } from '../auth/teacher-auth.guard';
import { AuthenticatedTeacher, CurrentTeacher } from '../auth/teacher.decorator';
import { ParseObjectIdPipe } from '../common/parse-objectid.pipe';
import { QuizReportsQueryDto } from './analytics.dto';
import { AnalyticsService } from './analytics.service';

@Controller()
@UseGuards(TeacherAuthGuard)
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('dashboard')
  getDashboard(@CurrentTeacher() teacher: AuthenticatedTeacher) {
    return this.analyticsService.getDashboard(teacher.id);
  }

  @Get('quizzes/:id/analytics')
  getQuizAnalytics(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
  ) {
    return this.analyticsService.getQuizAnalytics(teacher.id, id);
  }

  @Get('quizzes/:id/analytics/questions')
  getQuestionAnalytics(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
  ) {
    return this.analyticsService.getQuestionAnalytics(teacher.id, id);
  }

  @Get('quizzes/:id/reports')
  getReports(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Query() query: QuizReportsQueryDto,
  ) {
    return this.analyticsService.getReports(teacher.id, id, query);
  }

  @Get('quizzes/:id/reports/export')
  async exportReport(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.analyticsService.exportReport(
      teacher.id,
      id,
      req.ip || '',
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(filename)}"`,
    );
    res.send(buffer);
  }

  @Get('quizzes/:id/attempts/:attemptId')
  getAttemptDetail(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Param('attemptId', ParseObjectIdPipe) attemptId: Types.ObjectId,
  ) {
    return this.analyticsService.getAttemptDetail(teacher.id, id, attemptId);
  }
}
