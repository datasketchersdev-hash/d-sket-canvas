import { CanvasNode, CanvasEdge } from '../../entities/canvas.entity';

const OG_WIDTH = 1200;
const OG_HEIGHT = 630;
const NODE_COLORS: Record<string, string> = {
  '1': '#ef4444',
  '2': '#f97316',
  '3': '#eab308',
  '4': '#22c55e',
  '5': '#3b82f6',
  '6': '#a855f7',
};
const DEFAULT_NODE_COLOR = '#6b7280';
const DEFAULT_EDGE_COLOR = '#9ca3af';
const BG_COLOR = '#1e1e2e';
const GRID_COLOR = '#2a2a3e';

interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function computeBBox(nodes: CanvasNode[]): BBox {
  if (nodes.length === 0) return { minX: 0, minY: 0, maxX: OG_WIDTH, maxY: OG_HEIGHT };
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const n of nodes) {
    if (n.x < minX) minX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.x + n.width > maxX) maxX = n.x + n.width;
    if (n.y + n.height > maxY) maxY = n.y + n.height;
  }
  return { minX, minY, maxX, maxY };
}

function esc(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}


function safeColor(value: string | undefined, fallback: string): string {
  return NODE_COLORS[value ?? ''] ?? (value && /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value) ? value : fallback);
}
function anchor(node: CanvasNode, side: 'top' | 'right' | 'bottom' | 'left') {
  return {
    x: node.x + (side === 'left' ? 0 : side === 'right' ? node.width : node.width / 2),
    y: node.y + (side === 'top' ? 0 : side === 'bottom' ? node.height : node.height / 2),
  };
}
function wrap(label: string, chars: number): string[] {
  const lines: string[] = [];
  for (const paragraph of label.split(/\r?\n/)) {
    let current = '';
    for (let word of paragraph.split(/\s+/).filter(Boolean)) {
      while (word.length > chars) {
        if (current) { lines.push(current); current = ''; }
        lines.push(word.slice(0, chars)); word = word.slice(chars);
      }
      if ((current + ' ' + word).trim().length > chars) {
        if (current) lines.push(current); current = word;
      } else current = (current + ' ' + word).trim();
    }
    if (current) lines.push(current);
  }
  return lines.length ? lines : [''];
}

export interface SvgRenderOptions {
  width?: number;
  height?: number;
  watermark?: string;
  mode?: 'preview' | 'export';
  background?: string;
}

