import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type QuizResultDocument = HydratedDocument<QuizResult>;

@Schema({ collection: 'quizResults', timestamps: true })
export class QuizResult {
  @Prop({ type: Types.ObjectId, ref: 'QuizAttempt', required: true, unique: true })
  attemptId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Teacher', required: true })
  teacherId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Quiz', required: true })
  quizId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'QuizAssignment', required: true })
  assignmentId: Types.ObjectId;

  @Prop({ required: true, lowercase: true, trim: true })
  email: string;

  @Prop({ required: true })
  totalMarks: number;

  @Prop({ required: true })
  obtainedMarks: number;

  @Prop({ required: true })
  percentage: number;

  @Prop({ required: true })
  passed: boolean;

  @Prop({ required: true })
  correct: number;

  @Prop({ required: true })
  incorrect: number;

  @Prop({ required: true })
  unanswered: number;

  @Prop({ required: true })
  timeTakenSeconds: number;

  @Prop({ type: Date, required: true })
  submittedAt: Date;
}

export const QuizResultSchema = SchemaFactory.createForClass(QuizResult);
QuizResultSchema.index({ quizId: 1, assignmentId: 1 });
QuizResultSchema.index({ teacherId: 1, submittedAt: -1 });
