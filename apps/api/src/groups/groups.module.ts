import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Group,
  GroupMember,
  GroupMemberSchema,
  GroupSchema,
} from '../schemas/group.schema';
import { Student, StudentSchema } from '../schemas/student.schema';
import { GroupsController } from './groups.controller';
import { GroupsService } from './groups.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Group.name, schema: GroupSchema },
      { name: GroupMember.name, schema: GroupMemberSchema },
      { name: Student.name, schema: StudentSchema },
    ]),
  ],
  controllers: [GroupsController],
  providers: [GroupsService],
  exports: [MongooseModule],
})
export class GroupsModule {}
