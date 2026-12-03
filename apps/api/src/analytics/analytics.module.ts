import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Group, GroupSchema } from '../schemas/group.schema';
import { Question, QuestionSchema } from '../schemas/question.schema';
import {
  QuizAssignment,
  QuizAssignmentSchema,
} from '../schemas/quiz-assignment.schema';
import { QuizAttempt, QuizAttemptSchema } from '../schemas/quiz-attempt.schema';
import { QuizResult, QuizResultSchema } from '../schemas/quiz-result.schema';
import { Quiz, QuizSchema } from '../schemas/quiz.schema';
import {
  StudentAnswer,
  StudentAnswerSchema,
} from '../schemas/student-answer.schema';
import { Student, StudentSchema } from '../schemas/student.schema';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Quiz.name, schema: QuizSchema },
      { name: Question.name, schema: QuestionSchema },
      { name: Group.name, schema: GroupSchema },
      { name: Student.name, schema: StudentSchema },
      { name: QuizAssignment.name, schema: QuizAssignmentSchema },
      { name: QuizAttempt.name, schema: QuizAttemptSchema },
      { name: StudentAnswer.name, schema: StudentAnswerSchema },
      { name: QuizResult.name, schema: QuizResultSchema },
    ]),
  ],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
