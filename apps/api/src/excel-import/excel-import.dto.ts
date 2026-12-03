import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { PaginationDto } from '../common/pagination.dto';

export class ListImportRowsDto extends PaginationDto {
  @IsOptional()
  @IsIn(['VALID', 'INVALID', 'DUPLICATE', 'WARNINGS'])
  status?: 'VALID' | 'INVALID' | 'DUPLICATE' | 'WARNINGS';
}

export class ConfirmImportDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title?: string;
}
