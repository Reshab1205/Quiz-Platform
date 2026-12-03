import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  ExcelImport,
  ExcelImportRow,
  ExcelImportRowSchema,
  ExcelImportSchema,
} from '../schemas/excel-import.schema';
import { Question, QuestionSchema } from '../schemas/question.schema';
import { Quiz, QuizSchema } from '../schemas/quiz.schema';
import { ExcelImportController } from './excel-import.controller';
import { ExcelImportService } from './excel-import.service';
import { ExcelParserService } from './excel-parser.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ExcelImport.name, schema: ExcelImportSchema },
      { name: ExcelImportRow.name, schema: ExcelImportRowSchema },
      { name: Question.name, schema: QuestionSchema },
      { name: Quiz.name, schema: QuizSchema },
    ]),
  ],
  controllers: [ExcelImportController],
  providers: [ExcelParserService, ExcelImportService],
  exports: [ExcelParserService],
})
export class ExcelImportModule {}
