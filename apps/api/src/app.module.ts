import { PasswordService } from './accounts/passwords';
import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AccountsController } from './accounts/accounts.controller';
import { AccountMail, DeliveryService } from './accounts/mail';
import { OnboardingService } from './accounts/onboarding';
import { SessionService } from './accounts/session';
import { DatabaseService } from './database/database.service';

@Module({
  controllers: [AppController, AccountsController],
  providers: [PasswordService, AppService, DatabaseService, SessionService, AccountMail, DeliveryService, OnboardingService],
})
export class AppModule {}
