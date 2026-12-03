import { Global, Injectable, Module } from '@nestjs/common';
import { InjectModel, MongooseModule } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuditLog, AuditLogDocument, AuditLogSchema } from '../schemas/audit-log.schema';

@Injectable()
export class AuditService {
  constructor(
    @InjectModel(AuditLog.name)
    private readonly auditModel: Model<AuditLogDocument>,
  ) {}

  async log(
    actorType: 'TEACHER' | 'STUDENT' | 'SYSTEM',
    actorId: string,
    action: string,
    resource: string,
    resourceId: string | null,
    meta: Record<string, unknown> = {},
    ip = '',
    teacherId?: Types.ObjectId | string | null,
  ): Promise<void> {
    try {
      await this.auditModel.create({
        actorType,
        actorId,
        teacherId: teacherId ? new Types.ObjectId(String(teacherId)) : null,
        action,
        resource,
        resourceId,
        meta,
        ip,
      });
    } catch {
      // Audit logging must not crash primary business flow
    }
  }
}

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([{ name: AuditLog.name, schema: AuditLogSchema }]),
  ],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
