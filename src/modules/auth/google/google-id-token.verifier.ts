import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client, type TokenPayload } from 'google-auth-library';

/** What we keep from a verified Google ID token. */
export interface GoogleIdentity {
  /** Stable Google account id (`sub`); never changes, unlike the email. */
  sub: string;
  /** Lower-cased email, verified by Google. */
  email: string;
  fullName: string;
}

/**
 * Verifies Google ID tokens (from Google Identity Services on the web and
 * Credential Manager on Android). Both are issued for the web OAuth client,
 * so `GOOGLE_CLIENT_ID` holds that id (comma-separated if there are more).
 */
@Injectable()
export class GoogleIdTokenVerifier {
  private readonly client = new OAuth2Client();
  private readonly audiences: string[];

  constructor(configService: ConfigService) {
    this.audiences = (configService.get<string>('GOOGLE_CLIENT_ID') ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
  }

  async verify(idToken: string): Promise<GoogleIdentity> {
    if (this.audiences.length === 0) {
      throw new ServiceUnavailableException(
        'El inicio de sesión con Google no está disponible',
      );
    }
    let payload: TokenPayload | undefined;
    try {
      // Checks signature (Google's public keys), issuer, expiry and audience.
      const ticket = await this.client.verifyIdToken({
        idToken,
        audience: this.audiences,
      });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException(
        'No se pudo verificar la cuenta de Google',
      );
    }
    const email = payload?.email?.trim().toLowerCase();
    if (!payload?.sub || !email || payload.email_verified !== true) {
      throw new UnauthorizedException(
        'La cuenta de Google no tiene un email verificado',
      );
    }
    const fullName = payload.name?.trim() || email.split('@')[0];
    return { sub: payload.sub, email, fullName: fullName.slice(0, 100) };
  }
}
