import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type QuizStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type ResultVisibility =
  | 'IMMEDIATE'
  | 'AFTER_QUIZ_ENDS'
  | 'MANUAL_RELEASE'
  | 'HIDDEN';

@Schema({ _id: false })
export class AssignedGroupSnapshot {
  @Prop({ type: Types.ObjectId, required: true })
  groupId: Types.ObjectId;

  @Prop({ required: true })
  name: string;

  @Prop({ required: true })
  memberCountAtAssignment: number;

  @Prop({ type: Date, required: true })
  assignedAt: Date;
}

export type QuizDocument = HydratedDocument<Quiz>;

@Schema({ collection: 'quizzes', timestamps: true })
export class Quiz {
  @Prop({ type: Types.ObjectId, ref: 'Teacher', required: true })
  teacherId: Types.ObjectId;

  @Prop({ required: true, trim: true, maxlength: 160 })
  title: string;

  @Prop({ default: '', trim: true })
  description: string;

  @Prop({ default: '', trim: true })
  instructions: string;

  @Prop({ default: '', trim: true })
  subject: string;

  @Prop({ default: '', trim: true })
  topic: string;

  @Prop({ default: 'Mixed', trim: true })
  difficulty: string;

  @Prop({ required: true, min: 1, max: 600, default: 30 })
  durationMinutes: number;

  @Prop({ type: Date, required: true })
  startAt: Date;

  @Prop({ type: Date, required: true })
  endAt: Date;

  @Prop({ required: true, min: 1, max: 10, default: 1 })
  maxAttempts: number;

  @Prop({ default: false })
  negativeMarking: boolean;

  @Prop({ required: true, min: 0, max: 100, default: 40 })
  passPercentage: number;

  @Prop({
    type: String,
    enum: ['IMMEDIATE', 'AFTER_QUIZ_ENDS', 'MANUAL_RELEASE', 'HIDDEN'],
    default: 'AFTER_QUIZ_ENDS',
  })
  resultVisibility: ResultVisibility;

  @Prop({ default: false })
  showCorrectAnswers: boolean;

  @Prop({ required: true, unique: true, uppercase: true, trim: true })
  accessCode: string;

  @Prop({
    type: String,
    enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'],
    default: 'DRAFT',
  })
  status: QuizStatus;

  @Prop({ default: 0 })
  totalMarks: number;

  @Prop({ default: 0 })
  questionCount: number;

  @Prop({ type: Types.ObjectId, ref: 'ExcelImport', default: null })
  importId: Types.ObjectId | null;

  @Prop({ type: [AssignedGroupSnapshot], default: [] })
  assignedGroups: AssignedGroupSnapshot[];

  @Prop({ type: Date, default: null })
  publishedAt: Date | null;

  @Prop({ type: Date, default: null })
  resultsReleasedAt: Date | null;

  @Prop({ default: false })
  isDeleted: boolean;

  @Prop({ type: Date, default: null })
  deletedAt: Date | null;
}

export const QuizSchema = SchemaFactory.createForClass(Quiz);
QuizSchema.index({ teacherId: 1, isDeleted: 1, status: 1, startAt: -1 });
