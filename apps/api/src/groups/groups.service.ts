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
import { Student, StudentDocument } from '../schemas/student.schema';
import {
  CreateGroupDto,
  EmailPreviewDto,
  UpdateGroupDto,
} from './groups.dto';

@Injectable()
export class GroupsService {
  constructor(
    @InjectModel(Group.name) private readonly groupModel: Model<GroupDocument>,
    @InjectModel(GroupMember.name)
    private readonly memberModel: Model<GroupMemberDocument>,
    @InjectModel(Student.name)
    private readonly studentModel: Model<StudentDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly audit: AuditService,
  ) {}

  async previewEmails(teacherId: Types.ObjectId, dto: EmailPreviewDto) {
    let parsed;
    try {
      parsed = parseEmails(dto.emails);
    } catch (err) {
      throw new BadRequestException({
        code: 'EMAIL_LIMIT_EXCEEDED',
        message: (err as Error).message,
      });
    }

    let existingSet = new Set<string>();
    if (dto.groupId) {
      const groupObjId = new Types.ObjectId(dto.groupId);
      const group = await this.groupModel
        .findOne({ _id: groupObjId, teacherId, isDeleted: false })
        .select('_id')
        .lean();
      if (!group) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Group not found' });
      }
      if (parsed.valid.length > 0) {
        const existing = await this.memberModel
          .find({ groupId: groupObjId, email: { $in: parsed.valid } })
          .select('email')
          .lean();
        existingSet = new Set(existing.map((e) => e.email));
      }
    }

    const existingMembers = parsed.valid.filter((e) => existingSet.has(e));
    const newMembers = parsed.valid.filter((e) => !existingSet.has(e));

