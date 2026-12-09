import { Module, Global } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';

/**
 * Events Module
 *
 * Global module providing event-driven communication between modules.
 * This helps reduce circular dependencies by allowing loosely coupled
 * module interactions through events instead of direct service injection.
 *
 * Benefits:
 * - Eliminates circular dependencies
 * - Decouples modules
 * - Enables async event processing
 * - Improves scalability
 */
@Global()
@Module({
  imports: [
    EventEmitterModule.forRoot({
      // Use this instance across the entire app
      wildcard: false,
      // Maximum listeners per event
      maxListeners: 20,
      // Show warning on memory leak
      verboseMemoryLeak: true,
      // Ignore errors from listeners
      ignoreErrors: false,
    }),
  ],
  exports: [EventEmitterModule],
})
export class EventsModule {}
