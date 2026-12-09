import { type ComponentType } from 'react';
import { type NodeProps } from '@xyflow/react';
import type { CanvasNode } from '@/types';
import TextNode from './TextNode';

/** The graph keeps its node type and edges while sourced meeting nodes use the discussion card. */
export function withMeetingOpinions(Shape: ComponentType<NodeProps<CanvasNode>>) {
  return function MeetingShape(props: NodeProps<CanvasNode>) {
    return props.data.speakerTurns?.length ? <TextNode {...props} /> : <Shape {...props} />;
  };
}
