import type { EdgeTypes } from '@xyflow/react';

import DefaultEdge from './DefaultEdge';
import ERDRelationEdge from './ERDRelationEdge';
import MindmapEdge from './MindmapEdge';
import SequenceMessageEdge from './SequenceMessageEdge';
import FlowchartStepEdge from './FlowchartStepEdge';
import OrgChartEdge from './OrgChartEdge';
import SmartEdge from './SmartEdge';

/**
 * Export all custom edge components
 */
export { DefaultEdge, ERDRelationEdge, MindmapEdge, SequenceMessageEdge, FlowchartStepEdge, OrgChartEdge, SmartEdge };

/**
 * Edge types configuration for React Flow
 * Maps edge type strings to their React components
 * #34: Diagram-type-specific edge components
 */
export const edgeTypes: EdgeTypes = {
  default: DefaultEdge,
  'erd-relation': ERDRelationEdge,
  'mindmap-branch': MindmapEdge,
  'sequence-message': SequenceMessageEdge,
  'flowchart-step': FlowchartStepEdge,
  'orgchart-step': OrgChartEdge,
  smart: SmartEdge,
} as EdgeTypes;

/**
 * Default edge options
 */
export const defaultEdgeOptions = {
  type: 'default',
  animated: false,
  style: {
    strokeWidth: 2,
  },
};
