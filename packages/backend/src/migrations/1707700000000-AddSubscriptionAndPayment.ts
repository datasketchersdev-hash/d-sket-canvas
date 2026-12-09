import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration: Add Subscription and Payment tables for Sprint 11
 *
 * Creates:
 * - subscription_plans: Defines available subscription tiers
 * - subscriptions: User subscription records
 * - payments: Payment transaction records
 *
 * Features:
 * - Plan type enum (free, pro, enterprise)
 * - Subscription status tracking
 * - Payment gateway integration support
 * - Comprehensive indexes for query performance
 */
export class AddSubscriptionAndPayment1707700000000 implements MigrationInterface {
  name = 'AddSubscriptionAndPayment1707700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Create enum types
    await queryRunner.query(`
      CREATE TYPE "plan_type_enum" AS ENUM ('free', 'pro', 'enterprise')
    `);

    await queryRunner.query(`
      CREATE TYPE "billing_interval_enum" AS ENUM ('monthly', 'yearly')
    `);

    await queryRunner.query(`
      CREATE TYPE "subscription_status_enum" AS ENUM (
        'active', 'trialing', 'past_due', 'canceled', 'expired', 'paused'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "cancellation_reason_enum" AS ENUM (
        'user_requested', 'payment_failed', 'admin_action',
        'plan_discontinued', 'account_deleted', 'downgrade'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "payment_status_enum" AS ENUM (
        'pending', 'processing', 'completed', 'failed', 'canceled', 'refunded', 'disputed'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "payment_type_enum" AS ENUM (
        'subscription', 'credit_purchase', 'addon', 'refund'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "payment_method_enum" AS ENUM (
        'card', 'bank_transfer', 'virtual_account', 'mobile', 'easy_pay'
      )
    `);

    // Create subscription_plans table
    await queryRunner.query(`
      CREATE TABLE "subscription_plans" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "type" "plan_type_enum" NOT NULL,
        "name" varchar(100) NOT NULL,
        "description" text,
        "monthlyPriceKrw" integer NOT NULL DEFAULT 0,
        "yearlyPriceKrw" integer NOT NULL DEFAULT 0,
        "monthlyCredits" integer NOT NULL DEFAULT 100,
        "features" jsonb NOT NULL,
        "isActive" boolean NOT NULL DEFAULT true,
        "displayOrder" integer NOT NULL DEFAULT 0,
        "externalProductId" varchar(255),
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_subscription_plans" PRIMARY KEY ("id")
      )
    `);

    // Create subscriptions table
    await queryRunner.query(`
      CREATE TABLE "subscriptions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "userId" uuid NOT NULL,
        "planId" uuid NOT NULL,
        "status" "subscription_status_enum" NOT NULL DEFAULT 'active',
        "billingInterval" "billing_interval_enum" NOT NULL DEFAULT 'monthly',
        "currentPeriodStart" TIMESTAMP WITH TIME ZONE NOT NULL,
        "currentPeriodEnd" TIMESTAMP WITH TIME ZONE NOT NULL,
        "autoRenew" boolean NOT NULL DEFAULT true,
        "canceledAt" TIMESTAMP WITH TIME ZONE,
        "cancelAt" TIMESTAMP WITH TIME ZONE,
        "cancellationReason" "cancellation_reason_enum",
        "trialEnd" TIMESTAMP WITH TIME ZONE,
        "externalSubscriptionId" varchar(255),
        "metadata" jsonb,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_subscriptions" PRIMARY KEY ("id"),
        CONSTRAINT "FK_subscriptions_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_subscriptions_plan" FOREIGN KEY ("planId")
          REFERENCES "subscription_plans"("id") ON DELETE RESTRICT
      )
    `);

