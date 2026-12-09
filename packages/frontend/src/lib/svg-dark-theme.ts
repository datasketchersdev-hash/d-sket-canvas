/**
 * svg-dark-theme — 다크 테마 SVG 생성기
 *
 * 디자인 시스템: architecture-diagram SKILL.md 기반
 * - 노드 타입/diagramRole 별 의미론적 컬러 팔레트
 * - 이중 rect 패턴 (불투명 #0f172a 배경 + 반투명 컬러 오버레이)
 * - 다크 그리드 배경 (40px 간격, stroke #1e293b)
 * - 화살표는 노드 이전에 렌더링 → 노드 뒤에 위치 (SVG z-order)
 *
 * 이슈: #981
 */

import type { CanvasNode, CanvasEdge, CanvasNodeType } from '@/types/canvas';

// ─── 의미론적 컬러 팔레트 상수 ───────────────────────────────────────────────
// architecture-diagram SKILL.md Color Palette 기반

export const DARK_PALETTE = {
  /** Frontend — React, Next.js, UI layer */
  frontend: { fill: 'rgba(8, 51, 68, 0.4)',    stroke: '#22d3ee' }, // cyan-400
  /** Backend  — API server, NestJS, microservices */
  backend:  { fill: 'rgba(6, 78, 59, 0.4)',    stroke: '#34d399' }, // emerald-400
  /** Database — PostgreSQL, Redis, S3, storage */
  database: { fill: 'rgba(76, 29, 149, 0.4)',  stroke: '#a78bfa' }, // violet-400
  /** Cloud    — AWS, GCP, Azure infra */
  cloud:    { fill: 'rgba(120, 53, 15, 0.3)',  stroke: '#fbbf24' }, // amber-400
  /** Security — auth, firewall, VPC, encryption */
  security: { fill: 'rgba(136, 19, 55, 0.4)',  stroke: '#fb7185' }, // rose-400
  /** Message  — Kafka, RabbitMQ, event bus */
  message:  { fill: 'rgba(251, 146, 60, 0.3)', stroke: '#fb923c' }, // orange-400
  /** External / Generic */
  external: { fill: 'rgba(30, 41, 59, 0.5)',   stroke: '#94a3b8' }, // slate-400
} as const;

export type PaletteKey = keyof typeof DARK_PALETTE;

// ─── 캔버스 배경 & 공통 색상 ─────────────────────────────────────────────────

/** 다크 배경 기본색 — slate-950 */
export const DARK_BG_BASE = '#020617';
/** 이중 rect의 불투명 하단 레이어 — slate-900 (화살표 마스킹) */
export const DARK_BG_RECT = '#0f172a';
/** 그리드 선 색상 — slate-800 */
export const DARK_GRID_STROKE = '#1e293b';
/** 화살표/엣지 기본 색상 — slate-500 */
export const DARK_ARROW_COLOR = '#64748b';
/** 노드 제목 텍스트 — slate-100 */
export const DARK_TEXT_PRIMARY = '#f1f5f9';
/** 노드 서브라벨 텍스트 — slate-400 */
export const DARK_TEXT_SECONDARY = '#94a3b8';

// ─── 노드 타입 → 팔레트 키 매핑 ──────────────────────────────────────────────

const NODE_TYPE_PALETTE: Partial<Record<CanvasNodeType, PaletteKey>> = {
  'erd-entity':          'database',
  'flowchart-decision':  'backend',
  'flowchart-process':   'backend',
  'flowchart-start':     'backend',
  'flowchart-end':       'backend',
  'mindmap-root':        'frontend',
  'mindmap-branch':      'frontend',
  'mindmap-leaf':        'frontend',
  'sequence-participant':'backend',
  'org-profile':         'external',
  'timeline-event':      'cloud',
  'timeline-milestone':  'cloud',
  'sticky':              'message',
  'group':               'security',
  'embed':               'external',
  'link':                'external',
  'file':                'external',
};

// ─── diagramRole → 팔레트 키 매핑 (AI 생성 노드의 역할 힌트) ─────────────────

const ROLE_PALETTE: Record<string, PaletteKey> = {
  frontend: 'frontend', fe: 'frontend', ui: 'frontend', client: 'frontend',
  backend:  'backend',  be: 'backend',  api: 'backend', server: 'backend', service: 'backend',
  database: 'database', db: 'database', storage: 'database', cache: 'database', redis: 'database',
  cloud:    'cloud',    aws: 'cloud',   gcp: 'cloud',   azure: 'cloud',   infra: 'cloud',
  security: 'security', auth: 'security', firewall: 'security', vpn: 'security',
  message:  'message',  queue: 'message', kafka: 'message', event: 'message', bus: 'message', mq: 'message',
};

