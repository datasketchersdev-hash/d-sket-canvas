/**
 * Force-Directed Layout Algorithm
 *
 * Uses physics simulation to position nodes based on attractive
 * and repulsive forces. Ideal for complex relationship diagrams.
 */

import { Injectable } from '@nestjs/common';
import { CanvasNode, CanvasEdge } from '../../../entities';
import {
  BaseLayoutAlgorithm,
  LayoutConfig,
  LayoutResult,
  DEFAULT_LAYOUT_CONFIG,
} from './layout.interface';

/**
 * Force-directed specific configuration
 */
interface ForceConfig extends LayoutConfig {
  /** Repulsion force strength between nodes */
  repulsionStrength?: number;

  /** Attraction force strength along edges */
  attractionStrength?: number;

  /** Damping factor to slow down movement */
  damping?: number;

  /** Minimum movement threshold to stop iteration */
  minMovement?: number;

  /** Ideal edge length */
  idealEdgeLength?: number;

  /** Gravity strength towards center */
  gravity?: number;
}

/**
 * Default force-directed configuration
 */
const DEFAULT_FORCE_CONFIG: Required<ForceConfig> = {
  ...DEFAULT_LAYOUT_CONFIG,
  repulsionStrength: 5000,
  attractionStrength: 0.01,
  damping: 0.85,
  minMovement: 0.5,
  idealEdgeLength: 200,
  gravity: 0.1,
  maxIterations: 300,
};

/**
 * Internal node representation for physics simulation
 */
interface PhysicsNode {
  id: string;
  node: CanvasNode;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx: number;
  fy: number;
}

/**
 * Force-Directed Layout implementation
 *
 * Simulates physical forces:
 * - Repulsion between all nodes (like electric charges)
 * - Attraction along edges (like springs)
 * - Gravity towards center
 */
@Injectable()
export class ForceDirectedLayout extends BaseLayoutAlgorithm {
  readonly name = 'force-directed';
  readonly displayName = 'Force-Directed Layout';
  readonly description = 'Organic layout using physics simulation, ideal for complex networks';

  /**
   * Apply force-directed layout to nodes
   */
  apply(nodes: CanvasNode[], edges: CanvasEdge[], config?: LayoutConfig): LayoutResult {
    const startTime = Date.now();
    const finalConfig = { ...DEFAULT_FORCE_CONFIG, ...config } as Required<ForceConfig>;

    if (nodes.length === 0) {
      return {
        nodes: [],
        edges: [],
        bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
        metadata: this.createMetadata(0, 0, startTime),
      };
    }

    if (nodes.length === 1) {
      // Single node - place at origin
      const node = nodes[0];
      if (!node) {
        return {
          nodes: [],
          edges: [],
          bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
          metadata: this.createMetadata(0, 0, startTime),
        };
      }

      const positionedNode = {
        ...node,
        x: -node.width / 2,
        y: -node.height / 2,
      };

      return {
        nodes: [positionedNode],
        edges: this.updateEdgeSides(edges, [positionedNode]),
        bounds: this.calculateBounds([positionedNode]),
        metadata: this.createMetadata(1, edges.length, startTime),
      };
    }

    // Initialize physics nodes
    const physicsNodes = this.initializePhysicsNodes(nodes);

    // Create edge lookup for connected nodes
    const edgeSet = new Set<string>();
    edges.forEach(edge => {
      edgeSet.add(`${edge.fromNode}-${edge.toNode}`);
      edgeSet.add(`${edge.toNode}-${edge.fromNode}`);
    });

    // Run simulation
    const iterations = this.runSimulation(physicsNodes, edges, edgeSet, finalConfig);

    // Convert back to canvas nodes
    const positionedNodes = physicsNodes.map(pn => ({
      ...pn.node,
      x: pn.x - pn.node.width / 2,
      y: pn.y - pn.node.height / 2,
    }));

    // Apply centering if configured
    const finalNodes = finalConfig.centerLayout
      ? this.centerNodes(positionedNodes)
      : positionedNodes;

    // Update edge connection sides
    const finalEdges = this.updateEdgeSides(edges, finalNodes);

    return {
      nodes: finalNodes,
      edges: finalEdges,
      bounds: this.calculateBounds(finalNodes),
      metadata: this.createMetadata(nodes.length, edges.length, startTime, iterations),
    };
  }

