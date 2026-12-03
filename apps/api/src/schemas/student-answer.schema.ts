import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type StudentAnswerDocument = HydratedDocument<StudentAnswer>;

@Schema({ collection: 'studentAnswers', timestamps: true })
export class StudentAnswer {
  @Prop({ type: Types.ObjectId, ref: 'QuizAttempt', required: true })
  attemptId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Quiz', required: true })
  quizId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Question', required: true })
  questionId: Types.ObjectId;

  @Prop({ type: [Number], default: [] })
  selectedOptions: number[];

  @Prop({ default: false })
  markedForReview: boolean;

  @Prop({ default: false })
  visited: boolean;

  @Prop({ default: 0 })
  clientSeq: number;

  @Prop({ type: Boolean, default: null })
  isCorrect: boolean | null;

  @Prop({ type: Number, default: null })
  awardedMarks: number | null;

  @Prop({ default: false })
  graded: boolean;
}

export const StudentAnswerSchema = SchemaFactory.createForClass(StudentAnswer);
StudentAnswerSchema.index({ attemptId: 1, questionId: 1 }, { unique: true });
StudentAnswerSchema.index({ quizId: 1, graded: 1, questionId: 1 });
