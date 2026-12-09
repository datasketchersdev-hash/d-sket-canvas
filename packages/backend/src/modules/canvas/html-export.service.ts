/**
 * HtmlExportService — 캔버스 → self-contained HTML+인라인SVG 변환
 *
 * 노드/엣지를 SVG로 렌더링하고, JetBrains Mono 폰트, 다크 테마,
 * 3열 요약 카드를 포함한 정적 HTML을 생성합니다.
 */

import { Injectable } from '@nestjs/common';
import { CanvasNode, CanvasEdge } from '../../entities/canvas.entity';

interface CanvasData {
  name: string;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

interface NodeColor {
  fill: string;
  stroke: string;
}

const NODE_COLORS: Record<string, NodeColor> = {
  'flowchart-decision': { fill: 'rgba(120,53,15,0.4)', stroke: '#f59e0b' },
  'flowchart-start': { fill: 'rgba(8,51,68,0.4)', stroke: '#22d3ee' },
  'flowchart-end': { fill: 'rgba(8,51,68,0.4)', stroke: '#22d3ee' },
  'flowchart-process': { fill: 'rgba(30,64,175,0.4)', stroke: '#3b82f6' },
  'mindmap-root': { fill: 'rgba(76,29,149,0.4)', stroke: '#8b5cf6' },
  'mindmap-branch': { fill: 'rgba(88,28,135,0.4)', stroke: '#a855f7' },
  'mindmap-leaf': { fill: 'rgba(49,46,129,0.4)', stroke: '#6366f1' },
  'erd-entity': { fill: 'rgba(6,78,59,0.4)', stroke: '#10b981' },
  'sequence-participant': { fill: 'rgba(17,94,89,0.4)', stroke: '#14b8a6' },
  'org-profile': { fill: 'rgba(124,45,18,0.4)', stroke: '#f97316' },
  'timeline-event': { fill: 'rgba(136,19,55,0.4)', stroke: '#f43f5e' },
  'timeline-milestone': { fill: 'rgba(131,24,67,0.4)', stroke: '#ec4899' },
  sticky: { fill: 'rgba(234,179,8,0.15)', stroke: '#eab308' },
  group: { fill: 'rgba(30,41,59,0.2)', stroke: '#475569' },
};
const DEFAULT_COLOR: NodeColor = { fill: 'rgba(30,41,59,0.5)', stroke: '#94a3b8' };

@Injectable()
export class HtmlExportService {
  generate(canvas: CanvasData): string {
    const { nodes, edges, name } = canvas;
    const diagramType = this.detectDiagramType(nodes);
    const exportDate = new Date().toLocaleDateString('ko-KR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    const svgContent = nodes.length > 0 ? this.buildSvg(nodes, edges) : this.emptySvg();

    return this.buildHtml({
      title: this.escapeHtml(name),
      diagramType,
      nodeCount: nodes.length,
      edgeCount: edges.length,
      svgContent,
      exportDate,
    });
  }

  // ── SVG generation ────────────────────────────────────────────────────────

  private buildSvg(nodes: CanvasNode[], edges: CanvasEdge[]): string {
    const PAD = 60;

    // Compute bounding box
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + (n.width ?? 200));
      maxY = Math.max(maxY, n.y + (n.height ?? 80));
    }

    const vbX = minX - PAD;
    const vbY = minY - PAD;
    const vbW = Math.max(maxX - minX + PAD * 2, 400);
    const vbH = Math.max(maxY - minY + PAD * 2, 300);

    // Build a node lookup map for edge rendering
    const nodeMap = new Map<string, CanvasNode>();
    for (const n of nodes) nodeMap.set(n.id, n);

    const edgeSvg = edges
      .map(e => this.renderEdge(e, nodeMap))
      .filter(Boolean)
      .join('\n');
    const nodeSvg = nodes.map(n => this.renderNode(n)).join('\n');

    return `<svg viewBox="${vbX} ${vbY} ${vbW} ${vbH}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <marker id="arr" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
      <polygon points="0 0, 10 3.5, 0 7" fill="#64748b"/>
    </marker>
    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1e293b" stroke-width="0.5"/>
    </pattern>
  </defs>
  <rect x="${vbX}" y="${vbY}" width="${vbW}" height="${vbH}" fill="url(#grid)"/>
${edgeSvg}
${nodeSvg}
</svg>`;
  }

