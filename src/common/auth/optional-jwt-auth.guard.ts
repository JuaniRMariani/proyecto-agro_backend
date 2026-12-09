import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/** Like AuthGuard('jwt') but lets the request through unauthenticated. */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  handleRequest<T>(_error: unknown, user: T | false): T | null {
    return user || null;
  }
}
