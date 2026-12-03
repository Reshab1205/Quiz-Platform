import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { AuditService } from '../audit/audit.module';
import { parseEmails } from '../common/emails';
import { buildPaginationMeta, PaginatedResult } from '../common/pagination.dto';
import {
  Group,
  GroupDocument,
  GroupMember,
  GroupMemberDocument,
} from '../schemas/group.schema';
import {
  QuizAssignment,
  QuizAssignmentDocument,
} from '../schemas/quiz-assignment.schema';
import {
  QuizAttempt,
  QuizAttemptDocument,
} from '../schemas/quiz-attempt.schema';
import { Quiz, QuizDocument } from '../schemas/quiz.schema';
import {
  StudentSession,
  StudentSessionDocument,
} from '../schemas/student-session.schema';
import { Student, StudentDocument } from '../schemas/student.schema';
import { AssignStudentsDto } from './assignments.dto';

@Injectable()
export class AssignmentsService {
  constructor(
    @InjectModel(Quiz.name) private readonly quizModel: Model<QuizDocument>,
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(GroupMember.name)
    private readonly memberModel: Model<GroupMemberDocument>,
    @InjectModel(Student.name)
    private readonly studentModel: Model<StudentDocument>,
    @InjectModel(QuizAssignment.name)
    private readonly assignmentModel: Model<QuizAssignmentDocument>,
    @InjectModel(QuizAttempt.name)
    private readonly attemptModel: Model<QuizAttemptDocument>,
    @InjectModel(StudentSession.name)
    private readonly sessionModel: Model<StudentSessionDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly audit: AuditService,
  ) {}

  async preview(
    teacherId: Types.ObjectId,
    quizId: Types.ObjectId,
    dto: AssignStudentsDto,
  ) {
    const quiz = await this.quizModel
      .findOne({ _id: quizId, teacherId, isDeleted: false })
      .select('_id status')
      .lean();
    if (!quiz) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Quiz not found' });
    }

    const { selectedGroups, groupMembersMap, parsedDirect } =
      await this.resolveTargets(teacherId, dto);

    const fromGroupsSet = new Set<string>();
    for (const members of groupMembersMap.values()) {
      for (const email of members) fromGroupsSet.add(email);
    }

    const combinedSet = new Set<string>([...fromGroupsSet, ...parsedDirect.valid]);
    const combinedList = Array.from(combinedSet);

    let alreadyAssignedEmails = new Set<string>();
    if (combinedList.length > 0) {
      const existing = await this.assignmentModel
        .find({ quizId, email: { $in: combinedList }, status: 'ACTIVE' })
        .select('email')
        .lean();
      alreadyAssignedEmails = new Set(existing.map((e) => e.email));
    }

