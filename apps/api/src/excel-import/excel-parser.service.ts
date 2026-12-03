import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import * as ExcelJS from 'exceljs';
import JSZip from 'jszip';

export type QuestionDifficulty = 'Easy' | 'Medium' | 'Hard';

export interface ValidationIssue {
  code: string;
  message: string;
}

export interface SheetReport {
  name: string;
  status: 'PARSED' | 'SKIPPED_NO_HEADER';
  headerRowNumber?: number;
  missingColumns?: string[];
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  blankRows: number;
}

export interface NormalizedQuestionPayload {
  type: 'MCQ_SINGLE';
  title: string;
  prompt: string;
  options: { index: number; text: string }[];
  answerKey: number[];
  marks: number;
  negativeMarks: number;
  difficulty: QuestionDifficulty | null;
  tags: string[];
  courseOutcome: string | null;
  bloomLevel: string | null;
  topic: string | null;
  topicCategory: string | null;
}

export interface ParsedImportRow {
  sheet: string;
  rowNumber: number;
  status: 'VALID' | 'INVALID' | 'DUPLICATE';
  raw: Record<string, string>;
  normalized?: NormalizedQuestionPayload;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  contentHash?: string;
  duplicateOf?: { sheet: string; row: number };
}

export interface ExcelImportSummary {
  totalRecords: number;
  valid: number;
  invalid: number;
  duplicate: number;
  blankRows: number;
  totalMarks: number;
  difficultyDistribution: Record<string, number>;
  topicDistribution: Record<string, number>;
  typeDistribution: Record<string, number>;
  warningCount: number;
}

export interface ExcelParseResult {
  headers: string[];
  sheets: SheetReport[];
  rows: ParsedImportRow[];
  summary: ExcelImportSummary;
}

export class RowLimitExceededError extends Error {
  constructor(
    public readonly count: number,
    public readonly limit: number,
  ) {
    super(`Workbook has ${count} data rows, exceeding maximum allowed limit of ${limit}.`);
    this.name = 'RowLimitExceededError';
  }
}

const REQUIRED_HEADERS = [
  'question description',
  'answer choice 1',
  'answer choice 2',
  'correct answer choice',
  'score',
] as const;

const HEADER_DISPLAY_NAMES: Record<string, string> = {
  'question description': 'Question Description',
  'answer choice 1': 'Answer Choice 1',
  'answer choice 2': 'Answer Choice 2',
  'correct answer choice': 'Correct Answer Choice',
  score: 'Score',
};

const VALID_BLOOM_LEVELS = new Map<string, string>([
  ['remember', 'Remember'],
  ['understand', 'Understand'],
  ['apply', 'Apply'],
  ['analyze', 'Analyze'],
  ['analyse', 'Analyze'],
  ['evaluate', 'Evaluate'],
  ['create', 'Create'],
]);

const VALID_DIFFICULTIES = new Map<string, QuestionDifficulty>([
  ['easy', 'Easy'],
  ['medium', 'Medium'],
  ['hard', 'Hard'],
]);

function normalizeHeader(input: string): string {
  return input.trim().replace(/\s+/g, ' ').toLowerCase();
}

function normalizeText(input: string): string {
  return input.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function cellToString(value: ExcelJS.CellValue | undefined | null): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).trim();
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText
        .map((part) => (typeof part.text === 'string' ? part.text : ''))
        .join('')
        .trim();
    }
    if ('result' in value) {
      return cellToString(value.result as ExcelJS.CellValue);
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text.trim();
    }
    if ('hyperlink' in value && typeof value.hyperlink === 'string') {
      return value.hyperlink.trim();
    }
    if ('error' in value) {
      return '';
    }
  }
  return String(value).trim();
}

export function computeQuestionContentHash(prompt: string, options: string[]): string {
  const normPrompt = normalizeText(prompt);
  const normOptions = options.map((o) => normalizeText(o)).sort();
  return crypto
    .createHash('sha256')
    .update(`${normPrompt}|${normOptions.join('|')}`)
    .digest('hex');
}

