import { UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';
import { AccountsModule } from './accounts/accounts.module';
import { AccountsController } from './accounts/accounts.controller';
import { AuthModule } from './auth/auth.module';
import { AuthController } from './auth/auth.controller';
import { DatabaseService } from './database/database.service';
import { SettingsModule } from './settings/settings.module';
import { SettingsController } from './settings/settings.controller';
import { UsersModule } from './users/users.module';
import { UsersController } from './users/users.controller';
import { TeamsModule } from './teams/teams.module';
import { TeamsController } from './teams/teams.controller';

import { ServicesModule } from './services/services.module';
import { ServicesController } from './services/services.controller';
import { SchedulesModule } from './scheduling/schedules.module';
import { SchedulesController } from './scheduling/schedules.controller';

describe('API feature modules', () => {
  it.each([
    [AccountsModule, AccountsController],
    [AuthModule, AuthController],
    [SettingsModule, SettingsController],
    [UsersModule, UsersController],
    [TeamsModule, TeamsController],
    [ServicesModule, ServicesController],
    [SchedulesModule, SchedulesController],
  ] as const)('%p resolves its controller without the root module', async (feature, controller) => {
    const app = await Test.createTestingModule({ imports: [feature] })
      .overrideProvider(DatabaseService).useValue({}).compile();
    try {
      expect(app.select(feature).get(controller, { strict: true })).toBeInstanceOf(controller);
    } finally {
      await app.close();
    }
  });

  it('rejects anonymous requests before querying workspace data', async () => {
    const app = await Test.createTestingModule({ imports: [AccountsModule, SettingsModule, UsersModule, TeamsModule, ServicesModule, SchedulesModule] })
      .overrideProvider(DatabaseService).useValue({}).compile();
    const req = { headers: {} } as Request;
    try {
      await expect(app.get(UsersController).me(req)).rejects.toThrow(UnauthorizedException);
      await expect(app.get(UsersController).myParticipation(req)).rejects.toThrow(UnauthorizedException);
      await expect(app.get(SettingsController).settings(req)).rejects.toThrow(UnauthorizedException);
      await expect(app.get(AccountsController).approvals(req)).rejects.toThrow(UnauthorizedException);
      await expect(app.get(TeamsController).list(req)).rejects.toThrow(UnauthorizedException);
      await expect(app.get(ServicesController).list(req)).rejects.toThrow(UnauthorizedException);
      await expect(app.get(SchedulesController).list(req, {})).rejects.toThrow(UnauthorizedException);
    } finally {
      await app.close();
    }
  });
});
