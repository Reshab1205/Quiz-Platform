import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsInt,
  IsMongoId,
  IsOptional,
  Min,
  ValidateNested,
} from 'class-validator';

export class RequestQuizAccessDto {
  @IsEmail()
  email: string;
}

export class AnswerItemDto {
  @IsMongoId()
  questionId: string;

  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  selectedOptions: number[];

  @IsBoolean()
  markedForReview: boolean;

  @IsBoolean()
  visited: boolean;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  clientSeq: number;
}

export class SaveAnswersDto {
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => AnswerItemDto)
  answers: AnswerItemDto[];
}

export class SubmitAttemptDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => AnswerItemDto)
  answers?: AnswerItemDto[];
}
