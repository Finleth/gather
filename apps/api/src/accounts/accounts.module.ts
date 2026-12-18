import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { MailModule } from '../mail/mail.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AccountsController } from './accounts.controller';
import { OnboardingService } from './onboarding.service';

@Module({
  imports: [DatabaseModule, AuthModule, MailModule, NotificationsModule],
  controllers: [AccountsController],
  providers: [OnboardingService],
})
export class AccountsModule {}
