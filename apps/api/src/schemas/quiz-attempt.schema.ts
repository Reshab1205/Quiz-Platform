import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type AttemptStatus = 'IN_PROGRESS' | 'SUBMITTED' | 'AUTO_SUBMITTED';
export type SubmissionType = 'MANUAL' | 'AUTO_TIMER' | 'LAZY_EXPIRED';

export type QuizAttemptDocument = HydratedDocument<QuizAttempt>;

@Schema({ collection: 'quizAttempts', timestamps: true })
export class QuizAttempt {
  @Prop({ type: Types.ObjectId, ref: 'Teacher', required: true })
  teacherId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Quiz', required: true })
  quizId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'QuizAssignment', required: true })
  assignmentId: Types.ObjectId;

  @Prop({ required: true, lowercase: true, trim: true })
  email: string;

  @Prop({ required: true, min: 1 })
  attemptNo: number;

  @Prop({
    type: String,
    enum: ['IN_PROGRESS', 'SUBMITTED', 'AUTO_SUBMITTED'],
    default: 'IN_PROGRESS',
  })
  status: AttemptStatus;

  @Prop({ type: Date, required: true })
  startedAt: Date;

  @Prop({ type: Date, required: true })
  deadlineAt: Date;

  @Prop({ type: Date, default: null })
  submittedAt: Date | null;

  @Prop({
    type: String,
    enum: ['MANUAL', 'AUTO_TIMER', 'LAZY_EXPIRED'],
    default: null,
  })
  submissionType: SubmissionType | null;
}

export const QuizAttemptSchema = SchemaFactory.createForClass(QuizAttempt);
QuizAttemptSchema.index({ assignmentId: 1, attemptNo: 1 }, { unique: true });
QuizAttemptSchema.index(
  { assignmentId: 1 },
  { unique: true, partialFilterExpression: { status: 'IN_PROGRESS' } },
);
QuizAttemptSchema.index({ status: 1, deadlineAt: 1 });
QuizAttemptSchema.index({ quizId: 1, status: 1 });
