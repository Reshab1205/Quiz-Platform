import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Question, QuestionSchema } from '../schemas/question.schema';
import { QuizAssignment, QuizAssignmentSchema } from '../schemas/quiz-assignment.schema';
import { QuizAttempt, QuizAttemptSchema } from '../schemas/quiz-attempt.schema';
import { QuizResult, QuizResultSchema } from '../schemas/quiz-result.schema';
import { Quiz, QuizSchema } from '../schemas/quiz.schema';
import { StudentAnswer, StudentAnswerSchema } from '../schemas/student-answer.schema';
import { StudentSession, StudentSessionSchema } from '../schemas/student-session.schema';
import { StudentAccessController } from './student-access.controller';
import { StudentAccessService } from './student-access.service';
import { StudentSessionGuard } from './student-session.guard';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Quiz.name, schema: QuizSchema },
      { name: Question.name, schema: QuestionSchema },
      { name: QuizAssignment.name, schema: QuizAssignmentSchema },
      { name: QuizAttempt.name, schema: QuizAttemptSchema },
      { name: StudentAnswer.name, schema: StudentAnswerSchema },
      { name: QuizResult.name, schema: QuizResultSchema },
      { name: StudentSession.name, schema: StudentSessionSchema },
    ]),
  ],
  controllers: [StudentAccessController],
  providers: [StudentAccessService, StudentSessionGuard],
  exports: [StudentAccessService],
})
export class StudentAccessModule {}
