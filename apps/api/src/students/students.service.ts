import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { buildPaginationMeta, PaginatedResult } from '../common/pagination.dto';
import { Group, GroupDocument, GroupMember, GroupMemberDocument } from '../schemas/group.schema';
import { QuizAssignment, QuizAssignmentDocument } from '../schemas/quiz-assignment.schema';
import { QuizResult, QuizResultDocument } from '../schemas/quiz-result.schema';
import { Quiz, QuizDocument } from '../schemas/quiz.schema';
import { Student, StudentDocument } from '../schemas/student.schema';

@Injectable()
export class StudentsService {
  constructor(
    @InjectModel(Student.name) private readonly studentModel: Model<StudentDocument>,
    @InjectModel(GroupMember.name) private readonly memberModel: Model<GroupMemberDocument>,
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(QuizAssignment.name) private readonly assignmentModel: Model<QuizAssignmentDocument>,
    @InjectModel(QuizResult.name) private readonly resultModel: Model<QuizResultDocument>,
    @InjectModel(Quiz.name) private readonly quizModel: Model<QuizDocument>,
  ) {}

  async listStudents(
    teacherId: Types.ObjectId,
    search: string | undefined,
    page: number,
    limit: number,
  ) {
    const filter: Record<string, unknown> = { teacherId };
    if (search && search.trim()) {
      const re = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.email = re;
    }

    const [students, total] = await Promise.all([
      this.studentModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.studentModel.countDocuments(filter),
    ]);

    const emails = students.map((s) => s.email);
    if (emails.length === 0) {
      return new PaginatedResult([], buildPaginationMeta(page, limit, total));
    }

    const [groupAgg, assignAgg, resultAgg] = await Promise.all([
      this.memberModel.aggregate([
        { $match: { teacherId, email: { $in: emails } } },
        {
          $lookup: {
            from: 'groups',
            localField: 'groupId',
            foreignField: '_id',
            as: 'grp',
          },
        },
        { $unwind: '$grp' },
        { $match: { 'grp.isDeleted': false } },
        { $group: { _id: '$email', count: { $sum: 1 } } },
      ]),
      this.assignmentModel.aggregate([
        { $match: { teacherId, email: { $in: emails }, status: 'ACTIVE' } },
        { $group: { _id: '$email', count: { $sum: 1 } } },
      ]),
      this.resultModel.aggregate([
        { $match: { teacherId, email: { $in: emails } } },
        { $group: { _id: '$email', count: { $sum: 1 }, avgPct: { $avg: '$percentage' } } },
      ]),
    ]);

    const groupCountByEmail = new Map(groupAgg.map((g) => [g._id, g.count]));
    const assignCountByEmail = new Map(assignAgg.map((a) => [a._id, a.count]));
    const resultByEmail = new Map(resultAgg.map((r) => [r._id, r]));

    return new PaginatedResult(
      students.map((s) => {
        const resStat = resultByEmail.get(s.email);
        return {
          id: String(s._id),
          email: s.email,
          name: s.name,
          groupCount: groupCountByEmail.get(s.email) || 0,
          assignedQuizzes: assignCountByEmail.get(s.email) || 0,
          completedAttempts: resStat?.count || 0,
          averagePercentage: resStat ? Math.round(resStat.avgPct * 100) / 100 : null,
          createdAt: (s as unknown as { createdAt?: Date }).createdAt,
        };
      }),
      buildPaginationMeta(page, limit, total),
    );
  }

  async getStudentDetail(teacherId: Types.ObjectId, studentId: Types.ObjectId) {
    const student = await this.studentModel
      .findOne({ _id: studentId, teacherId })
      .lean();
    if (!student) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Student not found' });
    }

    const [memberships, assignments, results] = await Promise.all([
      this.memberModel.find({ teacherId, email: student.email }).lean(),
      this.assignmentModel.find({ teacherId, email: student.email }).sort({ createdAt: -1 }).lean(),
      this.resultModel.find({ teacherId, email: student.email }).sort({ submittedAt: -1 }).lean(),
    ]);

    const groupIds = memberships.map((m) => m.groupId);
    const quizIds = Array.from(
      new Set([
        ...assignments.map((a) => String(a.quizId)),
        ...results.map((r) => String(r.quizId)),
      ]),
    ).map((id) => new Types.ObjectId(id));

    const [groups, quizzes] = await Promise.all([
      groupIds.length
        ? this.groupModel.find({ _id: { $in: groupIds }, isDeleted: false }).lean()
        : Promise.resolve([]),
      quizIds.length
        ? this.quizModel.find({ _id: { $in: quizIds } }).lean()
        : Promise.resolve([]),
    ]);

    const quizById = new Map(
      quizzes.map((q) => [String(q._id), q] as const),
    );

    // Best result per quiz
    const bestByQuiz = new Map<string, (typeof results)[number]>();
    for (const r of results) {
      const qk = String(r.quizId);
      const prev = bestByQuiz.get(qk);
      if (!prev || r.obtainedMarks > prev.obtainedMarks) {
        bestByQuiz.set(qk, r);
      }
    }

    return {
      student: {
        id: String(student._id),
        email: student.email,
        name: student.name,
        createdAt: (student as unknown as { createdAt?: Date }).createdAt,
      },
      groups: groups.map((g) => ({
        id: String(g._id),
        name: g.name,
        description: g.description,
      })),
      assignments: assignments.map((a) => {
        const q = quizById.get(String(a.quizId));
        return {
          id: String(a._id),
          quizId: String(a.quizId),
          quizTitle: q?.title || 'Deleted Quiz',
          status: a.status,
          attemptsUsed: a.attemptsUsed,
          sources: a.sources,
        };
      }),
      results: Array.from(bestByQuiz.values()).map((r) => {
        const q = quizById.get(String(r.quizId));
        return {
          attemptId: String(r.attemptId),
          quizId: String(r.quizId),
          quizTitle: q?.title || 'Deleted Quiz',
          totalMarks: r.totalMarks,
          obtainedMarks: r.obtainedMarks,
          percentage: r.percentage,
          passed: r.passed,
          submittedAt: r.submittedAt,
        };
      }),
    };
  }
}
