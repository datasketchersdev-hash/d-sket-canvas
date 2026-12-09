import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DeepPartial, Repository } from 'typeorm';
import { Canvas } from '../../../entities/canvas.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IOnboardingCanvasRepository } from './onboarding-canvas.repository.interface';

@Injectable()
export class TypeOrmOnboardingCanvasRepository
  extends TypeOrmBaseRepository<Canvas>
  implements IOnboardingCanvasRepository
{
  constructor(
    @InjectRepository(Canvas)
    repo: Repository<Canvas>,
  ) {
    super(repo);
  }

  save(entity: Canvas): Promise<Canvas> {
    return this.repo.save(entity);
  }

  build(data: DeepPartial<Canvas>): Canvas {
    return this.repo.create(data);
  }
}
