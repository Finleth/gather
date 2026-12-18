import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { MailModule } from '../mail/mail.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SessionService } from './session.service';
import { GoogleOAuth } from './google-oauth';
import { PasswordService } from './password.service';

@Module({
  imports: [DatabaseModule, MailModule],
  controllers: [AuthController],
  providers: [AuthService, SessionService, PasswordService, GoogleOAuth],
  exports: [SessionService, PasswordService, GoogleOAuth],
})
export class AuthModule {}
