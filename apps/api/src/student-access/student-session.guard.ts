import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import * as crypto from 'crypto';
import { Request } from 'express';
import { Model, Types } from 'mongoose';
import {
  QuizAssignment,
  QuizAssignmentDocument,
} from '../schemas/quiz-assignment.schema';
import { Quiz, QuizDocument } from '../schemas/quiz.schema';
import {
  StudentSession,
  StudentSessionDocument,
} from '../schemas/student-session.schema';

export const STUDENT_COOKIE_NAME = 'qm_student';

export interface AuthenticatedStudent {
  assignmentId: Types.ObjectId;
  quizId: Types.ObjectId;
  teacherId: Types.ObjectId;
  email: string;
  accessCode: string;
}

@Injectable()
export class StudentSessionGuard implements CanActivate {
  constructor(
    @InjectModel(StudentSession.name)
    private readonly sessionModel: Model<StudentSessionDocument>,
    @InjectModel(Quiz.name)
    private readonly quizModel: Model<QuizDocument>,
    @InjectModel(QuizAssignment.name)
    private readonly assignmentModel: Model<QuizAssignmentDocument>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<
      Request & { student?: AuthenticatedStudent }
    >();
    const rawCode = String(req.params?.accessCode || '').trim().toUpperCase();
    if (!rawCode) {
      throw new NotFoundException({
        code: 'QUIZ_NOT_FOUND',
        message: 'Quiz not found or not available',
      });
    }

    const token = req.cookies?.[STUDENT_COOKIE_NAME];
    if (!token || typeof token !== 'string') {
      throw new UnauthorizedException({
        code: 'STUDENT_UNAUTHORIZED',
        message: 'Student session required. Please enter your assigned email.',
      });
    }

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const session = await this.sessionModel
      .findOne({ tokenHash, expiresAt: { $gt: new Date() } })
      .lean();
    if (!session) {
      throw new UnauthorizedException({
        code: 'STUDENT_UNAUTHORIZED',
        message: 'Your quiz session has expired. Please re-enter your email.',
      });
    }

    const quiz = await this.quizModel
      .findOne({
        _id: session.quizId,
        accessCode: rawCode,
        status: 'PUBLISHED',
        isDeleted: false,
      })
      .select('_id teacherId accessCode')
      .lean();
    if (!quiz) {
      throw new UnauthorizedException({
        code: 'STUDENT_UNAUTHORIZED',
        message: 'Session does not match this quiz',
      });
    }

    const assignment = await this.assignmentModel
      .findOne({ _id: session.assignmentId, quizId: quiz._id })
      .select('_id status email')
      .lean();
    if (!assignment || assignment.status !== 'ACTIVE') {
      throw new ForbiddenException({
        code: 'NOT_ASSIGNED',
        message: 'Your access to this quiz is no longer active',
      });
    }

    req.student = {
      assignmentId: assignment._id,
      quizId: quiz._id,
      teacherId: quiz.teacherId,
      email: assignment.email,
      accessCode: quiz.accessCode,
    };
    return true;
  }
}
