import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { ParticipationService } from './participation.service';
import { TeamsModule } from '../teams/teams.module';
import { ProfilePhotosController } from './profile-photos.controller';
import { ProfilePhotosService } from './profile-photos.service';
import { ProfilePhotoStorage } from './profile-photo-storage';

@Module({
  imports: [AuthModule, DatabaseModule, TeamsModule],
  controllers: [UsersController, ProfilePhotosController],
  providers: [UsersService, ParticipationService, ProfilePhotosService, ProfilePhotoStorage],
})
export class UsersModule {}
