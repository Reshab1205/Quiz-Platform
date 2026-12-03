import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { Types } from 'mongoose';
import { TeacherAuthGuard } from '../auth/teacher-auth.guard';
import { AuthenticatedTeacher, CurrentTeacher } from '../auth/teacher.decorator';
import { ParseObjectIdPipe } from '../common/parse-objectid.pipe';
import {
  AddGroupMembersDto,
  CreateGroupDto,
  EmailPreviewDto,
  ListGroupsDto,
  ListMembersDto,
  RemoveGroupMembersDto,
  UpdateGroupDto,
} from './groups.dto';
import { GroupsService } from './groups.service';

@Controller('groups')
@UseGuards(TeacherAuthGuard)
export class GroupsController {
  constructor(private readonly groupsService: GroupsService) {}

  @Post('email-preview')
  @HttpCode(200)
  previewEmails(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Body() dto: EmailPreviewDto,
  ) {
    return this.groupsService.previewEmails(teacher.id, dto);
  }

  @Get()
  list(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Query() query: ListGroupsDto,
  ) {
    return this.groupsService.listGroups(
      teacher.id,
      query.search,
      query.page,
      query.limit,
    );
  }

  @Post()
  create(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Body() dto: CreateGroupDto,
    @Req() req: Request,
  ) {
    return this.groupsService.createGroup(teacher.id, dto, req.ip || '');
  }

  @Get(':id')
  getOne(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
  ) {
    return this.groupsService.getGroup(teacher.id, id);
  }

  @Patch(':id')
  update(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Body() dto: UpdateGroupDto,
  ) {
    return this.groupsService.updateGroup(teacher.id, id, dto);
  }

  @Delete(':id')
  remove(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Req() req: Request,
  ) {
    return this.groupsService.deleteGroup(teacher.id, id, req.ip || '');
  }

  @Get(':id/members')
  listMembers(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Query() query: ListMembersDto,
  ) {
    return this.groupsService.listMembers(
      teacher.id,
      id,
      query.search,
      query.page,
      query.limit,
    );
  }

  @Post(':id/members')
  @HttpCode(200)
  addMembers(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Body() dto: AddGroupMembersDto,
  ) {
    return this.groupsService.addMembers(teacher.id, id, dto.emails);
  }

  @Post(':id/members/remove')
  @HttpCode(200)
  removeMembers(
    @CurrentTeacher() teacher: AuthenticatedTeacher,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Body() dto: RemoveGroupMembersDto,
  ) {
    return this.groupsService.removeMembers(teacher.id, id, dto.memberIds);
  }
}
