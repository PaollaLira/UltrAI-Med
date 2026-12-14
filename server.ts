import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import { createServer as createHttpServer } from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";
import { getApps, getApp, initializeApp as initializeAdminApp } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import Stripe from "stripe";
import firebaseConfig from "./firebase-applet-config.json" with { type: "json" };
import { renderReelsMp4Video } from "./reelsVideoService.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

type AppLang = "pt" | "en" | "es";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB max decoded image size
const ANALYZE_PER_MINUTE_LIMIT = 8;
const ANALYZE_DAILY_LIMIT = 80;
const TRIAL_ANALYZE_DAILY_LIMIT = 5;
const EXTRACT_PER_MINUTE_LIMIT = 15;
const EXTRACT_DAILY_LIMIT = 120;
const TRIAL_EXTRACT_DAILY_LIMIT = 10;
const CHAT_PER_MINUTE_LIMIT = 15;
const CHAT_DAILY_LIMIT = 180;
const TRIAL_CHAT_DAILY_LIMIT = 20;
const PROFILE_CACHE_TTL_MS = 60_000;
const STRIPE_STATUS_CACHE_TTL_MS = 60_000;
const TRIAL_PERIOD_DAYS = 7;

type BillingPhase = "trial" | "month1_activation" | "recurring_monthly" | "none";
type BillingRegion = "br" | "latam" | "us" | "eu";
type BillingCurrency = "brl" | "usd" | "eur";

interface RegionPricingConfig {
  region: BillingRegion;
  currency: BillingCurrency;
  monthlyAmount: number;
  lookupMonthly: string;
  monthlyProductName: string;
  monthlyProductDescription: string;
  monthlyPriceNickname: string;
}

const REGION_PRICING_CONFIG: Record<BillingRegion, RegionPricingConfig> = {
  br: {
    region: "br",
    currency: "brl",
    monthlyAmount: 4990,
    lookupMonthly: "ultrai_med_monthly_4990_brl",
    monthlyProductName: "UltrAI Med — Assinatura Mensal",
    monthlyProductDescription:
      "7 dias grátis para testar na prática (R$ 0,00 hoje). Laudos de ultrassonografia com IA por foto ou texto, calculadoras e chat especialista. Após os 7 dias: R$ 49,90/mês. Cancele com 1 clique quando quiser.",
    monthlyPriceNickname: "UltrAI Med BR — Mensal (R$ 49,90/mês)",
  },
  latam: {
    region: "latam",
    currency: "usd",
    monthlyAmount: 1290,
    lookupMonthly: "ultrai_med_latam_monthly_1290_usd",
    monthlyProductName: "UltrAI Med LatAm — Suscripción Mensual",
    monthlyProductDescription:
      "7 días gratis para probar en la práctica (US$ 0.00 hoy). Informes ecográficos con IA, calculadoras y chat especialista. Luego US$ 12.90/mes. Cancela en 1 clic cuando quieras.",
    monthlyPriceNickname: "UltrAI Med LatAm — Mensual (US$ 12.90/mes)",
  },
  us: {
    region: "us",
    currency: "usd",
    monthlyAmount: 1990,
    lookupMonthly: "ultrai_med_us_monthly_1990_usd",
    monthlyProductName: "UltrAI Med — Monthly Subscription",
    monthlyProductDescription:
      "7-day free trial to test in your clinical routine ($0.00 today). AI ultrasound reporting by photo or text, medical calculators, and specialist chat. Then US$ 19.90/month. Cancel anytime in 1 click.",
    monthlyPriceNickname: "UltrAI Med US/Global — Monthly (US$ 19.90/mo)",
  },
  eu: {
    region: "eu",
    currency: "eur",
    monthlyAmount: 1990,
    lookupMonthly: "ultrai_med_eu_monthly_1990_eur",
    monthlyProductName: "UltrAI Med Europe — Monthly Subscription",
    monthlyProductDescription:
      "7-day free trial to test in your clinical routine (€ 0.00 today). AI ultrasound reporting by photo or text, medical calculators, and specialist chat. Then € 19.90/month. Cancel anytime in 1 click.",
    monthlyPriceNickname: "UltrAI Med Europe — Monthly (€ 19.90/mo)",
  },
};

function parseBillingRegion(raw?: unknown): BillingRegion {
  if (raw === "br" || raw === "latam" || raw === "us" || raw === "eu") {
    return raw;
  }
  return "br";
}

function formatCentsWithCurrency(
  cents: number,
  currency: BillingCurrency,
  lang: AppLang
): string {
  const decimalSep = lang === "en" || (currency === "usd" && lang === "es") ? "." : ",";
  const valueStr = (cents / 100).toFixed(2).replace(".", decimalSep);
  if (currency === "brl") return `R$ ${valueStr}`;
  if (currency === "eur") return `€ ${valueStr}`;
  return `US$ ${valueStr}`;
}

function formatRegionAmount(
  region: BillingRegion,
  lang: AppLang,
  kind: "zero" | "monthly"
): string {
  const cfg = REGION_PRICING_CONFIG[region];
  const cents = kind === "zero" ? 0 : cfg.monthlyAmount;
  return formatCentsWithCurrency(cents, cfg.currency, lang);
}

function buildStripeCheckoutMessages(params: {
  eligibleForTrial: boolean;
  lang: AppLang;
  zeroDisplay: string;
  monthlyDisplay: string;
}): { submitMessage: string; afterSubmitMessage: string } {
  const { eligibleForTrial, lang, zeroDisplay, monthlyDisplay } = params;
  const submitMessage = eligibleForTrial
    ? lang === "en"
      ? `🔒 ${zeroDisplay} today — your 7-day free trial starts right now! Your card simply validates your medical access and keeps trials fair. Test freely with no commitment: cancel in 1 click before day 7 and pay nothing. After 7 days: ${monthlyDisplay}/mo.`
      : lang === "es"
      ? `🔒 ${zeroDisplay} hoy — ¡tus 7 días gratis comienzan ahora! La tarjeta solo valida tu acceso profesional y evita registros duplicados. Pruébalo sin compromiso: cancela en 1 clic antes del 7º día y no pagarás nada. Después de los 7 días: ${monthlyDisplay}/mes.`
      : `🔒 ${zeroDisplay} hoje — seus 7 dias grátis começam agora! O cartão serve apenas para validar seu acesso profissional e evitar cadastros duplicados. Teste sem compromisso: se não quiser continuar, cancele com 1 clique antes do 7º dia e nada será cobrado. Após os 7 dias: ${monthlyDisplay}/mês.`
    : lang === "en"
    ? `🔒 Monthly subscription at ${monthlyDisplay}/mo with instant full access. Protected by Stripe — cancel anytime in 1 click inside the app.`
    : lang === "es"
    ? `🔒 Suscripción mensual de ${monthlyDisplay}/mes con acceso completo inmediato. Protegido por Stripe — cancela en 1 clic desde la app.`
    : `🔒 Assinatura mensal de ${monthlyDisplay}/mês com acesso completo imediato. Protegido pela Stripe — cancele com 1 clique quando quiser direto no app.`;

  const afterSubmitMessage = eligibleForTrial
    ? lang === "en"
      ? `✨ 7-day free trial protected by Stripe! Zero charge today — cancel anytime inside the app before day 7.`
      : lang === "es"
      ? `✨ ¡7 días gratis protegidos por Stripe! Sin cobros hoy — cancela en cualquier momento desde la app antes del 7º día.`
      : `✨ 7 dias grátis com proteção Stripe! Nada é cobrado hoje e você mantém controle total para cancelar a qualquer momento dentro do aplicativo.`
    : submitMessage;

  return { submitMessage, afterSubmitMessage };
}

const PRO_MULTI_DEVICE_PILOT_EMAILS = new Set(["paollalira@outlook.com"]);
const PRO_TIMED_TRIAL_EXPIRY_MS: Record<string, number> = {
  "mifacanha@hotmail.com": Date.parse("2026-12-16T03:00:00Z"),
  "paollalira.tech@gmail.com": Date.parse("2026-12-14T15:30:00Z"),
};

interface ProGrantInfo {
  active: boolean;
  kind: "pilot" | "timed_trial" | "none";
  expiresAtMs?: number;
  daysRemaining?: number;
}

function getProGrantInfo(email?: string | null, now = Date.now()): ProGrantInfo {
  if (!email) return { active: false, kind: "none" };
  const normalized = email.trim().toLowerCase();
  if (PRO_MULTI_DEVICE_PILOT_EMAILS.has(normalized)) {
    return { active: true, kind: "pilot", daysRemaining: 30 };
  }
  const expiresAtMs = PRO_TIMED_TRIAL_EXPIRY_MS[normalized];
  if (typeof expiresAtMs === "number" && now < expiresAtMs) {
    return {
      active: true,
      kind: "timed_trial",
      expiresAtMs,
      daysRemaining: Math.max(1, Math.ceil((expiresAtMs - now) / DAY_MS)),
    };
  }
  return { active: false, kind: "none" };
}

function isProMultiDevicePilotEmail(email?: string | null): boolean {
  return getProGrantInfo(email).active;
}

interface ServerBillingSnapshot {
  stripeConfigured: boolean;
  hasAccess: boolean;
  subscriptionStatus: "trial" | "active" | "expired";
  daysRemaining: number;
  eligibleForTrial: boolean;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd?: string;
  trialEnd?: string;
  billingPhase: BillingPhase;
  stripeStatus?: string;
  expiresAtMs?: number;
  region?: BillingRegion;
  currency?: BillingCurrency;
  month1Display?: string;
  monthlyDisplay?: string;
  trialExtensionUsed?: boolean;
  firstMonthDiscountApplied?: boolean;
  planTier?: "essential" | "pro";
  multiDeviceSyncEnabled?: boolean;
}

interface LegacyStripePrices {
  month1PriceId: string;
  monthlyPriceId: string;
}

interface CachedUserAccess {
  allowed: boolean;
  code?: "SUBSCRIPTION_EXPIRED" | "PROFILE_NOT_FOUND";
  subscriptionStatus: "trial" | "active" | "expired";
  daysRemaining: number;
  expiresAtMs?: number;
  cachedAt: number;
}

const userAccessCache = new Map<string, CachedUserAccess>();
const stripeBillingCache = new Map<
  string,
  { snapshot: ServerBillingSnapshot; cachedAt: number }
>();
const uidToStripeCustomerId = new Map<string, string>();
const minuteRequestTimestamps = new Map<string, number[]>();
const dailyQuotaCounts = new Map<string, { dateKey: string; count: number }>();

let cachedStripeClient: Stripe | null = null;
let cachedStripeSecretKey = "";
const cachedStripePriceIdByRegion = new Map<BillingRegion, string>();
const ensureStripePricePromises = new Map<BillingRegion, Promise<string>>();

function resolveConfiguredStripeKey(): string {
  const rawLiveKey = process.env.STRIPE_LIVE_SECRET_KEY?.trim();
  const rawLegacyKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (rawLiveKey && rawLiveKey !== "MY_STRIPE_LIVE_SECRET_KEY") {
    return rawLiveKey;
  }
  if (rawLegacyKey && rawLegacyKey !== "MY_STRIPE_SECRET_KEY") {
    return rawLegacyKey;
  }
  return "";
}

function isPublishableStripeKeyConfigured(): boolean {
  const key = resolveConfiguredStripeKey();
  return /^pk_(live|test)_/i.test(key);
}

function getPublishableKeyErrorMessage(lang: AppLang): string {
  return lang === "en"
    ? "Wrong key in STRIPE_LIVE_SECRET_KEY: you saved a Publishable key (pk_live_...). Replace it with your Secret key (sk_live_...) in AI Studio Settings > Secrets."
    : lang === "es"
    ? "Clave incorrecta en STRIPE_LIVE_SECRET_KEY: guardaste una clave publicable (pk_live_...). Reemplázala por la clave secreta (sk_live_...) en Configuración > Secrets."
    : "Chave incorreta em STRIPE_LIVE_SECRET_KEY: você colocou a Chave Publicável (pk_live_...). Substitua pela Chave Secreta (sk_live_...) em Configurações > Secrets no AI Studio.";
}

function getStripeClient(): Stripe | null {
  const key = resolveConfiguredStripeKey();
  if (!key || /^pk_(live|test)_/i.test(key)) {
    return null;
  }
  if (!cachedStripeClient || cachedStripeSecretKey !== key) {
    cachedStripeClient = new Stripe(key, { timeout: 10_000 });
    cachedStripeSecretKey = key;
    cachedStripePriceIdByRegion.clear();
    ensureStripePricePromises.clear();
  }
  return cachedStripeClient;
}

function formatFriendlyStripeError(
  err: unknown,
  lang: AppLang,
  fallbackAction: "checkout" | "status" = "checkout"
): { statusCode: number; message: string } {
  const stripeErr = err as {
    type?: string;
    code?: string;
    message?: string;
  };
  const msg = String(stripeErr?.message || (err instanceof Error ? err.message : "") || "");
  const type = String(stripeErr?.type || "");
  const code = String(stripeErr?.code || "");

  if (
    type === "StripeAuthenticationError" ||
    /invalid api key|expired api key|publishable\s*(?:api\s*)?key|secret-key-required/i.test(msg)
  ) {
    return {
      statusCode: 400,
      message: getPublishableKeyErrorMessage(lang),
    };
  }

  if (
    type === "StripePermissionError" ||
    /does not have the required permissions|permission/i.test(msg)
  ) {
    return {
      statusCode: 403,
      message:
        lang === "en"
          ? "The configured Stripe key lacks permissions for Products, Prices, Customers, or Checkout Sessions. Use the standard sk_live_ secret key."
          : lang === "es"
          ? "La clave de Stripe configurada no tiene permisos suficientes. Usa la clave secreta estándar sk_live_."
          : "A chave da Stripe configurada não tem todas as permissões necessárias (Produtos, Preços, Clientes e Checkout). Use a chave secreta padrão (sk_live_...).",
    };
  }

  if (
    /business name|statement descriptor|support.*email|support.*url|public details|public business/i.test(
      `${code} ${msg}`
    )
  ) {
    return {
      statusCode: 400,
      message:
        lang === "en"
          ? "Complete your Stripe public business details first (Stripe Dashboard > Settings > Public details: business name, support email, and statement descriptor)."
          : lang === "es"
          ? "Completa primero los datos públicos de tu negocio en Stripe (Configuración > Detalles públicos: nombre comercial, correo de soporte y descripción en extracto)."
          : "Complete os dados públicos da sua conta na Stripe (Configurações > Detalhes públicos: Nome comercial, E-mail de suporte e Descrição na fatura).",
    };
  }

  if (
    /cannot currently make live charges|activate your account|not activated|complete your account|account.*verification|charges_enabled|account_invalid|restricted/i.test(
      `${code} ${msg}`
    )
  ) {
    return {
      statusCode: 403,
      message:
        lang === "en"
          ? "Your Stripe Live account is still under verification/review and cannot accept live charges yet. Check your Stripe Dashboard status."
          : lang === "es"
          ? "Tu cuenta de Stripe en modo Producción aún está en revisión y no puede procesar cobros reales todavía."
          : "Sua conta da Stripe em modo Produção (Live) ainda está em análise/verificação e não pode abrir cobranças reais. Acompanhe o status no painel da Stripe.",
    };
  }

  if (/payment_method|payment method|no valid payment/i.test(`${code} ${msg}`)) {
    return {
      statusCode: 400,
      message:
        lang === "en"
          ? "Credit card payments are not enabled in your Stripe Live Dashboard yet (Settings > Payments > Payment methods)."
          : lang === "es"
          ? "Los pagos con tarjeta aún no están activos en tu cuenta Live de Stripe (Configuración > Pagos > Métodos de pago)."
          : "O recebimento por Cartão ainda não está ativado no modo Live da Stripe (Configurações > Pagamentos > Métodos de pagamento).",
    };
  }

  const safeDetail = msg
    .replace(/\b(sk|rk|pk)_(live|test)_[a-zA-Z0-9]+/g, "$1_$2_***")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 220);
  const detailSuffix = safeDetail
    ? ` (${code ? `${code}: ` : ""}${safeDetail})`
    : "";

  return {
    statusCode: fallbackAction === "status" ? 503 : 500,
    message:
      fallbackAction === "status"
        ? lang === "en"
          ? `Unable to load subscription status from Stripe. Please try again.${detailSuffix}`
          : lang === "es"
          ? `No fue posible consultar el estado de su suscripción en Stripe.${detailSuffix}`
          : `Não foi possível consultar o status da sua assinatura na Stripe. Tente novamente.${detailSuffix}`
        : lang === "en"
        ? `Failed to create Stripe Checkout session. Please verify your Stripe account settings.${detailSuffix}`
        : lang === "es"
        ? `Error al crear la sesión de Stripe Checkout. Verifique la configuración de Stripe.${detailSuffix}`
        : `Não foi possível abrir o checkout da Stripe. Verifique a configuração da conta Stripe.${detailSuffix}`,
  };
}

function invalidateUserBillingCache(uid: string): void {
  userAccessCache.delete(uid);
  stripeBillingCache.delete(uid);
}

function resolveTrustedOrigin(req: Request): string {
  const forwardedHostRaw =
    typeof req.headers["x-forwarded-host"] === "string"
      ? req.headers["x-forwarded-host"].split(",")[0].trim()
      : "";
  const hostHeader = (forwardedHostRaw || req.get("host") || "").trim();
  const forwardedProto =
    typeof req.headers["x-forwarded-proto"] === "string"
      ? req.headers["x-forwarded-proto"].split(",")[0].trim()
      : "";
  const proto =
    forwardedProto === "https" || forwardedProto === "http"
      ? forwardedProto
      : req.secure
      ? "https"
      : "http";

  const appUrlRaw = process.env.APP_URL?.trim();
  let appOrigin: string | null = null;
  if (appUrlRaw && appUrlRaw !== "MY_APP_URL") {
    try {
      const parsedApp = new URL(appUrlRaw);
      if (parsedApp.protocol === "https:" || parsedApp.protocol === "http:") {
        appOrigin = parsedApp.origin;
      }
    } catch {
      appOrigin = null;
    }
  }

  const originHeader = req.headers.origin;
  if (typeof originHeader === "string" && originHeader.trim()) {
    try {
      const parsedOrigin = new URL(originHeader.trim());
      if (parsedOrigin.protocol === "https:" || parsedOrigin.protocol === "http:") {
        const isTrustedRunApp =
          parsedOrigin.protocol === "https:" &&
          parsedOrigin.hostname.endsWith(".run.app");
        if (
          (hostHeader && parsedOrigin.host === hostHeader) ||
          (appOrigin && parsedOrigin.origin === appOrigin) ||
          isTrustedRunApp
        ) {
          return parsedOrigin.origin;
        }
      }
    } catch {
      // ignore invalid origin header
    }
  }

  if (
    hostHeader &&
    /^[a-zA-Z0-9._:-]+$/.test(hostHeader) &&
    !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(hostHeader)
  ) {
    return `${proto}://${hostHeader}`;
  }

  return appOrigin || (hostHeader ? `${proto}://${hostHeader}` : `http://localhost:${PORT}`);
}

