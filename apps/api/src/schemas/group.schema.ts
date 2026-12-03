import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type GroupDocument = HydratedDocument<Group>;

@Schema({ collection: 'groups', timestamps: true })
export class Group {
  @Prop({ type: Types.ObjectId, ref: 'Teacher', required: true })
  teacherId: Types.ObjectId;

  @Prop({ required: true, trim: true, maxlength: 80 })
  name: string;

  @Prop({ required: true, lowercase: true, trim: true })
  nameLower: string;

  @Prop({ default: '', trim: true, maxlength: 500 })
  description: string;

  @Prop({ default: 0 })
  memberCount: number;

  @Prop({ default: false })
  isDeleted: boolean;

  @Prop({ type: Date, default: null })
  deletedAt: Date | null;
}

export const GroupSchema = SchemaFactory.createForClass(Group);
GroupSchema.index(
  { teacherId: 1, nameLower: 1 },
  { unique: true, partialFilterExpression: { isDeleted: false } },
);
GroupSchema.index({ teacherId: 1, isDeleted: 1, createdAt: -1 });

export type GroupMemberDocument = HydratedDocument<GroupMember>;

@Schema({ collection: 'groupMembers', timestamps: true })
export class GroupMember {
  @Prop({ type: Types.ObjectId, ref: 'Teacher', required: true })
  teacherId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Group', required: true })
  groupId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Student', required: true })
  studentId: Types.ObjectId;

  @Prop({ required: true, lowercase: true, trim: true })
  email: string;
}

export const GroupMemberSchema = SchemaFactory.createForClass(GroupMember);
GroupMemberSchema.index({ groupId: 1, email: 1 }, { unique: true });
GroupMemberSchema.index({ teacherId: 1, email: 1 });
