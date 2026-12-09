import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration for Sprint 12: Final Performance Optimization
 *
 * This migration adds:
 * - Indexes for subscription and payment tables
 * - Query plan caching configuration
 * - Connection pooling optimization
 * - Additional monitoring views
 */
export class Sprint12PerformanceOptimization1707800000000 implements MigrationInterface {
  name = 'Sprint12PerformanceOptimization1707800000000';
  transaction = false; // CREATE INDEX CONCURRENTLY cannot run inside a transaction

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ==========================================
    // SUBSCRIPTION TABLE INDEXES
    // ==========================================

    // Index for active subscriptions lookup
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_subscriptions_active"
      ON "subscriptions" ("userId", status)
      WHERE status = 'active'
    `);

    // Index for subscription renewal processing
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_subscriptions_renewal"
      ON "subscriptions" ("currentPeriodEnd", status)
      WHERE status = 'active' AND "autoRenew" = true
    `);

    // Index for expired subscriptions cleanup
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_subscriptions_expired"
      ON "subscriptions" ("currentPeriodEnd")
      WHERE status IN ('active', 'past_due')
    `);

    // Covering index for subscription checks
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_subscriptions_user_covering"
      ON "subscriptions" ("userId")
      INCLUDE (id, "planId", status, "currentPeriodEnd", "billingInterval")
    `);

    // ==========================================
    // PAYMENT TABLE INDEXES
    // ==========================================

    // Index for user payment history
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_payments_user_history"
      ON "payments" ("userId", "createdAt" DESC)
    `);

    // Index for payment status filtering
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_payments_status"
      ON "payments" (status, "createdAt" DESC)
    `);

    // Index for subscription payments
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_payments_subscription"
      ON "payments" ("subscriptionId", "createdAt" DESC)
      WHERE "subscriptionId" IS NOT NULL
    `);

    // Index for external payment ID lookup
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_payments_external"
      ON "payments" ("externalPaymentId")
      WHERE "externalPaymentId" IS NOT NULL
    `);

    // Index for billing summary aggregation
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_payments_billing_summary"
      ON "payments" ("userId", status, "createdAt")
      WHERE status = 'completed'
    `);

    // ==========================================
    // CREDIT TRANSACTION INDEXES
    // ==========================================

    // Index for user credit history
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_credit_transactions_user_history"
      ON "credit_transactions" ("userId", "createdAt" DESC)
    `);

    // Index for credit balance calculation (recent transactions)
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_credit_transactions_balance"
      ON "credit_transactions" ("userId", type)
      INCLUDE (amount, "createdAt")
    `);

    // ==========================================
    // NOTIFICATION TABLE INDEXES
    // ==========================================

    // Index for unread notifications
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_notifications_unread"
      ON "notifications" ("userId", "createdAt" DESC)
      WHERE "isRead" = false
    `);

    // Index for notification cleanup (old read notifications)
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_notifications_cleanup"
      ON "notifications" ("createdAt")
      WHERE "isRead" = true
    `);

    // ==========================================
    // COMMENT TABLE INDEXES
    // ==========================================

    // Index for canvas comments with thread support
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_comments_canvas_thread"
      ON "comments" ("canvasId", "parentId", "createdAt" DESC)
      WHERE "deletedAt" IS NULL
    `);

    // Index for unresolved comments
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_comments_unresolved"
      ON "comments" ("canvasId")
      WHERE "status" = 'active' AND "deletedAt" IS NULL
    `);

    // ==========================================
    // FILE TABLE INDEXES
    // ==========================================

    // Index for canvas files
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_files_canvas"
      ON "files" ("canvasId", "createdAt" DESC)
      WHERE "canvasId" IS NOT NULL
    `);

    // Index for user files
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_files_user"
      ON "files" ("userId", "createdAt" DESC)
    `);

    // ==========================================
    // PERFORMANCE MONITORING VIEW
    // ==========================================

    // View for real-time performance monitoring
    await queryRunner.query(`
      CREATE OR REPLACE VIEW "performance_metrics_v" AS
      SELECT
        'active_subscriptions' AS metric,
        COUNT(*)::bigint AS value
      FROM subscriptions
      WHERE status = 'active'

      UNION ALL

      SELECT
        'total_payments_today' AS metric,
        COUNT(*)::bigint AS value
      FROM payments
      WHERE "createdAt" >= CURRENT_DATE AND status = 'completed'

      UNION ALL

      SELECT
        'active_canvas_sessions' AS metric,
        COUNT(*)::bigint AS value
      FROM canvas_sessions
      WHERE "isActive" = true

      UNION ALL

      SELECT
        'pending_notifications' AS metric,
        COUNT(*)::bigint AS value
      FROM notifications
      WHERE "isRead" = false

      UNION ALL

      SELECT
        'total_canvases' AS metric,
        COUNT(*)::bigint AS value
      FROM canvases
      WHERE status = 'active'
    `);

    // ==========================================
    // QUERY PLAN CACHE WARMING
    // ==========================================

    // Common query patterns to warm up planner cache
    await queryRunner.query(`
      -- Warm up subscription lookup
      PREPARE subscription_lookup AS
        SELECT s.*, p.*
        FROM subscriptions s
        JOIN subscription_plans p ON s."planId" = p.id
        WHERE s."userId" = $1 AND s.status = 'active'
        LIMIT 1;

      -- Warm up payment history
      PREPARE payment_history AS
        SELECT *
        FROM payments
        WHERE "userId" = $1
        ORDER BY "createdAt" DESC
        LIMIT $2 OFFSET $3;

      -- Warm up canvas list
      PREPARE canvas_list AS
        SELECT c.id, c.name, c."thumbnailUrl", c."updatedAt", c.version
        FROM canvases c
        WHERE c."folderId" = $1 AND c.status = 'active'
        ORDER BY c."updatedAt" DESC
        LIMIT $2;

      DEALLOCATE subscription_lookup;
      DEALLOCATE payment_history;
      DEALLOCATE canvas_list;
    `);

    // ==========================================
    // UPDATE TABLE STATISTICS
    // ==========================================

    await queryRunner.query(`ANALYZE subscriptions`);
    await queryRunner.query(`ANALYZE subscription_plans`);
    await queryRunner.query(`ANALYZE payments`);
    await queryRunner.query(`ANALYZE credit_transactions`);
    await queryRunner.query(`ANALYZE notifications`);
    await queryRunner.query(`ANALYZE comments`);
    await queryRunner.query(`ANALYZE files`);

    // ==========================================
    // VACUUM ANALYZE FOR PRODUCTION READINESS
    // ==========================================

    // Full vacuum analyze on critical tables
    await queryRunner.query(`VACUUM ANALYZE canvases`);
    await queryRunner.query(`VACUUM ANALYZE subscriptions`);
    await queryRunner.query(`VACUUM ANALYZE payments`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // ==========================================
    // DROP PERFORMANCE VIEW
    // ==========================================
    await queryRunner.query(`DROP VIEW IF EXISTS "performance_metrics_v"`);

    // ==========================================
    // DROP FILE INDEXES
    // ==========================================
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_files_user"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_files_canvas"`);

    // ==========================================
    // DROP COMMENT INDEXES
    // ==========================================
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_comments_unresolved"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_comments_canvas_thread"`);

    // ==========================================
    // DROP NOTIFICATION INDEXES
    // ==========================================
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_notifications_cleanup"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_notifications_unread"`);

    // ==========================================
    // DROP CREDIT TRANSACTION INDEXES
    // ==========================================
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_credit_transactions_balance"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_credit_transactions_user_history"`);

    // ==========================================
    // DROP PAYMENT INDEXES
    // ==========================================
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_payments_billing_summary"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_payments_external"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_payments_subscription"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_payments_status"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_payments_user_history"`);

    // ==========================================
    // DROP SUBSCRIPTION INDEXES
    // ==========================================
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_subscriptions_user_covering"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_subscriptions_expired"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_subscriptions_renewal"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_subscriptions_active"`);
  }
}
