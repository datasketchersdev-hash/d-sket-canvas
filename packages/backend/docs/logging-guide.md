# Backend Logging Guide

> **Source of truth** for log levels, patterns, and sensitive data masking across `packages/backend`.
> 모든 백엔드 모듈은 이 가이드를 따른다 (#1132).

## 1. Log Levels

NestJS `Logger`는 5단계를 지원한다 (`error / warn / log / debug / verbose`).
이 프로젝트에서는 다음과 같이 매핑한다.

| 레벨 | 메서드 | 용도 | 운영 노출 |
|------|--------|------|----------|
| **ERROR** | `logger.error(msg, stack?)` | 예외 발생, 외부 API 5xx, DB 실패, 데이터 정합성 깨짐 | 항상 (알림 대상) |
| **WARN**  | `logger.warn(msg)`  | 재시도 가능 실패, fallback 발동, circuit open, rate limit, 예상 못한 4xx 패턴 | 항상 |
| **INFO**  | `logger.log(msg)`   | 비즈니스 이벤트 (생성/저장/완료), 외부 호출 시작·종료, 모듈 부팅 상태 | prod 활성 |
| **DEBUG** | `logger.debug(msg)` | 단계별 진행 상황, 분기 추적, 캐시 hit/miss, 페이로드 요약 | prod 비활성 (env로 토글) |
| **TRACE** | `logger.verbose(msg)` | 토큰 단위·청크 단위 추적, 핫루프 내부 | dev 전용 |

### 레벨 선택 규칙

1. **ERROR vs WARN** — 사용자 흐름이 *실패로 끝났는가?* 가 기준.
   - ERROR: 사용자가 결과를 못 받음 / 데이터 손실 위험
   - WARN: fallback으로 회복했거나, 다음 시도에서 정상화될 수 있음
2. **INFO vs DEBUG** — 운영자가 *prod 로그에서 봐야 하는가?* 가 기준.
   - INFO: 누가/언제/무엇을 했는지 추적 필요한 비즈니스 이벤트
   - DEBUG: 디버깅용 내부 상태
3. **DEBUG vs TRACE** — 핫루프(per-token, per-chunk) 내부면 TRACE.

## 2. 모듈 타입별 패턴

### Service

```ts
@Injectable()
export class FooService {
  private readonly logger = new Logger(FooService.name);

  async doWork(userId: string, payload: Payload) {
    this.logger.log(`[${userId}] doWork start: itemCount=${payload.items.length}`);  // INFO

    try {
      const result = await this.externalCall(payload);
      this.logger.log(`[${userId}] doWork complete: durationMs=${result.duration}`); // INFO
      return result;
    } catch (err) {
      this.logger.error(`[${userId}] doWork failed`, err instanceof Error ? err.stack : err); // ERROR
      throw err;
    }
  }
}
```

**규칙**
- `[userId]` 또는 `[sessionId]` 같은 추적 ID를 항상 prefix로
- INFO는 시작과 종료 모두 로깅 (durationMs 포함하면 슬로우 쿼리 즉시 식별)
- ERROR 시 `err.stack` 두 번째 인자로 전달 (NestJS Logger는 stack을 별도 처리)

### Controller

```ts
@Controller('foo')
export class FooController {
  private readonly logger = new Logger(FooController.name);

  @Post()
  async create(@Req() req: Request, @Body() dto: CreateFooDto) {
    // 정상 경로는 service에서 INFO. controller는 *비정상* 만 로깅.
    if (!req.user) {
      this.logger.warn(`Unauthenticated request to POST /foo`); // WARN
      throw new UnauthorizedException();
    }
    return this.fooService.create(req.user.id, dto);
  }
}
```

**규칙**
- Controller는 service가 이미 로깅하는 정상 경로를 **중복 로깅하지 않는다**
- 인증/권한/검증 실패만 controller에서 WARN

### Gateway (WebSocket)

```ts
@WebSocketGateway()
export class FooGateway {
  private readonly logger = new Logger(FooGateway.name);

  handleConnection(client: Socket) {
    this.logger.log(`Client connected: socketId=${client.id} userId=${client.data.userId}`); // INFO
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: socketId=${client.id}`); // INFO
  }

  @SubscribeMessage('foo:event')
  async onEvent(@ConnectedSocket() client: Socket, @MessageBody() data: FooEvent) {
    this.logger.debug(`[${client.data.userId}] foo:event received`); // DEBUG (per-message는 DEBUG)
    // ...
  }
}
```

**규칙**
- 연결/해제는 INFO (operational visibility)
- 메시지별 처리는 DEBUG (메시지가 초당 수십개 들어올 수 있음)

## 3. 민감정보 마스킹

**절대 평문으로 로그에 남기지 않는다:**
- API key (BYOK 키, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, ...)
- 사용자 프롬프트 / 회의 transcript 본문
- 비밀번호, 토큰, refresh token, OAuth code
- 결제 카드번호, 주민번호
- 외부 사용자 이메일 본문 (가입자 자신의 메일은 식별 가능 정보로 일부 허용)

**유틸**: `src/common/utils/logger-mask.util.ts`

```ts
import { maskApiKey, hashUserInput, summarizeText } from '@/common/utils/logger-mask.util';

