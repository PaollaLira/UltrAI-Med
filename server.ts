import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import { createServer as createHttpServer } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";
import { getApps, getApp, initializeApp as initializeAdminApp } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import Stripe from "stripe";
import firebaseConfig from "./firebase-applet-config.json" with { type: "json" };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

type AppLang = "pt" | "en" | "es";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB max decoded image size
const ANALYZE_PER_MINUTE_LIMIT = 8;
const ANALYZE_DAILY_LIMIT = 80;
const EXTRACT_PER_MINUTE_LIMIT = 15;
const EXTRACT_DAILY_LIMIT = 120;
const CHAT_PER_MINUTE_LIMIT = 15;
const CHAT_DAILY_LIMIT = 180;
const PROFILE_CACHE_TTL_MS = 60_000;
const STRIPE_STATUS_CACHE_TTL_MS = 60_000;
const TRIAL_PERIOD_DAYS = 3;

type BillingPhase = "trial" | "month1_activation" | "recurring_monthly" | "none";
type BillingRegion = "br" | "latam" | "us" | "eu";
type BillingCurrency = "brl" | "usd" | "eur";

interface RegionPricingConfig {
  region: BillingRegion;
  currency: BillingCurrency;
  month1Amount: number;
  monthlyAmount: number;
  lookupMonth1: string;
  lookupMonthly: string;
  month1ProductName: string;
  month1ProductDescription: string;
  monthlyProductName: string;
  monthlyProductDescription: string;
  month1PriceNickname: string;
  monthlyPriceNickname: string;
}

const REGION_PRICING_CONFIG: Record<BillingRegion, RegionPricingConfig> = {
  br: {
    region: "br",
    currency: "brl",
    month1Amount: 3990,
    monthlyAmount: 990,
    lookupMonth1: "ultrai_med_month1_3990_brl",
    lookupMonthly: "ultrai_med_monthly_990_brl",
    month1ProductName: "UltrAI Med (1º mês R$ 39,90 • depois R$ 9,90/mês)",
    month1ProductDescription:
      "Obs.: os R$ 39,90 referem-se apenas ao 1º mês após os 3 dias grátis. A partir do 2º mês, a renovação cai automaticamente para R$ 9,90/mês. Cancele quando quiser.",
    monthlyProductName: "UltrAI Med",
    monthlyProductDescription:
      "Assinatura mensal contínua (R$ 9,90/mês) — Copiloto médico de ultrassonografia diagnóstica com laudos estruturados e assistente clínico.",
    month1PriceNickname: "UltrAI Med BR — 1º Mês R$ 39,90 (depois R$ 9,90/mês)",
    monthlyPriceNickname: "UltrAI Med BR — Assinatura Mensal (R$ 9,90/mês)",
  },
  latam: {
    region: "latam",
    currency: "usd",
    month1Amount: 1290,
    monthlyAmount: 390,
    lookupMonth1: "ultrai_med_latam_month1_1290_usd",
    lookupMonthly: "ultrai_med_latam_monthly_390_usd",
    month1ProductName: "UltrAI Med LatAm (1er mes US$ 12.90 • luego US$ 3.90/mes)",
    month1ProductDescription:
      "Nota: US$ 12.90 aplica solo al 1er mes tras los 3 días gratis; desde el 2º mes baja automáticamente a US$ 3.90/mes. / Month 1 only; US$ 3.90/mo from Month 2.",
    monthlyProductName: "UltrAI Med LatAm",
    monthlyProductDescription:
      "Monthly subscription (US$ 3.90/mo) — Diagnostic ultrasound medical copilot with structured reports and clinical assistant.",
    month1PriceNickname: "UltrAI Med LatAm — Month 1 US$ 12.90 (then US$ 3.90/mo)",
    monthlyPriceNickname: "UltrAI Med LatAm — Monthly (US$ 3.90/mo)",
  },
  us: {
    region: "us",
    currency: "usd",
    month1Amount: 1990,
    monthlyAmount: 490,
    lookupMonth1: "ultrai_med_us_month1_1990_usd",
    lookupMonthly: "ultrai_med_us_monthly_490_usd",
    month1ProductName: "UltrAI Med (Month 1 US$ 19.90 • then US$ 4.90/mo)",
    month1ProductDescription:
      "Note: US$ 19.90 applies to Month 1 only after your 3-day free trial. From Month 2 onward, renewal automatically drops to US$ 4.90/month. Cancel anytime.",
    monthlyProductName: "UltrAI Med Global",
    monthlyProductDescription:
      "Monthly subscription (US$ 4.90/mo) — Diagnostic ultrasound medical copilot with structured reports and clinical assistant.",
    month1PriceNickname: "UltrAI Med US/Global — Month 1 US$ 19.90 (then US$ 4.90/mo)",
    monthlyPriceNickname: "UltrAI Med US/Global — Monthly (US$ 4.90/mo)",
  },
  eu: {
    region: "eu",
    currency: "eur",
    month1Amount: 1990,
    monthlyAmount: 490,
    lookupMonth1: "ultrai_med_eu_month1_1990_eur",
    lookupMonthly: "ultrai_med_eu_monthly_490_eur",
    month1ProductName: "UltrAI Med Europe (Month 1 € 19.90 • then € 4.90/mo)",
    month1ProductDescription:
      "Note: € 19.90 applies to Month 1 only after your 3-day free trial. From Month 2 onward, renewal automatically drops to € 4.90/month. Cancel anytime.",
    monthlyProductName: "UltrAI Med Europe",
    monthlyProductDescription:
      "Monthly subscription (€ 4.90/mo) — Diagnostic ultrasound medical copilot with structured reports and clinical assistant.",
    month1PriceNickname: "UltrAI Med Europe — Month 1 € 19.90 (then € 4.90/mo)",
    monthlyPriceNickname: "UltrAI Med Europe — Monthly (€ 4.90/mo)",
  },
};

