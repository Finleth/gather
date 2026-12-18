import { ForbiddenException, HttpException, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request, Response } from 'express';
import { webOrigin } from './config';

@Injectable()
export class RequestGuard implements CanActivate {
  private attempts = new Map<string, number>();
  private windowEnd = 0;

  canActivate(context: ExecutionContext) {
    const http = context.switchToHttp();
    http.getResponse<Response>().set('Cache-Control', 'private, no-store');
    const req = http.getRequest<Request>();
    if (req.method === 'GET') return true;
    if (req.get('Origin') !== webOrigin() || req.get('X-Gather-Request') !== '1') {
      throw new ForbiddenException();
    }
    if (Date.now() >= this.windowEnd) {
      this.attempts.clear();
      this.windowEnd = Date.now() + 60000;
    }
    const key = req.ip + ':' + req.route.path;
    const count = (this.attempts.get(key) ?? 0) + 1;
    this.attempts.set(key, count);
    if (count > 20) throw new HttpException('Please try again later.', 429);
    return true;
  }
}
