import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { Types } from 'mongoose';
import { TeacherAuthGuard } from '../auth/teacher-auth.guard';
import { AuthenticatedTeacher, CurrentTeacher } from '../auth/teacher.decorator';
import { PaginationDto } from '../common/pagination.dto';
import { ParseObjectIdPipe } from '../common/parse-objectid.pipe';
import {
  ListQuizzesDto,
  UpdateQuestionDto,
  UpdateQuizDto,
} from './quizzes.dto';
import { QuizzesService } from './quizzes.service';

@Controller('quizzes')
@UseGuards(TeacherAuthGuard)
export class QuizzesController {
  constructor(private readonly quizzesService: QuizzesService) {}

  @Get()
  list(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Query() query: ListQuizzesDto,
  ) {
    return this.quizzesService.listQuizzes(
      teacher.id,
      query.search,
      query.state,
      query.page,
      query.limit,
    );
  }

  @Get(':id')
  getOne(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
  ) {
    return this.quizzesService.getQuiz(teacher.id, id);
  }

  @Patch(':id')
  update(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Body() dto: UpdateQuizDto,
  ) {
    return this.quizzesService.updateQuiz(teacher.id, id, dto);
  }

  @Delete(':id')
  remove(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Req() req: Request,
  ) {
    return this.quizzesService.deleteQuiz(teacher.id, id, req.ip || '');
  }

  @Post(':id/publish')
  @HttpCode(200)
  publish(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Req() req: Request,
  ) {
    return this.quizzesService.publishQuiz(teacher.id, id, req.ip || '');
  }

  @Post(':id/archive')
  @HttpCode(200)
  archive(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Req() req: Request,
  ) {
    return this.quizzesService.archiveQuiz(teacher.id, id, req.ip || '');
  }

  @Post(':id/release-results')
  @HttpCode(200)
  releaseResults(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Req() req: Request,
  ) {
    return this.quizzesService.releaseResults(teacher.id, id, req.ip || '');
  }

  @Get(':id/questions')
  listQuestions(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Query() query: PaginationDto,
  ) {
    return this.quizzesService.listQuestions(
      teacher.id,
      id,
      query.page,
      query.limit,
    );
  }

  @Patch(':id/questions/:qid')
  updateQuestion(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Param('qid', ParseObjectIdPipe) qid: Types.ObjectId,
    @Body() dto: UpdateQuestionDto,
  ) {
    return this.quizzesService.updateQuestion(teacher.id, id, qid, dto);
  }

  @Delete(':id/questions/:qid')
  deleteQuestion(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Param('qid', ParseObjectIdPipe) qid: Types.ObjectId,
  ) {
    return this.quizzesService.deleteQuestion(teacher.id, id, qid);
  }
}