function parseBillingRegion(raw?: unknown): BillingRegion {
  if (raw === "br" || raw === "latam" || raw === "us" || raw === "eu") {
    return raw;
  }
  return "br";
}

function formatRegionAmount(
  region: BillingRegion,
  lang: AppLang,
  kind: "zero" | "month1" | "monthly"
): string {
  const cfg = REGION_PRICING_CONFIG[region];
  const cents =
    kind === "zero" ? 0 : kind === "month1" ? cfg.month1Amount : cfg.monthlyAmount;
  const decimalSep = lang === "en" || cfg.currency === "usd" && lang === "es" ? "." : ",";
  const valueStr = (cents / 100).toFixed(2).replace(".", decimalSep);
  if (cfg.currency === "brl") return `R$ ${valueStr}`;
  if (cfg.currency === "eur") return `€ ${valueStr}`;
  return `US$ ${valueStr}`;
}

interface ServerBillingSnapshot {
  stripeConfigured: boolean;
  hasAccess: boolean;
  subscriptionStatus: "trial" | "active" | "expired";
  daysRemaining: number;
  eligibleForTrial: boolean;
  requiresActivationFee: boolean;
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
}

interface RegionStripePrices {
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
const cachedStripePricesByRegion = new Map<BillingRegion, RegionStripePrices>();
const ensureStripePricesPromises = new Map<BillingRegion, Promise<RegionStripePrices>>();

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
    cachedStripePricesByRegion.clear();
    ensureStripePricesPromises.clear();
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
): Promise<RegionStripePrices> {
  const cached = cachedStripePricesByRegion.get(region);
  if (cached) return cached;
  const inflight = ensureStripePricesPromises.get(region);
  if (inflight) return inflight;

  const cfg = REGION_PRICING_CONFIG[region];

  const promise = (async (): Promise<RegionStripePrices> => {
    const listedPrices = await stripe.prices.list({
      lookup_keys: [cfg.lookupMonth1, cfg.lookupMonthly],
      active: true,
      limit: 10,
      expand: ["data.product"],
    });

    const matchedMonth1Price = listedPrices.data.find(
      (p) =>
        p.lookup_key === cfg.lookupMonth1 &&
        p.unit_amount === cfg.month1Amount &&
        p.currency === cfg.currency &&
        p.metadata?.tierVersion === "v2"
    );
    let month1PriceId = matchedMonth1Price?.id;

    const matchedMonthlyPrice = listedPrices.data.find(
      (p) =>
        p.lookup_key === cfg.lookupMonthly &&
        p.unit_amount === cfg.monthlyAmount &&
        p.currency === cfg.currency
    );
    let monthlyPriceId = matchedMonthlyPrice?.id;

    // Ensure existing Stripe product names/descriptions stay in sync with current copy
    if (
      matchedMonth1Price?.product &&
      typeof matchedMonth1Price.product === "object" &&
      !("deleted" in matchedMonth1Price.product && matchedMonth1Price.product.deleted)
    ) {
      const prod = matchedMonth1Price.product;
      if (
        prod.name !== cfg.month1ProductName ||
        prod.description !== cfg.month1ProductDescription ||
        prod.metadata?.billingRegion !== region
      ) {
        await stripe.products.update(prod.id, {
          name: cfg.month1ProductName,
          description: cfg.month1ProductDescription,
          metadata: {
            ...prod.metadata,
            app: "ultrai_med",
            billingRegion: region,
            tier: "month1_v2",
          },
        });
      }
    }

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
            tier: "recurring_monthly",
          },
        });
      }
    }

    if (!month1PriceId || !monthlyPriceId) {
      const products = await stripe.products.list({ active: true, limit: 100 });

      const matchesRegion = (prod: Stripe.Product) => {
        if (prod.metadata?.app !== "ultrai_med") return false;
        if (region === "br") {
          return !prod.metadata?.billingRegion || prod.metadata.billingRegion === "br";
        }
        return prod.metadata?.billingRegion === region;
      };

      let monthlyProduct = products.data.find(
        (prod) => matchesRegion(prod) && prod.metadata?.tier !== "month1_v2"
      );

      if (!monthlyProduct) {
        monthlyProduct = await stripe.products.create({
          name: cfg.monthlyProductName,
          description: cfg.monthlyProductDescription,
          metadata: {
            app: "ultrai_med",
            billingRegion: region,
            tier: "recurring_monthly",
          },
        });
      } else if (
        monthlyProduct.name !== cfg.monthlyProductName ||
        monthlyProduct.description !== cfg.monthlyProductDescription ||
        monthlyProduct.metadata?.billingRegion !== region
      ) {
        monthlyProduct = await stripe.products.update(monthlyProduct.id, {
          name: cfg.monthlyProductName,
          description: cfg.monthlyProductDescription,
          metadata: {
            ...monthlyProduct.metadata,
            app: "ultrai_med",
            billingRegion: region,
            tier: "recurring_monthly",
          },
        });
      }

      let month1Product = products.data.find(
        (prod) => matchesRegion(prod) && prod.metadata?.tier === "month1_v2"
      );

      if (!month1Product) {
        month1Product = await stripe.products.create({
          name: cfg.month1ProductName,
          description: cfg.month1ProductDescription,
          metadata: {
            app: "ultrai_med",
            billingRegion: region,
            tier: "month1_v2",
          },
        });
      } else if (
        month1Product.name !== cfg.month1ProductName ||
        month1Product.description !== cfg.month1ProductDescription ||
        month1Product.metadata?.billingRegion !== region
      ) {
        month1Product = await stripe.products.update(month1Product.id, {
          name: cfg.month1ProductName,
          description: cfg.month1ProductDescription,
          metadata: {
            ...month1Product.metadata,
            app: "ultrai_med",
            billingRegion: region,
            tier: "month1_v2",
          },
        });
      }

      if (!month1PriceId) {
        const createdMonth1 = await stripe.prices.create({
          product: month1Product.id,
          unit_amount: cfg.month1Amount,
          currency: cfg.currency,
          recurring: { interval: "month", interval_count: 1 },
          lookup_key: cfg.lookupMonth1,
          transfer_lookup_key: true,
          nickname: cfg.month1PriceNickname,
          metadata: {
            app: "ultrai_med",
            billingRegion: region,
            tier: "month1_activation",
            tierVersion: "v2",
          },
        });
        month1PriceId = createdMonth1.id;
      }

      if (!monthlyPriceId) {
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
            tier: "recurring_monthly",
          },
        });
        monthlyPriceId = createdMonthly.id;
      }
    }

    const resolved: RegionStripePrices = { month1PriceId, monthlyPriceId };
    cachedStripePricesByRegion.set(region, resolved);
    return resolved;
  })().finally(() => {
    ensureStripePricesPromises.delete(region);
  });

  ensureStripePricesPromises.set(region, promise);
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
    if (amount === REGION_PRICING_CONFIG.latam.month1Amount || amount === REGION_PRICING_CONFIG.latam.monthlyAmount) {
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

async function applyBillingScheduleIfNeeded(
  stripe: Stripe,
  sub: Stripe.Subscription
): Promise<Stripe.Subscription> {
  const planFlow = sub.metadata?.planFlow;
  if (
    sub.metadata?.scheduleConfigured === "true" ||
    sub.schedule ||
    sub.cancel_at_period_end
  ) {
    return sub;
  }

  const region = inferRegionFromSubscription(sub);
  const prices = await ensureStripePricesForRegion(stripe, region);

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
      console.error(`Erro ao configurar SubscriptionSchedule (trial -> month1 -> monthly, ${region}):`, err);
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
      console.error(`Erro ao configurar SubscriptionSchedule (month1 -> monthly, ${region}):`, err);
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
  const cfg = REGION_PRICING_CONFIG[snapshot.region];
  return {
    ...snapshot,
    currency: cfg.currency,
    month1Display: formatRegionAmount(snapshot.region, lang, "month1"),
    monthlyDisplay: formatRegionAmount(snapshot.region, lang, "monthly"),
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
      (!cached.snapshot.expiresAtMs || now < cached.snapshot.expiresAtMs)
    ) {
      return withLocalizedRegionDisplays(cached.snapshot, lang);
    }
  }

  const customer = await findStripeCustomerByUid(
    stripe,
    params.uid,
    params.email
  );
  if (!customer) {
    const snapshot: ServerBillingSnapshot = {
      stripeConfigured: true,
      hasAccess: false,
      subscriptionStatus: "expired",
      daysRemaining: 0,
      eligibleForTrial: true,
      requiresActivationFee: true,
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
    const prices = await ensureStripePricesForRegion(stripe, region);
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
    const currentPrice = sub.items?.data?.[0]?.price;
    const currentPriceId = currentPrice?.id;
    const currentPriceAmount = currentPrice?.unit_amount;

    const billingPhase: BillingPhase =
      sub.status === "trialing"
        ? "trial"
        : currentPriceId === prices.month1PriceId ||
          currentPriceAmount === cfg.month1Amount
        ? "month1_activation"
        : "recurring_monthly";

    const snapshot: ServerBillingSnapshot = {
      stripeConfigured: true,
      hasAccess: true,
      subscriptionStatus: sub.status === "trialing" ? "trial" : "active",
      daysRemaining,
      eligibleForTrial: false,
      requiresActivationFee: false,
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
      month1Display: formatRegionAmount(region, lang, "month1"),
      monthlyDisplay: formatRegionAmount(region, lang, "monthly"),
    };
    stripeBillingCache.set(params.uid, { snapshot, cachedAt: now });
    return snapshot;
  }

  let hasPaidInvoice = false;
  if (hasPriorSubscription) {
    const invoices = await stripe.invoices.list({
      customer: customer.id,
      status: "paid",
      limit: 10,
    });
    hasPaidInvoice = invoices.data.some((inv) => inv.amount_paid > 0);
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
      requiresActivationFee: !hasPaidInvoice,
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

function checkAndConsumeUserQuota(
  uid: string,
  scope: "analyze" | "chat" | "extract",
  lang: AppLang
): { ok: true } | { ok: false; retryAfterSec: number; message: string } {
  const now = Date.now();
  const key = `${scope}:${uid}`;

  const perMinuteLimit =
    scope === "analyze"
      ? ANALYZE_PER_MINUTE_LIMIT
      : scope === "extract"
      ? EXTRACT_PER_MINUTE_LIMIT
      : CHAT_PER_MINUTE_LIMIT;
  const dailyLimit =
    scope === "analyze"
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
    return {
      ok: false,
      retryAfterSec: 3600,
      message:
        lang === "en"
          ? `Daily usage limit (${dailyLimit} requests) reached for your account. Quota resets tomorrow (UTC).`
          : lang === "es"
          ? `Se alcanzó el límite diario (${dailyLimit} solicitudes) de su cuenta. La cuota se restablece mañana (UTC).`
          : `Limite diário (${dailyLimit} requisições) atingido para sua conta. A cota será renovada amanhã (UTC).`,
    };
  }

  recent.push(now);
  minuteRequestTimestamps.set(key, recent);
  dailyQuotaCounts.set(key, { dateKey: todayKey, count: currentDailyCount + 1 });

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
const activeSessionCache = new Map<string, { sessionId: string | null; cachedAt: number }>();

async function fetchActiveSessionIdFromFirestore(
  uid: string,
  idToken: string
): Promise<string | null> {
  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId || "(default)";
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents/users/${encodeURIComponent(
    uid
  )}?mask.fieldPaths=activeSessionId`;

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
    };
  };
  const remoteSessionId = docJson.fields?.activeSessionId?.stringValue;
  const normalized =
    typeof remoteSessionId === "string" && remoteSessionId.length >= 16
      ? remoteSessionId
      : null;

  activeSessionCache.set(uid, { sessionId: normalized, cachedAt: Date.now() });
  if (activeSessionCache.size > 2000) {
    const cutoff = Date.now() - ACTIVE_SESSION_CACHE_TTL_MS;
    for (const [k, entry] of activeSessionCache.entries()) {
      if (entry.cachedAt < cutoff) activeSessionCache.delete(k);
    }
  }
  return normalized;
}

async function verifySingleActiveSession(
  uid: string,
  idToken: string,
  headerSessionId: string | undefined
): Promise<boolean> {
  const rawClaimed = typeof headerSessionId === "string" ? headerSessionId.trim() : "";
  const claimed = /^[a-zA-Z0-9_-]{16,64}$/.test(rawClaimed) ? rawClaimed : "";

  const now = Date.now();
  const cached = activeSessionCache.get(uid);
  if (
    claimed &&
    cached &&
    now - cached.cachedAt < ACTIVE_SESSION_CACHE_TTL_MS &&
    cached.sessionId === claimed
  ) {
    return true;
  }

  try {
    const remoteSessionId = await fetchActiveSessionIdFromFirestore(uid, idToken);
    if (!remoteSessionId) return true;
    return Boolean(claimed && remoteSessionId === claimed);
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
  const databaseId = firebaseConfig.firestoreDatabaseId || "(default)";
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
    };
  };

  const fields = docJson.fields || {};
  const remoteSessionId = fields.activeSessionId?.stringValue;
  activeSessionCache.set(uid, {
    sessionId:
      typeof remoteSessionId === "string" && remoteSessionId.length >= 16
        ? remoteSessionId
        : null,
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

  const headerSessionId =
    typeof req.headers["x-session-id"] === "string"
      ? req.headers["x-session-id"]
      : undefined;
  const isSessionCurrent = await verifySingleActiveSession(
    authUser.uid,
    idToken,
    headerSessionId
  );
  if (!isSessionCurrent) {
    res.status(401).json({
      code: "SESSION_REPLACED",
      error:
        lang === "en"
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
              ? "An active card trial or subscription is required to use UltrAI Med AI features."
              : lang === "es"
              ? "Se requiere una prueba gratuita o suscripción activa con tarjeta para usar la IA de UltrAI Med."
              : "É necessário ter uma assinatura ou teste de 3 dias ativo no cartão para utilizar os recursos de IA do UltrAI Med.",
        });
        return;
      }

      res.locals.userAccess = {
        allowed: true,
        subscriptionStatus: billing.subscriptionStatus,
        daysRemaining: billing.daysRemaining,
        expiresAtMs: billing.expiresAtMs,
        cachedAt: Date.now(),
      } satisfies CachedUserAccess;
      next();
      return;
    } catch (err) {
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
            ? "Your 3-day free trial has expired. Please activate a subscription to continue using AI features."
            : lang === "es"
            ? "Su período de prueba gratuito de 3 días ha expirado. Active una suscripción para seguir usando la IA."
            : "Seu período de teste grátis de 3 dias expirou. Ative uma assinatura para continuar utilizando os recursos de IA.",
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
        try {
          const access = await fetchUserAccessFromFirestore(authUser.uid, idToken);
          res.json({
            stripeConfigured: false,
            hasAccess: access.allowed,
            subscriptionStatus: access.subscriptionStatus,
            daysRemaining: access.daysRemaining,
            eligibleForTrial: false,
            requiresActivationFee: false,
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
            requiresActivationFee: false,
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

        const prices = await ensureStripePricesForRegion(stripe, region);
        const origin = resolveTrustedOrigin(req);

        const eligibleForTrial = currentStatus.eligibleForTrial;
        const requiresActivation = currentStatus.requiresActivationFee;

        const planFlow = eligibleForTrial
          ? "trial3d_month1_then_monthly"
          : requiresActivation
          ? "activation_month1_then_monthly"
          : "recurring_monthly";
        const initialPriceId =
          eligibleForTrial || requiresActivation
            ? prices.month1PriceId
            : prices.monthlyPriceId;

        const zeroDisplay = formatRegionAmount(region, lang, "zero");
        const month1Display = formatRegionAmount(region, lang, "month1");
        const monthlyDisplay = formatRegionAmount(region, lang, "monthly");

        const submitMessage = eligibleForTrial
          ? lang === "en"
            ? `3 days free today (${zeroDisplay}). At the end of day 3: ${month1Display} (Month 1). Only from Month 2 onward: ${monthlyDisplay}/mo. Cancel anytime.`
            : lang === "es"
            ? `3 días gratis hoy (${zeroDisplay}). Al finalizar el 3er día: ${month1Display} (1er mes). Solo desde el 2º mes: ${monthlyDisplay}/mes. Cancela cuando quieras.`
            : `3 dias grátis hoje (${zeroDisplay}). Ao término do 3º dia: ${month1Display} (1º mês). Somente a partir do 2º mês: ${monthlyDisplay}/mês. Cancele quando quiser.`
          : requiresActivation
          ? lang === "en"
            ? `${month1Display} today for Month 1, and ${monthlyDisplay}/mo only from Month 2 onward. Cancel anytime.`
            : lang === "es"
            ? `${month1Display} hoy por el 1er mes, y ${monthlyDisplay}/mes solo desde el 2º mes. Cancela cuando quieras.`
            : `${month1Display} hoje referente ao 1º mês e ${monthlyDisplay}/mês somente a partir do 2º mês. Cancele quando quiser.`
          : lang === "en"
          ? `Monthly subscription ${monthlyDisplay}/mo. Cancel anytime inside the app.`
          : lang === "es"
          ? `Suscripción mensual ${monthlyDisplay}/mes. Cancela cuando quieras.`
          : `Assinatura mensal de ${monthlyDisplay}/mês. Cancele quando quiser pelo aplicativo.`;

        const afterSubmitMessage = eligibleForTrial
          ? lang === "en"
            ? `3-day free trial active! ${month1Display} at the end of day 3 (Month 1), then ${monthlyDisplay}/mo from Month 2 onward.`
            : lang === "es"
            ? `¡Prueba de 3 días activada! ${month1Display} al finalizar el 3er día (1er mes) y ${monthlyDisplay}/mes desde el 2º mes.`
            : `Teste grátis de 3 dias ativado! Cobrança de ${month1Display} ao término do 3º dia (1º mês) e ${monthlyDisplay}/mês somente a partir do 2º mês.`
          : submitMessage;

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
              scheduleConfigured:
                planFlow === "recurring_monthly" ? "true" : "false",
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
          customFindingText,
          language,
        } = req.body as {
          patient?: PatientContextPayload;
          exam?: ExamContextPayload;
          inputMode?: "CAMERA_IMAGE" | "TEXT_FINDING";
          imageDataUrl?: string;
          customFindingText?: string;
          language?: AppLang;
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

        if (imageDataUrl) {
          const parsedImg = parseDataUrl(imageDataUrl);
          if (!parsedImg || estimateBase64Bytes(parsedImg.data) > MAX_IMAGE_BYTES) {
            res.status(413).json({
              error:
                lang === "en"
                  ? "The uploaded image exceeds the 8 MB limit. Please capture or upload a smaller image."
                  : lang === "es"
                  ? "La imagen enviada supera el límite de 8 MB. Envíe una imagen más ligera."
                  : "A imagem enviada excede o limite de 8 MB. Envie uma imagem menor.",
            });
            return;
          }
        }

        const uid = (res.locals.authUser as { uid: string }).uid;
        const quota = checkAndConsumeUserQuota(uid, "analyze", lang);
        if (!quota.ok) {
          res.setHeader("Retry-After", String(quota.retryAfterSec));
          res.status(429).json({ code: "RATE_LIMIT_EXCEEDED", error: quota.message });
          return;
        }

        const ai = getAiClient();
      const contextText = buildPatientContextText(patient, exam);
      const findingDescription =
        customFindingText?.trim() ||
        exam?.manualFindingText?.trim() ||
        (lang === "en"
          ? "Analyze the attached ultrasound image in correlation with the clinical context."
          : lang === "es"
          ? "Analizar la imagen ecográfica adjunta en correlación con el contexto clínico."
          : "Analisar a imagem ecográfica anexada em correlação com o quadro clínico.");

      const isBreastExam = exam?.specialty === "BREAST";

      const systemInstruction =
        lang === "en"
          ? `You are UltrAI Med, a senior attending radiologist specialized in Diagnostic Ultrasound (USG).
Your goal is to generate a concise, objective, high-precision structured medical report strictly in English, following the EXACT same 4-section formal standard whether receiving an ultrasound image or a confirmed textual finding description.

MANDATORY GUIDELINES:
1. COMPLETE YET OBJECTIVE REGIONAL FINDINGS: In Section 2 ("findings"), list BOTH any altered findings AND the expected normal anatomical structures of that specialty/region (e.g., Abdomen: liver, gallbladder, bile ducts, pancreas, spleen, kidneys, aorta/IVC; Breast: skin, subcutaneous tissue, fibroglandular parenchyma, retroareolar ducts, and pectoral muscle planes—WITHOUT axillae; Axillae: skin, subcutaneous tissue, axillary fat, and axillary lymph nodes; Cervical/Thyroid: lobes, isthmus, salivary glands, cervical lymph nodes; MSK: key tendons, ligaments, bursae/joint recesses, muscle bellies, cortical bone; Obstetric: vitality/FHR, biometry, placenta, amniotic fluid, cervix; Cervicometry: transvaginal cervical length from internal to external os, internal os morphology/funneling, endocervical canal, amniotic fluid sludge, and relationship to lower uterine segment/presenting part; Soft Tissues: skin, subcutaneous tissue, muscle planes, fascia).
2. EXTRA BREVITY WHEN NO SIGNIFICANT FINDINGS ARE PRESENT: When the exam is normal or the input states "No significant findings", keep the entire report direct and telegraphic—use 1 short sentence per normal structure, state a direct normal conclusion in "primaryDiagnosis", leave "differentialDiagnoses" as an empty array [], omit "classificationScore", and omit "technicalLimitations" unless explicitly reported. Do NOT recommend clinical management or immediate conduct.
3. CONCISE REFERENCES: In Section 4 ("medicalLiterature"), provide ONLY 1 concise reference when normal (or at most 2 when altered), citing recognized guidelines (ACR, AIUM, CBR, EAU, ISUOG, ESSR) or established ultrasound textbooks (Chammas & Cerri for abdomen/Doppler/general; Nicolas Sans & Franck Lapègue 3rd ed. 2021 for MSK; Luiz Antônio Bailão for gynecology) with year and a single concise sentence (max ~18 words) in "summaryOfEvidence".
4. BREAST VS. AXILLAE SEPARATION: Breast ultrasound (BREAST) and Axillary ultrasound (AXILLAE) are separate exams. In a Breast exam, NEVER include axillary evaluation, axillary recesses, or axillary lymph nodes in "protocolName", "findings", or "primaryDiagnosis".`
          : lang === "es"
          ? `Eres UltrAI Med, un médico radiólogo especialista sénior en Ultrasonografía Diagnóstica (USG).
Tu objetivo es generar un informe médico estructurado conciso, objetivo y de alta precisión estrictamente en español, siguiendo EXACTAMENTE el mismo estándar formal de 4 secciones tanto al recibir una imagen ecográfica como al recibir una descripción textual confirmada.

DIRECTRICES OBLIGATORIAS:
1. HALLAZGOS REGIONALES COMPLETOS Y OBJETIVOS: En la Sección 2 ("findings"), describe TANTO los hallazgos alterados COMO las demás estructuras anatómicas normales esperadas de esa especialidad/región (p. ej., Abdomen: hígado, vesícula, vías biliares, páncreas, bazo, riñones, aorta/VCI; Mamas: piel, tejido subcutáneo, parénquima fibroglandular, conductos retroareolares y planos musculares pectorales — SIN axilas; Axilas: piel, tejido subcutáneo, grasa axilar y ganglios axilares; Cervical/Tiroides: lóbulos, istmo, glándulas salivales, ganglios cervicales; Musculoesquelético: tendones, ligamentos, bursas/recesos, planos musculares, cortical ósea; Obstétrico: vitalidad/FCF, biometría, placenta, líquido amniótico, cérvix; Cervicometría: longitud cervical transvaginal entre orificio interno y externo, morfología del orificio interno/embudización, canal endocervical, sludge y segmento uterino inferior; Partes Blandas: piel, tejido subcutáneo, planos musculares y fascia).
2. MÁXIMA OBJETIVIDAD SIN HALLAZGOS SIGNIFICATIVOS: Cuando el estudio sea normal o indique "Sin hallazgos significativos", redacta un informe directo y telegráfico: 1 frase corta por estructura normal, conclusión directa de normalidad en "primaryDiagnosis", "differentialDiagnoses" vacío ([]), sin "classificationScore" y sin "technicalLimitations" salvo indicación expresa. NO incluyas conducta clínica inmediata.
3. REFERENCIAS CONCISAS: En la Sección 4 ("medicalLiterature"), incluye SOLO 1 referencia concisa en estudios normales (o máximo 2 si hay alteraciones), citando guías reconocidas (ACR, AIUM, CBR, EAU, ISUOG, ESSR) o tratados clásicos de ecografía (Chammas & Cerri para abdomen/Doppler/general; Nicolas Sans & Franck Lapègue 3ª ed. 2021 para musculoesquelético; Luiz Antônio Bailão para ginecología), año y una sola frase breve (máximo ~18 palabras) en "summaryOfEvidence".
4. SEPARACIÓN ENTRE MAMAS Y AXILAS: La ecografía mamaria (BREAST) y la ecografía axilar (AXILLAE) son estudios separados. En un estudio de Mamas, NUNCA incluyas evaluación axilar ni ganglios axilares en "protocolName", "findings" ni "primaryDiagnosis".`
          : `Você é o UltrAI Med, um médico radiologista especialista sênior em Ultrassonografia Diagnóstica (USG).
Seu objetivo é gerar um laudo médico estruturado enxuto, objetivo e de alta precisão em português do Brasil, seguindo EXATAMENTE o mesmo padrão formal de 4 seções tanto quando recebe uma imagem ecográfica quanto quando recebe a descrição textual de um achado.

DIRETRIZES OBRIGATÓRIAS:
1. ACHADOS REGIONAIS COMPLETOS E OBJETIVOS: Na Seção 2 ("findings"), inclua TANTO eventuais alterações informadas/observadas QUANTO as demais estruturas anatômicas normais esperadas para a especialidade/região (ex.: Abdome: Fígado, Vesícula Biliar, Vias Biliares, Pâncreas, Baço, Rins, Aorta/VCI; Mamas: pele, tecido celular subcutâneo, parênquima fibroglandular, ductos retroareolares e planos musculares peitorais — SEM axilas; Axilas: pele, subcutâneo, gordura axilar e linfonodos axilares; Cervical/Tireoide: lobos, istmo, glândulas salivares (parótidas e submandibulares), linfonodos cervicais; Músculo-Esquelético: tendões principais, ligamentos, bursas/recessos, ventres musculares e cortical óssea; Obstétrico: vitalidade/FCF, biometria, placenta, líquido amniótico e colo uterino; Cervicometria: comprimento linear do colo uterino por via transvaginal entre orifício interno e externo, morfologia do orifício interno/afunilamento, canal endocervical, pesquisa de sludge e relação com o segmento uterino inferior; Partes Moles: pele, subcutâneo, fáscia e planos musculares).
2. OBJETIVIDADE MÁXIMA QUANDO NÃO HOUVER ACHADOS SIGNIFICATIVOS: Quando o exame for normal ou o texto indicar "Sem achados significativos", seja telegráfico e direto: use apenas 1 frase curta por estrutura normal (sem prolixidade), conclua de forma objetiva em "primaryDiagnosis" (ex.: "Exame ultrassonográfico dentro dos limites da normalidade."), deixe "differentialDiagnoses" como array vazio [], omita "classificationScore" e omita "technicalLimitations" se não houver limitações. NÃO inclua seção ou texto de conduta clínica imediata.
3. REFERÊNCIAS CONCISAS: Na Seção 4 ("medicalLiterature"), traga APENAS 1 referência concisa em exames normais (ou no máximo 2 quando houver alterações/escores como TI-RADS/BI-RADS), citando diretrizes reconhecidas (ACR, AIUM, CBR, EAU, ISUOG, ESSR) ou tratados clássicos de ultrassonografia (Chammas & Cerri para abdome/Doppler/geral; Nicolas Sans & Franck Lapègue 3ª ed. 2021 para musculoesquelético; Luiz Antônio Bailão para ginecologia), ano e uma única frase curta (máximo ~18 palavras) em "summaryOfEvidence".
4. SEPARAÇÃO ENTRE MAMAS E AXILAS: O exame de Mamas (BREAST) e o exame de Axilas (AXILLAE) são feitos separadamente. No laudo de exame mamário, NUNCA inclua avaliação das axilas ou linfonodos axilares em "protocolName", "findings" ou "primaryDiagnosis".`;

      const viewerMeasurementsText = formatViewerMeasurements(
        exam?.viewerMeasurements
      );

      const breastSeparationNote = isBreastExam
        ? lang === "en"
          ? "\nIMPORTANT: This is strictly a Breast ultrasound exam. Do NOT include axillae or axillary lymph nodes."
          : lang === "es"
          ? "\nIMPORTANTE: Este es exclusivamente un estudio de Mamas. NO incluya axilas ni ganglios axilares."
          : "\nIMPORTANTE: Este exame é exclusivamente de Mamas. NÃO inclua avaliação de axilas nem linfonodos axilares."
        : "";

      const measurementsMandatoryNote = viewerMeasurementsText
        ? lang === "en"
          ? `\nMANDATORY IMAGE STRUCTURES & MEASUREMENTS ENTERED BY PHYSICIAN: ${viewerMeasurementsText}\nYou MUST incorporate every single structure and measurement above into the corresponding anatomical entry in Section 2 ("findings[].measurements" and "findings[].description") and reflect clinically relevant items in Section 3 ("diagnosticImpression") without altering or omitting the physician's entries.`
          : lang === "es"
          ? `\nESTRUCTURAS Y MEDICIONES OBLIGATORIAS REGISTRADAS EN LA IMAGEN POR EL MÉDICO: ${viewerMeasurementsText}\nDEBE incorporar todas estas estructuras y mediciones en la Sección 2 ("findings[].measurements" y "findings[].description") y reflejar los hallazgos relevantes en la Sección 3 ("diagnosticImpression") sin omitir ni alterar los valores informados.`
          : `\nESTRUTURAS E MEDIÇÕES OBRIGATÓRIAS REGISTRADAS NA IMAGEM PELO MÉDICO: ${viewerMeasurementsText}\nInclua OBRIGATORIAMENTE todas as estruturas e medições acima na Seção 2 ("findings[].measurements" e "findings[].description") e cite os achados/dimensões relevantes na Seção 3 ("diagnosticImpression"), sem omitir nem alterar os dados informados.`
        : "";

      const userPrompt =
        lang === "en"
          ? `INPUT MODE: ${
              inputMode === "CAMERA_IMAGE"
                ? "Ultrasound image provided by the physician"
                : "Text description of confirmed finding by the radiologist"
            }

${contextText}

FINDINGS / RADIOLOGIST REQUEST:
${findingDescription}${breastSeparationNote}${measurementsMandatoryNote}

Generate the concise 4-section structured report in JSON matching the specified schema. Include both altered findings (if any) and normal regional structures in "findings". All descriptive fields MUST be in English.`
          : lang === "es"
          ? `MODO DE ENTRADA: ${
              inputMode === "CAMERA_IMAGE"
                ? "Imagen de Ultrasonografía enviada por el médico"
                : "Descripción textual de hallazgo confirmado por el médico"
            }

${contextText}

HALLAZGOS / SOLICITUD DEL MÉDICO:
${findingDescription}${breastSeparationNote}${measurementsMandatoryNote}

Genere el informe estructurado conciso de 4 secciones en JSON según el esquema especificado. Incluya tanto los hallazgos alterados (si los hay) como las estructuras regionales normales en "findings". Todos los campos descriptivos DEBEN estar en español.`
          : `MODO DE ENTRADA: ${
              inputMode === "CAMERA_IMAGE"
                ? "Imagem de Ultrassonografia enviada pelo médico"
                : "Descrição textual de achado confirmado pelo radiologista"
            }

${contextText}

ACHADOS / SOLICITAÇÃO DO RADIOLOGISTA:
${findingDescription}${breastSeparationNote}${measurementsMandatoryNote}

Gere o laudo estruturado enxuto e objetivo de 4 seções em JSON conforme o schema especificado, incluindo eventuais achados alterados e as demais estruturas normais da região em "findings".`;

      const parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      > = [];

      if (imageDataUrl) {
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
      parts.push({ text: userPrompt });

      const isImageAnalysis =
        inputMode === "CAMERA_IMAGE" && Boolean(imageDataUrl);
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
        timeoutMs: isImageAnalysis ? 28_000 : 18_000,
        retryBudgetMs: isImageAnalysis ? 18_000 : 12_000,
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
    "OBSTETRIC_SECOND_TRIMESTER",
    "OBSTETRIC_THIRD_TRIMESTER",
    "CERVICOMETRY",
    "VASCULAR_DOPPLER",
    "SOFT_TISSUES",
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
        const quota = checkAndConsumeUserQuota(uid, "extract", lang);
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
6. specialty: Return ONE exact code from this list if clearly identifiable from the monitor exam preset/label (e.g., ABD/Abdome -> ABDOMEN, GIN/Pelv/TV -> PELVIC_GYN, Cervicometria/Cervix/Colo -> CERVICOMETRY, OB/Obst/Morf -> OBSTETRIC_SECOND_TRIMESTER or OBSTETRIC_INITIAL/THIRD, Tir/Thyroid -> THYROID, Mama/Breast -> BREAST, Rim/Renal/Urin -> URINARY_KIDNEYS, Vasc/Doppler/Carot -> VASCULAR_DOPPLER, Partes Moles/Parede -> SOFT_TISSUES, Ombro -> MSK_SHOULDER, Joelho -> MSK_KNEE, etc.) OR unmistakable sonographic anatomy, otherwise "":
   ABDOMEN, CERVICAL, THYROID, BREAST, AXILLAE, URINARY_KIDNEYS, POCUS_FAST, PELVIC_GYN, OBSTETRIC_INITIAL, OBSTETRIC_SECOND_TRIMESTER, OBSTETRIC_THIRD_TRIMESTER, CERVICOMETRY, VASCULAR_DOPPLER, SOFT_TISSUES, MSK_SHOULDER, MSK_ARM, MSK_ELBOW, MSK_FOREARM, MSK_WRIST, MSK_HAND, MSK_HIP, MSK_THIGH, MSK_KNEE, MSK_LEG, MSK_ANKLE, MSK_FOOT
7. transducer: Return ONE exact code ("CONVEX", "LINEAR", "SECTOR", "ENDOCAVITARY") if clearly identifiable from probe label (e.g., C1-5/4C/C5-1/C5-2/SC6-1 -> CONVEX; L12-3/11L/12L/L14-5/ML6-15 -> LINEAR; EV9-4/IC5-9/RIC/V11-3/E8C -> ENDOCAVITARY; P4-2/S5-1/3Sc/M5Sc -> SECTOR) or unmistakable acoustic sector geometry, otherwise "".
8. measurements: Array of caliper or biometry measurements printed on the ultrasound screen (e.g., {"label": "D1", "value": "4.2 cm"}, {"label": "BPD", "value": "52.3 mm"}, {"label": "Vol", "value": "14.5 mL"}). Ignore machine technical settings like MI, TIS, TIB, FPS, Freq (MHz), Depth (D 15cm), Gain (Gn), DR, or timestamps. Max 12 items. Return [] if none are visible.
9. imageFindings: Write a concise, objective preliminary clinical description STRICTLY in ${findingsLangLabel} (1 to 3 short sentences, plain medical prose without markdown or bullet points) of what is actually visible in the ultrasound image (visualized organ/structure, echotexture/contours, focal lesions, cysts, calculi, wall thickening, fluid, dilation, Doppler flow, or normal sonographic appearance of the captured plane, incorporating any on-screen caliper measurements). This text will be reviewed and edited by the physician before generating the final report. If the image is not a readable ultrasound scan, return "".`;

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
          timeoutMs: 24_000,
          retryBudgetMs: 12_000,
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
        const quota = checkAndConsumeUserQuota(uid, "chat", lang);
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
        res.status(200).set({ "Content-Type": "text/html" }).end(withSocialMeta);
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
    app.use(express.static(distPath, { index: false }));
    app.get("*", (req: Request, res: Response) => {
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
