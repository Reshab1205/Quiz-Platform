import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type ExcelImportDocument = HydratedDocument<ExcelImport>;

@Schema({ collection: 'excelImports', timestamps: true })
export class ExcelImport {
  @Prop({ type: Types.ObjectId, ref: 'Teacher', required: true })
  teacherId: Types.ObjectId;

  @Prop({ required: true })
  originalFilename: string;

  @Prop({ required: true })
  storedPath: string;

  @Prop({ required: true })
  sha256: string;

  @Prop({ required: true })
  sizeBytes: number;

  @Prop({ type: String, enum: ['READY', 'CONFIRMED', 'FAILED'], default: 'READY' })
  status: 'READY' | 'CONFIRMED' | 'FAILED';

  @Prop({ type: [String], default: [] })
  headers: string[];

  @Prop({ type: MongooseSchema.Types.Mixed, default: [] })
  sheets: unknown[];

  @Prop({ type: MongooseSchema.Types.Mixed, default: {} })
  summary: Record<string, unknown>;

  @Prop({ type: Types.ObjectId, ref: 'Quiz', default: null })
  quizId: Types.ObjectId | null;

  @Prop({ type: Buffer, default: null, select: false })
  originalFile: Buffer | null;
}

export const ExcelImportSchema = SchemaFactory.createForClass(ExcelImport);
ExcelImportSchema.index({ teacherId: 1, createdAt: -1 });

export type ExcelImportRowDocument = HydratedDocument<ExcelImportRow>;

@Schema({
  collection: 'excelImportRows',
  timestamps: true,
  suppressReservedKeysWarning: true,
})
export class ExcelImportRow {
  @Prop({ type: Types.ObjectId, ref: 'ExcelImport', required: true })
  importId: Types.ObjectId;

  @Prop({ required: true })
  sheet: string;

  @Prop({ required: true })
  rowNumber: number;

  @Prop({ type: String, enum: ['VALID', 'INVALID', 'DUPLICATE'], required: true })
  status: 'VALID' | 'INVALID' | 'DUPLICATE';

  @Prop({ type: MongooseSchema.Types.Mixed, default: {} })
  raw: Record<string, string>;

  @Prop({ type: MongooseSchema.Types.Mixed, default: null })
  normalized: Record<string, unknown> | null;

  @Prop({ type: MongooseSchema.Types.Mixed, default: [] })
  errors: { code: string; message: string }[];

  @Prop({ type: MongooseSchema.Types.Mixed, default: [] })
  warnings: { code: string; message: string }[];

  @Prop({ type: String, default: null })
  contentHash: string | null;

  @Prop({ type: MongooseSchema.Types.Mixed, default: null })
  duplicateOf: { sheet: string; row: number } | null;
}

export const ExcelImportRowSchema = SchemaFactory.createForClass(ExcelImportRow);
ExcelImportRowSchema.index({ importId: 1, status: 1, rowNumber: 1 });
