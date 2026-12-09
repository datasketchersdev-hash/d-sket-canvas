import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isUUID } from 'class-validator';
import type { Request } from 'express';
import type { User } from '../../entities/user.entity';

/**
 * A trusted operator can allowlist authenticated account UUIDs in ADMIN_USER_IDS.
 * The allowlist is empty by default and never derives privileges from profile fields.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  private readonly adminUserIds: Set<string>;

  constructor(configService: ConfigService) {
    const raw = configService.get<string>('ADMIN_USER_IDS', '');
    this.adminUserIds = new Set(
      raw
        .split(',')
        .map(id => id.trim().toLowerCase())
        .filter(id => isUUID(id)),
    );
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request & { user?: User }>();
    const userId = request.user?.id;
    if (!userId || !this.adminUserIds.has(userId.toLowerCase())) {
      throw new ForbiddenException('Admin access required');
    }

    return true;
  }
}
