import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type TeacherDocument = HydratedDocument<Teacher>;

@Schema({ collection: 'teachers', timestamps: true })
export class Teacher {
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email: string;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, select: false })
  passwordHash: string;

  @Prop({ default: 'UTC' })
  timezone: string;

  @Prop({ default: 1 })
  tokenVersion: number;

  @Prop({ default: 0 })
  failedLoginCount: number;

  @Prop({ type: Date, default: null })
  lockedUntil: Date | null;
}

export const TeacherSchema = SchemaFactory.createForClass(Teacher);
