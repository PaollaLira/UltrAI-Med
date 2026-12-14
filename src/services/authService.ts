import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import {
  Timestamp,
  doc,
  getDoc,
  getDocFromServer,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { FirebaseError } from 'firebase/app';
import { AppLanguage } from '../i18n/translations';
import { OperationType, auth, db, handleFirestoreError } from '../lib/firebase';
import {
  AuthBootstrapState,
  AuthSession,
  BillingCurrency,
  BillingRegion,
  BillingStatusSnapshot,
  DeviceSlot,
  ExpiredAccountPreview,
  LoginResult,
  PhysicianAccount,
  PlanTier,
  RegisterResult,
  SubscriptionStatus,
  TrialCancelReason,
  TrialSaveOfferType,
} from '../types/auth';
import { ClinicStaffRole } from '../types/clinic';

const PENDING_PROFILE_PREFIX = 'ultrai_med_pending_profile_v1_';
const SESSION_CACHE_PREFIX = 'ultrai_med_session_cache_v1_';
const ACTIVE_SESSION_ID_PREFIX = 'ultrai_med_active_session_id_v1_';
const SESSION_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const TRIAL_DAYS = 7;

const PRO_MULTI_DEVICE_PILOT_EMAILS = new Set(['paollalira@outlook.com']);
const CLINIC_ACCESS_EMAILS = new Set(['paollalira@outlook.com']);
const PRO_TIMED_TRIAL_EXPIRY_MS: Record<string, number> = {
  'mifacanha@hotmail.com': Date.parse('2026-12-16T03:00:00Z'),
  'paollalira.tech@gmail.com': Date.parse('2026-12-14T15:30:00Z'),
};

function isClinicAccessEmail(email?: string | null): boolean {
  if (!email) return false;
  return CLINIC_ACCESS_EMAILS.has(email.trim().toLowerCase());
}

interface ProGrantInfo {
  active: boolean;
  kind: 'pilot' | 'timed_trial' | 'none';
  expiresAtMs?: number;
  daysRemaining?: number;
}

export function getProGrantInfo(email?: string | null, now = Date.now()): ProGrantInfo {
  if (!email) return { active: false, kind: 'none' };
  const normalized = email.trim().toLowerCase();
  if (PRO_MULTI_DEVICE_PILOT_EMAILS.has(normalized)) {
    return { active: true, kind: 'pilot', daysRemaining: 30 };
  }
  const expiresAtMs = PRO_TIMED_TRIAL_EXPIRY_MS[normalized];
  if (typeof expiresAtMs === 'number' && now < expiresAtMs) {
    return {
      active: true,
      kind: 'timed_trial',
      expiresAtMs,
      daysRemaining: Math.max(1, Math.ceil((expiresAtMs - now) / DAY_MS)),
    };
  }
  return { active: false, kind: 'none' };
}

export function isProMultiDevicePilotEmail(email?: string | null): boolean {
  return getProGrantInfo(email).active;
}

function detectCurrentDeviceSlot(): DeviceSlot {
  if (typeof navigator === 'undefined') return 'desktop';

  const navWithUAData = navigator as Navigator & {
    userAgentData?: { mobile?: boolean };
  };
  if (navWithUAData.userAgentData?.mobile === true) {
    return 'mobile';
  }

  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Windows Phone|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    return 'mobile';
  }

  // iPadOS Safari reports MacIntel platform while exposing multi-touch hardware
  if (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1) {
    return 'mobile';
  }

  // Touch-primary handheld/tablet hardware check using physical screen dimensions (not resizable viewport)
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches &&
    (navigator.maxTouchPoints || 0) > 0 &&
    Math.min(window.screen?.width || 9999, window.screen?.height || 9999) <= 1024
  ) {
    return 'mobile';
  }

  return 'desktop';
}

interface CachedAuthSessionPayload {
  session: AuthSession;
  cachedAt: number;
}

interface PendingProfilePayload {
  name: string;
  crm: string;
  isStudent: boolean;
}

interface FirestoreUserProfileDoc {
  uid: string;
  name: string;
  email: string;
  isStudent: boolean;
  crm: string;
  subscriptionStatus: SubscriptionStatus;
  trialEndsAt: Timestamp;
  subscriptionEndsAt?: Timestamp;
  activeSessionId?: string;
  sessionUpdatedAt?: Timestamp;
  activeMobileSessionId?: string;
  mobileSessionUpdatedAt?: Timestamp;
  activeDesktopSessionId?: string;
  desktopSessionUpdatedAt?: Timestamp;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

interface FirestoreClinicMembershipDoc {
  uid: string;
  clinicId: string;
  ownerUid: string;
  email: string;
  name: string;
  role: ClinicStaffRole;
  crm: string;
  active: boolean;
  mustChangePassword: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

function tr(lang: AppLanguage, pt: string, en: string, es: string): string {
  return lang === 'en' ? en : lang === 'es' ? es : pt;
}

const BRAZIL_TIMEZONES = new Set([
  'America/Sao_Paulo',
  'America/Fortaleza',
  'America/Recife',
  'America/Bahia',
  'America/Belem',
  'America/Manaus',
  'America/Cuiaba',
  'America/Porto_Velho',
  'America/Boa_Vista',
  'America/Rio_Branco',
  'America/Maceio',
  'America/Araguaina',
  'America/Noronha',
  'America/Santarem',
  'America/Campo_Grande',
]);

const LATAM_TIMEZONE_PREFIXES_OR_NAMES = [
  'America/Argentina/',
  'America/Mexico_City',
  'America/Monterrey',
  'America/Cancun',
  'America/Tijuana',
  'America/Merida',
  'America/Chihuahua',
  'America/Mazatlan',
  'America/Hermosillo',
  'America/Bahia_Banderas',
  'America/Ojinaga',
  'America/Matamoros',
  'America/Bogota',
  'America/Lima',
  'America/Santiago',
  'America/Caracas',
  'America/Montevideo',
  'America/Asuncion',
  'America/La_Paz',
  'America/Guayaquil',
  'America/Guatemala',
  'America/Costa_Rica',
  'America/Panama',
  'America/Santo_Domingo',
  'America/Havana',
  'America/Tegucigalpa',
  'America/Managua',
  'America/El_Salvador',
  'America/Puerto_Rico',
  'America/Belize',
  'America/Guyana',
  'America/Paramaribo',
  'America/Cayenne',
  'America/Jamaica',
  'America/Port-au-Prince',
];

const EUROPE_ATLANTIC_TIMEZONES = new Set([
  'Atlantic/Canary',
  'Atlantic/Madeira',
  'Atlantic/Azores',
  'Atlantic/Faroe',
  'Atlantic/Reykjavik',
]);

export function detectDefaultBillingRegion(lang: AppLanguage): BillingRegion {
  let tz = '';
  let navLang = '';
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    tz = '';
  }
  try {
    navLang = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase();
  } catch {
    navLang = '';
  }

  if (tz.startsWith('Europe/') || EUROPE_ATLANTIC_TIMEZONES.has(tz)) {
    return 'eu';
  }
  if (BRAZIL_TIMEZONES.has(tz) || tz.startsWith('Brazil/')) {
    return 'br';
  }
  if (
    LATAM_TIMEZONE_PREFIXES_OR_NAMES.some((entry) =>
      entry.endsWith('/') ? tz.startsWith(entry) : tz === entry
    )
  ) {
    return 'latam';
  }

  if (lang === 'pt') return 'br';
  if (lang === 'es') {
    return navLang === 'es-es' ? 'eu' : 'latam';
  }
  if (navLang === 'pt-br') return 'br';
  if (navLang === 'es-es' || navLang === 'pt-pt') return 'eu';
  return 'us';
}

interface RegionPricingDisplay {
  region: BillingRegion;
  currency: BillingCurrency;
  zeroDisplay: string;
  monthlyDisplay: string;
}

export function getRegionPricingDisplay(
  region: BillingRegion,
  lang: AppLanguage
): RegionPricingDisplay {
  const isPt = lang === 'pt';
  const isEn = lang === 'en';
  switch (region) {
    case 'br':
      return {
        region: 'br',
        currency: 'brl',
        zeroDisplay: isEn ? 'R$ 0.00' : 'R$ 0,00',
        monthlyDisplay: isEn ? 'R$ 49.90' : 'R$ 49,90',
      };
    case 'latam':
      return {
        region: 'latam',
        currency: 'usd',
        zeroDisplay: isPt ? 'US$ 0,00' : 'US$ 0.00',
        monthlyDisplay: isPt ? 'US$ 12,90' : 'US$ 12.90',
      };
    case 'eu':
      return {
        region: 'eu',
        currency: 'eur',
        zeroDisplay: isEn ? '€ 0.00' : '€ 0,00',
        monthlyDisplay: isEn ? '€ 19.90' : '€ 19,90',
      };
    case 'us':
    default:
      return {
        region: 'us',
        currency: 'usd',
        zeroDisplay: isPt ? 'US$ 0,00' : 'US$ 0.00',
        monthlyDisplay: isPt ? 'US$ 19,90' : 'US$ 19.90',
      };
  }
}

class AuthService {
  private inMemorySessionIds = new Map<string, string>();
  private pendingSessionClaim = false;
  private inFlightClaim: { uid: string; promise: Promise<string> } | null = null;
  private inFlightResolve: { uid: string; promise: Promise<AuthBootstrapState> } | null = null;
  private pendingSignedOutNotice: string | null = null;
  private ensureSessionWatcher: ((uid: string) => void) | null = null;

  private isBrowser(): boolean {
    return typeof window !== 'undefined' && typeof localStorage !== 'undefined';
  }

