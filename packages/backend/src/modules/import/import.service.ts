import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Inject,
} from '@nestjs/common';
import { Canvas, CanvasNode, CanvasEdge } from '../../entities/canvas.entity';
import {
  ImportHistory,
  ImportSourceType,
  ImportSourceFormat,
  ImportStatus,
} from '../../entities/import-history.entity';
import {
  IMPORT_CANVAS_REPOSITORY,
  IMPORT_HISTORY_REPOSITORY,
  IImportCanvasRepository,
  IImportHistoryRepository,
} from './repositories';
import {
  ImportOptionsDto,
  ImportResultDto,
  ValidationResultDto,
  ImportHistoryItemDto,
  ImportHistoryListDto,
  MergeStrategy,
} from './dto';
import * as crypto from 'crypto';

/**
 * Excalidraw element type
 */
interface ExcalidrawElement {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string | undefined;
  points?: [number, number][] | undefined;
  startBinding?: { elementId: string } | undefined;
  endBinding?: { elementId: string } | undefined;
  [key: string]: unknown;
}

/**
 * Draw.io cell type
 */
interface DrawioCell {
  id: string;
  value?: string | undefined;
  vertex?: string | undefined;
  edge?: string | undefined;
  source?: string | undefined;
  target?: string | undefined;
  style?: string | undefined;
  geometry?:
    | {
        x?: number | undefined;
        y?: number | undefined;
        width?: number | undefined;
        height?: number | undefined;
      }
    | undefined;
}

/**
 * Import Service
 *
 * Handles canvas import operations including:
 * - JSON Canvas format import
 * - Excalidraw format conversion
 * - Draw.io format conversion
 * - Import history tracking
 * - Data validation
 */
@Injectable()
export class ImportService {
  private readonly logger = new Logger(ImportService.name);

  constructor(
    @Inject(IMPORT_CANVAS_REPOSITORY)
    private readonly canvasRepository: IImportCanvasRepository,
    @Inject(IMPORT_HISTORY_REPOSITORY)
    private readonly importHistoryRepository: IImportHistoryRepository,
  ) {}

  /**
   * Import from JSON Canvas format
   * @param canvasId - Target canvas ID
   * @param userId - User ID
   * @param data - JSON Canvas data
   * @param options - Import options
   * @returns Import result
   */
  async importFromJSON(
    canvasId: string,
    userId: string,
    data: Record<string, unknown>,
    options: ImportOptionsDto = {},
  ): Promise<ImportResultDto> {
    this.logger.debug(`Importing JSON data to canvas ${canvasId}`);

    const canvas = await this.getCanvasForImport(canvasId, userId);

    // Create import history entry
    const importHistory = await this.createImportHistory(
      canvasId,
      userId,
      ImportSourceType.FILE,
      ImportSourceFormat.JSON,
    );

    try {
      const { convertedData, detectedFormat } = await this.convertAndSaveCanvas(
        canvas,
        data,
        options,
      );

      // Update import history
      await this.completeImportHistory(
        importHistory,
        convertedData.nodes.length,
        convertedData.edges.length,
      );

      return {
        success: true,
        nodesImported: convertedData.nodes.length,
        edgesImported: convertedData.edges.length,
        detectedFormat,
        canvasId,
        importHistoryId: importHistory.id,
        importedAt: new Date(),
      };
    } catch (error) {
      // Record failure
      await this.failImportHistory(
        importHistory,
        error instanceof Error ? error.message : 'Unknown error',
      );
      throw error;
    }
  }

