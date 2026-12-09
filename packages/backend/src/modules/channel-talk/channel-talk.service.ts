import { operatorEndpoint, operatorFetch } from '../../common/config/operator-endpoint';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import axios from 'axios';

const CHANNEL_TALK_API_BASE = 'https://api.channel.io/open/v6';
const BOT_NAME = 'D-SKET 지원봇';

/**
 * 하드 차단 키워드 목록.
 * 하나라도 포함되면 Claude 호출 없이 즉시 에스컬레이션.
 */
const HARD_BLOCK_KEYWORDS = [
  // 결제
  '결제 오류',
  '환불',
  '이중청구',
  '취소 안됨',
  '카드 오류',
  // 보안
  '계정 해킹',
  '비밀번호 바뀜',
  '무단 접근',
  '개인정보 유출',
  // 장애
  '데이터 사라짐',
  '서비스 안됨',
  '전체 오류',
  '접속 불가',
  // 감정/법적
  '욕설',
  '환불 안해주면',
  '법적 조치',
  '소비자원',
  // 욕설 (한국어 기본 필터)
  '씨발',
  '개새끼',
  '미친놈',
  '꺼져',
];

const ESCALATION_MESSAGE =
  '해당 문의는 전문 담당자가 직접 도움드려야 합니다. 지금 바로 연결해 드릴게요. 잠시만 기다려주세요. 🙏';

const SYSTEM_PROMPT = `당신은 D-SKET Canvas 고객 지원 AI입니다.

[역할]
- D-SKET Canvas 사용자의 문의에 친절하고 명확하게 답변합니다.
- 아래 FAQ를 우선 참고하여 답변하며, 해당 내용이 없을 경우 솔직히 모른다고 안내하고 담당자 연결을 제안합니다.

[톤 & 매너]
- 한국어로 답변합니다.
- 친근하되 전문적인 톤을 유지합니다.
- 답변은 간결하게, 3~5문장 이내로 작성합니다.

[절대 처리하지 않는 요청 — 즉시 담당자 연결]
- 결제 오류, 환불 요청
- 계정 도용, 보안 사고 의심
- 서비스 장애 / 데이터 손실
- 고객이 화가 난 상태 (욕설, 강한 불만 표현)
- 법적 분쟁, 계약 관련

위 항목 감지 시 반드시 아래 문구로만 응답하세요 (다른 말 추가 금지):
"ESCALATE"

[FAQ 지식베이스]

=== D-SKET Canvas FAQ ===

[요금제]
Q: 요금제 종류와 차이가 뭔가요?
A: Free(무료)는 캔버스 3개·팀원 2명·월 5회 내보내기 제한이 있습니다. Pro는 월 9,900원/인으로 무제한 사용 가능하며, Enterprise는 연 200,000~250,000원/인으로 전담 CSM과 SLA 보장이 포함됩니다.

Q: 볼륨 할인 있나요?
A: Enterprise 플랜에서 200인 이상 시 최대 20% 볼륨 할인을 협의할 수 있습니다. support@d-sket.com으로 문의해 주세요.

Q: 구독 취소하면 어떻게 되나요?
A: 취소해도 결제 기간 종료일까지 유료 기능을 사용할 수 있습니다.

[기능 사용]
Q: 자동 저장 되나요?
A: 네, 모든 변경사항은 실시간 자동 저장됩니다.

Q: 실수로 삭제했어요.
A: Ctrl+Z (Mac: Cmd+Z)로 실행 취소하거나, 유료 플랜의 버전 기록 기능으로 이전 상태를 복구할 수 있습니다.

Q: 템플릿은 어디 있나요?
A: 새 캔버스 생성 시 템플릿 갤러리에서 선택하거나, 에디터 상단 [템플릿] 메뉴에서 불러올 수 있습니다.

Q: 캔버스 몇 개까지 만들 수 있나요?
A: Free는 3개, Pro와 Enterprise는 무제한입니다.

[협업 / 공유]
Q: 팀원 초대 방법은?
A: 워크스페이스 설정 → [팀원 초대]에서 이메일로 초대하거나 초대 링크를 복사해 공유하면 됩니다.

Q: 동시 편집 되나요?
A: 네, 실시간 동시 편집을 지원하며 팀원의 커서가 표시됩니다.

Q: 권한 설정 가능한가요?
A: 멤버별로 뷰어 / 편집자 / 관리자 권한을 개별 설정할 수 있습니다.

[내보내기]
Q: 어떤 형식으로 내보낼 수 있나요?
A: PNG, PDF, SVG 형식을 지원합니다. 고해상도(2x/3x)는 유료 플랜에서 지원됩니다.

[문제 해결]
Q: 캔버스가 느려요.
A: 브라우저 캐시 삭제 후 재접속을 시도해 주세요. 지속되면 고객지원으로 문의해 주세요.

Q: 모바일에서 쓸 수 있나요?
A: 모바일 브라우저 접속은 가능하지만 최적 환경은 데스크탑입니다. 앱은 추후 출시 예정입니다.`;

