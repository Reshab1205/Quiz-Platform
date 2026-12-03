import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

@Schema({ _id: false })
export class QuestionOption {
  @Prop({ required: true })
  index: number;

  @Prop({ required: true })
  text: string;
}

@Schema({ _id: false })
export class QuestionSource {
  @Prop({ type: Types.ObjectId, required: true })
  importId: Types.ObjectId;

  @Prop({ required: true })
  sheet: string;

  @Prop({ required: true })
  row: number;

  @Prop({ type: MongooseSchema.Types.Mixed, default: {} })
  raw: Record<string, string>;
}

export type QuestionDocument = HydratedDocument<Question>;

@Schema({ collection: 'questions', timestamps: true })
export class Question {
  @Prop({ type: Types.ObjectId, ref: 'Quiz', required: true })
  quizId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Teacher', required: true })
  teacherId: Types.ObjectId;

  @Prop({ required: true })
  position: number;

  @Prop({ required: true, default: 'MCQ_SINGLE' })
  type: string;

  @Prop({ required: true, trim: true })
  title: string;

  @Prop({ required: true, trim: true })
  prompt: string;

  @Prop({ type: [QuestionOption], required: true })
  options: QuestionOption[];

  @Prop({ type: [Number], required: true, select: false })
  answerKey: number[];

  @Prop({ required: true, min: 0.01 })
  marks: number;

  @Prop({ required: true, min: 0, default: 0 })
  negativeMarks: number;

  @Prop({ type: String, default: null })
  difficulty: string | null;

  @Prop({ type: [String], default: [] })
  tags: string[];

  @Prop({ type: String, default: null })
  courseOutcome: string | null;

  @Prop({ type: String, default: null })
  bloomLevel: string | null;

  @Prop({ type: String, default: null })
  topic: string | null;

  @Prop({ required: true })
  contentHash: string;

  @Prop({ type: QuestionSource, default: null })
  source: QuestionSource | null;
}

export const QuestionSchema = SchemaFactory.createForClass(Question);
QuestionSchema.index({ quizId: 1, contentHash: 1 }, { unique: true });
QuestionSchema.index({ quizId: 1, position: 1 });
QuestionSchema.index({ teacherId: 1, contentHash: 1 });
