import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AccountMail } from './account-mail';
import { DeliveryService } from './delivery.service';

@Module({
  imports: [DatabaseModule],
  providers: [AccountMail, DeliveryService],
  exports: [DeliveryService],
})
export class MailModule {}
