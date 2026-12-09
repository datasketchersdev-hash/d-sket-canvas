import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { DiagramType, DiagramStyle, DiagramLanguage } from '../providers/llm-provider.interface';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const ChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(10000),
});

export const ChatGenerateSchema = z.object({
  message: z.string().min(1).max(10000),
  history: z.array(ChatMessageSchema).optional(),
  canvasId: z.string().uuid().optional(),
  selectedContext: z.string().max(50000).optional(),
  diagramType: z.nativeEnum(DiagramType).optional(),
  style: z.nativeEnum(DiagramStyle).optional(),
  language: z.nativeEnum(DiagramLanguage).optional(),
  mode: z.enum(['expand', 'new', 'modify', 'sort', 'chat']).optional(),
});

// ─── DTOs ─────────────────────────────────────────────────────────────────────

export class ChatMessageDto extends createZodDto(ChatMessageSchema) {}
export class ChatGenerateDto extends createZodDto(ChatGenerateSchema) {}
