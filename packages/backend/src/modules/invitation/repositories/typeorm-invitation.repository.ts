import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DeepPartial, Repository } from 'typeorm';
import { Invitation } from '../../../entities/invitation.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IInvitationRepository } from './invitation.repository.interface';

@Injectable()
export class TypeOrmInvitationRepository
  extends TypeOrmBaseRepository<Invitation>
  implements IInvitationRepository
{
  constructor(
    @InjectRepository(Invitation)
    repo: Repository<Invitation>,
  ) {
    super(repo);
  }

  save(entity: Invitation): Promise<Invitation> {
    return this.repo.save(entity);
  }

  build(data: DeepPartial<Invitation>): Invitation {
    return this.repo.create(data);
  }

  async remove(entity: Invitation): Promise<void> {
    await this.repo.remove(entity);
  }

  async findPendingForEmail(email: string): Promise<Invitation[]> {
    return this.repo
      .createQueryBuilder('invitation')
      .leftJoinAndSelect('invitation.workspace', 'workspace')
      .leftJoinAndSelect('invitation.team', 'team')
      .leftJoinAndSelect('invitation.canvas', 'canvas')
      .leftJoinAndSelect('invitation.inviter', 'inviter')
      .where('invitation.email = :email', { email: email.toLowerCase() })
      .andWhere('invitation.acceptedAt IS NULL')
      .orderBy('invitation.createdAt', 'DESC')
      .getMany();
  }
}
