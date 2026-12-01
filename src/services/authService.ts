import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  Timestamp,
  doc,
  getDoc,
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
  ExpiredAccountPreview,
  LoginResult,
  PhysicianAccount,
  RegisterResult,
  SubscriptionStatus,
} from '../types/auth';

const PENDING_PROFILE_PREFIX = 'ultrai_med_pending_profile_v1_';
const DAY_MS = 24 * 60 * 60 * 1000;
const TRIAL_DAYS = 3;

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

export interface RegionPricingDisplay {
  region: BillingRegion;
  currency: BillingCurrency;
  zeroDisplay: string;
  month1Display: string;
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
        month1Display: isEn ? 'R$ 39.90' : 'R$ 39,90',
        monthlyDisplay: isEn ? 'R$ 9.90' : 'R$ 9,90',
      };
    case 'latam':
      return {
        region: 'latam',
        currency: 'usd',
        zeroDisplay: isPt ? 'US$ 0,00' : 'US$ 0.00',
        month1Display: isPt ? 'US$ 12,90' : 'US$ 12.90',
        monthlyDisplay: isPt ? 'US$ 3,90' : 'US$ 3.90',
      };
    case 'eu':
      return {
        region: 'eu',
        currency: 'eur',
        zeroDisplay: isEn ? '€ 0.00' : '€ 0,00',
        month1Display: isEn ? '€ 19.90' : '€ 19,90',
        monthlyDisplay: isEn ? '€ 4.90' : '€ 4,90',
      };
    case 'us':
    default:
      return {
        region: 'us',
        currency: 'usd',
        zeroDisplay: isPt ? 'US$ 0,00' : 'US$ 0.00',
        month1Display: isPt ? 'US$ 19,90' : 'US$ 19.90',
        monthlyDisplay: isPt ? 'US$ 4,90' : 'US$ 4.90',
      };
  }
}

class AuthService {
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
        crm: parsed.isStudent ? '' : (parsed.crm || '').trim(),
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

