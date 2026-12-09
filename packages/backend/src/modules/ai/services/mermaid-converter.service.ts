/**
 * MermaidConverterService (#64)
 *
 * Converts Mermaid text syntax into CanvasJsonResponse.
 * DOM-independent parser — uses regex-based parsing for flowchart and sequence.
 * Supports: flowchart (graph TD/LR), sequenceDiagram.
 */

import { Injectable, Logger } from '@nestjs/common';
import { CanvasJsonResponse, CanvasJsonNode, CanvasJsonEdge } from '../prompts/templates';

@Injectable()
export class MermaidConverterService {
  private readonly logger = new Logger(MermaidConverterService.name);

  /**
   * Parse Mermaid text and convert to CanvasJsonResponse.
   * Returns null if parsing fails.
   */
  parse(mermaidText: string): CanvasJsonResponse | null {
    const trimmed = mermaidText.trim();

    try {
      if (trimmed.startsWith('graph') || trimmed.startsWith('flowchart')) {
        return this.parseFlowchart(trimmed);
      }
      if (trimmed.startsWith('sequenceDiagram')) {
        return this.parseSequence(trimmed);
      }

      this.logger.warn(`Unsupported mermaid type: ${trimmed.split('\n')[0]}`);
      return null;
    } catch (err) {
      this.logger.error(
        `Mermaid parse failed: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  // ========================================================================
  // Flowchart parser — graph TD/LR
  // ========================================================================

  private parseFlowchart(text: string): CanvasJsonResponse {
    const lines = text
      .split('\n')
      .map(l => l.trim())
      .filter(Boolean);
    const header = lines[0] ?? '';
    const isLR = /LR|RL/i.test(header);

    const nodeMap = new Map<string, CanvasJsonNode>();
    const edges: CanvasJsonEdge[] = [];
    let edgeIdx = 0;

    // Parse lines after header
    for (const line of lines.slice(1)) {
      // Edge patterns: A --> B, A -->|label| B, A --- B, A -.-> B
      const edgeMatch = line.match(
        /^(\w+)(?:\[([^\]]*)\]|{([^}]*)}|\(([^)]*)\))?\s*(-->|---|-\.->|==>)(?:\|([^|]*)\|)?\s*(\w+)(?:\[([^\]]*)\]|{([^}]*)}|\(([^)]*)\))?$/,
      );

      if (edgeMatch) {
        const [
          ,
          srcId,
          srcTextBracket,
          srcTextBrace,
          srcTextParen,
          arrow,
          label,
          tgtId,
          tgtTextBracket,
          tgtTextBrace,
          tgtTextParen,
        ] = edgeMatch;
        if (!srcId || !arrow || !tgtId) continue;

        // Ensure source node exists
        if (!nodeMap.has(srcId)) {
          const text = srcTextBracket || srcTextBrace || srcTextParen || srcId;
          nodeMap.set(
            srcId,
            this.createFlowchartNode(srcId, text, srcTextBrace ? 'flowchart-decision' : undefined),
          );
        } else if (srcTextBracket || srcTextBrace || srcTextParen) {
          const existing = nodeMap.get(srcId)!;
          existing.text = srcTextBracket || srcTextBrace || srcTextParen || existing.text;
          if (srcTextBrace) existing.diagramRole = 'flowchart-decision';
        }

        // Ensure target node exists
        if (!nodeMap.has(tgtId)) {
          const text = tgtTextBracket || tgtTextBrace || tgtTextParen || tgtId;
          nodeMap.set(
            tgtId,
            this.createFlowchartNode(tgtId, text, tgtTextBrace ? 'flowchart-decision' : undefined),
          );
        } else if (tgtTextBracket || tgtTextBrace || tgtTextParen) {
          const existing = nodeMap.get(tgtId)!;
          existing.text = tgtTextBracket || tgtTextBrace || tgtTextParen || existing.text;
          if (tgtTextBrace) existing.diagramRole = 'flowchart-decision';
        }

        const edgeType =
          arrow === '---'
            ? ('straight' as const)
            : arrow === '-.->'
              ? ('bezier' as const)
              : ('smoothstep' as const);

        edges.push({
          id: `e${edgeIdx++}`,
          fromNode: srcId,
          toNode: tgtId,
          ...(label ? { label: label.trim() } : {}),
          edgeType,
        });
        continue;
      }

      // Standalone node: A[text] or A{text} or A(text)
      const nodeMatch = line.match(/^(\w+)(?:\[([^\]]*)\]|{([^}]*)}|\(([^)]*)\))$/);
      if (nodeMatch) {
        const [, id, textBracket, textBrace, textParen] = nodeMatch;
        if (!id) continue;

        const text = textBracket || textBrace || textParen || id;
        if (!nodeMap.has(id)) {
          nodeMap.set(
            id,
            this.createFlowchartNode(id, text, textBrace ? 'flowchart-decision' : undefined),
          );
        }
      }
    }

    // Assign positions using simple grid layout
    const nodes = Array.from(nodeMap.values());
    const _spacing = { x: isLR ? 250 : 0, y: isLR ? 0 : 120 };
    nodes.forEach((node, i) => {
      node.x = isLR ? Math.floor(i / 5) * 250 : (i % 3) * 250;
      node.y = isLR ? (i % 5) * 120 : Math.floor(i / 3) * 120;
    });

    return {
      nodes,
      edges,
      summary: `Flowchart with ${nodes.length} nodes and ${edges.length} edges`,
      detectedType: 'flowchart',
    };
  }

  private createFlowchartNode(id: string, text: string, role?: string): CanvasJsonNode {
    return {
      id,
      type: 'text',
      x: 0,
      y: 0,
      width: role === 'flowchart-decision' ? 160 : 200,
      height: role === 'flowchart-decision' ? 100 : 80,
      text,
      diagramRole: role as CanvasJsonNode['diagramRole'],
    };
  }

  // ========================================================================
  // Sequence diagram parser — sequenceDiagram
  // ========================================================================

  private parseSequence(text: string): CanvasJsonResponse {
    const lines = text
      .split('\n')
      .map(l => l.trim())
      .filter(Boolean);
    const participants = new Map<string, CanvasJsonNode>();
    const edges: CanvasJsonEdge[] = [];
    let edgeIdx = 0;
    let _msgY = 120;

    for (const line of lines.slice(1)) {
      // participant A as Alice
      const partMatch = line.match(/^participant\s+(\w+)(?:\s+as\s+(.+))?$/i);
      if (partMatch) {
        const [, id, alias] = partMatch;
        if (!id) continue;

        if (!participants.has(id)) {
          participants.set(id, {
            id,
            type: 'text',
            x: participants.size * 200,
            y: 0,
            width: 140,
            height: 56,
            text: alias || id,
            diagramRole: 'sequence-participant',
          });
        }
        continue;
      }

      // A->>B: message, A-->>B: message, A->>+B: message
      const msgMatch = line.match(/^(\w+)\s*(->>|-->>|->>\\+|->>-|->|-->)\s*\+?(\w+)\s*:\s*(.+)$/);
      if (msgMatch) {
        const [, from, arrow, to, label] = msgMatch;
        if (!from || !arrow || !to || !label) continue;

        // Auto-create participants
        if (!participants.has(from)) {
          participants.set(from, {
            id: from,
            type: 'text',
            x: participants.size * 200,
            y: 0,
            width: 140,
            height: 56,
            text: from,
            diagramRole: 'sequence-participant',
          });
        }
        if (!participants.has(to)) {
          participants.set(to, {
            id: to,
            type: 'text',
            x: participants.size * 200,
            y: 0,
            width: 140,
            height: 56,
            text: to,
            diagramRole: 'sequence-participant',
          });
        }

        const isDashed = arrow.includes('--');
        edges.push({
          id: `e${edgeIdx++}`,
          fromNode: from,
          toNode: to,
          label: label.trim(),
          edgeType: isDashed ? 'bezier' : 'step',
        });
        _msgY += 60;
      }
    }

    const nodes = Array.from(participants.values());

    return {
      nodes,
      edges,
      summary: `Sequence diagram with ${nodes.length} participants and ${edges.length} messages`,
      detectedType: 'sequence',
    };
  }
}
