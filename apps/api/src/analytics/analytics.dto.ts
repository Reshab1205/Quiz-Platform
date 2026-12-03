import { IsIn, IsMongoId, IsOptional, IsString } from 'class-validator';
import { PaginationDto } from '../common/pagination.dto';

export class QuizReportsQueryDto extends PaginationDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsIn(['completed', 'in_progress', 'not_attempted', 'revoked'])
  status?: 'completed' | 'in_progress' | 'not_attempted' | 'revoked';

  @IsOptional()
  @IsMongoId()
  groupId?: string;

  @IsOptional()
  @IsIn(['score', '-score', 'email', '-email', 'submittedAt', '-submittedAt'])
  sort?: 'score' | '-score' | 'email' | '-email' | 'submittedAt' | '-submittedAt';
}
