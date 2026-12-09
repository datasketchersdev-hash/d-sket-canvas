import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Enums ────────────────────────────────────────────────────────────────────

export enum NodeType {
  // Base (JSON Canvas spec)
  TEXT = 'text',
  FILE = 'file',
  LINK = 'link',
  GROUP = 'group',
  STICKY = 'sticky',
  EMBED = 'embed',
  MARKDOWN = 'markdown',
  // ERD
  ERD_ENTITY = 'erd-entity',
  // Flowchart
  FLOWCHART_DECISION = 'flowchart-decision',
  FLOWCHART_START = 'flowchart-start',
  FLOWCHART_END = 'flowchart-end',
  FLOWCHART_PROCESS = 'flowchart-process',
  // Mindmap
  MINDMAP_ROOT = 'mindmap-root',
  MINDMAP_BRANCH = 'mindmap-branch',
  MINDMAP_LEAF = 'mindmap-leaf',
  // Sequence
  SEQUENCE_PARTICIPANT = 'sequence-participant',
  // Org Chart
  ORG_PROFILE = 'org-profile',
  // Timeline
  TIMELINE_EVENT = 'timeline-event',
  TIMELINE_MILESTONE = 'timeline-milestone',
}

export enum BackgroundStyle {
  COVER = 'cover',
  RATIO = 'ratio',
  REPEAT = 'repeat',
}

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const NodeSchema = z.object({
  id: z.string().min(1, { message: 'Node ID is required' }),
  type: z.nativeEnum(NodeType, {
    message: `Invalid node type. Valid types: ${Object.values(NodeType).join(', ')}`,
  }),
  x: z.number({ message: 'X coordinate must be a number' }),
  y: z.number({ message: 'Y coordinate must be a number' }),
  width: z.number().min(1, { message: 'Width must be at least 1' }),
  height: z.number().min(1, { message: 'Height must be at least 1' }),
  color: z.string().optional(),
  text: z.string().optional(),
  content: z.string().optional(),
  file: z.string().optional(),
  subpath: z.string().optional(),
  url: z.string().optional(),
  label: z.string().optional(),
  background: z.string().optional(),
  backgroundStyle: z.nativeEnum(BackgroundStyle).optional(),
  role: z.string().optional(),
  diagramRole: z.string().optional(),
  status: z.string().optional(),
  depth: z.number().optional(),
  mindmapLevel: z.enum(['root', 'branch', 'leaf']).optional(),
  sourceTranscriptIds: z.array(z.string()).optional(),
  speakerTurns: z.array(z.object({
    excerpt: z.string().max(120).optional(),
    id: z.string().uuid(), startMs: z.number().int().nonnegative(), text: z.string(),
    speakerId: z.string().nullable(), speakerName: z.string().nullable(),
  })).optional(),
  sourceQuote: z.string().optional(),
  meetingAgenda: z.object({
    kind: z.enum(['topic', 'detail', 'check', 'insight']),
    tone: z.enum(['cyan', 'violet']),
    note: z.object({
      implication: z.string(),
      rationale: z.string(),
      question: z.string(),
      refs: z.array(z.string()),
    }).optional(),
  }).optional(),
  participantName: z.string().optional(),
  participantType: z.string().optional(),
});

export const UpdateNodesSchema = z.object({
  nodes: z.array(NodeSchema),
  expectedVersion: z.number().int().min(0).optional(),
});

// ─── DTOs ─────────────────────────────────────────────────────────────────────

export class NodeDto extends createZodDto(NodeSchema) {}
export class UpdateNodesDto extends createZodDto(UpdateNodesSchema) {}
