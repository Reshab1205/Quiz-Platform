import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import * as ExcelJS from 'exceljs';
import { Model, PipelineStage, Types } from 'mongoose';
import { AuditService } from '../audit/audit.module';
import { buildPaginationMeta, PaginatedResult } from '../common/pagination.dto';
import { deriveQuizState } from '../quizzes/quizzes.service';
import { Group, GroupDocument } from '../schemas/group.schema';
import { Question, QuestionDocument } from '../schemas/question.schema';
import {
  QuizAssignment,
  QuizAssignmentDocument,
} from '../schemas/quiz-assignment.schema';
import {
  QuizAttempt,
  QuizAttemptDocument,
} from '../schemas/quiz-attempt.schema';
import { QuizResult, QuizResultDocument } from '../schemas/quiz-result.schema';
import { Quiz, QuizDocument } from '../schemas/quiz.schema';
import {
  StudentAnswer,
  StudentAnswerDocument,
} from '../schemas/student-answer.schema';
import { Student, StudentDocument } from '../schemas/student.schema';
import { QuizReportsQueryDto } from './analytics.dto';

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectModel(Quiz.name) private readonly quizModel: Model<QuizDocument>,
    @InjectModel(Question.name)
    private readonly questionModel: Model<QuestionDocument>,
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(Student.name)
    private readonly studentModel: Model<StudentDocument>,
    @InjectModel(QuizAssignment.name)
    private readonly assignmentModel: Model<QuizAssignmentDocument>,
    @InjectModel(QuizAttempt.name)
    private readonly attemptModel: Model<QuizAttemptDocument>,
    @InjectModel(StudentAnswer.name)
    private readonly answerModel: Model<StudentAnswerDocument>,
    @InjectModel(QuizResult.name)
    private readonly resultModel: Model<QuizResultDocument>,
    private readonly audit: AuditService,
  ) {}

  async getDashboard(teacherId: Types.ObjectId) {
    const now = new Date();
    const [
      allQuizzes,
      totalStudents,
      totalGroups,
      totalAttempts,
      avgScoreAgg,
      recentAttemptDocs,
    ] = await Promise.all([
      this.quizModel
        .find({ teacherId, isDeleted: false })
        .sort({ createdAt: -1 })
        .lean(),
      this.studentModel.countDocuments({ teacherId }),
      this.groupModel.countDocuments({ teacherId, isDeleted: false }),
      this.attemptModel.countDocuments({ teacherId }),
      this.resultModel.aggregate([
        { $match: { teacherId } },
        { $group: { _id: null, avgPct: { $avg: '$percentage' } } },
      ]),
      this.attemptModel
        .find({ teacherId })
        .sort({ updatedAt: -1 })
        .limit(10)
        .lean(),
    ]);

    let draftQuizzes = 0;
    let publishedQuizzes = 0;
    let scheduledQuizzes = 0;
    let liveQuizzes = 0;
    let completedQuizzes = 0;

    for (const q of allQuizzes) {
      const s = deriveQuizState(q, now);
      if (s === 'draft') draftQuizzes++;
      else if (s === 'scheduled') {
        publishedQuizzes++;
        scheduledQuizzes++;
      } else if (s === 'live') {
        publishedQuizzes++;
        liveQuizzes++;
      } else if (s === 'completed') {
        publishedQuizzes++;
        completedQuizzes++;
      }
    }

    const recentQuizzes = allQuizzes.slice(0, 5).map((q) => ({
      id: String(q._id),
      title: q.title,
      accessCode: q.accessCode,
      status: q.status,
      derivedState: deriveQuizState(q, now),
      questionCount: q.questionCount,
      totalMarks: q.totalMarks,
      startAt: q.startAt,
      endAt: q.endAt,
    }));

    const upcomingQuizzes = allQuizzes
      .filter(
        (q) =>
          q.status === 'PUBLISHED' &&
          new Date(q.startAt).getTime() > now.getTime(),
      )
      .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime())
      .slice(0, 5)
      .map((q) => ({
        id: String(q._id),
        title: q.title,
        accessCode: q.accessCode,
        startAt: q.startAt,
        endAt: q.endAt,
        durationMinutes: q.durationMinutes,
      }));

    // Recent student activity with result details
    const activityAttemptIds = recentAttemptDocs.map((a) => a._id);
    const quizMap = new Map(allQuizzes.map((q) => [String(q._id), q]));
    const activityResults = activityAttemptIds.length
      ? await this.resultModel
          .find({ attemptId: { $in: activityAttemptIds } })
          .lean()
      : [];
    const resByAttempt = new Map(
      activityResults.map((r) => [String(r.attemptId), r]),
    );

    const recentActivity = recentAttemptDocs.map((att) => {
      const q = quizMap.get(String(att.quizId));
      const res = resByAttempt.get(String(att._id));
      return {
        attemptId: String(att._id),
        quizId: String(att.quizId),
        quizTitle: q?.title || 'Quiz',
        email: att.email,
        status: att.status,
        timestamp: att.submittedAt || att.startedAt,
        obtainedMarks: res?.obtainedMarks ?? null,
        totalMarks: res?.totalMarks ?? q?.totalMarks ?? null,
        percentage: res?.percentage ?? null,
      };
    });

    // Quiz performance: last 6 published quizzes
    const pubQuizzes = allQuizzes
      .filter((q) => q.status === 'PUBLISHED')
      .slice(0, 6);
    const pubIds = pubQuizzes.map((q) => q._id);

    const [pubAssignAgg, pubResultAgg] = pubIds.length
      ? await Promise.all([
          this.assignmentModel.aggregate([
            { $match: { quizId: { $in: pubIds }, status: 'ACTIVE' } },
            { $group: { _id: '$quizId', assigned: { $sum: 1 } } },
          ]),
          this.resultModel.aggregate([
            { $match: { quizId: { $in: pubIds } } },
            { $sort: { obtainedMarks: -1 } },
            {
              $group: {
                _id: { quizId: '$quizId', assignmentId: '$assignmentId' },
                bestPct: { $first: '$percentage' },
              },
            },
            {
              $group: {
                _id: '$_id.quizId',
                completed: { $sum: 1 },
                avgPercentage: { $avg: '$bestPct' },
              },
            },
          ]),
        ])
      : [[], []];

    const assignByQuiz = new Map(pubAssignAgg.map((x) => [String(x._id), x.assigned]));
    const resByQuiz = new Map(pubResultAgg.map((x) => [String(x._id), x]));

    const quizPerformance = pubQuizzes.map((q) => {
      const qid = String(q._id);
      const assigned = assignByQuiz.get(qid) || 0;
      const rStat = resByQuiz.get(qid);
      const completed = rStat?.completed || 0;
      return {
        quizId: qid,
        title: q.title,
        assigned,
        completed,
        averagePercentage: rStat ? Math.round(rStat.avgPercentage * 100) / 100 : 0,
        completionRate:
          assigned > 0 ? Math.round((completed / assigned) * 10000) / 100 : 0,
      };
    });

    // Group performance: top 5 groups by average percentage
    const groupPerfAgg = await this.resultModel.aggregate([
      { $match: { teacherId } },
      { $sort: { obtainedMarks: -1 } },
      {
        $group: {
          _id: { quizId: '$quizId', assignmentId: '$assignmentId' },
          bestPct: { $first: '$percentage' },
        },
      },
      {
        $lookup: {
          from: 'quizAssignments',
          localField: '_id.assignmentId',
          foreignField: '_id',
          as: 'assignment',
        },
      },
      { $unwind: '$assignment' },
      { $unwind: '$assignment.sources' },
      { $match: { 'assignment.sources.type': 'GROUP', 'assignment.sources.groupId': { $ne: null } } },
      {
        $group: {
          _id: '$assignment.sources.groupId',
          groupName: { $first: '$assignment.sources.groupName' },
          attempts: { $sum: 1 },
          avgPercentage: { $avg: '$bestPct' },
        },
      },
      { $sort: { avgPercentage: -1 } },
      { $limit: 5 },
    ]);

    const groupPerformance = groupPerfAgg.map((g) => ({
      groupId: String(g._id),
      groupName: g.groupName || 'Group',
      attempts: g.attempts,
      averagePercentage: Math.round(g.avgPercentage * 100) / 100,
    }));

    return {
      overview: {
        totalQuizzes: allQuizzes.length,
        draftQuizzes,
        publishedQuizzes,
        scheduledQuizzes,
        liveQuizzes,
        completedQuizzes,
        totalStudents,
        totalGroups,
        totalAttempts,
        averageScore: avgScoreAgg[0]
          ? Math.round(avgScoreAgg[0].avgPct * 100) / 100
          : 0,
      },
      recentQuizzes,
      upcomingQuizzes,
      recentActivity,
      quizPerformance,
      groupPerformance,
    };
  }

  async getQuizAnalytics(teacherId: Types.ObjectId, quizId: Types.ObjectId) {
    const quiz = await this.quizModel
      .findOne({ _id: quizId, teacherId, isDeleted: false })
      .lean();
    if (!quiz) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Quiz not found' });
    }

    const [assignments, bestResults] = await Promise.all([
      this.assignmentModel.find({ quizId, teacherId }).lean(),
      this.resultModel.aggregate([
        { $match: { quizId, teacherId } },
        { $sort: { obtainedMarks: -1, submittedAt: -1 } },
        {
          $group: {
            _id: '$assignmentId',
            obtainedMarks: { $first: '$obtainedMarks' },
            percentage: { $first: '$percentage' },
            passed: { $first: '$passed' },
            timeTakenSeconds: { $first: '$timeTakenSeconds' },
          },
        },
      ]),
    ]);

    const activeAssignments = assignments.filter((a) => a.status === 'ACTIVE');
    const revoked = assignments.filter((a) => a.status === 'REVOKED').length;
    const assigned = activeAssignments.length;
    const attempted = activeAssignments.filter((a) => a.attemptsUsed > 0).length;
    const inProgress = activeAssignments.filter((a) => a.activeAttemptId !== null).length;
    const completed = bestResults.length;
    const notAttempted = Math.max(0, assigned - attempted);

    const buckets = Array.from({ length: 10 }, (_, i) => ({
      range: i === 9 ? '90-100%' : `${i * 10}-${i * 10 + 9}%`,
      count: 0,
    }));

    let sumScore = 0;
    let sumPct = 0;
    let sumTime = 0;
    let passedCount = 0;
    let highestScore: number | null = null;
    let lowestScore: number | null = null;

    for (const r of bestResults) {
      sumScore += r.obtainedMarks;
      sumPct += r.percentage;
      sumTime += r.timeTakenSeconds;
      if (r.passed) passedCount++;
      if (highestScore === null || r.obtainedMarks > highestScore) {
        highestScore = r.obtainedMarks;
      }
      if (lowestScore === null || r.obtainedMarks < lowestScore) {
        lowestScore = r.obtainedMarks;
      }
      const bIdx = Math.min(9, Math.max(0, Math.floor(r.percentage / 10)));
      buckets[bIdx].count++;
    }

    return {
      assigned,
      attempted,
      completed,
      notAttempted,
      inProgress,
      revoked,
      totalMarks: quiz.totalMarks,
      averageScore: completed > 0 ? Math.round((sumScore / completed) * 100) / 100 : 0,
      averagePercentage: completed > 0 ? Math.round((sumPct / completed) * 100) / 100 : 0,
      highestScore: highestScore ?? 0,
      lowestScore: lowestScore ?? 0,
      completionRate:
        assigned > 0 ? Math.round((completed / assigned) * 10000) / 100 : 0,
      passRate:
        completed > 0 ? Math.round((passedCount / completed) * 10000) / 100 : 0,
      averageTimeSeconds:
        completed > 0 ? Math.round(sumTime / completed) : 0,
      scoreDistribution: buckets,
    };
  }

  async getQuestionAnalytics(
    teacherId: Types.ObjectId,
    quizId: Types.ObjectId,
  ) {
    const quiz = await this.quizModel
      .findOne({ _id: quizId, teacherId, isDeleted: false })
      .select('_id')
      .lean();
    if (!quiz) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Quiz not found' });
    }

    const [questions, answerStats] = await Promise.all([
      this.questionModel
        .find({ quizId, teacherId })
        .select('+answerKey')
        .sort({ position: 1 })
        .lean(),
      this.answerModel.aggregate([
        { $match: { quizId, graded: true } },
        {
          $group: {
            _id: '$questionId',
            totalGraded: { $sum: 1 },
            correct: { $sum: { $cond: ['$isCorrect', 1, 0] } },
            unanswered: {
              $sum: {
                $cond: [{ $eq: [{ $size: '$selectedOptions' }, 0] }, 1, 0],
              },
            },
            selectedAll: { $push: '$selectedOptions' },
          },
        },
      ]),
    ]);

    const statByQ = new Map(answerStats.map((s) => [String(s._id), s]));

    return questions.map((q) => {
      const stat = statByQ.get(String(q._id));
      const totalGraded = stat?.totalGraded || 0;
      const correct = stat?.correct || 0;
      const unanswered = stat?.unanswered || 0;
      const incorrect = Math.max(0, totalGraded - correct - unanswered);

      const optionCounts: Record<number, number> = {};
      for (const opt of q.options) optionCounts[opt.index] = 0;
      for (const selArr of stat?.selectedAll || []) {
        for (const idx of selArr) {
          optionCounts[idx] = (optionCounts[idx] || 0) + 1;
        }
      }

      return {
        questionId: String(q._id),
        position: q.position,
        title: q.title,
        prompt: q.prompt,
        marks: q.marks,
        difficulty: q.difficulty,
        topic: q.topic,
        answerKey: q.answerKey,
        attempts: totalGraded,
        correct,
        incorrect,
        unanswered,
        accuracy:
          totalGraded > 0 ? Math.round((correct / totalGraded) * 10000) / 100 : 0,
        optionDistribution: q.options.map((o) => ({
          index: o.index,
          text: o.text,
          count: optionCounts[o.index] || 0,
          isCorrect: q.answerKey.includes(o.index),
        })),
      };
    });
  }

  async getReports(
    teacherId: Types.ObjectId,
    quizId: Types.ObjectId,
    query: QuizReportsQueryDto,
  ) {
    const quiz = await this.quizModel
      .findOne({ _id: quizId, teacherId, isDeleted: false })
      .lean();
    if (!quiz) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Quiz not found' });
    }

    const matchStage: Record<string, unknown> = { quizId, teacherId };
    if (query.search && query.search.trim()) {
      const re = new RegExp(
        query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        'i',
      );
      matchStage.email = re;
    }
    if (query.groupId) {
      matchStage['sources.groupId'] = new Types.ObjectId(query.groupId);
    }

    const pipeline: PipelineStage[] = [
      { $match: matchStage },
      {
        $lookup: {
          from: 'quizResults',
          let: { aId: '$_id' },
          pipeline: [
            { $match: { $expr: { $eq: ['$assignmentId', '$$aId'] } } },
            { $sort: { obtainedMarks: -1, submittedAt: -1 } },
            { $limit: 1 },
          ],
          as: 'bestResultArr',
        },
      },
      {
        $lookup: {
          from: 'quizAttempts',
          let: { aId: '$_id' },
          pipeline: [
            { $match: { $expr: { $eq: ['$assignmentId', '$$aId'] } } },
            { $sort: { attemptNo: -1 } },
            { $limit: 1 },
          ],
          as: 'latestAttemptArr',
        },
      },
      {
        $addFields: {
          bestResult: { $arrayElemAt: ['$bestResultArr', 0] },
          latestAttempt: { $arrayElemAt: ['$latestAttemptArr', 0] },
        },
      },
      {
        $addFields: {
          computedStatus: {
            $cond: [
              { $eq: ['$status', 'REVOKED'] },
              'revoked',
              {
                $cond: [
                  { $ifNull: ['$bestResult', false] },
                  'completed',
                  {
                    $cond: [
                      { $ne: ['$activeAttemptId', null] },
                      'in_progress',
                      'not_attempted',
                    ],
                  },
                ],
              },
            ],
          },
          sortScore: { $ifNull: ['$bestResult.obtainedMarks', -1] },
          sortSubmittedAt: {
            $ifNull: ['$bestResult.submittedAt', new Date(0)],
          },
        },
      },
    ];

    if (query.status) {
      pipeline.push({ $match: { computedStatus: query.status } });
    }

    const sortMap: Record<string, Record<string, 1 | -1>> = {
      score: { sortScore: 1, email: 1 },
      '-score': { sortScore: -1, email: 1 },
      email: { email: 1 },
      '-email': { email: -1 },
      submittedAt: { sortSubmittedAt: 1, email: 1 },
      '-submittedAt': { sortSubmittedAt: -1, email: 1 },
    };
    const sortStage = sortMap[query.sort || '-score'] || { sortScore: -1, email: 1 };

    const [facetRes] = await this.assignmentModel.aggregate([
      ...pipeline,
      {
        $facet: {
          items: [
            { $sort: sortStage },
            { $skip: (query.page - 1) * query.limit },
            { $limit: query.limit },
          ],
          totalCount: [{ $count: 'count' }],
        },
      },
    ]);

    const items = (facetRes?.items || []) as Record<string, unknown>[];
    const total = facetRes?.totalCount?.[0]?.count || 0;

    return new PaginatedResult(
      items.map((row) => {
        const best = row.bestResult as Record<string, unknown> | undefined;
        const latest = row.latestAttempt as Record<string, unknown> | undefined;
        const sources = (row.sources as { type: string; groupName?: string }[]) || [];
        const groups = sources
          .filter((s) => s.type === 'GROUP' && s.groupName)
          .map((s) => s.groupName!);
        return {
          assignmentId: String(row._id),
          email: row.email as string,
          groups,
          assignmentStatus: row.status as string,
          status: row.computedStatus as string,
          attemptsUsed: row.attemptsUsed as number,
          totalMarks: (best?.totalMarks as number) ?? quiz.totalMarks,
          obtainedMarks: (best?.obtainedMarks as number) ?? null,
          percentage: (best?.percentage as number) ?? null,
          passed: (best?.passed as boolean) ?? null,
          correct: (best?.correct as number) ?? null,
          incorrect: (best?.incorrect as number) ?? null,
          unanswered: (best?.unanswered as number) ?? null,
          timeTakenSeconds: (best?.timeTakenSeconds as number) ?? null,
          submissionType: (latest?.submissionType as string) ?? null,
          submittedAt: (best?.submittedAt as Date) ?? null,
          bestAttemptId: best?.attemptId ? String(best.attemptId) : null,
        };
      }),
      buildPaginationMeta(query.page, query.limit, total),
    );
  }

  async exportReport(
    teacherId: Types.ObjectId,
    quizId: Types.ObjectId,
    ip: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const quiz = await this.quizModel
      .findOne({ _id: quizId, teacherId, isDeleted: false })
      .lean();
    if (!quiz) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Quiz not found' });
    }

    const [summary, questionStats, allReportRows] = await Promise.all([
      this.getQuizAnalytics(teacherId, quizId),
      this.getQuestionAnalytics(teacherId, quizId),
      this.getReports(teacherId, quizId, {
        page: 1,
        limit: 5000,
        sort: '-score',
      } as QuizReportsQueryDto),
    ]);

    const wb = new ExcelJS.Workbook();

    // Sheet 1: Summary
    const s1 = wb.addWorksheet('Summary');
    s1.addRow(['Quiz Title', quiz.title]).font = { bold: true };
    s1.addRow(['Access Code', quiz.accessCode]);
    s1.addRow(['Total Marks', quiz.totalMarks]);
    s1.addRow(['Total Questions', quiz.questionCount]);
    s1.addRow(['Assigned Students', summary.assigned]);
    s1.addRow(['Attempted', summary.attempted]);
    s1.addRow(['Completed', summary.completed]);
    s1.addRow(['Not Attempted', summary.notAttempted]);
    s1.addRow(['Average Score', summary.averageScore]);
    s1.addRow(['Average Percentage', `${summary.averagePercentage}%`]);
    s1.addRow(['Highest Score', summary.highestScore]);
    s1.addRow(['Lowest Score', summary.lowestScore]);
    s1.addRow(['Completion Rate', `${summary.completionRate}%`]);
    s1.addRow(['Pass Rate', `${summary.passRate}%`]);
    s1.columns.forEach((c) => {
      c.width = 28;
    });

    // Sheet 2: Student Results
    const s2 = wb.addWorksheet('Student Results');
    const rHeader = s2.addRow([
      'Student Email',
      'Groups',
      'Status',
      'Total Marks',
      'Obtained Marks',
      'Percentage',
      'Passed',
      'Correct',
      'Incorrect',
      'Unanswered',
      'Time Taken (s)',
      'Attempts Used',
      'Submitted At',
    ]);
    rHeader.font = { bold: true };

    for (const r of allReportRows.items) {
      s2.addRow([
        r.email,
        r.groups.join('; '),
        r.status,
        r.totalMarks,
        r.obtainedMarks ?? '',
        r.percentage !== null ? `${r.percentage}%` : '',
        r.passed === null ? '' : r.passed ? 'Pass' : 'Fail',
        r.correct ?? '',
        r.incorrect ?? '',
        r.unanswered ?? '',
        r.timeTakenSeconds ?? '',
        r.attemptsUsed,
        r.submittedAt ? new Date(r.submittedAt).toISOString() : '',
      ]);
    }
    s2.columns.forEach((c) => {
      c.width = 20;
    });

    // Sheet 3: Question Analysis
    const s3 = wb.addWorksheet('Question Analysis');
    const qHeader = s3.addRow([
      '#',
      'Title',
      'Topic',
      'Difficulty',
      'Marks',
      'Attempts',
      'Correct',
      'Incorrect',
      'Unanswered',
      'Accuracy (%)',
    ]);
    qHeader.font = { bold: true };

    for (const q of questionStats) {
      s3.addRow([
        q.position,
        q.title,
        q.topic || '',
        q.difficulty || '',
        q.marks,
        q.attempts,
        q.correct,
        q.incorrect,
        q.unanswered,
        q.accuracy,
      ]);
    }
    s3.columns.forEach((c) => {
      c.width = 20;
    });

    await this.audit.log(
      'TEACHER',
      String(teacherId),
      'REPORT_EXPORTED',
      'quizzes',
      String(quizId),
      { rowCount: allReportRows.items.length },
      ip,
      teacherId,
    );

    const ab = await wb.xlsx.writeBuffer();
    const safeSlug = quiz.title.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 50);
    return {
      buffer: Buffer.from(ab),
      filename: `${safeSlug || 'quiz'}_report.xlsx`,
    };
  }

  async getAttemptDetail(
    teacherId: Types.ObjectId,
    quizId: Types.ObjectId,
    attemptId: Types.ObjectId,
  ) {
    const attempt = await this.attemptModel
      .findOne({ _id: attemptId, quizId, teacherId })
      .lean();
    if (!attempt) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Attempt not found' });
    }

    const [quiz, result, questions, answers] = await Promise.all([
      this.quizModel.findOne({ _id: quizId, teacherId }).lean(),
      this.resultModel.findOne({ attemptId }).lean(),
      this.questionModel
        .find({ quizId, teacherId })
        .select('+answerKey')
        .sort({ position: 1 })
        .lean(),
      this.answerModel.find({ attemptId }).lean(),
    ]);

    const ansByQ = new Map(answers.map((a) => [String(a.questionId), a]));

    return {
      quiz: {
        id: String(quiz?._id),
        title: quiz?.title || '',
        totalMarks: quiz?.totalMarks || 0,
        passPercentage: quiz?.passPercentage ?? 40,
      },
      attempt: {
        id: String(attempt._id),
        email: attempt.email,
        attemptNo: attempt.attemptNo,
        status: attempt.status,
        startedAt: attempt.startedAt,
        submittedAt: attempt.submittedAt,
        submissionType: attempt.submissionType,
      },
      result: result
        ? {
            totalMarks: result.totalMarks,
            obtainedMarks: result.obtainedMarks,
            percentage: result.percentage,
            passed: result.passed,
            correct: result.correct,
            incorrect: result.incorrect,
            unanswered: result.unanswered,
            timeTakenSeconds: result.timeTakenSeconds,
          }
        : null,
      questions: questions.map((q) => {
        const a = ansByQ.get(String(q._id));
        return {
          questionId: String(q._id),
          position: q.position,
          title: q.title,
          prompt: q.prompt,
          options: q.options,
          answerKey: q.answerKey,
          selectedOptions: a?.selectedOptions || [],
          markedForReview: Boolean(a?.markedForReview),
          isCorrect: a?.isCorrect ?? false,
          awardedMarks: a?.awardedMarks ?? 0,
          marks: q.marks,
          negativeMarks: q.negativeMarks,
          topic: q.topic,
          difficulty: q.difficulty,
        };
      }),
    };
  }
}
