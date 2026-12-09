import {
  Timestamp,
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { AppLanguage } from '../i18n/translations';
import { OperationType, auth, db, handleFirestoreError } from '../lib/firebase';
import { TrialCancelOutcome, TrialCancelReason } from '../types/auth';

export interface TrialCancellationFeedbackRecord {
  feedbackId: string;
  uid: string;
  email: string;
  name: string;
  reason: TrialCancelReason;
  rating: number;
  comment: string;
  outcome: TrialCancelOutcome;
  daysRemaining: number;
  language: AppLanguage;
  createdAt: Date | null;
}

interface SaveTrialFeedbackInput {
  name: string;
  reason: TrialCancelReason;
  rating: number;
  comment: string;
  outcome: TrialCancelOutcome;
  daysRemaining: number;
  language: AppLanguage;
}

const VALID_REASONS = new Set<TrialCancelReason>([
  'no_time_to_test',
  'price_too_high',
  'missing_feature',
  'ai_quality',
  'prefer_current_flow',
  'other',
  'skipped',
]);

const VALID_OUTCOMES = new Set<TrialCancelOutcome>([
  'canceled',
  'accepted_extension_3d',
  'accepted_discount_2990',
]);

const OWNER_ADMIN_EMAILS = new Set([
  'paollalira.tech@gmail.com',
  'paollalira@outlook.com',
  'contato.ultraimed@gmail.com',
]);

export function isOwnerAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return OWNER_ADMIN_EMAILS.has(email.trim().toLowerCase());
}

function generateFeedbackId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `tcf_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  const rand = Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `tcf_${rand.replace(/[^a-zA-Z0-9]/g, '').padEnd(20, '0').slice(0, 28)}`;
}

export async function saveTrialCancellationFeedback(
  input: SaveTrialFeedbackInput
): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !user.email) {
    return false;
  }

  const feedbackId = generateFeedbackId();
  const safeReason: TrialCancelReason = VALID_REASONS.has(input.reason)
    ? input.reason
    : 'other';
  const safeOutcome: TrialCancelOutcome = VALID_OUTCOMES.has(input.outcome)
    ? input.outcome
    : 'canceled';
  const safeRating =
    Number.isInteger(input.rating) && input.rating >= 0 && input.rating <= 5
      ? input.rating
      : 0;
  const safeDays = Math.min(
    30,
    Math.max(0, Math.round(Number.isFinite(input.daysRemaining) ? input.daysRemaining : 0))
  );
  const safeName =
    (input.name || user.displayName || user.email || 'Médico(a)')
      .trim()
      .slice(0, 120) || 'Médico(a)';
  const safeComment = (input.comment || '').trim().slice(0, 500);
  const safeLang: AppLanguage =
    input.language === 'en' || input.language === 'es' ? input.language : 'pt';

  const path = `trial_cancellation_feedback/${feedbackId}`;
  try {
    await setDoc(doc(db, 'trial_cancellation_feedback', feedbackId), {
      feedbackId,
      uid: user.uid,
      email: user.email,
      name: safeName,
      reason: safeReason,
      rating: safeRating,
      comment: safeComment,
      outcome: safeOutcome,
      daysRemaining: safeDays,
      language: safeLang,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    // Log structured Firestore error without blocking the user's Stripe cancellation/offer result
    try {
      handleFirestoreError(error, OperationType.CREATE, path);
    } catch {
      return false;
    }
  }
}

export async function listTrialCancellationFeedback(
  maxItems = 100
): Promise<TrialCancellationFeedbackRecord[]> {
  const path = 'trial_cancellation_feedback';
  const safeLimit = Math.min(100, Math.max(1, maxItems));
  try {
    const q = query(
      collection(db, 'trial_cancellation_feedback'),
      orderBy('createdAt', 'desc'),
      limit(safeLimit)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as {
        feedbackId?: string;
        uid?: string;
        email?: string;
        name?: string;
        reason?: TrialCancelReason;
        rating?: number;
        comment?: string;
        outcome?: TrialCancelOutcome;
        daysRemaining?: number;
        language?: AppLanguage;
        createdAt?: Timestamp;
      };
      return {
        feedbackId: data.feedbackId || d.id,
        uid: data.uid || '',
        email: data.email || '',
        name: data.name || 'Médico(a)',
        reason: data.reason || 'other',
        rating: typeof data.rating === 'number' ? data.rating : 0,
        comment: data.comment || '',
        outcome: data.outcome || 'canceled',
        daysRemaining: typeof data.daysRemaining === 'number' ? data.daysRemaining : 0,
        language: data.language || 'pt',
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate() : null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
