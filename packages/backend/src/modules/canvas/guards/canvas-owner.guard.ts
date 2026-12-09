import {
  Injectable,
  CanActivate,
  ExecutionContext,
  NotFoundException,
  ForbiddenException,
  Inject,
} from '@nestjs/common';
import { Canvas, CanvasStatus } from '../../../entities/canvas.entity';
import { User } from '../../../entities/user.entity';
import { CANVAS_REPOSITORY, ICanvasRepository } from '../repositories';

/**
 * Canvas Owner Guard
 *
 * This guard verifies that the authenticated user owns the canvas
 * specified in the request params (by :id).
 *
 * It also:
 * - Checks if the canvas exists
 * - Checks if the canvas is not deleted (unless accessing as owner)
 * - Attaches the canvas to the request for later use
 *
 * @example
 * ```typescript
 * @UseGuards(CanvasOwnerGuard)
 * @Patch(':id')
 * async updateCanvas(@Param('id') id: string) {
 *   // Only owner can access this endpoint
 * }
 * ```
 */
@Injectable()
export class CanvasOwnerGuard implements CanActivate {
  constructor(
    @Inject(CANVAS_REPOSITORY)
    private readonly canvasRepository: ICanvasRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user as User;
    const canvasId = request.params.id;

    if (!user) {
      throw new ForbiddenException('User not authenticated');
    }

    if (!canvasId) {
      throw new NotFoundException('Canvas ID is required');
    }

    // Find the canvas
    const canvas = await this.canvasRepository.findOne({
      where: { id: canvasId },
      select: { id: true, ownerId: true, status: true, name: true },
    });

    if (!canvas) {
      throw new NotFoundException(`Canvas with ID "${canvasId}" not found`);
    }

    // Check if user is the owner
    if (canvas.ownerId !== user.id) {
      throw new ForbiddenException('You do not have permission to access this canvas');
    }

    // Attach canvas to request for later use (optional optimization)
    request.canvas = canvas;

    return true;
  }
}

/**
 * Canvas Access Guard
 *
 * This guard allows access to a canvas if:
 * - User is the owner, OR
 * - Canvas is public
 *
 * Does not allow access to deleted canvases unless user is owner.
 */
@Injectable()
export class CanvasAccessGuard implements CanActivate {
  constructor(
    @Inject(CANVAS_REPOSITORY)
    private readonly canvasRepository: ICanvasRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user as User | undefined;
    const canvasId = request.params.id;

    if (!canvasId) {
      throw new NotFoundException('Canvas ID is required');
    }

    // Find the canvas with owner info
    const canvas = await this.canvasRepository.findOne({
      where: { id: canvasId },
      select: { id: true, ownerId: true, status: true, isPublic: true, name: true },
    });

    if (!canvas) {
      throw new NotFoundException(`Canvas with ID "${canvasId}" not found`);
    }

    const isOwner = user && canvas.ownerId === user.id;

    // Check if canvas is deleted
    if (canvas.status === CanvasStatus.DELETED && !isOwner) {
      throw new NotFoundException(`Canvas with ID "${canvasId}" not found`);
    }

    // Allow access if owner or public
    if (isOwner || canvas.isPublic) {
      request.canvas = canvas;
      request.isCanvasOwner = isOwner;
      return true;
    }

    throw new ForbiddenException('You do not have permission to access this canvas');
  }
}
