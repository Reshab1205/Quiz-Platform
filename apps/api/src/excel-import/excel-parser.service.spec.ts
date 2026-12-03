import * as fs from 'fs';
import * as path from 'path';
import * as ExcelJS from 'exceljs';
import { ExcelParserService, RowLimitExceededError } from './excel-parser.service';

describe('ExcelParserService', () => {
  let parser: ExcelParserService;

  beforeEach(() => {
    parser = new ExcelParserService();
  });

  it('parses the real attached 150-question fixture accurately', async () => {
    const fixturePath = path.resolve(
      __dirname,
      '../../test/fixtures/CSE_SET_1_150Q_Networking_APIs_OS.xlsx',
    );
    const buffer = fs.readFileSync(fixturePath);
    const result = await parser.parse(buffer);

    expect(result.sheets).toHaveLength(1);
    expect(result.sheets[0].name).toBe('Questions');
    expect(result.sheets[0].status).toBe('PARSED');

    expect(result.summary.totalRecords).toBe(150);
    expect(result.summary.valid).toBe(150);
    expect(result.summary.invalid).toBe(0);
    expect(result.summary.duplicate).toBe(0);
    expect(result.summary.blankRows).toBe(0);
    expect(result.summary.totalMarks).toBe(200);

    expect(result.summary.difficultyDistribution).toEqual({
      Easy: 68,
      Medium: 54,
      Hard: 28,
    });
    expect(Object.keys(result.summary.topicDistribution)).toHaveLength(10);
    expect(result.summary.typeDistribution).toEqual({ MCQ_SINGLE: 150 });
  });

  async function buildWorkbookBuffer(
    buildFn: (wb: ExcelJS.Workbook) => void,
  ): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    buildFn(wb);
    const arrayBuffer = await wb.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer);
  }

  const STD_HEADERS = [
    'Title',
    'Level of Difficulty',
    'Score',
    'Negative Score',
    'Question Description',
    'Answer Choice 1',
    'Answer Choice 2',
    'Answer Choice 3',
    'Answer Choice 4',
    'Correct Answer Choice',
    'Tags',
    'Course Outcomes (COs)',
    "Bloom's Taxonomy",
    'Topic',
  ];

  it('reports sheets missing required columns as SKIPPED_NO_HEADER alongside valid sheets', async () => {
    const buffer = await buildWorkbookBuffer((wb) => {
      const s1 = wb.addWorksheet('SheetA');
      s1.addRow(STD_HEADERS);
      s1.addRow(['Q1', 'Easy', 2, 0, 'What is HTTP?', 'Protocol', 'DB', 'OS', 'CPU', 1, 'Net', 'CO1', 'Remember', 'Networking - HTTP']);

      const notes = wb.addWorksheet('Notes');
      notes.addRow(['Just a note', 'Nothing here']);

      const s2 = wb.addWorksheet('SheetB');
      s2.addRow(STD_HEADERS);
      s2.addRow(['Q2', 'Medium', 1, 0, 'What is TCP?', 'Transport', 'App', 'Link', 'Phy', 1, 'Net', 'CO2', 'Understand', 'Networking - TCP']);
    });

    const res = await parser.parse(buffer);
    expect(res.sheets).toHaveLength(3);
    expect(res.sheets.find((s) => s.name === 'Notes')?.status).toBe('SKIPPED_NO_HEADER');
    expect(res.summary.valid).toBe(2);
    expect(res.summary.totalMarks).toBe(3);
  });

  it('catches invalid rows: bad score, negative > score, invalid answer, option gap, duplicate options, bad difficulty, in-file duplicate', async () => {
    const buffer = await buildWorkbookBuffer((wb) => {
      const s = wb.addWorksheet('Questions');
      s.addRow(STD_HEADERS);
      // 1: valid
      s.addRow(['Q1', 'Easy', 2, 0.5, 'Valid Q', 'Opt A', 'Opt B', 'Opt C', 'Opt D', 2, 'T1', 'CO1', 'Apply', 'APIs - REST']);
      // 2: invalid answer index 5 & bad difficulty
      s.addRow(['Q2', 'Extreme', 1, 0, 'Bad Answer', 'A', 'B', '', '', 5, '', '', '', '']);
      // 3: score 0 & negative > score
      s.addRow(['Q3', 'Hard', 0, 1, 'Bad Score', 'A', 'B', '', '', 1, '', '', '', '']);
      // 4: option gap (choice 3 empty, choice 4 filled)
      s.addRow(['Q4', 'Easy', 1, 0, 'Gap Q', 'A', 'B', '', 'D', 1, '', '', '', '']);
      // 5: duplicate options
      s.addRow(['Q5', 'Easy', 1, 0, 'Dup Opts', 'Same', 'same', '', '', 1, '', '', '', '']);
      // 6: in-file duplicate of Q1
      s.addRow(['Q1 copy', 'Easy', 2, 0.5, '  valid   q ', 'Opt B', 'Opt A', 'Opt D', 'Opt C', 1, '', '', '', '']);
      // 7: MCQ_MULTIPLE comma list -> unsupported type
      s.addRow(['Q7', 'Easy', 1, 0, 'Multi Q', 'A', 'B', 'C', 'D', '1,3', '', '', '', '']);
    });

    const res = await parser.parse(buffer);
    expect(res.summary.valid).toBe(1);
    expect(res.summary.duplicate).toBe(1);
    expect(res.summary.invalid).toBe(5);
    expect(res.rows[1].errors.map((e) => e.code)).toEqual(
      expect.arrayContaining(['INVALID_CORRECT_ANSWER', 'INVALID_DIFFICULTY']),
    );
    expect(res.rows[2].errors.map((e) => e.code)).toEqual(
      expect.arrayContaining(['INVALID_SCORE', 'INVALID_NEGATIVE_SCORE']),
    );
    expect(res.rows[3].errors.map((e) => e.code)).toContain('OPTION_GAP');
    expect(res.rows[4].errors.map((e) => e.code)).toContain('DUPLICATE_OPTIONS');
    expect(res.rows[5].status).toBe('DUPLICATE');
    expect(res.rows[5].duplicateOf).toEqual({ sheet: 'Questions', row: 2 });
    expect(res.rows[6].errors.map((e) => e.code)).toContain('UNSUPPORTED_QUESTION_TYPE');
  });

  it('parses a 5,000-row workbook and rejects 5,001 rows with RowLimitExceededError', async () => {
    const okBuffer = await buildWorkbookBuffer((wb) => {
      const s = wb.addWorksheet('Questions');
      s.addRow(STD_HEADERS);
      for (let i = 1; i <= 5000; i++) {
        s.addRow([`Q${i}`, 'Easy', 1, 0, `Question number ${i}?`, 'A', 'B', 'C', 'D', 1, '', '', '', '']);
      }
    });

    const res = await parser.parse(okBuffer, 5000);
    expect(res.summary.valid).toBe(5000);

    const overBuffer = await buildWorkbookBuffer((wb) => {
      const s = wb.addWorksheet('Questions');
      s.addRow(STD_HEADERS);
      for (let i = 1; i <= 5001; i++) {
        s.addRow([`Q${i}`, 'Easy', 1, 0, `Question number ${i}?`, 'A', 'B', 'C', 'D', 1, '', '', '', '']);
      }
    });

    await expect(parser.parse(overBuffer, 5000)).rejects.toThrow(RowLimitExceededError);
  }, 30000);
});
