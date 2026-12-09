/**
 * useHeroSection — ViewModel for `<HeroSection>` (#1205, EPIC #1202 Phase 1)
 *
 * Pure-data extraction. HeroSection is a presentational landing block with no
 * runtime state, but it embedded ~120 LOC of hard-coded layout data (orbs,
 * mockup nodes, edge paths, flow chips, collaborator swatches). Hoisting that
 * data into this hook lets the View drop below the EPIC's LOC ≤ 200 threshold
 * and standardises the View↔ViewModel split for the landing folder.
 *
 * Contract: identical render output. No new behavior, no new effects.
 */
import { useTranslation } from 'react-i18next';
import {
  LayoutGrid,
  Sparkles,
  Mic,
  type LucideIcon,
} from 'lucide-react';

import { cn } from '@/lib/utils';

export type HeroOrbStyle = {
  background: string;
  width: string;
  height: string;
  left?: string;
  right?: string;
  top: string;
  opacityClass: string;
  positionClass: string;
};

export type HeroMockupNode = {
  x: string;
  y: string;
  w: string;
  color: 'primary' | 'secondary' | 'accent';
  cls: string;
};

export type HeroEdgePath = {
  d: string;
  dasharray: string;
  delaySec: number;
};

export type HeroFlowChip = {
  i18nKey: 'hero.flowVoiceMeeting' | 'hero.flowAiStructure' | 'hero.flowDiagram';
  Icon: LucideIcon;
  toneClass: string;
};

const ORBS: HeroOrbStyle[] = [
  {
    background: 'var(--gradient-ai)',
    width: 'min(50vw, 640px)',
    height: 'min(50vw, 640px)',
    left: '20%',
    top: '18%',
    opacityClass: 'opacity-[0.12]',
    positionClass: 'landing-orb-1',
  },
  {
    background: 'radial-gradient(circle, #8b5cf6, #06b6d4)',
    width: 'min(38vw, 480px)',
    height: 'min(38vw, 480px)',
    right: '8%',
    top: '38%',
    opacityClass: 'opacity-[0.08]',
    positionClass: 'landing-orb-2',
  },
  {
    background: 'radial-gradient(circle, #0088ff, #22d3ee)',
    width: 'min(24vw, 320px)',
    height: 'min(24vw, 320px)',
    left: '4%',
    top: '58%',
    opacityClass: 'opacity-[0.06]',
    positionClass: 'landing-orb-3',
  },
];

const MOCKUP_NODES: HeroMockupNode[] = [
  { x: '8%',  y: '16%', w: '20%', color: 'primary',   cls: 'landing-node-1' },
  { x: '34%', y: '8%',  w: '22%', color: 'secondary', cls: 'landing-node-2' },
  { x: '62%', y: '18%', w: '18%', color: 'accent',    cls: 'landing-node-3' },
  { x: '13%', y: '58%', w: '20%', color: 'secondary', cls: 'landing-node-4' },
  { x: '45%', y: '62%', w: '18%', color: 'primary',   cls: 'landing-node-1' },
  { x: '70%', y: '52%', w: '16%', color: 'accent',    cls: 'landing-node-2' },
];

const EDGE_PATHS: HeroEdgePath[] = [
  { d: 'M 18 24 Q 26 36 34 14', dasharray: '60', delaySec: 0 },
  { d: 'M 56 14 Q 60 30 62 26', dasharray: '40', delaySec: 0.35 },
  { d: 'M 23 66 Q 34 73 45 70', dasharray: '40', delaySec: 0.7 },
  { d: 'M 63 60 Q 67 52 70 60', dasharray: '30', delaySec: 1.0 },
];

const FLOW_CHIPS: HeroFlowChip[] = [
  {
    i18nKey: 'hero.flowVoiceMeeting',
    Icon: Mic,
    toneClass: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400',
  },
  {
    i18nKey: 'hero.flowAiStructure',
    Icon: Sparkles,
    toneClass: 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-400',
  },
  {
    i18nKey: 'hero.flowDiagram',
    Icon: LayoutGrid,
    toneClass: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400',
  },
];

const COLLABORATOR_SWATCHES = ['#0088ff', '#8b5cf6', '#06b6d4'];

const NODE_COLOR_MAP: Record<HeroMockupNode['color'], string> = {
  primary: 'var(--gradient-ai)',
  secondary: '#8b5cf6',
  accent: '#06b6d4',
};

export interface UseHeroSectionResult {
  t: ReturnType<typeof useTranslation<'landing'>>['t'];
  orbs: HeroOrbStyle[];
  mockupNodes: HeroMockupNode[];
  edgePaths: HeroEdgePath[];
  flowChips: HeroFlowChip[];
  collaboratorSwatches: string[];
  resolveNodeAccent: (color: HeroMockupNode['color']) => string;
  cn: typeof cn;
}

export function useHeroSection(): UseHeroSectionResult {
  const { t } = useTranslation('landing');

  return {
    t,
    orbs: ORBS,
    mockupNodes: MOCKUP_NODES,
    edgePaths: EDGE_PATHS,
    flowChips: FLOW_CHIPS,
    collaboratorSwatches: COLLABORATOR_SWATCHES,
    resolveNodeAccent: (color) => NODE_COLOR_MAP[color],
    cn,
  };
}
