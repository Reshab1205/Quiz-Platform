import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsMongoId,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PaginationDto } from '../common/pagination.dto';

export class EmailPreviewDto {
  @IsString()
  emails: string;

  @IsOptional()
  @IsMongoId()
  groupId?: string;
}

export class ListGroupsDto extends PaginationDto {
  @IsOptional()
  @IsString()
  search?: string;
}

export class CreateGroupDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsString()
  emails?: string;
}

export class UpdateGroupDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class AddGroupMembersDto {
  @IsString()
  @MinLength(1)
  emails: string;
}

export class RemoveGroupMembersDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsMongoId({ each: true })
  memberIds: string[];
}

export class ListMembersDto extends PaginationDto {
  @IsOptional()
  @IsString()
  search?: string;
}
