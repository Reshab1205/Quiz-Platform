import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Group, GroupMember, GroupMemberSchema, GroupSchema } from '../schemas/group.schema';
import { QuizAssignment, QuizAssignmentSchema } from '../schemas/quiz-assignment.schema';
import { QuizResult, QuizResultSchema } from '../schemas/quiz-result.schema';
import { Quiz, QuizSchema } from '../schemas/quiz.schema';
import { Student, StudentSchema } from '../schemas/student.schema';
import { StudentsController } from './students.controller';
import { StudentsService } from './students.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Student.name, schema: StudentSchema },
      { name: GroupMember.name, schema: GroupMemberSchema },
      { name: Group.name, schema: GroupSchema },
      { name: QuizAssignment.name, schema: QuizAssignmentSchema },
      { name: QuizResult.name, schema: QuizResultSchema },
      { name: Quiz.name, schema: QuizSchema },
    ]),
  ],
  controllers: [StudentsController],
  providers: [StudentsService],
})
export class StudentsModule {}
