import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type StudentSessionDocument = HydratedDocument<StudentSession>;

@Schema({ collection: 'studentSessions', timestamps: true })
export class StudentSession {
  @Prop({ required: true, unique: true })
  tokenHash: string;

  @Prop({ type: Types.ObjectId, ref: 'Quiz', required: true })
  quizId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'QuizAssignment', required: true })
  assignmentId: Types.ObjectId;

  @Prop({ required: true, lowercase: true, trim: true })
  email: string;

  @Prop({ type: Date, required: true })
  expiresAt: Date;

  @Prop({ type: String, default: '' })
  ip: string;

  @Prop({ type: String, default: '' })
  userAgent: string;
}

export const StudentSessionSchema = SchemaFactory.createForClass(StudentSession);
StudentSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
StudentSessionSchema.index({ assignmentId: 1 });
