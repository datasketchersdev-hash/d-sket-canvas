import { Injectable, Logger, HttpStatus, NotFoundException } from '@nestjs/common';
import { BusinessException, ErrorCode } from '../../../common/errors';
import { CanvasSerializerService } from './canvas-serializer.service';
import { ReportGenerationService } from './report-generation.service';
import { CreditService } from '../../credit/credit.service';
import { PermissionService } from '../../permission/permission.service';
import { CanvasService } from '../../canvas/canvas.service';
import { CanvasNode, CanvasEdge } from '../../../entities';
import { CanvasPermissionRole } from '../../../entities/canvas-permission.entity';
import { ReportOutputType, ReportLanguage, GenerateReportResponseDto, ReportPreviewDto } from '../dto';
import { ReportPreviewQueryDto } from '../dto';
import { GenerateReportDto } from '../dto';

type ReportSource = 'canvas_report' | 'canvas_report_stream';

interface ResolvedReportContext {
  canvasId: string;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  serializedCanvas: string;
  truncated: boolean;
  includedNodeCount: number;
  nodeCount: number;
  edgeCount: number;
}

@Injectable()
export class CanvasReportService {
  private readonly logger = new Logger(CanvasReportService.name);

  constructor(
    private readonly canvasService: CanvasService,
    private readonly canvasSerializerService: CanvasSerializerService,
    private readonly reportGenerationService: ReportGenerationService,
    private readonly creditService: CreditService,
    private readonly permissionService: PermissionService,
  ) {}

  async generateReport(
    canvasId: string,
    userId: string,
    dto: GenerateReportDto,
    source: ReportSource,
  ): Promise<GenerateReportResponseDto> {
    const context = await this.resolveReportContext(canvasId, userId);
    const outputType = dto.outputType;
    const language = this.resolveReportLanguage(dto.language);

    const estimatedCredits = this.reportGenerationService.estimateCredits(
      outputType,
      context.nodeCount,
    );
    const hasCredits = await this.creditService.hasEnoughCredits(userId, estimatedCredits);
    if (!hasCredits) {
      const currentBalance = await this.creditService.getBalance(userId);
      throw new BusinessException(
        ErrorCode.CREDIT_INSUFFICIENT,
        'Insufficient credits',
        HttpStatus.PAYMENT_REQUIRED,
        { requiredCredits: estimatedCredits, currentBalance },
      );
    }

    const result = await this.reportGenerationService.generateReport({
      serializedCanvas: context.serializedCanvas,
      outputType,
      language,
      context: dto.context,
      nodeCount: context.includedNodeCount,
      userId,
    });

    await this.creditService.deductCredits(
      userId,
      result.creditsUsed,
      'AI 보고서 생성',
      {
        source,
        canvasId,
        outputType,
      },
    );

    this.logger.log(
      `Canvas report generated: canvasId=${canvasId}, type=${outputType}, credits=${result.creditsUsed}, userId=${userId}`,
    );

    return {
      content: result.content,
      creditsUsed: result.creditsUsed,
      serializedCanvas: context.serializedCanvas,
      truncated: context.truncated,
      includedNodeCount: context.includedNodeCount,
      metadata: {
        nodeCount: context.nodeCount,
        edgeCount: context.edgeCount,
        outputType,
        language,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        durationMs: result.durationMs,
        provider: (result.provider as 'claude' | 'openai') ?? 'claude',
      },
    };
  }

  async getReportPreview(
    canvasId: string,
    userId: string,
    query: ReportPreviewQueryDto,
  ): Promise<ReportPreviewDto> {
    const context = await this.resolveReportContext(canvasId, userId);
    const outputType = query.outputType ?? ReportOutputType.SUMMARY;
    const estimatedCredits = this.reportGenerationService.estimateCredits(
      outputType,
      context.includedNodeCount,
    );

    return {
      serializedCanvas: context.serializedCanvas,
      estimatedCredits,
      nodeCount: context.nodeCount,
      edgeCount: context.edgeCount,
      truncated: context.truncated,
      includedNodeCount: context.includedNodeCount,
    };
  }

  private async resolveReportContext(
    canvasId: string,
    userId: string,
  ): Promise<ResolvedReportContext> {
    const canvas = await this.canvasService.findById(canvasId);
    if (!canvas) {
      throw new NotFoundException(`Canvas ${canvasId} not found`);
    }

    const canView =
      canvas.ownerId === userId ||
      canvas.isPublic ||
      (await this.permissionService.checkCanvasPermission(
        userId,
        canvasId,
        CanvasPermissionRole.VIEWER,
      ));
    if (!canView) {
      throw new BusinessException(
        ErrorCode.CANVAS_ACCESS_DENIED,
        'Canvas access denied',
        HttpStatus.FORBIDDEN,
      );
    }

    const nodes = canvas.nodes ?? [];
    const edges = canvas.edges ?? [];
    if (nodes.length === 0) {
      throw new BusinessException(
        ErrorCode.CANVAS_EMPTY,
        'Canvas is empty. Please add nodes before retrying.',
      );
    }

    const { text: serializedCanvas, truncated, includedNodeCount } =
      this.canvasSerializerService.serialize(nodes, edges);

    return {
      canvasId,
      nodes,
      edges,
      serializedCanvas,
      truncated,
      includedNodeCount,
      nodeCount: nodes.length,
      edgeCount: edges.length,
    };
  }

  private resolveReportLanguage(value: string | undefined): ReportLanguage {
    if (value && Object.values(ReportLanguage).includes(value as ReportLanguage)) {
      return value as ReportLanguage;
    }
    return ReportLanguage.KO;
  }
}
