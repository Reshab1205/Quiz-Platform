import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type StudentDocument = HydratedDocument<Student>;

@Schema({ collection: 'students', timestamps: true })
export class Student {
  @Prop({ type: Types.ObjectId, ref: 'Teacher', required: true })
  teacherId: Types.ObjectId;

  @Prop({ required: true, lowercase: true, trim: true })
  email: string;

  @Prop({ type: String, default: null })
  name: string | null;
}

export const StudentSchema = SchemaFactory.createForClass(Student);
StudentSchema.index({ teacherId: 1, email: 1 }, { unique: true });
