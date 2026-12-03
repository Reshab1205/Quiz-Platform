import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { IsOptional, IsString } from 'class-validator';
import { Types } from 'mongoose';
import { TeacherAuthGuard } from '../auth/teacher-auth.guard';
import { AuthenticatedTeacher, CurrentTeacher } from '../auth/teacher.decorator';
import { PaginationDto } from '../common/pagination.dto';
import { ParseObjectIdPipe } from '../common/parse-objectid.pipe';
import { StudentsService } from './students.service';

class ListStudentsDto extends PaginationDto {
  @IsOptional()
  @IsString()
  search?: string;
}

@Controller('students')
@UseGuards(TeacherAuthGuard)
export class StudentsController {
  constructor(private readonly studentsService: StudentsService) {}

  @Get()
  list(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Query() query: ListStudentsDto,
  ) {
    return this.studentsService.listStudents(
      teacher.id,
      query.search,
      query.page,
      query.limit,
    );
  }

  @Get(':id')
  detail(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
  ) {
    return this.studentsService.getStudentDetail(teacher.id, id);
  }
}
