/**
 * SSE message Zod schemas — runtime validation at the server boundary.
 *
 * These schemas validate the shape of SSE messages received from the backend.
 * On parse failure, the caller can surface a clear error instead of silently
 * dropping data or letting smartTransformNode crash deep in the pipeline.
 */

import { z } from 'zod';

// Node/Edge are loose objects from the server — smartTransformNode handles
// the detailed field validation, so we only assert the outer shape here.
const looseNodeSchema = z.object({
  id: z.string(),
  position: z.object({ x: z.number(), y: z.number() }).optional(),
}).passthrough();

// #1160: BE sends fromNode/toNode (canvas-json.utils.ts:214,219).
// Accept both fromNode/toNode and source/target, then normalize to source/target.
const looseEdgeSchema = z.object({
  id: z.string(),
  // Accept either BE field names (fromNode/toNode) or FE field names (source/target)
  fromNode: z.string().optional(),
  toNode: z.string().optional(),
  source: z.string().optional(),
  target: z.string().optional(),
}).passthrough()
  .refine(
    (e) => !!(e.source ?? e.fromNode) && !!(e.target ?? e.toNode),
    { message: 'Edge must have source/fromNode and target/toNode' }
  )
  .transform((e) => ({
    ...e,
    source: e.source ?? e.fromNode!,
    target: e.target ?? e.toNode!,
  }));

const progressSchema = z.object({
  type: z.literal('progress'),
  seq: z.number().optional(),
  progress: z.number().optional(),
  step: z.string().optional(),
});

const nodeSchema = z.object({
  type: z.literal('node'),
  seq: z.number().optional(),
  node: looseNodeSchema,
});

const edgeSchema = z.object({
  type: z.literal('edge'),
  seq: z.number().optional(),
  edge: looseEdgeSchema,
});

const completeSchema = z.object({
  type: z.literal('complete'),
  result: z.object({
    nodes: z.array(looseNodeSchema),
    edges: z.array(looseEdgeSchema),
  }).passthrough(),
});

const errorSchema = z.object({
  type: z.literal('error'),
  error: z.string().optional(),
  code: z.string().optional(),
});

const catchupSchema = z.object({
  type: z.literal('catchup'),
  seq: z.number(),
  catchupNodes: z.array(looseNodeSchema),
  catchupEdges: z.array(looseEdgeSchema),
});

const thinkingSchema = z.object({
  type: z.literal('thinking'),
  content: z.string(),
});

export const sseEventSchema = z.discriminatedUnion('type', [
  progressSchema,
  nodeSchema,
  edgeSchema,
  completeSchema,
  errorSchema,
  catchupSchema,
  thinkingSchema,
]);

export type ParsedSSEEvent = z.infer<typeof sseEventSchema>;