  public requestDurableStorage(): void {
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
    const crm = isStudent ? '' : params.crm.trim();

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
    };
  }

  private mapDocToAccount(uid: string, data: FirestoreUserProfileDoc): PhysicianAccount {
    return {
      id: uid,
      name: data.name,
      crm: data.isStudent ? '' : data.crm,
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

    try {
      await setDoc(userRef, {
        uid: user.uid,
        name: profile.name.slice(0, 120),
        email: email.slice(0, 160),
        isStudent: Boolean(profile.isStudent),
        crm: profile.isStudent ? '' : profile.crm.slice(0, 40),
        subscriptionStatus: 'trial',
        trialEndsAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    this.clearPendingProfile(user.uid);

    return {
      id: user.uid,
      name: profile.name,
      crm: profile.isStudent ? '' : profile.crm,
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
    const token = await this.getIdToken();
    if (!token) {
      throw new Error(
        tr(
          lang,
          'Sua sessão expirou. Faça login novamente.',
          'Your session expired. Please sign in again.',
          'Su sesión expiró. Inicie sesión nuevamente.'
        )
      );
    }

    const res = await fetch(
      `/api/billing/status?language=${encodeURIComponent(lang)}${forceRefresh ? '&refresh=1' : ''}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const data = (await res.json().catch(() => ({}))) as Partial<BillingStatusSnapshot> & {
      error?: string;
    };
    if (!res.ok) {
      throw new Error(
        data.error ||
          tr(
            lang,
            'Não foi possível verificar o status da assinatura.',
            'Unable to verify subscription status.',
            'No fue posible verificar el estado de la suscripción.'
          )
      );
    }

    return data as BillingStatusSnapshot;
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

  public async refreshCurrentUserState(
    lang: AppLanguage = 'pt',
    forceBillingRefresh = true
  ): Promise<AuthBootstrapState> {
    const user = auth.currentUser;
    if (!user) return { status: 'signed_out' };
    return this.resolveSignedInUser(user, lang, forceBillingRefresh);
  }

  private async resolveSignedInUser(
    user: User,
    lang: AppLanguage,
    forceBillingRefresh = false
  ): Promise<AuthBootstrapState> {
    const verified = await this.ensureFreshVerifiedToken(user);
    if (!verified) {
      return {
        status: 'pending_verification',
        email: user.email || '',
      };
    }

    const path = `users/${user.uid}`;
    const userRef = doc(db, 'users', user.uid);
    let snap;
    try {
      snap = await getDoc(userRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }

    let account: PhysicianAccount | null = null;
    if (snap.exists()) {
      account = this.mapDocToAccount(user.uid, snap.data() as FirestoreUserProfileDoc);
      this.clearPendingProfile(user.uid);
    } else {
      const pending = this.readPendingProfile(user.uid);
      if (pending) {
        account = await this.createUserProfileDoc(user, pending);
      } else {
        return {
          status: 'needs_profile_completion',
          email: user.email || '',
          defaultName: user.displayName || '',
        };
      }
    }

    let billing: BillingStatusSnapshot | undefined;
    try {
      billing = await this.fetchBillingStatus(lang, forceBillingRefresh);
    } catch (err) {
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
                `E-mail confirmado! Cadastre seu cartão de crédito na Stripe para liberar os 3 dias grátis (${zeroStr} hoje).`,
                `Email verified! Add your credit card on Stripe to unlock your 3-day free trial (${zeroStr} today).`,
                `¡Correo verificado! Registre su tarjeta de crédito en Stripe para activar sus 3 días gratis (${zeroStr} hoy).`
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
      return {
        status: 'authenticated',
        session: this.toSession(
          account,
          billing.subscriptionStatus,
          billing.daysRemaining,
          billing
        ),
      };
    }

    const { status, daysRemaining } = this.evaluateAccountStatus(account);
    if (status === 'expired') {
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
          'Seu período de uso grátis de 3 dias expirou. Ative sua assinatura para continuar acessando o UltrAI Med.',
          'Your 3-day free trial has expired. Please activate your subscription to continue accessing UltrAI Med.',
          'Su período de prueba gratuito de 3 días ha expirado. Active su suscripción para seguir accediendo a UltrAI Med.'
        ),
      };
    }

    this.requestDurableStorage();
    return {
      status: 'authenticated',
      session: this.toSession(account, status, daysRemaining),
    };
  }

  public subscribeAuthState(
    lang: AppLanguage,
    onStateChange: (state: AuthBootstrapState) => void,
    onError?: (error: unknown) => void
  ): () => void {
    return onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        onStateChange({ status: 'signed_out' });
        return;
      }

      try {
        const state = await this.resolveSignedInUser(firebaseUser, lang);
        onStateChange(state);
      } catch (err) {
        if (onError) {
          onError(err);
        } else {
          console.error('Erro ao carregar perfil Firebase:', err);
        }
        onStateChange({ status: 'signed_out' });
      }
    });
  }

  public async getIdToken(): Promise<string | null> {
    if (!auth.currentUser) return null;
    try {
      return await auth.currentUser.getIdToken();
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
            'E-mail confirmado! Complete seus dados profissionais para liberar seus 3 dias grátis.',
            'Email verified! Complete your professional details to activate your 3-day free trial.',
            '¡Correo verificado! Complete sus datos profesionales para activar sus 3 días gratis.'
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
          'Conta criada! Enviamos um link de confirmação para o seu e-mail. Confirme-o para liberar seus 3 dias grátis.',
          'Account created! We sent a confirmation link to your email. Verify it to unlock your 3-day free trial.',
          '¡Cuenta creada! Enviamos un enlace de confirmación a su correo. Verifíquelo para activar sus 3 días gratis.'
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

  public async logout(): Promise<void> {
    await signOut(auth);
  }
}

export const authService = new AuthService();