  /**
   * Core canvas conversion and save logic (no history side-effects).
   * Shared by importFromJSON and importFromFile to avoid duplicate history records.
   */
  private async convertAndSaveCanvas(
    canvas: Canvas,
    data: Record<string, unknown>,
    options: ImportOptionsDto,
  ): Promise<{
    convertedData: { nodes: CanvasNode[]; edges: CanvasEdge[] };
    detectedFormat: ImportSourceFormat;
  }> {
    // Detect format if not specified
    const detectedFormat = options.format || this.detectFormat(data);

    // Convert data based on format
    let convertedData: { nodes: CanvasNode[]; edges: CanvasEdge[] };

    switch (detectedFormat) {
      case ImportSourceFormat.EXCALIDRAW:
        convertedData = this.convertExcalidraw(data);
        break;
      case ImportSourceFormat.DRAWIO:
        convertedData = this.convertDrawIO(data);
        break;
      case ImportSourceFormat.JSONCANVAS:
      case ImportSourceFormat.JSON:
      default:
        convertedData = this.convertJsonCanvas(data);
        break;
    }

    // Apply position offset if specified
    if (options.positionOffset) {
      convertedData.nodes = convertedData.nodes.map(node => ({
        ...node,
        x: node.x + (options.positionOffset?.x || 0),
        y: node.y + (options.positionOffset?.y || 0),
      }));
    }

    // Apply merge strategy
    const { nodes, edges } = this.applyMergeStrategy(
      canvas,
      convertedData,
      options.mergeStrategy || MergeStrategy.REPLACE,
    );

    // #634: Atomic update with optimistic locking to prevent concurrent import overwrites
    const newVersion = canvas.version + 1;
    const affected = await this.canvasRepository.atomicUpdate(
      canvas.id,
      nodes,
      edges,
      newVersion,
      canvas.version,
    );

    if (affected === 0) {
      throw new ConflictException('Canvas was modified concurrently. Please retry the import.');
    }

    return { convertedData, detectedFormat };
  }