    return {
      groups: selectedGroups.map((g) => ({
        id: String(g._id),
        name: g.name,
        description: g.description,
        memberCount: g.memberCount,
      })),
      fromGroupsCount: fromGroupsSet.size,
      direct: {
        totalTokens: parsedDirect.totalTokens,
        valid: parsedDirect.valid,
        invalid: parsedDirect.invalid,
        duplicates: parsedDirect.duplicates,
      },
      totalUniqueStudents: combinedList.length,
      alreadyAssigned: alreadyAssignedEmails.size,
      newAssignments: combinedList.length - alreadyAssignedEmails.size,
    };
  }

  async assign(
    teacherId: Types.ObjectId,
    quizId: Types.ObjectId,
    dto: AssignStudentsDto,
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
        message: 'Cannot assign students to an archived quiz',
      });
    }

    const { selectedGroups, groupMembersMap, parsedDirect } =
      await this.resolveTargets(teacherId, dto);

    const sourcesByEmail = new Map<
      string,
      { type: 'GROUP' | 'DIRECT'; groupId: Types.ObjectId | null; groupName: string | null }[]
    >();

    const pushSource = (
      email: string,
      src: { type: 'GROUP' | 'DIRECT'; groupId: Types.ObjectId | null; groupName: string | null },
    ) => {
      const list = sourcesByEmail.get(email) || [];
      list.push(src);
      sourcesByEmail.set(email, list);
    };

    for (const g of selectedGroups) {
      const members = groupMembersMap.get(String(g._id)) || [];
      for (const email of members) {
        pushSource(email, {
          type: 'GROUP',
          groupId: g._id,
          groupName: g.name,
        });
      }
    }
    for (const email of parsedDirect.valid) {
      pushSource(email, { type: 'DIRECT', groupId: null, groupName: null });
    }

    const allEmails = Array.from(sourcesByEmail.keys());
    if (allEmails.length === 0) {
      throw new BadRequestException({
        code: 'NO_TARGETS',
        message: 'Select at least one group with members or provide at least one valid email',
      });
    }

    const now = new Date();
    const session = await this.connection.startSession();
    try {
      let createdCount = 0;
      let reactivatedCount = 0;

      await session.withTransaction(async () => {
        // 1. Upsert roster students
        await this.studentModel.bulkWrite(
          allEmails.map((email) => ({
            updateOne: {
              filter: { teacherId, email },
              update: { $setOnInsert: { teacherId, email, name: null } },
              upsert: true,
            },
          })),
          { session, ordered: false },
        );

        const students = await this.studentModel
          .find({ teacherId, email: { $in: allEmails } })
          .select('_id email')
          .session(session)
          .lean();
        const studentByEmail = new Map(students.map((s) => [s.email, s._id]));

        // 2. Load existing assignments for these emails to avoid duplicate sources cleanly
        const existingAssignments = await this.assignmentModel
          .find({ quizId, email: { $in: allEmails } })
          .session(session)
          .lean();
        const existingByEmail = new Map(
          existingAssignments.map((a) => [a.email, a]),
        );

        const ops: Parameters<typeof this.assignmentModel.bulkWrite>[0] = [];
        for (const email of allEmails) {
          const newSources = sourcesByEmail.get(email)!;
          const existing = existingByEmail.get(email);

          if (!existing) {
            createdCount++;
            ops.push({
              updateOne: {
                filter: { quizId, email },
                update: {
                  $setOnInsert: {
                    teacherId,
                    quizId,
                    studentId: studentByEmail.get(email)!,
                    email,
                    status: 'ACTIVE',
                    revokedAt: null,
                    attemptsUsed: 0,
                    activeAttemptId: null,
                    sources: newSources.map((s) => ({ ...s, assignedAt: now })),
                  },
                },
                upsert: true,
              },
            });
          } else {
            if (existing.status === 'REVOKED') reactivatedCount++;
            const mergedSources = [...(existing.sources || [])];
            for (const src of newSources) {
              const dup = mergedSources.some((m) =>
                src.type === 'DIRECT'
                  ? m.type === 'DIRECT'
                  : m.type === 'GROUP' && String(m.groupId) === String(src.groupId),
              );
              if (!dup) {
                mergedSources.push({ ...src, assignedAt: now });
              }
            }
            ops.push({
              updateOne: {
                filter: { _id: existing._id },
                update: {
                  $set: {
                    status: 'ACTIVE',
                    revokedAt: null,
                    sources: mergedSources,
                  },
                },
              },
            });
          }
        }

        if (ops.length > 0) {
          await this.assignmentModel.bulkWrite(ops, { session, ordered: false });
        }

        // 3. Snapshot assigned groups on quiz (deduped by groupId)
        if (selectedGroups.length > 0) {
          const currentSnapshots = [...(quiz.assignedGroups || [])];
          for (const g of selectedGroups) {
            const idx = currentSnapshots.findIndex(
              (s) => String(s.groupId) === String(g._id),
            );
            const snap = {
              groupId: g._id,
              name: g.name,
              memberCountAtAssignment: (groupMembersMap.get(String(g._id)) || []).length,
              assignedAt: now,
            };
            if (idx === -1) {
              currentSnapshots.push(snap);
            } else {
              currentSnapshots[idx] = snap;
            }
          }
          await this.quizModel.updateOne(
            { _id: quizId },
            { $set: { assignedGroups: currentSnapshots } },
            { session },
          );
        }
      });

      await this.audit.log(
        'TEACHER',
        String(teacherId),
        'QUIZ_ASSIGNED',
        'quizzes',
        String(quizId),
        {
          totalTargeted: allEmails.length,
          createdCount,
          reactivatedCount,
          groupIds: selectedGroups.map((g) => String(g._id)),
        },
        ip,
        teacherId,
      );

      return {
        totalTargeted: allEmails.length,
        assignedNew: createdCount,
        reactivated: reactivatedCount,
        alreadyActive: allEmails.length - createdCount - reactivatedCount,
        invalidDirectEmails: parsedDirect.invalid,
      };
    } finally {
      await session.endSession();
    }
  }

  async listAssignments(
    teacherId: Types.ObjectId,
    quizId: Types.ObjectId,
    search: string | undefined,
    status: string | undefined,
    groupId: string | undefined,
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

    const filter: Record<string, unknown> = { quizId, teacherId };
    if (status) filter.status = status;
    if (groupId) filter['sources.groupId'] = new Types.ObjectId(groupId);
    if (search && search.trim()) {
      const re = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.email = re;
    }

    const [items, total] = await Promise.all([
      this.assignmentModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.assignmentModel.countDocuments(filter),
    ]);

    const assignmentIds = items.map((a) => a._id);
    const attemptStatuses = new Map<string, string>();
    if (assignmentIds.length > 0) {
      const attempts = await this.attemptModel
        .find({ assignmentId: { $in: assignmentIds } })
        .select('assignmentId status')
        .lean();
      for (const att of attempts) {
        const key = String(att.assignmentId);
        const cur = attemptStatuses.get(key);
        if (att.status === 'IN_PROGRESS') {
          attemptStatuses.set(key, 'IN_PROGRESS');
        } else if (!cur) {
          attemptStatuses.set(key, 'COMPLETED');
        }
      }
    }

    return new PaginatedResult(
      items.map((a) => ({
        id: String(a._id),
        studentId: String(a.studentId),
        email: a.email,
        status: a.status,
        revokedAt: a.revokedAt,
        attemptsUsed: a.attemptsUsed,
        attemptStatus: attemptStatuses.get(String(a._id)) || 'NOT_STARTED',
        sources: (a.sources || []).map((s) => ({
          type: s.type,
          groupId: s.groupId ? String(s.groupId) : null,
          groupName: s.groupName,
          assignedAt: s.assignedAt,
        })),
        createdAt: (a as unknown as { createdAt?: Date }).createdAt,
      })),
      buildPaginationMeta(page, limit, total),
    );
  }

  async revokeAssignment(
    teacherId: Types.ObjectId,
    quizId: Types.ObjectId,
    assignmentId: Types.ObjectId,
    ip: string,
  ) {
    const assignment = await this.assignmentModel.findOne({
      _id: assignmentId,
      quizId,
      teacherId,
    });
    if (!assignment) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Assignment not found',
      });
    }
    if (assignment.attemptsUsed > 0) {
      throw new ConflictException({
        code: 'ATTEMPT_ALREADY_STARTED',
        message: 'Cannot revoke access because the student has already started an attempt',
      });
    }

    assignment.status = 'REVOKED';
    assignment.revokedAt = new Date();
    await assignment.save();

    await this.sessionModel.deleteMany({ assignmentId });

    await this.audit.log(
      'TEACHER',
      String(teacherId),
      'ASSIGNMENT_REVOKED',
      'quizAssignments',
      String(assignmentId),
      { quizId: String(quizId), email: assignment.email },
      ip,
      teacherId,
    );

    return { ok: true };
  }

  private async resolveTargets(
    teacherId: Types.ObjectId,
    dto: AssignStudentsDto,
  ) {
    const uniqueGroupIds = Array.from(new Set(dto.groupIds || [])).map(
      (id) => new Types.ObjectId(id),
    );

    const selectedGroups = uniqueGroupIds.length
      ? await this.groupModel
          .find({ _id: { $in: uniqueGroupIds }, teacherId, isDeleted: false })
          .lean()
      : [];

    if (selectedGroups.length !== uniqueGroupIds.length) {
      throw new NotFoundException({
        code: 'GROUP_NOT_FOUND',
        message: 'One or more selected groups were not found',
      });
    }

    const groupMembersMap = new Map<string, string[]>();
    if (uniqueGroupIds.length > 0) {
      const members = await this.memberModel
        .find({ groupId: { $in: uniqueGroupIds }, teacherId })
        .select('groupId email')
        .lean();
      for (const m of members) {
        const key = String(m.groupId);
        const arr = groupMembersMap.get(key) || [];
        arr.push(m.email);
        groupMembersMap.set(key, arr);
      }
    }

    let parsedDirect = {
      totalTokens: 0,
      valid: [] as string[],
      invalid: [] as { value: string; reason: string }[],
      duplicates: [] as { email: string; count: number }[],
    };
    if (dto.emails && dto.emails.trim()) {
      try {
        parsedDirect = parseEmails(dto.emails);
      } catch (err) {
        throw new BadRequestException({
          code: 'EMAIL_LIMIT_EXCEEDED',
          message: (err as Error).message,
        });
      }
    }

    return { selectedGroups, groupMembersMap, parsedDirect };
  }
}