  private renderNode(n: CanvasNode): string {
    const color = NODE_COLORS[n.type] ?? DEFAULT_COLOR;
    const w = n.width ?? 200;
    const h = n.height ?? 80;
    const cx = n.x + w / 2;
    const label = this.escapeHtml(n.text ?? n.label ?? n.type ?? '');
    const typeLabel = this.escapeHtml(n.type ?? '');

    // Wrap label into lines (~24 chars each)
    const lines = this.wrapText(label, 24);
    const lineHeight = 14;
    const blockH = lines.length * lineHeight;
    const textY = n.y + h / 2 - blockH / 2 + lineHeight * 0.75;

    const tspans = lines
      .slice(0, 4)
      .map((line, i) => `<tspan x="${cx}" dy="${i === 0 ? 0 : lineHeight}">${line}</tspan>`)
      .join('');

    const typeY = n.y + h - 10;

    // Diamond shape for flowchart-decision
    if (n.type === 'flowchart-decision') {
      const mx = n.x + w / 2,
        my = n.y + h / 2;
      const pts = `${mx},${n.y} ${n.x + w},${my} ${mx},${n.y + h} ${n.x},${my}`;
      return `<polygon points="${pts}" fill="${color.fill}" stroke="${color.stroke}" stroke-width="1.5"/>
<text x="${cx}" y="${textY}" fill="white" font-size="11" font-weight="500" text-anchor="middle" font-family="JetBrains Mono, monospace">${tspans}</text>`;
    }

    return `<rect x="${n.x}" y="${n.y}" width="${w}" height="${h}" rx="6" fill="#0f172a"/>
<rect x="${n.x}" y="${n.y}" width="${w}" height="${h}" rx="6" fill="${color.fill}" stroke="${color.stroke}" stroke-width="1.5"/>
<text x="${cx}" y="${textY}" fill="white" font-size="11" font-weight="500" text-anchor="middle" font-family="JetBrains Mono, monospace">${tspans}</text>
${typeLabel ? `<text x="${cx}" y="${typeY}" fill="${color.stroke}" font-size="8" text-anchor="middle" font-family="JetBrains Mono, monospace">${typeLabel}</text>` : ''}`;
  }