  /**
   * Import from file (multipart upload)
   * @param canvasId - Target canvas ID
   * @param userId - User ID
   * @param file - Uploaded file
   * @param options - Import options
   * @returns Import result
   */
  async importFromFile(
    canvasId: string,
    userId: string,
    file: Express.Multer.File,
    options: ImportOptionsDto = {},
  ): Promise<ImportResultDto> {
    this.logger.debug(`Importing file ${file.originalname} to canvas ${canvasId}`);

    // const canvas = await this.getCanvasForImport(canvasId, userId);

    // Detect format from file extension
    let format = options.format;
    if (!format) {
      const ext = file.originalname.toLowerCase().split('.').pop();
      switch (ext) {
        case 'canvas':
        case 'json':
          format = ImportSourceFormat.JSONCANVAS;
          break;
        case 'excalidraw':
          format = ImportSourceFormat.EXCALIDRAW;
          break;
        case 'drawio':
        case 'xml':
          format = ImportSourceFormat.DRAWIO;
          break;
        default:
          format = ImportSourceFormat.JSON;
      }
    }

    // Create import history entry
    const importHistory = await this.createImportHistory(
      canvasId,
      userId,
      ImportSourceType.FILE,
      format,
      file.originalname,
      file.size,
    );

    const canvas = await this.getCanvasForImport(canvasId, userId);

    try {
      // Parse file content
      let data: Record<string, unknown>;

      if (format === ImportSourceFormat.DRAWIO) {
        // Parse XML for Draw.io
        data = this.parseDrawioXml(file.buffer.toString('utf-8'));
      } else {
        // Parse JSON
        data = JSON.parse(file.buffer.toString('utf-8'));
      }

      // Convert and save canvas directly to avoid duplicate ImportHistory records
      const { convertedData, detectedFormat } = await this.convertAndSaveCanvas(canvas, data, {
        ...options,
        format,
      });

      // Update history with file info
      importHistory.status = ImportStatus.COMPLETED;
      importHistory.nodesImported = convertedData.nodes.length;
      importHistory.edgesImported = convertedData.edges.length;
      importHistory.importedAt = new Date();
      await this.importHistoryRepository.save(importHistory);

      return {
        success: true,
        nodesImported: convertedData.nodes.length,
        edgesImported: convertedData.edges.length,
        detectedFormat,
        canvasId,
        importHistoryId: importHistory.id,
        importedAt: importHistory.importedAt,
      };
    } catch (error) {
      await this.failImportHistory(
        importHistory,
        error instanceof Error ? error.message : 'Unknown error',
      );
      throw new BadRequestException(
        `Failed to import file: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Validate import data without actually importing
   * @param data - Data to validate
   * @param format - Expected format
   * @returns Validation result
   */
  async validateImport(
    data: Record<string, unknown>,
    format?: ImportSourceFormat,
  ): Promise<ValidationResultDto> {
    this.logger.debug('Validating import data');

    const errors: string[] = [];
    const warnings: string[] = [];

    // Detect format
    const detectedFormat = format || this.detectFormat(data);

    try {
      // Convert data based on format
      let convertedData: { nodes: CanvasNode[]; edges: CanvasEdge[] };

      switch (detectedFormat) {
        case ImportSourceFormat.EXCALIDRAW:
          convertedData = this.convertExcalidraw(data);
          break;
        case ImportSourceFormat.DRAWIO:
          convertedData = this.convertDrawIO(data);
          break;
        default:
          convertedData = this.convertJsonCanvas(data);
          break;
      }

      // Validate nodes
      const nodeIds = new Set<string>();
      const nodeTypeCount: Record<string, number> = {};

      for (const node of convertedData.nodes) {
        // Check for required fields
        if (!node.id) {
          errors.push('Node is missing required field "id"');
        } else if (nodeIds.has(node.id)) {
          errors.push(`Duplicate node ID: "${node.id}"`);
        } else {
          nodeIds.add(node.id);
        }

        if (!node.type) {
          errors.push(`Node "${node.id}" is missing required field "type"`);
        } else {
          nodeTypeCount[node.type] = (nodeTypeCount[node.type] || 0) + 1;
        }

        if (typeof node.x !== 'number' || typeof node.y !== 'number') {
          errors.push(`Node "${node.id}" has invalid coordinates`);
        }

        if (typeof node.width !== 'number' || typeof node.height !== 'number') {
          errors.push(`Node "${node.id}" has invalid dimensions`);
        }
      }

      // Validate edges
      for (const edge of convertedData.edges) {
        if (!edge.id) {
          errors.push('Edge is missing required field "id"');
        }

        if (!nodeIds.has(edge.fromNode)) {
          warnings.push(`Edge "${edge.id}" references unknown source node: "${edge.fromNode}"`);
        }

        if (!nodeIds.has(edge.toNode)) {
          warnings.push(`Edge "${edge.id}" references unknown target node: "${edge.toNode}"`);
        }
      }

      return {
        valid: errors.length === 0,
        format: detectedFormat,
        errors: errors.length > 0 ? errors : undefined,
        warnings: warnings.length > 0 ? warnings : undefined,
        preview: {
          nodeCount: convertedData.nodes.length,
          edgeCount: convertedData.edges.length,
          nodeTypes: nodeTypeCount,
        },
      };
    } catch (error) {
      return {
        valid: false,
        format: detectedFormat,
        errors: [error instanceof Error ? error.message : 'Failed to parse data'],
      };
    }
  }

  /**
   * Convert Excalidraw format to JSON Canvas format
   * @param data - Excalidraw data
   * @returns Converted nodes and edges
   */
  convertExcalidraw(data: Record<string, unknown>): {
    nodes: CanvasNode[];
    edges: CanvasEdge[];
  } {
    this.logger.debug('Converting Excalidraw format');

    const elements = (data.elements || []) as ExcalidrawElement[];
    const nodes: CanvasNode[] = [];
    const edges: CanvasEdge[] = [];

    // Map Excalidraw elements to canvas nodes/edges
    for (const element of elements) {
      if (element.type === 'arrow' || element.type === 'line') {
        // Convert to edge
        if (element.startBinding && element.endBinding) {
          edges.push({
            id: element.id,
            fromNode: element.startBinding.elementId,
            toNode: element.endBinding.elementId,
            toEnd: element.type === 'arrow' ? 'arrow' : 'none',
          });
        }
      } else {
        // Convert to node
        nodes.push({
          id: element.id,
          type: this.mapExcalidrawType(element.type),
          x: element.x,
          y: element.y,
          width: element.width || 200,
          height: element.height || 100,
          text: element.text || element.type,
        });
      }
    }

    return { nodes, edges };
  }

  /**
   * Convert Draw.io format to JSON Canvas format
   * @param data - Draw.io data (parsed XML)
   * @returns Converted nodes and edges
   */
  convertDrawIO(data: Record<string, unknown>): {
    nodes: CanvasNode[];
    edges: CanvasEdge[];
  } {
    this.logger.debug('Converting Draw.io format');

    const cells = (data.cells || []) as DrawioCell[];
    const nodes: CanvasNode[] = [];
    const edges: CanvasEdge[] = [];

    for (const cell of cells) {
      if (cell.vertex) {
        // Convert vertex to node
        nodes.push({
          id: cell.id,
          type: 'text',
          x: cell.geometry?.x || 0,
          y: cell.geometry?.y || 0,
          width: cell.geometry?.width || 120,
          height: cell.geometry?.height || 60,
          text: cell.value || '',
        });
      } else if (cell.edge && cell.source && cell.target) {
        // Convert edge
        edges.push({
          id: cell.id,
          fromNode: cell.source,
          toNode: cell.target,
          toEnd: 'arrow',
        });
      }
    }

    return { nodes, edges };
  }

  /**
   * Get import history for a canvas
   * @param canvasId - Canvas ID
   * @param userId - User ID
   * @returns Import history list
   */
  async getImportHistory(canvasId: string, userId: string): Promise<ImportHistoryListDto> {
    this.logger.debug(`Getting import history for canvas ${canvasId}`);

    // Verify canvas access
    await this.getCanvasForImport(canvasId, userId);

    const [items, total] = await this.importHistoryRepository.findAndCount({
      where: { canvasId },
      order: { createdAt: 'DESC' },
      take: 50,
    });

    return {
      items: items.map(this.mapToHistoryItem),
      total,
    };
  }

  // ==================== Private Methods ====================

  private async getCanvasForImport(canvasId: string, userId: string): Promise<Canvas> {
    const canvas = await this.canvasRepository.findOne({
      where: { id: canvasId },
    });

    if (!canvas) {
      throw new NotFoundException(`Canvas with ID "${canvasId}" not found`);
    }

    // Only owner can import
    if (canvas.ownerId !== userId) {
      throw new NotFoundException(`Canvas with ID "${canvasId}" not found`);
    }

    return canvas;
  }

  private detectFormat(data: Record<string, unknown>): ImportSourceFormat {
    // Check for Excalidraw format
    if (data.type === 'excalidraw' || Array.isArray(data.elements)) {
      return ImportSourceFormat.EXCALIDRAW;
    }

    // Check for Draw.io format (has mxGraphModel or cells array from XML)
    if (data.mxGraphModel || data.diagram) {
      return ImportSourceFormat.DRAWIO;
    }

    // Check for JSON Canvas format (has nodes and edges arrays)
    if (Array.isArray(data.nodes) || Array.isArray(data.edges)) {
      return ImportSourceFormat.JSONCANVAS;
    }

    // Default to JSON
    return ImportSourceFormat.JSON;
  }

  private convertJsonCanvas(data: Record<string, unknown>): {
    nodes: CanvasNode[];
    edges: CanvasEdge[];
  } {
    const nodes = (data.nodes || []) as CanvasNode[];
    const edges = (data.edges || []) as CanvasEdge[];

    // Ensure all nodes have required fields
    const validatedNodes = nodes.map(node => ({
      id: node.id || crypto.randomUUID(),
      type: node.type || 'text',
      x: typeof node.x === 'number' ? node.x : 0,
      y: typeof node.y === 'number' ? node.y : 0,
      width: typeof node.width === 'number' ? node.width : 200,
      height: typeof node.height === 'number' ? node.height : 100,
      text: node.text,
      file: node.file,
      url: node.url,
      label: node.label,
      color: node.color,
      background: node.background,
      backgroundStyle: node.backgroundStyle,
    })) as CanvasNode[];

    // Ensure all edges have required fields
    const validatedEdges = edges.map(edge => ({
      id: edge.id || crypto.randomUUID(),
      fromNode: edge.fromNode,
      toNode: edge.toNode,
      fromSide: edge.fromSide,
      toSide: edge.toSide,
      fromEnd: edge.fromEnd,
      toEnd: edge.toEnd,
      color: edge.color,
      label: edge.label,
    })) as CanvasEdge[];

    return { nodes: validatedNodes, edges: validatedEdges };
  }

  private parseDrawioXml(xml: string): Record<string, unknown> {
    // Simple XML parsing for Draw.io format
    // In production, use a proper XML parser

    // #587: ReDoS 방지 — 입력 크기 제한 (5MB)
    const MAX_XML_BYTES = 5 * 1024 * 1024;
    if (Buffer.byteLength(xml, 'utf-8') > MAX_XML_BYTES) {
      throw new BadRequestException('Draw.io 파일이 너무 큽니다 (최대 5MB).');
    }

    try {
      const cells: DrawioCell[] = [];

      // Extract mxCell elements — [^>]* and [^<]* are linear; no catastrophic backtracking
      const cellRegex = /<mxCell([^>]*)(?:\/>|>([^<]*)<\/mxCell>)/g;
      let match;

      while ((match = cellRegex.exec(xml)) !== null) {
        const attrs = match[1];
        if (!attrs) continue;

        const cell: DrawioCell = {
          id: this.extractAttr(attrs, 'id') || crypto.randomUUID(),
        };

        if (attrs.includes('vertex="1"')) {
          cell.vertex = '1';
          cell.value = this.extractAttr(attrs, 'value');

          // Extract geometry — search only within a bounded slice after the current match
          const searchSlice = xml.substring(match.index, match.index + 512);
          const geoMatch = /<mxGeometry([^>]*)/.exec(searchSlice);
          const geoAttrs = geoMatch?.[1];
          if (geoAttrs) {
            cell.geometry = {
              x: parseFloat(this.extractAttr(geoAttrs, 'x') || '0'),
              y: parseFloat(this.extractAttr(geoAttrs, 'y') || '0'),
              width: parseFloat(this.extractAttr(geoAttrs, 'width') || '120'),
              height: parseFloat(this.extractAttr(geoAttrs, 'height') || '60'),
            };
          }
        } else if (attrs.includes('edge="1"')) {
          cell.edge = '1';
          cell.source = this.extractAttr(attrs, 'source');
          cell.target = this.extractAttr(attrs, 'target');
        }

        cells.push(cell);
      }

      return { cells };
    } catch (error) {
      this.logger.error(`Draw.io XML 파싱 실패: ${error instanceof Error ? error.message : error}`);
      throw new BadRequestException(
        'Draw.io 파일 형식이 올바르지 않습니다. 유효한 .drawio 또는 .xml 파일을 업로드해 주세요.',
      );
    }
  }

  private extractAttr(str: string, name: string): string | undefined {
    // #587: name은 내부 상수만 사용되므로 리터럴 매칭으로 처리 (동적 RegExp 생성 불필요)
    const idx = str.indexOf(`${name}="`);
    if (idx === -1) return undefined;
    const start = idx + name.length + 2; // skip `name="`
    const end = str.indexOf('"', start);
    return end === -1 ? undefined : str.substring(start, end);
  }

  private mapExcalidrawType(type: string): 'text' | 'file' | 'link' | 'group' {
    const typeMap: Record<string, 'text' | 'file' | 'link' | 'group'> = {
      rectangle: 'text',
      ellipse: 'text',
      diamond: 'text',
      text: 'text',
      image: 'file',
      frame: 'group',
    };
    return typeMap[type] || 'text';
  }

  private applyMergeStrategy(
    canvas: Canvas,
    newData: { nodes: CanvasNode[]; edges: CanvasEdge[] },
    strategy: MergeStrategy,
  ): { nodes: CanvasNode[]; edges: CanvasEdge[] } {
    switch (strategy) {
      case MergeStrategy.REPLACE:
        return newData;

      case MergeStrategy.APPEND: {
        // Generate new IDs to avoid conflicts
        const idMap = new Map<string, string>();

        const appendedNodes = newData.nodes.map(node => {
          const newId = `imported-${crypto.randomUUID()}`;
          idMap.set(node.id, newId);
          return { ...node, id: newId };
        });

        // Create a set of valid node IDs (both existing and newly appended)
        const validNodeIds = new Set<string>([
          ...canvas.nodes.map(n => n.id),
          ...appendedNodes.map(n => n.id),
        ]);

        // Map edge node references and filter out edges with invalid references
        const appendedEdges = newData.edges
          .map(edge => {
            const mappedFromNode = idMap.get(edge.fromNode) || edge.fromNode;
            const mappedToNode = idMap.get(edge.toNode) || edge.toNode;
            return {
              ...edge,
              id: `imported-${crypto.randomUUID()}`,
              fromNode: mappedFromNode,
              toNode: mappedToNode,
            };
          })
          .filter(edge => {
            const isValid = validNodeIds.has(edge.fromNode) && validNodeIds.has(edge.toNode);
            if (!isValid) {
              this.logger.warn(
                `Skipping edge ${edge.id}: references non-existent nodes ` +
                  `(fromNode: ${edge.fromNode}, toNode: ${edge.toNode})`,
              );
            }
            return isValid;
          });

        return {
          nodes: [...canvas.nodes, ...appendedNodes],
          edges: [...canvas.edges, ...appendedEdges],
        };
      }

      case MergeStrategy.MERGE: {
        // Merge by ID, update existing nodes, add new ones
        const mergedNodes = [...canvas.nodes];
        for (const node of newData.nodes) {
          const existingIndex = mergedNodes.findIndex(n => n.id === node.id);
          if (existingIndex >= 0) {
            mergedNodes[existingIndex] = node;
          } else {
            mergedNodes.push(node);
          }
        }

        // Create a set of all valid node IDs after merging
        const allNodeIds = new Set(mergedNodes.map(n => n.id));

        const mergedEdges = [...canvas.edges];
        for (const edge of newData.edges) {
          // Validate that both nodes exist before adding/updating edge
          if (!allNodeIds.has(edge.fromNode) || !allNodeIds.has(edge.toNode)) {
            this.logger.warn(
              `Skipping edge ${edge.id}: references non-existent nodes ` +
                `(fromNode: ${edge.fromNode}, toNode: ${edge.toNode})`,
            );
            continue;
          }

          const existingIndex = mergedEdges.findIndex(e => e.id === edge.id);
          if (existingIndex >= 0) {
            mergedEdges[existingIndex] = edge;
          } else {
            mergedEdges.push(edge);
          }
        }

        // Also filter existing edges that may reference deleted nodes
        const validMergedEdges = mergedEdges.filter(edge => {
          const isValid = allNodeIds.has(edge.fromNode) && allNodeIds.has(edge.toNode);
          if (!isValid) {
            this.logger.warn(`Removing orphaned edge ${edge.id}: references non-existent nodes`);
          }
          return isValid;
        });

        return { nodes: mergedNodes, edges: validMergedEdges };
      }

      default:
        return newData;
    }
  }

  private async createImportHistory(
    canvasId: string,
    userId: string,
    sourceType: ImportSourceType,
    sourceFormat: ImportSourceFormat,
    originalFilename?: string,
    fileSize?: number,
  ): Promise<ImportHistory> {
    return this.importHistoryRepository.create({
      canvasId,
      userId,
      sourceType,
      sourceFormat,
      ...(originalFilename === undefined ? {} : { originalFilename }),
      ...(fileSize === undefined ? {} : { fileSize }),
      status: ImportStatus.PROCESSING,
    });
  }

  private async completeImportHistory(
    history: ImportHistory,
    nodesImported: number,
    edgesImported: number,
  ): Promise<void> {
    history.status = ImportStatus.COMPLETED;
    history.nodesImported = nodesImported;
    history.edgesImported = edgesImported;
    history.importedAt = new Date();
    await this.importHistoryRepository.save(history);
  }

  private async failImportHistory(history: ImportHistory, errorMessage: string): Promise<void> {
    history.status = ImportStatus.FAILED;
    history.errorMessage = errorMessage;
    await this.importHistoryRepository.save(history);
  }

  private mapToHistoryItem(history: ImportHistory): ImportHistoryItemDto {
    return {
      id: history.id,
      sourceFormat: history.sourceFormat,
      originalFilename: history.originalFilename || undefined,
      fileSize: history.fileSize || undefined,
      status: history.status,
      nodesImported: history.nodesImported,
      edgesImported: history.edgesImported,
      errorMessage: history.errorMessage || undefined,
      createdAt: history.createdAt,
      importedAt: history.importedAt || undefined,
    };
  }
}
