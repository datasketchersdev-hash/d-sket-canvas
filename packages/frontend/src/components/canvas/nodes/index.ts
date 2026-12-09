import type { NodeTypes } from '@xyflow/react';

import TextNode from './TextNode';
import FileNode from './FileNode';
import LinkNode from './LinkNode';
import GroupNode from './GroupNode';
import StickyNode from './StickyNode';
import EmbedNode from './EmbedNode';
import MarkdownNode from './MarkdownNode';
import ERDEntityNode from './ERDEntityNode';
import FlowchartDecisionNode from './FlowchartDecisionNode';
import FlowchartProcessNode from './FlowchartProcessNode';
import FlowchartStartEndNode from './FlowchartStartEndNode';
import MindmapNode from './MindmapNode';
import SequenceParticipantNode from './SequenceParticipantNode';
import OrgProfileNode from './OrgProfileNode';
import DrawNode from './DrawNode';
import { withMeetingOpinions } from './withMeetingOpinions';

/**
 * Export all custom node components
 */
export {
  TextNode,
  FileNode,
  LinkNode,
  GroupNode,
  StickyNode,
  EmbedNode,
  MarkdownNode,
  ERDEntityNode,
  FlowchartDecisionNode,
  FlowchartProcessNode,
  FlowchartStartEndNode,
  MindmapNode,
  SequenceParticipantNode,
  OrgProfileNode,
  DrawNode,
};

/**
 * Node types configuration for React Flow
 * Maps node type strings to their React components
 */
export const nodeTypes: NodeTypes = {
  // Base nodes
  text: TextNode,
  file: FileNode,
  link: LinkNode,
  group: GroupNode,
  sticky: StickyNode,
  embed: EmbedNode,
  markdown: MarkdownNode,
  // ERD
  'erd-entity': ERDEntityNode,
  // Flowchart
  'flowchart-decision': withMeetingOpinions(FlowchartDecisionNode),
  'flowchart-start': withMeetingOpinions(FlowchartStartEndNode),
  'flowchart-end': withMeetingOpinions(FlowchartStartEndNode),
  // Mindmap
  'mindmap-root': withMeetingOpinions(MindmapNode),
  'mindmap-branch': withMeetingOpinions(MindmapNode),
  'mindmap-leaf': withMeetingOpinions(MindmapNode),
  // Sequence
  'sequence-participant': SequenceParticipantNode,
  // Org Chart
  'org-profile': OrgProfileNode,
  // Flowchart (additional)
  'flowchart-process': withMeetingOpinions(FlowchartProcessNode),
  // Timeline
  'timeline-event': TextNode,
  'timeline-milestone': TextNode,
  // Drawing (#1057)
  draw: DrawNode,
};

/**
 * Default node configurations for each type
 */
export const defaultNodeConfig = {
  text: {
    width: 200,
    height: 100,
    data: {
      type: 'text' as const,
      text: '',
    },
  },
  file: {
    width: 200,
    height: 150,
    data: {
      type: 'file' as const,
      file: '',
    },
  },
  link: {
    width: 250,
    height: 80,
    data: {
      type: 'link' as const,
      url: '',
    },
  },
  group: {
    width: 300,
    height: 200,
    data: {
      type: 'group' as const,
      label: 'Group',
    },
  },
  sticky: {
    width: 150,
    height: 100,
    data: {
      type: 'sticky' as const,
      text: '',
      color: '3' as const,
    },
  },
  embed: {
    width: 480,
    height: 270,
    data: {
      type: 'embed' as const,
      url: '',
    },
  },
  markdown: {
    width: 300,
    height: 200,
    data: {
      type: 'markdown' as const,
      content: '',
    },
  },
  // Drawing (#1057)
  draw: {
    width: 300,
    height: 200,
    data: {
      type: 'draw' as const,
      paths: [],
      strokeColor: 'var(--color-text-primary)',
      strokeWidth: 2,
    },
  },
  // ERD
  'erd-entity': {
    width: 240,
    height: 160,
    data: {
      type: 'erd-entity' as const,
      text: 'Entity\nPK id: UUID\nname: string',
    },
  },
  // Flowchart
  'flowchart-decision': {
    width: 160,
    height: 100,
    data: {
      type: 'flowchart-decision' as const,
      text: 'Decision?',
    },
  },
  'flowchart-start': {
    width: 120,
    height: 48,
    data: {
      type: 'flowchart-start' as const,
      text: 'Start',
    },
  },
  'flowchart-end': {
    width: 120,
    height: 48,
    data: {
      type: 'flowchart-end' as const,
      text: 'End',
    },
  },
  // Mindmap
  'mindmap-root': {
    width: 160,
    height: 60,
    data: {
      type: 'mindmap-root' as const,
      text: 'Central Topic',
    },
  },
  'mindmap-branch': {
    width: 120,
    height: 48,
    data: {
      type: 'mindmap-branch' as const,
      text: 'Branch',
    },
  },
  'mindmap-leaf': {
    width: 100,
    height: 32,
    data: {
      type: 'mindmap-leaf' as const,
      text: 'Leaf',
    },
  },
  // Sequence
  'sequence-participant': {
    width: 140,
    height: 56,
    data: {
      type: 'sequence-participant' as const,
      text: 'Participant',
    },
  },
  // Org Chart
  'org-profile': {
    width: 160,
    height: 100,
    data: {
      type: 'org-profile' as const,
      text: 'Name\nTitle',
    },
  },
  // Flowchart (additional)
  'flowchart-process': {
    width: 180,
    height: 60,
    data: {
      type: 'flowchart-process' as const,
      text: 'Process',
    },
  },
  // Timeline
  'timeline-event': {
    width: 200,
    height: 80,
    data: {
      type: 'timeline-event' as const,
      text: 'Event',
    },
  },
  'timeline-milestone': {
    width: 200,
    height: 80,
    data: {
      type: 'timeline-milestone' as const,
      text: 'Milestone',
    },
  },
};