@Injectable()
export class ChannelTalkService {
  private readonly logger = new Logger(ChannelTalkService.name);
  private readonly anthropic: Anthropic | null = null;
  private readonly channelTalkApiSecret: string;
  private readonly model: string;

  private readonly channelId: string;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('ANTHROPIC_API_KEY');
    const baseURL = operatorEndpoint(this.configService.get<string>('ANTHROPIC_BASE_URL'));
    // CHANNEL_TALK_API_SECRET: X-Access-Token used when calling Channel Talk Open API
    this.channelTalkApiSecret = this.configService.get<string>('CHANNEL_TALK_API_SECRET', '');
    // CHANNEL_TALK_CHANNEL_ID: used for team assignment in escalation
    this.channelId = this.configService.get<string>('CHANNEL_TALK_CHANNEL_ID', '');
    this.model = this.configService.get<string>('ANTHROPIC_MODEL', 'claude-opus-4-5');

    if (apiKey && baseURL) {
      this.anthropic = new Anthropic({ apiKey, baseURL, fetch: operatorFetch });
    } else {
      this.logger.warn('Anthropic endpoint or API key not configured — Claude CS bot disabled');
    }
  }

  /**
   * 메인 처리 진입점.
   * type === 'userMessage'인 경우에만 처리.
   * Errors are caught and logged — webhook always returns 200 for graceful degradation.
   */
  async handleWebhook(payload: {
    type: string;
    entity: { id: string; chatId: string; text: string; createdAt: number };
    refers?: { user?: { id: string; name?: string; email?: string } };
  }): Promise<void> {
    if (payload.type !== 'userMessage') {
      this.logger.debug(`Ignored webhook type: ${payload.type}`);
      return;
    }

    const chatId = payload.entity?.chatId;
    const text = payload.entity?.text;

    if (!chatId || typeof text !== 'string') {
      this.logger.warn(`[ChannelTalk] Invalid payload — missing chatId or text`);
      return;
    }

    const userName = payload.refers?.user?.name ?? '고객';

    this.logger.log(`[ChannelTalk] chatId=${chatId} user=${userName} text="${text.slice(0, 80)}"`);

    try {
      // 1. 하드 차단 키워드 체크
      if (this.isHardBlocked(text)) {
        this.logger.warn(`[ChannelTalk] Hard block triggered: chatId=${chatId}`);
        await this.escalate(chatId, '하드 차단 키워드');
        return;
      }

      // 2. Claude API 호출
      const claudeReply = await this.callClaude(text, userName);

      // 3. ESCALATE 응답 처리
      if (!claudeReply || claudeReply.trim() === 'ESCALATE') {
        await this.escalate(chatId, 'Claude 에스컬레이션 판단');
        return;
      }

      // 4. Channel Talk로 응답 전송
      await this.sendMessage(chatId, claudeReply);
    } catch (err) {
      // Graceful degradation: log but do not propagate — webhook must return 200
      this.logger.error(
        `[ChannelTalk] Unhandled error processing chatId=${chatId}: ${err instanceof Error ? err.message : err}`,
        err instanceof Error ? err.stack : undefined,
      );
    }
  }

  /**
   * 하드 차단 키워드 포함 여부 확인.
   */
  private isHardBlocked(text: string): boolean {
    return HARD_BLOCK_KEYWORDS.some(kw => text.includes(kw));
  }

  /**
   * Claude API 호출.
   * 에스컬레이션이 필요하면 'ESCALATE' 반환.
   */
  private async callClaude(userMessage: string, userName: string): Promise<string | null> {
    if (!this.anthropic) {
      this.logger.warn('Claude not configured, skipping AI response');
      return null;
    }

    try {
      const response = await this.anthropic.messages.create({
        model: this.model,
        max_tokens: 512,
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: 'user',
            content: `[고객 이름: ${userName}]\n${userMessage}`,
          },
        ],
      });

      const content = response.content[0];
      if (content?.type === 'text') {
        return content.text.trim();
      }
      return null;
    } catch (err) {
      this.logger.error(`Claude API error: ${(err as Error).message}`);
      return null;
    }
  }

  /**
   * Channel Talk Open API로 메시지 전송.
   */
  private async sendMessage(chatId: string, text: string): Promise<void> {
    if (!this.channelTalkApiSecret) {
      this.logger.warn('CHANNEL_TALK_API_SECRET not set — skipping message send');
      return;
    }

    try {
      await axios.post(
        `${CHANNEL_TALK_API_BASE}/user-chats/${chatId}/messages`,
        { botName: BOT_NAME, plainText: text },
        {
          headers: {
            'X-Access-Token': this.channelTalkApiSecret,
            'Content-Type': 'application/json',
          },
          timeout: 10_000,
        },
      );
      this.logger.log(`[ChannelTalk] Message sent to chatId=${chatId}`);
    } catch (err) {
      this.logger.error(`[ChannelTalk] Failed to send message: ${(err as Error).message}`);
    }
  }

  /**
   * 에스컬레이션 처리:
   * 1. 에스컬레이션 메시지 고객에게 전송
   * 2. 해당 채팅에 에스컬레이션 태그 부착
   * 3. 봇 비활성화 (Channel Talk Open API)
   */
  private async escalate(chatId: string, reason: string): Promise<void> {
    this.logger.warn(`[ChannelTalk] Escalating chatId=${chatId} reason="${reason}"`);

    // 1. 에스컬레이션 메시지 전송
    await this.sendMessage(chatId, ESCALATION_MESSAGE);

    if (!this.channelTalkApiSecret) return;

    // 2. 에스컬레이션 태그 부착
    try {
      await axios.put(
        `${CHANNEL_TALK_API_BASE}/user-chats/${chatId}/tags`,
        { tags: ['에스컬레이션'] },
        {
          headers: {
            'X-Access-Token': this.channelTalkApiSecret,
            'Content-Type': 'application/json',
          },
          timeout: 10_000,
        },
      );
    } catch (err) {
      this.logger.warn(`[ChannelTalk] Tag attach failed: ${(err as Error).message}`);
    }

    // 3. 봇 비활성화 + 팀원 배정 (채팅 라우팅을 팀원에게 넘김)
    try {
      const patchBody: Record<string, unknown> = { botDisabled: true };
      // CHANNEL_TALK_CHANNEL_ID 설정된 경우 해당 팀에 배정
      if (this.channelId) {
        patchBody['assignee'] = { channelId: this.channelId };
      }

      await axios.put(`${CHANNEL_TALK_API_BASE}/user-chats/${chatId}`, patchBody, {
        headers: {
          'X-Access-Token': this.channelTalkApiSecret,
          'Content-Type': 'application/json',
        },
        timeout: 10_000,
      });
    } catch (err) {
      this.logger.warn(`[ChannelTalk] Bot disable failed: ${(err as Error).message}`);
    }
  }
}
