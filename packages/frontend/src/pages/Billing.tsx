/**
 * Billing Page
 * Subscription management, credit purchase, and payment history
 */

import { useState, useCallback, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  CreditCard,
  Receipt,
  BarChart3,
  Sparkles,
  Crown,
  Loader2,
  Zap,
  ChevronLeft,
} from 'lucide-react';
import { BillingSkeleton } from '@/components/common/PageSkeletons';
import { cn } from '@/lib/utils';
import { Button, ToastCard } from '@d-sket/design-system';
import {
  PricingPlans,
  CreditPurchase,
  BillingHistory,
  UsageDashboard,
  SubscriptionManagement,
  ProTrialBanner,
} from '@/components/billing';
import { useSubscriptionPayment } from '@/hooks/useSubscriptionPayment';
import { useTabKeyboard } from '@/hooks/useTabKeyboard';
import { logger } from '@/lib/logger';

type TabType = 'overview' | 'plans' | 'credits' | 'history';

const tabs: { id: TabType; labelKey: string; icon: typeof CreditCard }[] = [
  { id: 'overview', labelKey: 'tabs.overview', icon: BarChart3 },
  { id: 'plans', labelKey: 'tabs.plans', icon: Crown },
  { id: 'credits', labelKey: 'tabs.credits', icon: Sparkles },
  { id: 'history', labelKey: 'tabs.history', icon: Receipt },
];

