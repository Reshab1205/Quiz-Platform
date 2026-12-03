import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsMongoId,
  IsOptional,
  IsString,
} from 'class-validator';
import { PaginationDto } from '../common/pagination.dto';

export class AssignStudentsDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsMongoId({ each: true })
  groupIds?: string[];

  @IsOptional()
  @IsString()
  emails?: string;
}

export class ListAssignmentsDto extends PaginationDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsIn(['ACTIVE', 'REVOKED'])
  status?: 'ACTIVE' | 'REVOKED';

  @IsOptional()
  @IsMongoId()
  groupId?: string;
}
