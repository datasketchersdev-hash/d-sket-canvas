/**
 * History DTOs Index
 *
 * Export all history-related DTOs for canvas version management.
 */

// Query DTOs
export { HistoryQueryDto } from './history-query.dto';

// List DTOs
export { HistoryEntryDto, HistoryListDto } from './history-list.dto';

// Snapshot DTOs
export { CanvasSnapshotDto } from './canvas-snapshot.dto';

// Restore DTOs
export { RestoreChangesDto, RestoreResultDto } from './restore-result.dto';

// Undo/Redo DTOs
export { UndoResultDto, RedoResultDto } from './undo-redo-result.dto';

// Diff DTOs
export { ModifiedElementDto, NodesDiffDto, EdgesDiffDto, DiffResultDto } from './diff-result.dto';
