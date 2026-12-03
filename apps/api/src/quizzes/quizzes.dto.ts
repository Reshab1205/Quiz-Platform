import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PaginationDto } from '../common/pagination.dto';

export class ListQuizzesDto extends PaginationDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsIn(['draft', 'scheduled', 'live', 'completed', 'archived'])
  state?: 'draft' | 'scheduled' | 'live' | 'completed' | 'archived';
}

export class UpdateQuizDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  instructions?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  subject?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  topic?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  difficulty?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(600)
  durationMinutes?: number;

  @IsOptional()
  @IsDateString()
  startAt?: string;

  @IsOptional()
  @IsDateString()
  endAt?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  maxAttempts?: number;

  @IsOptional()
  @IsBoolean()
  negativeMarking?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  passPercentage?: number;

  @IsOptional()
  @IsIn(['IMMEDIATE', 'AFTER_QUIZ_ENDS', 'MANUAL_RELEASE', 'HIDDEN'])
  resultVisibility?: 'IMMEDIATE' | 'AFTER_QUIZ_ENDS' | 'MANUAL_RELEASE' | 'HIDDEN';

  @IsOptional()
  @IsBoolean()
  showCorrectAnswers?: boolean;
}

class EditOptionDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  index: number;

  @IsString()
  @MinLength(1)
  text: string;
}

export class UpdateQuestionDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  prompt?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => EditOptionDto)
  options?: EditOptionDto[];

  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  answerKey?: number[];

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  marks?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  negativeMarks?: number;

  @IsOptional()
  @IsIn(['Easy', 'Medium', 'Hard'])
  difficulty?: 'Easy' | 'Medium' | 'Hard';

  @IsOptional()
  @IsString()
  topic?: string;
}
