import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Group, GroupMember, GroupMemberSchema, GroupSchema } from '../schemas/group.schema';
import { QuizAssignment, QuizAssignmentSchema } from '../schemas/quiz-assignment.schema';
import { QuizAttempt, QuizAttemptSchema } from '../schemas/quiz-attempt.schema';
import { Quiz, QuizSchema } from '../schemas/quiz.schema';
import { StudentSession, StudentSessionSchema } from '../schemas/student-session.schema';
import { Student, StudentSchema } from '../schemas/student.schema';
import { AssignmentsController } from './assignments.controller';
import { AssignmentsService } from './assignments.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Quiz.name, schema: QuizSchema },
      { name: Group.name, schema: GroupSchema },
      { name: GroupMember.name, schema: GroupMemberSchema },
      { name: Student.name, schema: StudentSchema },
      { name: QuizAssignment.name, schema: QuizAssignmentSchema },
      { name: QuizAttempt.name, schema: QuizAttemptSchema },
      { name: StudentSession.name, schema: StudentSessionSchema },
    ]),
  ],
  controllers: [AssignmentsController],
  providers: [AssignmentsService],
})
export class AssignmentsModule {}
