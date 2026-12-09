/**
 * PromptBuilderService unit tests (#1172)
 *
 * Verifies that the service correctly delegates to templates.ts
 * and that prompt output is stable across refactoring.
 */

import { PromptBuilderService } from '../prompt-builder.service';
import { DiagramType } from '../../providers/llm-provider.interface';

describe('PromptBuilderService', () => {
  let service: PromptBuilderService;

  beforeEach(() => {
    service = new PromptBuilderService();
  });

  describe('buildSystemPrompt', () => {
    it('returns a non-empty string for any diagram type', () => {
      const types: DiagramType[] = [
        DiagramType.MINDMAP,
        DiagramType.FLOWCHART,
        DiagramType.ARCHITECTURE,
        DiagramType.SEQUENCE,
        DiagramType.ERD,
        DiagramType.ORGCHART,
      ];
      for (const dt of types) {
        const result = service.buildSystemPrompt({ diagramType: dt });
        expect(result.length).toBeGreaterThan(100);
        expect(result).toContain('JSON');
      }
    });

    it('includes diagram-specific instructions', () => {
      const result = service.buildSystemPrompt({ diagramType: DiagramType.MINDMAP });
      expect(result).toContain('mindmap');
    });

    it('includes max nodes limit when specified', () => {
      const result = service.buildSystemPrompt({
        diagramType: DiagramType.FLOWCHART,
        maxNodes: 15,
      });
      expect(result).toContain('Max 15 nodes');
    });

    it('includes language instruction when specified', () => {
      const result = service.buildSystemPrompt({
        diagramType: DiagramType.FLOWCHART,
        language: 'ko' as any,
      });
      expect(result).toContain('Korean');
    });

    it('snapshot: mindmap system prompt', () => {
      const result = service.buildSystemPrompt({ diagramType: DiagramType.MINDMAP });
      // Only snapshot first 200 chars to avoid brittle full-text match
      expect(result.substring(0, 200)).toMatchSnapshot();
    });

    it('snapshot: flowchart system prompt', () => {
      const result = service.buildSystemPrompt({ diagramType: DiagramType.FLOWCHART });
      expect(result.substring(0, 200)).toMatchSnapshot();
    });
  });

  describe('getBaseSystemPrompt', () => {
    it('returns the base prompt with JSON output format', () => {
      const result = service.getBaseSystemPrompt();
      expect(result).toContain('JSON');
      expect(result.length).toBeGreaterThan(50);
    });
  });

  describe('getDiagramInstructions', () => {
    it('returns specific instructions for each type', () => {
      const mindmap = service.getDiagramInstructions(DiagramType.MINDMAP);
      const flowchart = service.getDiagramInstructions(DiagramType.FLOWCHART);
      expect(mindmap).not.toBe(flowchart);
      expect(mindmap.length).toBeGreaterThan(50);
    });
  });

  describe('buildUserPrompt', () => {
    it('passes through the user prompt unchanged', () => {
      expect(service.buildUserPrompt('test prompt')).toBe('test prompt');
    });

    it('includes participantName/participantType guidance for sequence diagrams (#1298)', () => {
      const result = service.buildUserPrompt('login flow', DiagramType.SEQUENCE);
      expect(result).toContain('participantName');
      expect(result).toContain('participantType');
      expect(result).toContain('"actor"|"system"|"database"');
    });

    it('does not include participantName guidance for non-sequence diagrams', () => {
      const result = service.buildUserPrompt('some prompt', DiagramType.FLOWCHART);
      expect(result).not.toContain('participantName');
    });
  });

  describe('buildSequenceFromAnalysis (#1298)', () => {
    it('includes participantName/participantType instructions in pass-2 prompt', () => {
      const analysis = JSON.stringify({
        actors: [{ id: 'a1', name: 'User' }],
        messages: [],
      });
      const result = service.buildSequenceFromAnalysis('login', analysis);
      expect(result).toContain('participantName');
      expect(result).toContain('participantType');
      expect(result).toContain('"actor" | "system" | "database"');
    });
  });
});
