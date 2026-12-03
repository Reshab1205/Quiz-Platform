import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { Types } from 'mongoose';
import { TeacherAuthGuard } from '../auth/teacher-auth.guard';
import { AuthenticatedTeacher, CurrentTeacher } from '../auth/teacher.decorator';
import { ParseObjectIdPipe } from '../common/parse-objectid.pipe';
import { AssignStudentsDto, ListAssignmentsDto } from './assignments.dto';
import { AssignmentsService } from './assignments.service';

@Controller('quizzes/:quizId/assignments')
@UseGuards(TeacherAuthGuard)
export class AssignmentsController {
  constructor(private readonly assignmentsService: AssignmentsService) {}

  @Post('preview')
  @HttpCode(200)
  preview(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('quizId', ParseObjectIdPipe) quizId: Types.ObjectId,
    @Body() dto: AssignStudentsDto,
  ) {
    return this.assignmentsService.preview(teacher.id, quizId, dto);
  }

  @Post()
  @HttpCode(200)
  assign(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('quizId', ParseObjectIdPipe) quizId: Types.ObjectId,
    @Body() dto: AssignStudentsDto,
    @Req() req: Request,
  ) {
    return this.assignmentsService.assign(teacher.id, quizId, dto, req.ip || '');
  }

  @Get()
  list(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('quizId', ParseObjectIdPipe) quizId: Types.ObjectId,
    @Query() query: ListAssignmentsDto,
  ) {
    return this.assignmentsService.listAssignments(
      teacher.id,
      quizId,
      query.search,
      query.status,
      query.groupId,
      query.page,
      query.limit,
    );
  }

  @Delete(':assignmentId')
  revoke(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('quizId', ParseObjectIdPipe) quizId: Types.ObjectId,
    @Param('assignmentId', ParseObjectIdPipe) assignmentId: Types.ObjectId,
    @Req() req: Request,
  ) {
    return this.assignmentsService.revokeAssignment(
      teacher.id,
      quizId,
      assignmentId,
      req.ip || '',
    );
  }
}
