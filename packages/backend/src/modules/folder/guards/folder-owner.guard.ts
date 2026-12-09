import {
  Injectable,
  CanActivate,
  ExecutionContext,
  NotFoundException,
  ForbiddenException,
  Inject,
} from '@nestjs/common';
import { User } from '../../../entities/user.entity';
import { FOLDER_REPOSITORY, IFolderRepository } from '../repositories';

/**
 * Folder Owner Guard
 *
 * Verifies that the authenticated user owns the folder specified in the
 * request params (by :id) or that the folder belongs to a workspace
 * where the user is a member.
 *
 * Since folders are scoped to workspaces (not individual users), this
 * guard checks workspace membership via the existing PermissionGuard
 * pattern used on workspace-scoped routes. For folder-specific routes
 * (/folders/:id), it verifies the folder exists and then checks that
 * the requesting user belongs to the same workspace as the folder.
 *
 * @example
 * ```typescript
 * @UseGuards(JwtAuthGuard, FolderOwnerGuard)
 * @Patch('folders/:id')
 * async updateFolder() { ... }
 * ```
 */
@Injectable()
export class FolderOwnerGuard implements CanActivate {
  constructor(
    @Inject(FOLDER_REPOSITORY)
    private readonly folderRepository: IFolderRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user as User;
    const folderId = request.params.id;

    if (!user) {
      throw new ForbiddenException('User not authenticated');
    }

    if (!folderId) {
      throw new NotFoundException('Folder ID is required');
    }

    // Fetch folder with workspace membership check in a single query
    const folder = await this.folderRepository.findWithWorkspaceId(folderId);

    if (!folder) {
      throw new NotFoundException(`Folder with ID "${folderId}" not found`);
    }

    // Verify the user is a member of the workspace that owns this folder
    const isMember = await this.folderRepository.isWorkspaceMember(folder.workspaceId, user.id);

    if (!isMember) {
      throw new ForbiddenException('You do not have permission to access this folder');
    }

    // Attach folder to request for downstream use
    request.folder = folder;

    return true;
  }
}
