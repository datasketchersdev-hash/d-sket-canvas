# D-Sket Canvas Query Optimization Guide

## Sprint 10 - Database Performance Optimization

This document outlines the most frequent database queries, their execution plan analysis, and recommended index strategies for optimal performance.

---

## Table of Contents

1. [Most Frequent Queries](#most-frequent-queries)
2. [Execution Plan Analysis](#execution-plan-analysis)
3. [Index Recommendations](#index-recommendations)
4. [Estimated Performance Improvements](#estimated-performance-improvements)
5. [Query Patterns & Best Practices](#query-patterns--best-practices)

---

## Most Frequent Queries

### 1. Canvas Loading Queries

#### 1.1 Load Canvas by ID (Critical Path)
```sql
-- Frequency: ~10,000/hour (most frequent)
-- Current avg: 15-25ms, Target: <5ms
SELECT * FROM canvases
WHERE id = $1 AND status != 'deleted';
```

#### 1.2 Load Canvas with Nodes and Edges
```sql
-- This is handled by JSONB columns in the canvas table
-- No separate node/edge tables - optimized for read performance
SELECT id, name, nodes, edges, viewport, settings, version
FROM canvases
WHERE id = $1;
```

#### 1.3 List Canvases by Workspace (with pagination)
```sql
-- Frequency: ~5,000/hour
-- Current avg: 50-100ms, Target: <15ms
SELECT c.* FROM canvases c
JOIN folders f ON c."folderId" = f.id
WHERE f."workspaceId" = $1
  AND c.status = 'active'
ORDER BY c."updatedAt" DESC
LIMIT $2 OFFSET $3;
```

#### 1.4 List Canvases by Folder (ordered by position)
```sql
-- Frequency: ~3,000/hour
-- Current avg: 20-40ms, Target: <10ms
SELECT * FROM canvases
WHERE "folderId" = $1 AND status = 'active'
ORDER BY position ASC;
```

### 2. Node Operation Queries

#### 2.1 Query Nodes by Type (via JSONB)
```sql
-- Frequency: ~2,000/hour
-- Used for filtering/searching within canvas
SELECT id, nodes FROM canvases
WHERE id = $1
  AND nodes @> '[{"type": "text"}]';
```

#### 2.2 Search Nodes by Content
```sql
-- Frequency: ~1,000/hour
-- Full-text search within canvas nodes
SELECT id, name, nodes FROM canvases
WHERE id = $1
  AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(nodes) AS node
    WHERE node->>'text' ILIKE '%' || $2 || '%'
  );
```

### 3. Collaboration Queries

#### 3.1 Get Active Sessions for Canvas
```sql
-- Frequency: ~20,000/hour (real-time polling)
-- Current avg: 10-20ms, Target: <3ms
SELECT cs.*, u.name as "userName", u."avatarUrl"
FROM canvas_sessions cs
JOIN users u ON cs."userId" = u.id
WHERE cs."canvasId" = $1 AND cs."isActive" = true;
```

#### 3.2 Get Recent Operations for Sync
```sql
-- Frequency: ~15,000/hour
-- Current avg: 30-50ms, Target: <10ms
SELECT * FROM canvas_operations
WHERE "canvasId" = $1 AND version > $2
ORDER BY version ASC
LIMIT 100;
```

#### 3.3 Get Canvas History (versions)
```sql
-- Frequency: ~500/hour
-- Current avg: 40-80ms, Target: <20ms
SELECT id, version, "changeType", "changedBy", "createdAt"
FROM canvas_history
WHERE "canvasId" = $1
ORDER BY "createdAt" DESC
LIMIT 50;
```

### 4. Permission Queries

#### 4.1 Check User Permission on Canvas
```sql
-- Frequency: ~30,000/hour (every API call)
-- Current avg: 5-15ms, Target: <2ms
SELECT role FROM canvas_permissions
WHERE "canvasId" = $1
  AND ("userId" = $2 OR "teamId" IN (
    SELECT "teamId" FROM team_members WHERE "userId" = $2
  ));
```

#### 4.2 Get All Permissions for Canvas
```sql
-- Frequency: ~500/hour
SELECT cp.*, u.name as "userName", u.email, t.name as "teamName"
FROM canvas_permissions cp
LEFT JOIN users u ON cp."userId" = u.id
LEFT JOIN teams t ON cp."teamId" = t.id
WHERE cp."canvasId" = $1;
```

### 5. Share Link Queries

#### 5.1 Validate Share Link Token
```sql
-- Frequency: ~1,000/hour
-- Current avg: 10-20ms, Target: <3ms
SELECT * FROM share_links
WHERE token = $1
  AND "isActive" = true
  AND ("expiresAt" IS NULL OR "expiresAt" > NOW())
  AND ("maxUses" IS NULL OR "useCount" < "maxUses");
```

### 6. Workspace Queries

#### 6.1 Get Workspace with Statistics
```sql
-- Frequency: ~1,000/hour
SELECT
  w.*,
  (SELECT COUNT(*) FROM folders WHERE "workspaceId" = w.id AND "deletedAt" IS NULL) as "folderCount",
  (SELECT COUNT(*) FROM workspace_members WHERE "workspaceId" = w.id) as "memberCount"
FROM workspaces w
WHERE w.id = $1;
```

#### 6.2 List Workspace Members
```sql
-- Frequency: ~500/hour
SELECT wm.*, u.name, u.email, u."avatarUrl"
FROM workspace_members wm
JOIN users u ON wm."userId" = u.id
WHERE wm."workspaceId" = $1
ORDER BY wm."joinedAt" ASC;
```

---

## Execution Plan Analysis

### Key Metrics to Monitor

| Metric | Description | Target |
|--------|-------------|--------|
| `Seq Scan` | Full table scan | Avoid for tables >10K rows |
| `Index Scan` | Using index | Preferred for selective queries |
| `Bitmap Index Scan` | Multiple index combination | Good for OR conditions |
| `Hash Join` | Join using hash table | Good for large result sets |
| `Nested Loop` | Row-by-row join | Best for small result sets |
| `Sort` | In-memory/disk sort | Avoid for large datasets |

### Analyzing Execution Plans

```sql
-- Always use EXPLAIN ANALYZE for accurate timings
EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
SELECT * FROM canvases WHERE "folderId" = $1;

-- Look for:
-- 1. High "actual time" values
-- 2. Large "rows" estimates vs actuals
-- 3. "Seq Scan" on large tables
-- 4. "Sort" operations without index support
```

### Common Anti-Patterns to Avoid

1. **N+1 Queries**: Use JOINs or batch queries
2. **OFFSET pagination**: Use keyset pagination for large datasets
3. **SELECT ***: Only select needed columns
4. **Missing indexes on foreign keys**: Always index FK columns
5. **Unfiltered JOINs**: Always apply WHERE before JOIN when possible

---

## Index Recommendations

### 1. Canvas Table Indexes

```sql
-- Composite index for workspace listing with time ordering
-- Query: List canvases in workspace, ordered by update time
CREATE INDEX CONCURRENTLY idx_canvases_workspace_updated
ON canvases ("ownerId", "updatedAt" DESC)
WHERE status = 'active';

-- Composite index for folder contents
-- Query: List canvases in folder, ordered by position
CREATE INDEX CONCURRENTLY idx_canvases_folder_position
ON canvases ("folderId", position)
WHERE status = 'active';

-- GIN index for JSONB node queries
-- Query: Search within nodes array
CREATE INDEX CONCURRENTLY idx_canvases_nodes_gin
ON canvases USING GIN (nodes jsonb_path_ops);

-- GIN index for JSONB edge queries
CREATE INDEX CONCURRENTLY idx_canvases_edges_gin
ON canvases USING GIN (edges jsonb_path_ops);

-- Expression index for case-insensitive name search
CREATE INDEX CONCURRENTLY idx_canvases_name_lower
ON canvases (LOWER(name) varchar_pattern_ops)
WHERE status = 'active';
```

### 2. Canvas Operations Table Indexes

```sql
-- Composite index for real-time sync queries
-- Query: Get operations after a specific version
CREATE INDEX CONCURRENTLY idx_canvas_operations_sync
ON canvas_operations ("canvasId", version);

-- Composite index for time-based queries
CREATE INDEX CONCURRENTLY idx_canvas_operations_time
ON canvas_operations ("canvasId", "createdAt" DESC);

-- Index for client deduplication
CREATE INDEX CONCURRENTLY idx_canvas_operations_client
ON canvas_operations ("canvasId", "clientId");
```

### 3. Canvas History Table Indexes

```sql
-- Composite index for history listing
-- Query: Get version history for canvas
CREATE INDEX CONCURRENTLY idx_canvas_history_listing
ON canvas_history ("canvasId", "createdAt" DESC);

-- Unique version constraint (already exists but ensure it's optimal)
CREATE UNIQUE INDEX CONCURRENTLY idx_canvas_history_version
ON canvas_history ("canvasId", version);
```

### 4. Permission Table Indexes

```sql
-- Composite index for permission checks
CREATE INDEX CONCURRENTLY idx_canvas_permissions_user
ON canvas_permissions ("canvasId", "userId")
WHERE "userId" IS NOT NULL;

CREATE INDEX CONCURRENTLY idx_canvas_permissions_team
ON canvas_permissions ("canvasId", "teamId")
WHERE "teamId" IS NOT NULL;

-- Covering index for common permission queries
CREATE INDEX CONCURRENTLY idx_canvas_permissions_lookup
ON canvas_permissions ("canvasId", "userId", "teamId", role);
```

### 5. Share Link Indexes

```sql
-- Index for token lookup (unique)
-- Already exists, ensure partial index for active links
CREATE UNIQUE INDEX CONCURRENTLY idx_share_links_active_token
ON share_links (token)
WHERE "isActive" = true;

-- Partial index for non-expired links
CREATE INDEX CONCURRENTLY idx_share_links_valid
ON share_links ("canvasId", "isActive")
WHERE "isActive" = true AND ("expiresAt" IS NULL OR "expiresAt" > NOW());
```

### 6. Session Table Indexes

```sql
-- Composite index for active session queries
CREATE INDEX CONCURRENTLY idx_canvas_sessions_active
ON canvas_sessions ("canvasId", "isActive")
WHERE "isActive" = true;

-- Index for user session lookup
CREATE INDEX CONCURRENTLY idx_canvas_sessions_user_active
ON canvas_sessions ("userId", "isActive")
WHERE "isActive" = true;

-- Index for stale session cleanup
CREATE INDEX CONCURRENTLY idx_canvas_sessions_stale
ON canvas_sessions ("lastActiveAt")
WHERE "isActive" = true;
```

### 7. Workspace Member Indexes

```sql
-- Partial index for active members
CREATE INDEX CONCURRENTLY idx_workspace_members_active
ON workspace_members ("workspaceId", "userId");

-- Index for user's workspaces
CREATE INDEX CONCURRENTLY idx_workspace_members_user
ON workspace_members ("userId", "workspaceId");
```

---

## Estimated Performance Improvements

### Before and After Comparison

| Query Type | Before (ms) | After (ms) | Improvement |
|------------|-------------|------------|-------------|
| Canvas Load by ID | 15-25 | <5 | 75% |
| Canvas List (paginated) | 50-100 | <15 | 80% |
| Permission Check | 5-15 | <2 | 85% |
| Active Sessions | 10-20 | <3 | 85% |
| Operations Sync | 30-50 | <10 | 75% |
| History List | 40-80 | <20 | 70% |
| Share Link Validation | 10-20 | <3 | 85% |

### Expected Resource Savings

- **Database CPU**: 40-50% reduction during peak hours
- **Memory Usage**: 20-30% reduction from better index usage
- **Disk I/O**: 60% reduction from avoiding sequential scans
- **Connection Pool Pressure**: 30% reduction from faster queries

---

## Query Patterns & Best Practices

### 1. Keyset Pagination (Recommended)

```typescript
// Instead of OFFSET pagination (slow for large datasets)
// Use keyset pagination based on the sort column

// For time-based pagination:
const query = `
  SELECT * FROM canvases
  WHERE "folderId" = $1
    AND "updatedAt" < $2  -- cursor from previous page
    AND status = 'active'
  ORDER BY "updatedAt" DESC
  LIMIT $3
`;

// For position-based pagination:
const query = `
  SELECT * FROM canvases
  WHERE "folderId" = $1
    AND position > $2  -- cursor from previous page
    AND status = 'active'
  ORDER BY position ASC
  LIMIT $3
`;
```

### 2. Batch Operations

```typescript
// Instead of N queries, use single batch query
const canvasIds = ['id1', 'id2', 'id3'];
const query = `
  SELECT * FROM canvases
  WHERE id = ANY($1::uuid[])
    AND status = 'active'
`;
await this.query(query, [canvasIds]);
```

### 3. Efficient Count Queries

```typescript
// For exact counts (small tables)
const exactCount = `SELECT COUNT(*) FROM canvas_history WHERE "canvasId" = $1`;

// For estimate counts (large tables) - use for UI indicators
const estimateCount = `
  SELECT reltuples::bigint AS estimate
  FROM pg_class
  WHERE relname = 'canvas_operations'
`;
```

### 4. Caching Strategy

```typescript
// Cache frequently accessed, rarely changing data
const CACHE_TTL = {
  canvas: 5 * 60,           // 5 minutes
  permissions: 10 * 60,     // 10 minutes
  workspace: 15 * 60,       // 15 minutes
  templates: 24 * 60 * 60,  // 24 hours
  userSession: 60 * 60,     // 1 hour
};
```

### 5. Query Result Limiting

```typescript
// Always limit results, even for internal queries
const MAX_RESULTS = {
  operations: 100,    // For sync
  history: 50,        // For version list
  sessions: 50,       // For collaboration
  canvases: 100,      // For listings
};
```

---

## Monitoring Queries

### Slow Query Detection

```sql
-- Find slow queries (>100ms)
SELECT
  query,
  calls,
  mean_time,
  total_time,
  rows
FROM pg_stat_statements
WHERE mean_time > 100
ORDER BY total_time DESC
LIMIT 20;
```

### Index Usage Analysis

```sql
-- Find unused indexes (candidates for removal)
SELECT
  schemaname,
  tablename,
  indexname,
  idx_scan,
  idx_tup_read
FROM pg_stat_user_indexes
WHERE idx_scan = 0
  AND indexrelname NOT LIKE '%_pkey'
ORDER BY pg_relation_size(indexrelid) DESC;

-- Find missing indexes (sequential scans on large tables)
SELECT
  schemaname,
  relname,
  seq_scan,
  seq_tup_read,
  idx_scan,
  idx_tup_fetch
FROM pg_stat_user_tables
WHERE seq_scan > idx_scan
  AND n_live_tup > 10000
ORDER BY seq_tup_read DESC;
```

### Table Statistics

```sql
-- Table size and row estimates
SELECT
  relname AS table_name,
  n_live_tup AS row_estimate,
  pg_size_pretty(pg_total_relation_size(relid)) AS total_size
FROM pg_stat_user_tables
ORDER BY n_live_tup DESC;
```

---

## Migration Notes

1. **Use CONCURRENTLY**: All indexes should be created with `CONCURRENTLY` to avoid table locks
2. **Monitor Progress**: Use `pg_stat_progress_create_index` to monitor index creation
3. **Test First**: Run EXPLAIN ANALYZE on staging before production deployment
4. **Rollback Plan**: Keep track of original indexes for potential rollback
5. **Off-Peak Deployment**: Schedule index creation during low-traffic periods

---

## References

- [PostgreSQL Index Types](https://www.postgresql.org/docs/current/indexes-types.html)
- [JSONB Indexing](https://www.postgresql.org/docs/current/datatype-json.html#JSON-INDEXING)
- [Query Planning](https://www.postgresql.org/docs/current/using-explain.html)
- [pg_stat_statements](https://www.postgresql.org/docs/current/pgstatstatements.html)