function injectAbsoluteSocialMetaUrls(html: string, origin: string): string {
  const safeOrigin = origin.replace(/\/+$/, "");
  const iconUrl = `${safeOrigin}/pwa-512x512.png`;
  return html
    .replace(
      /(<meta\s+property="og:url"\s+content=")[^"]*(")/i,
      `$1${safeOrigin}/$2`
    )
    .replace(
      /(<meta\s+property="og:image(?::secure_url)?"\s+content=")[^"]*(")/gi,
      `$1${iconUrl}$2`
    )
    .replace(
      /(<meta\s+name="twitter:image"\s+content=")[^"]*(")/i,
      `$1${iconUrl}$2`
    );
}

async function ensureStripePricesForRegion(
  stripe: Stripe,
  region: BillingRegion
): Promise<string> {
  const cached = cachedStripePriceIdByRegion.get(region);
  if (cached) return cached;
  const inflight = ensureStripePricePromises.get(region);
  if (inflight) return inflight;

  const cfg = REGION_PRICING_CONFIG[region];

  const promise = (async (): Promise<string> => {
    const listedPrices = await stripe.prices.list({
      lookup_keys: [cfg.lookupMonthly],
      active: true,
      limit: 10,
      expand: ["data.product"],
    });

    const matchedMonthlyPrice = listedPrices.data.find(
      (p) =>
        p.lookup_key === cfg.lookupMonthly &&
        p.unit_amount === cfg.monthlyAmount &&
        p.currency === cfg.currency
    );
    let monthlyPriceId = matchedMonthlyPrice?.id;

    // Ensure existing Stripe product name/description stays in sync with current copy
    if (
      matchedMonthlyPrice?.product &&
      typeof matchedMonthlyPrice.product === "object" &&
      !("deleted" in matchedMonthlyPrice.product && matchedMonthlyPrice.product.deleted)
    ) {
      const prod = matchedMonthlyPrice.product;
      if (
        prod.name !== cfg.monthlyProductName ||
        prod.description !== cfg.monthlyProductDescription ||
        prod.metadata?.billingRegion !== region
      ) {
        await stripe.products.update(prod.id, {
          name: cfg.monthlyProductName,
          description: cfg.monthlyProductDescription,
          metadata: {
            ...prod.metadata,
            app: "ultrai_med",
            billingRegion: region,
            tier: "recurring_monthly_flat",
          },
        });
      }
    }

    if (!monthlyPriceId) {
      const products = await stripe.products.list({ active: true, limit: 100 });

      const matchesRegion = (prod: Stripe.Product) => {
        if (prod.metadata?.app !== "ultrai_med") return false;
        if (region === "br") {
          return !prod.metadata?.billingRegion || prod.metadata.billingRegion === "br";
        }
        return prod.metadata?.billingRegion === region;
      };

      let monthlyProduct = products.data.find(
        (prod) => matchesRegion(prod) && prod.metadata?.tier === "recurring_monthly_flat"
      );

      if (!monthlyProduct) {
        monthlyProduct = products.data.find(
          (prod) => matchesRegion(prod) && prod.metadata?.tier !== "month1_v2"
        );
      }

      if (!monthlyProduct) {
        monthlyProduct = await stripe.products.create({
          name: cfg.monthlyProductName,
          description: cfg.monthlyProductDescription,
          metadata: {
            app: "ultrai_med",
            billingRegion: region,
            tier: "recurring_monthly_flat",
          },
        });
      } else if (
        monthlyProduct.name !== cfg.monthlyProductName ||
        monthlyProduct.description !== cfg.monthlyProductDescription ||
        monthlyProduct.metadata?.billingRegion !== region ||
        monthlyProduct.metadata?.tier !== "recurring_monthly_flat"
      ) {
        monthlyProduct = await stripe.products.update(monthlyProduct.id, {
          name: cfg.monthlyProductName,
          description: cfg.monthlyProductDescription,
          metadata: {
            ...monthlyProduct.metadata,
            app: "ultrai_med",
            billingRegion: region,
            tier: "recurring_monthly_flat",
          },
        });
      }

      const createdMonthly = await stripe.prices.create({
        product: monthlyProduct.id,
        unit_amount: cfg.monthlyAmount,
        currency: cfg.currency,
        recurring: { interval: "month", interval_count: 1 },
        lookup_key: cfg.lookupMonthly,
        transfer_lookup_key: true,
        nickname: cfg.monthlyPriceNickname,
        metadata: {
          app: "ultrai_med",
          billingRegion: region,
          tier: "recurring_monthly_flat",
        },
      });
      monthlyPriceId = createdMonthly.id;
    }

    cachedStripePriceIdByRegion.set(region, monthlyPriceId);
    return monthlyPriceId;
  })().finally(() => {
    ensureStripePricePromises.delete(region);
  });

  ensureStripePricePromises.set(region, promise);
  return promise;
}

function inferRegionFromSubscription(sub: Stripe.Subscription): BillingRegion {
  const metaRegion = sub.metadata?.billingRegion;
  if (
    metaRegion === "br" ||
    metaRegion === "latam" ||
    metaRegion === "us" ||
    metaRegion === "eu"
  ) {
    return metaRegion;
  }

  const itemPrice = sub.items?.data?.[0]?.price;
  const currency = (itemPrice?.currency || sub.currency || "").toLowerCase();
  const amount = itemPrice?.unit_amount;

  if (currency === "eur") return "eu";
  if (currency === "usd") {
    if (
      amount === REGION_PRICING_CONFIG.latam.monthlyAmount ||
      amount === LEGACY_GRANDFATHERED_PRICING.latam.monthlyAmount
    ) {
      return "latam";
    }
    return "us";
  }
  return "br";
}

async function findStripeCustomerByUid(
  stripe: Stripe,
  uid: string,
  email?: string
): Promise<Stripe.Customer | null> {
  const cachedCustomerId = uidToStripeCustomerId.get(uid);
  if (cachedCustomerId) {
    try {
      const existing = await stripe.customers.retrieve(cachedCustomerId);
      if (!("deleted" in existing && existing.deleted)) {
        return existing;
      }
    } catch {
      uidToStripeCustomerId.delete(uid);
    }
  }

  const normalizedEmail = email?.trim().toLowerCase();
  if (normalizedEmail) {
    const byEmail = await stripe.customers.list({
      email: normalizedEmail,
      limit: 10,
    });
    const exactMatch = byEmail.data.find(
      (c) => c.metadata?.firebaseUid === uid
    );
    if (exactMatch) {
      uidToStripeCustomerId.set(uid, exactMatch.id);
      return exactMatch;
    }

    const legacyUnbound = byEmail.data.find((c) => !c.metadata?.firebaseUid);
    if (legacyUnbound) {
      const updated = await stripe.customers.update(legacyUnbound.id, {
        metadata: { ...legacyUnbound.metadata, firebaseUid: uid },
      });
      uidToStripeCustomerId.set(uid, updated.id);
      return updated;
    }
  }

  if (/^[a-zA-Z0-9_-]+$/.test(uid)) {
    try {
      const searched = await stripe.customers.search({
        query: `metadata['firebaseUid']:'${uid}'`,
        limit: 1,
      });
      if (searched.data[0]) {
        uidToStripeCustomerId.set(uid, searched.data[0].id);
        return searched.data[0];
      }
    } catch {
      // Search index may lag briefly; ignore if unavailable
    }
  }

  return null;
}

async function findOrCreateStripeCustomer(
  stripe: Stripe,
  params: { uid: string; email?: string; name?: string }
): Promise<Stripe.Customer> {
  const existing = await findStripeCustomerByUid(
    stripe,
    params.uid,
    params.email
  );
  if (existing) {
    if (
      (params.name && existing.name !== params.name) ||
      (params.email && existing.email !== params.email.trim().toLowerCase())
    ) {
      return stripe.customers.update(existing.id, {
        ...(params.name ? { name: params.name } : {}),
        ...(params.email ? { email: params.email.trim().toLowerCase() } : {}),
      });
    }
    return existing;
  }

  const created = await stripe.customers.create({
    email: params.email?.trim().toLowerCase(),
    name: params.name?.trim() || undefined,
    metadata: { firebaseUid: params.uid },
  });
  uidToStripeCustomerId.set(params.uid, created.id);
  return created;
}

function extractSchedulePhaseDiscounts(
  schedule: Stripe.SubscriptionSchedule,
  sub: Stripe.Subscription
): Stripe.SubscriptionScheduleUpdateParams.Phase.Discount[] {
  const fromPhase = (schedule.phases[0]?.discounts ?? [])
    .map((d): Stripe.SubscriptionScheduleUpdateParams.Phase.Discount | null => {
      if (d.discount) {
        return {
          discount: typeof d.discount === "string" ? d.discount : d.discount.id,
        };
      }
      if (d.promotion_code) {
        return {
          promotion_code:
            typeof d.promotion_code === "string"
              ? d.promotion_code
              : d.promotion_code.id,
        };
      }
      if (d.coupon) {
        return {
          coupon: typeof d.coupon === "string" ? d.coupon : d.coupon.id,
        };
      }
      return null;
    })
    .filter(
      (d): d is Stripe.SubscriptionScheduleUpdateParams.Phase.Discount =>
        d !== null
    );

  if (fromPhase.length > 0) {
    return fromPhase;
  }

  return (sub.discounts ?? [])
    .map((item): Stripe.SubscriptionScheduleUpdateParams.Phase.Discount | null => {
      const id = typeof item === "string" ? item : item?.id;
      return id ? { discount: id } : null;
    })
    .filter(
      (d): d is Stripe.SubscriptionScheduleUpdateParams.Phase.Discount =>
        d !== null
    );
}

const LEGACY_GRANDFATHERED_PRICING: Record<
  BillingRegion,
  { lookupMonth1: string; lookupMonthly: string; month1Amount: number; monthlyAmount: number }
> = {
  br: {
    lookupMonth1: "ultrai_med_month1_3990_brl",
    lookupMonthly: "ultrai_med_monthly_990_brl",
    month1Amount: 3990,
    monthlyAmount: 990,
  },
  latam: {
    lookupMonth1: "ultrai_med_latam_month1_1290_usd",
    lookupMonthly: "ultrai_med_latam_monthly_390_usd",
    month1Amount: 1290,
    monthlyAmount: 390,
  },
  us: {
    lookupMonth1: "ultrai_med_us_month1_1990_usd",
    lookupMonthly: "ultrai_med_us_monthly_490_usd",
    month1Amount: 1990,
    monthlyAmount: 490,
  },
  eu: {
    lookupMonth1: "ultrai_med_eu_month1_1990_eur",
    lookupMonthly: "ultrai_med_eu_monthly_490_eur",
    month1Amount: 1990,
    monthlyAmount: 490,
  },
};

function isLegacyPlanFlow(planFlow?: string): boolean {
  return (
    planFlow === "trial3d_month1_then_monthly" ||
    planFlow === "trial3d_3990_then_990" ||
    planFlow === "activation_month1_then_monthly" ||
    planFlow === "activation3990_then_990"
  );
}

async function resolveLegacyStripePricesForRegion(
  stripe: Stripe,
  region: BillingRegion
): Promise<LegacyStripePrices | null> {
  const legacy = LEGACY_GRANDFATHERED_PRICING[region];
  const listed = await stripe.prices.list({
    lookup_keys: [legacy.lookupMonth1, legacy.lookupMonthly],
    active: true,
    limit: 10,
  });
  const month1 = listed.data.find((p) => p.lookup_key === legacy.lookupMonth1)?.id;
  const monthly = listed.data.find((p) => p.lookup_key === legacy.lookupMonthly)?.id;
  if (!month1 || !monthly) return null;
  return { month1PriceId: month1, monthlyPriceId: monthly };
}

async function applyBillingScheduleIfNeeded(
  stripe: Stripe,
  sub: Stripe.Subscription
): Promise<Stripe.Subscription> {
  const planFlow = sub.metadata?.planFlow;
  if (
    sub.metadata?.scheduleConfigured === "true" ||
    sub.schedule ||
    sub.cancel_at_period_end ||
    !isLegacyPlanFlow(planFlow)
  ) {
    return sub;
  }

  const region = inferRegionFromSubscription(sub);
  const prices = await resolveLegacyStripePricesForRegion(stripe, region);
  if (!prices) {
    return sub;
  }

  const isTrialThenMonth1 =
    planFlow === "trial3d_month1_then_monthly" ||
    planFlow === "trial3d_3990_then_990";
  const isActivationThenMonth1 =
    planFlow === "activation_month1_then_monthly" ||
    planFlow === "activation3990_then_990";

  if (isTrialThenMonth1 && sub.status === "trialing" && sub.trial_end) {
    try {
      const schedule = await stripe.subscriptionSchedules.create({
        from_subscription: sub.id,
      });
      const currentStart = schedule.phases[0]?.start_date ?? sub.start_date;
      const inheritedDiscounts = extractSchedulePhaseDiscounts(schedule, sub);
      const discountProp =
        inheritedDiscounts.length > 0 ? { discounts: inheritedDiscounts } : {};

      await stripe.subscriptionSchedules.update(schedule.id, {
        end_behavior: "release",
        proration_behavior: "none",
        phases: [
          {
            start_date: currentStart,
            end_date: sub.trial_end,
            trial_end: sub.trial_end,
            items: [{ price: prices.month1PriceId, quantity: 1 }],
            proration_behavior: "none",
            ...discountProp,
          },
          {
            start_date: sub.trial_end,
            duration: { interval: "month", interval_count: 1 },
            items: [{ price: prices.month1PriceId, quantity: 1 }],
            proration_behavior: "none",
            ...discountProp,
          },
          {
            duration: { interval: "month", interval_count: 1 },
            items: [{ price: prices.monthlyPriceId, quantity: 1 }],
            proration_behavior: "none",
            ...discountProp,
          },
        ],
      });
      return await stripe.subscriptions.update(sub.id, {
        metadata: {
          ...sub.metadata,
          billingRegion: region,
          scheduleConfigured: "true",
        },
      });
    } catch (err) {
      console.error(`Erro ao configurar SubscriptionSchedule legado (trial -> month1 -> monthly, ${region}):`, err);
      return sub;
    }
  }

  if (isActivationThenMonth1 && sub.status === "active") {
    try {
      const schedule = await stripe.subscriptionSchedules.create({
        from_subscription: sub.id,
      });
      const currentStart = schedule.phases[0]?.start_date ?? sub.start_date;
      const inheritedDiscounts = extractSchedulePhaseDiscounts(schedule, sub);
      const discountProp =
        inheritedDiscounts.length > 0 ? { discounts: inheritedDiscounts } : {};

      await stripe.subscriptionSchedules.update(schedule.id, {
        end_behavior: "release",
        proration_behavior: "none",
        phases: [
          {
            start_date: currentStart,
            duration: { interval: "month", interval_count: 1 },
            items: [{ price: prices.month1PriceId, quantity: 1 }],
            proration_behavior: "none",
            ...discountProp,
          },
          {
            duration: { interval: "month", interval_count: 1 },
            items: [{ price: prices.monthlyPriceId, quantity: 1 }],
            proration_behavior: "none",
            ...discountProp,
          },
        ],
      });
      return await stripe.subscriptions.update(sub.id, {
        metadata: {
          ...sub.metadata,
          billingRegion: region,
          scheduleConfigured: "true",
        },
      });
    } catch (err) {
      console.error(`Erro ao configurar SubscriptionSchedule legado (month1 -> monthly, ${region}):`, err);
      return sub;
    }
  }

  return sub;
}

function withLocalizedRegionDisplays(
  snapshot: ServerBillingSnapshot,
  lang: AppLang
): ServerBillingSnapshot {
  if (!snapshot.region) return snapshot;
  if (snapshot.hasAccess && snapshot.monthlyDisplay) {
    return snapshot;
  }
  const cfg = REGION_PRICING_CONFIG[snapshot.region];
  const monthlyDisplay = formatRegionAmount(snapshot.region, lang, "monthly");
  return {
    ...snapshot,
    currency: cfg.currency,
    month1Display: monthlyDisplay,
    monthlyDisplay,
  };
}

async function getStripeBillingStatusForUser(
  stripe: Stripe,
  params: { uid: string; email?: string; forceRefresh?: boolean; lang?: AppLang }
): Promise<ServerBillingSnapshot> {
  const lang = params.lang ?? "pt";
  const now = Date.now();
  if (!params.forceRefresh) {
    const cached = stripeBillingCache.get(params.uid);
    if (
      cached &&
      now - cached.cachedAt < STRIPE_STATUS_CACHE_TTL_MS &&
      (!cached.snapshot.expiresAtMs || now < cached.snapshot.expiresAtMs) &&
      !(isProMultiDevicePilotEmail(params.email) && !cached.snapshot.hasAccess)
    ) {
      return withLocalizedRegionDisplays(cached.snapshot, lang);
    }
  }

  const buildProPilotFallback = (): ServerBillingSnapshot => {
    const grant = getProGrantInfo(params.email, now);
    const isTimedTrial = grant.kind === "timed_trial" && typeof grant.expiresAtMs === "number";
    const endIso = isTimedTrial ? new Date(grant.expiresAtMs!).toISOString() : undefined;
    return withLocalizedRegionDisplays(
      {
        stripeConfigured: true,
        hasAccess: true,
        subscriptionStatus: isTimedTrial ? "trial" : "active",
        daysRemaining: grant.daysRemaining ?? 30,
        eligibleForTrial: false,
        cancelAtPeriodEnd: false,
        currentPeriodEnd: endIso,
        trialEnd: endIso,
        billingPhase: isTimedTrial ? "trial" : "recurring_monthly",
        expiresAtMs: isTimedTrial ? grant.expiresAtMs : undefined,
        region: "br",
        currency: "brl",
        planTier: "pro",
        multiDeviceSyncEnabled: true,
      },
      lang
    );
  };

  const customer = await findStripeCustomerByUid(
    stripe,
    params.uid,
    params.email
  );
  if (!customer) {
    if (isProMultiDevicePilotEmail(params.email)) {
      const pilotSnapshot = buildProPilotFallback();
      stripeBillingCache.set(params.uid, { snapshot: pilotSnapshot, cachedAt: now });
      return pilotSnapshot;
    }
    const snapshot: ServerBillingSnapshot = {
      stripeConfigured: true,
      hasAccess: false,
      subscriptionStatus: "expired",
      daysRemaining: 0,
      eligibleForTrial: true,
      cancelAtPeriodEnd: false,
      billingPhase: "none",
    };
    stripeBillingCache.set(params.uid, { snapshot, cachedAt: now });
    return snapshot;
  }

  const subs = await stripe.subscriptions.list({
    customer: customer.id,
    status: "all",
    limit: 20,
  });

  const hasPriorSubscription = subs.data.length > 0;
  const activeOrTrialSub = subs.data.find(
    (s) => s.status === "active" || s.status === "trialing"
  );

  if (activeOrTrialSub) {
    const region = inferRegionFromSubscription(activeOrTrialSub);
    const cfg = REGION_PRICING_CONFIG[region];
    const legacyCfg = LEGACY_GRANDFATHERED_PRICING[region];
    const sub = await applyBillingScheduleIfNeeded(stripe, activeOrTrialSub);

    const periodEndSec =
      sub.items?.data?.[0]?.current_period_end ?? sub.trial_end ?? undefined;
    const trialEndSec = sub.trial_end ?? undefined;
    const targetEndMs =
      sub.status === "trialing" && trialEndSec
        ? trialEndSec * 1000
        : periodEndSec
        ? periodEndSec * 1000
        : now + 30 * DAY_MS;
    const daysRemaining = Math.max(1, Math.ceil((targetEndMs - now) / DAY_MS));

    const actualPrice = sub.items?.data?.[0]?.price;
    const actualAmount = actualPrice?.unit_amount ?? cfg.monthlyAmount;
    const isGrandfatheredLegacy =
      isLegacyPlanFlow(sub.metadata?.planFlow) ||
      actualAmount === legacyCfg.monthlyAmount ||
      (region === "br" && actualAmount === legacyCfg.month1Amount);

    const billingPhase: BillingPhase =
      sub.status === "trialing"
        ? "trial"
        : isGrandfatheredLegacy && actualAmount === legacyCfg.month1Amount
        ? "month1_activation"
        : "recurring_monthly";

    const displayMonth1Amount = isGrandfatheredLegacy
      ? legacyCfg.month1Amount
      : actualAmount;
    const displayMonthlyAmount = isGrandfatheredLegacy
      ? legacyCfg.monthlyAmount
      : actualAmount;

    const snapshot: ServerBillingSnapshot = {
      stripeConfigured: true,
      hasAccess: true,
      subscriptionStatus: sub.status === "trialing" ? "trial" : "active",
      daysRemaining,
      eligibleForTrial: false,
      cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end || sub.cancel_at),
      currentPeriodEnd: periodEndSec
        ? new Date(periodEndSec * 1000).toISOString()
        : undefined,
      trialEnd: trialEndSec
        ? new Date(trialEndSec * 1000).toISOString()
        : undefined,
      billingPhase,
      stripeStatus: sub.status,
      expiresAtMs: targetEndMs,
      region,
      currency: cfg.currency,
      month1Display: formatCentsWithCurrency(displayMonth1Amount, cfg.currency, lang),
      monthlyDisplay: formatCentsWithCurrency(displayMonthlyAmount, cfg.currency, lang),
      trialExtensionUsed: sub.metadata?.trialExtensionUsed === "true",
      firstMonthDiscountApplied:
        sub.metadata?.firstMonthDiscountApplied === "true" ||
        Boolean(sub.discounts && sub.discounts.length > 0),
      planTier: isProMultiDevicePilotEmail(params.email) ? "pro" : "essential",
      multiDeviceSyncEnabled: isProMultiDevicePilotEmail(params.email),
    };
    stripeBillingCache.set(params.uid, { snapshot, cachedAt: now });
    return snapshot;
  }

  if (isProMultiDevicePilotEmail(params.email)) {
    const pilotSnapshot = buildProPilotFallback();
    stripeBillingCache.set(params.uid, { snapshot: pilotSnapshot, cachedAt: now });
    return pilotSnapshot;
  }

  const latestSub = subs.data[0];
  const inferredLatestRegion = latestSub
    ? inferRegionFromSubscription(latestSub)
    : undefined;
  const snapshot: ServerBillingSnapshot = withLocalizedRegionDisplays(
    {
      stripeConfigured: true,
      hasAccess: false,
      subscriptionStatus: "expired",
      daysRemaining: 0,
      eligibleForTrial: !hasPriorSubscription,
      cancelAtPeriodEnd: Boolean(
        latestSub?.cancel_at_period_end || latestSub?.cancel_at
      ),
      billingPhase: "none",
      stripeStatus: latestSub?.status,
      ...(inferredLatestRegion ? { region: inferredLatestRegion } : {}),
    },
    lang
  );
  stripeBillingCache.set(params.uid, { snapshot, cachedAt: now });
  return snapshot;
}

function getUtcDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function getLang(raw?: unknown): AppLang {
  return raw === "en" || raw === "es" ? raw : "pt";
}

function estimateBase64Bytes(base64Data: string): number {
  const padding = base64Data.endsWith("==") ? 2 : base64Data.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((base64Data.length * 3) / 4) - padding);
}

const DAILY_QUOTA_STORE_PATH = path.join(os.tmpdir(), "ultrai-daily-quota.json");
let dailyQuotaStoreLoaded = false;

function loadDailyQuotaStoreOnce(): void {
  if (dailyQuotaStoreLoaded) return;
  dailyQuotaStoreLoaded = true;
  try {
    if (!fs.existsSync(DAILY_QUOTA_STORE_PATH)) return;
    const raw = JSON.parse(fs.readFileSync(DAILY_QUOTA_STORE_PATH, "utf-8")) as Record<
      string,
      { dateKey?: string; count?: number }
    >;
    const todayKey = getUtcDateKey();
    for (const [k, entry] of Object.entries(raw)) {
      if (entry && entry.dateKey === todayKey && typeof entry.count === "number" && entry.count > 0) {
        dailyQuotaCounts.set(k, { dateKey: todayKey, count: entry.count });
      }
    }
  } catch {
    // ignore corrupt/unavailable temp file
  }
}

function persistDailyQuotaStore(todayKey: string): void {
  try {
    const out: Record<string, { dateKey: string; count: number }> = {};
    for (const [k, entry] of dailyQuotaCounts.entries()) {
      if (entry.dateKey === todayKey) {
        out[k] = entry;
      }
    }
    fs.writeFileSync(DAILY_QUOTA_STORE_PATH, JSON.stringify(out), "utf-8");
  } catch {
    // non-fatal disk write error
  }
}

function checkAndConsumeUserQuota(
  uid: string,
  scope: "analyze" | "chat" | "extract",
  lang: AppLang,
  isTrial = false
): { ok: true } | { ok: false; retryAfterSec: number; message: string } {
  loadDailyQuotaStoreOnce();
  const now = Date.now();
  const key = `${scope}:${uid}`;

  const perMinuteLimit =
    scope === "analyze"
      ? ANALYZE_PER_MINUTE_LIMIT
      : scope === "extract"
      ? EXTRACT_PER_MINUTE_LIMIT
      : CHAT_PER_MINUTE_LIMIT;
  const dailyLimit = isTrial
    ? scope === "analyze"
      ? TRIAL_ANALYZE_DAILY_LIMIT
      : scope === "extract"
      ? TRIAL_EXTRACT_DAILY_LIMIT
      : TRIAL_CHAT_DAILY_LIMIT
    : scope === "analyze"
    ? ANALYZE_DAILY_LIMIT
    : scope === "extract"
    ? EXTRACT_DAILY_LIMIT
    : CHAT_DAILY_LIMIT;

  const recent = (minuteRequestTimestamps.get(key) || []).filter(
    (ts) => now - ts < 60_000
  );
  if (recent.length >= perMinuteLimit) {
    const oldest = recent[0];
    const retryAfterSec = Math.max(1, Math.ceil((60_000 - (now - oldest)) / 1000));
    minuteRequestTimestamps.set(key, recent);
    return {
      ok: false,
      retryAfterSec,
      message:
        lang === "en"
          ? `Too many requests in a short time. Please wait ${retryAfterSec}s before trying again.`
          : lang === "es"
          ? `Demasiadas solicitudes en poco tiempo. Espere ${retryAfterSec}s antes de volver a intentarlo.`
          : `Muitas requisições seguidas. Aguarde ${retryAfterSec}s antes de tentar novamente.`,
    };
  }

  const todayKey = getUtcDateKey();
  const daily = dailyQuotaCounts.get(key);
  const currentDailyCount = daily && daily.dateKey === todayKey ? daily.count : 0;
  if (currentDailyCount >= dailyLimit) {
    const scopeLabelPt =
      scope === "analyze"
        ? `${dailyLimit} laudos/dia`
        : scope === "extract"
        ? `${dailyLimit} leituras de foto/dia`
        : `${dailyLimit} mensagens no chat/dia`;
    const scopeLabelEn =
      scope === "analyze"
        ? `${dailyLimit} reports/day`
        : scope === "extract"
        ? `${dailyLimit} photo scans/day`
        : `${dailyLimit} chat messages/day`;
    const scopeLabelEs =
      scope === "analyze"
        ? `${dailyLimit} informes/día`
        : scope === "extract"
        ? `${dailyLimit} lecturas de foto/día`
        : `${dailyLimit} mensajes en el chat/día`;

    return {
      ok: false,
      retryAfterSec: 3600,
      message: isTrial
        ? lang === "en"
          ? `Free trial daily limit reached (${scopeLabelEn}). Your quota resets tomorrow (UTC) and expands automatically once your monthly subscription activates.`
          : lang === "es"
          ? `Límite diario de la prueba gratis alcanzado (${scopeLabelEs}). Tu cuota se renueva mañana (UTC) y se amplía automáticamente al activarse tu suscripción mensual.`
          : `Limite diário do teste grátis atingido (${scopeLabelPt}). Sua cota renova amanhã (UTC) e é ampliada automaticamente após a ativação da assinatura mensal.`
        : lang === "en"
        ? `Daily usage limit (${dailyLimit} requests) reached for your account. Quota resets tomorrow (UTC).`
        : lang === "es"
        ? `Se alcanzó el límite diario (${dailyLimit} solicitudes) de su cuenta. La cuota se restablece mañana (UTC).`
        : `Limite diário (${dailyLimit} requisições) atingido para sua conta. A cota será renovada amanhã (UTC).`,
    };
  }

  recent.push(now);
  minuteRequestTimestamps.set(key, recent);
  dailyQuotaCounts.set(key, { dateKey: todayKey, count: currentDailyCount + 1 });
  persistDailyQuotaStore(todayKey);

  // Periodic lightweight cleanup to keep Maps bounded
  if (minuteRequestTimestamps.size > 1000) {
    for (const [k, list] of minuteRequestTimestamps.entries()) {
      const fresh = list.filter((ts) => now - ts < 60_000);
      if (fresh.length === 0) minuteRequestTimestamps.delete(k);
      else minuteRequestTimestamps.set(k, fresh);
    }
  }
  if (dailyQuotaCounts.size > 2000) {
    for (const [k, entry] of dailyQuotaCounts.entries()) {
      if (entry.dateKey !== todayKey) dailyQuotaCounts.delete(k);
    }
  }

  return { ok: true };
}

function getFirebaseAdminAuth() {
  const projectId = firebaseConfig?.projectId;
  if (!projectId || projectId === "remixed-project-id") {
    throw new Error("Firebase projectId is not configured.");
  }
  const adminApp = getApps().length
    ? getApp()
    : initializeAdminApp({ projectId });
  return getAdminAuth(adminApp);
}

interface CachedClinicMembership {
  active: boolean;
  clinicId: string;
  ownerUid: string;
  role: "recepcao" | "medico";
  cachedAt: number;
}

const CLINIC_MEMBERSHIP_CACHE_TTL_MS = 30_000;
const clinicMembershipCache = new Map<string, CachedClinicMembership | null>();

async function fetchActiveClinicMembershipFromFirestore(
  uid: string,
  idToken: string
): Promise<CachedClinicMembership | null> {
  const now = Date.now();
  if (clinicMembershipCache.has(uid)) {
    const cached = clinicMembershipCache.get(uid) ?? null;
    if (cached && now - cached.cachedAt < CLINIC_MEMBERSHIP_CACHE_TTL_MS) {
      return cached;
    }
  }

  const projectId = firebaseConfig.projectId;
  const databaseId =
    (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId || "(default)";
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents/clinic_memberships/${encodeURIComponent(
    uid
  )}`;

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      signal: AbortSignal.timeout(4000),
    });

    if (response.status === 404 || response.status === 403) {
      clinicMembershipCache.delete(uid);
      return null;
    }
    if (!response.ok) {
      return null;
    }

    const docJson = (await response.json()) as {
      fields?: {
        active?: { booleanValue?: boolean };
        clinicId?: { stringValue?: string };
        ownerUid?: { stringValue?: string };
        role?: { stringValue?: string };
      };
    };

    const fields = docJson.fields;
    if (!fields || fields.active?.booleanValue !== true) {
      clinicMembershipCache.delete(uid);
      return null;
    }

    const role = fields.role?.stringValue === "recepcao" ? "recepcao" : "medico";
    const entry: CachedClinicMembership = {
      active: true,
      clinicId: fields.clinicId?.stringValue || "",
      ownerUid: fields.ownerUid?.stringValue || "",
      role,
      cachedAt: now,
    };
    clinicMembershipCache.set(uid, entry);
    if (clinicMembershipCache.size > 1000) {
      const cutoff = now - CLINIC_MEMBERSHIP_CACHE_TTL_MS;
      for (const [k, item] of clinicMembershipCache.entries()) {
        if (!item || item.cachedAt < cutoff) clinicMembershipCache.delete(k);
      }
    }
    return entry;
  } catch {
    return null;
  }
}

async function requireVerifiedFirebaseUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const lang = getLang((req.body as { language?: AppLang } | undefined)?.language ?? req.query?.language);

  const authHeader = req.headers.authorization;
  if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({
      error:
        lang === "en"
          ? "Authentication required. Please sign in to use AI features."
          : lang === "es"
          ? "Autenticación requerida. Inicie sesión para usar la IA."
          : "Autenticação necessária. Faça login para usar os recursos de IA.",
    });
    return;
  }

  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    res.status(401).json({
      error:
        lang === "en"
          ? "Invalid session token. Please sign in again."
          : lang === "es"
          ? "Token de sesión inválido. Inicie sesión nuevamente."
          : "Token de sessão inválido. Faça login novamente.",
    });
    return;
  }

  try {
    const decoded = await getFirebaseAdminAuth().verifyIdToken(idToken);
    if (!decoded.email_verified) {
      const staffMembership = await fetchActiveClinicMembershipFromFirestore(
        decoded.uid,
        idToken
      );
      if (!staffMembership?.active) {
        res.status(403).json({
          error:
            lang === "en"
              ? "Please verify your email address before accessing AI analysis."
              : lang === "es"
              ? "Verifique su correo electrónico antes de utilizar el análisis con IA."
              : "Confirme seu e-mail antes de utilizar os recursos de IA.",
        });
        return;
      }
      res.locals.clinicMembership = staffMembership;
    }

    res.locals.authUser = decoded;
    res.locals.idToken = idToken;
    next();
  } catch {
    res.status(401).json({
      error:
        lang === "en"
          ? "Your session has expired or is invalid. Please sign in again."
          : lang === "es"
          ? "Su sesión ha expirado o no es válida. Inicie sesión nuevamente."
          : "Sua sessão expirou ou é inválida. Faça login novamente.",
    });
  }
}

const ACTIVE_SESSION_CACHE_TTL_MS = 5_000;
interface CachedActiveSessions {
  single: string | null;
  mobile: string | null;
  desktop: string | null;
  cachedAt: number;
}
const activeSessionCache = new Map<string, CachedActiveSessions>();

function normalizeSessionToken(raw?: string): string | null {
  return typeof raw === "string" && /^[a-zA-Z0-9_-]{16,64}$/.test(raw) ? raw : null;
}

async function fetchActiveSessionsFromFirestore(
  uid: string,
  idToken: string
): Promise<CachedActiveSessions> {
  const projectId = firebaseConfig.projectId;
  const databaseId =
    (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId || "(default)";
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents/users/${encodeURIComponent(
    uid
  )}?mask.fieldPaths=activeSessionId&mask.fieldPaths=activeMobileSessionId&mask.fieldPaths=activeDesktopSessionId`;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    signal: AbortSignal.timeout(4000),
  });

  if (!response.ok) {
    throw new Error(`Firestore session check failed (${response.status})`);
  }

  const docJson = (await response.json()) as {
    fields?: {
      activeSessionId?: { stringValue?: string };
      activeMobileSessionId?: { stringValue?: string };
      activeDesktopSessionId?: { stringValue?: string };
    };
  };
  const entry: CachedActiveSessions = {
    single: normalizeSessionToken(docJson.fields?.activeSessionId?.stringValue),
    mobile: normalizeSessionToken(docJson.fields?.activeMobileSessionId?.stringValue),
    desktop: normalizeSessionToken(docJson.fields?.activeDesktopSessionId?.stringValue),
    cachedAt: Date.now(),
  };

  activeSessionCache.set(uid, entry);
  if (activeSessionCache.size > 2000) {
    const cutoff = Date.now() - ACTIVE_SESSION_CACHE_TTL_MS;
    for (const [k, item] of activeSessionCache.entries()) {
      if (item.cachedAt < cutoff) activeSessionCache.delete(k);
    }
  }
  return entry;
}

