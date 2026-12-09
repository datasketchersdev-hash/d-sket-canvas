import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Enums ────────────────────────────────────────────────────────────────────

export enum EdgeSide {
  TOP = 'top',
  RIGHT = 'right',
  BOTTOM = 'bottom',
  LEFT = 'left',
}

export enum EdgeEnd {
  NONE = 'none',
  ARROW = 'arrow',
}

export enum EdgeType {
  BEZIER = 'bezier',
  STRAIGHT = 'straight',
  SMOOTHSTEP = 'smoothstep',
  STEP = 'step',
}

export enum EdgeLineStyle {
  SOLID = 'solid',
  DOTTED = 'dotted',
  DASHED = 'dashed',
}

export enum EdgeLineWidth {
  THIN = 'thin',
  MEDIUM = 'medium',
  THICK = 'thick',
}

export enum EdgeDirection {
  NONE = 'none',
  FORWARD = 'forward',
  BOTH = 'both',
}

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const EdgeSchema = z.object({
  id: z.string().min(1, { message: 'Edge ID is required' }),
  fromNode: z.string().min(1, { message: 'fromNode is required' }),
  toNode: z.string().min(1, { message: 'toNode is required' }),
  fromSide: z.nativeEnum(EdgeSide).optional(),
  toSide: z.nativeEnum(EdgeSide).optional(),
  fromEnd: z.nativeEnum(EdgeEnd).optional(),
  toEnd: z.nativeEnum(EdgeEnd).optional(),
  color: z.string().optional(),
  label: z.string().optional(),
  edgeType: z.nativeEnum(EdgeType).optional(),
  relation: z.string().optional(),
  diagramMode: z.string().optional(),
  dashed: z.boolean().optional(),
  lineStyle: z.nativeEnum(EdgeLineStyle).optional(),
  lineWidth: z.nativeEnum(EdgeLineWidth).optional(),
  direction: z.nativeEnum(EdgeDirection).optional(),
});

export const UpdateEdgesSchema = z.object({
  edges: z.array(EdgeSchema),
  expectedVersion: z.number().int().min(0).optional(),
});

// ─── DTOs ─────────────────────────────────────────────────────────────────────

export class EdgeDto extends createZodDto(EdgeSchema) {}
export class UpdateEdgesDto extends createZodDto(UpdateEdgesSchema) {}
