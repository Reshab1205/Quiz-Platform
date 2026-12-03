import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request, Response } from 'express';
import { Types } from 'mongoose';
import * as multer from 'multer';
import { TeacherAuthGuard } from '../auth/teacher-auth.guard';
import { AuthenticatedTeacher, CurrentTeacher } from '../auth/teacher.decorator';
import { ParseObjectIdPipe } from '../common/parse-objectid.pipe';
import { ConfirmImportDto, ListImportRowsDto } from './excel-import.dto';
import { ExcelImportService } from './excel-import.service';

@Controller('imports')
@UseGuards(TeacherAuthGuard)
export class ExcelImportController {
  constructor(private readonly importService: ExcelImportService) {}

  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: multer.memoryStorage(),
      limits: { fileSize: 15 * 1024 * 1024 },
    }),
  )
  async upload(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: Request,
  ) {
    return this.importService.uploadAndAnalyze(teacher.id, file, req.ip || '');
  }

  @Get(':id')
  async getOne(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
  ) {
    return this.importService.getImport(teacher.id, id);
  }

  @Get(':id/rows')
  async getRows(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Query() query: ListImportRowsDto,
  ) {
    return this.importService.getRows(
      teacher.id,
      id,
      query.status,
      query.page,
      query.limit,
    );
  }

  @Get(':id/report')
  async downloadReport(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.importService.generateReportWorkbook(
      teacher.id,
      id,
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(filename)}"`,
    );
    res.send(buffer);
  }

  @Get(':id/original')
  async downloadOriginal(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.importService.getOriginalFile(
      teacher.id,
      id,
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(filename)}"`,
    );
    res.send(buffer);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  async confirm(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Body() dto: ConfirmImportDto,
    @Req() req: Request,
  ) {
    return this.importService.confirmImport(teacher.id, id, dto.title, req.ip || '');
  }
}
