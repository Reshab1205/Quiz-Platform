import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import * as crypto from 'crypto';
import { Connection, Model, Types } from 'mongoose';
import { AuditService } from '../audit/audit.module';
import { QuestionTypeRegistry } from '../common/question-type-registry';
import { Question, QuestionDocument } from '../schemas/question.schema';
import {
  QuizAssignment,
  QuizAssignmentDocument,
} from '../schemas/quiz-assignment.schema';
import {
  QuizAttempt,
  QuizAttemptDocument,
  SubmissionType,
} from '../schemas/quiz-attempt.schema';
import { QuizResult, QuizResultDocument } from '../schemas/quiz-result.schema';
import { Quiz, QuizDocument } from '../schemas/quiz.schema';
import {
  StudentAnswer,
  StudentAnswerDocument,
} from '../schemas/student-answer.schema';
import {
  StudentSession,
  StudentSessionDocument,
} from '../schemas/student-session.schema';
import { AnswerItemDto } from './student-access.dto';
import { AuthenticatedStudent } from './student-session.guard';

const GRACE_PERIOD_MS = 5000;

@Injectable()
export class StudentAccessService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StudentAccessService.name);
  private sweeperTimer: NodeJS.Timeout | null = null;
  private isSweeping = false;

  constructor(
    @InjectModel(Quiz.name) private readonly quizModel: Model<QuizDocument>,
    @InjectModel(Question.name)
    private readonly questionModel: Model<QuestionDocument>,
    @InjectModel(QuizAssignment.name)
    private readonly assignmentModel: Model<QuizAssignmentDocument>,
    @InjectModel(QuizAttempt.name)
    private readonly attemptModel: Model<QuizAttemptDocument>,
    @InjectModel(StudentAnswer.name)
    private readonly answerModel: Model<StudentAnswerDocument>,
    @InjectModel(QuizResult.name)
    private readonly resultModel: Model<QuizResultDocument>,
    @InjectModel(StudentSession.name)
    private readonly sessionModel: Model<StudentSessionDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV !== 'test') {
      this.sweeperTimer = setInterval(() => {
        void this.sweepExpiredAttempts();
      }, 30_000);
      this.sweeperTimer.unref?.();
    }
  }

  onModuleDestroy() {
    if (this.sweeperTimer) {
      clearInterval(this.sweeperTimer);
      this.sweeperTimer = null;
    }
  }

  async getPublicQuizInfo(rawAccessCode: string) {
    const accessCode = rawAccessCode.trim().toUpperCase();
    const quiz = await this.quizModel
      .findOne({ accessCode, status: 'PUBLISHED', isDeleted: false })
      .select(
        'accessCode title description durationMinutes questionCount totalMarks startAt endAt',
      )
      .lean();
    if (!quiz) {
      throw new NotFoundException({
        code: 'QUIZ_NOT_FOUND',
        message: 'Quiz not found or not available',
      });
    }

    const now = new Date();
    let availability: 'UPCOMING' | 'LIVE' | 'ENDED' = 'LIVE';
    if (now.getTime() < new Date(quiz.startAt).getTime()) {
      availability = 'UPCOMING';
    } else if (now.getTime() > new Date(quiz.endAt).getTime()) {
      availability = 'ENDED';
    }

    return {
      accessCode: quiz.accessCode,
      title: quiz.title,
      description: quiz.description,
      durationMinutes: quiz.durationMinutes,
      questionCount: quiz.questionCount,
      totalMarks: quiz.totalMarks,
      startAt: quiz.startAt,
      endAt: quiz.endAt,
      availability,
    };
  }

  async requestAccess(
    rawAccessCode: string,
    rawEmail: string,
    ip: string,
    userAgent: string,
  ) {
    const accessCode = rawAccessCode.trim().toUpperCase();
    const email = rawEmail.trim().toLowerCase();

    const quiz = await this.quizModel
      .findOne({ accessCode, status: 'PUBLISHED', isDeleted: false })
      .lean();
    if (!quiz) {
      throw new NotFoundException({
        code: 'QUIZ_NOT_FOUND',
        message: 'Quiz not found or not available',
      });
    }

    const assignment = await this.assignmentModel
      .findOne({ quizId: quiz._id, email, status: 'ACTIVE' })
      .lean();
    if (!assignment) {
      await this.audit.log(
        'STUDENT',
        email,
        'STUDENT_ACCESS_DENIED',
        'quizzes',
        String(quiz._id),
        { reason: 'NOT_ASSIGNED' },
        ip,
        quiz.teacherId,
      );
      throw new ForbiddenException({
        code: 'NOT_ASSIGNED',
        message: 'This email is not authorized for this quiz',
      });
    }

    await this.finalizeExpiredForAssignment(assignment._id, ip);

    const now = new Date();
    const attempts = await this.attemptModel
      .find({ assignmentId: assignment._id })
      .sort({ attemptNo: -1 })
      .lean();
    const inProgress = attempts.find((a) => a.status === 'IN_PROGRESS') || null;
    const submittedCount = attempts.filter((a) => a.status !== 'IN_PROGRESS').length;

    if (now.getTime() < new Date(quiz.startAt).getTime() && submittedCount === 0) {
      throw new ForbiddenException({
        code: 'QUIZ_NOT_STARTED',
        message: 'This quiz has not started yet',
        details: { startAt: quiz.startAt },
      });
    }

    if (
      now.getTime() > new Date(quiz.endAt).getTime() &&
      submittedCount === 0 &&
      !inProgress
    ) {
      throw new ForbiddenException({
        code: 'QUIZ_ENDED',
        message: 'This quiz availability window has ended',
        details: { endAt: quiz.endAt },
      });
    }

    const { canStart, reason } = this.evaluateStartEligibility(
      quiz,
      assignment.attemptsUsed,
      inProgress,
      now,
    );

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    const minExp = now.getTime() + 30 * 60_000;
    const endPlus30 = new Date(quiz.endAt).getTime() + 30 * 60_000;
    const maxExp = now.getTime() + 6 * 3600_000;
    const expiresAt = new Date(Math.min(Math.max(endPlus30, minExp), maxExp));

    await this.sessionModel.create({
      tokenHash,
      quizId: quiz._id,
      assignmentId: assignment._id,
      email,
      expiresAt,
      ip,
      userAgent,
    });

    await this.audit.log(
      'STUDENT',
      email,
      'STUDENT_ACCESS_GRANTED',
      'quizzes',
      String(quiz._id),
      { canStart, reason },
      ip,
      quiz.teacherId,
    );

    return {
      token: rawToken,
      accessCode: quiz.accessCode,
      expiresAt,
      payload: {
        email,
        canStart,
        reason,
        attemptsUsed: assignment.attemptsUsed,
        maxAttempts: quiz.maxAttempts,
        inProgressAttemptId: inProgress ? String(inProgress._id) : null,
      },
    };
  }

  async getSessionInfo(student: AuthenticatedStudent, ip: string) {
    const quiz = await this.quizModel
      .findOne({ _id: student.quizId, status: 'PUBLISHED', isDeleted: false })
      .lean();
    if (!quiz) {
      throw new NotFoundException({
        code: 'QUIZ_NOT_FOUND',
        message: 'Quiz not found or not available',
      });
    }

    await this.finalizeExpiredForAssignment(student.assignmentId, ip);

    const [assignment, attempts] = await Promise.all([
      this.assignmentModel.findById(student.assignmentId).lean(),
      this.attemptModel
        .find({ assignmentId: student.assignmentId })
        .sort({ attemptNo: -1 })
        .lean(),
    ]);

    const now = new Date();
    const inProgress = attempts.find((a) => a.status === 'IN_PROGRESS') || null;
    const { canStart, reason } = this.evaluateStartEligibility(
      quiz,
      assignment?.attemptsUsed || 0,
      inProgress,
      now,
    );

    return {
      email: student.email,
      quiz: {
        accessCode: quiz.accessCode,
        title: quiz.title,
        description: quiz.description,
        instructions: quiz.instructions,
        subject: quiz.subject,
        topic: quiz.topic,
        difficulty: quiz.difficulty,
        durationMinutes: quiz.durationMinutes,
        startAt: quiz.startAt,
        endAt: quiz.endAt,
        maxAttempts: quiz.maxAttempts,
        negativeMarking: quiz.negativeMarking,
        passPercentage: quiz.passPercentage,
        resultVisibility: quiz.resultVisibility,
        totalMarks: quiz.totalMarks,
        questionCount: quiz.questionCount,
      },
      canStart,
      reason,
      attemptsUsed: assignment?.attemptsUsed || 0,
      maxAttempts: quiz.maxAttempts,
      inProgressAttemptId: inProgress ? String(inProgress._id) : null,
      attempts: attempts.map((a) => ({
        id: String(a._id),
        attemptNo: a.attemptNo,
        status: a.status,
        startedAt: a.startedAt,
        submittedAt: a.submittedAt,
        submissionType: a.submissionType,
        resultAvailable:
          a.status !== 'IN_PROGRESS' &&
          this.checkResultVisibility(quiz, now).available,
      })),
    };
  }

  async startOrResumeAttempt(student: AuthenticatedStudent, ip: string) {
    const quiz = await this.quizModel
      .findOne({ _id: student.quizId, status: 'PUBLISHED', isDeleted: false })
      .lean();
    if (!quiz) {
      throw new NotFoundException({
        code: 'QUIZ_NOT_FOUND',
        message: 'Quiz not found or not available',
      });
    }

    await this.finalizeExpiredForAssignment(student.assignmentId, ip);

    const existingActive = await this.attemptModel
      .findOne({ assignmentId: student.assignmentId, status: 'IN_PROGRESS' })
      .lean();
    if (existingActive) {
      return {
        id: String(existingActive._id),
        attemptNo: existingActive.attemptNo,
        status: existingActive.status,
        startedAt: existingActive.startedAt,
        deadlineAt: existingActive.deadlineAt,
        serverNow: new Date(),
      };
    }

    const now = new Date();
    if (now.getTime() < new Date(quiz.startAt).getTime()) {
      throw new ForbiddenException({
        code: 'QUIZ_NOT_STARTED',
        message: 'Quiz has not started yet',
      });
    }
    if (now.getTime() > new Date(quiz.endAt).getTime()) {
      throw new ForbiddenException({
        code: 'QUIZ_ENDED',
        message: 'Quiz availability window has ended',
      });
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      const session = await this.connection.startSession();
      try {
        let created: QuizAttemptDocument | null = null;
        await session.withTransaction(async () => {
          const newAttemptId = new Types.ObjectId();
          const updatedAssignment = await this.assignmentModel.findOneAndUpdate(
            {
              _id: student.assignmentId,
              status: 'ACTIVE',
              attemptsUsed: { $lt: quiz.maxAttempts },
              activeAttemptId: null,
            },
            {
              $inc: { attemptsUsed: 1 },
              $set: { activeAttemptId: newAttemptId },
            },
            { new: true, session },
          );

          if (!updatedAssignment) {
            return;
          }

          const startedAt = new Date();
          const deadlineAt = new Date(
            Math.min(
              startedAt.getTime() + quiz.durationMinutes * 60_000,
              new Date(quiz.endAt).getTime(),
            ),
          );

          const [doc] = await this.attemptModel.create(
            [
              {
                _id: newAttemptId,
                teacherId: quiz.teacherId,
                quizId: quiz._id,
                assignmentId: student.assignmentId,
                email: student.email,
                attemptNo: updatedAssignment.attemptsUsed,
                status: 'IN_PROGRESS',
                startedAt,
                deadlineAt,
                submittedAt: null,
                submissionType: null,
              },
            ],
            { session },
          );
          created = doc;
        });

        if (created) {
          const doc = created as QuizAttemptDocument;
          return {
            id: String(doc._id),
            attemptNo: doc.attemptNo,
            status: doc.status,
            startedAt: doc.startedAt,
            deadlineAt: doc.deadlineAt,
            serverNow: new Date(),
          };
        }

        // Check if another concurrent request created an IN_PROGRESS attempt
        const raced = await this.attemptModel
          .findOne({ assignmentId: student.assignmentId, status: 'IN_PROGRESS' })
          .lean();
        if (raced) {
          return {
            id: String(raced._id),
            attemptNo: raced.attemptNo,
            status: raced.status,
            startedAt: raced.startedAt,
            deadlineAt: raced.deadlineAt,
            serverNow: new Date(),
          };
        }

        throw new ForbiddenException({
          code: 'MAX_ATTEMPTS_REACHED',
          message: 'Maximum number of attempts reached for this quiz',
        });
      } catch (err: unknown) {
        const e = err as { code?: number; message?: string };
        const isTransient =
          e?.code === 112 ||
          (e?.message || '').includes('WriteConflict') ||
          e?.code === 11000;
        if (isTransient && attempt < 2) {
          await new Promise((r) => setTimeout(r, 30 * (attempt + 1)));
          const raced = await this.attemptModel
            .findOne({ assignmentId: student.assignmentId, status: 'IN_PROGRESS' })
            .lean();
          if (raced) {
            return {
              id: String(raced._id),
              attemptNo: raced.attemptNo,
              status: raced.status,
              startedAt: raced.startedAt,
              deadlineAt: raced.deadlineAt,
              serverNow: new Date(),
            };
          }
          continue;
        }
        throw err;
      } finally {
        await session.endSession();
      }
    }

    throw new ForbiddenException({
      code: 'MAX_ATTEMPTS_REACHED',
      message: 'Unable to start quiz attempt',
    });
  }

  async getAttemptState(
    student: AuthenticatedStudent,
    attemptId: Types.ObjectId,
    ip: string,
  ) {
    let attempt = await this.attemptModel
      .findOne({ _id: attemptId, assignmentId: student.assignmentId })
      .lean();
    if (!attempt) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Attempt not found' });
    }

    if (
      attempt.status === 'IN_PROGRESS' &&
      Date.now() > new Date(attempt.deadlineAt).getTime() + GRACE_PERIOD_MS
    ) {
      await this.finalizeAttempt(attempt._id, 'LAZY_EXPIRED', ip);
      attempt = (await this.attemptModel.findById(attempt._id).lean())!;
    }

    const [quiz, questions, answers] = await Promise.all([
      this.quizModel
        .findById(student.quizId)
        .select('title durationMinutes negativeMarking totalMarks questionCount')
        .lean(),
      this.questionModel
        .find({ quizId: student.quizId })
        .sort({ position: 1 })
        .select('-answerKey')
        .lean(),
      this.answerModel
        .find({ attemptId: attempt._id })
        .select('questionId selectedOptions markedForReview visited clientSeq')
        .lean(),
    ]);

    return {
      attempt: {
        id: String(attempt._id),
        attemptNo: attempt.attemptNo,
        status: attempt.status,
        startedAt: attempt.startedAt,
        deadlineAt: attempt.deadlineAt,
        submittedAt: attempt.submittedAt,
        submissionType: attempt.submissionType,
        serverNow: new Date(),
      },
      quiz: {
        title: quiz?.title || '',
        durationMinutes: quiz?.durationMinutes || 0,
        negativeMarking: quiz?.negativeMarking || false,
        totalMarks: quiz?.totalMarks || 0,
        questionCount: quiz?.questionCount || 0,
      },
      questions: questions.map((q) => {
        const handler = QuestionTypeRegistry[q.type] || QuestionTypeRegistry.MCQ_SINGLE;
        return handler.toStudentView(q as unknown as Parameters<typeof handler.toStudentView>[0]);
      }),
      answers: answers.map((a) => ({
        questionId: String(a.questionId),
        selectedOptions: a.selectedOptions,
        markedForReview: a.markedForReview,
        visited: a.visited,
        clientSeq: a.clientSeq,
      })),
    };
  }

  async saveAnswers(
    student: AuthenticatedStudent,
    attemptId: Types.ObjectId,
    items: AnswerItemDto[],
    ip: string,
  ) {
    const attempt = await this.attemptModel
      .findOne({ _id: attemptId, assignmentId: student.assignmentId })
      .lean();
    if (!attempt) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Attempt not found' });
    }

    if (attempt.status !== 'IN_PROGRESS') {
      throw new ConflictException({
        code: 'ATTEMPT_CLOSED',
        message: 'This attempt has already been submitted',
      });
    }

    const nowMs = Date.now();
    if (nowMs > new Date(attempt.deadlineAt).getTime() + GRACE_PERIOD_MS) {
      await this.finalizeAttempt(attempt._id, 'LAZY_EXPIRED', ip);
      throw new ConflictException({
        code: 'ATTEMPT_CLOSED',
        message: 'Time expired. Your attempt has been automatically submitted.',
      });
    }

    const { accepted, stale } = await this.persistAnswerBatch(
      student.quizId,
      attempt._id,
      items,
    );

    const savedAt = new Date();
    return {
      accepted,
      stale,
      serverNow: savedAt,
      deadlineAt: attempt.deadlineAt,
      savedAt,
    };
  }

  async submitAttempt(
    student: AuthenticatedStudent,
    attemptId: Types.ObjectId,
    finalAnswers: AnswerItemDto[] | undefined,
    ip: string,
  ) {
    const attempt = await this.attemptModel
      .findOne({ _id: attemptId, assignmentId: student.assignmentId })
      .lean();
    if (!attempt) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Attempt not found' });
    }

    if (attempt.status !== 'IN_PROGRESS') {
      return {
        alreadySubmitted: true,
        status: attempt.status,
        submittedAt: attempt.submittedAt,
        submissionType: attempt.submissionType,
      };
    }

    const withinGrace = Date.now() <= new Date(attempt.deadlineAt).getTime() + GRACE_PERIOD_MS;
    if (finalAnswers && finalAnswers.length > 0 && withinGrace) {
      await this.persistAnswerBatch(student.quizId, attempt._id, finalAnswers);
    }

    const submissionType: SubmissionType = withinGrace ? 'MANUAL' : 'LAZY_EXPIRED';
    const finalized = await this.finalizeAttempt(attempt._id, submissionType, ip);

    return {
      alreadySubmitted: finalized.alreadyFinalized,
      status: finalized.attempt.status,
      submittedAt: finalized.attempt.submittedAt,
      submissionType: finalized.attempt.submissionType,
    };
  }

  async getAttemptResult(
    student: AuthenticatedStudent,
    attemptId: Types.ObjectId,
    ip: string,
  ) {
    let attempt = await this.attemptModel
      .findOne({ _id: attemptId, assignmentId: student.assignmentId })
      .lean();
    if (!attempt) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Attempt not found' });
    }

    if (attempt.status === 'IN_PROGRESS') {
      if (Date.now() > new Date(attempt.deadlineAt).getTime() + GRACE_PERIOD_MS) {
        await this.finalizeAttempt(attempt._id, 'LAZY_EXPIRED', ip);
        attempt = (await this.attemptModel.findById(attempt._id).lean())!;
      } else {
        throw new ConflictException({
          code: 'ATTEMPT_IN_PROGRESS',
          message: 'Attempt is still in progress',
        });
      }
    }

    const quiz = await this.quizModel.findById(student.quizId).lean();
    if (!quiz) {
      throw new NotFoundException({ code: 'QUIZ_NOT_FOUND', message: 'Quiz not found' });
    }

    const now = new Date();
    const vis = this.checkResultVisibility(quiz, now);
    if (!vis.available) {
      return {
        available: false,
        reason: vis.reason,
        availableAt: vis.availableAt ?? null,
        submission: {
          status: attempt.status,
          submittedAt: attempt.submittedAt,
          submissionType: attempt.submissionType,
        },
      };
    }

    const result = await this.resultModel.findOne({ attemptId: attempt._id }).lean();
    if (!result) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Result not found' });
    }

    const canShowBreakdown =
      Boolean(quiz.showCorrectAnswers) &&
      now.getTime() > new Date(quiz.endAt).getTime();

    let breakdown: unknown[] | undefined = undefined;
    if (canShowBreakdown) {
      const [questions, answers] = await Promise.all([
        this.questionModel
          .find({ quizId: quiz._id })
          .select('+answerKey')
          .sort({ position: 1 })
          .lean(),
        this.answerModel.find({ attemptId: attempt._id }).lean(),
      ]);
      const ansByQ = new Map(answers.map((a) => [String(a.questionId), a]));
      breakdown = questions.map((q) => {
        const a = ansByQ.get(String(q._id));
        return {
          questionId: String(q._id),
          position: q.position,
          title: q.title,
          prompt: q.prompt,
          options: q.options,
          selectedOptions: a?.selectedOptions || [],
          correctOptions: q.answerKey,
          isCorrect: Boolean(a?.isCorrect),
          awardedMarks: a?.awardedMarks ?? 0,
          marks: q.marks,
        };
      });
    }

    return {
      available: true,
      showCorrectAnswers: canShowBreakdown,
      submission: {
        status: attempt.status,
        submittedAt: attempt.submittedAt,
        submissionType: attempt.submissionType,
      },
      result: {
        totalMarks: result.totalMarks,
        obtainedMarks: result.obtainedMarks,
        percentage: result.percentage,
        passed: result.passed,
        correct: result.correct,
        incorrect: result.incorrect,
        unanswered: result.unanswered,
        timeTakenSeconds: result.timeTakenSeconds,
        submittedAt: result.submittedAt,
      },
      ...(breakdown ? { breakdown } : {}),
    };
  }

  async sweepExpiredAttempts(): Promise<number> {
    if (this.isSweeping) return 0;
    this.isSweeping = true;
    try {
      const cutoff = new Date(Date.now() - GRACE_PERIOD_MS);
      const expired = await this.attemptModel
        .find({ status: 'IN_PROGRESS', deadlineAt: { $lt: cutoff } })
        .limit(200)
        .select('_id')
        .lean();

      let count = 0;
      for (const att of expired) {
        try {
          const res = await this.finalizeAttempt(att._id, 'AUTO_TIMER', 'system');
          if (!res.alreadyFinalized) count++;
        } catch (err) {
          this.logger.warn(
            `Failed to auto-submit attempt ${String(att._id)}: ${(err as Error).message}`,
          );
        }
      }
      return count;
    } finally {
      this.isSweeping = false;
    }
  }

  async finalizeAttempt(
    attemptId: Types.ObjectId,
    submissionType: SubmissionType,
    ip = '',
  ): Promise<{ alreadyFinalized: boolean; attempt: QuizAttemptDocument }> {
    const session = await this.connection.startSession();
    try {
      let alreadyFinalized = false;
      let finalizedAttempt: QuizAttemptDocument | null = null;

      await session.withTransaction(async () => {
        const existing = await this.attemptModel
          .findById(attemptId)
          .session(session);
        if (!existing) {
          throw new NotFoundException({ code: 'NOT_FOUND', message: 'Attempt not found' });
        }
        if (existing.status !== 'IN_PROGRESS') {
          alreadyFinalized = true;
          finalizedAttempt = existing;
          return;
        }

        const now = new Date();
        const submittedAt =
          submissionType === 'MANUAL' ? now : new Date(existing.deadlineAt);
        const nextStatus =
          submissionType === 'MANUAL' ? 'SUBMITTED' : 'AUTO_SUBMITTED';

        const transitioned = await this.attemptModel.findOneAndUpdate(
          { _id: attemptId, status: 'IN_PROGRESS' },
          {
            $set: {
              status: nextStatus,
              submittedAt,
              submissionType,
            },
          },
          { new: true, session },
        );

        if (!transitioned) {
          alreadyFinalized = true;
          finalizedAttempt = (await this.attemptModel
            .findById(attemptId)
            .session(session))!;
          return;
        }

        finalizedAttempt = transitioned;

        const [quiz, questions, answers] = await Promise.all([
          this.quizModel.findById(existing.quizId).session(session).lean(),
          this.questionModel
            .find({ quizId: existing.quizId })
            .select('+answerKey')
            .sort({ position: 1 })
            .session(session)
            .lean(),
          this.answerModel
            .find({ attemptId })
            .session(session)
            .lean(),
        ]);

        const ansByQ = new Map(answers.map((a) => [String(a.questionId), a]));
        let rawTotal = 0;
        let totalMarks = 0;
        let correct = 0;
        let incorrect = 0;
        let unanswered = 0;

        const answerUpdates: Parameters<typeof this.answerModel.bulkWrite>[0] = [];
        for (const q of questions) {
          totalMarks += q.marks;
          const ans = ansByQ.get(String(q._id));
          const selected = ans?.selectedOptions || [];
          const handler = QuestionTypeRegistry[q.type] || QuestionTypeRegistry.MCQ_SINGLE;
          const outcome = handler.grade(
            q,
            selected,
            Boolean(quiz?.negativeMarking),
          );

          rawTotal += outcome.awarded;
          if (!outcome.answered) {
            unanswered++;
          } else if (outcome.isCorrect) {
            correct++;
          } else {
            incorrect++;
          }

          answerUpdates.push({
            updateOne: {
              filter: { attemptId, questionId: q._id },
              update: {
                $set: {
                  quizId: existing.quizId,
                  isCorrect: outcome.isCorrect,
                  awardedMarks: outcome.awarded,
                  graded: true,
                },
                $setOnInsert: {
                  selectedOptions: [],
                  markedForReview: false,
                  visited: false,
                  clientSeq: 0,
                },
              },
              upsert: true,
            },
          });
        }

        if (answerUpdates.length > 0) {
          await this.answerModel.bulkWrite(answerUpdates, { session });
        }

        // Clamp negative total marks to >= 0
        const obtainedMarks = Math.max(0, Math.round(rawTotal * 100) / 100);
        const roundedTotal = Math.round(totalMarks * 100) / 100;
        const percentage =
          roundedTotal > 0
            ? Math.round((obtainedMarks / roundedTotal) * 10000) / 100
            : 0;
        const passed = percentage >= (quiz?.passPercentage ?? 40);
        const timeTakenSeconds = Math.max(
          0,
          Math.round(
            (submittedAt.getTime() - new Date(existing.startedAt).getTime()) / 1000,
          ),
        );

        await this.resultModel.create(
          [
            {
              attemptId,
              teacherId: existing.teacherId,
              quizId: existing.quizId,
              assignmentId: existing.assignmentId,
              email: existing.email,
              totalMarks: roundedTotal,
              obtainedMarks,
              percentage,
              passed,
              correct,
              incorrect,
              unanswered,
              timeTakenSeconds,
              submittedAt,
            },
          ],
          { session },
        );

        await this.assignmentModel.updateOne(
          { _id: existing.assignmentId, activeAttemptId: attemptId },
          { $set: { activeAttemptId: null } },
          { session },
        );
      });

      if (!alreadyFinalized && finalizedAttempt) {
        const doc = finalizedAttempt as QuizAttemptDocument;
        await this.audit.log(
          submissionType === 'AUTO_TIMER' ? 'SYSTEM' : 'STUDENT',
          submissionType === 'AUTO_TIMER' ? 'sweeper' : doc.email,
          submissionType === 'MANUAL' ? 'ATTEMPT_SUBMITTED' : 'ATTEMPT_AUTO_SUBMITTED',
          'quizAttempts',
          String(attemptId),
          { quizId: String(doc.quizId), submissionType },
          ip,
          doc.teacherId,
        );
      }

      return { alreadyFinalized, attempt: finalizedAttempt! };
    } finally {
      await session.endSession();
    }
  }

  private async finalizeExpiredForAssignment(
    assignmentId: Types.ObjectId,
    ip: string,
  ) {
    const cutoff = new Date(Date.now() - GRACE_PERIOD_MS);
    const expired = await this.attemptModel
      .find({
        assignmentId,
        status: 'IN_PROGRESS',
        deadlineAt: { $lt: cutoff },
      })
      .select('_id')
      .lean();
    for (const att of expired) {
      await this.finalizeAttempt(att._id, 'LAZY_EXPIRED', ip);
    }
  }

  private async persistAnswerBatch(
    quizId: Types.ObjectId,
    attemptId: Types.ObjectId,
    items: AnswerItemDto[],
  ): Promise<{ accepted: number; stale: number }> {
    if (!items || items.length === 0) {
      return { accepted: 0, stale: 0 };
    }

    const qIds = Array.from(new Set(items.map((i) => i.questionId))).map(
      (id) => new Types.ObjectId(id),
    );
    const questions = await this.questionModel
      .find({ _id: { $in: qIds }, quizId })
      .select('_id type options')
      .lean();
    const qMap = new Map(questions.map((q) => [String(q._id), q]));

    for (const item of items) {
      const q = qMap.get(item.questionId);
      if (!q) {
        throw new BadRequestException({
          code: 'INVALID_QUESTION',
          message: `Question ${item.questionId} does not belong to this quiz`,
        });
      }
      const handler = QuestionTypeRegistry[q.type] || QuestionTypeRegistry.MCQ_SINGLE;
      if (!handler.validateResponse(item.selectedOptions, q)) {
        throw new BadRequestException({
          code: 'INVALID_ANSWER_SELECTION',
          message: `Invalid answer choice selection for question ${item.questionId}`,
        });
      }
    }

    const ops = items.map((item) => ({
      updateOne: {
        filter: {
          attemptId,
          questionId: new Types.ObjectId(item.questionId),
          clientSeq: { $lt: item.clientSeq },
        },
        update: {
          $set: {
            quizId,
            selectedOptions: item.selectedOptions,
            markedForReview: item.markedForReview,
            visited: item.visited,
            clientSeq: item.clientSeq,
          },
        },
        upsert: true,
      },
    }));

    let accepted = 0;
    try {
      const res = await this.answerModel.bulkWrite(ops, { ordered: false });
      accepted = (res.upsertedCount || 0) + (res.modifiedCount || 0);
    } catch (err: unknown) {
      const bwe = err as {
        code?: number;
        result?: { nUpserted?: number; nModified?: number; upsertedCount?: number; modifiedCount?: number };
        writeErrors?: { code?: number }[];
      };
      if (bwe?.writeErrors?.every((we) => we.code === 11000)) {
        accepted =
          (bwe.result?.upsertedCount ?? bwe.result?.nUpserted ?? 0) +
          (bwe.result?.modifiedCount ?? bwe.result?.nModified ?? 0);
      } else if (bwe?.code === 11000) {
        accepted = 0;
      } else {
        throw err;
      }
    }

    return { accepted, stale: Math.max(0, items.length - accepted) };
  }

  private evaluateStartEligibility(
    quiz: { startAt: Date; endAt: Date; maxAttempts: number },
    attemptsUsed: number,
    inProgress: { _id: unknown; deadlineAt: Date } | null,
    now: Date,
  ): { canStart: boolean; reason: string | null } {
    if (
      inProgress &&
      now.getTime() <= new Date(inProgress.deadlineAt).getTime() + GRACE_PERIOD_MS &&
      now.getTime() <= new Date(quiz.endAt).getTime()
    ) {
      return { canStart: true, reason: null };
    }
    if (now.getTime() < new Date(quiz.startAt).getTime()) {
      return { canStart: false, reason: 'QUIZ_NOT_STARTED' };
    }
    if (now.getTime() > new Date(quiz.endAt).getTime()) {
      return { canStart: false, reason: 'QUIZ_ENDED' };
    }
    if (attemptsUsed >= quiz.maxAttempts) {
      return { canStart: false, reason: 'MAX_ATTEMPTS_REACHED' };
    }
    return { canStart: true, reason: null };
  }

  private checkResultVisibility(
    quiz: {
      resultVisibility: string;
      endAt: Date;
      resultsReleasedAt: Date | null;
    },
    now: Date,
  ): { available: boolean; reason?: string; availableAt?: Date } {
    switch (quiz.resultVisibility) {
      case 'IMMEDIATE':
        return { available: true };
      case 'AFTER_QUIZ_ENDS':
        if (now.getTime() > new Date(quiz.endAt).getTime()) {
          return { available: true };
        }
        return {
          available: false,
          reason: 'AVAILABLE_AFTER_QUIZ_ENDS',
          availableAt: quiz.endAt,
        };
      case 'MANUAL_RELEASE':
        if (quiz.resultsReleasedAt) {
          return { available: true };
        }
        return { available: false, reason: 'PENDING_TEACHER_RELEASE' };
      case 'HIDDEN':
      default:
        return { available: false, reason: 'RESULTS_HIDDEN' };
    }
  }
}
