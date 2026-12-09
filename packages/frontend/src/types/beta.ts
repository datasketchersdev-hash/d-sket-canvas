export const betaSurveyOptions = {
  role: ['product', 'engineering', 'design', 'operations', 'education', 'other'],
  meetingType: ['team', 'project', 'customer', 'interview', 'class', 'other'],
  frequency: ['rare', 'monthly', 'weekly_low', 'weekly_high'],
  attendees: ['solo', 'small', 'medium', 'large'],
  workflow: ['manual', 'transcription', 'ai', 'none', 'other'],
  priority: ['flow', 'actions', 'speakers', 'share'],
} as const;

export type BetaSurveyAnswers = {
  [Question in keyof typeof betaSurveyOptions]?: (typeof betaSurveyOptions)[Question][number];
};

export type BetaSurveySubmission = { skipped: true } | { skipped: false; answers: BetaSurveyAnswers };

export interface BetaStatus {
  enabled: boolean;
  kind: 'standard' | 'coupon' | null;
  totalSeconds: number;
  remainingSeconds: number;
  expiresAt: string | null;
  couponRedeemed: boolean;
  surveyStatus: 'pending' | 'answered' | 'skipped' | 'ineligible';
}
