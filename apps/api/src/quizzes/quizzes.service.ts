import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { AuditService } from '../audit/audit.module';
import { buildPaginationMeta, PaginatedResult } from '../common/pagination.dto';
import { computeQuestionContentHash } from '../excel-import/excel-parser.service';
import { Question, QuestionDocument } from '../schemas/question.schema';
import { Quiz, QuizDocument } from '../schemas/quiz.schema';
import { UpdateQuestionDto, UpdateQuizDto } from './quizzes.dto';

export type DerivedQuizState =
  | 'draft'
  | 'scheduled'
  | 'live'
  | 'completed'
  | 'archived';

export function deriveQuizState(
  quiz: { status: string; startAt: Date; endAt: Date },
  now = new Date(),
): DerivedQuizState {
  if (quiz.status === 'DRAFT') return 'draft';
  if (quiz.status === 'ARCHIVED') return 'archived';
  if (now.getTime() < new Date(quiz.startAt).getTime()) return 'scheduled';
  if (now.getTime() <= new Date(quiz.endAt).getTime()) return 'live';
  return 'completed';
}

@Injectable()
export class QuizzesService {
  constructor(
    @InjectModel(Quiz.name) private readonly quizModel: Model<QuizDocument>,
    @InjectModel(Question.name)
    private readonly questionModel: Model<QuestionDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly audit: AuditService,
  ) {}