// ─── 헬퍼 ─────────────────────────────────────────────────────────────────────

function getNodePalette(node: CanvasNode): typeof DARK_PALETTE[PaletteKey] {
  const role = (node.data?.diagramRole as string | undefined)?.toLowerCase();
  if (role && ROLE_PALETTE[role]) return DARK_PALETTE[ROLE_PALETTE[role]];
  // 인덱스 캐스트는 인덱스 시그니처를 맞추기 위함. 런타임 안전 — 매핑 미존재 시 `external`로 폴백.
  const key = NODE_TYPE_PALETTE[node.type as CanvasNodeType] ?? 'external';
  return DARK_PALETTE[key];
}

function getNodeLabel(node: CanvasNode): string {
  return (
    (node.data?.label as string | undefined) ||
    (node.data?.text as string | undefined)?.slice(0, 50) ||
    (node.data?.content as string | undefined)?.replace(/<[^>]+>/g, '').slice(0, 50) ||
    node.id.slice(0, 8)
  );
}

function getNodeSublabel(node: CanvasNode): string {
  const role = node.data?.diagramRole as string | undefined;
  if (role) return role;
  return node.type?.replace(/-/g, ' ') ?? '';
}

/**
 * React Flow 내부 측정 결과 — 공식 타입엔 노출되지 않지만 v11~v12 컨테이너 노드에
 * 런타임으로 채워진다. width/height가 없을 때만 fallback으로 사용한다.
 * React Flow가 이 필드를 제거/리네이밍하면 두 fallback 모두 undefined가 되어
 * 안전한 마지막 default(160/60)로 떨어진다.
 */
interface MeasuredNode {
  measured?: { width?: number; height?: number };
}

function getNodeDimensions(node: CanvasNode): { w: number; h: number } {
  const measured = (node as CanvasNode & MeasuredNode).measured;
  return {
    w: node.width ?? measured?.width ?? 160,
    h: node.height ?? measured?.height ?? 60,
  };
}

/** XML 특수문자 이스케이프 */
function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// ─── SVG 생성 ─────────────────────────────────────────────────────────────────

interface DarkSvgOptions {
  /** 캔버스 외곽 여백 (px, 기본 60) */
  padding?: number;
  /** 최소 너비 (px, 기본 400) */
  minWidth?: number;
  /** 최소 높이 (px, 기본 300) */
  minHeight?: number;
}

/**
 * 다크 테마 SVG를 생성합니다.
 *
 * 렌더링 순서 (SVG z-order):
 *   1. 다크 배경 rect (#020617)
 *   2. 그리드 패턴 overlay
 *   3. 엣지 (화살표) — 노드 뒤에 렌더링
 *   4. 노드 (이중 rect: 불투명 마스크 + 반투명 컬러 오버레이) + 텍스트
 */
