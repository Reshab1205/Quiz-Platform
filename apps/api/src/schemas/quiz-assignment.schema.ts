import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

@Schema({ _id: false })
export class AssignmentSource {
  @Prop({ type: String, enum: ['GROUP', 'DIRECT'], required: true })
  type: 'GROUP' | 'DIRECT';

  @Prop({ type: Types.ObjectId, default: null })
  groupId: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  groupName: string | null;

  @Prop({ type: Date, required: true })
  assignedAt: Date;
}

export type QuizAssignmentDocument = HydratedDocument<QuizAssignment>;

@Schema({ collection: 'quizAssignments', timestamps: true })
export class QuizAssignment {
  @Prop({ type: Types.ObjectId, ref: 'Teacher', required: true })
  teacherId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Quiz', required: true })
  quizId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Student', required: true })
  studentId: Types.ObjectId;

  @Prop({ required: true, lowercase: true, trim: true })
  email: string;

  @Prop({ type: [AssignmentSource], default: [] })
  sources: AssignmentSource[];

  @Prop({ type: String, enum: ['ACTIVE', 'REVOKED'], default: 'ACTIVE' })
  status: 'ACTIVE' | 'REVOKED';

  @Prop({ type: Date, default: null })
  revokedAt: Date | null;

  @Prop({ default: 0 })
  attemptsUsed: number;

  @Prop({ type: Types.ObjectId, ref: 'QuizAttempt', default: null })
  activeAttemptId: Types.ObjectId | null;
}

export const QuizAssignmentSchema = SchemaFactory.createForClass(QuizAssignment);
QuizAssignmentSchema.index({ quizId: 1, email: 1 }, { unique: true });
QuizAssignmentSchema.index({ teacherId: 1, quizId: 1, status: 1 });
