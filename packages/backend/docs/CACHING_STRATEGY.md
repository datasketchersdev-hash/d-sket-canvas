# 캐싱 전략 (Caching Strategy)

## 개요

D-Sket Canvas 백엔드는 Redis 기반의 캐싱 전략을 통해 성능을 최적화합니다. 자주 조회되는 데이터를 캐시하여 데이터베이스 부하를 줄이고 응답 속도를 개선합니다.

## 아키텍처

### 캐시 레이어

```
Client → API → Cache → Database
              ↓ (miss)
           Database
```

### 사용 기술

- **Redis**: 캐시 저장소 (ioredis)
- **cache-manager**: NestJS 캐시 추상화
- **TTL**: 자동 만료 (Time To Live)

## 캐싱 대상

### 1. 사용자 정보 (User Profile)

**캐시 키**: `user:profile:{userId}`
**TTL**: 15분 (900초)
**적용 위치**: `AuthService.getUserById()`

```typescript
// 캐시 적용 예시
const user = await cacheService.getOrSet(
  CacheKeys.userProfile(userId),
  () => userRepository.findOne({ where: { id: userId } }),
  900,
);
```

**무효화 시점**:
- 사용자 정보 업데이트 시
- 사용자 등록 시 (자동 캐시)

### 2. 워크스페이스 (Workspace)

**캐시 키 패턴**:
- 상세 정보: `workspace:{workspaceId}`
- 통계 정보: `workspace:stats:{workspaceId}`
- 멤버 목록: `workspace:members:{workspaceId}`
- 사용자별 목록: `user:{userId}:workspaces:{page}:...`

**TTL**: 15분 (900초)
**적용 위치**: `WorkspaceService`

**무효화 시점**:
- 워크스페이스 생성/수정/삭제
- 멤버 추가/제거/역할 변경
- 캔버스 추가/삭제 (통계 변경)

### 3. 캔버스 (Canvas)

**캐시 키 패턴**:
- 상세 정보: `canvas:detail:{canvasId}:{userId}`
- 목록: `canvas:list:{userId}:...`

**TTL**: 5분 (300초)
**적용 위치**: `CanvasService.findOne()`

**무효화 시점**:
- 캔버스 수정/삭제
- 노드/엣지 업데이트
- 폴더 이동

### 4. 권한 정보 (Permissions)

**캐시 키 패턴**:
- 캔버스 권한: `permission:canvas:{canvasId}:{userId}`
- 팀 권한: `permission:team:{teamId}:{userId}`
- 효과적 권한: `permission:canvas:{canvasId}:{userId}:effective`

**TTL**: 5분 (300초)
**적용 위치**: `PermissionService`

**무효화 시점**:
- 권한 부여/회수
- 팀 멤버십 변경
- 워크스페이스 멤버십 변경

### 5. 폴더 트리 (Folder Tree)

**캐시 키**: `folder:tree:{workspaceId}`
**TTL**: 5분 (300초)
**적용 위치**: `FolderService.getTree()`

**무효화 시점**:
- 폴더 생성/수정/삭제/이동
- 폴더 구조 변경

### 6. 템플릿 (Templates)

**캐시 키 패턴**:
- 상세 정보: `template:detail:{templateId}`
- 목록: `template:list:{category}:...`

**TTL**:
- 상세: 24시간 (86400초)
- 목록: 12시간 (43200초)

**적용 위치**: `TemplateService`

**무효화 시점**:
- 템플릿 생성/수정/삭제
- 카테고리 변경

## TTL 설정 기준

| 데이터 타입 | TTL | 이유 |
|------------|-----|------|
| 사용자 프로필 | 15분 | 중간 빈도로 변경, 자주 조회 |
| 워크스페이스 | 15분 | 중간 빈도로 변경 |
| 워크스페이스 통계 | 1시간 | 정확성보다 성능 우선 |
| 캔버스 | 5분 | 빈번한 수정 예상 |
| 권한 정보 | 5분 | 보안 중요, 짧은 TTL |
| 폴더 트리 | 5분 | 구조 변경 시 빠른 반영 |
| 템플릿 | 24시간 | 거의 변경되지 않음 |

## 캐시 무효화 전략

### 1. 직접 무효화 (Direct Invalidation)

특정 키를 명시적으로 삭제합니다.

```typescript
await cacheService.del(CacheKeys.userProfile(userId));
```

### 2. 패턴 무효화 (Pattern-based Invalidation)

와일드카드를 사용하여 여러 키를 한 번에 삭제합니다.

```typescript
await cacheService.delByPattern(`canvas:detail:${canvasId}:*`);
```

### 3. 네임스페이스 무효화 (Namespace Invalidation)

특정 네임스페이스의 모든 캐시를 삭제합니다.

```typescript
await cacheConfigService.invalidateNamespace(CACHE_NAMESPACES.WORKSPACE);
```