    // Create payments table
    await queryRunner.query(`
      CREATE TABLE "payments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "userId" uuid NOT NULL,
        "subscriptionId" uuid,
        "type" "payment_type_enum" NOT NULL,
        "status" "payment_status_enum" NOT NULL DEFAULT 'pending',
        "method" "payment_method_enum",
        "amount" integer NOT NULL,
        "currency" varchar(3) NOT NULL DEFAULT 'KRW',
        "refundedAmount" integer NOT NULL DEFAULT 0,
        "description" varchar(500) NOT NULL,
        "externalPaymentId" varchar(255),
        "externalOrderId" varchar(255),
        "gateway" varchar(50) NOT NULL DEFAULT 'tosspayments',
        "metadata" jsonb,
        "ipAddress" inet,
        "userAgent" text,
        "completedAt" TIMESTAMP WITH TIME ZONE,
        "failedAt" TIMESTAMP WITH TIME ZONE,
        "refundedAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_payments" PRIMARY KEY ("id"),
        CONSTRAINT "FK_payments_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_payments_subscription" FOREIGN KEY ("subscriptionId")
          REFERENCES "subscriptions"("id") ON DELETE SET NULL
      )
    `);

    // Create indexes for subscription_plans
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_subscription_plans_type" ON "subscription_plans" ("type")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_subscription_plans_isActive" ON "subscription_plans" ("isActive")
    `);

    // Create indexes for subscriptions
    await queryRunner.query(`
      CREATE INDEX "IDX_subscriptions_userId_status" ON "subscriptions" ("userId", "status")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_subscriptions_status" ON "subscriptions" ("status")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_subscriptions_currentPeriodEnd" ON "subscriptions" ("currentPeriodEnd")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_subscriptions_externalId" ON "subscriptions" ("externalSubscriptionId")
      WHERE "externalSubscriptionId" IS NOT NULL
    `);

    // Create indexes for payments
    await queryRunner.query(`
      CREATE INDEX "IDX_payments_userId_createdAt" ON "payments" ("userId", "createdAt" DESC)
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_payments_subscriptionId" ON "payments" ("subscriptionId")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_payments_status" ON "payments" ("status")
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_payments_externalPaymentId" ON "payments" ("externalPaymentId")
      WHERE "externalPaymentId" IS NOT NULL
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_payments_createdAt" ON "payments" ("createdAt")
    `);

    // Create trigger for updatedAt on subscription_plans
    await queryRunner.query(`
      CREATE TRIGGER update_subscription_plans_updated_at
        BEFORE UPDATE ON "subscription_plans"
        FOR EACH ROW
        EXECUTE FUNCTION update_updated_at_column()
    `);

    // Create trigger for updatedAt on subscriptions
    await queryRunner.query(`
      CREATE TRIGGER update_subscriptions_updated_at
        BEFORE UPDATE ON "subscriptions"
        FOR EACH ROW
        EXECUTE FUNCTION update_updated_at_column()
    `);

    // Create trigger for updatedAt on payments
    await queryRunner.query(`
      CREATE TRIGGER update_payments_updated_at
        BEFORE UPDATE ON "payments"
        FOR EACH ROW
        EXECUTE FUNCTION update_updated_at_column()
    `);

    // Seed default subscription plans
    await queryRunner.query(`
      INSERT INTO "subscription_plans" ("type", "name", "description", "monthlyPriceKrw", "yearlyPriceKrw", "monthlyCredits", "features", "isActive", "displayOrder")
      VALUES
        ('free', 'Free', 'Get started with basic features', 0, 0, 100,
         '{"monthlyCredits":100,"maxTeamMembers":1,"maxWorkspaces":1,"maxCanvasesPerWorkspace":10,"maxStorageMb":100,"aiPriority":1,"realtimeCollaboration":false,"versionHistory":false,"historyRetentionDays":0,"exportEnabled":true,"apiAccess":false,"customBranding":false,"prioritySupport":false,"ssoEnabled":false}'::jsonb,
         true, 1),
        ('pro', 'Pro', 'Perfect for individuals and small teams', 19900, 199000, 500,
         '{"monthlyCredits":500,"maxTeamMembers":5,"maxWorkspaces":5,"maxCanvasesPerWorkspace":100,"maxStorageMb":5000,"aiPriority":5,"realtimeCollaboration":true,"versionHistory":true,"historyRetentionDays":30,"exportEnabled":true,"apiAccess":true,"customBranding":false,"prioritySupport":false,"ssoEnabled":false}'::jsonb,
         true, 2),
        ('enterprise', 'Enterprise', 'For large teams and organizations', 99000, 990000, 2000,
         '{"monthlyCredits":2000,"maxTeamMembers":-1,"maxWorkspaces":-1,"maxCanvasesPerWorkspace":-1,"maxStorageMb":50000,"aiPriority":10,"realtimeCollaboration":true,"versionHistory":true,"historyRetentionDays":365,"exportEnabled":true,"apiAccess":true,"customBranding":true,"prioritySupport":true,"ssoEnabled":true}'::jsonb,
         true, 3)
    `);

    // Create function to create default free subscription for new users
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION create_default_subscription()
      RETURNS TRIGGER AS $$
      DECLARE
        free_plan_id uuid;
      BEGIN
        -- Get the free plan ID
        SELECT id INTO free_plan_id FROM subscription_plans WHERE type = 'free' LIMIT 1;

        IF free_plan_id IS NOT NULL THEN
          INSERT INTO subscriptions (
            "userId",
            "planId",
            "status",
            "billingInterval",
            "currentPeriodStart",
            "currentPeriodEnd",
            "autoRenew"
          )
          VALUES (
            NEW.id,
            free_plan_id,
            'active',
            'monthly',
            now(),
            now() + interval '100 years',  -- Free plan never expires
            false  -- No auto-renewal for free plan
          );
        END IF;

        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);

    // Create trigger to auto-create subscription for new users
    await queryRunner.query(`
      CREATE TRIGGER create_user_subscription
        AFTER INSERT ON "users"
        FOR EACH ROW
        EXECUTE FUNCTION create_default_subscription()
    `);

    // Create function to grant monthly credits
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION grant_subscription_credits(
        p_user_id uuid,
        p_credits integer,
        p_description text DEFAULT 'Monthly subscription credits'
      )
      RETURNS void AS $$
      BEGIN
        -- Add credits using existing add_credits function
        PERFORM add_credits(p_user_id, p_credits, p_description);
      END;
      $$ LANGUAGE plpgsql
    `);

    // Create function for payment completion
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION complete_payment(
        p_payment_id uuid,
        p_external_payment_id varchar(255)
      )
      RETURNS void AS $$
      DECLARE
        v_payment payments%ROWTYPE;
        v_credits_to_add integer;
      BEGIN
        -- Get payment record
        SELECT * INTO v_payment FROM payments WHERE id = p_payment_id FOR UPDATE;

        IF v_payment IS NULL THEN
          RAISE EXCEPTION 'Payment not found: %', p_payment_id;
        END IF;

        IF v_payment.status != 'pending' AND v_payment.status != 'processing' THEN
          RAISE EXCEPTION 'Payment is not in pending/processing status: %', v_payment.status;
        END IF;

        -- Update payment status
        UPDATE payments
        SET
          status = 'completed',
          "externalPaymentId" = p_external_payment_id,
          "completedAt" = now()
        WHERE id = p_payment_id;

        -- If it's a credit purchase, add credits
        IF v_payment.type = 'credit_purchase' THEN
          v_credits_to_add := (v_payment.metadata->>'creditsPurchased')::integer;
          IF v_credits_to_add IS NOT NULL AND v_credits_to_add > 0 THEN
            PERFORM add_credits(
              v_payment."userId",
              v_credits_to_add,
              'Credit purchase: ' || v_credits_to_add || ' credits'
            );
          END IF;
        END IF;
      END;
      $$ LANGUAGE plpgsql
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop functions
    await queryRunner.query(`DROP FUNCTION IF EXISTS complete_payment`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS grant_subscription_credits`);

    // Drop trigger and function for auto-subscription
    await queryRunner.query(`DROP TRIGGER IF EXISTS create_user_subscription ON "users"`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS create_default_subscription`);

    // Drop triggers
    await queryRunner.query(`DROP TRIGGER IF EXISTS update_payments_updated_at ON "payments"`);
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS update_subscriptions_updated_at ON "subscriptions"`,
    );
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS update_subscription_plans_updated_at ON "subscription_plans"`,
    );

    // Drop tables (in correct order due to foreign keys)
    await queryRunner.query(`DROP TABLE IF EXISTS "payments"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "subscriptions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "subscription_plans"`);

    // Drop enum types
    await queryRunner.query(`DROP TYPE IF EXISTS "payment_method_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "payment_type_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "payment_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "cancellation_reason_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "subscription_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "billing_interval_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "plan_type_enum"`);
  }
}
