import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Canvas } from '../../../entities/canvas.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IInvitationCanvasRepository } from './invitation-canvas.repository.interface';

@Injectable()
export class TypeOrmInvitationCanvasRepository
  extends TypeOrmBaseRepository<Canvas>
  implements IInvitationCanvasRepository
{
  constructor(
    @InjectRepository(Canvas)
    repo: Repository<Canvas>,
  ) {
    super(repo);
  }
}
