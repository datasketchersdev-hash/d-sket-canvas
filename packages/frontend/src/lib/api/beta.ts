import type { BetaStatus, BetaSurveySubmission } from '@/types/beta';
import { api } from './client';

export const betaApi = {
  status: (signal?: AbortSignal) => api.get<BetaStatus>('/beta/status', { signal }),
  redeemCoupon: (code: string) => api.post<BetaStatus>('/beta/coupon/redeem', { code }),
  submitSurvey: (submission: BetaSurveySubmission) => api.put<BetaStatus>('/beta/survey', submission),
  welcomeCanvas: () => api.post<{ canvasId: string; workspaceId: string }>('/onboarding/welcome-canvas'),
};
