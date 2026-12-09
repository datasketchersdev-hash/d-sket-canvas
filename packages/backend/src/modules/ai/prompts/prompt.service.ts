/**
 * Prompt Service
 *
 * Manages prompt metadata for AI canvas generation.
 */

import { Injectable } from '@nestjs/common';
import { DiagramType, DiagramStyle, DiagramLanguage } from '../providers';

/**
 * Prompt Service
 *
 * Provides diagram type, style, and language metadata.
 */
@Injectable()
export class PromptService {
  /**
   * Get available diagram types with descriptions
   */
  getDiagramTypes(): Array<{
    type: DiagramType;
    name: string;
    description: string;
  }> {
    return [
      {
        type: DiagramType.MINDMAP,
        name: 'Mind Map',
        description:
          'Radial diagram for brainstorming and organizing ideas around a central concept',
      },
      {
        type: DiagramType.FLOWCHART,
        name: 'Flowchart',
        description: 'Sequential diagram showing process steps, decisions, and outcomes',
      },
      {
        type: DiagramType.ARCHITECTURE,
        name: 'Architecture Diagram',
        description: 'System diagram showing components, layers, and their interactions',
      },
      {
        type: DiagramType.TIMELINE,
        name: 'Timeline',
        description: 'Chronological diagram showing events and their relationships over time',
      },
      {
        type: DiagramType.ORGCHART,
        name: 'Organization Chart',
        description: 'Hierarchical diagram showing organizational structure and reporting lines',
      },
      {
        type: DiagramType.SEQUENCE,
        name: 'Sequence Diagram',
        description: 'Interaction diagram showing message exchanges between participants over time',
      },
      {
        type: DiagramType.ERD,
        name: 'Entity-Relationship Diagram',
        description: 'Data model diagram showing entities, attributes, and their relationships',
      },
      {
        type: DiagramType.WIREFRAME,
        name: 'Wireframe',
        description: 'UI layout diagram showing page structure and component placement',
      },
      {
        type: DiagramType.PROCESS,
        name: 'Process Diagram',
        description: 'Swimlane-based diagram showing business process flows across roles',
      },
      {
        type: DiagramType.CUSTOM,
        name: 'Custom',
        description: 'Flexible diagram with auto-determined layout based on content',
      },
    ];
  }

  /**
   * Get available styles with descriptions
   */
  getStyles(): Array<{
    style: DiagramStyle;
    name: string;
    description: string;
  }> {
    return [
      {
        style: DiagramStyle.MINIMAL,
        name: 'Minimal',
        description: 'Clean and simple with concise text and limited colors',
      },
      {
        style: DiagramStyle.DETAILED,
        name: 'Detailed',
        description: 'Comprehensive with descriptive text and edge labels',
      },
      {
        style: DiagramStyle.COLORFUL,
        name: 'Colorful',
        description: 'Visually engaging with distinct colors for each section',
      },
      {
        style: DiagramStyle.PROFESSIONAL,
        name: 'Professional',
        description: 'Clean and formal layout with moderate use of colors',
      },
      {
        style: DiagramStyle.SKETCH,
        name: 'Sketch',
        description: 'Informal hand-drawn style with creative presentation',
      },
      {
        style: DiagramStyle.DARK,
        name: 'Dark',
        description: 'Dark-themed with high contrast using cyan and purple tones',
      },
      {
        style: DiagramStyle.LIGHT,
        name: 'Light',
        description: 'Light-themed with soft colors for a welcoming appearance',
      },
    ];
  }

  /**
   * Get available languages with descriptions
   */
  getLanguages(): Array<{
    language: DiagramLanguage;
    name: string;
    nativeName: string;
  }> {
    return [
      {
        language: DiagramLanguage.EN,
        name: 'English',
        nativeName: 'English',
      },
      {
        language: DiagramLanguage.KO,
        name: 'Korean',
        nativeName: '한국어',
      },
      {
        language: DiagramLanguage.JA,
        name: 'Japanese',
        nativeName: '日本語',
      },
      {
        language: DiagramLanguage.ZH,
        name: 'Chinese',
        nativeName: '中文',
      },
      {
        language: DiagramLanguage.ES,
        name: 'Spanish',
        nativeName: 'Español',
      },
      {
        language: DiagramLanguage.FR,
        name: 'French',
        nativeName: 'Français',
      },
      {
        language: DiagramLanguage.DE,
        name: 'German',
        nativeName: 'Deutsch',
      },
    ];
  }
}
