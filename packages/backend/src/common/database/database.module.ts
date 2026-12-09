import { Global, Module } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TypeOrmTransactionManager } from './typeorm/typeorm-transaction.manager';
import { TRANSACTION_MANAGER } from './tokens';

/**
 * DatabaseModule — global module that provides the transaction manager.
 *
 * Import once in AppModule (or CoreModule). The TRANSACTION_MANAGER token
 * is then available for injection across the entire application without
 * re-importing DatabaseModule in every feature module.
 *
 * Feature-specific repositories (e.g. TypeOrmCanvasRepository) are
 * registered in their own module's providers array, NOT here.
 *
 * Usage in a service:
 * ```typescript
 * @Injectable()
 * export class CanvasService {
 *   constructor(
 *     @Inject(TRANSACTION_MANAGER)
 *     private readonly txManager: ITransactionManager,
 *   ) {}
 * }
 * ```
 */
@Global()
@Module({
  providers: [
    {
      provide: TRANSACTION_MANAGER,
      useFactory: (dataSource: DataSource) => new TypeOrmTransactionManager(dataSource),
      inject: [DataSource],
    },
  ],
  exports: [TRANSACTION_MANAGER],
})
export class DatabaseModule {}