export default function Billing() {
  const { t, ready } = useTranslation('billing');
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState<TabType>(
    (searchParams.get('tab') as TabType) || 'overview'
  );

  const {
    subscription,
    isLoading,
    fetchSubscription,
    paymentError,
    setPaymentError,
    subscriptionPendingConflict,
    setSubscriptionPendingConflict,
    isCancelingSubscriptionPending,
    paymentFailed,
    verified,
    verifiedPaymentType,
    verificationError,
    initiateSubscriptionPayment,
    handleCancelSubscriptionPendingAndRetry,
    handleFreePlanChange,
  } = useSubscriptionPayment();

  // #269: Set page title — guarded by i18n ready to prevent raw key flash
  useEffect(() => {
    if (!ready) return;
    document.title = `${t('title')} — D-Sket Canvas`;
  }, [t, ready]);

  // Handle tab change
  // #400: 탭 전환 시 verified/type 파라미터 유지 (결제 성공 알림 표시 보존)
  // #406: 탭 전환 시 paymentError 상태 초기화
  const handleTabChange = useCallback(
    (tab: TabType) => {
      setActiveTab(tab);
      setPaymentError(null);
      const params: Record<string, string> = { tab };
      const currentVerified = searchParams.get('verified');
      const currentType = searchParams.get('type');
      if (currentVerified === 'true') params['verified'] = 'true';
      if (currentType) params['type'] = currentType;
      setSearchParams(params);
    },
    [setSearchParams, searchParams, setPaymentError]
  );

  // #546: 탭 키보드 내비게이션 → useTabKeyboard 공통 훅으로 추출
  const { tabRefs: billingTabRefs, handleKeyDown: handleBillingTabKeyDown } = useTabKeyboard({
    tabs,
    activeTab,
    onTabChange: handleTabChange,
  });

  // Handle upgrade click from overview
  const handleUpgrade = useCallback(() => {
    setActiveTab('plans');
    setSearchParams({ tab: 'plans' });
  }, [setSearchParams]);

  // Handle buy credits click from overview
  const handleBuyCredits = useCallback(() => {
    setActiveTab('credits');
    setSearchParams({ tab: 'credits' });
  }, [setSearchParams]);

  // Handle subscription change
  const handleSubscriptionChange = useCallback(() => {
    fetchSubscription();
  }, [fetchSubscription]);

  const dismissPaymentResult = () => setSearchParams({ tab: activeTab });
  const closeLabel = t('common:close');

  return (
    <div className="min-h-screen bg-[var(--color-background)]">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-hover)] hover:text-[var(--color-text-primary)]"
              title={t('common:nav.home')}
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-primary-500 to-purple-600 shadow-lg shadow-primary-500/30">
              <CreditCard className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold bg-gradient-to-r from-[var(--color-text-primary)] to-primary-600 bg-clip-text text-transparent">
                {t('title')}
              </h1>
              <p className="text-sm text-[var(--color-text-secondary)]">
                {t('subtitle')}
              </p>
            </div>
          </div>
        </div>

        {/* #130: Pro Trial CTA / countdown / expired */}
        <ProTrialBanner
          className="mb-6"
          onUpgrade={handleUpgrade}
          onSubscriptionChange={handleSubscriptionChange}
        />

        {/* Payment result notification */}
        {verified && (
          <ToastCard
            className="mb-6"
            role="status"
            variant="success"
            title={t('payment.success')}
            message={t(verifiedPaymentType === 'subscription' ? 'payment.successDescSubscription' : 'payment.successDescCredit')}
            closeLabel={closeLabel}
            onClose={dismissPaymentResult}
          />
        )}

        {verificationError && (
          <ToastCard
            className="mb-6"
            role="alert"
            variant="error"
            title={t('payment.verificationFailed')}
            message={t('payment.verificationFailedDesc')}
            closeLabel={closeLabel}
            onClose={dismissPaymentResult}
          />
        )}

        {paymentFailed && (
          <ToastCard
            className="mb-6"
            role="alert"
            variant="error"
            title={t('payment.canceled')}
            message={t('payment.canceledDesc')}
            closeLabel={closeLabel}
            onClose={dismissPaymentResult}
          />
        )}

        {paymentError && (
          <ToastCard
            className="mb-6"
            role="alert"
            variant="error"
            title={paymentError.message}
            closeLabel={closeLabel}
            onClose={() => setPaymentError(null)}
          />
        )}

        {/* Tabs */}
        <div className="mb-6 border-b border-[var(--color-border)]">
          <nav role="tablist" aria-label={t('title')} className="flex gap-1 overflow-x-auto scrollbar-hide -mb-px">
            {tabs.map((tab, index) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;

              return (
                <button
                  key={tab.id}
                  ref={(el) => { billingTabRefs.current[index] = el; }}
                  id={`billing-tab-${tab.id}`}
                  role="tab"
                  aria-selected={isActive}
                  aria-controls={`billing-panel-${tab.id}`}
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => handleTabChange(tab.id)}
                  onKeyDown={(e) => handleBillingTabKeyDown(e, index)}
                  className={cn(
                    'flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors rounded-t',
                    'whitespace-nowrap shrink-0 min-h-[44px]',
                    'focus-visible:outline-none',
                    isActive
                      ? 'border-[var(--color-button-selected-border)] font-semibold text-[var(--color-button-selected-foreground)]'
                      : 'border-transparent text-[var(--color-text-secondary)] hover:border-[var(--color-border)] hover:text-[var(--color-text-primary)]'
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {t(tab.labelKey)}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Tab content */}
        {isLoading ? (
          <div className="pt-6">
            <BillingSkeleton />
          </div>
        ) : (
          <div
            id={`billing-panel-${activeTab}`}
            role="tabpanel"
            aria-labelledby={`billing-tab-${activeTab}`}
            tabIndex={0}
            className="pb-8 focus-visible:outline-none"
          >
            {activeTab === 'overview' && (
              <div className="space-y-8">
                <UsageDashboard
                  onUpgrade={handleUpgrade}
                  onBuyCredits={handleBuyCredits}
                />
                <SubscriptionManagement
                  subscription={subscription}
                  onSubscriptionChange={handleSubscriptionChange}
                />
              </div>
            )}

            {activeTab === 'plans' && (
              <div className="space-y-6">
                {/* #424: 409 pending conflict 배너 */}
                {subscriptionPendingConflict && (
                  <div className="flex flex-col gap-3 rounded-xl border border-warning-200 bg-warning-50 dark:border-warning-800 dark:bg-warning-950/30 p-4">
                    <div className="flex items-start gap-3">
                      <Zap className="mt-0.5 h-5 w-5 shrink-0 text-warning-500" aria-hidden="true" />
                      <div className="flex-1">
                        <p className="text-sm font-semibold text-warning-800 dark:text-warning-200">
                          {t('payment.pendingConflictTitle')}
                        </p>
                        <p className="mt-1 text-xs text-warning-700 dark:text-warning-300">
                          {t('payment.pendingConflictDesc')}
                        </p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1 border-warning-300 text-warning-700 hover:bg-warning-100 dark:border-warning-700 dark:text-warning-300 dark:hover:bg-warning-900/30"
                        onClick={handleCancelSubscriptionPendingAndRetry}
                        disabled={isCancelingSubscriptionPending}
                      >
                        {isCancelingSubscriptionPending ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                            {t('payment.cancelingPending')}
                          </>
                        ) : (
                          t('payment.cancelAndRetry')
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-warning-600 hover:bg-warning-100 dark:text-warning-400 dark:hover:bg-warning-900/30"
                        onClick={() => setSubscriptionPendingConflict(null)}
                        disabled={isCancelingSubscriptionPending}
                      >
                        {t('common:close')}
                      </Button>
                    </div>
                  </div>
                )}

                <PricingPlans
                  currentSubscription={subscription}
                  onSelectPlan={(plan, interval) => {
                    // Dismiss any existing conflict banner when user selects a new plan
                    setSubscriptionPendingConflict(null);
                    if (plan.type === 'enterprise') {
                      // Redirect to contact page for enterprise
                      window.open('mailto:sales@d-sket.io', '_blank');
                    } else if (plan.monthlyPriceKrw === 0) {
                      // Free plan — switch via hook (#850: 중복 클릭 방지, #542: any 제거)
                      handleFreePlanChange(plan, interval, () => {
                        handleTabChange('overview');
                      });
                    } else {
                      // Paid plan — initiate payment with 409 conflict handling
                      void initiateSubscriptionPayment(plan, interval);
                    }
                  }}
                />
              </div>
            )}

            {activeTab === 'credits' && (
              <CreditPurchase
                onPurchase={() => {
                  // Payment initiated, user will be redirected
                }}
                onError={(error) => {
                  logger.error('Payment error:', error);
                  setPaymentError({ message: error.message || t('payment.initiateFailed') });
                }}
              />
            )}

            {activeTab === 'history' && <BillingHistory />}
          </div>
        )}
      </div>
    </div>
  );
}
