import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { AuthenticatedRequest } from '../../common/auth/authenticated-request.interface';
import { User } from '../user/user.entity';

/** Use after AuthGuard('jwt'). Reads the flag on every request. */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly dataSource: DataSource) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const isAdmin = await this.dataSource.manager.exists(User, {
      where: { id: user.userId, isAdmin: true },
    });
    if (!isAdmin) {
      throw new ForbiddenException('No tenés acceso a esta sección');
    }
    return true;
  }
}
