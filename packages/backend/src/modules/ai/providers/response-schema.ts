/**
 * LLM Response Schema — Zod-based runtime validation (#1173)
 *
 * Defines the expected shape of LLM canvas generation responses.
 * Used by parseCanvasJson to replace manual type guards and `as` assertions
 * with proper runtime validation + error messages.
 *
 * All providers (Claude, OpenAI, Gemini) produce the same output shape.
 */

import { z } from 'zod';

// ─── Node Schema ─────────────────────────────────────────────────────────────

const _validNodeTypes = [
  'text',
  'file',
  'link',
  'group',
  'markdown',
  'mindmap-root',
  'mindmap-branch',
  'mindmap-leaf',
  'flowchart-start',
  'flowchart-end',
  'flowchart-process',
  'flowchart-decision',
  'sequence-participant',
  'erd-entity',
  'org-profile',
  'timeline-event',
  'timeline-milestone',
] as const;

const _validColors = ['1', '2', '3', '4', '5', '6'] as const;
const validSides = ['top', 'right', 'bottom', 'left'] as const;
const validEdgeTypes = ['bezier', 'straight', 'step', 'smoothstep'] as const;

export const canvasNodeSchema = z
  .object({
    id: z.string().min(1),
    type: z.string().default('text'), // Loose — validateAndCleanCanvas handles strict check
    x: z.number().default(0),
    y: z.number().default(0),
    width: z.number().positive().optional(),
    height: z.number().positive().optional(),
    text: z.string().optional(),
    label: z.string().optional(),
    color: z.string().optional(),
    diagramRole: z.string().optional(),
    // Mindmap-specific
    depth: z.number().optional(),
    mindmapLevel: z.enum(['root', 'branch', 'leaf']).optional(),
    // Passthrough: LLM may include extra fields
  })
  .passthrough();

// ─── Edge Schema ─────────────────────────────────────────────────────────────

export const canvasEdgeSchema = z
  .object({
    id: z.string().min(1),
    fromNode: z.string().min(1),
    toNode: z.string().min(1),
    fromSide: z.enum(validSides).optional(),
    toSide: z.enum(validSides).optional(),
    label: z.string().optional(),
    color: z.string().optional(),
    edgeType: z.enum(validEdgeTypes).optional(),
    // Passthrough for additional fields
  })
  .passthrough();

// ─── Full Response Schema ────────────────────────────────────────────────────

export const canvasResponseSchema = z.object({
  nodes: z.array(canvasNodeSchema).min(1, 'Response must contain at least 1 node'),
  edges: z.array(canvasEdgeSchema).default([]),
  summary: z.string().default('Canvas generated successfully'),
  detectedType: z.string().optional(),
});

export type CanvasResponseParsed = z.infer<typeof canvasResponseSchema>;

// ─── #1183: Sequence-specific post-validation ────────────────────────────────

export interface SequenceValidationResult {
  valid: boolean;
  issues: string[];
}

/**
 * Validate sequence diagram semantic rules on parsed response.
 * Returns issues that warrant LLM retry.
 */
export function validateSequenceSemantics(data: CanvasResponseParsed): SequenceValidationResult {
  const issues: string[] = [];
  const participants = data.nodes.filter(n => n.y === 0);

  // Rule 1: Every participant MUST have non-empty text
  for (const p of participants) {
    if (!p.text?.trim() && !p.label?.trim()) {
      issues.push(`Participant "${p.id}" has no text/label — actors need names`);
    }
  }

  // Rule 2: Minimum 2 participants
  if (participants.length < 2) {
    issues.push(`Only ${participants.length} participant(s) found — need at least 2`);
  }

  // Rule 3: Participants should be nouns, not actions
  const actionStarts = [
    'validate',
    'generate',
    'send',
    'receive',
    'check',
    'create',
    'process',
    'return',
    'query',
    'lookup',
  ];
  for (const p of participants) {
    const txt = (p.text ?? p.label ?? '').trim().toLowerCase();
    if (txt && actionStarts.some(v => txt.startsWith(v))) {
      issues.push(
        `Participant "${p.id}" text "${p.text}" looks like an action verb, not an actor name`,
      );
    }
  }

  // Rule 4 (#1298): sequence-participant nodes MUST have participantName
  const seqParticipants = data.nodes.filter(
    n => n.diagramRole === 'sequence-participant' || n.y === 0,
  );
  const validParticipantTypes = ['actor', 'system', 'database'];
  for (const p of seqParticipants) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pAny = p as any;
    if (!pAny.participantName?.trim()) {
      issues.push(`Participant "${p.id}" missing participantName — required for sequence diagrams`);
    }
    if (pAny.participantType && !validParticipantTypes.includes(pAny.participantType)) {
      issues.push(
        `Participant "${p.id}" has invalid participantType "${pAny.participantType}" — must be actor|system|database`,
      );
    }
  }

  return { valid: issues.length === 0, issues };
}

// ─── Parse + Validate helper ─────────────────────────────────────────────────

export type ParseResult =
  | { success: true; data: CanvasResponseParsed }
  | { success: false; error: string };

/**
 * Parse raw JSON string from LLM and validate against Zod schema.
 * Handles markdown fence stripping.
 */
export function parseAndValidateCanvasResponse(raw: string): ParseResult {
  // Strip markdown code fences
  const jsonMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  const jsonString = (jsonMatch?.[1] ?? raw).trim();

  // JSON parse
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    return { success: false, error: 'Invalid JSON from LLM response' };
  }

  // Zod validation
  const result = canvasResponseSchema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ');
    return { success: false, error: `Schema validation failed: ${issues}` };
  }

  return { success: true, data: result.data };
}