@Injectable()
export class ExcelParserService {
  private async normalizeOpenXmlForExcelJs(buffer: Buffer): Promise<Buffer> {
    const zip = await JSZip.loadAsync(buffer);
    let modified = false;

    for (const [entryPath, file] of Object.entries(zip.files)) {
      if (file.dir) continue;
      if (!entryPath.endsWith('.xml') && !entryPath.endsWith('.rels')) continue;
      const text = await file.async('string');
      let next = text;
      if (text.includes('<x:') || text.includes('</x:') || text.includes('xmlns:x=')) {
        next = next.replace(/<(\/?)x:/g, '<$1').replace(/\bxmlns:x=/g, 'xmlns=');
      }
      if (entryPath.includes('worksheets/_rels/') && text.includes('Target="/xl/')) {
        next = next.replace(/Target="\/xl\/(tables|comments|drawings)\//g, 'Target="../$1/');
      }
      if (next !== text) {
        zip.file(entryPath, next);
        modified = true;
      }
    }

    if (!modified) return buffer;
    return Buffer.from(await zip.generateAsync({ type: 'nodebuffer' }));
  }

  async parse(buffer: Buffer, maxRows = 5000): Promise<ExcelParseResult> {
    const normalizedBuffer = await this.normalizeOpenXmlForExcelJs(buffer);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(normalizedBuffer as unknown as ExcelJS.Buffer);

    const sheets: SheetReport[] = [];
    const rows: ParsedImportRow[] = [];
    const seenHashes = new Map<string, { sheet: string; row: number }>();
    const allHeaderSet = new Set<string>();
    const orderedHeaders: string[] = [];

    let totalRecords = 0;
    let valid = 0;
    let invalid = 0;
    let duplicate = 0;
    let blankRows = 0;
    let totalMarks = 0;
    let warningCount = 0;

    const difficultyDistribution: Record<string, number> = {};
    const topicDistribution: Record<string, number> = {};
    const typeDistribution: Record<string, number> = {};

    for (const worksheet of workbook.worksheets) {
      const sheetName = worksheet.name;
      const detected = this.detectHeaderRow(worksheet);

      if (!detected) {
        sheets.push({
          name: sheetName,
          status: 'SKIPPED_NO_HEADER',
          missingColumns: REQUIRED_HEADERS.map((h) => HEADER_DISPLAY_NAMES[h] || h),
          totalRows: 0,
          validRows: 0,
          invalidRows: 0,
          duplicateRows: 0,
          blankRows: 0,
        });
        continue;
      }

      const { headerRowNumber, colByNormName, colEntries } = detected;
      for (const entry of colEntries) {
        if (!allHeaderSet.has(entry.originalName)) {
          allHeaderSet.add(entry.originalName);
          orderedHeaders.push(entry.originalName);
        }
      }

      const answerChoiceCols = colEntries
        .map((entry) => {
          const match = /^answer choice (\d+)$/.exec(entry.normName);
          return match ? { choiceIndex: Number(match[1]), colNumber: entry.colNumber } : null;
        })
        .filter((x): x is { choiceIndex: number; colNumber: number } => x !== null)
        .sort((a, b) => a.choiceIndex - b.choiceIndex);

      let sheetTotal = 0;
      let sheetValid = 0;
      let sheetInvalid = 0;
      let sheetDuplicate = 0;
      let sheetBlank = 0;

      const rowCount = worksheet.rowCount;
      for (let r = headerRowNumber + 1; r <= rowCount; r++) {
        const row = worksheet.getRow(r);
        const raw: Record<string, string> = {};
        let hasAnyValue = false;

        for (const entry of colEntries) {
          const val = cellToString(row.getCell(entry.colNumber).value);
          raw[entry.originalName] = val;
          if (val !== '') hasAnyValue = true;
        }

        if (!hasAnyValue) {
          blankRows++;
          sheetBlank++;
          continue;
        }

        totalRecords++;
        sheetTotal++;

        if (totalRecords > maxRows) {
          throw new RowLimitExceededError(totalRecords, maxRows);
        }

        const getVal = (normHeader: string): string => {
          const colNum = colByNormName.get(normHeader);
          if (!colNum) return '';
          return cellToString(row.getCell(colNum).value);
        };

        const errors: ValidationIssue[] = [];
        const warnings: ValidationIssue[] = [];

        const title = getVal('title');
        const prompt = getVal('question description');
        const scoreStr = getVal('score');
        const negStr = getVal('negative score');
        const correctStr = getVal('correct answer choice');
        const diffStr = getVal('level of difficulty');
        const tagsStr = getVal('tags');
        const coStr = getVal('course outcomes (cos)') || getVal('course outcomes');
        const bloomStr = getVal("bloom's taxonomy") || getVal('blooms taxonomy');
        const topicStr = getVal('topic');
        const explicitTypeStr = getVal('question type');

        if (!prompt) {
          errors.push({ code: 'MISSING_QUESTION', message: 'Question Description is required.' });
        }

        const score = Number(scoreStr);
        if (!scoreStr || !Number.isFinite(score) || score <= 0) {
          errors.push({ code: 'INVALID_SCORE', message: 'Score must be a positive number (> 0).' });
        }

        let negativeMarks = 0;
        if (negStr !== '') {
          const parsedNeg = Number(negStr);
          if (!Number.isFinite(parsedNeg) || parsedNeg < 0 || (Number.isFinite(score) && parsedNeg > score)) {
            errors.push({
              code: 'INVALID_NEGATIVE_SCORE',
              message: 'Negative Score must be between 0 and Score.',
            });
          } else {
            negativeMarks = parsedNeg;
          }
        }

        // Collect answer choices in ascending order and check gaps
        const maxChoiceSlot = answerChoiceCols.length > 0
          ? answerChoiceCols[answerChoiceCols.length - 1].choiceIndex
          : 0;
        const slotTexts: { index: number; text: string }[] = [];
        for (let slot = 1; slot <= maxChoiceSlot; slot++) {
          const colInfo = answerChoiceCols.find((c) => c.choiceIndex === slot);
          const text = colInfo ? cellToString(row.getCell(colInfo.colNumber).value) : '';
          slotTexts.push({ index: slot, text });
        }

        // Detect gaps (e.g. Choice 3 empty while Choice 4 filled)
        let seenEmpty = false;
        let hasGap = false;
        for (const s of slotTexts) {
          if (s.text === '') {
            seenEmpty = true;
          } else if (seenEmpty) {
            hasGap = true;
          }
        }
        if (hasGap) {
          errors.push({
            code: 'OPTION_GAP',
            message: 'Answer choices contain a gap (a later choice is filled while an earlier one is empty).',
          });
        }

        const nonEmptyOptions = slotTexts.filter((s) => s.text !== '');
        if (nonEmptyOptions.length < 2) {
          errors.push({
            code: 'INSUFFICIENT_OPTIONS',
            message: 'At least 2 non-empty answer choices are required.',
          });
        }

        const optionNormSet = new Set<string>();
        let hasDupOptions = false;
        for (const opt of nonEmptyOptions) {
          const norm = normalizeText(opt.text);
          if (optionNormSet.has(norm)) {
            hasDupOptions = true;
          }
          optionNormSet.add(norm);
        }
        if (hasDupOptions) {
          errors.push({
            code: 'DUPLICATE_OPTIONS',
            message: 'Answer choices within the same question must be distinct.',
          });
        }

        // Question type & correct answer parsing
        let inferredType = 'MCQ_SINGLE';
        let parsedCorrectIndices: number[] = [];

        if (!correctStr) {
          errors.push({
            code: 'INVALID_CORRECT_ANSWER',
            message: 'Correct Answer Choice is required.',
          });
        } else if (correctStr.includes(',') || correctStr.includes(';')) {
          inferredType = 'MCQ_MULTIPLE';
        } else if (/^\d+$/.test(correctStr)) {
          const idx = Number(correctStr);
          if (idx < 1 || idx > nonEmptyOptions.length || !slotTexts.find((s) => s.index === idx && s.text !== '')) {
            errors.push({
              code: 'INVALID_CORRECT_ANSWER',
              message: `Correct Answer Choice "${correctStr}" does not point to a valid non-empty option.`,
            });
          } else {
            parsedCorrectIndices = [idx];
          }
        } else if (/^[a-z]$/i.test(correctStr)) {
          const idx = correctStr.toUpperCase().charCodeAt(0) - 64;
          if (idx < 1 || idx > nonEmptyOptions.length || !slotTexts.find((s) => s.index === idx && s.text !== '')) {
            errors.push({
              code: 'INVALID_CORRECT_ANSWER',
              message: `Correct Answer Choice "${correctStr}" does not point to a valid non-empty option.`,
            });
          } else {
            parsedCorrectIndices = [idx];
          }
        } else {
          errors.push({
            code: 'INVALID_CORRECT_ANSWER',
            message: `Invalid Correct Answer Choice "${correctStr}". Expected 1-based option number.`,
          });
        }

        const effectiveType = explicitTypeStr ? explicitTypeStr.toUpperCase() : inferredType;
        if (effectiveType !== 'MCQ_SINGLE') {
          errors.push({
            code: 'UNSUPPORTED_QUESTION_TYPE',
            message: `Question type "${effectiveType}" is not supported yet (only MCQ_SINGLE is enabled).`,
          });
        }

        // Difficulty validation
        let difficulty: QuestionDifficulty | null = null;
        if (diffStr !== '') {
          const mappedDiff = VALID_DIFFICULTIES.get(diffStr.toLowerCase());
          if (!mappedDiff) {
            errors.push({
              code: 'INVALID_DIFFICULTY',
              message: `Invalid difficulty "${diffStr}". Expected Easy, Medium, or Hard.`,
            });
          } else {
            difficulty = mappedDiff;
          }
        }

        // Non-blocking metadata warnings
        let courseOutcome: string | null = null;
        if (coStr !== '') {
          courseOutcome = coStr.toUpperCase();
          if (!/^CO\d+$/i.test(coStr)) {
            warnings.push({
              code: 'INVALID_COURSE_OUTCOME_FORMAT',
              message: `Course Outcome "${coStr}" does not match expected CO<number> pattern.`,
            });
          }
        }

        let bloomLevel: string | null = null;
        if (bloomStr !== '') {
          const mappedBloom = VALID_BLOOM_LEVELS.get(bloomStr.toLowerCase());
          if (!mappedBloom) {
            bloomLevel = bloomStr;
            warnings.push({
              code: 'UNKNOWN_BLOOM_LEVEL',
              message: `Bloom's Taxonomy "${bloomStr}" is outside standard levels.`,
            });
          } else {
            bloomLevel = mappedBloom;
          }
        }

        const tags = tagsStr
          ? tagsStr
              .split(';')
              .map((t) => t.trim())
              .filter((t) => t.length > 0)
          : [];

        const topic = topicStr || null;
        const topicCategory = topic ? topic.split(' - ')[0].trim() : null;

        const contentHash =
          prompt && nonEmptyOptions.length >= 2
            ? computeQuestionContentHash(
                prompt,
                nonEmptyOptions.map((o) => o.text),
              )
            : undefined;

        if (errors.length > 0) {
          invalid++;
          sheetInvalid++;
          warningCount += warnings.length;
          rows.push({
            sheet: sheetName,
            rowNumber: r,
            status: 'INVALID',
            raw,
            errors,
            warnings,
            contentHash,
          });
          continue;
        }

        if (contentHash && seenHashes.has(contentHash)) {
          const orig = seenHashes.get(contentHash)!;
          duplicate++;
          sheetDuplicate++;
          warningCount += warnings.length;
          rows.push({
            sheet: sheetName,
            rowNumber: r,
            status: 'DUPLICATE',
            raw,
            errors: [
              {
                code: 'DUPLICATE_QUESTION',
                message: `Duplicate of question at ${orig.sheet} row ${orig.row}.`,
              },
            ],
            warnings,
            contentHash,
            duplicateOf: orig,
          });
          continue;
        }

        if (contentHash) {
          seenHashes.set(contentHash, { sheet: sheetName, row: r });
        }

        const normalized: NormalizedQuestionPayload = {
          type: 'MCQ_SINGLE',
          title: title || prompt.slice(0, 60),
          prompt,
          options: nonEmptyOptions,
          answerKey: parsedCorrectIndices,
          marks: score,
          negativeMarks,
          difficulty,
          tags,
          courseOutcome,
          bloomLevel,
          topic,
          topicCategory,
        };

        valid++;
        sheetValid++;
        totalMarks += score;
        warningCount += warnings.length;

        const diffKey = difficulty || 'Unspecified';
        difficultyDistribution[diffKey] = (difficultyDistribution[diffKey] || 0) + 1;

        const topicKey = topicCategory || 'Uncategorized';
        topicDistribution[topicKey] = (topicDistribution[topicKey] || 0) + 1;

        typeDistribution[normalized.type] = (typeDistribution[normalized.type] || 0) + 1;

        rows.push({
          sheet: sheetName,
          rowNumber: r,
          status: 'VALID',
          raw,
          normalized,
          errors: [],
          warnings,
          contentHash,
        });
      }

      sheets.push({
        name: sheetName,
        status: 'PARSED',
        headerRowNumber,
        totalRows: sheetTotal,
        validRows: sheetValid,
        invalidRows: sheetInvalid,
        duplicateRows: sheetDuplicate,
        blankRows: sheetBlank,
      });
    }

    return {
      headers: orderedHeaders,
      sheets,
      rows,
      summary: {
        totalRecords,
        valid,
        invalid,
        duplicate,
        blankRows,
        totalMarks: Math.round(totalMarks * 100) / 100,
        difficultyDistribution,
        topicDistribution,
        typeDistribution,
        warningCount,
      },
    };
  }

  private detectHeaderRow(worksheet: ExcelJS.Worksheet): {
    headerRowNumber: number;
    colByNormName: Map<string, number>;
    colEntries: { colNumber: number; originalName: string; normName: string }[];
  } | null {
    const maxScan = Math.min(10, worksheet.rowCount || 0);
    for (let r = 1; r <= maxScan; r++) {
      const row = worksheet.getRow(r);
      const colByNormName = new Map<string, number>();
      const colEntries: { colNumber: number; originalName: string; normName: string }[] = [];

      row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
        const text = cellToString(cell.value);
        if (!text) return;
        const norm = normalizeHeader(text);
        if (!colByNormName.has(norm)) {
          colByNormName.set(norm, colNumber);
          colEntries.push({ colNumber, originalName: text, normName: norm });
        }
      });

      const hasAllRequired = REQUIRED_HEADERS.every((req) => colByNormName.has(req));
      if (hasAllRequired) {
        return { headerRowNumber: r, colByNormName, colEntries };
      }
    }
    return null;
  }
}