## 캐시 키 네이밍 규칙

### 구조

```
{namespace}:{resource}:{id}:{subresource}:{params}
```

### 예시

```
user:profile:user-123
workspace:members:ws-456
canvas:detail:canvas-789:user-123
permission:canvas:canvas-789:user-123:effective
```

### 규칙

1. 소문자 사용
2. 콜론(`:`)으로 구분
3. 네임스페이스를 항상 첫 번째에 배치
4. ID는 구체적으로 명시
5. 쿼리 파라미터는 순서대로 추가

## 모니터링

### 캐시 통계 엔드포인트

```bash
GET /api/v1/health/cache
```

**응답 예시**:

```json
{
  "keys": 1234,
  "memory": "45.6MB",
  "hitRate": 87.5,
  "namespaceStats": {
    "canvas": 456,
    "user": 123,
    "workspace": 89,
    "permission": 234,
    "folder": 67,
    "template": 45
  }
}
```

### 주요 메트릭

- **Hit Rate**: 캐시 히트율 (목표: 80% 이상)
- **Keys**: 전체 캐시 키 수
- **Memory**: 메모리 사용량
- **Namespace Stats**: 네임스페이스별 키 수

## 캐시 워밍 (Cache Warming)

애플리케이션 시작 시 자주 사용되는 데이터를 미리 캐시합니다.

### 워밍 대상

1. 공식 템플릿 목록
2. 시스템 설정
3. 자주 사용되는 워크스페이스

### 구현

```typescript
cacheConfigService.registerWarmingStrategy({
  namespace: CACHE_NAMESPACES.TEMPLATE,
  priority: 1,
  warmOnStartup: true,
  warmIntervalSeconds: 3600, // 1시간마다 재워밍
  maxItems: 100,
  warmFunction: async () => {
    // 워밍 로직
  },
});
```

## 성능 최적화 팁

### 1. 캐시 크기 관리

- 큰 객체는 캐시하지 않기 (예: 전체 캔버스 데이터)
- 필요한 필드만 선택하여 캐시
- 압축 옵션 활용 (`enableCompression: true`)

### 2. 캐시 패턴

**좋은 예**:
```typescript
// 작은 단위로 캐싱
const user = await cacheService.get(CacheKeys.userProfile(userId));
const permissions = await cacheService.get(CacheKeys.userPermissions(userId, resourceType, resourceId));
```

**나쁜 예**:
```typescript
// 너무 큰 데이터 캐싱
const allUsers = await cacheService.get('all:users'); // ❌
```

### 3. TTL 설정

- 자주 변경되는 데이터: 짧은 TTL (5분)
- 거의 변경되지 않는 데이터: 긴 TTL (1시간 이상)
- 보안 관련 데이터: 짧은 TTL (5분 이하)

### 4. 무효화 전략

```typescript
// 업데이트 시 즉시 무효화
async updateWorkspace(id: string, dto: UpdateDto) {
  await workspaceRepository.save(workspace);

  // 관련 캐시 모두 무효화
  await Promise.all([
    cacheService.del(CacheKey.workspace.byId(id)),
    cacheService.del(CacheKey.workspace.stats(id)),
    cacheService.delByPattern(`user:*:workspaces:*`),
  ]);
}
```

## 트러블슈팅

### 캐시 미스율이 높은 경우

1. TTL이 너무 짧은지 확인
2. 무효화가 너무 자주 일어나는지 확인
3. 캐시 키가 제대로 생성되는지 확인

### 메모리 사용량이 높은 경우

1. 캐시되는 데이터 크기 확인
2. TTL 재조정
3. 압축 옵션 활성화
4. 최대 캐시 크기 설정

### 캐시 일관성 문제

1. 무효화 로직 검토
2. 트랜잭션 후 무효화 확인
3. 이벤트 기반 무효화 고려

## 환경 변수

```env
# Redis 캐시 설정
REDIS_CACHE_HOST=localhost
REDIS_CACHE_PORT=6379
REDIS_CACHE_PASSWORD=
REDIS_CACHE_DB=1

# 캐시 TTL 설정 (초 단위)
CACHE_DEFAULT_TTL=300
CACHE_TTL_CANVAS_LIST=300
CACHE_TTL_CANVAS_DETAIL=300
CACHE_TTL_TEMPLATE_LIST=3600
CACHE_TTL_FOLDER_TREE=300
CACHE_TTL_USER_PROFILE=900
CACHE_TTL_PERMISSIONS=600

# 캐시 기타 설정
CACHE_KEY_PREFIX=dsket:cache:
CACHE_COMPRESSION=false
CACHE_MAX_SIZE=0
```

## 참고 자료

- [Redis Best Practices](https://redis.io/docs/manual/patterns/)
- [NestJS Caching](https://docs.nestjs.com/techniques/caching)
- [cache-manager Documentation](https://github.com/node-cache-manager/node-cache-manager)