export function generateDarkSvg(
  nodes: CanvasNode[],
  edges: CanvasEdge[],
  options: DarkSvgOptions = {},
): string {
  const PADDING = options.padding ?? 60;

  // ── Bounding box ─────────────────────────────────────────────────────────
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

  for (const node of nodes) {
    const { w, h } = getNodeDimensions(node);
    minX = Math.min(minX, node.position.x);
    minY = Math.min(minY, node.position.y);
    maxX = Math.max(maxX, node.position.x + w);
    maxY = Math.max(maxY, node.position.y + h);
  }

  if (!isFinite(minX)) { minX = 0; minY = 0; maxX = 400; maxY = 300; }

  const svgW = Math.max(maxX - minX + PADDING * 2, options.minWidth ?? 400);
  const svgH = Math.max(maxY - minY + PADDING * 2, options.minHeight ?? 300);
  const offsetX = PADDING - minX;
  const offsetY = PADDING - minY;

  // ── Node lookup for edge rendering ────────────────────────────────────────
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  // ── defs: grid pattern + arrowhead markers ────────────────────────────────
  const defs = `<defs>
    <pattern id="dsk-grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="${DARK_GRID_STROKE}" stroke-width="0.5"/>
    </pattern>
    <marker id="dsk-arr" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
      <polygon points="0 0, 10 3.5, 0 7" fill="${DARK_ARROW_COLOR}"/>
    </marker>
    <marker id="dsk-arr-rev" markerWidth="10" markerHeight="7" refX="1" refY="3.5" orient="auto-start-reverse">
      <polygon points="0 0, 10 3.5, 0 7" fill="${DARK_ARROW_COLOR}"/>
    </marker>
    <style>
      @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&amp;display=swap');
      .dsk { font-family: 'JetBrains Mono', 'Courier New', monospace; }
    </style>
  </defs>`;

  // ── Background ────────────────────────────────────────────────────────────
  const background = [
    `<rect width="${svgW}" height="${svgH}" fill="${DARK_BG_BASE}"/>`,
    `<rect width="${svgW}" height="${svgH}" fill="url(#dsk-grid)"/>`,
  ].join('\n  ');

  // ── Edges — rendered BEFORE nodes (z-order: behind) ──────────────────────
  const edgesSvg = edges
    .map((edge) => {
      const src = nodeMap.get(edge.source);
      const tgt = nodeMap.get(edge.target);
      if (!src || !tgt) return '';

      const { w: sw, h: sh } = getNodeDimensions(src);
      const { w: tw, h: th } = getNodeDimensions(tgt);

      const x1 = (src.position.x + sw / 2 + offsetX).toFixed(1);
      const y1 = (src.position.y + sh / 2 + offsetY).toFixed(1);
      const x2 = (tgt.position.x + tw / 2 + offsetX).toFixed(1);
      const y2 = (tgt.position.y + th / 2 + offsetY).toFixed(1);

      const data = edge.data;
      const direction = data?.direction ?? 'forward';
      const lineStyle = data?.lineStyle ?? (data?.dashed ? 'dashed' : 'solid');
      const strokeW = data?.lineWidth === 'thick' ? 3 : data?.lineWidth === 'medium' ? 2 : 1.5;

      const dashAttr =
        lineStyle === 'dashed' ? ' stroke-dasharray="8,4"' :
        lineStyle === 'dotted' ? ' stroke-dasharray="2,4"' : '';
      const markerEnd  = direction !== 'none' ? ' marker-end="url(#dsk-arr)"' : '';
      const markerStart = direction === 'both' ? ' marker-start="url(#dsk-arr-rev)"' : '';

      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${DARK_ARROW_COLOR}" stroke-width="${strokeW}"${dashAttr}${markerStart}${markerEnd}/>`;
    })
    .filter(Boolean)
    .join('\n  ');

  // ── Nodes — rendered AFTER edges ─────────────────────────────────────────
  const nodesSvg = nodes
    .map((node) => {
      const { w, h } = getNodeDimensions(node);
      const x = (node.position.x + offsetX).toFixed(1);
      const y = (node.position.y + offsetY).toFixed(1);
      const cx = (node.position.x + w / 2 + offsetX).toFixed(1);
      const palette = getNodePalette(node);
      const label = escapeXml(getNodeLabel(node));
      const sublabel = escapeXml(getNodeSublabel(node));
      const isGroup = node.type === 'group';

      if (isGroup) {
        // 그룹: 다시 안쪽 컨텐츠 컨테이너 → 점선 경계만 표시
        return [
          `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12"`,
          `      fill="rgba(136, 19, 55, 0.08)" stroke="${palette.stroke}" stroke-width="1.5" stroke-dasharray="8,4"/>`,
          `<text x="${(node.position.x + offsetX + 10).toFixed(1)}" y="${(node.position.y + offsetY + 18).toFixed(1)}"`,
          `      class="dsk" fill="${palette.stroke}" font-size="10" font-weight="600">${label}</text>`,
        ].join('\n  ');
      }

      const midY = node.position.y + h / 2 + offsetY;
      const labelY = sublabel
        ? (midY - 7).toFixed(1)
        : midY.toFixed(1);
      const subY = (midY + 10).toFixed(1);

      return [
        `<!-- [node:${node.type}] opaque mask rect (화살표 마스킹) -->`,
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${DARK_BG_RECT}"/>`,
        `<!-- styled overlay -->`,
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"`,
        `      fill="${palette.fill}" stroke="${palette.stroke}" stroke-width="1.5"/>`,
        `<text x="${cx}" y="${labelY}" class="dsk" fill="${DARK_TEXT_PRIMARY}"`,
        `      font-size="12" font-weight="600" text-anchor="middle" dominant-baseline="middle">${label}</text>`,
        sublabel
          ? `<text x="${cx}" y="${subY}" class="dsk" fill="${DARK_TEXT_SECONDARY}" font-size="9" text-anchor="middle">${sublabel}</text>`
          : '',
      ].filter(Boolean).join('\n  ');
    })
    .join('\n\n  ');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}">`,
    `  ${defs}`,
    `  ${background}`,
    edges.length > 0 ? `  <!-- Edges (z-order: behind nodes) -->\n  ${edgesSvg}` : '',
    `  <!-- Nodes -->\n  ${nodesSvg}`,
    '</svg>',
  ].filter(Boolean).join('\n');
}