    return {
      totalTokens: parsed.totalTokens,
      valid: parsed.valid,
      invalid: parsed.invalid,
      duplicates: parsed.duplicates,
      existingMembers,
      newMembers,
    };
  }

  async listGroups(
    teacherId: Types.ObjectId,
    search: string | undefined,
    page: number,
    limit: number,
  ) {
    const filter: Record<string, unknown> = { teacherId, isDeleted: false };
    if (search && search.trim()) {
      const re = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: re }, { description: re }];
    }

    const [items, total] = await Promise.all([
      this.groupModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.groupModel.countDocuments(filter),
    ]);

    return new PaginatedResult(
      items.map((g) => this.formatGroup(g)),
      buildPaginationMeta(page, limit, total),
    );
  }

  async createGroup(
    teacherId: Types.ObjectId,
    dto: CreateGroupDto,
    ip: string,
  ) {
    const name = dto.name.trim();
    const nameLower = name.toLowerCase();
    const existing = await this.groupModel
      .findOne({ teacherId, nameLower, isDeleted: false })
      .lean();
    if (existing) {
      throw new ConflictException({
        code: 'GROUP_NAME_EXISTS',
        message: `Group "${name}" already exists`,
      });
    }

    let parsed = { totalTokens: 0, valid: [] as string[], invalid: [] as { value: string; reason: string }[], duplicates: [] as { email: string; count: number }[] };
    if (dto.emails && dto.emails.trim()) {
      try {
        parsed = parseEmails(dto.emails);
      } catch (err) {
        throw new BadRequestException({
          code: 'EMAIL_LIMIT_EXCEEDED',
          message: (err as Error).message,
        });
      }
    }

    const session = await this.connection.startSession();
    try {
      let createdGroupId = '';
      await session.withTransaction(async () => {
        const [group] = await this.groupModel.create(
          [
            {
              teacherId,
              name,
              nameLower,
              description: (dto.description || '').trim(),
              memberCount: parsed.valid.length,
              isDeleted: false,
            },
          ],
          { session },
        );
        createdGroupId = String(group._id);

        if (parsed.valid.length > 0) {
          await this.upsertRosterAndAddMembers(
            teacherId,
            group._id,
            parsed.valid,
            session,
          );
        }
      });

      await this.audit.log(
        'TEACHER',
        String(teacherId),
        'GROUP_CREATED',
        'groups',
        createdGroupId,
        { name, added: parsed.valid.length },
        ip,
        teacherId,
      );

      const groupDoc = await this.groupModel.findById(createdGroupId).lean();
      return {
        group: this.formatGroup(groupDoc!),
        importStats: {
          added: parsed.valid.length,
          alreadyMember: 0,
          invalid: parsed.invalid.length,
          duplicates: parsed.duplicates.length,
        },
      };
    } finally {
      await session.endSession();
    }
  }

  async getGroup(teacherId: Types.ObjectId, groupId: Types.ObjectId) {
    const group = await this.groupModel
      .findOne({ _id: groupId, teacherId, isDeleted: false })
      .lean();
    if (!group) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Group not found' });
    }
    return this.formatGroup(group);
  }

  async updateGroup(
    teacherId: Types.ObjectId,
    groupId: Types.ObjectId,
    dto: UpdateGroupDto,
  ) {
    const group = await this.groupModel.findOne({
      _id: groupId,
      teacherId,
      isDeleted: false,
    });
    if (!group) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Group not found' });
    }

    if (dto.name !== undefined) {
      const nextName = dto.name.trim();
      const nextLower = nextName.toLowerCase();
      if (nextLower !== group.nameLower) {
        const conflict = await this.groupModel
          .findOne({ teacherId, nameLower: nextLower, isDeleted: false, _id: { $ne: groupId } })
          .lean();
        if (conflict) {
          throw new ConflictException({
            code: 'GROUP_NAME_EXISTS',
            message: `Group "${nextName}" already exists`,
          });
        }
      }
      group.name = nextName;
      group.nameLower = nextLower;
    }

    if (dto.description !== undefined) {
      group.description = dto.description.trim();
    }

    await group.save();
    return this.formatGroup(group.toObject());
  }

  async deleteGroup(
    teacherId: Types.ObjectId,
    groupId: Types.ObjectId,
    ip: string,
  ) {
    const updated = await this.groupModel.findOneAndUpdate(
      { _id: groupId, teacherId, isDeleted: false },
      { $set: { isDeleted: true, deletedAt: new Date() } },
      { new: true },
    );
    if (!updated) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Group not found' });
    }
    await this.audit.log(
      'TEACHER',
      String(teacherId),
      'GROUP_DELETED',
      'groups',
      String(groupId),
      { name: updated.name },
      ip,
      teacherId,
    );
    return { ok: true };
  }

  async listMembers(
    teacherId: Types.ObjectId,
    groupId: Types.ObjectId,
    search: string | undefined,
    page: number,
    limit: number,
  ) {
    const group = await this.groupModel
      .findOne({ _id: groupId, teacherId, isDeleted: false })
      .select('_id')
      .lean();
    if (!group) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Group not found' });
    }

    const filter: Record<string, unknown> = { groupId, teacherId };
    if (search && search.trim()) {
      const re = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.email = re;
    }

    const [items, total] = await Promise.all([
      this.memberModel
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.memberModel.countDocuments(filter),
    ]);

    return new PaginatedResult(
      items.map((m) => ({
        id: String(m._id),
        studentId: String(m.studentId),
        email: m.email,
        addedAt: (m as unknown as { createdAt?: Date }).createdAt,
      })),
      buildPaginationMeta(page, limit, total),
    );
  }

  async addMembers(
    teacherId: Types.ObjectId,
    groupId: Types.ObjectId,
    rawEmails: string,
  ) {
    const group = await this.groupModel
      .findOne({ _id: groupId, teacherId, isDeleted: false })
      .lean();
    if (!group) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Group not found' });
    }

    let parsed;
    try {
      parsed = parseEmails(rawEmails);
    } catch (err) {
      throw new BadRequestException({
        code: 'EMAIL_LIMIT_EXCEEDED',
        message: (err as Error).message,
      });
    }

    if (parsed.valid.length === 0) {
      return {
        added: 0,
        alreadyMember: 0,
        invalid: parsed.invalid.length,
        duplicates: parsed.duplicates.length,
      };
    }

    const existing = await this.memberModel
      .find({ groupId, email: { $in: parsed.valid } })
      .select('email')
      .lean();
    const existingSet = new Set(existing.map((e) => e.email));
    const toAdd = parsed.valid.filter((e) => !existingSet.has(e));

    if (toAdd.length > 0) {
      const session = await this.connection.startSession();
      try {
        await session.withTransaction(async () => {
          const inserted = await this.upsertRosterAndAddMembers(
            teacherId,
            groupId,
            toAdd,
            session,
          );
          if (inserted > 0) {
            await this.groupModel.updateOne(
              { _id: groupId },
              { $inc: { memberCount: inserted } },
              { session },
            );
          }
        });
      } finally {
        await session.endSession();
      }
    }

    return {
      added: toAdd.length,
      alreadyMember: existingSet.size,
      invalid: parsed.invalid.length,
      duplicates: parsed.duplicates.length,
    };
  }

  async removeMembers(
    teacherId: Types.ObjectId,
    groupId: Types.ObjectId,
    memberIds: string[],
  ) {
    const group = await this.groupModel
      .findOne({ _id: groupId, teacherId, isDeleted: false })
      .select('_id')
      .lean();
    if (!group) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Group not found' });
    }

    const objIds = memberIds.map((id) => new Types.ObjectId(id));
    const session = await this.connection.startSession();
    try {
      let deletedCount = 0;
      await session.withTransaction(async () => {
        const res = await this.memberModel
          .deleteMany({ _id: { $in: objIds }, groupId, teacherId })
          .session(session);
        deletedCount = res.deletedCount || 0;
        if (deletedCount > 0) {
          await this.groupModel.updateOne(
            { _id: groupId },
            { $inc: { memberCount: -deletedCount } },
            { session },
          );
        }
      });
      return { removed: deletedCount };
    } finally {
      await session.endSession();
    }
  }

  private async upsertRosterAndAddMembers(
    teacherId: Types.ObjectId,
    groupId: Types.ObjectId,
    emails: string[],
    session: mongoose.ClientSession,
  ): Promise<number> {
    await this.studentModel.bulkWrite(
      emails.map((email) => ({
        updateOne: {
          filter: { teacherId, email },
          update: { $setOnInsert: { teacherId, email, name: null } },
          upsert: true,
        },
      })),
      { session, ordered: false },
    );

    const students = await this.studentModel
      .find({ teacherId, email: { $in: emails } })
      .select('_id email')
      .session(session)
      .lean();
    const studentByEmail = new Map(students.map((s) => [s.email, s._id]));

    const ops = emails.map((email) => ({
      updateOne: {
        filter: { groupId, email },
        update: {
          $setOnInsert: {
            teacherId,
            groupId,
            studentId: studentByEmail.get(email)!,
            email,
          },
        },
        upsert: true,
      },
    }));

    const result = await this.memberModel.bulkWrite(ops, { session, ordered: false });
    return result.upsertedCount || 0;
  }

  private formatGroup(g: {
    _id: unknown;
    name: string;
    description: string;
    memberCount: number;
    createdAt?: Date;
    updatedAt?: Date;
  }) {
    return {
      id: String(g._id),
      name: g.name,
      description: g.description,
      memberCount: Math.max(0, g.memberCount || 0),
      createdAt: g.createdAt,
      updatedAt: g.updatedAt,
    };
  }
}

import * as mongoose from 'mongoose';
