export type SubscriptionStatus = 'trial' | 'active' | 'expired';

type BillingPhase = 'trial' | 'month1_activation' | 'recurring_monthly' | 'none';

export type BillingRegion = 'br' | 'latam' | 'us' | 'eu';

export type BillingCurrency = 'brl' | 'usd' | 'eur';

export interface BillingStatusSnapshot {
  stripeConfigured: boolean;
  hasAccess: boolean;
  subscriptionStatus: SubscriptionStatus;
  daysRemaining: number;
  eligibleForTrial: boolean;
  requiresActivationFee: boolean;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd?: string;
  trialEnd?: string;
  billingPhase: BillingPhase;
  stripeStatus?: string;
  region?: BillingRegion;
  currency?: BillingCurrency;
  month1Display?: string;
  monthlyDisplay?: string;
}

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
  | { ok: false; reason: 'INVALID_CREDENTIALS' | 'ERROR'; message: string }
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