  private renderEdge(e: CanvasEdge, nodeMap: Map<string, CanvasNode>): string {
    const from = nodeMap.get(e.fromNode);
    const to = nodeMap.get(e.toNode);
    if (!from || !to) return '';

    const x1 = from.x + (from.width ?? 200) / 2;
    const y1 = from.y + (from.height ?? 80) / 2;
    const x2 = to.x + (to.width ?? 200) / 2;
    const y2 = to.y + (to.height ?? 80) / 2;

    const dashed =
      e.dashed || e.lineStyle === 'dotted' || e.lineStyle === 'dashed'
        ? ' stroke-dasharray="5,3"'
        : '';

    const label = e.label ? this.escapeHtml(e.label) : '';
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;

    const hasArrow = e.toEnd !== 'none' && e.direction !== 'none';
    const markerEnd = hasArrow ? ' marker-end="url(#arr)"' : '';

    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#64748b" stroke-width="1.5"${dashed}${markerEnd}/>
${label ? `<text x="${mx}" y="${my - 6}" fill="#94a3b8" font-size="9" text-anchor="middle" font-family="JetBrains Mono, monospace">${label}</text>` : ''}`;
  }

  private emptySvg(): string {
    return `<svg viewBox="0 0 400 200" xmlns="http://www.w3.org/2000/svg">
  <text x="200" y="100" fill="#475569" font-size="14" text-anchor="middle" font-family="JetBrains Mono, monospace">빈 캔버스</text>
</svg>`;
  }

  // ── HTML template ─────────────────────────────────────────────────────────

  private buildHtml(params: {
    title: string;
    diagramType: string;
    nodeCount: number;
    edgeCount: number;
    svgContent: string;
    exportDate: string;
  }): string {
    const { title, diagramType, nodeCount, edgeCount, svgContent, exportDate } = params;

    return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title} — D-SKET Canvas</title>
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'JetBrains Mono', monospace;
      background: #020617;
      min-height: 100vh;
      padding: 2rem;
      color: white;
    }
    .container { max-width: 1200px; margin: 0 auto; }
    .header { margin-bottom: 2rem; }
    .header-row { display: flex; align-items: center; gap: 1rem; margin-bottom: 0.5rem; }
    .pulse-dot {
      width: 12px; height: 12px; background: #22d3ee;
      border-radius: 50%; animation: pulse 2s infinite; flex-shrink: 0;
    }
    @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
    h1 { font-size: 1.5rem; font-weight: 700; letter-spacing: -0.025em; }
    .subtitle { color: #94a3b8; font-size: 0.875rem; margin-left: 1.75rem; }
    .diagram-container {
      background: rgba(15, 23, 42, 0.5);
      border-radius: 1rem; border: 1px solid #1e293b;
      padding: 1.5rem; overflow-x: auto;
    }
    svg { width: 100%; min-width: 600px; display: block; }
    .cards {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 1rem;
      margin-top: 2rem;
    }
    @media (max-width: 640px) {
      .cards { grid-template-columns: 1fr; }
    }
    .card {
      background: rgba(15, 23, 42, 0.5);
      border-radius: 0.75rem; border: 1px solid #1e293b; padding: 1.25rem;
    }
    .card-header { display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.5rem; }
    .card-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
    .card-dot.cyan    { background: #22d3ee; }
    .card-dot.emerald { background: #34d399; }
    .card-dot.violet  { background: #a78bfa; }
    .card h3 { font-size: 0.75rem; font-weight: 600; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.05em; }
    .card-value { font-size: 1.5rem; font-weight: 700; margin-top: 0.25rem; }
    .card-label { font-size: 0.75rem; color: #475569; margin-top: 0.25rem; }
    .footer { text-align: center; margin-top: 1.5rem; color: #475569; font-size: 0.75rem; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="header-row">
        <div class="pulse-dot"></div>
        <h1>${title}</h1>
      </div>
      <p class="subtitle">D-SKET Canvas 내보내기 • ${exportDate}</p>
    </div>

    <div class="diagram-container">
      ${svgContent}
    </div>

    <div class="cards">
      <div class="card">
        <div class="card-header">
          <div class="card-dot cyan"></div>
          <h3>노드 수</h3>
        </div>
        <div class="card-value">${nodeCount}</div>
        <div class="card-label">캔버스에 포함된 노드</div>
      </div>
      <div class="card">
        <div class="card-header">
          <div class="card-dot emerald"></div>
          <h3>엣지 수</h3>
        </div>
        <div class="card-value">${edgeCount}</div>
        <div class="card-label">노드 간 연결 수</div>
      </div>
      <div class="card">
        <div class="card-header">
          <div class="card-dot violet"></div>
          <h3>다이어그램 유형</h3>
        </div>
        <div class="card-value" style="font-size: 1.1rem;">${diagramType}</div>
        <div class="card-label">감지된 다이어그램 타입</div>
      </div>
    </div>

    <p class="footer">${title} • D-SKET Canvas • ${exportDate}</p>
  </div>
</body>
</html>`;
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private detectDiagramType(nodes: CanvasNode[]): string {
    if (nodes.length === 0) return 'Canvas';
    const types = nodes.map(n => n.type ?? '');
    if (types.some(t => t.startsWith('flowchart-'))) return 'Flowchart';
    if (types.some(t => t.startsWith('mindmap-'))) return 'Mindmap';
    if (types.some(t => t.startsWith('erd-'))) return 'ERD';
    if (types.some(t => t.startsWith('sequence-'))) return 'Sequence Diagram';
    if (types.some(t => t.startsWith('org-'))) return 'Org Chart';
    if (types.some(t => t.startsWith('timeline-'))) return 'Timeline';
    return 'Canvas';
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private wrapText(text: string, maxLen: number): string[] {
    if (!text) return [];
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      if ((current + (current ? ' ' : '') + word).length > maxLen) {
        if (current) lines.push(current);
        current = word.length > maxLen ? word.slice(0, maxLen - 1) + '…' : word;
      } else {
        current = current ? current + ' ' + word : word;
      }
    }
    if (current) lines.push(current);
    return lines;
  }
}
