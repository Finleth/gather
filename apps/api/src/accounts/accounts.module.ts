import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { MailModule } from '../mail/mail.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AccountsController } from './accounts.controller';
import { GoogleController } from './google.controller';
import { GoogleAccountsService } from './google-accounts.service';
import { OnboardingService } from './onboarding.service';

@Module({
  imports: [DatabaseModule, AuthModule, MailModule, NotificationsModule],
  controllers: [AccountsController, GoogleController],
  providers: [OnboardingService, GoogleAccountsService],
})
export class AccountsModule {}