// API key — 앞 4자리 + 마지막 4자리만
this.logger.log(`BYOK key resolved: ${maskApiKey(apiKey)}`);
// → "sk-A...x9Kf (len=51)"

// 사용자 입력 — 해시 + 길이만
this.logger.log(`Prompt received: ${hashUserInput(prompt)}`);
// → "sha256:a3f9...e21c (len=842)"

// 텍스트 요약 (디버그용, prod에서는 비활성)
this.logger.debug(`Transcript: ${summarizeText(transcript, 60)}`);
// → "오늘 회의에서는 1분기 매출 결과를... [+1240 chars]"
```

### 금지 패턴

```ts
// ❌ 절대 금지
this.logger.log(`User prompt: ${prompt}`);
this.logger.debug(`API key: ${apiKey}`);
this.logger.error(`Auth failed for ${user.email} with password ${password}`);

// ✅ 올바른 형태
this.logger.log(`User prompt: ${hashUserInput(prompt)}`);
this.logger.debug(`API key: ${maskApiKey(apiKey)}`);
this.logger.error(`Auth failed for userId=${user.id}`);
```

## 4. 추적 ID 컨벤션

| 컨텍스트 | Prefix |
|---------|--------|
| 사용자 흐름 | `[${userId}]` |
| 회의 세션 | `[${sessionId}]` |
| 캔버스 작업 | `[canvas=${canvasId}]` |
| AI 생성 | `[gen=${requestId}]` (있을 시) |
| 외부 호출 | `[${provider}]` (e.g. `[openai]`, `[claude]`) |

여러 ID를 함께: `[${sessionId}][${userId}]`

## 5. 외부 호출 (Circuit Breaker, Fallback) 패턴

```ts
async callProvider(prompt: string) {
  this.logger.log(`[${this.name}] callApi start: promptLen=${prompt.length}`);  // INFO

  try {
    const result = await this.provider.call(prompt);
    this.logger.log(`[${this.name}] callApi success: tokens=${result.tokens} durationMs=${result.duration}`); // INFO
    return result;
  } catch (err) {
    if (this.isProxyError(err)) {
      this.logger.warn(
        `[${this.name}] callApi proxy error — falling back. ` +
        `error=${err.name}(${err.code ?? '?'}) circuitState=${this.breaker.getState()}`
      ); // WARN — fallback 발동
      return this.fallback.call(prompt);
    }
    this.logger.error(`[${this.name}] callApi failed (non-recoverable)`, err.stack); // ERROR
    throw err;
  }
}
```

## 6. 레벨 환경 설정

prod에서 DEBUG/TRACE는 비활성이 기본. 트러블슈팅 시 임시 토글:

```bash
# K8s deployment 환경변수
LOG_LEVELS="error,warn,log,debug"  # debug 활성
```

`main.ts` 에서 `app.useLogger(new Logger())` 시 `process.env.LOG_LEVELS` 파싱.

## 7. 적용 현황

| 모듈 | 레벨 정리 완료 | 마스킹 적용 | 이슈 |
|------|--------------|-----------|------|
| `ai/` | ✅ | ✅ | #1132 |
| `meeting/structuring/` | ✅ | ✅ | #1132 |
| `auth/` | ⏳ | ⏳ | TBD |
| `canvas/` | ⏳ | ⏳ | TBD |
| `credit/` | ⏳ | ⏳ | TBD |

## 8. 체크리스트 — 새 모듈 작성 시

- [ ] `private readonly logger = new Logger(ClassName.name)` 선언
- [ ] 비즈니스 이벤트 진입/종료 → INFO
- [ ] 단계별 분기·캐시 → DEBUG
- [ ] fallback 발동 → WARN (이유 포함)
- [ ] 사용자 흐름 실패 → ERROR (stack 포함)
- [ ] 사용자 입력·API key는 `logger-mask.util` 사용
- [ ] 추적 ID prefix (`[sessionId]` 등) 일관 적용
- [ ] 핫루프 내부 로그는 TRACE 또는 sampling 적용