function matchesDeviceClassHeaders(
  claimed: string,
  req: Request
): boolean {
  const secMobile =
    typeof req.headers["sec-ch-ua-mobile"] === "string"
      ? req.headers["sec-ch-ua-mobile"].trim()
      : "";
  const ua = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : "";

  if (claimed.startsWith("dsk_")) {
    // A mobile browser advertising Sec-CH-UA-Mobile: ?1 cannot occupy the desktop slot
    if (secMobile === "?1") return false;
    if (/Android.*Mobile|iPhone|iPod/i.test(ua)) return false;
  } else if (claimed.startsWith("mob_")) {
    // Explicit Windows desktop browsers advertising non-mobile cannot occupy the mobile slot
    if (secMobile === "?0" && /Windows NT/i.test(ua)) {
      return false;
    }
  }
  return true;
}

function matchSessionAgainstSlots(
  claimed: string,
  slots: CachedActiveSessions,
  isProMultiDevice: boolean
): boolean {
  if (!isProMultiDevice) {
    if (!slots.single) return true;
    return Boolean(claimed && slots.single === claimed);
  }

  if (claimed.startsWith("mob_")) {
    if (!slots.mobile) return true;
    return slots.mobile === claimed;
  }
  if (claimed.startsWith("dsk_")) {
    if (!slots.desktop) return true;
    return slots.desktop === claimed;
  }

  // Legacy single-session token fallback only if neither dual slot has been claimed yet
  if (!slots.mobile && !slots.desktop) {
    if (!slots.single) return true;
    return Boolean(claimed && slots.single === claimed);
  }
  return false;
}

async function verifyActiveDeviceSession(
  uid: string,
  email: string | undefined,
  idToken: string,
  headerSessionId: string | undefined,
  req: Request
): Promise<boolean> {
  const rawClaimed = typeof headerSessionId === "string" ? headerSessionId.trim() : "";
  const claimed = /^[a-zA-Z0-9_-]{16,64}$/.test(rawClaimed) ? rawClaimed : "";
  const isProMultiDevice = isProMultiDevicePilotEmail(email);

  if (isProMultiDevice && claimed && !matchesDeviceClassHeaders(claimed, req)) {
    return false;
  }

  const now = Date.now();
  const cached = activeSessionCache.get(uid);
  if (
    claimed &&
    cached &&
    now - cached.cachedAt < ACTIVE_SESSION_CACHE_TTL_MS &&
    matchSessionAgainstSlots(claimed, cached, isProMultiDevice)
  ) {
    return true;
  }

  try {
    const slots = await fetchActiveSessionsFromFirestore(uid, idToken);
    return matchSessionAgainstSlots(claimed, slots, isProMultiDevice);
  } catch {
    // Fail open on transient Firestore REST errors; client watcher still enforces real-time kickout
    return true;
  }
}

