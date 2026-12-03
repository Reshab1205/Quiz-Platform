import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import * as crypto from 'crypto';
import * as ExcelJS from 'exceljs';
import * as fs from 'fs/promises';
import * as path from 'path';
import { Connection, Model, Types } from 'mongoose';
import { AuditService } from '../audit/audit.module';
import { generateAccessCode } from '../common/access-code';
import { buildPaginationMeta, PaginatedResult } from '../common/pagination.dto';
import {
  ExcelImport,
  ExcelImportDocument,
  ExcelImportRow,
  ExcelImportRowDocument,
} from '../schemas/excel-import.schema';
import { Question, QuestionDocument } from '../schemas/question.schema';
import { Quiz, QuizDocument } from '../schemas/quiz.schema';
import {
  ExcelParserService,
  NormalizedQuestionPayload,
  RowLimitExceededError,
} from './excel-parser.service';

@Injectable()
export class ExcelImportService {
  constructor(
    @InjectModel(ExcelImport.name)
    private readonly importModel: Model<ExcelImportDocument>,
    @InjectModel(ExcelImportRow.name)
    private readonly importRowModel: Model<ExcelImportRowDocument>,
    @InjectModel(Question.name)
    private readonly questionModel: Model<QuestionDocument>,
    @InjectModel(Quiz.name)
    private readonly quizModel: Model<QuizDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly parser: ExcelParserService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  async uploadAndAnalyze(
    teacherId: Types.ObjectId,
    file: Express.Multer.File,
    ip: string,
  ) {
    if (!file) {
      throw new BadRequestException({
        code: 'INVALID_FILE',
        message: 'Excel (.xlsx) file is required',
      });
    }

    const originalFilename = file.originalname || 'upload.xlsx';
    const ext = path.extname(originalFilename).toLowerCase();
    const hasZipMagic =
      file.buffer &&
      file.buffer.length >= 4 &&
      file.buffer[0] === 0x50 &&
      file.buffer[1] === 0x4b &&
      file.buffer[2] === 0x03 &&
      file.buffer[3] === 0x04;

    if (ext !== '.xlsx' || !hasZipMagic) {
      throw new BadRequestException({
        code: 'INVALID_FILE',
        message: 'Only valid .xlsx Excel files are accepted',
      });
    }

    const maxUploadBytes = this.config.get<number>('MAX_UPLOAD_MB', 10) * 1024 * 1024;
    if (file.size > maxUploadBytes) {
      throw new BadRequestException({
        code: 'FILE_TOO_LARGE',
        message: `File exceeds maximum size of ${this.config.get<number>('MAX_UPLOAD_MB', 10)} MB`,
      });
    }

    const maxRows = this.config.get<number>('MAX_IMPORT_ROWS', 5000);
    let parsed;
    try {
      parsed = await this.parser.parse(file.buffer, maxRows);
    } catch (err) {
      if (err instanceof RowLimitExceededError) {
        throw new BadRequestException({
          code: 'ROW_LIMIT_EXCEEDED',
          message: err.message,
        });
      }
      throw new BadRequestException({
        code: 'INVALID_FILE',
        message: 'Failed to parse Excel workbook. Ensure it is a valid .xlsx file.',
      });
    }

    // Check cross-quiz duplicates against teacher's existing non-deleted quizzes
    const validHashes = parsed.rows
      .filter((r) => r.status === 'VALID' && r.contentHash)
      .map((r) => r.contentHash!);

    let crossQuizSet = new Set<string>();
    if (validHashes.length > 0) {
      const existing = await this.questionModel
        .find({ teacherId, contentHash: { $in: validHashes } })
        .select('contentHash')
        .lean();
      crossQuizSet = new Set(existing.map((e) => e.contentHash));
    }

    let warningCount = parsed.summary.warningCount;
    for (const row of parsed.rows) {
      if (row.status === 'VALID' && row.contentHash && crossQuizSet.has(row.contentHash)) {
        row.warnings.push({
          code: 'CROSS_QUIZ_DUPLICATE',
          message: 'A question with identical content already exists in another quiz.',
        });
        warningCount++;
      }
    }
    parsed.summary.warningCount = warningCount;

    const importId = new Types.ObjectId();
    const configuredDir = this.config.get<string>('STORAGE_DIR', './storage');
    const safeDir =
      process.env.VERCEL === '1' && !configuredDir.startsWith('/tmp')
        ? '/tmp/storage'
        : configuredDir;
    const storageRoot = path.resolve(process.cwd(), safeDir, 'imports');
    let storedPath = '';
    try {
      await fs.mkdir(storageRoot, { recursive: true });
      const candidatePath = path.join(storageRoot, `${String(importId)}.xlsx`);
      await fs.writeFile(candidatePath, file.buffer);
      storedPath = candidatePath;
    } catch {
      storedPath = '';
    }

    const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');

    const importDoc = await this.importModel.create({
      _id: importId,
      teacherId,
      originalFilename,
      storedPath: storedPath || `mongo://${String(importId)}.xlsx`,
      sha256,
      sizeBytes: file.size,
      status: 'READY',
      headers: parsed.headers,
      sheets: parsed.sheets,
      summary: parsed.summary,
      quizId: null,
      originalFile: file.size <= 8 * 1024 * 1024 ? file.buffer : null,
    });

    if (parsed.rows.length > 0) {
      await this.importRowModel.insertMany(
        parsed.rows.map((r) => ({
          importId,
          sheet: r.sheet,
          rowNumber: r.rowNumber,
          status: r.status,
          raw: r.raw,
          normalized: r.normalized ?? null,
          errors: r.errors,
          warnings: r.warnings,
          contentHash: r.contentHash ?? null,
          duplicateOf: r.duplicateOf ?? null,
        })),
      );
    }

    await this.audit.log(
      'TEACHER',
      String(teacherId),
      'EXCEL_IMPORT_UPLOADED',
      'excelImports',
      String(importId),
      { originalFilename, summary: parsed.summary },
      ip,
      teacherId,
    );

    return this.formatImport(importDoc.toObject());
  }

  async getImport(teacherId: Types.ObjectId, importId: Types.ObjectId) {
    const doc = await this.importModel
      .findOne({ _id: importId, teacherId })
      .lean();
    if (!doc) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Import not found',
      });
    }
    return this.formatImport(doc);
  }

  async getRows(
    teacherId: Types.ObjectId,
    importId: Types.ObjectId,
    status: string | undefined,
    page: number,
    limit: number,
  ) {
    const imp = await this.importModel
      .findOne({ _id: importId, teacherId })
      .select('_id')
      .lean();
    if (!imp) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Import not found' });
    }

    const filter: Record<string, unknown> = { importId };
    if (status === 'WARNINGS') {
      filter['warnings.0'] = { $exists: true };
    } else if (status) {
      filter.status = status;
    }

    const [items, total] = await Promise.all([
      this.importRowModel
        .find(filter)
        .sort({ rowNumber: 1, _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.importRowModel.countDocuments(filter),
    ]);

    return new PaginatedResult(
      items.map((r) => ({
        id: String(r._id),
        sheet: r.sheet,
        rowNumber: r.rowNumber,
        status: r.status,
        raw: r.raw,
        normalized: r.normalized,
        errors: r.errors,
        warnings: r.warnings,
        duplicateOf: r.duplicateOf,
      })),
      buildPaginationMeta(page, limit, total),
    );
  }

  async generateReportWorkbook(
    teacherId: Types.ObjectId,
    importId: Types.ObjectId,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const imp = await this.importModel
      .findOne({ _id: importId, teacherId })
      .lean();
    if (!imp) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Import not found' });
    }

    const rows = await this.importRowModel
      .find({ importId })
      .sort({ sheet: 1, rowNumber: 1 })
      .lean();

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Validation Report');

    const origHeaders = imp.headers || [];
    const headers = ['Sheet', 'Row', 'Status', 'Errors', 'Warnings', ...origHeaders];
    const headerRow = ws.addRow(headers);
    headerRow.font = { bold: true };

    for (const r of rows) {
      const errText = (r.errors || [])
        .map((e) => `[${e.code}] ${e.message}`)
        .join('; ');
      const warnText = (r.warnings || [])
        .map((w) => `[${w.code}] ${w.message}`)
        .join('; ');
      const origCols = origHeaders.map((h) => (r.raw ? r.raw[h] ?? '' : ''));
      const added = ws.addRow([
        r.sheet,
        r.rowNumber,
        r.status,
        errText,
        warnText,
        ...origCols,
      ]);

      if (r.status === 'INVALID') {
        added.eachCell((cell) => {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFFFE4E6' },
          };
        });
      } else if (r.status === 'DUPLICATE') {
        added.eachCell((cell) => {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFFEF3C7' },
          };
        });
      }
    }

    ws.columns.forEach((col) => {
      col.width = 22;
    });

    const ab = await wb.xlsx.writeBuffer();
    const baseName = path.basename(imp.originalFilename, '.xlsx');
    return {
      buffer: Buffer.from(ab),
      filename: `${baseName}_validation_report.xlsx`,
    };
  }

  async getOriginalFile(teacherId: Types.ObjectId, importId: Types.ObjectId) {
    const imp = await this.importModel
      .findOne({ _id: importId, teacherId })
      .select('+originalFile')
      .lean();
    if (!imp) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Import not found' });
    }
    if (imp.storedPath && !imp.storedPath.startsWith('mongo://')) {
      try {
        const buffer = await fs.readFile(imp.storedPath);
        return { buffer, filename: imp.originalFilename };
      } catch {
        // Fall back to persisted originalFile buffer if /tmp was recycled
      }
    }
    if (imp.originalFile) {
      const rawBuf = imp.originalFile as unknown as { buffer?: Buffer };
      const buffer = Buffer.isBuffer(imp.originalFile)
        ? imp.originalFile
        : Buffer.from(rawBuf.buffer ?? (imp.originalFile as unknown as Uint8Array));
      return { buffer, filename: imp.originalFilename };
    }
    throw new NotFoundException({
      code: 'FILE_UNAVAILABLE',
      message: 'Original Excel file is no longer available on disk',
    });
  }

  async confirmImport(
    teacherId: Types.ObjectId,
    importId: Types.ObjectId,
    titleOverride: string | undefined,
    ip: string,
  ) {
    const session = await this.connection.startSession();
    try {
      let createdQuiz: QuizDocument | null = null;

      await session.withTransaction(async () => {
        const imp = await this.importModel
          .findOne({ _id: importId, teacherId })
          .session(session);
        if (!imp) {
          throw new NotFoundException({ code: 'NOT_FOUND', message: 'Import not found' });
        }
        if (imp.status === 'CONFIRMED') {
          throw new ConflictException({
            code: 'ALREADY_CONFIRMED',
            message: 'This import has already been used to create a quiz.',
          });
        }

        const validRows = await this.importRowModel
          .find({ importId, status: 'VALID' })
          .sort({ rowNumber: 1, _id: 1 })
          .session(session)
          .lean();

        if (validRows.length === 0) {
          throw new BadRequestException({
            code: 'NO_VALID_QUESTIONS',
            message: 'Cannot create a quiz because there are no valid questions.',
          });
        }

        const summary = (imp.summary || {}) as {
          topicDistribution?: Record<string, number>;
          difficultyDistribution?: Record<string, number>;
          totalMarks?: number;
        };

        const derivedTitle =
          titleOverride?.trim() ||
          path.basename(imp.originalFilename, path.extname(imp.originalFilename)).replace(/_/g, ' ');

        const topicEntries = Object.entries(summary.topicDistribution || {}).sort(
          (a, b) => b[1] - a[1],
        );
        const topTopic = topicEntries[0]?.[0] || '';

        const diffEntries = Object.entries(summary.difficultyDistribution || {}).sort(
          (a, b) => b[1] - a[1],
        );
        const totalValid = validRows.length;
        const dominantDiff =
          diffEntries[0] && diffEntries[0][1] > totalValid * 0.5
            ? diffEntries[0][0]
            : 'Mixed';

        const durationMinutes = Math.min(Math.max(totalValid, 10), 180);

        const now = new Date();
        const startAt = new Date(now);
        startAt.setMinutes(0, 0, 0);
        startAt.setHours(startAt.getHours() + 1);
        const endAt = new Date(startAt.getTime() + 7 * 24 * 60 * 60 * 1000);

        const hasNegativeMarks = validRows.some(
          (r) => ((r.normalized as unknown as NormalizedQuestionPayload)?.negativeMarks || 0) > 0,
        );

        const totalMarks = validRows.reduce(
          (acc, r) => acc + ((r.normalized as unknown as NormalizedQuestionPayload)?.marks || 0),
          0,
        );

        const quizId = new Types.ObjectId();
        const [quizDoc] = await this.quizModel.create(
          [
            {
              _id: quizId,
              teacherId,
              title: derivedTitle,
              description: '',
              instructions: '',
              subject: topTopic,
              topic: topTopic,
              difficulty: dominantDiff,
              durationMinutes,
              startAt,
              endAt,
              maxAttempts: 1,
              negativeMarking: hasNegativeMarks,
              passPercentage: 40,
              resultVisibility: 'AFTER_QUIZ_ENDS',
              showCorrectAnswers: false,
              accessCode: generateAccessCode(),
              status: 'DRAFT',
              totalMarks: Math.round(totalMarks * 100) / 100,
              questionCount: totalValid,
              importId,
              assignedGroups: [],
              isDeleted: false,
            },
          ],
          { session },
        );

        const questionDocs = validRows.map((row, idx) => {
          const norm = row.normalized as unknown as NormalizedQuestionPayload;
          return {
            quizId,
            teacherId,
            position: idx + 1,
            type: norm.type,
            title: norm.title,
            prompt: norm.prompt,
            options: norm.options,
            answerKey: norm.answerKey,
            marks: norm.marks,
            negativeMarks: norm.negativeMarks,
            difficulty: norm.difficulty,
            tags: norm.tags,
            courseOutcome: norm.courseOutcome,
            bloomLevel: norm.bloomLevel,
            topic: norm.topic,
            contentHash: row.contentHash!,
            source: {
              importId,
              sheet: row.sheet,
              row: row.rowNumber,
              raw: row.raw,
            },
          };
        });

        await this.questionModel.insertMany(questionDocs, { session });

        await this.importModel.updateOne(
          { _id: importId },
          { $set: { status: 'CONFIRMED', quizId } },
          { session },
        );

        createdQuiz = quizDoc;
      });

      await this.audit.log(
        'TEACHER',
        String(teacherId),
        'EXCEL_IMPORT_CONFIRMED',
        'quizzes',
        String(createdQuiz!._id),
        { importId: String(importId), questionCount: createdQuiz!.questionCount },
        ip,
        teacherId,
      );

      return {
        quizId: String(createdQuiz!._id),
        title: createdQuiz!.title,
        questionCount: createdQuiz!.questionCount,
        totalMarks: createdQuiz!.totalMarks,
        accessCode: createdQuiz!.accessCode,
        status: createdQuiz!.status,
      };
    } finally {
      await session.endSession();
    }
  }

  private formatImport(doc: {
    _id: unknown;
    originalFilename: string;
    sha256: string;
    sizeBytes: number;
    status: string;
    headers: string[];
    sheets: unknown[];
    summary: Record<string, unknown>;
    quizId: unknown;
    createdAt?: Date;
  }) {
    return {
      id: String(doc._id),
      originalFilename: doc.originalFilename,
      sha256: doc.sha256,
      sizeBytes: doc.sizeBytes,
      status: doc.status,
      headers: doc.headers,
      sheets: doc.sheets,
      summary: doc.summary,
      quizId: doc.quizId ? String(doc.quizId) : null,
      createdAt: doc.createdAt,
    };
  }
}
