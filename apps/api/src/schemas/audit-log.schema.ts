import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type AuditLogDocument = HydratedDocument<AuditLog>;

@Schema({ collection: 'auditLogs', timestamps: true })
export class AuditLog {
  @Prop({ type: String, enum: ['TEACHER', 'STUDENT', 'SYSTEM'], required: true })
  actorType: 'TEACHER' | 'STUDENT' | 'SYSTEM';

  @Prop({ required: true })
  actorId: string;

  @Prop({ type: Types.ObjectId, default: null })
  teacherId: Types.ObjectId | null;

  @Prop({ required: true })
  action: string;

  @Prop({ required: true })
  resource: string;

  @Prop({ type: String, default: null })
  resourceId: string | null;

  @Prop({ type: MongooseSchema.Types.Mixed, default: {} })
  meta: Record<string, unknown>;

  @Prop({ type: String, default: '' })
  ip: string;
}

export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);
AuditLogSchema.index({ teacherId: 1, createdAt: -1 });
