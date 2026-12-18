import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { createHash, createPublicKey, type JsonWebKey } from 'node:crypto';
import { decode, sign, verify } from 'jsonwebtoken';
import { parse } from 'cookie';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { secretToken } from './tokens';
import { webOrigin } from './config';

export type GoogleIdentity = {
  sub: string; email: string; firstName: string; lastName: string; emailVerified: boolean;
};
type SessionOwner = { userId: string; sessionId: string };
export type GoogleIntent =
  | { intent: 'login' }
  | { intent: 'signup'; inviteToken: string }
  | (SessionOwner & { intent: 'link'; passwordDigest: string })
  | (SessionOwner & { intent: 'password' });
export type GoogleFlow = GoogleIntent & { state: string; nonce: string; verifier: string };
export type GoogleSignup = { inviteToken: string; identity: GoogleIdentity };
export type GooglePasswordProof = SessionOwner & { sub: string };

const lifetime = 600000;
const flowCookie = 'gather_google_flow';
const signupCookie = 'gather_google_signup';
const passwordCookie = 'gather_google_password';
const profileName = z.string().trim().min(1).max(100);
const emailAddress = z.string().max(254).email();

@Injectable()
export class GoogleOAuth {
  private readonly secret = process.env.AUTH_SECRET || secretToken();
  private readonly clientId = process.env.GOOGLE_CLIENT_ID;
  private readonly clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  private get redirectUri() { return `${webOrigin()}/api/auth/google/callback`; }
  private get options() {
    return { httpOnly: true, sameSite: 'lax' as const, secure: webOrigin().startsWith('https://'), path: '/api' };
  }

  private configured() {
    if (!this.clientId || !this.clientSecret) throw new ServiceUnavailableException('Google sign-in is unavailable');
    return { clientId: this.clientId, clientSecret: this.clientSecret };
  }

  private write(res: Response, name: string, payload: object) {
    const value = sign(payload, this.secret, { algorithm: 'HS256', issuer: 'gather-google', audience: name, expiresIn: '10m' });
    res.cookie(name, value, { ...this.options, maxAge: lifetime });
  }

  private read<T>(req: Request, name: string): T | null {
    try {
      const value = parse(req.headers.cookie ?? '')[name];
      return verify(value ?? '', this.secret, { algorithms: ['HS256'], issuer: 'gather-google', audience: name }) as T;
    } catch {
      return null;
    }
  }

  start(res: Response, intent: GoogleIntent) {
    const { clientId } = this.configured();
    const state = secretToken();
    const nonce = secretToken();
    const verifier = secretToken();
    this.clearSignup(res);
    this.clearPassword(res);
    this.write(res, flowCookie, { ...intent, state, nonce, verifier });
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: clientId, redirect_uri: this.redirectUri, response_type: 'code', scope: 'openid email profile',
      state, nonce, prompt: 'select_account', code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    }).toString();
    return url.href;
  }

  readFlow(req: Request) { return this.read<GoogleFlow>(req, flowCookie); }
  clearFlow(res: Response) { res.clearCookie(flowCookie, this.options); }
  writeSignup(res: Response, signup: GoogleSignup) { this.write(res, signupCookie, signup); }
  readSignup(req: Request) { return this.read<GoogleSignup>(req, signupCookie); }
  clearSignup(res: Response) { res.clearCookie(signupCookie, this.options); }
  writePassword(res: Response, proof: GooglePasswordProof) { this.write(res, passwordCookie, proof); }
  readPassword(req: Request) { return this.read<GooglePasswordProof>(req, passwordCookie); }
  clearPassword(res: Response) { res.clearCookie(passwordCookie, this.options); }

  async exchange(code: string, verifier: string, nonce: string): Promise<GoogleIdentity> {
    const { clientId, clientSecret } = this.configured();
    const invalid = new UnauthorizedException('Invalid Google credentials');
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', signal: AbortSignal.timeout(10000), redirect: 'error',
      body: new URLSearchParams({ code, code_verifier: verifier, client_id: clientId, client_secret: clientSecret,
        redirect_uri: this.redirectUri, grant_type: 'authorization_code' }),
    });
    if (!response.ok) throw invalid;
    const { id_token: idToken } = await response.json();
    if (typeof idToken !== 'string') throw invalid;
    const decoded = decode(idToken, { complete: true });
    if (decoded?.header.alg !== 'RS256' || !decoded.header.kid) throw invalid;
    const keyResponse = await fetch('https://www.googleapis.com/oauth2/v3/certs', {
      signal: AbortSignal.timeout(10000), redirect: 'error',
    });
    if (!keyResponse.ok) throw invalid;
    const { keys } = await keyResponse.json() as { keys: Array<JsonWebKey & { kid: string; alg?: string; use?: string }> };
    const jwk = keys.find(key => key.kid === decoded.header.kid && key.kty === 'RSA'
      && key.alg === 'RS256' && key.use === 'sig');
    if (!jwk) throw invalid;
    const payload = verify(idToken, createPublicKey({ key: jwk, format: 'jwk' }), {
      algorithms: ['RS256'], issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: clientId, maxAge: '10m',
    });
    if (typeof payload === 'string' || typeof payload.exp !== 'number' || typeof payload.iat !== 'number'
      || payload.iat > Date.now() / 1000 + 60 || payload.nonce !== nonce || typeof payload.sub !== 'string'
      || !payload.sub || payload.sub.length > 255 || (payload.azp !== undefined && payload.azp !== clientId)
      || (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== clientId)) throw invalid;
    const email = emailAddress.safeParse(payload.email);
    if (!email.success) throw invalid;
    const firstName = profileName.safeParse(payload.given_name);
    const lastName = profileName.safeParse(payload.family_name);
    // Google is authoritative for Gmail and hosted Workspace addresses. Other addresses need Gather verification.
    const emailVerified = payload.email_verified === true && (email.data.toLowerCase().endsWith('@gmail.com')
      || (typeof payload.hd === 'string' && Boolean(payload.hd)));
    return { sub: payload.sub, email: email.data, firstName: firstName.success ? firstName.data : '',
      lastName: lastName.success ? lastName.data : '', emailVerified };
  }
}