  async listQuizzes(
    teacherId: Types.ObjectId,
    search: string | undefined,
    state: DerivedQuizState | undefined,
    page: number,
    limit: number,
  ) {
    const now = new Date();
    const filter: Record<string, unknown> = { teacherId, isDeleted: false };

    if (search && search.trim()) {
      const re = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: re }, { subject: re }, { topic: re }, { accessCode: re }];
    }

    if (state === 'draft') {
      filter.status = 'DRAFT';
    } else if (state === 'archived') {
      filter.status = 'ARCHIVED';
    } else if (state === 'scheduled') {
      filter.status = 'PUBLISHED';
      filter.startAt = { $gt: now };
    } else if (state === 'live') {
      filter.status = 'PUBLISHED';
      filter.startAt = { $lte: now };
      filter.endAt = { $gte: now };
    } else if (state === 'completed') {
      filter.status = 'PUBLISHED';
      filter.endAt = { $lt: now };
    }

    const [items, total] = await Promise.all([
      this.quizModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.quizModel.countDocuments(filter),
    ]);

    return new PaginatedResult(
      items.map((q) => this.formatQuiz(q, now)),
      buildPaginationMeta(page, limit, total),
    );
  }

  async getQuiz(teacherId: Types.ObjectId, quizId: Types.ObjectId) {
    const quiz = await this.quizModel
      .findOne({ _id: quizId, teacherId, isDeleted: false })
      .lean();
    if (!quiz) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Quiz not found' });
    }
    return this.formatQuiz(quiz);
  }

  async updateQuiz(
    teacherId: Types.ObjectId,
    quizId: Types.ObjectId,
    dto: UpdateQuizDto,
  ) {
    const quiz = await this.quizModel.findOne({
      _id: quizId,
      teacherId,
      isDeleted: false,
    });
    if (!quiz) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Quiz not found' });
    }

    const nextStart = dto.startAt ? new Date(dto.startAt) : quiz.startAt;
    const nextEnd = dto.endAt ? new Date(dto.endAt) : quiz.endAt;
    if (nextEnd.getTime() <= nextStart.getTime()) {
      throw new BadRequestException({
        code: 'INVALID_DATES',
        message: 'End date/time must be strictly after Start date/time',
      });
    }

    if (dto.title !== undefined) quiz.title = dto.title.trim();
    if (dto.description !== undefined) quiz.description = dto.description.trim();
    if (dto.instructions !== undefined) quiz.instructions = dto.instructions.trim();
    if (dto.subject !== undefined) quiz.subject = dto.subject.trim();
    if (dto.topic !== undefined) quiz.topic = dto.topic.trim();
    if (dto.difficulty !== undefined) quiz.difficulty = dto.difficulty.trim();
    if (dto.durationMinutes !== undefined) quiz.durationMinutes = dto.durationMinutes;
    if (dto.startAt !== undefined) quiz.startAt = nextStart;
    if (dto.endAt !== undefined) quiz.endAt = nextEnd;
    if (dto.maxAttempts !== undefined) quiz.maxAttempts = dto.maxAttempts;
    if (dto.negativeMarking !== undefined) quiz.negativeMarking = dto.negativeMarking;
    if (dto.passPercentage !== undefined) quiz.passPercentage = dto.passPercentage;
    if (dto.resultVisibility !== undefined) quiz.resultVisibility = dto.resultVisibility;
    if (dto.showCorrectAnswers !== undefined) quiz.showCorrectAnswers = dto.showCorrectAnswers;

    await quiz.save();
    return this.formatQuiz(quiz.toObject());
  }

  async deleteQuiz(
    teacherId: Types.ObjectId,
    quizId: Types.ObjectId,
    ip: string,
  ) {
    const updated = await this.quizModel.findOneAndUpdate(
      { _id: quizId, teacherId, isDeleted: false },
      { $set: { isDeleted: true, deletedAt: new Date() } },
      { new: true },
    );
    if (!updated) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Quiz not found' });
    }
    await this.audit.log(
      'TEACHER',
      String(teacherId),
      'QUIZ_DELETED',
      'quizzes',
      String(quizId),
      { title: updated.title },
      ip,
      teacherId,
    );
    return { ok: true };
  }

  async publishQuiz(
    teacherId: Types.ObjectId,
    quizId: Types.ObjectId,
    ip: string,
  ) {
    const quiz = await this.quizModel.findOne({
      _id: quizId,
      teacherId,
      isDeleted: false,
    });
    if (!quiz) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Quiz not found' });
    }
    if (quiz.status === 'ARCHIVED') {
      throw new ConflictException({
        code: 'QUIZ_ARCHIVED',
        message: 'Cannot publish an archived quiz',
      });
    }
    if (quiz.questionCount < 1) {
      throw new BadRequestException({
        code: 'NO_QUESTIONS',
        message: 'Quiz must have at least 1 question before publishing',
      });
    }
    const now = new Date();
    if (quiz.endAt.getTime() <= quiz.startAt.getTime()) {
      throw new BadRequestException({
        code: 'INVALID_DATES',
        message: 'End date/time must be after Start date/time',
      });
    }
    if (quiz.endAt.getTime() <= now.getTime()) {
      throw new BadRequestException({
        code: 'QUIZ_WINDOW_PAST',
        message: 'End date/time must be in the future when publishing',
      });
    }

    quiz.status = 'PUBLISHED';
    if (!quiz.publishedAt) quiz.publishedAt = now;
    await quiz.save();

    await this.audit.log(
      'TEACHER',
      String(teacherId),
      'QUIZ_PUBLISHED',
      'quizzes',
      String(quizId),
      { accessCode: quiz.accessCode },
      ip,
      teacherId,
    );

    return this.formatQuiz(quiz.toObject(), now);
  }

  async archiveQuiz(
    teacherId: Types.ObjectId,
    quizId: Types.ObjectId,
    ip: string,
  ) {
    const quiz = await this.quizModel.findOneAndUpdate(
      { _id: quizId, teacherId, isDeleted: false },
      { $set: { status: 'ARCHIVED' } },
      { new: true },
    );
    if (!quiz) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Quiz not found' });
    }
    await this.audit.log(
      'TEACHER',
      String(teacherId),
      'QUIZ_ARCHIVED',
      'quizzes',
      String(quizId),
      {},
      ip,
      teacherId,
    );
    return this.formatQuiz(quiz.toObject());
  }

  async releaseResults(
    teacherId: Types.ObjectId,
    quizId: Types.ObjectId,
    ip: string,
  ) {
    const quiz = await this.quizModel.findOne({
      _id: quizId,
      teacherId,
      isDeleted: false,
    });
    if (!quiz) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Quiz not found' });
    }
    if (quiz.resultVisibility !== 'MANUAL_RELEASE') {
      throw new BadRequestException({
        code: 'NOT_MANUAL_RELEASE',
        message: 'Result release is only applicable when resultVisibility is MANUAL_RELEASE',
      });
    }
    quiz.resultsReleasedAt = new Date();
    await quiz.save();
    await this.audit.log(
      'TEACHER',
      String(teacherId),
      'QUIZ_RESULTS_RELEASED',
      'quizzes',
      String(quizId),
      {},
      ip,
      teacherId,
    );
    return this.formatQuiz(quiz.toObject());
  }

  async listQuestions(
    teacherId: Types.ObjectId,
    quizId: Types.ObjectId,
    page: number,
    limit: number,
  ) {
    const quiz = await this.quizModel
      .findOne({ _id: quizId, teacherId, isDeleted: false })
      .select('_id')
      .lean();
    if (!quiz) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Quiz not found' });
    }

    const [items, total] = await Promise.all([
      this.questionModel
        .find({ quizId, teacherId })
        .select('+answerKey')
        .sort({ position: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.questionModel.countDocuments({ quizId, teacherId }),
    ]);

    return new PaginatedResult(
      items.map((q) => ({
        id: String(q._id),
        position: q.position,
        type: q.type,
        title: q.title,
        prompt: q.prompt,
        options: q.options,
        answerKey: q.answerKey,
        marks: q.marks,
        negativeMarks: q.negativeMarks,
        difficulty: q.difficulty,
        tags: q.tags,
        courseOutcome: q.courseOutcome,
        bloomLevel: q.bloomLevel,
        topic: q.topic,
      })),
      buildPaginationMeta(page, limit, total),
    );
  }

  async updateQuestion(
    teacherId: Types.ObjectId,
    quizId: Types.ObjectId,
    questionId: Types.ObjectId,
    dto: UpdateQuestionDto,
  ) {
    const quiz = await this.quizModel.findOne({
      _id: quizId,
      teacherId,
      isDeleted: false,
    });
    if (!quiz) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Quiz not found' });
    }
    if (quiz.status !== 'DRAFT') {
      throw new ConflictException({
        code: 'QUIZ_LOCKED',
        message: 'Questions cannot be modified after a quiz is published',
      });
    }

    const q = await this.questionModel
      .findOne({ _id: questionId, quizId, teacherId })
      .select('+answerKey');
    if (!q) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Question not found' });
    }

    if (dto.title !== undefined) q.title = dto.title.trim();
    if (dto.prompt !== undefined) q.prompt = dto.prompt.trim();
    if (dto.options !== undefined) {
      if (dto.options.length < 2) {
        throw new BadRequestException({
          code: 'INSUFFICIENT_OPTIONS',
          message: 'At least 2 options are required',
        });
      }
      q.options = dto.options.map((o, idx) => ({ index: idx + 1, text: o.text.trim() }));
    }
    if (dto.answerKey !== undefined) {
      const validIndices = new Set(q.options.map((o) => o.index));
      if (dto.answerKey.length !== 1 || !validIndices.has(dto.answerKey[0])) {
        throw new BadRequestException({
          code: 'INVALID_CORRECT_ANSWER',
          message: 'answerKey must reference a valid option index',
        });
      }
      q.answerKey = dto.answerKey;
    }
    if (dto.marks !== undefined) q.marks = dto.marks;
    if (dto.negativeMarks !== undefined) {
      if (dto.negativeMarks > q.marks) {
        throw new BadRequestException({
          code: 'INVALID_NEGATIVE_SCORE',
          message: 'Negative marks cannot exceed question marks',
        });
      }
      q.negativeMarks = dto.negativeMarks;
    }
    if (dto.difficulty !== undefined) q.difficulty = dto.difficulty;
    if (dto.topic !== undefined) q.topic = dto.topic.trim() || null;

    q.contentHash = computeQuestionContentHash(
      q.prompt,
      q.options.map((o) => o.text),
    );
    await q.save();
    await this.recomputeTotals(quizId);

    return {
      id: String(q._id),
      position: q.position,
      type: q.type,
      title: q.title,
      prompt: q.prompt,
      options: q.options,
      answerKey: q.answerKey,
      marks: q.marks,
      negativeMarks: q.negativeMarks,
      difficulty: q.difficulty,
      topic: q.topic,
    };
  }

  async deleteQuestion(
    teacherId: Types.ObjectId,
    quizId: Types.ObjectId,
    questionId: Types.ObjectId,
  ) {
    const quiz = await this.quizModel.findOne({
      _id: quizId,
      teacherId,
      isDeleted: false,
    });
    if (!quiz) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Quiz not found' });
    }
    if (quiz.status !== 'DRAFT') {
      throw new ConflictException({
        code: 'QUIZ_LOCKED',
        message: 'Questions cannot be deleted after a quiz is published',
      });
    }

    const res = await this.questionModel.deleteOne({
      _id: questionId,
      quizId,
      teacherId,
    });
    if (res.deletedCount === 0) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Question not found' });
    }

    // Re-number remaining positions cleanly
    const remaining = await this.questionModel
      .find({ quizId })
      .sort({ position: 1 })
      .select('_id')
      .lean();
    if (remaining.length > 0) {
      await this.questionModel.bulkWrite(
        remaining.map((doc, idx) => ({
          updateOne: {
            filter: { _id: doc._id },
            update: { $set: { position: idx + 1 } },
          },
        })),
      );
    }

    await this.recomputeTotals(quizId);
    return { ok: true };
  }

  private async recomputeTotals(quizId: Types.ObjectId) {
    const agg = await this.questionModel.aggregate([
      { $match: { quizId } },
      {
        $group: {
          _id: '$quizId',
          questionCount: { $sum: 1 },
          totalMarks: { $sum: '$marks' },
        },
      },
    ]);
    const stats = agg[0] || { questionCount: 0, totalMarks: 0 };
    await this.quizModel.updateOne(
      { _id: quizId },
      {
        $set: {
          questionCount: stats.questionCount,
          totalMarks: Math.round(stats.totalMarks * 100) / 100,
        },
      },
    );
  }

  private formatQuiz(
    q: {
      _id: unknown;
      title: string;
      description: string;
      instructions: string;
      subject: string;
      topic: string;
      difficulty: string;
      durationMinutes: number;
      startAt: Date;
      endAt: Date;
      maxAttempts: number;
      negativeMarking: boolean;
      passPercentage: number;
      resultVisibility: string;
      showCorrectAnswers: boolean;
      accessCode: string;
      status: string;
      totalMarks: number;
      questionCount: number;
      importId: unknown;
      assignedGroups: unknown[];
      publishedAt: Date | null;
      resultsReleasedAt: Date | null;
      createdAt?: Date;
      updatedAt?: Date;
    },
    now = new Date(),
  ) {
    return {
      id: String(q._id),
      title: q.title,
      description: q.description,
      instructions: q.instructions,
      subject: q.subject,
      topic: q.topic,
      difficulty: q.difficulty,
      durationMinutes: q.durationMinutes,
      startAt: q.startAt,
      endAt: q.endAt,
      maxAttempts: q.maxAttempts,
      negativeMarking: q.negativeMarking,
      passPercentage: q.passPercentage,
      resultVisibility: q.resultVisibility,
      showCorrectAnswers: q.showCorrectAnswers,
      accessCode: q.accessCode,
      status: q.status,
      derivedState: deriveQuizState(q, now),
      totalMarks: q.totalMarks,
      questionCount: q.questionCount,
      importId: q.importId ? String(q.importId) : null,
      assignedGroups: q.assignedGroups || [],
      publishedAt: q.publishedAt,
      resultsReleasedAt: q.resultsReleasedAt,
      createdAt: q.createdAt,
      updatedAt: q.updatedAt,
    };
  }
}
