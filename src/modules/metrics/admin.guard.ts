import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { AuthenticatedRequest } from '../../common/auth/authenticated-request.interface';
import { readIsAdmin } from '../user/admin-flag';

/** Use after AuthGuard('jwt'). Reads the flag on every request. */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly dataSource: DataSource) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!(await readIsAdmin(this.dataSource.manager, user.userId))) {
      throw new ForbiddenException('No tenés acceso a esta sección');
    }
    return true;
  }
}
