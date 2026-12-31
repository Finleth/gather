import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { PushController } from './push.controller';
import { PushService } from './push.service';
import { ServingRemindersController } from './serving-reminders.controller';
import { ServingRemindersService } from './serving-reminders.service';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [NotificationsController, PushController, ServingRemindersController],
  providers: [NotificationsService, PushService, ServingRemindersService],
  exports: [NotificationsService, PushService],
})
export class NotificationsModule {}