  /**
   * Initialize physics nodes with random positions
   */
  private initializePhysicsNodes(nodes: CanvasNode[]): PhysicsNode[] {
    const spread = Math.sqrt(nodes.length) * 100;

    return nodes.map((node, index) => {
      // Use existing position or create random initial position
      const hasPosition = node.x !== undefined && node.y !== undefined;
      const angle = (index / nodes.length) * 2 * Math.PI;
      const radius = spread * (0.5 + Math.random() * 0.5);

      return {
        id: node.id,
        node,
        x: hasPosition ? node.x + node.width / 2 : Math.cos(angle) * radius,
        y: hasPosition ? node.y + node.height / 2 : Math.sin(angle) * radius,
        vx: 0,
        vy: 0,
        fx: 0,
        fy: 0,
      };
    });
  }

  /**
   * Run physics simulation
   */
  private runSimulation(
    physicsNodes: PhysicsNode[],
    edges: CanvasEdge[],
    edgeSet: Set<string>,
    config: Required<ForceConfig>,
  ): number {
    const nodeMap = new Map(physicsNodes.map(pn => [pn.id, pn]));
    let iteration = 0;

    for (iteration = 0; iteration < config.maxIterations; iteration++) {
      // Reset forces
      for (const pn of physicsNodes) {
        pn.fx = 0;
        pn.fy = 0;
      }

      // Calculate repulsion forces (between all pairs)
      for (let i = 0; i < physicsNodes.length; i++) {
        for (let j = i + 1; j < physicsNodes.length; j++) {
          const nodeA = physicsNodes[i];
          const nodeB = physicsNodes[j];
          if (!nodeA || !nodeB) continue;

          this.applyRepulsion(nodeA, nodeB, config.repulsionStrength);
        }
      }

      // Calculate attraction forces (along edges)
      for (const edge of edges) {
        const fromNode = nodeMap.get(edge.fromNode);
        const toNode = nodeMap.get(edge.toNode);

        if (fromNode && toNode) {
          this.applyAttraction(fromNode, toNode, config.attractionStrength, config.idealEdgeLength);
        }
      }

      // Apply gravity towards center
      for (const pn of physicsNodes) {
        this.applyGravity(pn, config.gravity);
      }

      // Update velocities and positions
      let maxMovement = 0;

      for (const pn of physicsNodes) {
        // Update velocity with damping
        pn.vx = (pn.vx + pn.fx) * config.damping;
        pn.vy = (pn.vy + pn.fy) * config.damping;

        // Limit velocity
        const speed = Math.sqrt(pn.vx * pn.vx + pn.vy * pn.vy);
        const maxSpeed = 50;
        if (speed > maxSpeed) {
          pn.vx = (pn.vx / speed) * maxSpeed;
          pn.vy = (pn.vy / speed) * maxSpeed;
        }

        // Update position
        pn.x += pn.vx;
        pn.y += pn.vy;

        // Track movement for convergence check
        maxMovement = Math.max(maxMovement, Math.abs(pn.vx), Math.abs(pn.vy));
      }

      // Check for convergence
      if (maxMovement < config.minMovement) {
        break;
      }
    }

    return iteration + 1;
  }

  /**
   * Apply repulsion force between two nodes
   */
  private applyRepulsion(nodeA: PhysicsNode, nodeB: PhysicsNode, strength: number): void {
    const dx = nodeB.x - nodeA.x;
    const dy = nodeB.y - nodeA.y;
    const distanceSq = dx * dx + dy * dy;
    const minDistance = 50;

    // Avoid division by zero
    const distance = Math.max(Math.sqrt(distanceSq), minDistance);

    // Coulomb's law: F = k / r^2
    const force = strength / distanceSq;

    const fx = (dx / distance) * force;
    const fy = (dy / distance) * force;

    nodeA.fx -= fx;
    nodeA.fy -= fy;
    nodeB.fx += fx;
    nodeB.fy += fy;
  }

  /**
   * Apply attraction force along an edge
   */
  private applyAttraction(
    nodeA: PhysicsNode,
    nodeB: PhysicsNode,
    strength: number,
    idealLength: number,
  ): void {
    const dx = nodeB.x - nodeA.x;
    const dy = nodeB.y - nodeA.y;
    const distance = Math.sqrt(dx * dx + dy * dy);

    if (distance < 1) return;

    // Hooke's law: F = k * (d - ideal)
    const displacement = distance - idealLength;
    const force = strength * displacement;

    const fx = (dx / distance) * force;
    const fy = (dy / distance) * force;

    nodeA.fx += fx;
    nodeA.fy += fy;
    nodeB.fx -= fx;
    nodeB.fy -= fy;
  }

  /**
   * Apply gravity force towards center
   */
  private applyGravity(node: PhysicsNode, strength: number): void {
    const distance = Math.sqrt(node.x * node.x + node.y * node.y);

    if (distance < 1) return;

    // Pull towards origin
    node.fx -= (node.x / distance) * strength * distance;
    node.fy -= (node.y / distance) * strength * distance;
  }
}