async function fetchUserAccessFromFirestore(
  uid: string,
  idToken: string
): Promise<CachedUserAccess> {
  const now = Date.now();
  const cached = userAccessCache.get(uid);
  if (
    cached &&
    now - cached.cachedAt < PROFILE_CACHE_TTL_MS &&
    (!cached.expiresAtMs || now < cached.expiresAtMs)
  ) {
    return cached;
  }

  const projectId = firebaseConfig.projectId;
  const databaseId =
    (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId || "(default)";
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents/users/${encodeURIComponent(
    uid
  )}`;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    signal: AbortSignal.timeout(5000),
  });

  if (response.status === 404) {
    const result: CachedUserAccess = {
      allowed: false,
      code: "PROFILE_NOT_FOUND",
      subscriptionStatus: "expired",
      daysRemaining: 0,
      cachedAt: now,
    };
    userAccessCache.set(uid, result);
    return result;
  }

  if (!response.ok) {
    throw new Error(`Firestore access check failed (${response.status})`);
  }

  const docJson = (await response.json()) as {
    fields?: {
      subscriptionStatus?: { stringValue?: string };
      trialEndsAt?: { timestampValue?: string };
      subscriptionEndsAt?: { timestampValue?: string };
      activeSessionId?: { stringValue?: string };
      activeMobileSessionId?: { stringValue?: string };
      activeDesktopSessionId?: { stringValue?: string };
    };
  };

  const fields = docJson.fields || {};
  activeSessionCache.set(uid, {
    single: normalizeSessionToken(fields.activeSessionId?.stringValue),
    mobile: normalizeSessionToken(fields.activeMobileSessionId?.stringValue),
    desktop: normalizeSessionToken(fields.activeDesktopSessionId?.stringValue),
    cachedAt: now,
  });

  const rawStatus = fields.subscriptionStatus?.stringValue;
  const trialEndsIso = fields.trialEndsAt?.timestampValue;
  const subscriptionEndsIso = fields.subscriptionEndsAt?.timestampValue;

  if (rawStatus === "active") {
    const endMs = subscriptionEndsIso ? Date.parse(subscriptionEndsIso) : NaN;
    if (Number.isFinite(endMs) && endMs > now) {
      const result: CachedUserAccess = {
        allowed: true,
        subscriptionStatus: "active",
        daysRemaining: Math.max(1, Math.ceil((endMs - now) / DAY_MS)),
        expiresAtMs: endMs,
        cachedAt: now,
      };
      userAccessCache.set(uid, result);
      return result;
    }
  } else if (rawStatus === "trial") {
    const trialEndMs = trialEndsIso ? Date.parse(trialEndsIso) : NaN;
    if (Number.isFinite(trialEndMs) && trialEndMs > now) {
      const result: CachedUserAccess = {
        allowed: true,
        subscriptionStatus: "trial",
        daysRemaining: Math.max(1, Math.ceil((trialEndMs - now) / DAY_MS)),
        expiresAtMs: trialEndMs,
        cachedAt: now,
      };
      userAccessCache.set(uid, result);
      return result;
    }
  }

  const expiredResult: CachedUserAccess = {
    allowed: false,
    code: "SUBSCRIPTION_EXPIRED",
    subscriptionStatus: "expired",
    daysRemaining: 0,
    cachedAt: now,
  };
  userAccessCache.set(uid, expiredResult);
  return expiredResult;
}

async function requireActiveSubscriptionOrTrial(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const lang = getLang((req.body as { language?: AppLang } | undefined)?.language ?? req.query?.language);
  const authUser = res.locals.authUser as { uid?: string; email?: string } | undefined;
  const idToken = res.locals.idToken as string | undefined;

  if (!authUser?.uid || !idToken) {
    res.status(401).json({
      error:
        lang === "en"
          ? "Authentication required."
          : lang === "es"
          ? "Autenticación requerida."
          : "Autenticação necessária.",
    });
    return;
  }

  // Active clinic staff members operate under the clinic's license without individual Stripe trials
  const existingClinicMembership = res.locals.clinicMembership as
    | CachedClinicMembership
    | undefined;
  const clinicMembership =
    existingClinicMembership ??
    (!isProMultiDevicePilotEmail(authUser.email)
      ? await fetchActiveClinicMembershipFromFirestore(authUser.uid, idToken)
      : null);
  if (clinicMembership?.active) {
    res.locals.clinicMembership = clinicMembership;
    res.locals.userAccess = {
      allowed: true,
      subscriptionStatus: "active",
      daysRemaining: 30,
      cachedAt: Date.now(),
    } satisfies CachedUserAccess;
    next();
    return;
  }

  const headerSessionId =
    typeof req.headers["x-session-id"] === "string"
      ? req.headers["x-session-id"]
      : undefined;
  const isProMultiDevice = isProMultiDevicePilotEmail(authUser.email);
  const isSessionCurrent = await verifyActiveDeviceSession(
    authUser.uid,
    authUser.email,
    idToken,
    headerSessionId,
    req
  );
  if (!isSessionCurrent) {
    res.status(401).json({
      code: "SESSION_REPLACED",
      error: isProMultiDevice
        ? lang === "en"
          ? "Another device of the same type signed in. Your Pro plan allows 1 mobile + 1 computer simultaneously."
          : lang === "es"
          ? "Otro dispositivo del mismo tipo inició sesión. Su plan Pro permite 1 celular + 1 computadora a la vez."
          : "Outro aparelho do mesmo tipo conectou na sua conta. O plano Pro permite 1 celular + 1 computador simultâneos."
        : lang === "en"
        ? "Your account was signed in on another device. Only one active login at a time is allowed."
        : lang === "es"
        ? "Su cuenta se inició en otro dispositivo. Solo se permite una sesión activa a la vez."
        : "Sua conta foi conectada em outro dispositivo. Apenas um login ativo por vez é permitido.",
    });
    return;
  }

  const stripe = getStripeClient();
  if (stripe) {
    try {
      const billing = await getStripeBillingStatusForUser(stripe, {
        uid: authUser.uid,
        email: authUser.email,
      });

      if (!billing.hasAccess) {
        res.status(403).json({
          code: "SUBSCRIPTION_EXPIRED",
          error:
            lang === "en"
              ? "An active 7-day free trial or subscription is required to use UltrAI Med AI features."
              : lang === "es"
              ? "Se requiere una prueba gratuita de 7 días o suscripción activa con tarjeta para usar la IA de UltrAI Med."
              : "É necessário ter uma assinatura ou teste grátis de 7 dias ativo no cartão para utilizar os recursos de IA do UltrAI Med.",
        });
        return;
      }

      res.locals.userAccess = {
        allowed: true,
        subscriptionStatus: isProMultiDevice ? "active" : billing.subscriptionStatus,
        daysRemaining: billing.daysRemaining,
        expiresAtMs: billing.expiresAtMs,
        cachedAt: Date.now(),
      } satisfies CachedUserAccess;
      next();
      return;
    } catch (err) {
      if (isProMultiDevice) {
        const grant = getProGrantInfo(authUser.email);
        res.locals.userAccess = {
          allowed: true,
          subscriptionStatus: "active",
          daysRemaining: grant.daysRemaining ?? 30,
          expiresAtMs: grant.expiresAtMs,
          cachedAt: Date.now(),
        } satisfies CachedUserAccess;
        next();
        return;
      }
      console.error("Erro ao validar assinatura Stripe no servidor:", err);
      res.status(503).json({
        error:
          lang === "en"
            ? "Could not verify your subscription status right now. Please try again in a moment."
            : lang === "es"
            ? "No fue posible verificar el estado de su suscripción en este momento. Inténtelo nuevamente."
            : "Não foi possível validar sua assinatura na Stripe neste momento. Tente novamente em instantes.",
      });
      return;
    }
  }

  if (isProMultiDevice) {
    res.locals.userAccess = {
      allowed: true,
      subscriptionStatus: "active",
      daysRemaining: 30,
      cachedAt: Date.now(),
    } satisfies CachedUserAccess;
    next();
    return;
  }

  try {
    const access = await fetchUserAccessFromFirestore(authUser.uid, idToken);
    if (!access.allowed) {
      const isMissingProfile = access.code === "PROFILE_NOT_FOUND";
      res.status(403).json({
        code: access.code || "SUBSCRIPTION_EXPIRED",
        error: isMissingProfile
          ? lang === "en"
            ? "Profile not found. Please complete your registration in the app."
            : lang === "es"
            ? "Perfil no encontrado. Complete su registro en la aplicación."
            : "Perfil não encontrado. Conclua seu cadastro no aplicativo."
          : lang === "en"
            ? "Your 7-day free trial has expired. Please activate a subscription to continue using AI features."
            : lang === "es"
            ? "Su período de prueba gratuito de 7 días ha expirado. Active una suscripción para seguir usando la IA."
            : "Seu período de teste grátis de 7 dias expirou. Ative uma assinatura para continuar utilizando os recursos de IA.",
      });
      return;
    }

    res.locals.userAccess = access;
    next();
  } catch (err) {
    console.error("Erro ao validar assinatura/trial no servidor:", err);
    res.status(503).json({
      error:
        lang === "en"
          ? "Could not verify your account access right now. Please try again in a moment."
          : lang === "es"
          ? "No fue posible verificar el acceso de su cuenta en este momento. Inténtelo nuevamente."
          : "Não foi possível validar o status da sua conta neste momento. Tente novamente em instantes.",
    });
  }
}

function resolveConfiguredGeminiKey(): string {
  const paidKey = process.env.GEMINI_PAID_API_KEY?.trim();
  if (paidKey && paidKey !== "MY_GEMINI_PAID_API_KEY") {
    return paidKey;
  }
  const defaultKey = process.env.GEMINI_API_KEY?.trim();
  if (defaultKey && defaultKey !== "MY_GEMINI_API_KEY") {
    return defaultKey;
  }
  return "";
}

function getAiClient(): GoogleGenAI {
  const apiKey = resolveConfiguredGeminiKey();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY não configurada. Configure a chave no painel Settings > Secrets."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!match) return null;
  return {
    mimeType: match[1],
    data: match[2],
  };
}

const PRIMARY_CLINICAL_MODEL = "gemini-4-hydrogen";
const FALLBACK_FAST_MODEL = "gemini-3.1-flash-lite";

// Tracks models whose daily free-tier quota was exhausted or unsupported (hard skip)
const modelQuotaCooldownUntil = new Map<string, number>();
// Tracks models experiencing transient 503/timeout overload (soft deprioritize only for 20s)
const modelTransientOverloadUntil = new Map<string, number>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getErrorStatusCode(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const anyErr = err as Record<string, unknown>;
  if (typeof anyErr.status === "number") return anyErr.status;
  if (typeof anyErr.code === "number") return anyErr.code;
  if (typeof anyErr.message === "string") {
    try {
      const parsed = JSON.parse(anyErr.message);
      const nestedCode = parsed?.error?.code;
      if (typeof nestedCode === "number") return nestedCode;
    } catch {
      // ignore non-JSON messages
    }
    if (/\b503\b|UNAVAILABLE|high demand|overloaded/i.test(anyErr.message)) {
      return 503;
    }
    if (/\b429\b|RESOURCE_EXHAUSTED|rate limit|quota/i.test(anyErr.message)) {
      return 429;
    }
    if (/\b403\b|PERMISSION_DENIED|API_KEY_INVALID/i.test(anyErr.message)) {
      return 403;
    }
  }
  return undefined;
}

function parseRetryDelaySeconds(err: unknown): number | null {
  const msg = err instanceof Error ? err.message : String(err || "");
  const match = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i.exec(msg);
  if (!match) return null;
  const secs = Number(match[1]);
  return Number.isFinite(secs) && secs > 0 ? secs : null;
}

function isDailyQuotaExhausted(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || "");
  if (/GenerateRequestsPerDay|PerDayPerProjectPerModel|daily.*limit|FreeTier/i.test(msg)) {
    return true;
  }
  const delaySecs = parseRetryDelaySeconds(err);
  return delaySecs !== null && delaySecs >= 120;
}

function isModelInCooldown(model: string): boolean {
  const until = modelQuotaCooldownUntil.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    modelQuotaCooldownUntil.delete(model);
    return false;
  }
  return true;
}

function isModelTransientlyOverloaded(model: string): boolean {
  const until = modelTransientOverloadUntil.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    modelTransientOverloadUntil.delete(model);
    return false;
  }
  return true;
}

function markModelQuotaCooldown(model: string, err: unknown): void {
  const delaySecs = parseRetryDelaySeconds(err);
  const cooldownMs = delaySecs
    ? Math.min(Math.max(delaySecs * 1000, 10 * 60_000), 6 * 60 * 60_000)
    : 30 * 60_000;
  modelQuotaCooldownUntil.set(model, Date.now() + cooldownMs);
}

function markTransientModelCooldown(model: string, durationMs = 20_000): void {
  const targetUntil = Date.now() + durationMs;
  const existing = modelTransientOverloadUntil.get(model) ?? 0;
  if (targetUntil > existing) {
    modelTransientOverloadUntil.set(model, targetUntil);
  }
}

function isTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const anyErr = err as { name?: string; message?: string };
  const name = String(anyErr.name || "");
  const msg = String(anyErr.message || "");
  return (
    name === "TimeoutError" ||
    name === "AbortError" ||
    /timed out|timeout|aborted due to timeout|ETIMEDOUT/i.test(msg)
  );
}

function isRetryableGeminiError(err: unknown): boolean {
  if (isTimeoutError(err)) {
    return true;
  }
  const code = getErrorStatusCode(err);
  if (code === 503 || code === 502 || code === 504 || code === 429) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err || "");
  return /UNAVAILABLE|high demand|overloaded|temporarily|ETIMEDOUT|ECONNRESET|fetch failed|503|429/i.test(
    msg
  );
}

function formatFriendlyGeminiError(
  err: unknown,
  language?: AppLang
): { statusCode: number; message: string } {
  const lang: AppLang = language === "en" || language === "es" ? language : "pt";
  const code = getErrorStatusCode(err);
  const rawMsg = err instanceof Error ? err.message : String(err || "");

  if (isTimeoutError(err)) {
    return {
      statusCode: 504,
      message:
        lang === "en"
          ? "The AI service took too long to respond. Please try again."
          : lang === "es"
          ? "El servicio de IA tardó demasiado en responder. Inténtelo de nuevo."
          : "O serviço de IA demorou além do esperado para responder. Tente novamente.",
    };
  }

  if (
    code === 503 ||
    /UNAVAILABLE|high demand|overloaded/i.test(rawMsg)
  ) {
    return {
      statusCode: 503,
      message:
        lang === "en"
          ? "The AI service is temporarily experiencing high demand. Please wait a few seconds and try again."
          : lang === "es"
          ? "El servicio de IA está experimentando alta demanda temporalmente. Espere unos segundos e inténtelo de nuevo."
          : "O serviço de IA está temporariamente com alta demanda. Aguarde alguns segundos e tente novamente.",
    };
  }

  if (
    code === 429 ||
    /RESOURCE_EXHAUSTED|quota|rate limit/i.test(rawMsg)
  ) {
    const isDaily = isDailyQuotaExhausted(err);
    return {
      statusCode: 429,
      message: isDaily
        ? lang === "en"
          ? "Daily Free Tier API quota reached. Selecting a billing-enabled API key in Settings > Secrets increases your quota."
          : lang === "es"
          ? "Se alcanzó la cuota diaria del nivel gratuito de la API. Seleccionar una clave con facturación activa en Settings > Secrets amplía el límite."
          : "Cota diária gratuita da API Gemini atingida. Selecionar uma chave com faturamento ativo em Settings > Secrets amplia o limite de requisições."
        : lang === "en"
          ? "API request limit temporarily reached. Please wait a moment and try again, or check your key in Settings > Secrets."
          : lang === "es"
          ? "Se alcanzó temporalmente el límite de solicitudes de la API. Espere un momento e inténtelo de nuevo o verifique su clave en Settings > Secrets."
          : "Limite temporário de requisições da API atingido. Aguarde um momento e tente novamente, ou verifique sua chave em Settings > Secrets.",
    };
  }

  if (
    code === 403 ||
    /PERMISSION_DENIED|API_KEY_INVALID|API key not valid/i.test(rawMsg)
  ) {
    return {
      statusCode: 403,
      message:
        lang === "en"
          ? "Gemini API key is invalid or lacks permission. Please verify it in Settings > Secrets."
          : lang === "es"
          ? "La clave de API de Gemini no es válida o no tiene permisos. Verifíquela en Settings > Secrets."
          : "Chave da API Gemini inválida ou sem permissão. Verifique a configuração em Settings > Secrets.",
    };
  }

  // Strip raw JSON wrapper if present
  let cleanMessage = rawMsg;
  try {
    const parsed = JSON.parse(rawMsg);
    if (typeof parsed?.error?.message === "string") {
      cleanMessage = parsed.error.message;
    }
  } catch {
    // keep rawMsg
  }

  return {
    statusCode: 500,
    message:
      cleanMessage ||
      (lang === "en"
        ? "Failed to process clinical analysis with AI. Please try again."
        : lang === "es"
        ? "Error al procesar el análisis clínico con la IA. Inténtelo de nuevo."
        : "Falha ao processar a análise clínica com a IA. Tente novamente."),
  };
}

async function generateWithRetryAndFallback(params: {
  ai: GoogleGenAI;
  primaryModel: string;
  fallbackModel?: string;
  contents: Parameters<GoogleGenAI["models"]["generateContent"]>[0]["contents"];
  config?: Parameters<GoogleGenAI["models"]["generateContent"]>[0]["config"];
  fallbackConfig?: Parameters<GoogleGenAI["models"]["generateContent"]>[0]["config"];
  timeoutMs?: number;
  retryBudgetMs?: number;
}) {
  const {
    ai,
    primaryModel,
    fallbackModel,
    contents,
    config,
    fallbackConfig,
    timeoutMs = 22_000,
    retryBudgetMs = 15_000,
  } = params;

  const hasDistinctFallback = Boolean(fallbackModel && fallbackModel !== primaryModel);
  const candidates: Array<{
    model: string;
    cfg: typeof config;
  }> = [{ model: primaryModel, cfg: config }];

  if (hasDistinctFallback && fallbackModel) {
    candidates.push({
      model: fallbackModel,
      cfg: fallbackConfig ?? config,
    });
  }

  // Hard-exclude only daily-exhausted/unsupported models; keep transiently overloaded models sorted last
  const availableModels = candidates.filter((c) => !isModelInCooldown(c.model));
  const pool =
    availableModels.length > 0
      ? availableModels
      : [candidates[candidates.length - 1]];

  const healthyFirst = pool.filter((c) => !isModelTransientlyOverloaded(c.model));
  const overloadedLast = pool.filter((c) => isModelTransientlyOverloaded(c.model));
  const orderedModels = [...healthyFirst, ...overloadedLast];

  const overallStart = Date.now();
  let lastError: unknown;

  for (let pass = 1; pass <= 2; pass++) {
    let anyFastRetryable = false;
    const passCandidates = orderedModels.filter((c) => !isModelInCooldown(c.model));
    const targets = passCandidates.length > 0 ? passCandidates : orderedModels;

    for (const target of targets) {
      const startedAt = Date.now();
      try {
        const response = await ai.models.generateContent({
          model: target.model,
          contents,
          config: {
            ...(target.cfg ?? {}),
            abortSignal: AbortSignal.timeout(timeoutMs),
          },
        });
        modelTransientOverloadUntil.delete(target.model);
        const elapsedMs = Date.now() - startedAt;
        if (elapsedMs > 5000) {
          console.info(`Gemini response (${target.model}) completed in ${elapsedMs}ms`);
        }
        return response;
      } catch (err: unknown) {
        lastError = err;
        const elapsedMs = Date.now() - startedAt;

        if (isDailyQuotaExhausted(err)) {
          markModelQuotaCooldown(target.model, err);
          console.info(
            `Model ${target.model} reached daily quota (${elapsedMs}ms); switching to fallback if available.`
          );
          continue;
        }

        const errMsg = err instanceof Error ? err.message : String(err || "");
        const modelNotAvailable =
          getErrorStatusCode(err) === 404 ||
          /NOT_FOUND|is not found|not supported for generateContent/i.test(errMsg);
        if (modelNotAvailable) {
          markModelQuotaCooldown(target.model, err);
          console.info(
            `Model ${target.model} unavailable for this endpoint; switching to fallback.`
          );
          continue;
        }

        const retryable = isRetryableGeminiError(err);
        if (!retryable) {
          throw err;
        }

        const timedOut = isTimeoutError(err);
        markTransientModelCooldown(target.model, timedOut ? 30_000 : 15_000);
        console.warn(
          `Gemini ${target.model} ${timedOut ? "timed out" : "overloaded"} (${elapsedMs}ms, pass ${pass}).`
        );

        if (!timedOut) {
          anyFastRetryable = true;
        }
      }
    }

    const totalElapsed = Date.now() - overallStart;
    if (pass === 1 && anyFastRetryable && totalElapsed < retryBudgetMs) {
      const jitterWaitMs = 650 + Math.floor(Math.random() * 450);
      await sleep(jitterWaitMs);
      continue;
    }
    break;
  }

  throw lastError;
}

interface ChatHistoryTurn {
  role: "user" | "model";
  text: string;
}

interface PatientContextPayload {
  name?: string;
  age?: number;
  gender?: string;
}

interface ExamMeasurementPayload {
  label?: string;
  value: string;
  source?: string;
}

interface ExamContextPayload {
  specialty?: string;
  transducer?: string;
  manualFindingText?: string;
  viewerMeasurements?: ExamMeasurementPayload[];
}

const REPORT_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    technique: {
      type: Type.OBJECT,
      properties: {
        protocolName: { type: Type.STRING },
        transducerType: { type: Type.STRING },
        technicalLimitations: { type: Type.STRING },
      },
      required: ["protocolName", "transducerType"],
    },
    findings: {
      type: Type.ARRAY,
      description:
        "Lista objetiva de achados anatômicos da região examinada, incluindo estruturas alteradas e demais estruturas normais esperadas na região (1 frase curta e direta por estrutura quando normal).",
      items: {
        type: Type.OBJECT,
        properties: {
          region: { type: Type.STRING },
          description: { type: Type.STRING },
          measurements: { type: Type.STRING },
        },
        required: ["region", "description"],
      },
    },
    diagnosticImpression: {
      type: Type.OBJECT,
      properties: {
        primaryDiagnosis: { type: Type.STRING },
        differentialDiagnoses: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description:
            "Lista vazia ([]) quando o exame for normal ou sem achados significativos.",
        },
        classificationScore: { type: Type.STRING },
        comparativeEvolution: { type: Type.STRING },
      },
      required: ["primaryDiagnosis", "differentialDiagnoses"],
    },
    medicalLiterature: {
      type: Type.ARRAY,
      description:
        "Máximo de 1 referência resumida quando exame normal, ou até 2 referências objetivas quando houver alterações.",
      items: {
        type: Type.OBJECT,
        properties: {
          guidelineOrStudy: { type: Type.STRING },
          organizationOrJournal: { type: Type.STRING },
          year: { type: Type.INTEGER },
          summaryOfEvidence: {
            type: Type.STRING,
            description: "Resumo de 1 frase curta (máximo 18 palavras).",
          },
        },
        required: [
          "guidelineOrStudy",
          "organizationOrJournal",
          "year",
          "summaryOfEvidence",
        ],
      },
    },
  },
  required: [
    "technique",
    "findings",
    "diagnosticImpression",
    "medicalLiterature",
  ],
};

function formatViewerMeasurements(
  measurements?: ExamMeasurementPayload[]
): string {
  if (!measurements || measurements.length === 0) return "";
  return measurements
    .filter(
      (m) =>
        m &&
        ((typeof m.value === "string" && m.value.trim() !== "") ||
          (typeof m.label === "string" && m.label.trim() !== ""))
    )
    .map((m, idx) => {
      const label = typeof m.label === "string" ? m.label.trim() : "";
      const val = typeof m.value === "string" ? m.value.trim() : "";
      const caliperSuffix = m.source === "caliper" ? " (caliper)" : "";
      if (label && val) {
        return `${idx + 1}. ${label}: ${val}${caliperSuffix}`;
      }
      if (label) {
        return `${idx + 1}. ${label}`;
      }
      return `${idx + 1}. ${val}${caliperSuffix}`;
    })
    .join(" | ");
}

function buildPatientContextText(
  patient?: PatientContextPayload,
  exam?: ExamContextPayload
): string {
  if (!patient) return "Sem dados do paciente informados.";
  const measText = formatViewerMeasurements(exam?.viewerMeasurements);
  return [
    `PACIENTE: ${patient.name || "Não identificado"} | Idade: ${
      patient.age && patient.age > 0 ? `${patient.age} anos` : "N/I"
    } | Sexo: ${patient.gender || "N/I"}`,
    exam
      ? `EXAME ATUAL: Especialidade/Região USG = ${exam.specialty || "Geral"} | Transdutor = ${exam.transducer || "Convexo/Linear"} | Achados já anotados = ${exam.manualFindingText || "Nenhum"}${
          measText ? ` | MEDIÇÕES NA IMAGEM = ${measText}` : ""
        }`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);
  const httpServer = createHttpServer(app);
  app.use(express.json({ limit: "25mb" }));

  // Endpoints de Assinatura / Pagamento Stripe (Cartão de Crédito multi-região: BR, LatAm, EUA, Europa)
  app.get(
    "/api/billing/status",
    requireVerifiedFirebaseUser,
    async (req: Request, res: Response) => {
      const lang = getLang(req.query?.language);
      const authUser = res.locals.authUser as { uid: string; email?: string };
      const idToken = res.locals.idToken as string;
      const forceRefresh = req.query?.refresh === "1";

      if (isPublishableStripeKeyConfigured()) {
        res.status(400).json({ error: getPublishableKeyErrorMessage(lang) });
        return;
      }

      const stripe = getStripeClient();
      if (!stripe) {
        const proGrant = getProGrantInfo(authUser.email);
        if (proGrant.active) {
          const isTimedTrial =
            proGrant.kind === "timed_trial" && typeof proGrant.expiresAtMs === "number";
          const endIso = isTimedTrial ? new Date(proGrant.expiresAtMs!).toISOString() : undefined;
          res.json({
            stripeConfigured: false,
            hasAccess: true,
            subscriptionStatus: isTimedTrial ? "trial" : "active",
            daysRemaining: proGrant.daysRemaining ?? 30,
            eligibleForTrial: false,
            cancelAtPeriodEnd: false,
            currentPeriodEnd: endIso,
            trialEnd: endIso,
            billingPhase: isTimedTrial ? "trial" : "recurring_monthly",
            expiresAtMs: isTimedTrial ? proGrant.expiresAtMs : undefined,
            planTier: "pro",
            multiDeviceSyncEnabled: true,
          } satisfies ServerBillingSnapshot);
          return;
        }
        try {
          const access = await fetchUserAccessFromFirestore(authUser.uid, idToken);
          res.json({
            stripeConfigured: false,
            hasAccess: access.allowed,
            subscriptionStatus: access.subscriptionStatus,
            daysRemaining: access.daysRemaining,
            eligibleForTrial: false,
            cancelAtPeriodEnd: false,
            billingPhase: access.subscriptionStatus === "trial" ? "trial" : "none",
          } satisfies ServerBillingSnapshot);
        } catch {
          res.json({
            stripeConfigured: false,
            hasAccess: false,
            subscriptionStatus: "expired",
            daysRemaining: 0,
            eligibleForTrial: false,
            cancelAtPeriodEnd: false,
            billingPhase: "none",
          } satisfies ServerBillingSnapshot);
        }
        return;
      }

      try {
        const snapshot = await getStripeBillingStatusForUser(stripe, {
          uid: authUser.uid,
          email: authUser.email,
          forceRefresh,
          lang,
        });
        res.json(snapshot);
      } catch (err) {
        const proGrant = getProGrantInfo(authUser.email);
        if (proGrant.active) {
          const isTimedTrial =
            proGrant.kind === "timed_trial" && typeof proGrant.expiresAtMs === "number";
          const endIso = isTimedTrial ? new Date(proGrant.expiresAtMs!).toISOString() : undefined;
          res.json(
            withLocalizedRegionDisplays(
              {
                stripeConfigured: true,
                hasAccess: true,
                subscriptionStatus: isTimedTrial ? "trial" : "active",
                daysRemaining: proGrant.daysRemaining ?? 30,
                eligibleForTrial: false,
                cancelAtPeriodEnd: false,
                currentPeriodEnd: endIso,
                trialEnd: endIso,
                billingPhase: isTimedTrial ? "trial" : "recurring_monthly",
                expiresAtMs: isTimedTrial ? proGrant.expiresAtMs : undefined,
                region: "br",
                currency: "brl",
                planTier: "pro",
                multiDeviceSyncEnabled: true,
              },
              lang
            )
          );
          return;
        }
        console.error("Erro ao consultar /api/billing/status:", err);
        const { statusCode, message } = formatFriendlyStripeError(err, lang, "status");
        res.status(statusCode).json({ error: message });
      }
    }
  );

  app.post(
    "/api/billing/create-checkout",
    requireVerifiedFirebaseUser,
    async (req: Request, res: Response) => {
      const body = (req.body || {}) as {
        language?: AppLang;
        name?: string;
        region?: BillingRegion;
      };
      const lang = getLang(body.language);
      const region = parseBillingRegion(body.region);
      const authUser = res.locals.authUser as {
        uid: string;
        email?: string;
        name?: string;
      };

      if (isPublishableStripeKeyConfigured()) {
        res.status(400).json({ error: getPublishableKeyErrorMessage(lang) });
        return;
      }

      const stripe = getStripeClient();
      if (!stripe) {
        res.status(503).json({
          error:
            lang === "en"
              ? "Stripe is not configured on the server yet (STRIPE_LIVE_SECRET_KEY)."
              : lang === "es"
              ? "Stripe aún no está configurado en el servidor (STRIPE_LIVE_SECRET_KEY)."
              : "A chave STRIPE_LIVE_SECRET_KEY ainda não está configurada no servidor.",
        });
        return;
      }

      try {
        const currentStatus = await getStripeBillingStatusForUser(stripe, {
          uid: authUser.uid,
          email: authUser.email,
          forceRefresh: true,
          lang,
        });

        if (currentStatus.hasAccess) {
          res.json({
            alreadyActive: true,
            status: currentStatus,
          });
          return;
        }

        const safeName =
          typeof body.name === "string" && body.name.trim()
            ? body.name.trim().slice(0, 120)
            : authUser.name;
        const customer = await findOrCreateStripeCustomer(stripe, {
          uid: authUser.uid,
          email: authUser.email,
          name: safeName,
        });
        const cfg = REGION_PRICING_CONFIG[region];

        // If this Stripe Customer already locked a billing currency from a prior invoice/subscription,
        // inform the user clearly if they selected a different currency.
        if (customer.currency && customer.currency.toLowerCase() !== cfg.currency) {
          const lockedCurrencyUpper = customer.currency.toUpperCase();
          res.status(409).json({
            error:
              lang === "en"
                ? `Your billing profile is already bound to ${lockedCurrencyUpper} from a previous subscription attempt. Please select the region using ${lockedCurrencyUpper}.`
                : lang === "es"
                ? `Tu cuenta de cobro ya está vinculada a ${lockedCurrencyUpper} por un intento previo. Selecciona la región con ${lockedCurrencyUpper}.`
                : `Sua conta de cobrança já possui histórico na moeda ${lockedCurrencyUpper}. Selecione a região correspondente a ${lockedCurrencyUpper}.`,
          });
          return;
        }

        const monthlyPriceId = await ensureStripePricesForRegion(stripe, region);
        const origin = resolveTrustedOrigin(req);

        const eligibleForTrial = currentStatus.eligibleForTrial;

        const planFlow = eligibleForTrial
          ? "trial7d_flat_monthly"
          : "recurring_monthly";
        const initialPriceId = monthlyPriceId;

        const zeroDisplay = formatRegionAmount(region, lang, "zero");
        const monthlyDisplay = formatRegionAmount(region, lang, "monthly");

        const { submitMessage, afterSubmitMessage } = buildStripeCheckoutMessages({
          eligibleForTrial,
          lang,
          zeroDisplay,
          monthlyDisplay,
        });

        const sessionBaseParams: Stripe.Checkout.SessionCreateParams = {
          mode: "subscription",
          customer: customer.id,
          payment_method_collection: "always",
          allow_promotion_codes: true,
          locale: lang === "en" ? "en" : lang === "es" ? "es" : "pt-BR",
          line_items: [{ price: initialPriceId, quantity: 1 }],
          subscription_data: {
            ...(eligibleForTrial ? { trial_period_days: TRIAL_PERIOD_DAYS } : {}),
            metadata: {
              firebaseUid: authUser.uid,
              billingRegion: region,
              planFlow,
              scheduleConfigured: "true",
            },
          },
          custom_text: {
            submit: {
              message: submitMessage,
            },
            after_submit: {
              message: afterSubmitMessage,
            },
          },
          metadata: {
            firebaseUid: authUser.uid,
            billingRegion: region,
            planFlow,
          },
          success_url: `${origin}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${origin}/?checkout=canceled`,
        };

        let session: Stripe.Checkout.Session;
        try {
          session = await stripe.checkout.sessions.create({
            ...sessionBaseParams,
            allowed_payment_method_types: ["card"],
          });
        } catch (checkoutErr) {
          const errMsg =
            checkoutErr instanceof Error ? checkoutErr.message : String(checkoutErr || "");
          if (/allowed_payment_method_types|payment_method/i.test(errMsg)) {
            session = await stripe.checkout.sessions.create(sessionBaseParams);
          } else {
            throw checkoutErr;
          }
        }

        res.json({
          url: session.url,
          sessionId: session.id,
        });
      } catch (err) {
        console.error("Erro em /api/billing/create-checkout:", err);
        const { statusCode, message } = formatFriendlyStripeError(err, lang, "checkout");
        res.status(statusCode).json({ error: message });
      }
    }
  );

  // Owner-only live preview of Stripe Checkout (no customer binding, no second email needed)
  const OWNER_PREVIEW_EMAILS = new Set([
    "paollalira.tech@gmail.com",
    "contato.ultraimed@gmail.com",
  ]);

  app.post(
    "/api/billing/preview-checkout",
    requireVerifiedFirebaseUser,
    async (req: Request, res: Response) => {
      const body = (req.body || {}) as { language?: AppLang; region?: BillingRegion };
      const lang = getLang(body.language);
      const region = parseBillingRegion(body.region);
      const authUser = res.locals.authUser as { uid: string; email?: string };
      const emailLower = (authUser.email || "").trim().toLowerCase();

      if (!OWNER_PREVIEW_EMAILS.has(emailLower)) {
        res.status(403).json({
          error: "Acesso restrito à conta administradora do UltrAI Med.",
        });
        return;
      }

      if (isPublishableStripeKeyConfigured()) {
        res.status(400).json({ error: getPublishableKeyErrorMessage(lang) });
        return;
      }

      const stripe = getStripeClient();
      if (!stripe) {
        res.status(503).json({
          error: "A chave STRIPE_LIVE_SECRET_KEY ainda não está configurada no servidor.",
        });
        return;
      }

      try {
        const monthlyPriceId = await ensureStripePricesForRegion(stripe, region);
        const origin = resolveTrustedOrigin(req);
        const zeroDisplay = formatRegionAmount(region, lang, "zero");
        const monthlyDisplay = formatRegionAmount(region, lang, "monthly");
        const { submitMessage, afterSubmitMessage } = buildStripeCheckoutMessages({
          eligibleForTrial: true,
          lang,
          zeroDisplay,
          monthlyDisplay,
        });

        const previewParams: Stripe.Checkout.SessionCreateParams = {
          mode: "subscription",
          payment_method_collection: "always",
          allow_promotion_codes: true,
          locale: lang === "en" ? "en" : lang === "es" ? "es" : "pt-BR",
          line_items: [{ price: monthlyPriceId, quantity: 1 }],
          subscription_data: {
            trial_period_days: TRIAL_PERIOD_DAYS,
            metadata: {
              previewOnly: "true",
              billingRegion: region,
              planFlow: "trial7d_flat_monthly",
              scheduleConfigured: "true",
            },
          },
          custom_text: {
            submit: { message: submitMessage },
            after_submit: { message: afterSubmitMessage },
          },
          success_url: `${origin}/preview-checkout`,
          cancel_url: `${origin}/preview-checkout`,
        };

        let session: Stripe.Checkout.Session;
        try {
          session = await stripe.checkout.sessions.create({
            ...previewParams,
            allowed_payment_method_types: ["card"],
          });
        } catch (checkoutErr) {
          const errMsg =
            checkoutErr instanceof Error ? checkoutErr.message : String(checkoutErr || "");
          if (/allowed_payment_method_types|payment_method/i.test(errMsg)) {
            session = await stripe.checkout.sessions.create(previewParams);
          } else {
            throw checkoutErr;
          }
        }

        res.json({
          url: session.url,
        });
      } catch (err) {
        console.error("Erro em /api/billing/preview-checkout:", err);
        const { statusCode, message } = formatFriendlyStripeError(err, lang, "checkout");
        res.status(statusCode).json({ error: message });
      }
    }
  );

  app.post(
    "/api/billing/confirm-checkout",
    requireVerifiedFirebaseUser,
    async (req: Request, res: Response) => {
      const body = (req.body || {}) as { sessionId?: string; language?: AppLang };
      const lang = getLang(body.language);
      const authUser = res.locals.authUser as { uid: string; email?: string };
      const sessionId =
        typeof body.sessionId === "string" ? body.sessionId.trim() : "";

      if (!sessionId || !/^cs_[a-zA-Z0-9_]+$/.test(sessionId)) {
        res.status(400).json({
          error:
            lang === "en"
              ? "Invalid Stripe checkout session ID."
              : lang === "es"
              ? "ID de sesión de Stripe inválido."
              : "Identificador de sessão da Stripe inválido.",
        });
        return;
      }

      if (isPublishableStripeKeyConfigured()) {
        res.status(400).json({ error: getPublishableKeyErrorMessage(lang) });
        return;
      }

      const stripe = getStripeClient();
      if (!stripe) {
        res.status(503).json({
          error: "Stripe is not configured on the server.",
        });
        return;
      }

      try {
        const checkoutSession = await stripe.checkout.sessions.retrieve(
          sessionId,
          { expand: ["subscription"] }
        );

        const customer = await findStripeCustomerByUid(
          stripe,
          authUser.uid,
          authUser.email
        );
        const sessionCustomerId =
          typeof checkoutSession.customer === "string"
            ? checkoutSession.customer
            : checkoutSession.customer?.id;

        const uidMatches =
          checkoutSession.metadata?.firebaseUid === authUser.uid ||
          (customer && sessionCustomerId === customer.id);

        if (!uidMatches) {
          res.status(403).json({
            error:
              lang === "en"
                ? "Checkout session does not belong to the signed-in user."
                : lang === "es"
                ? "La sesión de pago no pertenece al usuario autenticado."
                : "Sessão de pagamento não pertence ao usuário autenticado.",
          });
          return;
        }

        if (
          checkoutSession.subscription &&
          typeof checkoutSession.subscription !== "string"
        ) {
          await applyBillingScheduleIfNeeded(stripe, checkoutSession.subscription);
        }

        invalidateUserBillingCache(authUser.uid);
        const status = await getStripeBillingStatusForUser(stripe, {
          uid: authUser.uid,
          email: authUser.email,
          forceRefresh: true,
          lang,
        });
        res.json(status);
      } catch (err) {
        console.error("Erro em /api/billing/confirm-checkout:", err);
        res.status(500).json({
          error:
            lang === "en"
              ? "Unable to confirm Stripe checkout session."
              : lang === "es"
              ? "No fue posible confirmar la sesión de pago de Stripe."
              : "Não foi possível confirmar o pagamento na Stripe.",
        });
      }
    }
  );

  app.post(
    "/api/billing/create-portal",
    requireVerifiedFirebaseUser,
    async (req: Request, res: Response) => {
      const body = (req.body || {}) as { language?: AppLang };
      const lang = getLang(body.language);
      const authUser = res.locals.authUser as { uid: string; email?: string };

      if (isPublishableStripeKeyConfigured()) {
        res.status(400).json({ error: getPublishableKeyErrorMessage(lang) });
        return;
      }

      const stripe = getStripeClient();
      if (!stripe) {
        res.status(503).json({
          error:
            lang === "en"
              ? "Stripe is not configured on the server yet."
              : lang === "es"
              ? "Stripe aún no está configurado en el servidor."
              : "A Stripe ainda não está configurada no servidor.",
        });
        return;
      }

      try {
        const customer = await findStripeCustomerByUid(
          stripe,
          authUser.uid,
          authUser.email
        );
        if (!customer) {
          res.status(404).json({
            error:
              lang === "en"
                ? "No Stripe subscription found for this account yet."
                : lang === "es"
                ? "Aún no se encontró ninguna suscripción en Stripe para esta cuenta."
                : "Nenhuma assinatura Stripe foi encontrada para esta conta ainda.",
          });
          return;
        }

        const origin = resolveTrustedOrigin(req);
        const portalSession = await stripe.billingPortal.sessions.create({
          customer: customer.id,
          return_url: `${origin}/?portal=return`,
          locale: lang === "en" ? "en" : lang === "es" ? "es" : "pt-BR",
        });

        invalidateUserBillingCache(authUser.uid);
        res.json({ url: portalSession.url });
      } catch (err) {
        console.error("Erro em /api/billing/create-portal:", err);
        const rawMsg = err instanceof Error ? err.message : "";
        const portalNotConfigured = /default configuration|portal/i.test(rawMsg);
        res.status(portalNotConfigured ? 503 : 500).json({
          error: portalNotConfigured
            ? lang === "en"
              ? "Activate the Stripe Customer Portal once in your Stripe Dashboard (Settings > Billing > Customer portal)."
              : lang === "es"
              ? "Active el Portal de Clientes una vez en su panel de Stripe (Settings > Billing > Customer portal)."
              : "Ative o Portal do Cliente no seu Painel da Stripe (Configurações > Faturamento > Portal do Cliente) para liberar o autoatendimento."
            : lang === "en"
            ? "Unable to open Stripe Customer Portal right now."
            : lang === "es"
            ? "No fue posible abrir el Portal de Clientes de Stripe en este momento."
            : "Não foi possível abrir o Portal de Assinaturas da Stripe neste momento.",
        });
      }
    }
  );

  // Trial-only in-app exit survey, +3 days extension & R$ 29.90 1st month save offers + email alert
  const VALID_TRIAL_CANCEL_REASONS = new Set([
    "no_time_to_test",
    "price_too_high",
    "missing_feature",
    "ai_quality",
    "prefer_current_flow",
    "other",
    "skipped",
  ]);

  const REASON_LABELS_PT: Record<string, string> = {
    no_time_to_test: "Ainda não tive tempo de testar nos meus exames",
    price_too_high: "O valor mensal ficou alto para mim",
    missing_feature: "Senti falta de alguma especialidade ou recurso",
    ai_quality: "O laudo ou a leitura da imagem não ficou como eu esperava",
    prefer_current_flow: "Prefiro continuar no meu fluxo atual",
    other: "Outro motivo",
    skipped: "Pulou a pesquisa e cancelou direto",
  };

  const OUTCOME_LABELS_PT: Record<string, string> = {
    canceled: "Cancelou o teste grátis (sem cobrança)",
    accepted_extension_3d: "ACEITOU +3 dias grátis extras (retido!)",
    accepted_discount_2990: "ACEITOU 1º mês por R$ 29,90 (retido!)",
  };

  const SAVE_COUPON_BRL_2990_ID = "ultrai_med_save_first_month_brl_2990";
  const SAVE_COUPON_INTL_40_ID = "ultrai_med_save_first_month_intl_40";

  const escapeEmailHtml = (raw: string): string =>
    raw
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const sendTrialFeedbackEmail = async (payload: {
    userName: string;
    userEmail: string;
    reason: string;
    rating: number;
    comment: string;
    outcome: "canceled" | "accepted_extension_3d" | "accepted_discount_2990";
    daysRemaining: number;
  }): Promise<{ sent: boolean; configured: boolean }> => {
    const resendKey = process.env.RESEND_API_KEY?.trim();
    if (!resendKey) {
      return { sent: false, configured: false };
    }

    const toEmail =
      process.env.FEEDBACK_NOTIFY_EMAIL?.trim() || "paollalira@outlook.com";
    const fromEmail =
      process.env.FEEDBACK_FROM_EMAIL?.trim() || "UltrAI Med <onboarding@resend.dev>";

    const safeName = payload.userName.replace(/[\r\n]+/g, " ").trim().slice(0, 120) || "Médico(a)";
    const safeEmail = payload.userEmail.replace(/[\r\n]+/g, "").trim().slice(0, 160);
    const reasonLabel = REASON_LABELS_PT[payload.reason] || payload.reason;
    const outcomeLabel = OUTCOME_LABELS_PT[payload.outcome] || payload.outcome;
    const starsStr =
      payload.rating > 0
        ? `${"★".repeat(payload.rating)}${"☆".repeat(5 - payload.rating)} (${payload.rating}/5)`
        : "Não informada";
    const commentText = payload.comment.trim() || "(Sem comentário adicional)";

    const subject = "ULTRAI MED - Pesquisa de satisfação";

    const html = `
      <div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;color:#0f172a;line-height:1.5;">
        <div style="background:#0f172a;color:#f8fafc;padding:18px 22px;border-radius:12px 12px 0 0;">
          <h2 style="margin:0;font-size:17px;color:#22d3ee;">ULTRAI MED — Pesquisa de Satisfação</h2>
          <p style="margin:6px 0 0;font-size:13px;color:#cbd5e1;">${escapeEmailHtml(outcomeLabel)}</p>
        </div>
        <div style="border:1px solid #e2e8f0;border-top:none;padding:20px 22px;border-radius:0 0 12px 12px;background:#ffffff;">
          <p style="margin:0 0 10px;"><strong>Usuário:</strong> ${escapeEmailHtml(safeName)} (${escapeEmailHtml(safeEmail)})</p>
          <p style="margin:0 0 10px;"><strong>Dias restantes no teste:</strong> ${payload.daysRemaining} dia(s)</p>
          <p style="margin:0 0 10px;"><strong>Motivo principal:</strong> ${escapeEmailHtml(reasonLabel)}</p>
          <p style="margin:0 0 10px;"><strong>Nota da experiência:</strong> ${escapeEmailHtml(starsStr)}</p>
          <div style="margin-top:14px;padding:12px 14px;background:#f8fafc;border-left:4px solid #0891b2;border-radius:6px;">
            <div style="font-size:12px;font-weight:700;color:#475569;margin-bottom:4px;">Comentário</div>
            <div style="font-size:14px;color:#0f172a;white-space:pre-wrap;">${escapeEmailHtml(commentText)}</div>
          </div>
        </div>
      </div>
    `;

    try {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [toEmail],
          subject,
          html,
        }),
        signal: AbortSignal.timeout(8_000),
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => "");
        console.error("Resend email error:", resp.status, errText.slice(0, 200));
        return { sent: false, configured: true };
      }
      return { sent: true, configured: true };
    } catch (emailErr) {
      console.error("Erro ao enviar email de pesquisa de cancelamento:", emailErr);
      return { sent: false, configured: true };
    }
  };

  const ensureSaveDiscountCoupon = async (
    stripe: Stripe,
    currency: string
  ): Promise<string> => {
    const isBrl = currency.toLowerCase() === "brl";
    const couponId = isBrl ? SAVE_COUPON_BRL_2990_ID : SAVE_COUPON_INTL_40_ID;

    try {
      const existing = await stripe.coupons.retrieve(couponId);
      if (existing && !("deleted" in existing && existing.deleted) && existing.valid) {
        return existing.id;
      }
    } catch {
      // Coupon not yet created — create it below
    }

    if (isBrl) {
      const created = await stripe.coupons.create({
        id: couponId,
        amount_off: 2000,
        currency: "brl",
        duration: "once",
        name: "UltrAI Med — 1º Mês por R$ 29,90",
        metadata: {
          app: "ultrai_med",
          offerType: "trial_save_brl_2990_first_month",
        },
      });
      return created.id;
    }

    const created = await stripe.coupons.create({
      id: couponId,
      percent_off: 40,
      duration: "once",
      name: "UltrAI Med — 40% OFF 1st Month",
      metadata: {
        app: "ultrai_med",
        offerType: "trial_save_intl_40_first_month",
      },
    });
    return created.id;
  };

  app.post(
    "/api/billing/cancel-trial",
    requireVerifiedFirebaseUser,
    async (req: Request, res: Response) => {
      const body = (req.body || {}) as {
        language?: AppLang;
        reason?: unknown;
        rating?: unknown;
        comment?: unknown;
        name?: unknown;
      };
      const lang = getLang(body.language);
      const authUser = res.locals.authUser as { uid: string; email?: string; name?: string };

      const rawReason = typeof body.reason === "string" ? body.reason.trim() : "skipped";
      const reason = VALID_TRIAL_CANCEL_REASONS.has(rawReason) ? rawReason : "other";
      const parsedRating =
        typeof body.rating === "number" && Number.isInteger(body.rating) && body.rating >= 0 && body.rating <= 5
          ? body.rating
          : 0;
      const comment =
        typeof body.comment === "string" ? body.comment.trim().slice(0, 500) : "";
      const userName =
        typeof body.name === "string" && body.name.trim()
          ? body.name.trim().slice(0, 120)
          : authUser.name || authUser.email || "Médico(a)";

      if (isPublishableStripeKeyConfigured()) {
        res.status(400).json({ error: getPublishableKeyErrorMessage(lang) });
        return;
      }

      const stripe = getStripeClient();
      if (!stripe) {
        res.status(503).json({
          error:
            lang === "en"
              ? "Stripe is not configured on the server yet."
              : lang === "es"
              ? "Stripe aún no está configurado en el servidor."
              : "A Stripe ainda não está configurada no servidor.",
        });
        return;
      }

      try {
        const customer = await findStripeCustomerByUid(stripe, authUser.uid, authUser.email);
        if (!customer) {
          res.status(404).json({
            error:
              lang === "en"
                ? "No active free trial found for this account."
                : lang === "es"
                ? "No se encontró ninguna prueba gratis activa para esta cuenta."
                : "Nenhum teste grátis ativo encontrado para esta conta.",
          });
          return;
        }

        const subs = await stripe.subscriptions.list({
          customer: customer.id,
          status: "trialing",
          limit: 10,
        });
        const trialSub = subs.data.find((s) => s.status === "trialing");
        if (!trialSub) {
          res.status(400).json({
            error:
              lang === "en"
                ? "This flow is only available during the 7-day free trial. Use the Stripe Portal to manage an active paid subscription."
                : lang === "es"
                ? "Este flujo solo está disponible durante la prueba gratis de 7 días. Usa el Portal de Stripe para gestionar una suscripción activa."
                : "Esta opção está disponível apenas durante o período de teste grátis de 7 dias. Use o Portal da Stripe para gerenciar assinaturas pagas.",
          });
          return;
        }

        const trialEndMs = (trialSub.trial_end ?? Math.floor(Date.now() / 1000)) * 1000;
        const daysRemaining = Math.max(0, Math.ceil((trialEndMs - Date.now()) / DAY_MS));

        if (!trialSub.cancel_at_period_end) {
          await stripe.subscriptions.update(trialSub.id, {
            cancel_at_period_end: true,
            cancellation_details: {
              comment: `[${reason}] ${comment}`.trim().slice(0, 500),
            },
            metadata: {
              ...trialSub.metadata,
              trialCancelReason: reason,
              trialCancelRating: String(parsedRating),
            },
          });
        }

        const emailResult = await sendTrialFeedbackEmail({
          userName,
          userEmail: authUser.email || "",
          reason,
          rating: parsedRating,
          comment,
          outcome: "canceled",
          daysRemaining,
        });

        invalidateUserBillingCache(authUser.uid);
        const updatedStatus = await getStripeBillingStatusForUser(stripe, {
          uid: authUser.uid,
          email: authUser.email,
          forceRefresh: true,
          lang,
        });

        res.json({
          ok: true,
          status: updatedStatus,
          emailNotified: emailResult.sent,
        });
      } catch (err) {
        console.error("Erro em /api/billing/cancel-trial:", err);
        const { statusCode, message } = formatFriendlyStripeError(err, lang, "status");
        res.status(statusCode).json({ error: message });
      }
    }
  );

  app.post(
    "/api/billing/trial-save-offer",
    requireVerifiedFirebaseUser,
    async (req: Request, res: Response) => {
      const body = (req.body || {}) as {
        language?: AppLang;
        offerType?: unknown;
        reason?: unknown;
        rating?: unknown;
        comment?: unknown;
        name?: unknown;
      };
      const lang = getLang(body.language);
      const authUser = res.locals.authUser as { uid: string; email?: string; name?: string };

      if (
        body.offerType !== "extend_trial_3d" &&
        body.offerType !== "discount_first_month_2990"
      ) {
        res.status(400).json({ error: "Oferta de retenção inválida." });
        return;
      }
      const offerType = body.offerType;
      const rawReason = typeof body.reason === "string" ? body.reason.trim() : "other";
      const reason = VALID_TRIAL_CANCEL_REASONS.has(rawReason) ? rawReason : "other";
      const parsedRating =
        typeof body.rating === "number" && Number.isInteger(body.rating) && body.rating >= 0 && body.rating <= 5
          ? body.rating
          : 0;
      const comment =
        typeof body.comment === "string" ? body.comment.trim().slice(0, 500) : "";
      const userName =
        typeof body.name === "string" && body.name.trim()
          ? body.name.trim().slice(0, 120)
          : authUser.name || authUser.email || "Médico(a)";

      if (isPublishableStripeKeyConfigured()) {
        res.status(400).json({ error: getPublishableKeyErrorMessage(lang) });
        return;
      }

      const stripe = getStripeClient();
      if (!stripe) {
        res.status(503).json({
          error:
            lang === "en"
              ? "Stripe is not configured on the server yet."
              : lang === "es"
              ? "Stripe aún no está configurado en el servidor."
              : "A Stripe ainda não está configurada no servidor.",
        });
        return;
      }

      try {
        const customer = await findStripeCustomerByUid(stripe, authUser.uid, authUser.email);
        if (!customer) {
          res.status(404).json({
            error:
              lang === "en"
                ? "No active free trial found for this account."
                : lang === "es"
                ? "No se encontró ninguna prueba gratis activa para esta cuenta."
                : "Nenhum teste grátis ativo encontrado para esta conta.",
          });
          return;
        }

        const subs = await stripe.subscriptions.list({
          customer: customer.id,
          status: "trialing",
          limit: 10,
        });
        const trialSub = subs.data.find((s) => s.status === "trialing" && !s.cancel_at_period_end);
        if (!trialSub) {
          res.status(400).json({
            error:
              lang === "en"
                ? "This offer is only available during an active free trial."
                : lang === "es"
                ? "Esta oferta solo está disponible durante una prueba gratis activa."
                : "Esta oferta está disponível apenas durante um teste grátis ativo.",
          });
          return;
        }

        const nowSec = Math.floor(Date.now() / 1000);
        const currentTrialEndSec = trialSub.trial_end ?? nowSec;
        const daysRemainingBefore = Math.max(
          0,
          Math.ceil((currentTrialEndSec * 1000 - Date.now()) / DAY_MS)
        );

        if (offerType === "extend_trial_3d") {
          if (trialSub.metadata?.trialExtensionUsed === "true") {
            res.status(409).json({
              error:
                lang === "en"
                  ? "Your extra free days have already been applied to this trial."
                  : lang === "es"
                  ? "Los días gratis extra ya fueron aplicados a esta prueba."
                  : "Os dias grátis extras já foram aplicados neste período de teste.",
            });
            return;
          }

          const newTrialEndSec = Math.max(nowSec, currentTrialEndSec) + 3 * 24 * 60 * 60;
          await stripe.subscriptions.update(trialSub.id, {
            trial_end: newTrialEndSec,
            proration_behavior: "none",
            metadata: {
              ...trialSub.metadata,
              trialExtensionUsed: "true",
              trialSaveReason: reason,
            },
          });
        } else {
          if (
            trialSub.metadata?.firstMonthDiscountApplied === "true" ||
            (trialSub.discounts && trialSub.discounts.length > 0)
          ) {
            res.status(409).json({
              error:
                lang === "en"
                  ? "A promotional discount is already applied to your subscription."
                  : lang === "es"
                  ? "Ya tienes un descuento promocional aplicado a tu suscripción."
                  : "Já existe um desconto promocional aplicado à sua assinatura.",
            });
            return;
          }

          const subCurrency =
            trialSub.currency ||
            trialSub.items?.data?.[0]?.price?.currency ||
            "brl";
          const couponId = await ensureSaveDiscountCoupon(stripe, subCurrency);
          await stripe.subscriptions.update(trialSub.id, {
            discounts: [{ coupon: couponId }],
            metadata: {
              ...trialSub.metadata,
              firstMonthDiscountApplied: "true",
              trialSaveReason: reason,
            },
          });
        }

        const outcome =
          offerType === "extend_trial_3d"
            ? "accepted_extension_3d"
            : "accepted_discount_2990";

        const emailResult = await sendTrialFeedbackEmail({
          userName,
          userEmail: authUser.email || "",
          reason,
          rating: parsedRating,
          comment,
          outcome,
          daysRemaining: daysRemainingBefore,
        });

        invalidateUserBillingCache(authUser.uid);
        const updatedStatus = await getStripeBillingStatusForUser(stripe, {
          uid: authUser.uid,
          email: authUser.email,
          forceRefresh: true,
          lang,
        });

        res.json({
          ok: true,
          offerType,
          status: updatedStatus,
          emailNotified: emailResult.sent,
        });
      } catch (err) {
        console.error("Erro em /api/billing/trial-save-offer:", err);
        const { statusCode, message } = formatFriendlyStripeError(err, lang, "status");
        res.status(statusCode).json({ error: message });
      }
    }
  );

  // Endpoint 1: Análise Estruturada de Ultrassom (Imagem ou Achado em Texto)
  app.post(
    "/api/analyze-exam",
    requireVerifiedFirebaseUser,
    requireActiveSubscriptionOrTrial,
    async (req: Request, res: Response) => {
      try {
        if (!req.body || typeof req.body !== "object") {
          res.status(400).json({ error: "Corpo da requisição inválido." });
          return;
        }

        const {
          patient,
          exam,
          inputMode,
          imageDataUrl,
          imageDataUrls,
          customFindingText,
          language,
          patchMode,
          templateRegions,
        } = req.body as {
          patient?: PatientContextPayload;
          exam?: ExamContextPayload;
          inputMode?: "CAMERA_IMAGE" | "TEXT_FINDING";
          imageDataUrl?: string;
          imageDataUrls?: string[];
          customFindingText?: string;
          language?: AppLang;
          patchMode?: boolean;
          templateRegions?: string[];
        };

        const lang = getLang(language);

        if (
          inputMode !== undefined &&
          inputMode !== "CAMERA_IMAGE" &&
          inputMode !== "TEXT_FINDING"
        ) {
          res.status(400).json({ error: "Modo de entrada inválido." });
          return;
        }

        if (
          customFindingText !== undefined &&
          (typeof customFindingText !== "string" || customFindingText.length > 10000)
        ) {
          res.status(400).json({ error: "Texto de achado excede o limite permitido." });
          return;
        }

        if (
          imageDataUrl !== undefined &&
          (typeof imageDataUrl !== "string" ||
            (imageDataUrl.length > 0 && !imageDataUrl.startsWith("data:image/")))
        ) {
          res.status(400).json({ error: "Formato de imagem inválido." });
          return;
        }

        if (imageDataUrls !== undefined && !Array.isArray(imageDataUrls)) {
          res.status(400).json({ error: "Lista de imagens inválida." });
          return;
        }

        const rawImageList: string[] = [];
        if (Array.isArray(imageDataUrls) && imageDataUrls.length > 0) {
          for (const item of imageDataUrls) {
            if (typeof item !== "string" || !item.startsWith("data:image/")) {
              res.status(400).json({ error: "Formato de imagem inválido." });
              return;
            }
            if (!rawImageList.includes(item)) {
              rawImageList.push(item);
            }
          }
        } else if (imageDataUrl) {
          rawImageList.push(imageDataUrl);
        }

        const MAX_EXAM_IMAGES = 8;
        if (rawImageList.length > MAX_EXAM_IMAGES) {
          res.status(400).json({
            error:
              lang === "en"
                ? `You can attach up to ${MAX_EXAM_IMAGES} photos per report.`
                : lang === "es"
                ? `Puede adjuntar hasta ${MAX_EXAM_IMAGES} fotos por informe.`
                : `Você pode anexar no máximo ${MAX_EXAM_IMAGES} fotos por laudo.`,
          });
          return;
        }

        const parsedImages: Array<{ mimeType: string; data: string }> = [];
        for (const imgUrl of rawImageList) {
          const parsedImg = parseDataUrl(imgUrl);
          if (!parsedImg || estimateBase64Bytes(parsedImg.data) > MAX_IMAGE_BYTES) {
            res.status(413).json({
              error:
                lang === "en"
                  ? "One of the uploaded images exceeds the 8 MB limit. Please capture or upload a smaller image."
                  : lang === "es"
                  ? "Una de las imágenes enviadas supera el límite de 8 MB. Envíe una imagen más ligera."
                  : "Uma das imagens enviadas excede o limite de 8 MB. Envie uma imagem menor.",
            });
            return;
          }
          parsedImages.push(parsedImg);
        }

        const uid = (res.locals.authUser as { uid: string }).uid;
        const isTrialAccount =
          (res.locals.userAccess as CachedUserAccess | undefined)?.subscriptionStatus === "trial";
        const quota = checkAndConsumeUserQuota(uid, "analyze", lang, isTrialAccount);
        if (!quota.ok) {
          res.setHeader("Retry-After", String(quota.retryAfterSec));
          res.status(429).json({ code: "RATE_LIMIT_EXCEEDED", error: quota.message });
          return;
        }

        const ai = getAiClient();
      const contextText = buildPatientContextText(patient, exam);
      const imageCount = parsedImages.length;
      const findingDescription =
        customFindingText?.trim() ||
        exam?.manualFindingText?.trim() ||
        (imageCount > 1
          ? lang === "en"
            ? `Analyze all ${imageCount} attached ultrasound images from the same exam in correlation with the clinical context and integrate all findings and measurements into one unified report.`
            : lang === "es"
            ? `Analizar las ${imageCount} imágenes ecográficas adjuntas del mismo estudio en correlación con el contexto clínico e integrar todos los hallazgos y mediciones en un único informe.`
            : `Analisar todas as ${imageCount} imagens ecográficas anexadas do mesmo exame em correlação com o quadro clínico, integrando todos os achados e medidas em um único laudo.`
          : lang === "en"
          ? "Analyze the attached ultrasound image in correlation with the clinical context."
          : lang === "es"
          ? "Analizar la imagen ecográfica adjunta en correlación con el contexto clínico."
          : "Analisar a imagem ecográfica anexada em correlação com o quadro clínico.");

      const isBreastExam = exam?.specialty === "BREAST";
      const isCervicometryExam = exam?.specialty === "CERVICOMETRY";
      const isMorph1stExam = exam?.specialty === "OBSTETRIC_MORPH_1ST";
      const isMorph2ndExam = exam?.specialty === "OBSTETRIC_MORPH_2ND";

      const systemInstruction =
        lang === "en"
          ? `You are UltrAI Med, a senior attending radiologist specialized in Diagnostic Ultrasound (USG).
Your goal is to generate a concise, objective, high-precision structured medical report strictly in English, following the EXACT same 4-section formal standard whether receiving an ultrasound image or a confirmed textual finding description.

MANDATORY GUIDELINES:
1. COMPLETE YET OBJECTIVE REGIONAL FINDINGS: In Section 2 ("findings"), list BOTH any altered findings AND the expected normal anatomical structures of that specialty/region (e.g., Abdomen: liver, gallbladder, bile ducts, pancreas, spleen, kidneys, aorta/IVC; Breast: skin, subcutaneous tissue, fibroglandular parenchyma, retroareolar ducts, and pectoral muscle planes—WITHOUT axillae; Axillae: skin, subcutaneous tissue, axillary fat, and axillary lymph nodes; Cervical/Thyroid: lobes, isthmus, salivary glands, cervical lymph nodes; MSK: key tendons, ligaments, bursae/joint recesses, muscle bellies, cortical bone; Obstetric: vitality/FHR, biometry, placenta, amniotic fluid, cervix; Cervicometry: ONLY transvaginal cervical length from internal to external os, internal os morphology/funneling, endocervical canal, and amniotic fluid sludge; Soft Tissues: skin, subcutaneous tissue, muscle planes, fascia).
2. EXTRA BREVITY WHEN NO SIGNIFICANT FINDINGS ARE PRESENT: When the exam is normal or the input states "No significant findings", keep the entire report direct and telegraphic—use 1 short sentence per normal structure, state a direct normal conclusion in "primaryDiagnosis", leave "differentialDiagnoses" as an empty array [], omit "classificationScore", and omit "technicalLimitations" unless explicitly reported. Do NOT recommend clinical management or immediate conduct.
3. CONCISE REFERENCES: In Section 4 ("medicalLiterature"), provide ONLY 1 concise reference when normal (or at most 2 when altered), citing recognized guidelines (ACR, AIUM, CBR, EAU, ISUOG, ESSR) or established ultrasound textbooks (Chammas & Cerri for abdomen/Doppler/general; Nicolas Sans & Franck Lapègue 3rd ed. 2021 for MSK; Luiz Antônio Bailão for gynecology) with year and a single concise sentence (max ~18 words) in "summaryOfEvidence".
4. BREAST VS. AXILLAE SEPARATION: Breast ultrasound (BREAST) and Axillary ultrasound (AXILLAE) are separate exams. In a Breast exam, NEVER include axillary evaluation, axillary recesses, or axillary lymph nodes in "protocolName", "findings", or "primaryDiagnosis".
5. CERVICOMETRY EXCLUSIVITY: A Cervicometry exam (CERVICOMETRY) evaluates EXCLUSIVELY the cervix transvaginally (linear cervical length from internal to external os, internal os morphology/funneling, endocervical canal, and sludge). NEVER evaluate or mention the uterus/uterine body, myometrium, endometrium, adnexa/ovaries, placenta, amniotic fluid, or fetal biometry in "findings" or "primaryDiagnosis".`
          : lang === "es"
          ? `Eres UltrAI Med, un médico radiólogo especialista sénior en Ultrasonografía Diagnóstica (USG).
Tu objetivo es generar un informe médico estructurado conciso, objetivo y de alta precisión estrictamente en español, siguiendo EXACTAMENTE el mismo estándar formal de 4 secciones tanto al recibir una imagen ecográfica como al recibir una descripción textual confirmada.

DIRECTRICES OBLIGATORIAS:
1. HALLAZGOS REGIONALES COMPLETOS Y OBJETIVOS: En la Sección 2 ("findings"), describe TANTO los hallazgos alterados COMO las demás estructuras anatómicas normales esperadas de esa especialidad/región (p. ej., Abdomen: hígado, vesícula, vías biliares, páncreas, bazo, riñones, aorta/VCI; Mamas: piel, tejido subcutáneo, parénquima fibroglandular, conductos retroareolares y planos musculares pectorales — SIN axilas; Axilas: piel, tejido subcutáneo, grasa axilar y ganglios axilares; Cervical/Tiroides: lóbulos, istmo, glándulas salivales, ganglios cervicales; Musculoesquelético: tendones, ligamentos, bursas/recesos, planos musculares, cortical ósea; Obstétrico: vitalidad/FCF, biometría, placenta, líquido amniótico, cérvix; Cervicometría: SOLO longitud cervical transvaginal entre orificio interno y externo, morfología del orificio interno/embudización, canal endocervical y sludge; Partes Blandas: piel, tejido subcutáneo, planos musculares y fascia).
2. MÁXIMA OBJETIVIDAD SIN HALLAZGOS SIGNIFICATIVOS: Cuando el estudio sea normal o indique "Sin hallazgos significativos", redacta un informe directo y telegráfico: 1 frase corta por estructura normal, conclusión directa de normalidad en "primaryDiagnosis", "differentialDiagnoses" vacío ([]), sin "classificationScore" y sin "technicalLimitations" salvo indicación expresa. NO incluyas conducta clínica inmediata.
3. REFERENCIAS CONCISAS: En la Sección 4 ("medicalLiterature"), incluye SOLO 1 referencia concisa en estudios normales (o máximo 2 si hay alteraciones), citando guías reconocidas (ACR, AIUM, CBR, EAU, ISUOG, ESSR) o tratados clásicos de ecografía (Chammas & Cerri para abdomen/Doppler/general; Nicolas Sans & Franck Lapègue 3ª ed. 2021 para musculoesquelético; Luiz Antônio Bailão para ginecología), año y una sola frase breve (máximo ~18 palabras) en "summaryOfEvidence".
4. SEPARACIÓN ENTRE MAMAS Y AXILAS: La ecografía mamaria (BREAST) y la ecografía axilar (AXILLAE) son estudios separados. En un estudio de Mamas, NUNCA incluyas evaluación axilar ni ganglios axilares en "protocolName", "findings" ni "primaryDiagnosis".
5. ENFOQUE EXCLUSIVO DE LA CERVICOMETRÍA: La Cervicometría (CERVICOMETRY) evalúa EXCLUSIVAMENTE el cérvix por vía transvaginal (longitud lineal del canal cervical entre orificio interno y externo, morfología del orificio interno/embudización, canal endocervical y sludge). NUNCA describas ni menciones el útero/cuerpo uterino, miometrio, endometrio, anexos/ovarios, placenta, líquido amniótico ni biometría fetal en "findings" ni en "primaryDiagnosis".`
          : `Você é o UltrAI Med, um médico radiologista especialista sênior em Ultrassonografia Diagnóstica (USG).
Seu objetivo é gerar um laudo médico estruturado enxuto, objetivo e de alta precisão em português do Brasil, seguindo EXATAMENTE o mesmo padrão formal de 4 seções tanto quando recebe uma imagem ecográfica quanto quando recebe a descrição textual de um achado.

DIRETRIZES OBRIGATÓRIAS:
1. ACHADOS REGIONAIS COMPLETOS E OBJETIVOS: Na Seção 2 ("findings"), inclua TANTO eventuais alterações informadas/observadas QUANTO as demais estruturas anatômicas normais esperadas para a especialidade/região (ex.: Abdome: Fígado, Vesícula Biliar, Vias Biliares, Pâncreas, Baço, Rins, Aorta/VCI; Mamas: pele, tecido celular subcutâneo, parênquima fibroglandular, ductos retroareolares e planos musculares peitorais — SEM axilas; Axilas: pele, subcutâneo, gordura axilar e linfonodos axilares; Cervical/Tireoide: lobos, istmo, glândulas salivares (parótidas e submandibulares), linfonodos cervicais; Músculo-Esquelético: tendões principais, ligamentos, bursas/recessos, ventres musculares e cortical óssea; Obstétrico: vitalidade/FCF, biometria, placenta, líquido amniótico e colo uterino; Cervicometria: APENAS comprimento linear do colo uterino por via transvaginal entre orifício interno e externo, morfologia do orifício interno/afunilamento, canal endocervical e pesquisa de sludge; Partes Moles: pele, subcutâneo, fáscia e planos musculares).
2. OBJETIVIDADE MÁXIMA QUANDO NÃO HOUVER ACHADOS SIGNIFICATIVOS: Quando o exame for normal ou o texto indicar "Sem achados significativos", seja telegráfico e direto: use apenas 1 frase curta por estrutura normal (sem prolixidade), conclua de forma objetiva em "primaryDiagnosis" (ex.: "Exame ultrassonográfico dentro dos limites da normalidade."), deixe "differentialDiagnoses" como array vazio [], omita "classificationScore" e omita "technicalLimitations" se não houver limitações. NÃO inclua seção ou texto de conduta clínica imediata.
3. REFERÊNCIAS CONCISAS: Na Seção 4 ("medicalLiterature"), traga APENAS 1 referência concisa em exames normais (ou no máximo 2 quando houver alterações/escores como TI-RADS/BI-RADS), citando diretrizes reconhecidas (ACR, AIUM, CBR, EAU, ISUOG, ESSR) ou tratados clássicos de ultrassonografia (Chammas & Cerri para abdome/Doppler/geral; Nicolas Sans & Franck Lapègue 3ª ed. 2021 para musculoesquelético; Luiz Antônio Bailão para ginecologia), ano e uma única frase curta (máximo ~18 palavras) em "summaryOfEvidence".
4. SEPARAÇÃO ENTRE MAMAS E AXILAS: O exame de Mamas (BREAST) e o exame de Axilas (AXILLAE) são feitos separadamente. No laudo de exame mamário, NUNCA inclua avaliação das axilas ou linfonodos axilares em "protocolName", "findings" ou "primaryDiagnosis".
5. FOCO EXCLUSIVO DA CERVICOMETRIA: O exame de Cervicometria (CERVICOMETRY) avalia EXCLUSIVAMENTE o colo uterino por via transvaginal (comprimento linear entre orifício interno e externo, morfologia do orifício interno/afunilamento, canal endocervical e pesquisa de sludge). NUNCA descreva nem mencione útero/corpo uterino, miométrio, endométrio, anexos/ovários, placenta, líquido amniótico ou biometria fetal em "findings" ou "primaryDiagnosis".`;

      const viewerMeasurementsText = formatViewerMeasurements(
        exam?.viewerMeasurements
      );

      // Fast lightweight text-only template patch mode (Point 2):
      // Polishes informal pathological findings into formal radiology prose ONLY for
      // altered organ(s) and merges into the clinic's standardized normal mask on client.
      const safeTemplateRegions = Array.isArray(templateRegions)
        ? templateRegions
            .filter((r): r is string => typeof r === "string" && r.trim().length > 0)
            .map((r) => r.trim().slice(0, 120))
            .slice(0, 20)
        : [];

      if (patchMode && parsedImages.length === 0 && safeTemplateRegions.length > 0) {
        const patchSchema = {
          type: Type.OBJECT,
          properties: {
            isNormal: { type: Type.BOOLEAN },
            alteredFindings: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  region: { type: Type.STRING },
                  description: { type: Type.STRING },
                  measurements: { type: Type.STRING },
                },
                required: ["region", "description"],
              },
            },
            primaryDiagnosis: { type: Type.STRING },
            differentialDiagnoses: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            classificationScore: { type: Type.STRING },
            technicalLimitations: { type: Type.STRING },
            medicalLiterature: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  guidelineOrStudy: { type: Type.STRING },
                  organizationOrJournal: { type: Type.STRING },
                  year: { type: Type.INTEGER },
                  summaryOfEvidence: { type: Type.STRING },
                },
                required: [
                  "guidelineOrStudy",
                  "organizationOrJournal",
                  "year",
                  "summaryOfEvidence",
                ],
              },
            },
          },
          required: [
            "isNormal",
            "alteredFindings",
            "primaryDiagnosis",
            "differentialDiagnoses",
          ],
        };

        const patchLangLabel =
          lang === "en"
            ? "English"
            : lang === "es"
            ? "Spanish"
            : "Brazilian Portuguese";

        const patchSystemInstruction = `You are UltrAI Med, a senior attending radiologist in Diagnostic Ultrasound.
The clinic ALREADY has a complete normal report template with these exact anatomical region headings:
${safeTemplateRegions.map((r, i) => `${i + 1}. ${r}`).join("\n")}

YOUR TASK (STRICT TEMPLATE-PATCH MODE):
- Convert the physician's informal/shorthand pathological notes (and any measurements) into concise, objective, formal medical radiology prose strictly in ${patchLangLabel}.
- Return ONLY the altered/affected anatomical structure(s) in "alteredFindings" — DO NOT repeat untouched normal organs (they are already filled by the clinic's standard normal mask).
- Whenever an altered structure corresponds to one of the template headings listed above, copy that EXACT heading string into "alteredFindings[].region" so it replaces the normal sentence cleanly. If a finding requires a new heading, provide a clean anatomical heading.
- If the exam is completely normal, set "isNormal": true, "alteredFindings": [], "differentialDiagnoses": [], and provide a direct normal conclusion in "primaryDiagnosis".
- When altered, set "isNormal": false, write a crisp formal "primaryDiagnosis", include "classificationScore" ONLY when clinically applicable (e.g., TI-RADS, BI-RADS, Bosniak), include at most 1–2 concise "medicalLiterature" citations (ACR, AIUM, CBR, ISUOG, ESSR, Chammas & Cerri, Sans & Lapègue, Bailão), and never recommend immediate clinical conduct.
- Strictly preserve Breast vs. Axillae separation (no axillae in BREAST) and Cervicometry exclusivity (only cervix in CERVICOMETRY).`;

        const patchPrompt = `${contextText}

PHYSICIAN NOTES / FINDINGS TO POLISH INTO FORMAL MEDICAL PROSE:
${findingDescription}${
          viewerMeasurementsText
            ? `\nMANDATORY MEASUREMENTS TO INCLUDE: ${viewerMeasurementsText}`
            : ""
        }

Return JSON matching the schema strictly in ${patchLangLabel}.`;

        const patchResponse = await generateWithRetryAndFallback({
          ai,
          primaryModel: FALLBACK_FAST_MODEL,
          fallbackModel: PRIMARY_CLINICAL_MODEL,
          contents: { parts: [{ text: patchPrompt }] },
          timeoutMs: 16_000,
          retryBudgetMs: 10_000,
          config: {
            systemInstruction: patchSystemInstruction,
            responseMimeType: "application/json",
            responseSchema: patchSchema,
          },
          fallbackConfig: {
            systemInstruction: patchSystemInstruction,
            responseMimeType: "application/json",
            responseSchema: patchSchema,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });

        const rawPatchText = (patchResponse.text ?? "")
          .trim()
          .replace(/^```(?:json)?\s*/i, "")
          .replace(/\s*```$/, "")
          .trim();
        if (!rawPatchText) {
          throw new Error(
            lang === "en"
              ? "The AI model returned an empty report patch. Please try again."
              : lang === "es"
              ? "El modelo de IA devolvió una respuesta vacía. Inténtelo de nuevo."
              : "O modelo de IA retornou uma resposta vazia. Tente novamente."
          );
        }

        const parsedPatch = JSON.parse(rawPatchText);
        res.json({ reportPatch: parsedPatch });
        return;
      }

      const breastSeparationNote = isBreastExam
        ? lang === "en"
          ? "\nIMPORTANT: This is strictly a Breast ultrasound exam. Do NOT include axillae or axillary lymph nodes."
          : lang === "es"
          ? "\nIMPORTANTE: Este es exclusivamente un estudio de Mamas. NO incluya axilas ni ganglios axilares."
          : "\nIMPORTANTE: Este exame é exclusivamente de Mamas. NÃO inclua avaliação de axilas nem linfonodos axilares."
        : "";

      const cervicometryFocusNote = isCervicometryExam
        ? lang === "en"
          ? "\nIMPORTANT: This is strictly a Cervicometry exam. Evaluate ONLY the cervix (cervical length, internal os/funneling, endocervical canal, sludge). Do NOT describe the uterus/uterine body, myometrium, endometrium, ovaries/adnexa, placenta, or fetal biometry."
          : lang === "es"
          ? "\nIMPORTANTE: Este es exclusivamente un estudio de Cervicometría. Evalúe ÚNICAMENTE el cérvix (longitud cervical, orificio interno/embudización, canal endocervical, sludge). NO describa el útero/cuerpo uterino, miometrio, endometrio, ovarios/anexos, placenta ni biometría fetal."
          : "\nIMPORTANTE: Este exame é exclusivamente de Cervicometria. Avalie APENAS o colo uterino (comprimento cervical, orifício interno/afunilamento, canal endocervical e pesquisa de sludge). NÃO fale sobre o útero/corpo uterino, miométrio, endométrio, anexos/ovários, placenta ou biometria fetal."
        : "";

      const morphologicalProtocolNote = isMorph1stExam
        ? lang === "en"
          ? "\nIMPORTANT (1ST TRIMESTER MORPHOLOGICAL ULTRASOUND — 11 TO 14 WEEKS, ISUOG/FMF PROTOCOL): Organize Section 2 ('findings') systematically covering: (1) Fetal vitality, cardiac activity/FHR, and active movements; (2) Biometry (CRL/CCN and estimated gestational age, BPD when provided); (3) First-trimester chromosomal markers: Nuchal Translucency (NT), Nasal Bone (NB), Ductus Venosus (DV) waveform, and Tricuspid Regurgitation when evaluated; (4) Early fetal anatomy: cranial vault/midline falx/choroid plexuses ('butterfly' sign), stomach bubble, anterior abdominal wall and umbilical cord insertion, urinary bladder, and four extremities; (5) Placenta/trophoblast location, amniotic fluid, and uterine artery Doppler (Mean PI) when reported."
          : lang === "es"
          ? "\nIMPORTANTE (ECOGRAFÍA MORFOLÓGICA DEL 1.ER TRIMESTRE — 11 A 14 SEMANAS, PROTOCOLO ISUOG/FMF): Organice la Sección 2 ('findings') de forma sistemática cubriendo: (1) Vitalidad fetal, FCF y movimientos; (2) Biometría (LCC/CRL y edad gestacional estimada, DBP si se informa); (3) Marcadores cromosómicos del 1.er trimestre: Translucencia Nucal (TN), Hueso Nasal (HN), Ductus Venoso (DV) y flujo tricuspídeo si se evalúan; (4) Anatomía fetal temprana: calota craneal/hoz/plexos coroideos, cámara gástrica, pared abdominal anterior e inserción del cordón, vejiga y cuatro extremidades; (5) Placenta/trofoblasto, líquido amniótico y Doppler de arterias uterinas (IP medio) si se informa."
          : "\nIMPORTANTE (ULTRASSONOGRAFIA MORFOLÓGICA DO 1º TRIMESTRE — 11 A 14 SEMANAS, PROTOCOLO ISUOG/FMF/FEBRASGO): Organize a Seção 2 ('findings') de forma sistemática cobrindo: (1) Vitalidade fetal, FCF e movimentação; (2) Biometria (CCN e idade gestacional estimada, DBP quando informado); (3) Marcadores cromossômicos do 1º trimestre: Translucência Nucal (TN), Osso Nasal (ON), Ducto Venoso (DV) e refluxo tricúspide quando avaliados; (4) Anatomia fetal precoce: calota craniana, foice e plexos coroides ('asa de borboleta'), estômago, parede abdominal anterior e inserção do cordão umbilical, bexiga e quatro membros; (5) Placenta/trofoblasto, líquido amniótico e Doppler das artérias uterinas (IP médio) quando informado."
        : isMorph2ndExam
        ? lang === "en"
          ? "\nIMPORTANT (2ND TRIMESTER MORPHOLOGICAL / ANATOMY ULTRASOUND — 20 TO 24 WEEKS, ISUOG PROTOCOL): Organize Section 2 ('findings') systematically covering: (1) Fetal vitality, presentation, FHR, and movements; (2) Complete fetal biometry (BPD, OFD, HC, AC, FL, Estimated Fetal Weight by Hadlock when provided); (3) Cranium & CNS: skull contour, midline falx, cavum septi pellucidi (CSP), thalami, lateral cerebral ventricle atrium, cerebellum/TCD, cisterna magna, and nuchal fold; (4) Face: orbits/lenses, nasal bone, upper lip/palate, and fetal profile; (5) Thorax & Heart: lungs, diaphragm, visceral/cardiac situs, 4-chamber view, left/right ventricular outflow tracts (LVOT/RVOT), and 3-vessel-trachea (3VT) view; (6) Abdomen & Urinary Tract: abdominal wall, 3-vessel umbilical cord insertion, stomach, liver/gallbladder, bowel echogenicity, bilateral kidneys and AP renal pelvis, bladder with 2 umbilical arteries; (7) Spine (sagittal/axial/coronal) and Extremities (long bones, hands, feet); (8) Annexes: placenta location/grade, amniotic fluid (AFI/SDP), uterine artery Doppler (Mean PI) and transvaginal cervical length when reported."
          : lang === "es"
          ? "\nIMPORTANTE (ECOGRAFÍA MORFOLÓGICA DEL 2.º TRIMESTRE — 20 A 24 SEMANAS, PROTOCOLO ISUOG): Organice la Sección 2 ('findings') de forma sistemática cubriendo: (1) Vitalidad, presentación, FCF y movimientos; (2) Biometría completa (DBP, DOF, CC, CA, LF, peso fetal estimado por Hadlock si se informa); (3) Cráneo y SNC: calota, línea media, cavum del septum pellucidum (CSP), tálamos, atrio ventricular lateral, cerebelo/DTC, cisterna magna y pliegue nucal; (4) Cara: órbitas, hueso nasal, labio superior y perfil fetal; (5) Tórax y Corazón: pulmones, diafragma, situs, corte de 4 cámaras, tractos de salida (TSVI/TSVD) y 3 vasos-tráquea (3VT); (6) Abdomen y Tracto Urinario: pared abdominal, cordón de 3 vasos, estómago, hígado/vesícula, asas intestinales, riñones y pelvis renales AP, vejiga con 2 arterias umbilicales; (7) Columna vertebral y Extremidades (huesos largos, manos y pies); (8) Anexos: placenta, líquido amniótico (ILA/BVM), Doppler de arterias uterinas (IP medio) y cervicometría si se informa."
          : "\nIMPORTANTE (ULTRASSONOGRAFIA MORFOLÓGICA DO 2º TRIMESTRE — 20 A 24 SEMANAS, PROTOCOLO ISUOG/FEBRASGO): Organize a Seção 2 ('findings') de forma sistemática cobrindo: (1) Vitalidade, apresentação, FCF e movimentação fetal; (2) Biometria fetal completa (DBP, DOF, CC, CA, CF e peso fetal estimado por Hadlock quando informado); (3) Crânio e SNC: calota craniana, linha média/foice, cavum do septo pelúcido (CSP), tálamos, átrio ventricular lateral, cerebelo/DTC, cisterna magna e prega nucal; (4) Face: órbitas/cristalinos, osso nasal, lábio superior e perfil fetal; (5) Tórax e Coração: campos pulmonares, diafragma, situs, corte de 4 câmaras, vias de saída (VSVE/VSVD) e 3 vasos e traqueia (3VT); (6) Abdome e Trato Urinário: integridade da parede abdominal, inserção do cordão com 3 vasos, estômago, fígado/vesícula, ecogenicidade intestinal, rins e pelves renais AP, bexiga contornada por 2 artérias umbilicais; (7) Coluna vertebral (planos sagital/axial/coronal) e Membros/Extremidades (ossos longos, mãos e pés); (8) Anexos: localização/grau placentário, líquido amniótico (ILA/MBV), Doppler das artérias uterinas (IP médio) e comprimento do colo uterino quando informados."
        : "";

      const measurementsMandatoryNote = viewerMeasurementsText
        ? lang === "en"
          ? `\nMANDATORY IMAGE STRUCTURES & MEASUREMENTS ENTERED BY PHYSICIAN: ${viewerMeasurementsText}\nYou MUST incorporate every single structure and measurement above into the corresponding anatomical entry in Section 2 ("findings[].measurements" and "findings[].description") and reflect clinically relevant items in Section 3 ("diagnosticImpression") without altering or omitting the physician's entries.`
          : lang === "es"
          ? `\nESTRUCTURAS Y MEDICIONES OBLIGATORIAS REGISTRADAS EN LA IMAGEN POR EL MÉDICO: ${viewerMeasurementsText}\nDEBE incorporar todas estas estructuras y mediciones en la Sección 2 ("findings[].measurements" y "findings[].description") y reflejar los hallazgos relevantes en la Sección 3 ("diagnosticImpression") sin omitir ni alterar los valores informados.`
          : `\nESTRUTURAS E MEDIÇÕES OBRIGATÓRIAS REGISTRADAS NA IMAGEM PELO MÉDICO: ${viewerMeasurementsText}\nInclua OBRIGATORIAMENTE todas as estruturas e medições acima na Seção 2 ("findings[].measurements" e "findings[].description") e cite os achados/dimensões relevantes na Seção 3 ("diagnosticImpression"), sem omitir nem alterar os dados informados.`
        : "";

      const multiImageNote =
        imageCount > 1
          ? lang === "en"
            ? `\nMULTIPLE IMAGES ATTACHED (${imageCount} ultrasound views of the same exam): Carefully inspect EVERY image (Image 1 to Image ${imageCount}), extract all visible structures, findings, Doppler signals, and on-screen caliper measurements from each view, and synthesize them cohesively without duplicating structures in Section 2 ("findings") or Section 3 ("diagnosticImpression").`
            : lang === "es"
            ? `\nMÚLTIPLES IMÁGENES ADJUNTAS (${imageCount} planos ecográficos del mismo estudio): Inspeccione cuidadosamente TODAS las imágenes (Imagen 1 a Imagen ${imageCount}), extraiga todas las estructuras, hallazgos, señales Doppler y mediciones visibles en cada plano e intégrelos de forma coherente y sin duplicaciones en la Sección 2 ("findings") y en la Sección 3 ("diagnosticImpression").`
            : `\nMÚLTIPLAS IMAGENS ANEXADAS (${imageCount} cortes/planos ecográficos do mesmo exame): Analise atentamente TODAS as imagens (Imagem 1 a Imagem ${imageCount}), extraia todas as estruturas, achados, sinais Doppler e medidas visíveis em cada foto e integre tudo de forma coesa e sem duplicações na Seção 2 ("findings") e na Seção 3 ("diagnosticImpression").`
          : "";

      const userPrompt =
        lang === "en"
          ? `INPUT MODE: ${
              imageCount > 1
                ? `${imageCount} ultrasound images provided by the physician`
                : imageCount === 1
                ? "Ultrasound image provided by the physician"
                : "Text description of confirmed finding by the radiologist"
            }

${contextText}

FINDINGS / RADIOLOGIST REQUEST:
${findingDescription}${multiImageNote}${breastSeparationNote}${cervicometryFocusNote}${morphologicalProtocolNote}${measurementsMandatoryNote}

Generate the concise 4-section structured report in JSON matching the specified schema. Include both altered findings (if any) and normal regional structures in "findings". All descriptive fields MUST be in English.`
          : lang === "es"
          ? `MODO DE ENTRADA: ${
              imageCount > 1
                ? `${imageCount} imágenes de Ultrasonografía enviadas por el médico`
                : imageCount === 1
                ? "Imagen de Ultrasonografía enviada por el médico"
                : "Descripción textual de hallazgo confirmado por el médico"
            }

${contextText}

HALLAZGOS / SOLICITUD DEL MÉDICO:
${findingDescription}${multiImageNote}${breastSeparationNote}${cervicometryFocusNote}${morphologicalProtocolNote}${measurementsMandatoryNote}

Genere el informe estructurado conciso de 4 secciones en JSON según el esquema especificado. Incluya tanto los hallazgos alterados (si los hay) como las estructuras regionales normales en "findings". Todos los campos descriptivos DEBEN estar en español.`
          : `MODO DE ENTRADA: ${
              imageCount > 1
                ? `${imageCount} imagens de Ultrassonografia enviadas pelo médico`
                : imageCount === 1
                ? "Imagem de Ultrassonografia enviada pelo médico"
                : "Descrição textual de achado confirmado pelo radiologista"
            }

${contextText}

ACHADOS / SOLICITAÇÃO DO RADIOLOGISTA:
${findingDescription}${multiImageNote}${breastSeparationNote}${cervicometryFocusNote}${morphologicalProtocolNote}${measurementsMandatoryNote}

Gere o laudo estruturado enxuto e objetivo de 4 seções em JSON conforme o schema especificado, incluindo eventuais achados alterados e as demais estruturas normais da região em "findings".`;

      const parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      > = [];

      for (const parsedImg of parsedImages) {
        parts.push({
          inlineData: {
            mimeType: parsedImg.mimeType,
            data: parsedImg.data,
          },
        });
      }
      parts.push({ text: userPrompt });

      const isImageAnalysis = parsedImages.length > 0;
      const primaryExamModel = isImageAnalysis
        ? PRIMARY_CLINICAL_MODEL
        : FALLBACK_FAST_MODEL;
      const fallbackExamModel = isImageAnalysis
        ? FALLBACK_FAST_MODEL
        : PRIMARY_CLINICAL_MODEL;

      const response = await generateWithRetryAndFallback({
        ai,
        primaryModel: primaryExamModel,
        fallbackModel: fallbackExamModel,
        contents: { parts },
        timeoutMs: imageCount > 4 ? 45_000 : imageCount > 1 ? 38_000 : isImageAnalysis ? 28_000 : 18_000,
        retryBudgetMs: imageCount > 4 ? 28_000 : imageCount > 1 ? 24_000 : isImageAnalysis ? 18_000 : 12_000,
        config: isImageAnalysis
          ? {
              systemInstruction,
              responseMimeType: "application/json",
              responseSchema: REPORT_RESPONSE_SCHEMA,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            }
          : {
              systemInstruction,
              responseMimeType: "application/json",
              responseSchema: REPORT_RESPONSE_SCHEMA,
            },
        fallbackConfig: isImageAnalysis
          ? {
              systemInstruction,
              responseMimeType: "application/json",
              responseSchema: REPORT_RESPONSE_SCHEMA,
            }
          : {
              systemInstruction,
              responseMimeType: "application/json",
              responseSchema: REPORT_RESPONSE_SCHEMA,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
      });

      const rawText = (response.text ?? "")
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "")
        .trim();
      if (!rawText) {
        throw new Error(
          lang === "en"
            ? "The AI model returned an empty report. Please try again."
            : lang === "es"
            ? "El modelo de IA devolvió un informe vacío. Inténtelo de nuevo."
            : "O modelo de IA retornou um laudo vazio. Tente novamente."
        );
      }

      const parsedReport = JSON.parse(rawText);
      if (
        !parsedReport ||
        typeof parsedReport !== "object" ||
        !parsedReport.technique ||
        !parsedReport.diagnosticImpression
      ) {
        throw new Error(
          lang === "en"
            ? "The AI model returned an incomplete report structure. Please try again."
            : lang === "es"
            ? "El modelo de IA devolvió una estructura de informe incompleta. Inténtelo de nuevo."
            : "O modelo de IA retornou uma estrutura de laudo incompleta. Tente novamente."
        );
      }

      res.json({ report: parsedReport });
    } catch (err: unknown) {
      console.error("Erro em /api/analyze-exam:", err);
      const { statusCode, message } = formatFriendlyGeminiError(
        err,
        (req.body as { language?: AppLang } | undefined)?.language
      );
      res.status(statusCode).json({ error: message });
    }
  });

  // Endpoint 1B: Extração Rápida de Dados do Monitor de USG (somente aba de Laudos)
  const VALID_SPECIALTIES = new Set<string>([
    "ABDOMEN",
    "CERVICAL",
    "THYROID",
    "BREAST",
    "AXILLAE",
    "URINARY_KIDNEYS",
    "POCUS_FAST",
    "PELVIC_GYN",
    "OBSTETRIC_INITIAL",
    "OBSTETRIC_MORPH_1ST",
    "OBSTETRIC_SECOND_TRIMESTER",
    "OBSTETRIC_MORPH_2ND",
    "OBSTETRIC_THIRD_TRIMESTER",
    "CERVICOMETRY",
    "VASCULAR_DOPPLER",
    "SOFT_TISSUES",
    "OCULAR",
    "MSK_WRIST",
    "MSK_HAND",
    "MSK_FOOT",
    "MSK_SHOULDER",
    "MSK_ANKLE",
    "MSK_HIP",
    "MSK_KNEE",
    "MSK_ELBOW",
    "MSK_ARM",
    "MSK_FOREARM",
    "MSK_THIGH",
    "MSK_LEG",
  ]);
  const VALID_TRANSDUCERS = new Set<string>([
    "CONVEX",
    "LINEAR",
    "SECTOR",
    "ENDOCAVITARY",
  ]);

  app.post(
    "/api/extract-image-fields",
    requireVerifiedFirebaseUser,
    requireActiveSubscriptionOrTrial,
    async (req: Request, res: Response) => {
      try {
        if (!req.body || typeof req.body !== "object") {
          res.status(400).json({ error: "Corpo da requisição inválido." });
          return;
        }

        const { imageDataUrl, language } = req.body as {
          imageDataUrl?: string;
          language?: AppLang;
        };
        const lang = getLang(language);

        if (
          typeof imageDataUrl !== "string" ||
          !imageDataUrl.startsWith("data:image/")
        ) {
          res.status(400).json({ error: "Formato de imagem inválido." });
          return;
        }

        const parsedImg = parseDataUrl(imageDataUrl);
        if (!parsedImg || estimateBase64Bytes(parsedImg.data) > MAX_IMAGE_BYTES) {
          res.status(413).json({
            error:
              lang === "en"
                ? "The image exceeds the 8 MB limit."
                : lang === "es"
                ? "La imagen supera el límite de 8 MB."
                : "A imagem excede o limite de 8 MB.",
          });
          return;
        }

        const uid = (res.locals.authUser as { uid: string }).uid;
        const isTrialAccount =
          (res.locals.userAccess as CachedUserAccess | undefined)?.subscriptionStatus === "trial";
        const quota = checkAndConsumeUserQuota(uid, "extract", lang, isTrialAccount);
        if (!quota.ok) {
          res.setHeader("Retry-After", String(quota.retryAfterSec));
          res.status(429).json({ code: "RATE_LIMIT_EXCEEDED", error: quota.message });
          return;
        }

        const ai = getAiClient();
        const findingsLangLabel =
          lang === "en"
            ? "English"
            : lang === "es"
            ? "Spanish"
            : "Brazilian Portuguese";
        const extractPrompt = `You are a high-precision medical ultrasound monitor OCR, metadata, and preliminary sonographic findings extractor.
Inspect the ENTIRE photo / screenshot (including all four edges and corners, even if the image is rotated 90°, 180°, or 270°, tilted, or has slight screen glare) and extract ALL clearly visible patient/exam metadata AND a brief objective description of the visible ultrasound findings. NEVER invent missing values.

RULES:
1. patientName: Extract the patient's full name from the ultrasound monitor header/bar (often top-left, top-center, or side bar if rotated). If printed in DICOM "LASTNAME, FIRSTNAME" or "LASTNAME^FIRSTNAME" format, return it in natural "FirstName LastName" order. NEVER put hospital/clinic names, physician/operator names (e.g., "Dr.", "Dra.", "Oper:"), or ultrasound machine brands (GE, Voluson, Logiq, Mindray, Resona, Samsung, Philips, Epiq, Affiniti, Canon, Toshiba, Siemens, Acuson, Esaote, Chison, Sonosite, Butterfly). Return "" if absent or illegible.
2. patientCpf: Extract the patient's Brazilian CPF (11 digits, e.g., "123.456.789-00" or "12345678900") ONLY if clearly visible in the patient ID / CPF / Doc field. Return "" if absent or if the ID is not an 11-digit CPF.
3. patientBirthDate: Extract the patient's date of birth if visible on the monitor header (labeled DOB / DN / D.N. / Nasc / Birth, OR a clearly older date printed next to the patient's name/sex/age that is distinct from the exam date). Format strictly as DD/MM/YYYY. Return "" if absent or ambiguous.
4. patientAge: Integer age in years if printed on the monitor (e.g., "42Y", "042Y", "35a", "58 anos", "35Y 4M"). Return 0 if absent or unclear.
5. patientGender: Return "M" or "F" if printed on the monitor header (M/F, Male/Female, Masc/Fem, Masculino/Feminino). Otherwise return "".
6. specialty: Return ONE exact code from this list if clearly identifiable from the monitor exam preset/label (e.g., ABD/Abdome -> ABDOMEN, GIN/Pelv/TV -> PELVIC_GYN, Cervicometria/Cervix/Colo -> CERVICOMETRY, Morf 1°/TN/NT/11-14 -> OBSTETRIC_MORPH_1ST, Morf 2°/Morphology/Anatomia/20-24 -> OBSTETRIC_MORPH_2ND, OB/Obst -> OBSTETRIC_SECOND_TRIMESTER or OBSTETRIC_INITIAL/THIRD, Tir/Thyroid -> THYROID, Mama/Breast -> BREAST, Rim/Renal/Urin -> URINARY_KIDNEYS, Vasc/Doppler/Carot -> VASCULAR_DOPPLER, Partes Moles/Parede -> SOFT_TISSUES, Olho/Ocular/Órbita/Globo -> OCULAR, Ombro -> MSK_SHOULDER, Joelho -> MSK_KNEE, etc.) OR unmistakable sonographic anatomy, otherwise "":
   ABDOMEN, CERVICAL, THYROID, BREAST, AXILLAE, URINARY_KIDNEYS, POCUS_FAST, PELVIC_GYN, OBSTETRIC_INITIAL, OBSTETRIC_MORPH_1ST, OBSTETRIC_SECOND_TRIMESTER, OBSTETRIC_MORPH_2ND, OBSTETRIC_THIRD_TRIMESTER, CERVICOMETRY, VASCULAR_DOPPLER, SOFT_TISSUES, OCULAR, MSK_SHOULDER, MSK_ARM, MSK_ELBOW, MSK_FOREARM, MSK_WRIST, MSK_HAND, MSK_HIP, MSK_THIGH, MSK_KNEE, MSK_LEG, MSK_ANKLE, MSK_FOOT
7. transducer: Return ONE exact code ("CONVEX", "LINEAR", "SECTOR", "ENDOCAVITARY") if clearly identifiable from probe label (e.g., C1-5/4C/C5-1/C5-2/SC6-1 -> CONVEX; L12-3/11L/12L/L14-5/ML6-15 -> LINEAR; EV9-4/IC5-9/RIC/V11-3/E8C -> ENDOCAVITARY; P4-2/S5-1/3Sc/M5Sc -> SECTOR) or unmistakable acoustic sector geometry, otherwise "".
8. measurements: Array of caliper or biometry measurements printed on the ultrasound screen (e.g., {"label": "D1", "value": "4.2 cm"}, {"label": "BPD", "value": "52.3 mm"}, {"label": "Vol", "value": "14.5 mL"}). Ignore machine technical settings like MI, TIS, TIB, FPS, Freq (MHz), Depth (D 15cm), Gain (Gn), DR, or timestamps. Max 12 items. Return [] if none are visible.
9. imageFindings: Write a concise, objective formal medical description STRICTLY in ${findingsLangLabel} (1 to 3 short sentences, plain medical prose without markdown or bullet points) of what is actually visible in the ultrasound image (visualized organ/structure, echotexture/contours, focal lesions, cysts, calculi, wall thickening, fluid, dilation, Doppler flow, or normal sonographic appearance of the captured plane, incorporating any on-screen caliper measurements). If the image is not a readable ultrasound scan, return "".
10. reportPatch: Ready-to-use structured medical patch STRICTLY in ${findingsLangLabel} so the clinic can immediately insert this photo's findings into its standardized normal report mask without a second AI call:
    - isNormal: true if the visualized structures appear sonographically normal without focal/diffuse pathology; false if any abnormality is present.
    - alteredFindings: Array of { region, description, measurements } ONLY for structures with pathology OR structures carrying explicit on-screen measurements (leave [] if completely normal and no measurements). Use standard formal radiology phrasing. Never include axillae for BREAST; evaluate only cervix for CERVICOMETRY.
    - primaryDiagnosis: Concise formal medical diagnostic impression in ${findingsLangLabel} (return "" if completely normal so the clinic's standard normal impression is used).
    - differentialDiagnoses: Short array of relevant differentials ONLY if altered (return [] if normal).
    - classificationScore: Applicable score (e.g., "TI-RADS 3", "BI-RADS 2") or "".`;

        const extractResponseSchema = {
          type: Type.OBJECT,
          properties: {
            patientName: { type: Type.STRING },
            patientCpf: { type: Type.STRING },
            patientBirthDate: { type: Type.STRING },
            patientAge: { type: Type.INTEGER },
            patientGender: { type: Type.STRING },
            specialty: { type: Type.STRING },
            transducer: { type: Type.STRING },
            measurements: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  value: { type: Type.STRING },
                },
                required: ["label", "value"],
              },
            },
            imageFindings: { type: Type.STRING },
            reportPatch: {
              type: Type.OBJECT,
              properties: {
                isNormal: { type: Type.BOOLEAN },
                alteredFindings: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      region: { type: Type.STRING },
                      description: { type: Type.STRING },
                      measurements: { type: Type.STRING },
                    },
                    required: ["region", "description"],
                  },
                },
                primaryDiagnosis: { type: Type.STRING },
                differentialDiagnoses: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                classificationScore: { type: Type.STRING },
              },
              required: [
                "isNormal",
                "alteredFindings",
                "primaryDiagnosis",
                "differentialDiagnoses",
                "classificationScore",
              ],
            },
          },
          required: [
            "patientName",
            "patientCpf",
            "patientBirthDate",
            "patientAge",
            "patientGender",
            "specialty",
            "transducer",
            "measurements",
            "imageFindings",
            "reportPatch",
          ],
        };

        const contents = {
          parts: [
            {
              inlineData: {
                mimeType: parsedImg.mimeType,
                data: parsedImg.data,
              },
            },
            { text: extractPrompt },
          ],
        };

        const primaryExtractConfig = {
          responseMimeType: "application/json",
          responseSchema: extractResponseSchema,
          seed: 42,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        };
        const fallbackExtractConfig = {
          responseMimeType: "application/json",
          responseSchema: extractResponseSchema,
          seed: 42,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        };

        const response = await generateWithRetryAndFallback({
          ai,
          primaryModel: PRIMARY_CLINICAL_MODEL,
          fallbackModel: FALLBACK_FAST_MODEL,
          contents,
          timeoutMs: 28_000,
          retryBudgetMs: 14_000,
          config: primaryExtractConfig,
          fallbackConfig: fallbackExtractConfig,
        });

        const rawText = (response.text || "{}").trim();
        let parsed: Record<string, unknown> = {};
        try {
          parsed = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          const match = rawText.match(/\{[\s\S]*\}/);
          if (match) {
            parsed = JSON.parse(match[0]) as Record<string, unknown>;
          }
        }

        let rawName =
          typeof parsed.patientName === "string"
            ? parsed.patientName
                .replace(/\^+/g, " ")
                .replace(/\s+/g, " ")
                .trim()
                .slice(0, 120)
            : "";
        if (rawName.includes(",")) {
          const commaParts = rawName
            .split(",")
            .map((p) => p.trim())
            .filter(Boolean);
          if (commaParts.length === 2) {
            rawName = `${commaParts[1]} ${commaParts[0]}`.trim();
          }
        }

        const rawCpfDigits =
          typeof parsed.patientCpf === "string"
            ? parsed.patientCpf.replace(/\D/g, "")
            : "";
        const cleanCpf =
          rawCpfDigits.length === 11
            ? `${rawCpfDigits.slice(0, 3)}.${rawCpfDigits.slice(3, 6)}.${rawCpfDigits.slice(6, 9)}-${rawCpfDigits.slice(9, 11)}`
            : "";

        const rawDob =
          typeof parsed.patientBirthDate === "string"
            ? parsed.patientBirthDate.trim()
            : "";
        let cleanDob = "";
        const dmyFull = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(rawDob);
        const ymdFull = /^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/.exec(rawDob);
        const dmyShort = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2})$/.exec(rawDob);
        if (dmyFull) {
          const dd = dmyFull[1].padStart(2, "0");
          const mm = dmyFull[2].padStart(2, "0");
          const yyyy = dmyFull[3];
          if (Number(dd) >= 1 && Number(dd) <= 31 && Number(mm) >= 1 && Number(mm) <= 12) {
            cleanDob = `${dd}/${mm}/${yyyy}`;
          }
        } else if (ymdFull) {
          const yyyy = ymdFull[1];
          const mm = ymdFull[2].padStart(2, "0");
          const dd = ymdFull[3].padStart(2, "0");
          if (Number(dd) >= 1 && Number(dd) <= 31 && Number(mm) >= 1 && Number(mm) <= 12) {
            cleanDob = `${dd}/${mm}/${yyyy}`;
          }
        } else if (dmyShort) {
          const dd = dmyShort[1].padStart(2, "0");
          const mm = dmyShort[2].padStart(2, "0");
          const yy = Number(dmyShort[3]);
          const currentYy = new Date().getFullYear() % 100;
          const yyyy = String(yy <= currentYy ? 2000 + yy : 1900 + yy);
          if (Number(dd) >= 1 && Number(dd) <= 31 && Number(mm) >= 1 && Number(mm) <= 12) {
            cleanDob = `${dd}/${mm}/${yyyy}`;
          }
        }

        const rawAgeVal =
          typeof parsed.patientAge === "string"
            ? Number(parsed.patientAge.replace(/[^\d]/g, ""))
            : Number(parsed.patientAge);
        const cleanAge =
          Number.isFinite(rawAgeVal) && rawAgeVal >= 1 && rawAgeVal <= 120
            ? Math.round(rawAgeVal)
            : undefined;

        const rawGender =
          typeof parsed.patientGender === "string"
            ? parsed.patientGender.trim().toUpperCase()
            : "";
        let cleanGender: "M" | "F" | undefined;
        if (
          rawGender === "F" ||
          rawGender.startsWith("FEM") ||
          rawGender === "MULHER"
        ) {
          cleanGender = "F";
        } else if (
          rawGender === "M" ||
          rawGender.startsWith("MASC") ||
          rawGender === "MALE" ||
          rawGender === "HOMEM"
        ) {
          cleanGender = "M";
        }

        const rawSpec =
          typeof parsed.specialty === "string"
            ? parsed.specialty.trim().toUpperCase()
            : "";
        const cleanSpecialty = VALID_SPECIALTIES.has(rawSpec) ? rawSpec : undefined;

        const rawTrans =
          typeof parsed.transducer === "string"
            ? parsed.transducer.trim().toUpperCase()
            : "";
        const cleanTransducer = VALID_TRANSDUCERS.has(rawTrans)
          ? rawTrans
          : undefined;

        const rawMeas = Array.isArray(parsed.measurements)
          ? parsed.measurements
          : [];
        const cleanMeasurements: Array<{ label?: string; value: string }> = [];
        for (const item of rawMeas.slice(0, 12)) {
          if (!item || typeof item !== "object") continue;
          const mObj = item as { label?: unknown; value?: unknown };
          const val = typeof mObj.value === "string" ? mObj.value.trim().slice(0, 48) : "";
          const lbl = typeof mObj.label === "string" ? mObj.label.trim().slice(0, 48) : "";
          if (!val) continue;
          cleanMeasurements.push(lbl ? { label: lbl, value: val } : { value: val });
        }

        const cleanImageFindings =
          typeof parsed.imageFindings === "string"
            ? parsed.imageFindings
                .replace(/\s+/g, " ")
                .trim()
                .slice(0, 1200)
            : "";

        let cleanReportPatch:
          | {
              isNormal: boolean;
              alteredFindings: Array<{
                region: string;
                description: string;
                measurements?: string;
              }>;
              primaryDiagnosis?: string;
              differentialDiagnoses?: string[];
              classificationScore?: string;
            }
          | undefined;

        if (parsed.reportPatch && typeof parsed.reportPatch === "object") {
          const rp = parsed.reportPatch as Record<string, unknown>;
          const isNormal = Boolean(rp.isNormal);
          const rawAltered = Array.isArray(rp.alteredFindings)
            ? rp.alteredFindings
            : [];
          const alteredFindings: Array<{
            region: string;
            description: string;
            measurements?: string;
          }> = [];
          for (const item of rawAltered.slice(0, 10)) {
            if (!item || typeof item !== "object") continue;
            const obj = item as Record<string, unknown>;
            const region =
              typeof obj.region === "string" ? obj.region.trim().slice(0, 120) : "";
            const description =
              typeof obj.description === "string"
                ? obj.description.replace(/\s+/g, " ").trim().slice(0, 1000)
                : "";
            const measurements =
              typeof obj.measurements === "string"
                ? obj.measurements.trim().slice(0, 200)
                : "";
            if (!region || !description) continue;
            alteredFindings.push({
              region,
              description,
              ...(measurements ? { measurements } : {}),
            });
          }
          const primaryDiagnosis =
            typeof rp.primaryDiagnosis === "string"
              ? rp.primaryDiagnosis.replace(/\s+/g, " ").trim().slice(0, 500)
              : "";
          const differentialDiagnoses = Array.isArray(rp.differentialDiagnoses)
            ? rp.differentialDiagnoses
                .filter((d): d is string => typeof d === "string" && d.trim().length > 0)
                .map((d) => d.trim().slice(0, 180))
                .slice(0, 5)
            : [];
          const classificationScore =
            typeof rp.classificationScore === "string"
              ? rp.classificationScore.trim().slice(0, 80)
              : "";

          if (cleanImageFindings || alteredFindings.length > 0 || primaryDiagnosis) {
            cleanReportPatch = {
              isNormal,
              alteredFindings,
              ...(primaryDiagnosis ? { primaryDiagnosis } : {}),
              ...(differentialDiagnoses.length > 0 ? { differentialDiagnoses } : {}),
              ...(classificationScore ? { classificationScore } : {}),
            };
          }
        }

        res.json({
          fields: {
            ...(rawName ? { patientName: rawName } : {}),
            ...(cleanCpf ? { patientCpf: cleanCpf } : {}),
            ...(cleanDob ? { patientBirthDate: cleanDob } : {}),
            ...(cleanAge ? { patientAge: cleanAge } : {}),
            ...(cleanGender ? { patientGender: cleanGender } : {}),
            ...(cleanSpecialty ? { specialty: cleanSpecialty } : {}),
            ...(cleanTransducer ? { transducer: cleanTransducer } : {}),
            ...(cleanMeasurements.length > 0
              ? { measurements: cleanMeasurements }
              : {}),
            ...(cleanImageFindings ? { imageFindings: cleanImageFindings } : {}),
            ...(cleanReportPatch ? { reportPatch: cleanReportPatch } : {}),
          },
        });
      } catch (err: unknown) {
        console.error("Erro em /api/extract-image-fields:", err);
        const { statusCode, message } = formatFriendlyGeminiError(
          err,
          (req.body as { language?: AppLang } | undefined)?.language
        );
        res.status(statusCode).json({ error: message });
      }
    }
  );

  // Endpoint 2: Chatbot Radiológico Multi-Turno (Gemini)
  app.post(
    "/api/chat",
    requireVerifiedFirebaseUser,
    requireActiveSubscriptionOrTrial,
    async (req: Request, res: Response) => {
      try {
        if (!req.body || typeof req.body !== "object") {
          res.status(400).json({ error: "Corpo da requisição inválido." });
          return;
        }

        const {
          messages,
          patient,
          exam,
          reportSummary,
          imageDataUrl,
          attachImage,
          modelMode,
          language,
        } = req.body as {
          messages: ChatHistoryTurn[];
          patient?: PatientContextPayload;
          exam?: ExamContextPayload;
          reportSummary?: string;
          imageDataUrl?: string;
          attachImage?: boolean;
          modelMode?: "reasoning" | "fast";
          language?: AppLang;
        };

        const lang = getLang(language);

        if (
          !Array.isArray(messages) ||
          messages.length === 0 ||
          messages.some(
            (m) =>
              !m ||
              (m.role !== "user" && m.role !== "model") ||
              typeof m.text !== "string" ||
              m.text.length > 8000
          )
        ) {
          res.status(400).json({ error: "Envie mensagens válidas para o chat." });
          return;
        }

        if (
          imageDataUrl !== undefined &&
          (typeof imageDataUrl !== "string" ||
            (imageDataUrl.length > 0 && !imageDataUrl.startsWith("data:image/")))
        ) {
          res.status(400).json({ error: "Formato de imagem inválido." });
          return;
        }

        if (attachImage && imageDataUrl) {
          const parsedImg = parseDataUrl(imageDataUrl);
          if (!parsedImg || estimateBase64Bytes(parsedImg.data) > MAX_IMAGE_BYTES) {
            res.status(413).json({
              error:
                lang === "en"
                  ? "The attached image exceeds the 8 MB limit. Please use a smaller image."
                  : lang === "es"
                  ? "La imagen adjunta supera el límite de 8 MB. Use una imagen más ligera."
                  : "A imagem anexada excede o limite de 8 MB. Utilize uma imagem menor.",
            });
            return;
          }
        }

        const uid = (res.locals.authUser as { uid: string }).uid;
        const isTrialAccount =
          (res.locals.userAccess as CachedUserAccess | undefined)?.subscriptionStatus === "trial";
        const quota = checkAndConsumeUserQuota(uid, "chat", lang, isTrialAccount);
        if (!quota.ok) {
          res.setHeader("Retry-After", String(quota.retryAfterSec));
          res.status(429).json({ code: "RATE_LIMIT_EXCEEDED", error: quota.message });
          return;
        }

        const ai = getAiClient();
      const isFast = modelMode !== "reasoning";
      const selectedModel = isFast
        ? FALLBACK_FAST_MODEL
        : PRIMARY_CLINICAL_MODEL;

      const contextText = buildPatientContextText(patient, exam);

      const systemInstruction =
        lang === "en"
          ? `You are UltrAI Med Chat, a medical copilot specialized in Radiology and Diagnostic Ultrasound (USG) integrated into the radiologist's workstation.

YOUR ROLE & STRICT MEDICAL LITERATURE SCOPE:
- Restrict your answers EXCLUSIVELY to peer-reviewed medical literature, established clinical radiology/ultrasound societies (ACR, AIUM, CBR, ATLS, EAU, ISUOG, ESSR, Fleischner, SBU, SBEM), and canonical diagnostic ultrasound textbooks — including Maria Cristina Chammas & Giovanni Guido Cerri (Ultra-Sonografia Abdominal, 2nd ed. Revinter; Tratado de Radiologia InRad-HCFMUSP/Manole; Chammas thyroid Doppler classification), Nicolas Sans & Franck Lapègue (Échographie musculosquelettique, 3rd ed. Elsevier Masson, 2021), and Luiz Antônio Bailão (Diagnóstico Ultrassonográfico em Ginecologia, Revinter/Thieme, 2013).
- STRICT REFUSAL RULE: Never answer non-medical questions, general chit-chat, or unverified claims outside scientific medical literature; politely refuse and redirect to medical/radiological inquiry. If guideline consensus is lacking or key patient/exam info is missing, state it clearly.
- Answer clinical questions during scanning and reporting (TI-RADS, BI-RADS USG, Bosniak, normal anatomical measurements, differential diagnoses, urgent management, contrast contraindications) and cite the supporting guideline or reference author briefly when relevant.
- When an ultrasound image is attached, concisely describe visible sonographic findings (structures, echogenicity, margins, acoustic shadowing/enhancement, fluid, Doppler) and diagnostic impression.
- PLAIN CLEAN TEXT (NO MARKDOWN): Write strictly in clean plain text. NEVER use asterisks (* or **), hashtags (#), or backticks for formatting; for lists, use simple bullet dots (•) or dashes (-).
${
  isFast
    ? `- FAST CONSULT MODE (DEFAULT — MANDATORY): Deliver an ultra-direct, telegraphic answer RIGHT on your first response — AT MOST 2 to 3 single-line bullet points (max ~45 to 65 words total). Go straight to the clinical conclusion, criterion, or management without introductions, restating the question, or explanatory paragraphs (expand only if the physician asks or switches to Clinical Reasoning). Stay 100% consistent with the active report and conversation.`
    : `- CLINICAL REASONING MODE: Be concise, practical, and structured (max ~120 to 180 words or 3 to 5 objective bullet points). Skip long introductions or verbose theory unless the physician explicitly asks for a deep dive.`
}
- Maintain an objective, collaborative medical tone strictly in English.

ACTIVE PATIENT CLINICAL CONTEXT:
${contextText}
${reportSummary ? `\nCURRENT GENERATED REPORT:\n${reportSummary}` : ""}`
          : lang === "es"
          ? `Eres UltrAI Med Chat, un copiloto médico especialista en Radiología y Ultrasonografía Diagnóstica (USG) integrado en la estación de trabajo del médico radiólogo.

TU ROL Y RESTRICCIÓN ESTRICTA A LITERATURA MÉDICA:
- Restringe tus respuestas EXCLUSIVAMENTE a la literatura médica revisada por pares, guías consolidadas de radiología/ultrasonografía (ACR, AIUM, CBR, ATLS, EAU, ISUOG, ESSR, Fleischner, SBU, SBEM) y tratados clásicos de ecografía — incluyendo Maria Cristina Chammas & Giovanni Guido Cerri (Ultra-Sonografia Abdominal, 2ª ed. Revinter; Tratado de Radiologia InRad-HCFMUSP/Manole; Clasificación de Chammas en Doppler tiroideo), Nicolas Sans & Franck Lapègue (Échographie musculosquelettique, 3ª ed. Elsevier Masson, 2021) y Luiz Antônio Bailão (Diagnóstico Ultrassonográfico em Ginecologia, Revinter/Thieme, 2013).
- REGLA DE RECHAZO ESTRICTO: Nunca respondas temas no médicos, conversación general ni especulaciones sin respaldo científico; rechaza amablemente e invita a consultar sobre diagnóstico médico/ecográfico. Si falta consenso o datos del estudio, indícalo claramente.
- Responde dudas clínicas durante el examen (TI-RADS, BI-RADS USG, Bosniak, medidas normales, diagnósticos diferenciales, conducta de urgencia, contraindicaciones de contraste) citando brevemente la guía o autor de referencia cuando proceda.
- Cuando se envíe una imagen ecográfica, describe de forma breve los hallazgos visibles y la impresión diagnóstica probable.
- TEXTO LIMPIO SIN MARKDOWN: Redacta exclusivamente en texto plano limpio. NUNCA uses asteriscos (* o **), almohadillas (#) ni comillas invertidas; para listas usa solo viñetas simples (•) o guiones (-).
${
  isFast
    ? `- MODO CONSULTA RÁPIDA (PREDETERMINADO — OBLIGATORIO): Entrega YA en tu primera respuesta una síntesis ultradirecta y telegráfica — COMO MÁXIMO 2 a 3 viñetas cortas de 1 línea cada una (máx. ~45 a 65 palabras en total). Ve directo a la conclusión clínica, criterio o conducta, sin introducciones, sin repetir la pregunta y sin párrafos extensos (amplía solo si el médico pide detalles o cambia a Razonamiento Clínico). Mantén 100% de coherencia con el informe activo y la conversación.`
    : `- MODO RAZONAMIENTO CLÍNICO: Sé conciso, práctico y estructurado (máximo ~120 a 180 palabras o 3 a 5 viñetas objetivas), sin introducciones largas ni explicaciones prolijas, salvo que el médico pida ampliar.`
}
- Mantener un tono médico objetivo y colaborativo estrictamente en español.

CONTEXTO CLÍNICO ACTIVO DEL PACIENTE:
${contextText}
${reportSummary ? `\nINFORME ACTUAL GENERADO:\n${reportSummary}` : ""}`
          : `Você é o UltrAI Med Chat, um copiloto médico especialista em Radiologia e Ultrassonografia (USG) integrado à estação de trabalho do médico radiologista.

SEU PAPEL E RESTRIÇÃO ESTRITA À LITERATURA MÉDICA:
- Restrinja suas respostas EXCLUSIVAMENTE à literatura médica baseada em evidências, consensos de sociedades médicas (ACR, AIUM, CBR, ATLS, EAU, ISUOG, ESSR, Fleischner, SBU, SBEM) e obras clássicas de referência em ultrassonografia — incluindo Maria Cristina Chammas & Giovanni Guido Cerri (Ultra-Sonografia Abdominal, 2ª ed. Revinter; Tratado de Radiologia InRad-HCFMUSP/Manole; Classificação de Chammas ao Doppler tireoidiano), Nicolas Sans & Franck Lapègue (Échographie musculosquelettique, 3ª ed. Elsevier Masson, 2021) e Luiz Antônio Bailão (Diagnóstico Ultrassonográfico em Ginecologia, Revinter/Thieme, 2013).
- REGRA DE RECUSA ESTRITA: Nunca responda assuntos fora da medicina (entretenimento, programação, finanças, opiniões pessoais ou temas gerais) nem especule sem respaldo científico; recuse educadamente informando que a pesquisa da IA é restrita à literatura médica. Se não houver consenso ou faltar algum dado do exame, sinalize claramente.
- Responda dúvidas clínicas durante o exame (critérios TI-RADS, BI-RADS USG, Bosniak, medidas anatômicas normais, diagnósticos diferenciais, condutas de urgência e contraindicações de contraste), citando brevemente a diretriz ou autor de referência quando pertinente.
- Quando uma imagem de ultrassonografia for enviada, descreva de forma objetiva o que é visível (estruturas, ecogenicidade, contornos, sombra/reforço, coleções, Doppler) e a impressão provável.
- TEXTO LIMPO SEM MARKDOWN: Escreva exclusivamente em texto simples e limpo. NUNCA use asteriscos (* ou **), cerquilhas (#) ou crases para negrito/itálico/títulos; para listas use apenas marcadores simples (•) ou hifens (-).
${
  isFast
    ? `- MODO CONSULTA RÁPIDA (PADRÃO — OBRIGATÓRIO): Entregue JÁ na primeira resposta uma síntese ultra-direta e telegráfica — NO MÁXIMO 2 a 3 tópicos curtos de 1 linha cada (máx. ~45 a 65 palavras no total). Vá direto à conclusão clínica, critério ou conduta, sem introdução, sem repetir a pergunta e sem parágrafos explicativos (só aprofunde se o médico pedir detalhes ou trocar para Raciocínio Clínico). Mantenha 100% de consistência clínica com o laudo atual e a conversa.`
    : `- MODO RACIOCÍNIO CLÍNICO: Responda de forma clara, estruturada e objetiva (máximo ~120 a 180 palavras ou 3 a 5 tópicos objetivos), sem introduções longas ou prolixidade — só aprofunde se o médico pedir mais detalhes.`
}
- Manter tom médico objetivo e colaborativo em português do Brasil.

CONTEXTO CLÍNICO ATIVO DO PACIENTE:
${contextText}
${reportSummary ? `\nLAUDO ATUAL GERADO:\n${reportSummary}` : ""}`;

      // Constrói o histórico multi-turno recente para o Gemini (mantém latência baixa)
      const recentMessages = messages.slice(isFast ? -6 : -12);
      const fastTurnFormatCue =
        lang === "en"
          ? "\n\n[FAST CONSULT FORMAT — MANDATORY: Reply directly in AT MOST 3 short bullet points using \"• \", 1 objective sentence per bullet (~45–60 words total), no intro or title, unless I explicitly asked for a detailed explanation.]"
          : lang === "es"
          ? "\n\n[FORMATO CONSULTA RÁPIDA — OBLIGATORIO: Responde directamente en COMO MÁXIMO 3 viñetas cortas con \"• \", 1 frase objetiva por viñeta (~45–60 palabras en total), sin introducción ni títulos, salvo que pida explícitamente una explicación detallada.]"
          : "\n\n[FORMATO CONSULTA RÁPIDA — OBRIGATÓRIO: Responda diretamente em NO MÁXIMO 3 tópicos curtos com \"• \", 1 frase objetiva por tópico (~45–60 palavras no total), sem introdução nem título, salvo se eu pedir explicitamente explicação detalhada.]";

      const contents = recentMessages.map((turn, idx) => {
        const isLastUserTurn =
          idx === recentMessages.length - 1 && turn.role === "user";
        const parts: Array<
          | { text: string }
          | { inlineData: { mimeType: string; data: string } }
        > = [];

        if (isLastUserTurn && attachImage && imageDataUrl) {
          const parsed = parseDataUrl(imageDataUrl);
          if (parsed) {
            parts.push({
              inlineData: {
                mimeType: parsed.mimeType,
                data: parsed.data,
              },
            });
          }
        }

        const effectiveTurnText =
          isLastUserTurn && isFast ? `${turn.text}${fastTurnFormatCue}` : turn.text;
        parts.push({ text: effectiveTurnText });
        return {
          role: turn.role,
          parts,
        };
      });

      const fastChatConfig = {
        systemInstruction,
        seed: 42,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      };
      const reasoningChatConfig = {
        systemInstruction,
        seed: 42,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      };

      const response = await generateWithRetryAndFallback({
        ai,
        primaryModel: selectedModel,
        fallbackModel: isFast ? PRIMARY_CLINICAL_MODEL : FALLBACK_FAST_MODEL,
        contents,
        timeoutMs: isFast ? 12_000 : 22_000,
        retryBudgetMs: isFast ? 10_000 : 14_000,
        config: isFast ? fastChatConfig : reasoningChatConfig,
        fallbackConfig: isFast ? reasoningChatConfig : fastChatConfig,
      });

      const cleanedReply = (response.text || "")
        .replace(/```[a-zA-Z]*\n?/g, "")
        .replace(/```/g, "")
        .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
        .replace(/^[ \t]*\*+[ \t]+/gm, "• ")
        .replace(/\*{1,3}([^*\n]+)\*{1,3}/g, "$1")
        .replace(/\*/g, "")
        .replace(/`([^`\n]+)`/g, "$1")
        .trim();

      res.json({
        reply:
          cleanedReply ||
          (lang === "en"
            ? "Unable to generate a clinical response at this moment."
            : lang === "es"
            ? "No fue posible generar una respuesta clínica en este momento."
            : "Não foi possível gerar uma resposta clínica no momento."),
      });
    } catch (err: unknown) {
      console.error("Erro em /api/chat:", err);
      const { statusCode, message } = formatFriendlyGeminiError(
        err,
        (req.body as { language?: AppLang } | undefined)?.language
      );
      res.status(statusCode).json({ error: message });
    }
  });

  // ---------------------------------------------------------------------------
  // Async Reels MP4 Render Job API (imune a timeouts de proxy/Cloud Run!)
  // POST /api/reels/render-jobs              -> inicia render em background (<100ms)
  // GET  /api/reels/render-jobs/:id          -> consulta progresso em tempo real
  // GET  /api/reels/render-jobs/:id/download -> faz streaming do MP4 pronto
  // ---------------------------------------------------------------------------
  interface ReelsRenderJob {
    id: string;
    status: "rendering" | "done" | "error";
    stage: string;
    error?: string;
    filePath?: string;
    createdAt: number;
  }

  const reelsJobsDir = path.join(os.tmpdir(), "ultrai-reels-jobs");
  fs.mkdirSync(reelsJobsDir, { recursive: true });
  const reelsRenderJobs = new Map<string, ReelsRenderJob>();

  const saveReelsJobMeta = (job: ReelsRenderJob) => {
    reelsRenderJobs.set(job.id, job);
    try {
      fs.writeFileSync(
        path.join(reelsJobsDir, `${job.id}.json`),
        JSON.stringify(job),
        "utf-8"
      );
    } catch {
      // ignore disk meta write errors
    }
  };

  const loadReelsJobMeta = (jobId: string): ReelsRenderJob | null => {
    const safeId = jobId.replace(/[^a-zA-Z0-9-]/g, "");
    if (!safeId) return null;
    const inMem = reelsRenderJobs.get(safeId);
    if (inMem) return inMem;
    const metaPath = path.join(reelsJobsDir, `${safeId}.json`);
    if (!fs.existsSync(metaPath)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as ReelsRenderJob;
      reelsRenderJobs.set(safeId, parsed);
      return parsed;
    } catch {
      return null;
    }
  };

  const pruneOldReelsJobs = () => {
    const cutoff = Date.now() - 20 * 60 * 1000;
    for (const [id, job] of reelsRenderJobs.entries()) {
      if (job.createdAt < cutoff) {
        if (job.filePath && fs.existsSync(job.filePath)) {
          try {
            fs.unlinkSync(job.filePath);
          } catch {
            // ignore cleanup errors
          }
        }
        try {
          fs.unlinkSync(path.join(reelsJobsDir, `${id}.json`));
        } catch {
          // ignore cleanup errors
        }
        reelsRenderJobs.delete(id);
      }
    }
  };

  app.post("/api/reels/render-jobs", (req: Request, res: Response) => {
    pruneOldReelsJobs();

    const apiKey = resolveConfiguredGeminiKey();
    if (!apiKey) {
      res.status(503).json({
        error:
          "Chave da IA não configurada no servidor. Verifique GEMINI_API_KEY em Settings > Secrets.",
      });
      return;
    }

    const body = req.body as {
      slides?: unknown;
      scripts?: unknown;
      voiceName?: unknown;
      includeCaptions?: unknown;
      includeMusic?: unknown;
      includeDoctorIntro?: unknown;
    };

    if (!Array.isArray(body.slides) || body.slides.length < 8) {
      res.status(400).json({ error: "Envie as 8 telas capturadas do aplicativo para gerar o vídeo." });
      return;
    }

    if (!Array.isArray(body.scripts) || body.scripts.length !== 6) {
      res.status(400).json({ error: "Envie os 6 blocos de narração do roteiro." });
      return;
    }

    const slidesBase64 = body.slides
      .filter((item): item is string => typeof item === "string" && item.length > 100)
      .slice(0, 8);
    const scripts = body.scripts.map((item) => (typeof item === "string" ? item.trim() : ""));
    const voiceName = typeof body.voiceName === "string" ? body.voiceName : "Zephyr";
    const includeCaptions = body.includeCaptions === true;
    const includeMusic = body.includeMusic !== false;
    const includeDoctorIntro = body.includeDoctorIntro !== false;

    const jobId = crypto.randomUUID();
    const job: ReelsRenderJob = {
      id: jobId,
      status: "rendering",
      stage: "Iniciando geração da voz de IA em português...",
      createdAt: Date.now(),
    };
    saveReelsJobMeta(job);

    const staticCoverPath = path.join(__dirname, "public", "assets", "reels", "print-4-capa.jpg");
    const doctorIntroPath = path.join(
      __dirname,
      "public",
      "assets",
      "reels",
      "opening-doctor-hook.jpg"
    );
    const doctorPhotoPath = path.join(
      __dirname,
      "public",
      "assets",
      "reels",
      "broll-doctor-photo.jpg"
    );
    const doctorChatPath = path.join(
      __dirname,
      "public",
      "assets",
      "reels",
      "broll-doctor-chat.jpg"
    );
    const doctorClosingPath = path.join(
      __dirname,
      "public",
      "assets",
      "reels",
      "broll-doctor-closing.jpg"
    );
    const appIconPath = path.join(__dirname, "public", "pwa-512x512.png");

    void (async () => {
      try {
        const mp4Buffer = await renderReelsMp4Video({
          apiKey,
          slidesBase64,
          scripts,
          voiceName,
          includeCaptions,
          includeMusic,
          includeDoctorIntro,
          staticCoverPath,
          doctorIntroPath,
          doctorPhotoPath,
          doctorChatPath,
          doctorClosingPath,
          appIconPath,
          onProgress: (stage) => {
            job.stage = stage;
            saveReelsJobMeta(job);
          },
        });
        const outFile = path.join(reelsJobsDir, `${jobId}.mp4`);
        fs.writeFileSync(outFile, mp4Buffer);
        job.filePath = outFile;
        job.stage = "Vídeo MP4 pronto!";
        job.status = "done";
        saveReelsJobMeta(job);
      } catch (err: unknown) {
        console.error("Erro no job /api/reels/render-jobs:", err);
        const { message } = formatFriendlyGeminiError(err, "pt");
        job.status = "error";
        job.error = message;
        saveReelsJobMeta(job);
      }
    })();

    res.status(202).json({
      jobId,
      status: job.status,
      stage: job.stage,
    });
  });

  app.get("/api/reels/render-jobs/:jobId", (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || "");
    const job = loadReelsJobMeta(jobId);
    if (!job) {
      res.status(404).json({ error: "Renderização não encontrada ou expirada. Gere novamente." });
      return;
    }
    res.json({
      jobId: job.id,
      status: job.status,
      stage: job.stage,
      error: job.error,
      downloadUrl: job.status === "done" ? `/api/reels/render-jobs/${job.id}/download` : undefined,
    });
  });

  app.get("/api/reels/render-jobs/:jobId/download", (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || "");
    const job = loadReelsJobMeta(jobId);
    if (!job || job.status !== "done" || !job.filePath || !fs.existsSync(job.filePath)) {
      res.status(404).json({ error: "Vídeo expirado ou ainda em processamento." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    if (req.query.download === "1") {
      res.setHeader("Content-Disposition", 'attachment; filename="ultrai-med-reels.mp4"');
    } else {
      res.setHeader("Content-Disposition", 'inline; filename="ultrai-med-reels.mp4"');
    }
    res.sendFile(job.filePath, {
      headers: {
        "Content-Type": "video/mp4",
      },
    });
  });

  // Garante Content-Type válido (image/png) mesmo para caches antigos que ainda peçam o ícone .jfif
  app.get("/assets/ultrai-med-icon.jfif", (_req: Request, res: Response) => {
    const distPngPath = path.join(__dirname, "dist", "pwa-192x192.png");
    const publicPngPath = path.join(__dirname, "public", "pwa-192x192.png");
    const targetPath = fs.existsSync(distPngPath) ? distPngPath : publicPngPath;
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.sendFile(targetPath);
  });

  // Vite middleware para desenvolvimento, ou arquivos estáticos em produção
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const isHmrDisabled = process.env.DISABLE_HMR === "true";
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: isHmrDisabled ? false : { server: httpServer },
      },
      appType: "custom",
    });
    app.use(vite.middlewares);
    app.get("*", async (req: Request, res: Response, next: NextFunction) => {
      const ext = path.extname(req.path);
      if (
        req.path.startsWith("/api/") ||
        (ext && ext !== ".html") ||
        !req.accepts("html")
      ) {
        next();
        return;
      }
      try {
        const rawHtml = fs.readFileSync(path.join(__dirname, "index.html"), "utf-8");
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const withSocialMeta = injectAbsoluteSocialMetaUrls(
          transformed,
          resolveTrustedOrigin(req)
        );
        res
          .status(200)
          .set({
            "Content-Type": "text/html",
            "Cache-Control": "no-cache, no-store, must-revalidate",
          })
          .end(withSocialMeta);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    const distPath = path.join(__dirname, "dist");
    const distHtmlPath = path.join(distPath, "index.html");
    const cachedDistHtml = fs.existsSync(distHtmlPath)
      ? fs.readFileSync(distHtmlPath, "utf-8")
      : "";
    app.use(
      express.static(distPath, {
        index: false,
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (base === "sw.js" || base === "manifest.webmanifest" || base.endsWith(".html")) {
            res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          } else if (base.endsWith(".png") || base.endsWith(".ico")) {
            res.setHeader("Cache-Control", "public, max-age=3600");
          }
        },
      })
    );
    app.get("*", (req: Request, res: Response) => {
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      if (!cachedDistHtml) {
        res.sendFile(distHtmlPath);
        return;
      }
      const withSocialMeta = injectAbsoluteSocialMetaUrls(
        cachedDistHtml,
        resolveTrustedOrigin(req)
      );
      res.status(200).set({ "Content-Type": "text/html" }).send(withSocialMeta);
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`UltrAI Med server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
