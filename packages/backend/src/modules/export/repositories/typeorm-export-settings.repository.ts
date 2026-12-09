import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ExportSettings } from '../../../entities/export-settings.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IExportSettingsRepository } from './export-settings.repository.interface';

@Injectable()
export class TypeOrmExportSettingsRepository
  extends TypeOrmBaseRepository<ExportSettings>
  implements IExportSettingsRepository
{
  constructor(
    @InjectRepository(ExportSettings)
    repo: Repository<ExportSettings>,
  ) {
    super(repo);
  }
}
