import type { ClinicRole } from './clinic';

export type SubscriptionStatus = 'trial' | 'active' | 'expired';

type BillingPhase = 'trial' | 'month1_activation' | 'recurring_monthly' | 'none';

export type BillingRegion = 'br' | 'latam' | 'us' | 'eu';

export type BillingCurrency = 'brl' | 'usd' | 'eur';

export type DeviceSlot = 'mobile' | 'desktop';

export type PlanTier = 'essential' | 'pro';

export interface BillingStatusSnapshot {
  stripeConfigured: boolean;
  hasAccess: boolean;
  subscriptionStatus: SubscriptionStatus;
  daysRemaining: number;
  eligibleForTrial: boolean;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd?: string;
  trialEnd?: string;
  billingPhase: BillingPhase;
  stripeStatus?: string;
  region?: BillingRegion;
  currency?: BillingCurrency;
  month1Display?: string;
  monthlyDisplay?: string;
  trialExtensionUsed?: boolean;
  firstMonthDiscountApplied?: boolean;
  planTier?: PlanTier;
  multiDeviceSyncEnabled?: boolean;
}

export type TrialCancelReason =
  | 'no_time_to_test'
  | 'price_too_high'
  | 'missing_feature'
  | 'ai_quality'
  | 'prefer_current_flow'
  | 'other'
  | 'skipped';

export type TrialCancelOutcome =
  | 'canceled'
  | 'accepted_extension_3d'
  | 'accepted_discount_2990';

export type TrialSaveOfferType = 'extend_trial_3d' | 'discount_first_month_2990';

export interface PhysicianAccount {
  id: string;
  name: string;
  crm: string;
  isStudent?: boolean;
  email: string;
  trialEndsAt: string;
  subscriptionStatus: SubscriptionStatus;
  subscriptionEndsAt?: string;
}

export interface AuthSession {
  accountId: string;
  name: string;
  crm: string;
  isStudent?: boolean;
  email: string;
  subscriptionStatus: SubscriptionStatus;
  daysRemaining: number;
  cancelAtPeriodEnd?: boolean;
  currentPeriodEnd?: string;
  billingPhase?: BillingPhase;
  stripeConfigured?: boolean;
  region?: BillingRegion;
  currency?: BillingCurrency;
  month1Display?: string;
  monthlyDisplay?: string;
  trialExtensionUsed?: boolean;
  firstMonthDiscountApplied?: boolean;
  planTier?: PlanTier;
  multiDeviceSyncEnabled?: boolean;
  clinicAccessEnabled?: boolean;
  clinicId?: string;
  clinicOwnerUid?: string;
  clinicRole?: ClinicRole;
  isClinicOwner?: boolean;
  mustChangePassword?: boolean;
  deviceSlot?: DeviceSlot;
}

export interface ExpiredAccountPreview {
  id: string;
  name: string;
  crm: string;
  isStudent?: boolean;
  email: string;
  billingStatus?: BillingStatusSnapshot;
}

export type LoginResult =
  | { ok: true; session: AuthSession }
  | { ok: false; reason: 'INVALID_CREDENTIALS' | 'ACCESS_DISABLED' | 'ERROR'; message: string }
  | { ok: false; reason: 'EMAIL_NOT_VERIFIED'; email: string; message: string }
  | {
      ok: false;
      reason: 'NEEDS_PROFILE_COMPLETION';
      email: string;
      defaultName: string;
      message: string;
    }
  | {
      ok: false;
      reason: 'SUBSCRIPTION_EXPIRED';
      account: ExpiredAccountPreview;
      message: string;
    };

export type RegisterResult =
  | { ok: true; reason: 'PENDING_VERIFICATION'; email: string; message: string }
  | { ok: false; message: string };

export type AuthBootstrapState =
  | { status: 'signed_out'; notice?: string }
  | { status: 'pending_verification'; email: string }
  | { status: 'needs_profile_completion'; email: string; defaultName: string }
  | { status: 'expired'; account: ExpiredAccountPreview; message: string }
  | { status: 'authenticated'; session: AuthSession };