  private getPendingProfileKey(uid: string): string {
    return `${PENDING_PROFILE_PREFIX}${uid}`;
  }

  private savePendingProfile(uid: string, payload: PendingProfilePayload): void {
    if (!this.isBrowser()) return;
    try {
      localStorage.setItem(this.getPendingProfileKey(uid), JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }

  private readPendingProfile(uid: string): PendingProfilePayload | null {
    if (!this.isBrowser()) return null;
    try {
      const raw = localStorage.getItem(this.getPendingProfileKey(uid));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<PendingProfilePayload>;
      if (!parsed.name || typeof parsed.isStudent !== 'boolean') return null;
      return {
        name: parsed.name.trim(),
        isStudent: parsed.isStudent,
        crm: parsed.isStudent ? '' : (parsed.crm || '').trim().toUpperCase(),
      };
    } catch {
      return null;
    }
  }

  private clearPendingProfile(uid: string): void {
    if (!this.isBrowser()) return;
    try {
      localStorage.removeItem(this.getPendingProfileKey(uid));
    } catch {
      // ignore
    }
  }

  private getSessionCacheKey(uid: string): string {
    return `${SESSION_CACHE_PREFIX}${uid}`;
  }

  private saveCachedSession(uid: string, session: AuthSession): void {
    if (!this.isBrowser()) return;
    try {
      const payload: CachedAuthSessionPayload = {
        session,
        cachedAt: Date.now(),
      };
      localStorage.setItem(this.getSessionCacheKey(uid), JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }

  private readCachedSession(uid: string): AuthSession | null {
    if (!this.isBrowser()) return null;
    try {
      const raw = localStorage.getItem(this.getSessionCacheKey(uid));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<CachedAuthSessionPayload>;
      if (
        !parsed.session ||
        typeof parsed.cachedAt !== 'number' ||
        parsed.session.accountId !== uid
      ) {
        return null;
      }
      if (Date.now() - parsed.cachedAt > SESSION_CACHE_MAX_AGE_MS) {
        return null;
      }
      const isOwner = isClinicAccessEmail(parsed.session.email);
      const isStaff = Boolean(
        !isOwner &&
          parsed.session.clinicAccessEnabled &&
          parsed.session.clinicId &&
          parsed.session.clinicOwnerUid &&
          (parsed.session.clinicRole === 'medico' || parsed.session.clinicRole === 'recepcao')
      );
      return {
        ...parsed.session,
        clinicAccessEnabled: isOwner || isStaff,
        isClinicOwner: isOwner,
        clinicId: isOwner ? `clinic-${uid}` : isStaff ? parsed.session.clinicId : undefined,
        clinicOwnerUid: isOwner ? uid : isStaff ? parsed.session.clinicOwnerUid : undefined,
        clinicRole: isOwner ? 'gestor' : isStaff ? parsed.session.clinicRole : undefined,
      };
    } catch {
      return null;
    }
  }

  private clearCachedSession(uid: string): void {
    if (!this.isBrowser()) return;
    try {
      localStorage.removeItem(this.getSessionCacheKey(uid));
    } catch {
      // ignore
    }
  }

  private getSessionIdKey(uid: string): string {
    return `${ACTIVE_SESSION_ID_PREFIX}${uid}`;
  }

  private generateSessionId(slot?: DeviceSlot): string {
    const prefix = slot === 'mobile' ? 'mob' : slot === 'desktop' ? 'dsk' : 'sess';
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
    }
    const bytes = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${prefix}_${hex}`;
  }

  private getLocalSessionId(uid: string): string | null {
    const inMem = this.inMemorySessionIds.get(uid);
    if (this.isBrowser()) {
      try {
        const stored = localStorage.getItem(this.getSessionIdKey(uid));
        if (stored && /^[a-zA-Z0-9_-]{16,64}$/.test(stored)) {
          this.inMemorySessionIds.set(uid, stored);
          return stored;
        }
      } catch {
        // ignore storage errors
      }
    }
    return inMem ?? null;
  }

  private saveLocalSessionId(uid: string, sessionId: string): void {
    this.inMemorySessionIds.set(uid, sessionId);
    if (!this.isBrowser()) return;
    try {
      localStorage.setItem(this.getSessionIdKey(uid), sessionId);
    } catch {
      // ignore storage quota errors
    }
  }

  private clearLocalSessionId(uid: string): void {
    this.inMemorySessionIds.delete(uid);
    if (!this.isBrowser()) return;
    try {
      localStorage.removeItem(this.getSessionIdKey(uid));
    } catch {
      // ignore
    }
  }

  public getCurrentActiveSessionId(): string | null {
    const uid = auth.currentUser?.uid;
    if (!uid) return null;
    return this.getLocalSessionId(uid);
  }

  private getSessionReplacedNotice(
    lang: AppLanguage,
    isProDualSlot = false,
    slot?: DeviceSlot
  ): string {
    if (isProDualSlot) {
      if (slot === 'mobile') {
        return tr(
          lang,
          'Sua conta foi conectada em outro celular ou tablet. O plano UltrAI Med Pro permite 1 celular + 1 computador simultâneos — entre novamente para usar este aparelho.',
          'Your account was signed in on another phone or tablet. UltrAI Med Pro allows 1 mobile + 1 computer simultaneously — sign in again to use this device.',
          'Su cuenta se inició en otro celular o tablet. UltrAI Med Pro permite 1 celular + 1 computadora simultáneos — inicie sesión nuevamente para usar este dispositivo.'
        );
      }
      return tr(
        lang,
        'Sua conta foi conectada em outro computador. O plano UltrAI Med Pro permite 1 celular + 1 computador simultâneos — entre novamente para usar este computador.',
        'Your account was signed in on another computer. UltrAI Med Pro allows 1 mobile + 1 computer simultaneously — sign in again to use this computer.',
        'Su cuenta se inició en otra computadora. UltrAI Med Pro permite 1 celular + 1 computadora simultáneos — inicie sesión nuevamente para usar esta computadora.'
      );
    }

    return tr(
      lang,
      'Sua conta foi conectada em outro dispositivo. Apenas um login ativo por vez é permitido — entre novamente para usar este aparelho.',
      'Your account was signed in on another device. Only one active login at a time is allowed — sign in again to use this device.',
      'Su cuenta se inició en otro dispositivo. Solo se permite un inicio de sesión activo a la vez — inicie sesión nuevamente para usar este equipo.'
    );
  }

  private consumePendingSignedOutNotice(): string | undefined {
    const notice = this.pendingSignedOutNotice;
    this.pendingSignedOutNotice = null;
    return notice || undefined;
  }

  private async claimActiveSessionForUser(uid: string, email?: string | null): Promise<string> {
    if (this.inFlightClaim?.uid === uid) {
      return this.inFlightClaim.promise;
    }

    const claimPromise = (async () => {
      const isProDualSlot = isProMultiDevicePilotEmail(email || auth.currentUser?.email);
      const slot: DeviceSlot | undefined = isProDualSlot ? detectCurrentDeviceSlot() : undefined;
      const nextSessionId = this.generateSessionId(slot);
      this.saveLocalSessionId(uid, nextSessionId);

      const path = `users/${uid}`;
      const userRef = doc(db, 'users', uid);

      const updatePayload =
        isProDualSlot && slot === 'mobile'
          ? {
              activeMobileSessionId: nextSessionId,
              mobileSessionUpdatedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }
          : isProDualSlot && slot === 'desktop'
            ? {
                activeDesktopSessionId: nextSessionId,
                desktopSessionUpdatedAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              }
            : {
                activeSessionId: nextSessionId,
                sessionUpdatedAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              };

      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await updateDoc(userRef, updatePayload);
          this.ensureSessionWatcher?.(uid);
          return nextSessionId;
        } catch (error) {
          if (!this.isTransientError(error) || attempt === 2) {
            handleFirestoreError(error, OperationType.UPDATE, path);
          }
          await this.delay(450 * (attempt + 1));
        }
      }

      return nextSessionId;
    })().finally(() => {
      if (this.inFlightClaim?.uid === uid) {
        this.inFlightClaim = null;
      }
    });

    this.inFlightClaim = { uid, promise: claimPromise };
    return claimPromise;
  }

  private async forceSignOutSessionReplaced(
    uid: string,
    lang: AppLanguage,
    isProDualSlot = false,
    slot?: DeviceSlot
  ): Promise<AuthBootstrapState> {
    const notice = this.getSessionReplacedNotice(lang, isProDualSlot, slot);
    this.pendingSessionClaim = false;
    this.clearCachedSession(uid);
    this.clearLocalSessionId(uid);
    this.pendingSignedOutNotice = notice;
    try {
      await signOut(auth);
    } catch {
      // ignore signOut failures when already signed out
    }
    return { status: 'signed_out', notice };
  }

  public async handleRemoteSessionReplaced(lang: AppLanguage = 'pt'): Promise<void> {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const isProDualSlot = isProMultiDevicePilotEmail(auth.currentUser?.email);
    const slot = isProDualSlot ? detectCurrentDeviceSlot() : undefined;
    await this.forceSignOutSessionReplaced(uid, lang, isProDualSlot, slot);
  }

  private async delay(ms: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  private isPermanentAuthError(error: unknown): boolean {
    const code = error instanceof FirebaseError ? error.code : '';
    return (
      code === 'auth/user-disabled' ||
      code === 'auth/user-token-expired' ||
      code === 'auth/invalid-user-token' ||
      code === 'auth/user-not-found'
    );
  }

  private isTransientError(error: unknown): boolean {
    if (this.isPermanentAuthError(error)) return false;

    const status =
      typeof (error as { status?: unknown } | null)?.status === 'number'
        ? (error as { status: number }).status
        : 0;
    if (status === 408 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
      return true;
    }

    const code = error instanceof FirebaseError ? error.code : '';
    if (
      code === 'auth/network-request-failed' ||
      code === 'unavailable' ||
      code === 'deadline-exceeded' ||
      code === 'aborted' ||
      code === 'internal' ||
      code === 'resource-exhausted' ||
      code === 'unknown'
    ) {
      return true;
    }

    const message = error instanceof Error ? error.message : String(error || '');
    return /network|failed to fetch|fetch failed|load failed|offline|unavailable|timeout|timed out|aborted|ECONNREFUSED|502|503|504/i.test(
      message
    );
  }

  private requestDurableStorage(): void {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      void navigator.storage.persist().catch(() => undefined);
    }
  }

  private mapFirebaseAuthError(error: unknown, lang: AppLanguage): string {
    const code = error instanceof FirebaseError ? error.code : '';
    switch (code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return tr(
          lang,
          'E-mail ou senha incorretos. Verifique seus dados de acesso.',
          'Invalid email or password. Please verify your credentials.',
          'Correo electrónico o contraseña incorrectos. Verifique sus credenciales.'
        );
      case 'auth/email-already-in-use':
        return tr(
          lang,
          'Já existe uma conta cadastrada com este e-mail. Faça login na aba Entrar.',
          'An account with this email already exists. Please sign in instead.',
          'Ya existe una cuenta registrada con este correo. Inicie sesión en la pestaña Entrar.'
        );
      case 'auth/invalid-email':
        return tr(
          lang,
          'Informe um e-mail válido.',
          'Please enter a valid email address.',
          'Ingrese un correo electrónico válido.'
        );
      case 'auth/weak-password':
        return tr(
          lang,
          'A senha deve ter pelo menos 6 caracteres.',
          'Password must be at least 6 characters long.',
          'La contraseña debe tener al menos 6 caracteres.'
        );
      case 'auth/too-many-requests':
        return tr(
          lang,
          'Muitas tentativas seguidas. Aguarde alguns minutos antes de tentar novamente.',
          'Too many attempts. Please wait a few minutes before trying again.',
          'Demasiados intentos seguidos. Espere unos minutos antes de volver a intentarlo.'
        );
      case 'auth/network-request-failed':
        return tr(
          lang,
          'Sem conexão com a internet. Verifique sua rede e tente novamente.',
          'Network error. Please check your internet connection and try again.',
          'Sin conexión a internet. Verifique su red e inténtelo de nuevo.'
        );
      case 'auth/operation-not-allowed':
        return tr(
          lang,
          'Login por E-mail/Senha ainda não habilitado no console do Firebase.',
          'Email/Password sign-in is not yet enabled in the Firebase console.',
          'El inicio de sesión con correo/contraseña aún no está habilitado en Firebase.'
        );
      default:
        return error instanceof Error && error.message
          ? error.message
          : tr(
              lang,
              'Não foi possível autenticar sua conta. Tente novamente.',
              'Unable to authenticate your account. Please try again.',
              'No fue posible autenticar su cuenta. Inténtelo de nuevo.'
            );
    }
  }

  private validateProfileFields(
    params: { name: string; crm: string; isStudent: boolean },
    lang: AppLanguage
  ): { ok: true; name: string; crm: string; isStudent: boolean } | { ok: false; message: string } {
    const name = params.name.trim();
    const isStudent = Boolean(params.isStudent);
    const crm = isStudent ? '' : params.crm.trim().toUpperCase();

    if (name.length < 2 || name.length > 120) {
      return {
        ok: false,
        message: tr(
          lang,
          'Informe seu nome completo (entre 2 e 120 caracteres).',
          'Please enter your full name (2 to 120 characters).',
          'Ingrese su nombre completo (entre 2 y 120 caracteres).'
        ),
      };
    }

    if (!isStudent && (crm.length < 3 || crm.length > 40)) {
      return {
        ok: false,
        message: tr(
          lang,
          'Informe um registro profissional ou licença médica válida (entre 3 e 40 caracteres).',
          'Please enter a valid medical license ID (3 to 40 characters).',
          'Ingrese un registro profesional o matrícula médica válida (entre 3 y 40 caracteres).'
        ),
      };
    }

    return { ok: true, name, crm, isStudent };
  }

  private evaluateAccountStatus(account: PhysicianAccount): {
    status: SubscriptionStatus;
    daysRemaining: number;
  } {
    const now = Date.now();

    if (account.subscriptionStatus === 'active' && account.subscriptionEndsAt) {
      const endMs = new Date(account.subscriptionEndsAt).getTime();
      if (endMs > now) {
        const days = Math.max(1, Math.ceil((endMs - now) / DAY_MS));
        return { status: 'active', daysRemaining: days };
      }
      return { status: 'expired', daysRemaining: 0 };
    }

    if (account.subscriptionStatus === 'trial') {
      const trialEndMs = new Date(account.trialEndsAt).getTime();
      if (trialEndMs > now) {
        const days = Math.max(1, Math.ceil((trialEndMs - now) / DAY_MS));
        return { status: 'trial', daysRemaining: days };
      }
      return { status: 'expired', daysRemaining: 0 };
    }

    return { status: 'expired', daysRemaining: 0 };
  }

  private toSession(
    account: PhysicianAccount,
    status: SubscriptionStatus,
    daysRemaining: number,
    billing?: BillingStatusSnapshot
  ): AuthSession {
    const isProPilot = isProMultiDevicePilotEmail(account.email);
    const multiDeviceSyncEnabled = billing?.multiDeviceSyncEnabled ?? isProPilot;
    const planTier: PlanTier = billing?.planTier ?? (multiDeviceSyncEnabled ? 'pro' : 'essential');
    return {
      accountId: account.id,
      name: account.name,
      crm: account.crm,
      isStudent: Boolean(account.isStudent),
      email: account.email,
      subscriptionStatus: status,
      daysRemaining,
      cancelAtPeriodEnd: billing?.cancelAtPeriodEnd,
      currentPeriodEnd: billing?.currentPeriodEnd,
      billingPhase: billing?.billingPhase,
      stripeConfigured: billing?.stripeConfigured,
      region: billing?.region,
      currency: billing?.currency,
      month1Display: billing?.month1Display,
      monthlyDisplay: billing?.monthlyDisplay,
      trialExtensionUsed: billing?.trialExtensionUsed,
      firstMonthDiscountApplied: billing?.firstMonthDiscountApplied,
      planTier,
      multiDeviceSyncEnabled,
      clinicAccessEnabled: isClinicAccessEmail(account.email),
      isClinicOwner: isClinicAccessEmail(account.email),
      clinicId: isClinicAccessEmail(account.email) ? `clinic-${account.id}` : undefined,
      clinicOwnerUid: isClinicAccessEmail(account.email) ? account.id : undefined,
      clinicRole: isClinicAccessEmail(account.email) ? 'gestor' : undefined,
      mustChangePassword: false,
      deviceSlot: detectCurrentDeviceSlot(),
    };
  }

  private buildClinicStaffSession(
    uid: string,
    fallbackEmail: string | null | undefined,
    membership: FirestoreClinicMembershipDoc
  ): AuthSession {
    const role: ClinicStaffRole = membership.role === 'recepcao' ? 'recepcao' : 'medico';
    return {
      accountId: uid,
      name: (membership.name || '').trim() || 'Profissional',
      crm: role === 'medico' ? (membership.crm || '').trim().toUpperCase() : '',
      isStudent: false,
      email: (membership.email || fallbackEmail || '').trim().toLowerCase(),
      subscriptionStatus: 'active',
      daysRemaining: 30,
      planTier: 'pro',
      multiDeviceSyncEnabled: false,
      clinicAccessEnabled: true,
      clinicId: membership.clinicId,
      clinicOwnerUid: membership.ownerUid,
      clinicRole: role,
      isClinicOwner: false,
      mustChangePassword: Boolean(membership.mustChangePassword),
      deviceSlot: detectCurrentDeviceSlot(),
    };
  }

  private async readClinicMembership(uid: string): Promise<FirestoreClinicMembershipDoc | null> {
    const membershipRef = doc(db, 'clinic_memberships', uid);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const snap = await getDocFromServer(membershipRef);
        if (!snap.exists()) return null;
        return snap.data() as FirestoreClinicMembershipDoc;
      } catch (error) {
        if (this.isTransientError(error) && attempt === 1) {
          try {
            const cachedSnap = await getDoc(membershipRef);
            if (!cachedSnap.exists()) return null;
            return cachedSnap.data() as FirestoreClinicMembershipDoc;
          } catch {
            return null;
          }
        }
        if (!this.isTransientError(error)) {
          return null;
        }
        await this.delay(350);
      }
    }
    return null;
  }

  private mapDocToAccount(uid: string, data: FirestoreUserProfileDoc): PhysicianAccount {
    return {
      id: uid,
      name: data.name,
      crm: data.isStudent ? '' : (data.crm || '').trim().toUpperCase(),
      isStudent: Boolean(data.isStudent),
      email: data.email,
      trialEndsAt: data.trialEndsAt.toDate().toISOString(),
      subscriptionStatus: data.subscriptionStatus,
      subscriptionEndsAt: data.subscriptionEndsAt
        ? data.subscriptionEndsAt.toDate().toISOString()
        : undefined,
    };
  }

  private async ensureFreshVerifiedToken(user: User): Promise<boolean> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        if (!user.emailVerified) {
          await user.reload();
        }
        if (!user.emailVerified) {
          return false;
        }
        const tokenResult = await user.getIdTokenResult();
        if (!tokenResult.claims?.email_verified) {
          await user.getIdToken(true);
        }
        return true;
      } catch (err) {
        if (!this.isTransientError(err) || attempt === 2) {
          if (user.emailVerified && this.isTransientError(err)) {
            return true;
          }
          throw err;
        }
        await this.delay(400 * (attempt + 1));
      }
    }
    return user.emailVerified;
  }

  private async createUserProfileDoc(
    user: User,
    profile: PendingProfilePayload
  ): Promise<PhysicianAccount> {
    const path = `users/${user.uid}`;
    const userRef = doc(db, 'users', user.uid);
    const trialEndsMs = Date.now() + TRIAL_DAYS * DAY_MS;
    const trialEndsAt = Timestamp.fromMillis(trialEndsMs);
    const email = (user.email || '').trim().toLowerCase();
    const initialSessionId = this.generateSessionId();
    this.saveLocalSessionId(user.uid, initialSessionId);

    try {
      await setDoc(userRef, {
        uid: user.uid,
        name: profile.name.slice(0, 120),
        email: email.slice(0, 160),
        isStudent: Boolean(profile.isStudent),
        crm: profile.isStudent ? '' : profile.crm.trim().toUpperCase().slice(0, 40),
        subscriptionStatus: 'trial',
        trialEndsAt,
        activeSessionId: initialSessionId,
        sessionUpdatedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    this.pendingSessionClaim = false;
    this.clearPendingProfile(user.uid);

    return {
      id: user.uid,
      name: profile.name,
      crm: profile.isStudent ? '' : profile.crm.trim().toUpperCase(),
      isStudent: Boolean(profile.isStudent),
      email,
      trialEndsAt: new Date(trialEndsMs).toISOString(),
      subscriptionStatus: 'trial',
    };
  }

  public async fetchBillingStatus(
    lang: AppLanguage = 'pt',
    forceRefresh = false
  ): Promise<BillingStatusSnapshot> {
    let token = await this.getIdToken();
    if (!token) {
      const authError = new Error(
        tr(
          lang,
          'Sua sessão expirou. Faça login novamente.',
          'Your session expired. Please sign in again.',
          'Su sesión expiró. Inicie sesión nuevamente.'
        )
      ) as Error & { status?: number };
      authError.status = 401;
      throw authError;
    }

    const url = `/api/billing/status?language=${encodeURIComponent(lang)}${forceRefresh ? '&refresh=1' : ''}`;
    let lastError: unknown;

    for (let attempt = 0; attempt < 3; attempt++) {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeoutId = controller ? setTimeout(() => controller.abort(), 10_000) : null;
      try {
        const res = await fetch(url, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          ...(controller ? { signal: controller.signal } : {}),
        });

        if (res.status === 401 && attempt === 0 && auth.currentUser) {
          const refreshed = await this.getIdToken(true);
          if (refreshed) {
            token = refreshed;
            continue;
          }
        }

        const data = (await res.json().catch(() => ({}))) as Partial<BillingStatusSnapshot> & {
          error?: string;
        };
        if (!res.ok) {
          const httpError = new Error(
            data.error ||
              tr(
                lang,
                'Não foi possível verificar o status da assinatura.',
                'Unable to verify subscription status.',
                'No fue posible verificar el estado de la suscripción.'
              )
          ) as Error & { status?: number };
          httpError.status = res.status;
          throw httpError;
        }

        return data as BillingStatusSnapshot;
      } catch (err) {
        lastError = err;
        if (!this.isTransientError(err) || attempt === 2) {
          throw err;
        }
        await this.delay(500 * (attempt + 1));
      } finally {
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
        }
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error(
          tr(
            lang,
            'Não foi possível verificar o status da assinatura.',
            'Unable to verify subscription status.',
            'No fue posible verificar el estado de la suscripción.'
          )
        );
  }

  public async createStripeCheckout(
    lang: AppLanguage = 'pt',
    name?: string,
    region: BillingRegion = detectDefaultBillingRegion(lang)
  ): Promise<
    | { ok: true; alreadyActive?: boolean; url?: string; sessionId?: string }
    | { ok: false; message: string }
  > {
    const token = await this.getIdToken();
    if (!token) {
      return {
        ok: false,
        message: tr(
          lang,
          'Sua sessão expirou. Faça login novamente.',
          'Your session expired. Please sign in again.',
          'Su sesión expiró. Inicie sesión nuevamente.'
        ),
      };
    }

    try {
      const res = await fetch('/api/billing/create-checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ language: lang, name, region }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        alreadyActive?: boolean;
        url?: string;
        sessionId?: string;
        error?: string;
      };

      if (!res.ok) {
        return {
          ok: false,
          message:
            data.error ||
            tr(
              lang,
              `Não foi possível iniciar o checkout com cartão (HTTP ${res.status}).`,
              `Unable to start card checkout (HTTP ${res.status}).`,
              `No fue posible iniciar el pago con tarjeta (HTTP ${res.status}).`
            ),
        };
      }

      return {
        ok: true,
        alreadyActive: data.alreadyActive,
        url: data.url,
        sessionId: data.sessionId,
      };
    } catch {
      return {
        ok: false,
        message: tr(
          lang,
          'Erro de conexão ao iniciar o checkout da Stripe.',
          'Network error while starting Stripe checkout.',
          'Error de conexión al iniciar Stripe Checkout.'
        ),
      };
    }
  }

  public async confirmStripeCheckout(
    sessionId: string,
    lang: AppLanguage = 'pt'
  ): Promise<{ ok: true; status: BillingStatusSnapshot } | { ok: false; message: string }> {
    const token = await this.getIdToken();
    if (!token) {
      return {
        ok: false,
        message: tr(
          lang,
          'Sua sessão expirou. Faça login novamente.',
          'Your session expired. Please sign in again.',
          'Su sesión expiró. Inicie sesión nuevamente.'
        ),
      };
    }

    try {
      const res = await fetch('/api/billing/confirm-checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ sessionId, language: lang }),
      });

      const data = (await res.json().catch(() => ({}))) as BillingStatusSnapshot & {
        error?: string;
      };
      if (!res.ok) {
        return {
          ok: false,
          message:
            data.error ||
            tr(
              lang,
              'Não foi possível confirmar a assinatura na Stripe.',
              'Unable to confirm Stripe subscription.',
              'No fue posible confirmar la suscripción en Stripe.'
            ),
        };
      }

      return { ok: true, status: data };
    } catch {
      return {
        ok: false,
        message: tr(
          lang,
          'Erro de conexão ao confirmar assinatura.',
          'Network error while confirming subscription.',
          'Error de conexión al confirmar la suscripción.'
        ),
      };
    }
  }

  public async createStripePortal(
    lang: AppLanguage = 'pt'
  ): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
    const token = await this.getIdToken();
    if (!token) {
      return {
        ok: false,
        message: tr(
          lang,
          'Sua sessão expirou. Faça login novamente.',
          'Your session expired. Please sign in again.',
          'Su sesión expiró. Inicie sesión nuevamente.'
        ),
      };
    }

    try {
      const res = await fetch('/api/billing/create-portal', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ language: lang }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
      };
      if (!res.ok || !data.url) {
        return {
          ok: false,
          message:
            data.error ||
            tr(
              lang,
              'Não foi possível abrir o gerenciamento da assinatura.',
              'Unable to open subscription portal.',
              'No fue posible abrir el portal de suscripción.'
            ),
        };
      }

      return { ok: true, url: data.url };
    } catch {
      return {
        ok: false,
        message: tr(
          lang,
          'Erro de conexão ao acessar o portal da Stripe.',
          'Network error while opening Stripe portal.',
          'Error de conexión al abrir el portal de Stripe.'
        ),
      };
    }
  }

  public async cancelTrialWithFeedback(params: {
    reason: TrialCancelReason;
    rating: number;
    comment: string;
    name?: string;
    lang?: AppLanguage;
  }): Promise<
    | { ok: true; status: BillingStatusSnapshot; emailNotified: boolean }
    | { ok: false; message: string }
  > {
    const lang = params.lang || 'pt';
    const token = await this.getIdToken();
    if (!token) {
      return {
        ok: false,
        message: tr(
          lang,
          'Sua sessão expirou. Faça login novamente.',
          'Your session expired. Please sign in again.',
          'Su sesión expiró. Inicie sesión nuevamente.'
        ),
      };
    }

    try {
      const res = await fetch('/api/billing/cancel-trial', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          language: lang,
          reason: params.reason,
          rating: params.rating,
          comment: params.comment.slice(0, 500),
          name: params.name,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        status?: BillingStatusSnapshot;
        emailNotified?: boolean;
        error?: string;
      };

      if (!res.ok || !data.status) {
        return {
          ok: false,
          message:
            data.error ||
            tr(
              lang,
              'Não foi possível cancelar o teste grátis agora. Tente novamente.',
              'Unable to cancel your free trial right now. Please try again.',
              'No fue posible cancelar su prueba gratis ahora. Inténtelo de nuevo.'
            ),
        };
      }

      return {
        ok: true,
        status: data.status,
        emailNotified: Boolean(data.emailNotified),
      };
    } catch {
      return {
        ok: false,
        message: tr(
          lang,
          'Erro de conexão ao cancelar o teste grátis.',
          'Network error while canceling your free trial.',
          'Error de conexión al cancelar la prueba gratis.'
        ),
      };
    }
  }

  public async applyTrialSaveOffer(params: {
    offerType: TrialSaveOfferType;
    reason: TrialCancelReason;
    rating: number;
    comment: string;
    name?: string;
    lang?: AppLanguage;
  }): Promise<
    | { ok: true; offerType: TrialSaveOfferType; status: BillingStatusSnapshot; emailNotified: boolean }
    | { ok: false; message: string }
  > {
    const lang = params.lang || 'pt';
    const token = await this.getIdToken();
    if (!token) {
      return {
        ok: false,
        message: tr(
          lang,
          'Sua sessão expirou. Faça login novamente.',
          'Your session expired. Please sign in again.',
          'Su sesión expiró. Inicie sesión nuevamente.'
        ),
      };
    }

    try {
      const res = await fetch('/api/billing/trial-save-offer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          language: lang,
          offerType: params.offerType,
          reason: params.reason,
          rating: params.rating,
          comment: params.comment.slice(0, 500),
          name: params.name,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        offerType?: TrialSaveOfferType;
        status?: BillingStatusSnapshot;
        emailNotified?: boolean;
        error?: string;
      };

      if (!res.ok || !data.status) {
        return {
          ok: false,
          message:
            data.error ||
            tr(
              lang,
              'Não foi possível aplicar o benefício agora. Tente novamente.',
              'Unable to apply this offer right now. Please try again.',
              'No fue posible aplicar el beneficio ahora. Inténtelo de nuevo.'
            ),
        };
      }

      return {
        ok: true,
        offerType: data.offerType || params.offerType,
        status: data.status,
        emailNotified: Boolean(data.emailNotified),
      };
    } catch {
      return {
        ok: false,
        message: tr(
          lang,
          'Erro de conexão ao aplicar o benefício.',
          'Network error while applying the offer.',
          'Error de conexión al aplicar el beneficio.'
        ),
      };
    }
  }

  public async refreshCurrentUserState(
    lang: AppLanguage = 'pt',
    forceBillingRefresh = true
  ): Promise<AuthBootstrapState> {
    await auth.authStateReady();
    const user = auth.currentUser;
    if (!user) return { status: 'signed_out' };
    return this.resolveSignedInUser(user, lang, forceBillingRefresh);
  }

  private async resolveSignedInUser(
    user: User,
    lang: AppLanguage,
    forceBillingRefresh = false
  ): Promise<AuthBootstrapState> {
    if (!forceBillingRefresh && this.inFlightResolve?.uid === user.uid) {
      return this.inFlightResolve.promise;
    }

    const resolvePromise = this.resolveSignedInUserInternal(user, lang, forceBillingRefresh).finally(
      () => {
        if (this.inFlightResolve?.uid === user.uid && this.inFlightResolve.promise === resolvePromise) {
          this.inFlightResolve = null;
        }
      }
    );

    if (!forceBillingRefresh) {
      this.inFlightResolve = { uid: user.uid, promise: resolvePromise };
    }
    return resolvePromise;
  }

  private async resolveSignedInUserInternal(
    user: User,
    lang: AppLanguage,
    forceBillingRefresh = false
  ): Promise<AuthBootstrapState> {
    // Check if this Firebase user is a clinic staff member provisioned by the clinic owner (Gestor)
    if (!isClinicAccessEmail(user.email)) {
      const membership = await this.readClinicMembership(user.uid);
      if (membership) {
        this.pendingSessionClaim = false;
        if (!membership.active) {
          const disabledNotice = tr(
            lang,
            'Seu acesso à clínica está desativado. Procure o gestor da clínica para reativar.',
            'Your clinic access has been disabled. Please contact the clinic manager.',
            'Su acceso a la clínica está desactivado. Contacte al gestor de la clínica.'
          );
          this.clearCachedSession(user.uid);
          this.clearLocalSessionId(user.uid);
          this.pendingSignedOutNotice = disabledNotice;
          await signOut(auth).catch(() => undefined);
          return { status: 'signed_out', notice: disabledNotice };
        }

        this.requestDurableStorage();
        const staffSession = this.buildClinicStaffSession(user.uid, user.email, membership);
        this.saveCachedSession(user.uid, staffSession);
        return {
          status: 'authenticated',
          session: staffSession,
        };
      }
    }

    const verified = await this.ensureFreshVerifiedToken(user);
    if (!verified) {
      this.pendingSessionClaim = false;
      this.clearCachedSession(user.uid);
      return {
        status: 'pending_verification',
        email: user.email || '',
      };
    }

    if (this.inFlightClaim?.uid === user.uid) {
      await this.inFlightClaim.promise;
    }

    const path = `users/${user.uid}`;
    const userRef = doc(db, 'users', user.uid);
    let snap;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        snap = await getDocFromServer(userRef);
        break;
      } catch (error) {
        if (this.isTransientError(error) && attempt === 2) {
          try {
            snap = await getDoc(userRef);
            break;
          } catch {
            // fall through to standard error handling below
          }
        }
        if (!this.isTransientError(error) || attempt === 2) {
          handleFirestoreError(error, OperationType.GET, path);
        }
        await this.delay(450 * (attempt + 1));
      }
    }

    let account: PhysicianAccount | null = null;
    if (snap && snap.exists()) {
      const profileData = snap.data() as FirestoreUserProfileDoc;
      account = this.mapDocToAccount(user.uid, profileData);
      this.clearPendingProfile(user.uid);

      const isProDualSlot = isProMultiDevicePilotEmail(profileData.email || user.email);
      const currentSlot = detectCurrentDeviceSlot();
      const rawRemoteSlotSession = isProDualSlot
        ? currentSlot === 'mobile'
          ? profileData.activeMobileSessionId
          : profileData.activeDesktopSessionId
        : profileData.activeSessionId;

      const remoteSessionId =
        typeof rawRemoteSlotSession === 'string' && rawRemoteSlotSession.length >= 16
          ? rawRemoteSlotSession
          : null;

      if (this.inFlightClaim?.uid === user.uid) {
        await this.inFlightClaim.promise;
      } else if (this.pendingSessionClaim || !remoteSessionId) {
        this.pendingSessionClaim = false;
        await this.claimActiveSessionForUser(user.uid, profileData.email || user.email);
      } else {
        const localSessionId = this.getLocalSessionId(user.uid);
        const expectedPrefix = isProDualSlot
          ? currentSlot === 'mobile'
            ? 'mob_'
            : 'dsk_'
          : '';
        const hasValidPrefix = !expectedPrefix || (localSessionId?.startsWith(expectedPrefix) ?? false);
        if (!localSessionId || !hasValidPrefix || localSessionId !== remoteSessionId) {
          return this.forceSignOutSessionReplaced(user.uid, lang, isProDualSlot, currentSlot);
        }
      }
    } else {
      const pending = this.readPendingProfile(user.uid);
      if (pending) {
        account = await this.createUserProfileDoc(user, pending);
      } else {
        this.pendingSessionClaim = false;
        this.clearCachedSession(user.uid);
        return {
          status: 'needs_profile_completion',
          email: user.email || '',
          defaultName: user.displayName || '',
        };
      }
    }

    const proGrant = getProGrantInfo(account.email || user.email);
    const isProPilotAccount = proGrant.active;
    const proFallbackStatus: SubscriptionStatus =
      proGrant.kind === 'timed_trial' ? 'trial' : 'active';
    const proFallbackDays = proGrant.daysRemaining ?? 30;
    const proFallbackEndIso =
      proGrant.kind === 'timed_trial' && typeof proGrant.expiresAtMs === 'number'
        ? new Date(proGrant.expiresAtMs).toISOString()
        : undefined;

    let billing: BillingStatusSnapshot | undefined;
    try {
      billing = await this.fetchBillingStatus(lang, forceBillingRefresh);
    } catch (err) {
      if (isProPilotAccount) {
        this.requestDurableStorage();
        const session = this.toSession(account, proFallbackStatus, proFallbackDays, {
          stripeConfigured: true,
          hasAccess: true,
          subscriptionStatus: proFallbackStatus,
          daysRemaining: proFallbackDays,
          eligibleForTrial: false,
          cancelAtPeriodEnd: false,
          currentPeriodEnd: proFallbackEndIso,
          trialEnd: proFallbackEndIso,
          billingPhase: proGrant.kind === 'timed_trial' ? 'trial' : 'recurring_monthly',
          planTier: 'pro',
          multiDeviceSyncEnabled: true,
        });
        this.saveCachedSession(user.uid, session);
        return {
          status: 'authenticated',
          session,
        };
      }

      if (this.isTransientError(err)) {
        const cachedSession = this.readCachedSession(user.uid);
        if (cachedSession) {
          return {
            status: 'authenticated',
            session: cachedSession,
          };
        }
      }

      const preview: ExpiredAccountPreview = {
        id: account.id,
        name: account.name,
        crm: account.crm,
        isStudent: Boolean(account.isStudent),
        email: account.email,
      };
      const detailMessage =
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : tr(
              lang,
              'Não foi possível validar sua assinatura no momento. Conclua ou verifique sua assinatura no cartão abaixo.',
              'Unable to verify your subscription right now. Please check or activate your card subscription below.',
              'No fue posible verificar su suscripción en este momento. Revise o active su suscripción con tarjeta abajo.'
            );
      return {
        status: 'expired',
        account: preview,
        message: detailMessage,
      };
    }

    if (billing.stripeConfigured) {
      if (!billing.hasAccess) {
        if (isProPilotAccount) {
          this.requestDurableStorage();
          const session = this.toSession(account, proFallbackStatus, proFallbackDays, {
            ...billing,
            hasAccess: true,
            subscriptionStatus: proFallbackStatus,
            daysRemaining: proFallbackDays,
            currentPeriodEnd: proFallbackEndIso ?? billing.currentPeriodEnd,
            trialEnd: proFallbackEndIso ?? billing.trialEnd,
            billingPhase: proGrant.kind === 'timed_trial' ? 'trial' : 'recurring_monthly',
            planTier: 'pro',
            multiDeviceSyncEnabled: true,
          });
          this.saveCachedSession(user.uid, session);
          return {
            status: 'authenticated',
            session,
          };
        }

        this.clearCachedSession(user.uid);
        const preview: ExpiredAccountPreview = {
          id: account.id,
          name: account.name,
          crm: account.crm,
          isStudent: Boolean(account.isStudent),
          email: account.email,
          billingStatus: billing,
        };
        const defaultRegion = billing.region || detectDefaultBillingRegion(lang);
        const zeroStr = getRegionPricingDisplay(defaultRegion, lang).zeroDisplay;
        return {
          status: 'expired',
          account: preview,
          message: billing.eligibleForTrial
            ? tr(
                lang,
                `E-mail confirmado! Cadastre seu cartão de crédito na Stripe para liberar os 7 dias grátis (${zeroStr} hoje).`,
                `Email verified! Add your credit card on Stripe to unlock your 7-day free trial (${zeroStr} today).`,
                `¡Correo verificado! Registre su tarjeta de crédito en Stripe para activar sus 7 días gratis (${zeroStr} hoy).`
              )
            : tr(
                lang,
                'Sua assinatura não está ativa. Conclua a ativação no cartão para continuar utilizando o UltrAI Med.',
                'Your subscription is inactive. Complete card activation to continue using UltrAI Med.',
                'Su suscripción está inactiva. Complete la activación con tarjeta para seguir usando UltrAI Med.'
              ),
        };
      }

      this.requestDurableStorage();
      const session = this.toSession(
        account,
        billing.subscriptionStatus,
        billing.daysRemaining,
        billing
      );
      this.saveCachedSession(user.uid, session);
      return {
        status: 'authenticated',
        session,
      };
    }

    if (isProPilotAccount) {
      this.requestDurableStorage();
      const session = this.toSession(account, proFallbackStatus, proFallbackDays, {
        ...billing,
        hasAccess: true,
        subscriptionStatus: proFallbackStatus,
        daysRemaining: proFallbackDays,
        currentPeriodEnd: proFallbackEndIso ?? billing.currentPeriodEnd,
        trialEnd: proFallbackEndIso ?? billing.trialEnd,
        planTier: 'pro',
        multiDeviceSyncEnabled: true,
      });
      this.saveCachedSession(user.uid, session);
      return {
        status: 'authenticated',
        session,
      };
    }

    const { status, daysRemaining } = this.evaluateAccountStatus(account);
    if (status === 'expired') {
      this.clearCachedSession(user.uid);
      if (account.subscriptionStatus !== 'expired') {
        try {
          await updateDoc(userRef, {
            subscriptionStatus: 'expired',
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      }

      const preview: ExpiredAccountPreview = {
        id: account.id,
        name: account.name,
        crm: account.crm,
        isStudent: Boolean(account.isStudent),
        email: account.email,
      };
      return {
        status: 'expired',
        account: preview,
        message: tr(
          lang,
          'Seu período de uso grátis de 7 dias expirou. Ative sua assinatura para continuar acessando o UltrAI Med.',
          'Your 7-day free trial has expired. Please activate your subscription to continue accessing UltrAI Med.',
          'Su período de prueba gratuito de 7 días ha expirado. Active su suscripción para seguir accediendo a UltrAI Med.'
        ),
      };
    }

    this.requestDurableStorage();
    const session = this.toSession(account, status, daysRemaining);
    this.saveCachedSession(user.uid, session);
    return {
      status: 'authenticated',
      session,
    };
  }

  public subscribeAuthState(
    lang: AppLanguage,
    onStateChange: (state: AuthBootstrapState) => void,
    onError?: (error: unknown) => void
  ): () => void {
    let disposed = false;
    let revalidateTimer: ReturnType<typeof setTimeout> | null = null;
    let onlineHandler: (() => void) | null = null;
    let unsubscribeSessionWatch: (() => void) | null = null;
    let sessionPollTimer: ReturnType<typeof setInterval> | null = null;
    let sessionWatchRetryTimer: ReturnType<typeof setTimeout> | null = null;
    let sessionWakeCleanup: (() => void) | null = null;
    let watchedUid: string | null = null;
    let isForcingSignOut = false;

    const cleanupRetryListeners = () => {
      if (revalidateTimer !== null) {
        clearTimeout(revalidateTimer);
        revalidateTimer = null;
      }
      if (onlineHandler && typeof window !== 'undefined') {
        window.removeEventListener('online', onlineHandler);
        onlineHandler = null;
      }
    };

    const cleanupSessionWatcher = () => {
      if (unsubscribeSessionWatch) {
        unsubscribeSessionWatch();
        unsubscribeSessionWatch = null;
      }
      if (sessionPollTimer !== null) {
        clearInterval(sessionPollTimer);
        sessionPollTimer = null;
      }
      if (sessionWatchRetryTimer !== null) {
        clearTimeout(sessionWatchRetryTimer);
        sessionWatchRetryTimer = null;
      }
      if (sessionWakeCleanup) {
        sessionWakeCleanup();
        sessionWakeCleanup = null;
      }
      watchedUid = null;
    };

    const triggerSessionReplacedSignOut = (
      uid: string,
      isProDualSlot = false,
      slot?: DeviceSlot
    ) => {
      if (disposed || isForcingSignOut) return;
      isForcingSignOut = true;
      cleanupSessionWatcher();
      void this.forceSignOutSessionReplaced(uid, lang, isProDualSlot, slot)
        .then((signedOutState) => {
          if (!disposed) {
            onStateChange(signedOutState);
          }
        })
        .finally(() => {
          isForcingSignOut = false;
        });
    };

    const evaluateRemoteSession = (
      uid: string,
      data: Partial<FirestoreUserProfileDoc> | undefined
    ) => {
      if (disposed || isForcingSignOut || !data) return;
      if (this.pendingSessionClaim || this.inFlightClaim?.uid === uid) return;

      const isProDualSlot = isProMultiDevicePilotEmail(data.email || auth.currentUser?.email);
      const currentSlot = detectCurrentDeviceSlot();
      const rawRemoteSlotSession = isProDualSlot
        ? currentSlot === 'mobile'
          ? data.activeMobileSessionId
          : data.activeDesktopSessionId
        : data.activeSessionId;

      const remoteSessionId =
        typeof rawRemoteSlotSession === 'string' && rawRemoteSlotSession.length >= 16
          ? rawRemoteSlotSession
          : null;
      const localSessionId = this.getLocalSessionId(uid);

      if (remoteSessionId && (!localSessionId || remoteSessionId !== localSessionId)) {
        triggerSessionReplacedSignOut(uid, isProDualSlot, currentSlot);
      }
    };

    const attachSingleSessionWatcher = (uid: string) => {
      if (disposed || watchedUid === uid) return;
      cleanupSessionWatcher();
      watchedUid = uid;

      const path = `users/${uid}`;
      const userRef = doc(db, 'users', uid);

      let isCheckingServer = false;
      const verifySessionFromServer = async () => {
        if (disposed || isForcingSignOut || isCheckingServer || watchedUid !== uid) return;
        if (auth.currentUser?.uid !== uid) return;
        if (this.pendingSessionClaim || this.inFlightClaim?.uid === uid) return;

        isCheckingServer = true;
        try {
          const freshSnap = await getDocFromServer(userRef);
          if (freshSnap.exists()) {
            evaluateRemoteSession(uid, freshSnap.data() as Partial<FirestoreUserProfileDoc>);
          }
        } catch {
          // ignore transient offline/network errors; onSnapshot or next focus/poll will recheck
        } finally {
          isCheckingServer = false;
        }
      };

      const startRealtimeListener = () => {
        if (disposed || watchedUid !== uid || unsubscribeSessionWatch) return;
        unsubscribeSessionWatch = onSnapshot(
          userRef,
          (snapshot) => {
            if (disposed || !snapshot.exists() || snapshot.metadata.hasPendingWrites) {
              return;
            }
            evaluateRemoteSession(uid, snapshot.data() as Partial<FirestoreUserProfileDoc>);
          },
          (error) => {
            unsubscribeSessionWatch = null;
            try {
              handleFirestoreError(error, OperationType.GET, path);
            } catch (formattedErr) {
              if (!this.isTransientError(error) && onError) {
                onError(formattedErr);
              }
            }
            // Self-heal the real-time listener after transient drops
            if (!disposed && watchedUid === uid && sessionWatchRetryTimer === null) {
              sessionWatchRetryTimer = setTimeout(() => {
                sessionWatchRetryTimer = null;
                startRealtimeListener();
                void verifySessionFromServer();
              }, 4000);
            }
          }
        );
      };

      startRealtimeListener();

      if (typeof window !== 'undefined') {
        const handleWake = () => {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
            return;
          }
          startRealtimeListener();
          void verifySessionFromServer();
        };
        window.addEventListener('focus', handleWake);
        window.addEventListener('online', handleWake);
        document.addEventListener('visibilitychange', handleWake);
        sessionWakeCleanup = () => {
          window.removeEventListener('focus', handleWake);
          window.removeEventListener('online', handleWake);
          document.removeEventListener('visibilitychange', handleWake);
        };
      }

      sessionPollTimer = setInterval(() => {
        if (typeof document === 'undefined' || document.visibilityState === 'visible') {
          void verifySessionFromServer();
        }
      }, 10_000);
    };

    this.ensureSessionWatcher = attachSingleSessionWatcher;

    const attachClinicStaffWatcher = (uid: string) => {
      if (disposed || watchedUid === `staff:${uid}`) return;
      cleanupSessionWatcher();
      watchedUid = `staff:${uid}`;

      const membershipRef = doc(db, 'clinic_memberships', uid);
      const kickOutStaff = (notice: string) => {
        if (disposed || isForcingSignOut) return;
        isForcingSignOut = true;
        cleanupSessionWatcher();
        this.clearCachedSession(uid);
        this.clearLocalSessionId(uid);
        this.pendingSignedOutNotice = notice;
        void signOut(auth)
          .catch(() => undefined)
          .finally(() => {
            isForcingSignOut = false;
            if (!disposed) {
              onStateChange({ status: 'signed_out', notice });
            }
          });
      };

      unsubscribeSessionWatch = onSnapshot(
        membershipRef,
        (snapshot) => {
          if (disposed || isForcingSignOut || snapshot.metadata.hasPendingWrites) return;
          if (!snapshot.exists()) {
            kickOutStaff(
              tr(
                lang,
                'Seu acesso à clínica foi removido pelo gestor.',
                'Your clinic access was removed by the manager.',
                'Su acceso a la clínica fue eliminado por el gestor.'
              )
            );
            return;
          }
          const data = snapshot.data() as FirestoreClinicMembershipDoc;
          if (!data.active) {
            kickOutStaff(
              tr(
                lang,
                'Seu acesso à clínica foi pausado pelo gestor.',
                'Your clinic access was paused by the manager.',
                'Su acceso a la clínica fue pausado por el gestor.'
              )
            );
            return;
          }
          const updatedSession = this.buildClinicStaffSession(
            uid,
            auth.currentUser?.email,
            data
          );
          this.saveCachedSession(uid, updatedSession);
          onStateChange({ status: 'authenticated', session: updatedSession });
        },
        () => {
          // ignore transient network glitches; next snapshot or reload re-validates
        }
      );
    };

    const attachAppropriateWatcher = (uid: string, state: AuthBootstrapState) => {
      if (
        state.status === 'authenticated' &&
        state.session.clinicAccessEnabled &&
        !state.session.isClinicOwner
      ) {
        attachClinicStaffWatcher(uid);
      } else if (state.status === 'authenticated' || state.status === 'expired') {
        attachSingleSessionWatcher(uid);
      } else {
        cleanupSessionWatcher();
      }
    };

    const scheduleRevalidation = (uid: string) => {
      cleanupRetryListeners();
      const runRevalidate = async () => {
        cleanupRetryListeners();
        if (disposed || auth.currentUser?.uid !== uid) return;
        try {
          const fresh = await this.resolveSignedInUser(auth.currentUser, lang);
          if (!disposed) {
            attachAppropriateWatcher(uid, fresh);
            onStateChange(fresh);
          }
        } catch {
          // keep current cached session until next restart/network recovery
        }
      };

      if (typeof window !== 'undefined') {
        onlineHandler = () => {
          void runRevalidate();
        };
        window.addEventListener('online', onlineHandler, { once: true });
      }
      revalidateTimer = setTimeout(() => {
        void runRevalidate();
      }, 5000);
    };

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      cleanupRetryListeners();

      if (!firebaseUser) {
        cleanupSessionWatcher();
        const notice = this.consumePendingSignedOutNotice();
        onStateChange(notice ? { status: 'signed_out', notice } : { status: 'signed_out' });
        return;
      }

      try {
        const state = await this.resolveSignedInUser(firebaseUser, lang);
        if (!disposed) {
          attachAppropriateWatcher(firebaseUser.uid, state);
          onStateChange(state);
        }
      } catch (err) {
        if (onError) {
          onError(err);
        } else {
          console.error('Erro ao carregar perfil Firebase:', err);
        }

        if (this.isPermanentAuthError(err)) {
          cleanupSessionWatcher();
          this.clearCachedSession(firebaseUser.uid);
          this.clearLocalSessionId(firebaseUser.uid);
          await signOut(auth).catch(() => undefined);
          if (!disposed) {
            onStateChange({ status: 'signed_out' });
          }
          return;
        }

        const cachedSession = this.readCachedSession(firebaseUser.uid);
        if (
          cachedSession &&
          (firebaseUser.emailVerified ||
            (cachedSession.clinicAccessEnabled && !cachedSession.isClinicOwner) ||
            !this.isTransientError(err))
        ) {
          if (!disposed) {
            attachAppropriateWatcher(firebaseUser.uid, {
              status: 'authenticated',
              session: cachedSession,
            });
            onStateChange({ status: 'authenticated', session: cachedSession });
          }
          scheduleRevalidation(firebaseUser.uid);
          return;
        }

        cleanupSessionWatcher();
        if (!disposed) {
          onStateChange({ status: 'signed_out' });
        }
      }
    });

    return () => {
      disposed = true;
      if (this.ensureSessionWatcher === attachSingleSessionWatcher) {
        this.ensureSessionWatcher = null;
      }
      cleanupRetryListeners();
      cleanupSessionWatcher();
      unsubscribe();
    };
  }

  public async getIdToken(forceRefresh = false): Promise<string | null> {
    await auth.authStateReady();
    if (!auth.currentUser) return null;
    try {
      return await auth.currentUser.getIdToken(forceRefresh);
    } catch {
      return null;
    }
  }

  public async login(
    email: string,
    password: string,
    lang: AppLanguage = 'pt'
  ): Promise<LoginResult> {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      return {
        ok: false,
        reason: 'INVALID_CREDENTIALS',
        message: tr(
          lang,
          'Informe seu e-mail e senha.',
          'Please enter your email and password.',
          'Ingrese su correo electrónico y contraseña.'
        ),
      };
    }

    try {
      this.pendingSignedOutNotice = null;
      this.pendingSessionClaim = true;
      const credential = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      const state = await this.resolveSignedInUser(credential.user, lang);

      if (state.status === 'pending_verification') {
        return {
          ok: false,
          reason: 'EMAIL_NOT_VERIFIED',
          email: state.email,
          message: tr(
            lang,
            'Seu e-mail ainda não foi confirmado. Clique no link enviado para a sua caixa de entrada e depois confirme abaixo.',
            'Your email has not been verified yet. Please click the verification link in your inbox and confirm below.',
            'Su correo aún no ha sido verificado. Haga clic en el enlace enviado a su bandeja de entrada y confirme abajo.'
          ),
        };
      }

      if (state.status === 'needs_profile_completion') {
        return {
          ok: false,
          reason: 'NEEDS_PROFILE_COMPLETION',
          email: state.email,
          defaultName: state.defaultName,
          message: tr(
            lang,
            'E-mail confirmado! Complete seus dados profissionais para liberar seus 7 dias grátis.',
            'Email verified! Complete your professional details to activate your 7-day free trial.',
            '¡Correo verificado! Complete sus datos profesionales para activar sus 7 días gratis.'
          ),
        };
      }

      if (state.status === 'expired') {
        return {
          ok: false,
          reason: 'SUBSCRIPTION_EXPIRED',
          account: state.account,
          message: state.message,
        };
      }

      if (state.status === 'authenticated') {
        return { ok: true, session: state.session };
      }

      if (state.status === 'signed_out' && state.notice) {
        return {
          ok: false,
          reason: 'ACCESS_DISABLED',
          message: state.notice,
        };
      }

      return {
        ok: false,
        reason: 'ERROR',
        message: tr(
          lang,
          'Não foi possível concluir o login.',
          'Unable to complete sign in.',
          'No fue posible completar el inicio de sesión.'
        ),
      };
    } catch (error) {
      this.pendingSessionClaim = false;
      const code = error instanceof FirebaseError ? error.code : '';
      return {
        ok: false,
        reason:
          code === 'auth/invalid-credential' ||
          code === 'auth/wrong-password' ||
          code === 'auth/user-not-found'
            ? 'INVALID_CREDENTIALS'
            : 'ERROR',
        message: this.mapFirebaseAuthError(error, lang),
      };
    }
  }

  public async register(
    params: {
      name: string;
      crm: string;
      isStudent?: boolean;
      email: string;
      password: string;
    },
    lang: AppLanguage = 'pt'
  ): Promise<RegisterResult> {
    const validated = this.validateProfileFields(
      {
        name: params.name,
        crm: params.crm,
        isStudent: Boolean(params.isStudent),
      },
      lang
    );
    if (!validated.ok) {
      return { ok: false, message: validated.message };
    }

    const email = params.email.trim().toLowerCase();
    const password = params.password;

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length < 5 || email.length > 160) {
      return {
        ok: false,
        message: tr(
          lang,
          'Informe um e-mail válido.',
          'Please enter a valid email address.',
          'Ingrese un correo electrónico válido.'
        ),
      };
    }

    if (password.length < 6) {
      return {
        ok: false,
        message: tr(
          lang,
          'A senha deve ter pelo menos 6 caracteres.',
          'Password must be at least 6 characters long.',
          'La contraseña debe tener al menos 6 caracteres.'
        ),
      };
    }

    try {
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(credential.user, { displayName: validated.name });

      this.savePendingProfile(credential.user.uid, {
        name: validated.name,
        crm: validated.crm,
        isStudent: validated.isStudent,
      });

      auth.languageCode = lang === 'en' ? 'en' : lang === 'es' ? 'es' : 'pt-BR';
      await sendEmailVerification(credential.user);

      return {
        ok: true,
        reason: 'PENDING_VERIFICATION',
        email,
        message: tr(
          lang,
          'Conta criada! Enviamos um link de confirmação para o seu e-mail. Confirme-o para liberar seus 7 dias grátis.',
          'Account created! We sent a confirmation link to your email. Verify it to unlock your 7-day free trial.',
          '¡Cuenta creada! Enviamos un enlace de confirmación a su correo. Verifíquelo para activar sus 7 días gratis.'
        ),
      };
    } catch (error) {
      return {
        ok: false,
        message: this.mapFirebaseAuthError(error, lang),
      };
    }
  }

  public async completeProfile(
    params: { name: string; crm: string; isStudent?: boolean },
    lang: AppLanguage = 'pt'
  ): Promise<LoginResult> {
    const user = auth.currentUser;
    if (!user) {
      return {
        ok: false,
        reason: 'ERROR',
        message: tr(
          lang,
          'Sua sessão não foi encontrada. Faça login novamente.',
          'Session not found. Please sign in again.',
          'Sesión no encontrada. Inicie sesión nuevamente.'
        ),
      };
    }

    const validated = this.validateProfileFields(
      {
        name: params.name,
        crm: params.crm,
        isStudent: Boolean(params.isStudent),
      },
      lang
    );
    if (!validated.ok) {
      return { ok: false, reason: 'ERROR', message: validated.message };
    }

    const verified = await this.ensureFreshVerifiedToken(user);
    if (!verified) {
      return {
        ok: false,
        reason: 'EMAIL_NOT_VERIFIED',
        email: user.email || '',
        message: tr(
          lang,
          'Confirme seu e-mail antes de concluir o cadastro.',
          'Please verify your email before completing your profile.',
          'Verifique su correo antes de completar su perfil.'
        ),
      };
    }

    await updateProfile(user, { displayName: validated.name });
    await this.createUserProfileDoc(user, {
      name: validated.name,
      crm: validated.crm,
      isStudent: validated.isStudent,
    });

    const state = await this.resolveSignedInUser(user, lang, true);
    if (state.status === 'authenticated') {
      return { ok: true, session: state.session };
    }
    if (state.status === 'expired') {
      return {
        ok: false,
        reason: 'SUBSCRIPTION_EXPIRED',
        account: state.account,
        message: state.message,
      };
    }

    return {
      ok: false,
      reason: 'ERROR',
      message: tr(
        lang,
        'Não foi possível concluir a ativação do perfil.',
        'Unable to finish profile activation.',
        'No fue posible completar la activación del perfil.'
      ),
    };
  }

  public async checkEmailVerifiedAndLoadSession(lang: AppLanguage = 'pt'): Promise<LoginResult> {
    const user = auth.currentUser;
    if (!user) {
      return {
        ok: false,
        reason: 'ERROR',
        message: tr(
          lang,
          'Sua sessão expirou. Entre novamente com e-mail e senha.',
          'Your session expired. Please sign in again with email and password.',
          'Su sesión expiró. Inicie sesión nuevamente con correo y contraseña.'
        ),
      };
    }

    await user.reload();
    if (!user.emailVerified) {
      return {
        ok: false,
        reason: 'EMAIL_NOT_VERIFIED',
        email: user.email || '',
        message: tr(
          lang,
          'Ainda não identificamos a confirmação do seu e-mail. Verifique sua caixa de entrada ou spam e tente novamente.',
          'Email verification is still pending. Please check your inbox or spam folder and try again.',
          'Aún no detectamos la confirmación de su correo. Revise su bandeja de entrada o spam e inténtelo nuevamente.'
        ),
      };
    }

    await user.getIdToken(true);
    this.pendingSessionClaim = true;
    const state = await this.resolveSignedInUser(user, lang);

    if (state.status === 'authenticated') {
      return { ok: true, session: state.session };
    }
    if (state.status === 'needs_profile_completion') {
      return {
        ok: false,
        reason: 'NEEDS_PROFILE_COMPLETION',
        email: state.email,
        defaultName: state.defaultName,
        message: tr(
          lang,
          'E-mail confirmado! Complete seus dados profissionais para liberar o acesso.',
          'Email verified! Complete your professional details to unlock access.',
          '¡Correo verificado! Complete sus datos profesionales para habilitar el acceso.'
        ),
      };
    }
    if (state.status === 'expired') {
      return {
        ok: false,
        reason: 'SUBSCRIPTION_EXPIRED',
        account: state.account,
        message: state.message,
      };
    }

    return {
      ok: false,
      reason: 'ERROR',
      message: tr(
        lang,
        'Não foi possível verificar sua conta no momento.',
        'Unable to verify your account right now.',
        'No fue posible verificar su cuenta en este momento.'
      ),
    };
  }

  public async resendVerificationEmail(
    lang: AppLanguage = 'pt'
  ): Promise<{ ok: boolean; message: string }> {
    const user = auth.currentUser;
    if (!user) {
      return {
        ok: false,
        message: tr(
          lang,
          'Faça login novamente para reenviar o e-mail de verificação.',
          'Please sign in again to resend the verification email.',
          'Inicie sesión nuevamente para reenviar el correo de verificación.'
        ),
      };
    }

    try {
      auth.languageCode = lang === 'en' ? 'en' : lang === 'es' ? 'es' : 'pt-BR';
      await sendEmailVerification(user);
      return {
        ok: true,
        message: tr(
          lang,
          'Novo e-mail de confirmação enviado! Confira sua caixa de entrada e a pasta de spam.',
          'New confirmation email sent! Please check your inbox and spam folder.',
          '¡Nuevo correo de confirmación enviado! Revise su bandeja de entrada y carpeta de spam.'
        ),
      };
    } catch (error) {
      return {
        ok: false,
        message: this.mapFirebaseAuthError(error, lang),
      };
    }
  }

  public async sendPasswordReset(
    email: string,
    lang: AppLanguage = 'pt'
  ): Promise<{ ok: boolean; message: string }> {
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return {
        ok: false,
        message: tr(
          lang,
          'Digite seu e-mail acima antes de solicitar a recuperação de senha.',
          'Please enter your email address above before requesting a password reset.',
          'Ingrese su correo electrónico arriba antes de solicitar el restablecimiento de contraseña.'
        ),
      };
    }

    try {
      auth.languageCode = lang === 'en' ? 'en' : lang === 'es' ? 'es' : 'pt-BR';
      await sendPasswordResetEmail(auth, normalizedEmail);
      return {
        ok: true,
        message: tr(
          lang,
          'Se existir uma conta para este e-mail, enviamos as instruções para redefinir sua senha.',
          'If an account exists for this email, password reset instructions have been sent.',
          'Si existe una cuenta para este correo, enviamos las instrucciones para restablecer su contraseña.'
        ),
      };
    } catch (error) {
      return {
        ok: false,
        message: this.mapFirebaseAuthError(error, lang),
      };
    }
  }

  public async completeFirstLoginPasswordChange(
    newPassword: string,
    lang: AppLanguage = 'pt'
  ): Promise<{ ok: true; session: AuthSession } | { ok: false; message: string }> {
    const user = auth.currentUser;
    if (!user) {
      return {
        ok: false,
        message: tr(
          lang,
          'Sua sessão expirou. Entre novamente com sua senha provisória.',
          'Your session expired. Please sign in again with your temporary password.',
          'Su sesión expiró. Inicie sesión nuevamente con su contraseña temporal.'
        ),
      };
    }

    const cleanPassword = newPassword.trim();
    if (cleanPassword.length < 6 || cleanPassword.length > 128) {
      return {
        ok: false,
        message: tr(
          lang,
          'A nova senha deve ter entre 6 e 128 caracteres.',
          'Your new password must be between 6 and 128 characters.',
          'La nueva contraseña debe tener entre 6 y 128 caracteres.'
        ),
      };
    }

    try {
      await updatePassword(user, cleanPassword);
    } catch (error) {
      const code = error instanceof FirebaseError ? error.code : '';
      if (code === 'auth/requires-recent-login') {
        return {
          ok: false,
          message: tr(
            lang,
            'Por segurança, saia e entre novamente com a senha provisória para definir sua nova senha.',
            'For security, please sign out and sign in again with your temporary password to set a new password.',
            'Por seguridad, cierre sesión e ingrese nuevamente con la contraseña temporal para definir una nueva contraseña.'
          ),
        };
      }
      return {
        ok: false,
        message: this.mapFirebaseAuthError(error, lang),
      };
    }

    const path = `clinic_memberships/${user.uid}`;
    const membershipRef = doc(db, 'clinic_memberships', user.uid);
    try {
      await updateDoc(membershipRef, {
        mustChangePassword: false,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }

    const freshState = await this.resolveSignedInUser(user, lang, true);
    if (freshState.status === 'authenticated') {
      return { ok: true, session: freshState.session };
    }

    return {
      ok: false,
      message: tr(
        lang,
        'Senha atualizada, mas não foi possível recarregar sua sessão. Faça login novamente.',
        'Password updated, but we could not reload your session. Please sign in again.',
        'Contraseña actualizada, pero no pudimos recargar su sesión. Inicie sesión nuevamente.'
      ),
    };
  }

  public async logout(): Promise<void> {
    this.pendingSessionClaim = false;
    this.pendingSignedOutNotice = null;
    const uid = auth.currentUser?.uid;
    if (uid) {
      this.clearCachedSession(uid);
      this.clearLocalSessionId(uid);
    }
    await signOut(auth);
  }
}

export const authService = new AuthService();
