import { AppService } from './app.service';

describe('AppService', () => {
  let service: AppService;
  beforeEach(() => { service = new AppService(); });

  it('returns a healthy API status', () => {
    expect(service.getHealth()).toEqual({ status: 'ok', service: 'api' });
  });
});
