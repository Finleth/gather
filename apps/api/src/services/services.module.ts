import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { ServicesController } from './services.controller';
import { ServicesService } from './services.service';

@Module({ imports: [AuthModule, DatabaseModule], controllers: [ServicesController], providers: [ServicesService], exports: [ServicesService] })
export class ServicesModule {}