export function renderCanvasToSvg(
  nodes: CanvasNode[],
  edges: CanvasEdge[],
  options?: SvgRenderOptions,
): string {
  const svgWidth = options?.width || OG_WIDTH;
  const svgHeight = options?.height || OG_HEIGHT;
  const watermarkText = options?.watermark;
  const full = options?.mode === 'export';
  const background = options?.background && /^(#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})|transparent)$/i.test(options.background)
    ? options.background : BG_COLOR;
  const hex = background.slice(1);
  const light = background.startsWith('#') && (
    hex.length === 3
      ? [...hex].reduce((sum, char) => sum + parseInt(char + char, 16), 0) / 3 > 170
      : parseInt(hex.slice(0, 2), 16) * .299 + parseInt(hex.slice(2, 4), 16) * .587 + parseInt(hex.slice(4, 6), 16) * .114 > 170
  );
  const textColor = full && (light || background === 'transparent') ? '#1f2937' : '#e4e4e7';
  if (nodes.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${svgWidth}" height="${svgHeight}">
      <rect width="100%" height="100%" fill="${background}"/>
      <text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle"
            font-family="system-ui,sans-serif" font-size="32" fill="#71717a">Empty Canvas</text>
    </svg>`;
  }

  const bbox = computeBBox(nodes);
  const padding = 60;
  const contentW = bbox.maxX - bbox.minX || 1;
  const contentH = bbox.maxY - bbox.minY || 1;
  const scale = Math.min(
    (svgWidth - padding * 2) / contentW,
    (svgHeight - padding * 2) / contentH,
    2, // max zoom
  );
  const offsetX = padding + (svgWidth - padding * 2 - contentW * scale) / 2 - bbox.minX * scale;
  const offsetY = padding + (svgHeight - padding * 2 - contentH * scale) / 2 - bbox.minY * scale;

  const nodeMap = new Map(nodes.map(n => [n.id, n]));
  const parts: string[] = [];

  // Background + grid
  parts.push(`<rect width="${svgWidth}" height="${svgHeight}" fill="${background}"/>`);
  const gridStep = 40;
  for (let x = 0; !full && x < svgWidth; x += gridStep) {
    parts.push(
      `<line x1="${x}" y1="0" x2="${x}" y2="${svgHeight}" stroke="${GRID_COLOR}" stroke-width="0.5"/>`,
    );
  }
  for (let y = 0; !full && y < svgHeight; y += gridStep) {
    parts.push(
      `<line x1="0" y1="${y}" x2="${svgWidth}" y2="${y}" stroke="${GRID_COLOR}" stroke-width="0.5"/>`,
    );
  }

  // Edges
  for (const e of edges) {
    const from = nodeMap.get(e.fromNode);
    const to = nodeMap.get(e.toNode);
    if (!from || !to) continue;

    const dx = to.x + to.width / 2 - from.x - from.width / 2;
    const dy = to.y + to.height / 2 - from.y - from.height / 2;
    const horizontal = Math.abs(dx) > Math.abs(dy);
    const fromSide = e.fromSide ?? (horizontal ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'bottom' : 'top'));
    const toSide = e.toSide ?? (horizontal ? (dx >= 0 ? 'left' : 'right') : (dy >= 0 ? 'top' : 'bottom'));
    const start = full ? anchor(from, fromSide) : { x: from.x + from.width / 2, y: from.y + from.height / 2 };
    const end = full ? anchor(to, toSide) : { x: to.x + to.width / 2, y: to.y + to.height / 2 };
    const x1 = start.x * scale + offsetX;
    const y1 = start.y * scale + offsetY;
    const x2 = end.x * scale + offsetX;
    const y2 = end.y * scale + offsetY;
    const color = safeColor(e.color, full ? (light ? '#475569' : '#cbd5e1') : DEFAULT_EDGE_COLOR);
    const dash = e.lineStyle === 'dashed' || e.dashed ? ' stroke-dasharray="6,4"' : '';
    const sw = e.lineWidth === 'thick' ? 3 : e.lineWidth === 'medium' ? 2 : 1;

    parts.push(
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${sw}"${dash} opacity="${full ? 1 : 0.6}"/>`,
    );

    // Arrow
    if (e.direction !== 'none' && (!full || e.toEnd !== 'none' || e.direction === 'forward' || e.direction === 'both')) {
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const arrowLen = 8;
      const ax = x2 - arrowLen * Math.cos(angle - 0.4);
      const ay = y2 - arrowLen * Math.sin(angle - 0.4);
      const bx = x2 - arrowLen * Math.cos(angle + 0.4);
      const by = y2 - arrowLen * Math.sin(angle + 0.4);
      parts.push(
        `<polygon points="${x2},${y2} ${ax},${ay} ${bx},${by}" fill="${color}" opacity="${full ? 1 : 0.6}"/>`,
      );
    }
    if (full && e.label) {
      const font = Math.max(11, Math.min(18, 14 * scale));
      const mx = (x1 + x2) / 2 + (horizontal ? 0 : font);
      const my = (y1 + y2) / 2 - (horizontal ? font : 0);
      const labelW = e.label.length * font * 0.6 + 12;
      parts.push(`<g role="img" aria-label="${esc(e.label)}"><rect x="${mx - labelW / 2}" y="${my - font * .65}" width="${labelW}" height="${font * 1.3}" rx="3" fill="${background}"/><text x="${mx}" y="${my}" text-anchor="middle" dominant-baseline="middle" font-family="DejaVu Sans,sans-serif" font-size="${font}" fill="${textColor}">${esc(e.label)}</text></g>`);
    }
  }

  // Nodes
  for (const n of nodes) {
    const nx = n.x * scale + offsetX;
    const ny = n.y * scale + offsetY;
    const nw = n.width * scale;
    const nh = n.height * scale;
    const fill =
      safeColor(n.color, DEFAULT_NODE_COLOR);
    const rx = n.type === 'sticky' ? 4 : n.type === 'flowchart-decision' ? 0 : 8;

    const role = (n as CanvasNode & { diagramRole?: string }).diagramRole ?? n.type;
    if (full && role === 'flowchart-decision') {
      parts.push(`<polygon points="${nx + nw / 2},${ny} ${nx + nw},${ny + nh / 2} ${nx + nw / 2},${ny + nh} ${nx},${ny + nh / 2}" fill="${fill}" fill-opacity="0.15" stroke="${fill}" stroke-width="1.5"/>`);
    } else if (n.type === 'group') {
      parts.push(
        `<rect x="${nx}" y="${ny}" width="${nw}" height="${nh}" rx="${rx}" fill="${fill}" fill-opacity="0.1" stroke="${fill}" stroke-width="1.5" stroke-dasharray="8,4"/>`,
      );
    } else {
      parts.push(
        `<rect x="${nx}" y="${ny}" width="${nw}" height="${nh}" rx="${rx}" fill="${fill}" fill-opacity="0.15" stroke="${fill}" stroke-width="1.5"/>`,
      );
    }

    const label = n.text || n.label || n.url || '';
    if (label && nw > 30 && nh > 14) {
      if (full) {
        let font = Math.max(9, Math.min(20, 16 * scale));
        const availableW = Math.max(20, nw * (role === 'flowchart-decision' ? .62 : 1) - 24);
        let lines = wrap(label, Math.max(1, Math.floor(availableW / (font * .56))));
        while (lines.length * font * 1.25 > nh - 12 && font > 9) {
          font--;
          lines = wrap(label, Math.max(1, Math.floor(availableW / (font * .56))));
        }
        const startY = ny + nh / 2 - (lines.length - 1) * font * .625;
        parts.push(`<g role="img" aria-label="${esc(label)}"><title>${esc(label)}</title><text text-anchor="middle" dominant-baseline="middle" font-family="DejaVu Sans,sans-serif" font-size="${font}" fill="${textColor}">${lines.map((line, i) => `<tspan x="${nx + nw / 2}" y="${startY + i * font * 1.25}">${esc(line)}</tspan>`).join('')}</text></g>`);
      } else {
        const fontSize = Math.max(8, Math.min(14, nw / 12));
        const maxChars = Math.floor(nw / (fontSize * 0.55));
        const truncated = label.length > maxChars ? label.slice(0, maxChars - 1) + '…' : label;
        parts.push(`<text x="${nx + nw / 2}" y="${ny + nh / 2}" text-anchor="middle" dominant-baseline="middle" font-family="system-ui,sans-serif" font-size="${fontSize}" fill="#e4e4e7" opacity="0.9">${esc(truncated)}</text>`);
      }
    }
  }

  // Watermark — 우하단 (커스텀 텍스트 또는 기본 D-Sket)
  const wmText = watermarkText || 'D-Sket';
  if (!full || watermarkText) parts.push(
    `<text x="${svgWidth - 24}" y="${svgHeight - 20}" text-anchor="end" ` +
      `font-family="system-ui,sans-serif" font-size="18" font-weight="600" ` +
      `fill="${textColor}" opacity="0.35">${esc(wmText)}</text>`,
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${svgWidth}" height="${svgHeight}" viewBox="0 0 ${svgWidth} ${svgHeight}">${parts.join('')}</svg>`;
}
