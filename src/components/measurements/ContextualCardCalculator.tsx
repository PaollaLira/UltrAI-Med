import React, { useState } from 'react';
import { CalculatorType } from '../../data/usgReferenceMeasurements';
import { AppLanguage } from '../../i18n/translations';
import {
  Check,
  Copy,
  X,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Scale,
} from 'lucide-react';

interface ContextualCardCalculatorProps {
  calculatorType: CalculatorType;
  organTitle: string;
  lang: AppLanguage;
  volMin?: number;
  volMax?: number;
  volUnit?: string;
  density?: number;
  contextLabel?: string;
  primaryMin?: number;
  primaryMax?: number;
  secondaryMin?: number;
  secondaryMax?: number;
}

type UterusParityKey = 'nulliparous' | 'parity1to2' | 'multiparous3plus' | 'postmenopausal';

const UTERUS_PARITY_PROFILES: Record<
  UterusParityKey,
  {
    label: { pt: string; en: string; es: string };
    lenMin: number;
    lenMax: number;
    volMin: number;
    volMax: number;
  }
> = {
  nulliparous: {
    label: { pt: 'Nulípara', en: 'Nulliparous', es: 'Nulípara' },
    lenMin: 6.0,
    lenMax: 8.5,
    volMin: 25,
    volMax: 80,
  },
  parity1to2: {
    label: { pt: '1–2 partos', en: '1–2 births', es: '1–2 partos' },
    lenMin: 7.0,
    lenMax: 9.5,
    volMin: 50,
    volMax: 115,
  },
  multiparous3plus: {
    label: { pt: 'Multípara (≥ 3)', en: 'Multiparous (≥ 3)', es: 'Multípara (≥ 3)' },
    lenMin: 8.0,
    lenMax: 10.5,
    volMin: 70,
    volMax: 145,
  },
  postmenopausal: {
    label: { pt: 'Pós-menopausa', en: 'Postmenopausal', es: 'Posmenopausia' },
    lenMin: 3.5,
    lenMax: 6.5,
    volMin: 10,
    volMax: 40,
  },
};

type BiometryParam = 'bpd' | 'hc' | 'ac' | 'fl';

const BIOMETRY_GA_CONFIG: Record<
  BiometryParam,
  {
    minCm: number;
    maxCm: number;
    placeholderMm: string;
    placeholderCm: string;
    calcWeeks: (cm: number) => number;
    code: { pt: string; en: string; es: string };
    fullName: { pt: string; en: string; es: string };
  }
> = {
  bpd: {
    minCm: 2.0,
    maxCm: 10.5,
    placeholderMm: '60',
    placeholderCm: '6,0',
    calcWeeks: (cm) => 9.54 + 1.482 * cm + 0.1676 * cm * cm,
    code: { pt: 'DBP', en: 'BPD', es: 'DBP' },
    fullName: {
      pt: 'Diâmetro Biparietal (DBP)',
      en: 'Biparietal Diameter (BPD)',
      es: 'Diámetro Biparietal (DBP)',
    },
  },
  hc: {
    minCm: 7.5,
    maxCm: 38.0,
    placeholderMm: '220',
    placeholderCm: '22,0',
    calcWeeks: (cm) => 8.96 + 0.54 * cm + 0.0003 * cm * cm * cm,
    code: { pt: 'CC', en: 'HC', es: 'CC' },
    fullName: {
      pt: 'Circunferência Cefálica (CC)',
      en: 'Head Circumference (HC)',
      es: 'Circunferencia Cefálica (CC)',
    },
  },
  ac: {
    minCm: 5.5,
    maxCm: 42.0,
    placeholderMm: '195',
    placeholderCm: '19,5',
    calcWeeks: (cm) => 8.14 + 0.753 * cm + 0.0036 * cm * cm,
    code: { pt: 'CA', en: 'AC', es: 'CA' },
    fullName: {
      pt: 'Circunferência Abdominal (CA)',
      en: 'Abdominal Circumference (AC)',
      es: 'Circunferencia Abdominal (CA)',
    },
  },
  fl: {
    minCm: 1.0,
    maxCm: 8.5,
    placeholderMm: '44',
    placeholderCm: '4,4',
    calcWeeks: (cm) => 10.35 + 2.46 * cm + 0.17 * cm * cm,
    code: { pt: 'CF', en: 'FL', es: 'LF' },
    fullName: {
      pt: 'Comprimento do Fêmur (CF)',
      en: 'Femur Length (FL)',
      es: 'Longitud Femoral (LF)',
    },
  },
};

function calcBiometryGaWeeks(param: BiometryParam, cm: number): number | null {
  const cfg = BIOMETRY_GA_CONFIG[param];
  if (!Number.isFinite(cm) || cm < cfg.minCm || cm > cfg.maxCm) return null;
  const weeks = cfg.calcWeeks(cm);
  if (!Number.isFinite(weeks) || weeks < 11 || weeks > 44) return null;
  return weeks;
}

function formatGaWeeksDays(weeksFloat: number, lang: AppLanguage): string {
  const totalDays = Math.round(weeksFloat * 7);
  const w = Math.floor(totalDays / 7);
  const d = totalDays % 7;
  return `${w}${lang === 'en' ? 'w' : 's'}${d > 0 ? `${d}d` : ''}`;
}

function formatEddFromGaWeeks(weeksFloat: number, lang: AppLanguage): string {
  const totalDays = Math.round(weeksFloat * 7);
  const eddDate = new Date(Date.now() + (280 - totalDays) * 86_400_000);
  const locale = lang === 'en' ? 'en-US' : lang === 'es' ? 'es-ES' : 'pt-BR';
  return eddDate.toLocaleDateString(locale);
}

function parseNum(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return null;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export const ContextualCardCalculator: React.FC<ContextualCardCalculatorProps> = ({
  calculatorType,
  organTitle,
  lang,
  volMin,
  volMax,
  volUnit = 'cm³',
  density,
  contextLabel,
  primaryMin,
  primaryMax,
  secondaryMin,
  secondaryMax,
}) => {
  const tr = (pt: string, en: string, es: string) =>
    lang === 'en' ? en : lang === 'es' ? es : pt;

  const defaultUnit: 'mm' | 'cm' =
    calculatorType === 'fetal_weight' ||
    calculatorType === 'fetal_msd' ||
    calculatorType === 'fetal_crl' ||
    calculatorType === 'fetal_bpd' ||
    calculatorType === 'fetal_hc' ||
    calculatorType === 'fetal_ac' ||
    calculatorType === 'fetal_fl' ||
    calculatorType === 'fetal_nt' ||
    calculatorType === 'fetal_morph_ratios' ||
    calculatorType === 'thyroid' ||
    calculatorType === 'prostate' ||
    calculatorType === 'testicle'
      ? 'mm'
      : 'cm';

  const [unit, setUnit] = useState<'mm' | 'cm'>(defaultUnit);
  const [copied, setCopied] = useState(false);
  const [uterusParity, setUterusParity] = useState<UterusParityKey>('nulliparous');

  // Standard 3-axis (L x AP x T) & optional second set (Left thyroid lobe OR Post-void bladder)
  const [len1, setLen1] = useState('');
  const [ap1, setAp1] = useState('');
  const [tr1, setTr1] = useState('');
  const [len2, setLen2] = useState('');
  const [ap2, setAp2] = useState('');
  const [tr2, setTr2] = useState('');

  // Fetal weight biometry inputs
  const [bpd, setBpd] = useState('');
  const [hc, setHc] = useState('');
  const [ac, setAc] = useState('');
  const [fl, setFl] = useState('');

  // Additional fetal calculators: CRL dating, AFI 4 quadrants, CPR Doppler, Morphological calculators
  const [crl, setCrl] = useState('');
  const [q1, setQ1] = useState('');
  const [q2, setQ2] = useState('');
  const [q3, setQ3] = useState('');
  const [q4, setQ4] = useState('');
  const [mcaPi, setMcaPi] = useState('');
  const [uaPi, setUaPi] = useState('');
  const [ntVal, setNtVal] = useState('');
  const [utaRight, setUtaRight] = useState('');
  const [utaLeft, setUtaLeft] = useState('');
  const [utaTrimester, setUtaTrimester] = useState<'first' | 'second'>(
    primaryMax !== undefined && primaryMax < 2 ? 'second' : 'first'
  );
  const [ofd, setOfd] = useState('');
  const [tcd, setTcd] = useState('');

  const toCm = (v: number) => (unit === 'mm' ? v / 10 : v);
  const toMm = (v: number) => (unit === 'cm' ? v * 10 : v);
  const fmt = (n: number, dec = 1) =>
    lang === 'en'
      ? n.toFixed(dec)
      : n.toFixed(dec).replace('.', ',');

  const handleClear = () => {
    setLen1('');
    setAp1('');
    setTr1('');
    setLen2('');
    setAp2('');
    setTr2('');
    setBpd('');
    setHc('');
    setAc('');
    setFl('');
    setCrl('');
    setQ1('');
    setQ2('');
    setQ3('');
    setQ4('');
    setMcaPi('');
    setUaPi('');
    setNtVal('');
    setUtaRight('');
    setUtaLeft('');
    setOfd('');
    setTcd('');
  };

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const renderUnitHeader = (
    title: string,
    hasInputs: boolean,
    showUnitToggle = true
  ) => (
    <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
      <div className="flex items-center gap-1.5 text-xs font-bold text-teal-800 dark:text-cyan-300">
        <Scale className="w-3.5 h-3.5 shrink-0" />
        <span>{title}</span>
        {contextLabel && (
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            · {contextLabel}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        {showUnitToggle && (
          <div className="inline-flex rounded-md bg-slate-200/80 dark:bg-slate-800 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setUnit('mm')}
              className={`px-2 py-0.5 rounded transition-colors ${
                unit === 'mm'
                  ? 'bg-white dark:bg-slate-700 text-teal-900 dark:text-cyan-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              mm
            </button>
            <button
              type="button"
              onClick={() => setUnit('cm')}
              className={`px-2 py-0.5 rounded transition-colors ${
                unit === 'cm'
                  ? 'bg-white dark:bg-slate-700 text-teal-900 dark:text-cyan-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              cm
            </button>
          </div>
        )}

        {hasInputs && (
          <button
            type="button"
            onClick={handleClear}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            title={tr('Limpar campos', 'Clear fields', 'Limpiar campos')}
            aria-label={tr('Limpar campos', 'Clear fields', 'Limpiar campos')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );

  const renderRangeStatus = (value: number, min?: number, max?: number, u = volUnit) => {
    if (min === undefined && max === undefined) return null;
    let status: 'low' | 'high' | 'normal' = 'normal';
    if (min !== undefined && value < min) status = 'low';
    else if (max !== undefined && value > max) status = 'high';
    const dec =
      (min !== undefined && min > 0 && min < 1) || (max !== undefined && max > 0 && max < 1)
        ? 2
        : 1;

    if (status === 'low') {
      return (
        <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
          <ArrowDown className="w-3.5 h-3.5 shrink-0" />
          <span>
            {tr(
              `Abaixo da referência (< ${fmt(min!, dec)} ${u})`,
              `Below reference (< ${fmt(min!, dec)} ${u})`,
              `Por debajo de referencia (< ${fmt(min!, dec)} ${u})`
            )}
          </span>
        </div>
      );
    }
    if (status === 'high') {
      return (
        <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
          <ArrowUp className="w-3.5 h-3.5 shrink-0" />
          <span>
            {tr(
              `Acima da referência (> ${fmt(max!, dec)} ${u})`,
              `Above reference (> ${fmt(max!, dec)} ${u})`,
              `Por encima de referencia (> ${fmt(max!, dec)} ${u})`
            )}
          </span>
        </div>
      );
    }
    return (
      <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>
          {min !== undefined && min > 0
            ? tr(
                `Dentro da referência (${fmt(min, dec)}–${fmt(max!, dec)} ${u})`,
                `Within reference (${fmt(min, dec)}–${fmt(max!, dec)} ${u})`,
                `Dentro de referencia (${fmt(min, dec)}–${fmt(max!, dec)} ${u})`
              )
            : tr(
                `Dentro da referência (≤ ${fmt(max!, dec)} ${u})`,
                `Within reference (≤ ${fmt(max!, dec)} ${u})`,
                `Dentro de referencia (≤ ${fmt(max!, dec)} ${u})`
              )}
        </span>
      </div>
    );
  };

  // =========================================================================
  // 0A. GESTATIONAL SAC MEAN DIAMETER (MSD) & ESTIMATED GA
  // =========================================================================
  if (calculatorType === 'fetal_msd') {
    const v1 = parseNum(len1);
    const v2 = parseNum(ap1);
    const v3 = parseNum(tr1);
    const hasAll = Boolean(v1 && v2 && v3);
    const msdMm = hasAll ? (toMm(v1!) + toMm(v2!) + toMm(v3!)) / 3 : null;
    const gaDays = msdMm !== null ? Math.round(msdMm + 30) : null;
    const gaWeeks = gaDays !== null ? Math.floor(gaDays / 7) : null;
    const gaRemDays = gaDays !== null ? gaDays % 7 : null;
    const gaLabel =
      gaWeeks !== null && gaRemDays !== null
        ? `${gaWeeks}${lang === 'en' ? 'w' : 's'}${gaRemDays > 0 ? `${gaRemDays}d` : ''}`
        : '';

    const hasAny = Boolean(len1 || ap1 || tr1);
    const summaryText =
      msdMm !== null
        ? `${tr('DMS do Saco Gestacional', 'Gestational Sac MSD', 'DMS del Saco Gestacional')}: ${fmt(msdMm)} mm · ${tr('IG aprox.', 'Est. GA', 'EG aprox.')} ${gaLabel}`
        : '';

    return (
      <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
        {renderUnitHeader(
          tr(
            'Calculadora de DMS & IG Inicial (Hellman)',
            'MSD & Early GA Calculator (Hellman)',
            'Calculadora de DMS y EG Inicial (Hellman)'
          ),
          hasAny
        )}

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
              {tr('Diâmetro 1', 'Diameter 1', 'Diámetro 1')} ({unit})
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={len1}
              onChange={(e) => setLen1(e.target.value)}
              placeholder={unit === 'mm' ? '14' : '1,4'}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
              {tr('Diâmetro 2', 'Diameter 2', 'Diámetro 2')} ({unit})
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={ap1}
              onChange={(e) => setAp1(e.target.value)}
              placeholder={unit === 'mm' ? '12' : '1,2'}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
              {tr('Diâmetro 3', 'Diameter 3', 'Diámetro 3')} ({unit})
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={tr1}
              onChange={(e) => setTr1(e.target.value)}
              placeholder={unit === 'mm' ? '11' : '1,1'}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
        </div>

        {msdMm !== null ? (
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800/70 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  DMS: {fmt(msdMm)} mm{' '}
                  <span className="text-xs font-semibold text-teal-700 dark:text-cyan-400 ml-1">
                    · {tr('IG aprox.', 'Est. GA', 'EG aprox.')} {gaLabel}
                  </span>
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {msdMm >= 25
                    ? tr(
                        'DMS ≥ 25 mm: embrião com BCE deve estar visível (critério SRU).',
                        'MSD ≥ 25 mm: embryo with cardiac activity expected (SRU criteria).',
                        'DMS ≥ 25 mm: embrión con LCF debe ser visible (criterios SRU).'
                      )
                    : msdMm >= 8
                      ? tr(
                          'DMS ≥ 8 mm: vesícula vitelínica esperada à via transvaginal.',
                          'MSD ≥ 8 mm: yolk sac expected on transvaginal scan.',
                          'DMS ≥ 8 mm: vesícula vitelina esperada por vía transvaginal.'
                        )
                      : tr(
                          'Saco gestacional precoce (< 8 mm): acompanhar evolução.',
                          'Early gestational sac (< 8 mm): follow interval growth.',
                          'Saco gestacional temprano (< 8 mm): seguimiento evolutivo.'
                        )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopyText(summaryText)}
                className="px-2 py-1 rounded-md text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1 shrink-0"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? tr('Copiado', 'Copied', 'Copiado') : tr('Copiar', 'Copy', 'Copiar')}</span>
              </button>
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {tr(
              'Informe os 3 diâmetros ortogonais internos do saco gestacional para calcular o DMS e a IG estimada.',
              'Enter the 3 orthogonal inner diameters of the gestational sac to calculate MSD and estimated GA.',
              'Ingrese los 3 diámetros internos ortogonales del saco gestacional para calcular DMS y EG estimada.'
            )}
          </p>
        )}
      </div>
    );
  }

  // =========================================================================
  // 0B. CRL FIRST-TRIMESTER DATING CALCULATOR (HADLOCK 1992)
  // =========================================================================
  if (calculatorType === 'fetal_crl') {
    const vCrl = parseNum(crl);
    const crlMm = vCrl !== null ? toMm(vCrl) : null;
    const isValidCrl = crlMm !== null && crlMm >= 2 && crlMm <= 84;

    let gaLabel = '';
    let eddLabel = '';
    if (isValidCrl && crlMm !== null) {
      const c = crlMm / 10;
      const gaWeeksFloat = Math.exp(
        1.684969 +
          0.315646 * c -
          0.049306 * c * c +
          0.004057 * c * c * c -
          0.000120456 * c * c * c * c
      );
      const totalDays = Math.round(gaWeeksFloat * 7);
      const w = Math.floor(totalDays / 7);
      const d = totalDays % 7;
      gaLabel = `${w}${lang === 'en' ? 'w' : 's'}${d > 0 ? `${d}d` : ''}`;
      const eddDate = new Date(Date.now() + (280 - totalDays) * 86_400_000);
      const locale = lang === 'en' ? 'en-US' : lang === 'es' ? 'es-ES' : 'pt-BR';
      eddLabel = eddDate.toLocaleDateString(locale);
    }

    const summaryText = isValidCrl
      ? `${tr('Datação por CCN', 'CRL Dating', 'Datación por LCC')} (${fmt(crlMm!)} mm): IG ${gaLabel} · ${tr('DPP', 'EDD', 'FPP')} ${eddLabel}`
      : '';

    return (
      <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
        {renderUnitHeader(
          tr(
            'Calculadora de Datação por CCN (Hadlock)',
            'CRL Gestational Age & EDD Calculator',
            'Calculadora de Edad Gestacional por LCC'
          ),
          Boolean(crl)
        )}

        <div className="max-w-xs">
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
            {tr('CCN / CRL medido', 'Measured CRL', 'LCC medido')} ({unit})
          </label>
          <input
            type="text"
            inputMode="decimal"
            value={crl}
            onChange={(e) => setCrl(e.target.value)}
            placeholder={unit === 'mm' ? '45' : '4,5'}
            className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
          />
        </div>

        {isValidCrl ? (
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800/70 space-y-1">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {tr('IG estimada:', 'Estimated GA:', 'EG estimada:')}{' '}
                  <span className="text-teal-700 dark:text-cyan-400">{gaLabel}</span>
                </p>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {tr('DPP (a partir de hoje):', 'EDD (from today):', 'FPP (desde hoy):')}{' '}
                  <strong>{eddLabel}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopyText(summaryText)}
                className="px-2 py-1 rounded-md text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1 shrink-0"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? tr('Copiado', 'Copied', 'Copiado') : tr('Copiar', 'Copy', 'Copiar')}</span>
              </button>
            </div>
          </div>
        ) : crlMm !== null ? (
          <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
            {tr(
              'A fórmula de datação por CCN é validada para valores entre 2 e 84 mm (5s5d a 14s0d).',
              'CRL dating is validated for values between 2 and 84 mm (5w5d to 14w0d).',
              'La fórmula por LCC está validada entre 2 y 84 mm (5s5d a 14s0d).'
            )}
          </p>
        ) : (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {tr(
              'Digite o CCN (2 a 84 mm) para obter a Idade Gestacional e a Data Provável do Parto.',
              'Enter CRL (2–84 mm) to calculate Gestational Age and Estimated Due Date.',
              'Ingrese el LCC (2–84 mm) para calcular la Edad Gestacional y Fecha Probable de Parto.'
            )}
          </p>
        )}
      </div>
    );
  }

  // =========================================================================
  // 0B-2. INDIVIDUAL BIOMETRY DATING (HADLOCK 1984: BPD / HC / AC / FL)
  // =========================================================================
  if (
    calculatorType === 'fetal_bpd' ||
    calculatorType === 'fetal_hc' ||
    calculatorType === 'fetal_ac' ||
    calculatorType === 'fetal_fl'
  ) {
    const paramKey: BiometryParam =
      calculatorType === 'fetal_bpd'
        ? 'bpd'
        : calculatorType === 'fetal_hc'
          ? 'hc'
          : calculatorType === 'fetal_ac'
            ? 'ac'
            : 'fl';
    const cfg = BIOMETRY_GA_CONFIG[paramKey];
    const rawVal =
      paramKey === 'bpd' ? bpd : paramKey === 'hc' ? hc : paramKey === 'ac' ? ac : fl;
    const setRawVal =
      paramKey === 'bpd'
        ? setBpd
        : paramKey === 'hc'
          ? setHc
          : paramKey === 'ac'
            ? setAc
            : setFl;

    const parsed = parseNum(rawVal);
    const valCm = parsed !== null ? toCm(parsed) : null;
    const gaWeeksFloat = valCm !== null ? calcBiometryGaWeeks(paramKey, valCm) : null;
    const gaLabel = gaWeeksFloat !== null ? formatGaWeeksDays(gaWeeksFloat, lang) : '';
    const eddLabel = gaWeeksFloat !== null ? formatEddFromGaWeeks(gaWeeksFloat, lang) : '';

    const measuredDisplay =
      parsed !== null
        ? unit === 'mm'
          ? `${fmt(parsed)} mm`
          : `${fmt(parsed)} cm`
        : '';

    const summaryText =
      gaWeeksFloat !== null
        ? `${cfg.code[lang]} ${measuredDisplay}: ${tr('IG estimada', 'Est. GA', 'EG estimada')} ${gaLabel} (Hadlock) · ${tr('DPP', 'EDD', 'FPP')} ${eddLabel}`
        : '';

    const rangeMinDisplay =
      unit === 'mm' ? `${Math.round(cfg.minCm * 10)} mm` : `${fmt(cfg.minCm)} cm`;
    const rangeMaxDisplay =
      unit === 'mm' ? `${Math.round(cfg.maxCm * 10)} mm` : `${fmt(cfg.maxCm)} cm`;

    return (
      <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
        {renderUnitHeader(
          tr(
            `Idade Gestacional por ${cfg.code.pt} (Hadlock)`,
            `Gestational Age by ${cfg.code.en} (Hadlock)`,
            `Edad Gestacional por ${cfg.code.es} (Hadlock)`
          ),
          Boolean(rawVal)
        )}

        <div className="max-w-xs">
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
            {cfg.fullName[lang]} ({unit})
          </label>
          <input
            type="text"
            inputMode="decimal"
            value={rawVal}
            onChange={(e) => setRawVal(e.target.value)}
            placeholder={unit === 'mm' ? cfg.placeholderMm : cfg.placeholderCm}
            className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
          />
        </div>

        {gaWeeksFloat !== null ? (
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800/70 space-y-1">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {tr('IG estimada:', 'Estimated GA:', 'EG estimada:')}{' '}
                  <span className="text-teal-700 dark:text-cyan-400">{gaLabel}</span>
                </p>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {tr('DPP (a partir de hoje):', 'EDD (from today):', 'FPP (desde hoy):')}{' '}
                  <strong>{eddLabel}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopyText(summaryText)}
                className="px-2 py-1 rounded-md text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1 shrink-0"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? tr('Copiado', 'Copied', 'Copiado') : tr('Copiar', 'Copy', 'Copiar')}</span>
              </button>
            </div>
          </div>
        ) : valCm !== null ? (
          <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
            {tr(
              `Informe um valor de ${cfg.code.pt} entre ${rangeMinDisplay} e ${rangeMaxDisplay} (Hadlock 2º–3º trimestre).`,
              `Enter a ${cfg.code.en} value between ${rangeMinDisplay} and ${rangeMaxDisplay} (Hadlock 2nd–3rd trimester).`,
              `Ingrese un valor de ${cfg.code.es} entre ${rangeMinDisplay} y ${rangeMaxDisplay} (Hadlock 2.º–3.er trimestre).`
            )}
          </p>
        ) : (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {tr(
              `Digite o valor medido de ${cfg.code.pt} (${rangeMinDisplay} a ${rangeMaxDisplay}) para calcular a Idade Gestacional em semanas e dias.`,
              `Enter the measured ${cfg.code.en} (${rangeMinDisplay}–${rangeMaxDisplay}) to calculate Gestational Age in weeks and days.`,
              `Ingrese el valor medido de ${cfg.code.es} (${rangeMinDisplay} a ${rangeMaxDisplay}) para calcular la Edad Gestacional en semanas y días.`
            )}
          </p>
        )}
      </div>
    );
  }

  // =========================================================================
  // 0C. AMNIOTIC FLUID INDEX (AFI - 4 QUADRANTS)
  // =========================================================================
  if (calculatorType === 'fetal_afi') {
    const v1 = parseNum(q1);
    const v2 = parseNum(q2);
    const v3 = parseNum(q3);
    const v4 = parseNum(q4);
    const hasAll = Boolean(v1 && v2 && v3 && v4);
    const afiCm = hasAll ? toCm(v1!) + toCm(v2!) + toCm(v3!) + toCm(v4!) : null;
    const hasAny = Boolean(q1 || q2 || q3 || q4);

    const afiStatus =
      afiCm === null
        ? null
        : afiCm < 5.0
          ? {
              tone: 'text-rose-600 dark:text-rose-400',
              label: tr(
                'Oligoidrâmnio (ILA < 5,0 cm)',
                'Oligohydramnios (AFI < 5.0 cm)',
                'Oligohidramnios (ILA < 5,0 cm)'
              ),
            }
          : afiCm < 8.0
            ? {
                tone: 'text-amber-600 dark:text-amber-400',
                label: tr(
                  'Líquido amniótico limítrofe / reduzido (5,0–7,9 cm)',
                  'Borderline / low-normal AFI (5.0–7.9 cm)',
                  'Líquido amniótico limítrofe / reducido (5,0–7,9 cm)'
                ),
              }
            : afiCm <= 24.0
              ? {
                  tone: 'text-emerald-600 dark:text-emerald-400',
                  label: tr(
                    afiCm > 18.0
                      ? 'Normal alto / limítrofe superior (18,1–24,0 cm)'
                      : 'Volume amniótico normal (8,0–18,0 cm)',
                    afiCm > 18.0
                      ? 'High-normal / borderline elevated (18.1–24.0 cm)'
                      : 'Normal amniotic fluid volume (8.0–18.0 cm)',
                    afiCm > 18.0
                      ? 'Normal alto / limítrofe superior (18,1–24,0 cm)'
                      : 'Volumen amniótico normal (8,0–18,0 cm)'
                  ),
                }
              : {
                  tone: 'text-rose-600 dark:text-rose-400',
                  label: tr(
                    'Polidrâmnio (ILA > 24,0 cm)',
                    'Polyhydramnios (AFI > 24.0 cm)',
                    'Polihidramnios (ILA > 24,0 cm)'
                  ),
                };

    const summaryText =
      afiCm !== null && afiStatus
        ? `ILA: ${fmt(afiCm)} cm (${afiStatus.label})`
        : '';

    return (
      <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
        {renderUnitHeader(
          tr(
            'Calculadora de ILA (4 Quadrantes)',
            'AFI 4-Quadrant Calculator',
            'Calculadora de ILA (4 Cuadrantes)'
          ),
          hasAny
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { label: tr('QSD (Q1)', 'RUQ (Q1)', 'CSD (C1)'), val: q1, set: setQ1 },
            { label: tr('QSE (Q2)', 'LUQ (Q2)', 'CSI (C2)'), val: q2, set: setQ2 },
            { label: tr('QID (Q3)', 'RLQ (Q3)', 'CID (C3)'), val: q3, set: setQ3 },
            { label: tr('QIE (Q4)', 'LLQ (Q4)', 'CII (C4)'), val: q4, set: setQ4 },
          ].map((slot) => (
            <div key={slot.label}>
              <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                {slot.label} ({unit})
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={slot.val}
                onChange={(e) => slot.set(e.target.value)}
                placeholder={unit === 'mm' ? '35' : '3,5'}
                className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
              />
            </div>
          ))}
        </div>

        {afiCm !== null && afiStatus ? (
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800/70 space-y-1">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  ILA: {fmt(afiCm)} cm
                </p>
                <p className={`text-xs font-semibold ${afiStatus.tone}`}>
                  {afiStatus.label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopyText(summaryText)}
                className="px-2 py-1 rounded-md text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1 shrink-0"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? tr('Copiado', 'Copied', 'Copiado') : tr('Copiar', 'Copy', 'Copiar')}</span>
              </button>
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {tr(
              'Informe os 4 bolsões verticais livres de cordão/partes fetais para somar o ILA.',
              'Enter all 4 cord-free vertical fluid pockets to calculate total AFI.',
              'Ingrese los 4 bolsillos verticales libres de cordón para sumar el ILA.'
            )}
          </p>
        )}
      </div>
    );
  }

  // =========================================================================
  // 0D. CEREBROPLACENTAL RATIO (CPR = MCA PI / UA PI)
  // =========================================================================
  if (calculatorType === 'fetal_cpr') {
    const vMca = parseNum(mcaPi);
    const vUa = parseNum(uaPi);
    const cpr = vMca !== null && vUa !== null ? vMca / vUa : null;
    const isCentralized = cpr !== null && cpr < 1.0;
    const hasAny = Boolean(mcaPi || uaPi);

    const summaryText =
      cpr !== null
        ? `${tr('Relação Cérebro-Placentária (RCP)', 'Cerebroplacental Ratio (CPR)', 'Índice Cerebroplacentario (RCP)')}: ${fmt(cpr, 2)} (${
            isCentralized
              ? tr('Centralização fetal < 1,0', 'Brain-sparing redistribution < 1.0', 'Redistribución fetal < 1,0')
              : tr('Normal ≥ 1,0', 'Normal ≥ 1.0', 'Normal ≥ 1,0')
          })`
        : '';

    return (
      <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
        {renderUnitHeader(
          tr(
            'Calculadora da Relação Cérebro-Placentária (RCP)',
            'Cerebroplacental Ratio (CPR) Calculator',
            'Calculadora del Índice Cerebroplacentario (RCP)'
          ),
          hasAny,
          false
        )}

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
              {tr('IP Art. Cerebral Média (ACM)', 'MCA PI', 'IP Art. Cerebral Media (ACM)')}
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={mcaPi}
              onChange={(e) => setMcaPi(e.target.value)}
              placeholder="1,60"
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
              {tr('IP Art. Umbilical (AU)', 'Umbilical Artery PI', 'IP Art. Umbilical (AU)')}
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={uaPi}
              onChange={(e) => setUaPi(e.target.value)}
              placeholder="0,95"
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
        </div>

        {cpr !== null ? (
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800/70 space-y-1">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  RCP: {fmt(cpr, 2)}
                </p>
                <p
                  className={`text-xs font-semibold ${
                    isCentralized
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {isCentralized
                    ? tr(
                        'Abaixo de 1,0 — Sugestivo de centralização hemodinâmica fetal',
                        'Below 1.0 — Suggests fetal brain-sparing redistribution',
                        'Menor de 1,0 — Sugestivo de redistribución hemodinámica fetal'
                      )
                    : tr(
                        'Normal (RCP ≥ 1,0)',
                        'Normal (CPR ≥ 1.0)',
                        'Normal (RCP ≥ 1,0)'
                      )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopyText(summaryText)}
                className="px-2 py-1 rounded-md text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1 shrink-0"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? tr('Copiado', 'Copied', 'Copiado') : tr('Copiar', 'Copy', 'Copiar')}</span>
              </button>
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {tr(
              'Informe o IP da ACM e o IP da Artéria Umbilical para calcular RCP = IP ACM / IP AU.',
              'Enter MCA PI and Umbilical Artery PI to calculate CPR = MCA PI / UA PI.',
              'Ingrese el IP de la ACM y de la Arteria Umbilical para calcular RCP = IP ACM / IP AU.'
            )}
          </p>
        )}
      </div>
    );
  }

  // =========================================================================
  // 0E. NUCHAL TRANSLUCENCY (NT) BY CRL (FMF / NICOLAIDES — 1ST TRI MORPHOLOGY)
  // =========================================================================
  if (calculatorType === 'fetal_nt') {
    const vCrl = parseNum(crl);
    const vNt = parseNum(ntVal);
    const crlMm = vCrl ? toMm(vCrl) : null;
    const ntMm = vNt ? toMm(vNt) : null;
    const isCrlInWindow = crlMm !== null && crlMm >= 45 && crlMm <= 84;

    // FMF reference approximation for CRL 45-84 mm: median (p50) & 95th percentile (p95)
    const expectedP50 = isCrlInWindow && crlMm !== null ? 0.56 + 0.0172 * crlMm : null;
    const expectedP95 = isCrlInWindow && crlMm !== null ? 1.24 + 0.0185 * crlMm : null;

    let ntStatus: 'normal' | 'elevated' | 'high' | null = null;
    if (ntMm !== null && expectedP95 !== null) {
      if (ntMm >= 3.5) ntStatus = 'high';
      else if (ntMm >= expectedP95) ntStatus = 'elevated';
      else ntStatus = 'normal';
    }

    const summaryText =
      crlMm !== null && ntMm !== null && expectedP95 !== null
        ? tr(
            `TN: ${fmt(ntMm, 1)} mm para CCN ${fmt(crlMm, 1)} mm (p50: ${fmt(expectedP50!, 1)} mm · p95: ${fmt(expectedP95, 1)} mm) — ${
              ntStatus === 'high'
                ? 'Acentuadamente aumentada (≥ 3,5 mm)'
                : ntStatus === 'elevated'
                ? 'Aumentada (≥ p95)'
                : 'Normal (< p95)'
            }`,
            `NT: ${fmt(ntMm, 1)} mm for CRL ${fmt(crlMm, 1)} mm (p50: ${fmt(expectedP50!, 1)} mm · p95: ${fmt(expectedP95, 1)} mm) — ${
              ntStatus === 'high'
                ? 'Markedly increased (≥ 3.5 mm)'
                : ntStatus === 'elevated'
                ? 'Increased (≥ 95th percentile)'
                : 'Normal (< 95th percentile)'
            }`,
            `TN: ${fmt(ntMm, 1)} mm para LCC ${fmt(crlMm, 1)} mm (p50: ${fmt(expectedP50!, 1)} mm · p95: ${fmt(expectedP95, 1)} mm) — ${
              ntStatus === 'high'
                ? 'Acentuadamente aumentada (≥ 3,5 mm)'
                : ntStatus === 'elevated'
                ? 'Aumentada (≥ p95)'
                : 'Normal (< p95)'
            }`
          )
        : '';

    return (
      <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
        {renderUnitHeader(
          tr(
            'Translucência Nucal por CCN (FMF · 11–13s6d)',
            'Nuchal Translucency by CRL (FMF · 11–13w6d)',
            'Translucencia Nucal por LCC (FMF · 11–13s6d)'
          ),
          Boolean(crl || ntVal)
        )}

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              {tr('CCN / CRL', 'CRL', 'LCC / CRL')} ({unit})
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={crl}
              onChange={(e) => setCrl(e.target.value)}
              placeholder={unit === 'mm' ? '62' : '6,2'}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              {tr('TN medida', 'Measured NT', 'TN medida')} ({unit})
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={ntVal}
              onChange={(e) => setNtVal(e.target.value)}
              placeholder={unit === 'mm' ? '1,6' : '0,16'}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
        </div>

        {crlMm !== null && !isCrlInWindow ? (
          <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
            {tr(
              'O rastreamento da TN pela FMF é válido para CCN entre 45 e 84 mm (11s0d a 13s6d).',
              'FMF NT screening is valid for CRL between 45 and 84 mm (11w0d to 13w6d).',
              'El tamizaje de TN según FMF es válido para LCC entre 45 y 84 mm (11s0d a 13s6d).'
            )}
          </p>
        ) : expectedP50 !== null && expectedP95 !== null ? (
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800/70 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {tr('Referência FMF para CCN', 'FMF reference for CRL', 'Referencia FMF para LCC')}{' '}
                  {fmt(crlMm!, 1)} mm:{' '}
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    p50 {fmt(expectedP50, 1)} mm · p95 {fmt(expectedP95, 1)} mm
                  </span>
                </p>
                {ntMm !== null && ntStatus && (
                  <p
                    className={`text-xs font-bold ${
                      ntStatus === 'high'
                        ? 'text-rose-600 dark:text-rose-400'
                        : ntStatus === 'elevated'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {ntStatus === 'high'
                      ? tr(
                          `TN ${fmt(ntMm, 1)} mm — Acentuadamente aumentada (≥ 3,5 mm · > p99)`,
                          `NT ${fmt(ntMm, 1)} mm — Markedly increased (≥ 3.5 mm · > 99th pct)`,
                          `TN ${fmt(ntMm, 1)} mm — Acentuadamente aumentada (≥ 3,5 mm · > p99)`
                        )
                      : ntStatus === 'elevated'
                      ? tr(
                          `TN ${fmt(ntMm, 1)} mm — Aumentada (≥ p95 de ${fmt(expectedP95, 1)} mm)`,
                          `NT ${fmt(ntMm, 1)} mm — Increased (≥ 95th pct of ${fmt(expectedP95, 1)} mm)`,
                          `TN ${fmt(ntMm, 1)} mm — Aumentada (≥ p95 de ${fmt(expectedP95, 1)} mm)`
                        )
                      : tr(
                          `TN ${fmt(ntMm, 1)} mm — Normal (< p95 de ${fmt(expectedP95, 1)} mm)`,
                          `NT ${fmt(ntMm, 1)} mm — Normal (< 95th pct of ${fmt(expectedP95, 1)} mm)`,
                          `TN ${fmt(ntMm, 1)} mm — Normal (< p95 de ${fmt(expectedP95, 1)} mm)`
                        )}
                  </p>
                )}
              </div>
              {summaryText && (
                <button
                  type="button"
                  onClick={() => handleCopyText(summaryText)}
                  className="px-2 py-1 rounded-md text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1 shrink-0"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  <span>{copied ? tr('Copiado', 'Copied', 'Copiado') : tr('Copiar', 'Copy', 'Copiar')}</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {tr(
              'Informe o CCN (45–84 mm) e a TN medida para obter o p50, o p95 e a classificação FMF.',
              'Enter CRL (45–84 mm) and measured NT to check p50, p95, and FMF classification.',
              'Ingrese el LCC (45–84 mm) y la TN medida para obtener p50, p95 y clasificación FMF.'
            )}
          </p>
        )}
      </div>
    );
  }

  // =========================================================================
  // 0F. UTERINE ARTERY DOPPLER — MEAN PI (1ST & 2ND TRIMESTER MORPHOLOGY)
  // =========================================================================
  if (calculatorType === 'fetal_uterine_pi') {
    const vRight = parseNum(utaRight);
    const vLeft = parseNum(utaLeft);
    const meanPi = vRight !== null && vLeft !== null ? (vRight + vLeft) / 2 : null;
    const p95Cutoff = utaTrimester === 'first' ? 2.35 : 1.45;
    const isElevated = meanPi !== null && meanPi > p95Cutoff;

    const summaryText =
      meanPi !== null
        ? tr(
            `Doppler Artérias Uterinas (${utaTrimester === 'first' ? '1º Tri' : '2º Tri'}): IP D ${fmt(vRight!, 2)} · IP E ${fmt(vLeft!, 2)} · IP Médio: ${fmt(meanPi, 2)} (${
              isElevated
                ? `acima do p95 de ${fmt(p95Cutoff, 2)} — resistência uteroplacentária aumentada`
                : `normal, < ${fmt(p95Cutoff, 2)}`
            })`,
            `Uterine Artery Doppler (${utaTrimester === 'first' ? '1st Tri' : '2nd Tri'}): Right PI ${fmt(vRight!, 2)} · Left PI ${fmt(vLeft!, 2)} · Mean PI: ${fmt(meanPi, 2)} (${
              isElevated
                ? `above 95th pct ${fmt(p95Cutoff, 2)} — increased uteroplacental resistance`
                : `normal, < ${fmt(p95Cutoff, 2)}`
            })`,
            `Doppler Arterias Uterinas (${utaTrimester === 'first' ? '1.er Tri' : '2.º Tri'}): IP D ${fmt(vRight!, 2)} · IP I ${fmt(vLeft!, 2)} · IP Medio: ${fmt(meanPi, 2)} (${
              isElevated
                ? `encima de p95 ${fmt(p95Cutoff, 2)} — resistencia uteroplacentaria aumentada`
                : `normal, < ${fmt(p95Cutoff, 2)}`
            })`
          )
        : '';

    return (
      <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
        {renderUnitHeader(
          tr(
            'IP Médio das Artérias Uterinas (Pré-eclâmpsia)',
            'Mean Uterine Artery PI (Pre-eclampsia Screening)',
            'IP Medio de Arterias Uterinas (Preeclampsia)'
          ),
          Boolean(utaRight || utaLeft),
          false
        )}

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setUtaTrimester('first')}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
              utaTrimester === 'first'
                ? 'bg-teal-700 text-white border-teal-700'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
            }`}
          >
            {tr('1º Tri (11–14s · p95 2,35)', '1st Tri (11–14w · p95 2.35)', '1.er Tri (11–14s · p95 2,35)')}
          </button>
          <button
            type="button"
            onClick={() => setUtaTrimester('second')}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
              utaTrimester === 'second'
                ? 'bg-teal-700 text-white border-teal-700'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
            }`}
          >
            {tr('2º Tri (20–24s · p95 1,45)', '2nd Tri (20–24w · p95 1.45)', '2.º Tri (20–24s · p95 1,45)')}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 items-end">
          <div className="flex flex-col">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1 leading-tight">
              {tr('IP Uterina Direita', 'Right Uterine PI', 'IP Uterina Derecha')}
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={utaRight}
              onChange={(e) => setUtaRight(e.target.value)}
              placeholder={utaTrimester === 'first' ? '1,85' : '1,05'}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
          <div className="flex flex-col">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1 leading-tight">
              {tr('IP Uterina Esquerda', 'Left Uterine PI', 'IP Uterina Izquierda')}
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={utaLeft}
              onChange={(e) => setUtaLeft(e.target.value)}
              placeholder={utaTrimester === 'first' ? '1,95' : '1,12'}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
        </div>

        {meanPi !== null ? (
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800/70">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {tr('IP Médio', 'Mean PI', 'IP Medio')}: {fmt(meanPi, 2)}
                </p>
                <p
                  className={`text-xs font-semibold ${
                    isElevated
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {isElevated
                    ? tr(
                        `Acima do p95 (> ${fmt(p95Cutoff, 2)}) — Resistência uteroplacentária aumentada`,
                        `Above 95th percentile (> ${fmt(p95Cutoff, 2)}) — Increased uteroplacental resistance`,
                        `Por encima de p95 (> ${fmt(p95Cutoff, 2)}) — Resistencia uteroplacentaria aumentada`
                      )
                    : tr(
                        `Normal (≤ ${fmt(p95Cutoff, 2)} para ${utaTrimester === 'first' ? '1º' : '2º'} trimestre)`,
                        `Normal (≤ ${fmt(p95Cutoff, 2)} for ${utaTrimester === 'first' ? '1st' : '2nd'} trimester)`,
                        `Normal (≤ ${fmt(p95Cutoff, 2)} para ${utaTrimester === 'first' ? '1.er' : '2.º'} trimestre)`
                      )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopyText(summaryText)}
                className="px-2 py-1 rounded-md text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1 shrink-0"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? tr('Copiado', 'Copied', 'Copiado') : tr('Copiar', 'Copy', 'Copiar')}</span>
              </button>
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {tr(
              'Informe o IP das artérias uterinas direita e esquerda para calcular o IP médio = (D + E) / 2.',
              'Enter right and left uterine artery PI to calculate Mean PI = (R + L) / 2.',
              'Ingrese el IP de las arterias uterinas derecha e izquierda para calcular el IP medio = (D + I) / 2.'
            )}
          </p>
        )}
      </div>
    );
  }

  // =========================================================================
  // 0G. FETAL MORPHOLOGICAL RATIOS & TCD (2ND TRIMESTER ANATOMY)
  // =========================================================================
  if (calculatorType === 'fetal_morph_ratios') {
    const vBpd = parseNum(bpd);
    const vOfd = parseNum(ofd);
    const vHc = parseNum(hc);
    const vAc = parseNum(ac);
    const vFl = parseNum(fl);
    const vTcd = parseNum(tcd);

    const bpdMm = vBpd ? toMm(vBpd) : null;
    const ofdMm = vOfd ? toMm(vOfd) : null;
    const hcMm = vHc ? toMm(vHc) : null;
    const acMm = vAc ? toMm(vAc) : null;
    const flMm = vFl ? toMm(vFl) : null;
    const tcdMm = vTcd ? toMm(vTcd) : null;

    const cephalicIndex = bpdMm && ofdMm ? (bpdMm / ofdMm) * 100 : null;
    const hcAcRatio = hcMm && acMm ? hcMm / acMm : null;
    const flAcPct = flMm && acMm ? (flMm / acMm) * 100 : null;
    const tcdEstWeeks = tcdMm !== null && tcdMm >= 14 && tcdMm <= 24 ? tcdMm : null;

    const results: Array<{ label: string; value: string; status: 'normal' | 'alert'; detail: string }> = [];

    if (cephalicIndex !== null) {
      const isLow = cephalicIndex < 70;
      const isHigh = cephalicIndex > 86;
      results.push({
        label: tr('Índice Cefálico (DBP/DOF)', 'Cephalic Index (BPD/OFD)', 'Índice Cefálico (DBP/DOF)'),
        value: `${fmt(cephalicIndex, 1)}%`,
        status: isLow || isHigh ? 'alert' : 'normal',
        detail: isLow
          ? tr('Dolicocefalia (< 70%)', 'Dolichocephaly (< 70%)', 'Dolicocefalia (< 70%)')
          : isHigh
          ? tr('Braquicefalia (> 86%)', 'Brachycephaly (> 86%)', 'Braquicefalia (> 86%)')
          : tr('Normal (70–86%)', 'Normal (70–86%)', 'Normal (70–86%)'),
      });
    }

    if (hcAcRatio !== null) {
      const isOut = hcAcRatio < 1.07 || hcAcRatio > 1.22;
      results.push({
        label: tr('Relação CC / CA', 'HC / AC Ratio', 'Relación CC / CA'),
        value: fmt(hcAcRatio, 2),
        status: isOut ? 'alert' : 'normal',
        detail: isOut
          ? tr('Fora da faixa habitual do 2º tri (1,07–1,22)', 'Outside typical 2nd tri range (1.07–1.22)', 'Fuera del rango habitual del 2.º tri (1,07–1,22)')
          : tr('Proporcional (1,07–1,22 no 2º tri)', 'Proportional (1.07–1.22 in 2nd tri)', 'Proporcional (1,07–1,22 en 2.º tri)'),
      });
    }

    if (flAcPct !== null) {
      const isLow = flAcPct < 20;
      const isHigh = flAcPct > 24;
      results.push({
        label: tr('Relação CF / CA', 'FL / AC Ratio', 'Relación LF / CA'),
        value: `${fmt(flAcPct, 1)}%`,
        status: isLow || isHigh ? 'alert' : 'normal',
        detail: isLow
          ? tr('< 20% (avaliar macrossomia / desproporção)', '< 20% (evaluate macrosomia / disproportion)', '< 20% (evaluar macrosomía / desproporción)')
          : isHigh
          ? tr('> 24% (avaliar RCIU assimétrica)', '> 24% (evaluate asymmetric FGR)', '> 24% (evaluar RCIU asimétrica)')
          : tr('Normal (20–24%)', 'Normal (20–24%)', 'Normal (20–24%)'),
      });
    }

    if (tcdMm !== null) {
      results.push({
        label: tr('Diâmetro Transcerebelar (DTC)', 'Transcerebellar Diameter (TCD)', 'Diámetro Transcerebeloso (DTC)'),
        value: `${fmt(tcdMm, 1)} mm`,
        status: 'normal',
        detail:
          tcdEstWeeks !== null
            ? tr(
                `Compatível com ~${fmt(tcdEstWeeks, 1)} semanas (regra 1 mm ≈ 1 sem entre 14–24s)`,
                `Consistent with ~${fmt(tcdEstWeeks, 1)} weeks (1 mm ≈ 1 wk between 14–24w)`,
                `Compatible con ~${fmt(tcdEstWeeks, 1)} semanas (regla 1 mm ≈ 1 sem entre 14–24s)`
              )
            : tr(
                'Regra linear 1 mm ≈ 1 sem aplica-se entre 14 e 24 mm',
                'Linear 1 mm ≈ 1 wk rule applies between 14 and 24 mm',
                'La regla lineal 1 mm ≈ 1 sem aplica entre 14 y 24 mm'
              ),
      });
    }

    const summaryText = results
      .map((r) => `${r.label}: ${r.value} (${r.detail})`)
      .join(' · ');

    return (
      <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
        {renderUnitHeader(
          tr(
            'Índices Morfológicos Fetais (2º Trimestre)',
            'Fetal Morphological Indices (2nd Trimester)',
            'Índices Morfológicos Fetales (2.º Trimestre)'
          ),
          Boolean(bpd || ofd || hc || ac || fl || tcd)
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 items-end">
          <div className="flex flex-col">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1 leading-tight">
              {tr('DBP', 'BPD', 'DBP')} ({unit})
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={bpd}
              onChange={(e) => setBpd(e.target.value)}
              placeholder={unit === 'mm' ? '52' : '5,2'}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
          <div className="flex flex-col">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1 leading-tight">
              {tr('DOF', 'OFD', 'DOF')} ({unit})
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={ofd}
              onChange={(e) => setOfd(e.target.value)}
              placeholder={unit === 'mm' ? '66' : '6,6'}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
          <div className="flex flex-col">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1 leading-tight">
              {tr('CC', 'HC', 'CC')} ({unit})
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={hc}
              onChange={(e) => setHc(e.target.value)}
              placeholder={unit === 'mm' ? '195' : '19,5'}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
          <div className="flex flex-col">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1 leading-tight">
              {tr('CA', 'AC', 'CA')} ({unit})
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={ac}
              onChange={(e) => setAc(e.target.value)}
              placeholder={unit === 'mm' ? '170' : '17,0'}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
          <div className="flex flex-col">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1 leading-tight">
              {tr('CF', 'FL', 'LF')} ({unit})
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={fl}
              onChange={(e) => setFl(e.target.value)}
              placeholder={unit === 'mm' ? '37' : '3,7'}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
          <div className="flex flex-col">
            <label
              title={tr('Diâmetro Transcerebelar (Cerebelo)', 'Transcerebellar Diameter (Cerebellum)', 'Diámetro Transcerebeloso (Cerebelo)')}
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1 leading-tight"
            >
              {tr('DTC', 'TCD', 'DTC')} ({unit})
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={tcd}
              onChange={(e) => setTcd(e.target.value)}
              placeholder={unit === 'mm' ? '22' : '2,2'}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
        </div>

        {results.length > 0 ? (
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800/70 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1.5 flex-1">
                {results.map((r) => (
                  <div key={r.label} className="text-xs">
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {r.label}: {r.value}
                    </span>{' '}
                    <span
                      className={`font-semibold ${
                        r.status === 'alert'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      — {r.detail}
                    </span>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => handleCopyText(summaryText)}
                className="px-2 py-1 rounded-md text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1 shrink-0"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? tr('Copiado', 'Copied', 'Copiado') : tr('Copiar', 'Copy', 'Copiar')}</span>
              </button>
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {tr(
              'Preencha qualquer par de medidas (DBP+DOF, CC+CA, CF+CA ou DTC) para calcular automaticamente os índices morfológicos.',
              'Enter any pair of measurements (BPD+OFD, HC+AC, FL+AC, or TCD) to calculate morphological ratios automatically.',
              'Ingrese cualquier par de medidas (DBP+DOF, CC+CA, LF+CA o DTC) para calcular automáticamente los índices morfológicos.'
            )}
          </p>
        )}
      </div>
    );
  }

  // =========================================================================
  // 1. FETAL WEIGHT & BIOMETRIC GESTATIONAL AGE CALCULATOR (HADLOCK)
  // =========================================================================
  if (calculatorType === 'fetal_weight') {
    const vBpd = parseNum(bpd);
    const vHc = parseNum(hc);
    const vAc = parseNum(ac);
    const vFl = parseNum(fl);

    const bpdCm = vBpd ? toCm(vBpd) : null;
    const hcCm = vHc ? toCm(vHc) : null;
    const acCm = vAc ? toCm(vAc) : null;
    const flCm = vFl ? toCm(vFl) : null;

    const gaBpd = bpdCm ? calcBiometryGaWeeks('bpd', bpdCm) : null;
    const gaHc = hcCm ? calcBiometryGaWeeks('hc', hcCm) : null;
    const gaAc = acCm ? calcBiometryGaWeeks('ac', acCm) : null;
    const gaFl = flCm ? calcBiometryGaWeeks('fl', flCm) : null;

    const individualGas: Array<{ code: string; weeks: number; label: string }> = [];
    if (gaBpd !== null) {
      individualGas.push({
        code: BIOMETRY_GA_CONFIG.bpd.code[lang],
        weeks: gaBpd,
        label: formatGaWeeksDays(gaBpd, lang),
      });
    }
    if (gaHc !== null) {
      individualGas.push({
        code: BIOMETRY_GA_CONFIG.hc.code[lang],
        weeks: gaHc,
        label: formatGaWeeksDays(gaHc, lang),
      });
    }
    if (gaAc !== null) {
      individualGas.push({
        code: BIOMETRY_GA_CONFIG.ac.code[lang],
        weeks: gaAc,
        label: formatGaWeeksDays(gaAc, lang),
      });
    }
    if (gaFl !== null) {
      individualGas.push({
        code: BIOMETRY_GA_CONFIG.fl.code[lang],
        weeks: gaFl,
        label: formatGaWeeksDays(gaFl, lang),
      });
    }

    const compositeGaWeeks =
      individualGas.length > 0
        ? individualGas.reduce((acc, item) => acc + item.weeks, 0) / individualGas.length
        : null;
    const compositeGaLabel =
      compositeGaWeeks !== null ? formatGaWeeksDays(compositeGaWeeks, lang) : null;
    const compositeEddLabel =
      compositeGaWeeks !== null ? formatEddFromGaWeeks(compositeGaWeeks, lang) : null;

    let efwGrams: number | null = null;
    let formulaUsed = '';

    if (bpdCm && hcCm && acCm && flCm) {
      // Hadlock IV (1985): BPD, HC, AC, FL
      const log10Efw =
        1.3596 +
        0.0064 * hcCm +
        0.0424 * acCm +
        0.174 * flCm +
        0.00061 * bpdCm * acCm -
        0.00386 * acCm * flCm;
      efwGrams = Math.pow(10, log10Efw);
      formulaUsed = 'Hadlock IV (DBP + CC + CA + CF)';
    } else if (hcCm && acCm && flCm) {
      // Hadlock III (1985): HC, AC, FL
      const log10Efw =
        1.326 -
        0.00326 * acCm * flCm +
        0.0107 * hcCm +
        0.0438 * acCm +
        0.158 * flCm;
      efwGrams = Math.pow(10, log10Efw);
      formulaUsed = 'Hadlock III (CC + CA + CF)';
    } else if (bpdCm && acCm && flCm) {
      // Hadlock II (1985): BPD, AC, FL
      const log10Efw =
        1.335 -
        0.0034 * acCm * flCm +
        0.0316 * bpdCm +
        0.0457 * acCm +
        0.1623 * flCm;
      efwGrams = Math.pow(10, log10Efw);
      formulaUsed = 'Hadlock II (DBP + CA + CF)';
    }

    const hasAny = Boolean(bpd || hc || ac || fl);
    const gaBreakdownText = individualGas.map((g) => `${g.code}: ${g.label}`).join(' · ');
    const summaryParts: string[] = [];
    if (efwGrams) {
      summaryParts.push(
        `${tr('Peso Fetal Estimado', 'Estimated Fetal Weight', 'Peso Fetal Estimado')} (${formulaUsed}): ${Math.round(efwGrams)} g (${fmt(efwGrams / 1000, 2)} kg)`
      );
    }
    if (compositeGaLabel) {
      summaryParts.push(
        `${tr('IG biométrica (Hadlock)', 'Biometric GA (Hadlock)', 'EG biométrica (Hadlock)')}: ${compositeGaLabel}${
          individualGas.length > 1 ? ` (${gaBreakdownText})` : ''
        } · ${tr('DPP', 'EDD', 'FPP')} ${compositeEddLabel}`
      );
    }
    const summaryText = summaryParts.join(' · ');

    return (
      <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
        {renderUnitHeader(
          tr(
            'Calculadora de Peso Fetal & Idade Gestacional (Hadlock)',
            'Fetal Weight & Gestational Age Calculator (Hadlock)',
            'Calculadora de Peso Fetal y Edad Gestacional (Hadlock)'
          ),
          hasAny
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div>
            <label className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              <span>{tr('DBP', 'BPD', 'DBP')} ({unit})</span>
              {gaBpd !== null && (
                <span className="text-[10px] font-bold text-teal-700 dark:text-cyan-400">
                  {formatGaWeeksDays(gaBpd, lang)}
                </span>
              )}
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={bpd}
              onChange={(e) => setBpd(e.target.value)}
              placeholder={unit === 'mm' ? '80' : '8,0'}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
          <div>
            <label className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              <span>{tr('CC', 'HC', 'CC')} ({unit})</span>
              {gaHc !== null && (
                <span className="text-[10px] font-bold text-teal-700 dark:text-cyan-400">
                  {formatGaWeeksDays(gaHc, lang)}
                </span>
              )}
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={hc}
              onChange={(e) => setHc(e.target.value)}
              placeholder={unit === 'mm' ? '295' : '29,5'}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
          <div>
            <label className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              <span>{tr('CA', 'AC', 'CA')} ({unit})</span>
              {gaAc !== null && (
                <span className="text-[10px] font-bold text-teal-700 dark:text-cyan-400">
                  {formatGaWeeksDays(gaAc, lang)}
                </span>
              )}
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={ac}
              onChange={(e) => setAc(e.target.value)}
              placeholder={unit === 'mm' ? '280' : '28,0'}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
          <div>
            <label className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              <span>{tr('CF', 'FL', 'LF')} ({unit})</span>
              {gaFl !== null && (
                <span className="text-[10px] font-bold text-teal-700 dark:text-cyan-400">
                  {formatGaWeeksDays(gaFl, lang)}
                </span>
              )}
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={fl}
              onChange={(e) => setFl(e.target.value)}
              placeholder={unit === 'mm' ? '61' : '6,1'}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
        </div>

        {efwGrams || compositeGaLabel ? (
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800/70 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                {efwGrams && (
                  <div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                      {formulaUsed}
                    </span>
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {Math.round(efwGrams)} g{' '}
                      <span className="text-xs font-semibold text-teal-700 dark:text-cyan-400">
                        ({fmt(efwGrams / 1000, 2)} kg)
                      </span>
                    </p>
                  </div>
                )}

                {compositeGaLabel && (
                  <div className={efwGrams ? 'pt-1 border-t border-slate-100 dark:border-slate-800' : ''}>
                    <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                      {individualGas.length > 1
                        ? tr('IG média (Hadlock):', 'Composite GA (Hadlock):', 'EG media (Hadlock):')
                        : tr('IG estimada (Hadlock):', 'Estimated GA (Hadlock):', 'EG estimada (Hadlock):')}{' '}
                      <span className="text-teal-700 dark:text-cyan-400">{compositeGaLabel}</span>
                      {compositeEddLabel && (
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 ml-2">
                          · {tr('DPP', 'EDD', 'FPP')} {compositeEddLabel}
                        </span>
                      )}
                    </p>
                    {individualGas.length > 1 && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {gaBreakdownText}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleCopyText(summaryText)}
                className="px-2 py-1 rounded-md text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1 shrink-0"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? tr('Copiado', 'Copied', 'Copiado') : tr('Copiar', 'Copy', 'Copiar')}</span>
              </button>
            </div>
            {efwGrams && renderRangeStatus(efwGrams, volMin, volMax, 'g')}
          </div>
        ) : (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {tr(
              'Informe qualquer medida (DBP, CC, CA ou CF) para calcular a IG em semanas; preencha CA + CF + DBP/CC para o Peso Fetal (Hadlock).',
              'Enter any measurement (BPD, HC, AC, or FL) to calculate GA in weeks; add AC + FL + BPD/HC for Fetal Weight (Hadlock).',
              'Ingrese cualquier medida (DBP, CC, CA o LF) para calcular las semanas; complete CA + LF + DBP/CC para el Peso Fetal (Hadlock).'
            )}
          </p>
        )}
      </div>
    );
  }

  // =========================================================================
  // 1B. LIVER CALCULATOR (RIGHT LOBE MCL + LEFT LOBE CC & AP — ALL AGES)
  // =========================================================================
  if (calculatorType === 'liver') {
    const vRight = parseNum(len1);
    const vLeftCc = parseNum(ap1);
    const vLeftAp = parseNum(tr1);

    const rightCm = vRight !== null ? toCm(vRight) : null;
    const leftCcCm = vLeftCc !== null ? toCm(vLeftCc) : null;
    const leftApCm = vLeftAp !== null ? toCm(vLeftAp) : null;

    const rMin = primaryMin ?? 10.0;
    const rMax = primaryMax ?? 15.5;
    const lMin = secondaryMin ?? 5.0;
    const lMax = secondaryMax ?? 10.0;
    const isAdultLiver = !contextLabel;

    const hasAnyLiver = Boolean(len1 || ap1 || tr1);
    const summaryParts: string[] = [];
    if (rightCm !== null) {
      summaryParts.push(
        `${tr('Lobo Direito (LHC)', 'Right Lobe (MCL)', 'Lóbulo Derecho (LMC)')}: ${fmt(rightCm)} cm (${
          rightCm > rMax
            ? tr('aumentado', 'enlarged', 'aumentado')
            : rightCm < rMin
              ? tr('reduzido', 'reduced', 'reducido')
              : tr('normal', 'normal', 'normal')
        })`
      );
    }
    if (leftCcCm !== null) {
      summaryParts.push(
        `${tr('Lobo Esquerdo (CC)', 'Left Lobe (CC)', 'Lóbulo Izquierdo (CC)')}: ${fmt(leftCcCm)} cm (${
          leftCcCm > lMax
            ? tr('aumentado', 'enlarged', 'aumentado')
            : leftCcCm < lMin
              ? tr('reduzido', 'reduced', 'reducido')
              : tr('normal', 'normal', 'normal')
        })`
      );
    }
    if (leftApCm !== null) {
      summaryParts.push(
        `${tr('Lobo Esquerdo (AP)', 'Left Lobe (AP)', 'Lóbulo Izquierdo (AP)')}: ${fmt(leftApCm)} cm`
      );
    }
    const liverSummary = summaryParts.length > 0
      ? `${organTitle}: ${summaryParts.join(' · ')}`
      : '';

    return (
      <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
        {renderUnitHeader(
          tr(
            'Avaliação Hepática — Lobo Direito & Esquerdo',
            'Liver Assessment — Right & Left Lobes',
            'Evaluación Hepática — Lóbulo Derecho e Izquierdo'
          ),
          hasAnyLiver
        )}

        <div className={`grid ${isAdultLiver ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'} gap-2 items-end`}>
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
              {tr('Lobo Direito (LHC)', 'Right Lobe (MCL)', 'Lóbulo Derecho (LMC)')} ({unit})
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={len1}
              onChange={(e) => setLen1(e.target.value)}
              placeholder={unit === 'mm' ? String(Math.round(rMax * 10 - 15)) : fmt(Math.max(rMin, rMax - 1.5))}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
              {tr('Lobo Esquerdo (CC)', 'Left Lobe (CC)', 'Lóbulo Izquierdo (CC)')} ({unit})
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={ap1}
              onChange={(e) => setAp1(e.target.value)}
              placeholder={unit === 'mm' ? String(Math.round(lMax * 10 - 10)) : fmt(Math.max(lMin, lMax - 1.0))}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
          {isAdultLiver && (
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                {tr('Lobo Esquerdo (AP)', 'Left Lobe (AP)', 'Lóbulo Izquierdo (AP)')} ({unit})
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={tr1}
                onChange={(e) => setTr1(e.target.value)}
                placeholder={unit === 'mm' ? '55' : '5,5'}
                className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
              />
            </div>
          )}
        </div>

        {rightCm !== null || leftCcCm !== null || leftApCm !== null ? (
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800/70 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1.5 flex-1">
                {rightCm !== null && (
                  <div className="space-y-0.5">
                    <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                      {tr('Lobo Direito (LHC):', 'Right Lobe (MCL):', 'Lóbulo Derecho (LMC):')}{' '}
                      <span className="text-teal-700 dark:text-cyan-400">{fmt(rightCm)} cm</span>
                    </p>
                    {renderRangeStatus(rightCm, rMin, rMax, 'cm')}
                  </div>
                )}

                {leftCcCm !== null && (
                  <div className={`space-y-0.5 ${rightCm !== null ? 'pt-1.5 border-t border-slate-100 dark:border-slate-800' : ''}`}>
                    <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                      {tr('Lobo Esquerdo (CC):', 'Left Lobe (CC):', 'Lóbulo Izquierdo (CC):')}{' '}
                      <span className="text-teal-700 dark:text-cyan-400">{fmt(leftCcCm)} cm</span>
                    </p>
                    {renderRangeStatus(leftCcCm, lMin, lMax, 'cm')}
                  </div>
                )}

                {leftApCm !== null && isAdultLiver && (
                  <div className="space-y-0.5 pt-1.5 border-t border-slate-100 dark:border-slate-800">
                    <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                      {tr('Lobo Esquerdo (AP):', 'Left Lobe (AP):', 'Lóbulo Izquierdo (AP):')}{' '}
                      <span className="text-teal-700 dark:text-cyan-400">{fmt(leftApCm)} cm</span>
                    </p>
                    {renderRangeStatus(leftApCm, 0, 7.0, 'cm')}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleCopyText(liverSummary)}
                className="px-2 py-1 rounded-md text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1 shrink-0"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? tr('Copiado', 'Copied', 'Copiado') : tr('Copiar', 'Copy', 'Copiar')}</span>
              </button>
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {tr(
              `Informe o Lobo Direito (ref. ${fmt(rMin)}–${fmt(rMax)} cm) e/ou o Lobo Esquerdo (ref. ${fmt(lMin)}–${fmt(lMax)} cm) para avaliação automática.`,
              `Enter Right Lobe (ref. ${fmt(rMin)}–${fmt(rMax)} cm) and/or Left Lobe (ref. ${fmt(lMin)}–${fmt(lMax)} cm) for automatic assessment.`,
              `Ingrese el Lóbulo Derecho (ref. ${fmt(rMin)}–${fmt(rMax)} cm) y/o Izquierdo (ref. ${fmt(lMin)}–${fmt(lMax)} cm) para evaluación automática.`
            )}
          </p>
        )}
      </div>
    );
  }

  // =========================================================================
  // 2. VOLUME / WEIGHT / KIDNEY / TESTICLE / UTERUS / SPLEEN / THYROID / PROSTATE / BLADDER
  // =========================================================================
  const isThyroid = calculatorType === 'thyroid';
  const isBladder = calculatorType === 'bladder';
  const isSpleen = calculatorType === 'spleen';
  const isProstate = calculatorType === 'prostate';
  const isKidney = calculatorType === 'kidney';
  const isTesticle = calculatorType === 'testicle';
  const isUterusAdult = calculatorType === 'uterus_adult';

  const volumeFactor = isTesticle ? 0.71 : 0.523;
  const hasBilateralSecondRow = isThyroid || isBladder || isKidney || isTesticle;

  const vL1 = parseNum(len1);
  const vA1 = parseNum(ap1);
  const vT1 = parseNum(tr1);
  const hasPrimary = Boolean(vL1 && vA1 && vT1);
  const vol1 = hasPrimary ? toCm(vL1!) * toCm(vA1!) * toCm(vT1!) * volumeFactor : null;
  const ellipsoidVol1 = hasPrimary && isTesticle ? toCm(vL1!) * toCm(vA1!) * toCm(vT1!) * 0.523 : null;

  const vL2 = parseNum(len2);
  const vA2 = parseNum(ap2);
  const vT2 = parseNum(tr2);
  const hasSecondary = Boolean(vL2 && vA2 && vT2);
  const vol2 = hasSecondary ? toCm(vL2!) * toCm(vA2!) * toCm(vT2!) * volumeFactor : null;
  const ellipsoidVol2 = hasSecondary && isTesticle ? toCm(vL2!) * toCm(vA2!) * toCm(vT2!) * 0.523 : null;

  const hasAny = Boolean(len1 || ap1 || tr1 || len2 || ap2 || tr2);

  const totalThyroidVol = isThyroid && vol1 !== null ? vol1 + (vol2 ?? 0) : null;
  const totalRenalVol = isKidney && vol1 !== null && vol2 !== null ? vol1 + vol2 : null;
  const bilateralAsymmetryPct =
    (isKidney || isTesticle) && vol1 !== null && vol2 !== null && Math.max(vol1, vol2) > 0
      ? (Math.abs(vol1 - vol2) / Math.max(vol1, vol2)) * 100
      : null;

  const splenicIndex =
    isSpleen && hasPrimary ? toCm(vL1!) * toCm(vA1!) * toCm(vT1!) : null;
  const postVoidPct =
    isBladder && vol1 !== null && vol2 !== null && vol1 > 0
      ? (vol2 / vol1) * 100
      : null;

  const uterusProfile = isUterusAdult ? UTERUS_PARITY_PROFILES[uterusParity] : null;
  const activeVolMin = uterusProfile ? uterusProfile.volMin : volMin;
  const activeVolMax = uterusProfile ? uterusProfile.volMax : volMax;
  const uterusLenCm = isUterusAdult && vL1 !== null ? toCm(vL1) : null;

  const primaryDisplayVol = isThyroid ? totalThyroidVol : vol1;
  const weightGrams =
    primaryDisplayVol !== null && density
      ? primaryDisplayVol * density
      : null;
  const weightGrams2 =
    vol2 !== null && density
      ? vol2 * density
      : null;

  const primaryAxisPlaceholder = (cmDefault: string, mmDefault: string) =>
    unit === 'mm' ? mmDefault : cmDefault;

  let copySummary = '';
  if (isThyroid && totalThyroidVol !== null) {
    copySummary = `${organTitle}: ${
      vol2 !== null
        ? `${tr('Lobo D', 'R Lobe', 'Lób. D')} ${fmt(vol1!)} mL + ${tr('Lobo E', 'L Lobe', 'Lób. I')} ${fmt(vol2)} mL = `
        : ''
    }${fmt(totalThyroidVol)} mL (~${fmt(totalThyroidVol * (density ?? 1))} g)`;
  } else if (isKidney && (vol1 !== null || vol2 !== null)) {
    const parts: string[] = [];
    if (vol1 !== null) parts.push(`${tr('Rim Direito', 'Right Kidney', 'Riñón Derecho')}: ${fmt(vol1)} ${volUnit}`);
    if (vol2 !== null) parts.push(`${tr('Rim Esquerdo', 'Left Kidney', 'Riñón Izquierdo')}: ${fmt(vol2)} ${volUnit}`);
    if (totalRenalVol !== null && bilateralAsymmetryPct !== null) {
      parts.push(
        `${tr('Total', 'Total', 'Total')}: ${fmt(totalRenalVol)} ${volUnit} · ${tr('Assimetria', 'Asymmetry', 'Asimetría')}: ${fmt(bilateralAsymmetryPct, 0)}%`
      );
    }
    copySummary = `${organTitle}: ${parts.join(' · ')}`;
  } else if (isTesticle && (vol1 !== null || vol2 !== null)) {
    const parts: string[] = [];
    if (vol1 !== null) parts.push(`${tr('Testículo D', 'Right Testis', 'Testículo D')}: ${fmt(vol1, vol1 < 2 ? 2 : 1)} mL (Lambert)`);
    if (vol2 !== null) parts.push(`${tr('Testículo E', 'Left Testis', 'Testículo I')}: ${fmt(vol2, vol2 < 2 ? 2 : 1)} mL (Lambert)`);
    if (bilateralAsymmetryPct !== null) {
      parts.push(`${tr('Assimetria', 'Asymmetry', 'Asimetría')}: ${fmt(bilateralAsymmetryPct, 0)}%`);
    }
    copySummary = `${organTitle}: ${parts.join(' · ')}`;
  } else if (isUterusAdult && vol1 !== null && uterusProfile) {
    copySummary = `${tr('Útero', 'Uterus', 'Útero')} (${uterusProfile.label[lang]}): ${fmt(vol1)} cm³${
      weightGrams !== null ? ` (~${fmt(weightGrams)} g)` : ''
    }${uterusLenCm !== null ? ` · ${tr('Comp.', 'Len.', 'Long.')} ${fmt(uterusLenCm)} cm` : ''}`;
  } else if (isBladder && vol1 !== null) {
    copySummary = `${organTitle}: ${tr('Pré-miccional', 'Pre-void', 'Premiccional')} ${fmt(vol1)} mL${
      vol2 !== null
        ? ` · ${tr('Resíduo pós-miccional', 'Post-void residual', 'Residuo posmiccional')} ${fmt(vol2)} mL (${fmt(postVoidPct ?? 0, 0)}%)`
        : ''
    }`;
  } else if (isSpleen && vol1 !== null && splenicIndex !== null) {
    copySummary = `${organTitle}: ${tr('Índice Esplênico', 'Splenic Index', 'Índice Esplénico')} ${fmt(splenicIndex, 0)} · ${tr('Volume', 'Volume', 'Volumen')} ${fmt(vol1)} ${volUnit}${
      weightGrams !== null ? ` (~${fmt(weightGrams)} g)` : ''
    }`;
  } else if (vol1 !== null) {
    copySummary = `${organTitle}: ${fmt(vol1)} ${volUnit}${
      weightGrams !== null ? ` (~${fmt(weightGrams)} g)` : ''
    }`;
  }

  const hasResult = isKidney || isTesticle ? vol1 !== null || vol2 !== null : primaryDisplayVol !== null;

  return (
    <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
      {renderUnitHeader(
        isThyroid
          ? tr(
              'Calculadora de Volume & Peso Tireoidiano',
              'Thyroid Volume & Weight Calculator',
              'Calculadora de Volumen y Peso Tiroideo'
            )
          : isKidney
            ? tr(
                'Calculadora de Volume Renal Bilateral',
                'Bilateral Renal Volume Calculator',
                'Calculadora de Volumen Renal Bilateral'
              )
            : isTesticle
              ? tr(
                  'Calculadora de Volume Testicular (Lambert)',
                  'Testicular Volume Calculator (Lambert)',
                  'Calculadora de Volumen Testicular (Lambert)'
                )
              : isUterusAdult
                ? tr(
                    'Calculadora de Volume Uterino por Paridade',
                    'Uterine Volume Calculator by Parity',
                    'Calculadora de Volumen Uterino por Paridad'
                  )
                : isBladder
                  ? tr(
                      'Calculadora de Volume Vesical & Resíduo',
                      'Bladder Volume & PVR Calculator',
                      'Calculadora de Volumen Vesical y Residuo'
                    )
                  : isProstate
                    ? tr(
                        'Calculadora de Volume & Peso Prostático',
                        'Prostate Volume & Weight Calculator',
                        'Calculadora de Volumen y Peso Prostático'
                      )
                    : isSpleen
                      ? tr(
                          'Calculadora de Índice Esplênico & Volume',
                          'Splenic Index & Volume Calculator',
                          'Calculadora de Índice Esplénico y Volumen'
                        )
                      : tr(
                          'Calculadora de Volume Elipsoide & Peso',
                          'Ellipsoid Volume & Weight Calculator',
                          'Calculadora de Volumen Elipsoide y Peso'
                        ),
        hasAny
      )}

      {/* Parity selector for adult uterus */}
      {isUterusAdult && uterusProfile && (
        <div className="space-y-1.5">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {tr('Paridade / Status Hormonal', 'Parity / Hormonal Status', 'Paridad / Estado Hormonal')}
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {(Object.keys(UTERUS_PARITY_PROFILES) as UterusParityKey[]).map((key) => {
              const p = UTERUS_PARITY_PROFILES[key];
              const active = uterusParity === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setUterusParity(key)}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors text-center ${
                    active
                      ? 'bg-teal-800 dark:bg-teal-700 text-white border-teal-800 dark:border-teal-600 shadow-xs'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {p.label[lang]}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {tr(
              `Referência (${uterusProfile.label.pt}): Vol ${uterusProfile.volMin}–${uterusProfile.volMax} cm³ · Comp. ${fmt(uterusProfile.lenMin)}–${fmt(uterusProfile.lenMax)} cm`,
              `Reference (${uterusProfile.label.en}): Vol ${uterusProfile.volMin}–${uterusProfile.volMax} cm³ · Len. ${fmt(uterusProfile.lenMin)}–${fmt(uterusProfile.lenMax)} cm`,
              `Referencia (${uterusProfile.label.es}): Vol ${uterusProfile.volMin}–${uterusProfile.volMax} cm³ · Long. ${fmt(uterusProfile.lenMin)}–${fmt(uterusProfile.lenMax)} cm`
            )}
          </p>
        </div>
      )}

      {/* Primary 3-axis row */}
      <div className="space-y-1.5">
        {hasBilateralSecondRow && (
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block">
            {isThyroid
              ? tr('Lobo Direito (ou Único)', 'Right Lobe (or Single)', 'Lóbulo Derecho (o Único)')
              : isKidney
                ? tr('Rim Direito (ou Único)', 'Right Kidney (or Single)', 'Riñón Derecho (o Único)')
                : isTesticle
                  ? tr('Testículo Direito (ou Único)', 'Right Testicle (or Single)', 'Testículo Derecho (o Único)')
                  : tr('Bexiga Pré-Miccional', 'Pre-Void Bladder', 'Vejiga Premiccional')}
          </span>
        )}
        <div className="grid grid-cols-3 gap-2 items-end">
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
              {isSpleen ? tr('Comp. (L)', 'Length (L)', 'Long. (L)') : tr('Comp.', 'Length', 'Long.')} ({unit})
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={len1}
              onChange={(e) => setLen1(e.target.value)}
              placeholder={
                isSpleen
                  ? primaryAxisPlaceholder('10,5', '105')
                  : isKidney
                    ? primaryAxisPlaceholder(contextLabel ? '7,5' : '10,5', contextLabel ? '75' : '105')
                    : isTesticle
                      ? primaryAxisPlaceholder(contextLabel ? '2,0' : '4,2', contextLabel ? '20' : '42')
                      : isUterusAdult
                        ? primaryAxisPlaceholder('7,5', '75')
                        : primaryAxisPlaceholder('4,5', '45')
              }
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
              {isSpleen ? tr('Espessura (AP)', 'Thickness (AP)', 'Espesor (AP)') : 'AP'} ({unit})
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={ap1}
              onChange={(e) => setAp1(e.target.value)}
              placeholder={
                isSpleen
                  ? primaryAxisPlaceholder('4,2', '42')
                  : isKidney
                    ? primaryAxisPlaceholder(contextLabel ? '3,4' : '4,5', contextLabel ? '34' : '45')
                    : isTesticle
                      ? primaryAxisPlaceholder(contextLabel ? '1,2' : '2,6', contextLabel ? '12' : '26')
                      : isUterusAdult
                        ? primaryAxisPlaceholder('3,5', '35')
                        : primaryAxisPlaceholder('1,8', '18')
              }
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
              {isSpleen ? tr('Largura (T)', 'Width (W)', 'Ancho (T)') : tr('Transv.', 'Width', 'Transv.')} ({unit})
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={tr1}
              onChange={(e) => setTr1(e.target.value)}
              placeholder={
                isSpleen
                  ? primaryAxisPlaceholder('7,0', '70')
                  : isKidney
                    ? primaryAxisPlaceholder(contextLabel ? '3,8' : '5,2', contextLabel ? '38' : '52')
                    : isTesticle
                      ? primaryAxisPlaceholder(contextLabel ? '1,3' : '2,8', contextLabel ? '13' : '28')
                      : isUterusAdult
                        ? primaryAxisPlaceholder('4,8', '48')
                        : primaryAxisPlaceholder('1,6', '16')
              }
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
        </div>
      </div>

      {/* Optional secondary 3-axis row for Thyroid Left Lobe, Kidney Left, Testicle Left, or Bladder Post-Void */}
      {hasBilateralSecondRow && (
        <div className="space-y-1.5 pt-1 border-t border-slate-200/80 dark:border-slate-800">
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block">
            {isThyroid
              ? tr('Lobo Esquerdo (opcional, para somar total)', 'Left Lobe (optional, for total volume)', 'Lóbulo Izquierdo (opcional, suma total)')
              : isKidney
                ? tr('Rim Esquerdo (opcional, para comparar assimetria)', 'Left Kidney (optional, for asymmetry check)', 'Riñón Izquierdo (opcional, comparar asimetría)')
                : isTesticle
                  ? tr('Testículo Esquerdo (opcional, para comparar assimetria)', 'Left Testicle (optional, for asymmetry check)', 'Testículo Izquierdo (opcional, comparar asimetría)')
                  : tr('Pós-Miccional (opcional, para resíduo)', 'Post-Void (optional, for PVR)', 'Posmiccional (opcional, residuo)')}
          </span>
          <div className="grid grid-cols-3 gap-2 items-end">
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                {tr('Comp.', 'Length', 'Long.')} ({unit})
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={len2}
                onChange={(e) => setLen2(e.target.value)}
                placeholder={
                  isKidney
                    ? primaryAxisPlaceholder(contextLabel ? '7,5' : '10,5', contextLabel ? '75' : '105')
                    : isTesticle
                      ? primaryAxisPlaceholder(contextLabel ? '2,0' : '4,2', contextLabel ? '20' : '42')
                      : isBladder
                        ? primaryAxisPlaceholder('2,0', '20')
                        : primaryAxisPlaceholder('4,5', '45')
                }
                className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                AP ({unit})
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={ap2}
                onChange={(e) => setAp2(e.target.value)}
                placeholder={
                  isKidney
                    ? primaryAxisPlaceholder(contextLabel ? '3,4' : '4,5', contextLabel ? '34' : '45')
                    : isTesticle
                      ? primaryAxisPlaceholder(contextLabel ? '1,2' : '2,6', contextLabel ? '12' : '26')
                      : isBladder
                        ? primaryAxisPlaceholder('1,5', '15')
                        : primaryAxisPlaceholder('1,8', '18')
                }
                className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                {tr('Transv.', 'Width', 'Transv.')} ({unit})
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={tr2}
                onChange={(e) => setTr2(e.target.value)}
                placeholder={
                  isKidney
                    ? primaryAxisPlaceholder(contextLabel ? '3,8' : '5,2', contextLabel ? '38' : '52')
                    : isTesticle
                      ? primaryAxisPlaceholder(contextLabel ? '1,3' : '2,8', contextLabel ? '13' : '28')
                      : isBladder
                        ? primaryAxisPlaceholder('2,0', '20')
                        : primaryAxisPlaceholder('1,6', '16')
                }
                className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
              />
            </div>
          </div>
        </div>
      )}

      {/* Results block */}
      {hasResult ? (
        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800/70 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1 flex-1">
              {isThyroid && primaryDisplayVol !== null ? (
                <>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {vol2 !== null
                      ? tr('Volume Total:', 'Total Volume:', 'Volumen Total:')
                      : tr('Volume do Lobo:', 'Lobe Volume:', 'Volumen del Lóbulo:')}{' '}
                    {fmt(primaryDisplayVol)} mL{' '}
                    {weightGrams !== null && (
                      <span className="text-xs font-semibold text-teal-700 dark:text-cyan-400">
                        (~{fmt(weightGrams)} g)
                      </span>
                    )}
                  </p>
                  {vol2 !== null && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {tr('Lobo D', 'R Lobe', 'Lób. D')}: {fmt(vol1!)} mL ·{' '}
                      {tr('Lobo E', 'L Lobe', 'Lób. I')}: {fmt(vol2)} mL
                    </p>
                  )}
                </>
              ) : isKidney ? (
                <div className="space-y-1.5">
                  {vol1 !== null && (
                    <div className="space-y-0.5">
                      <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                        {tr('Rim Direito:', 'Right Kidney:', 'Riñón Derecho:')} {fmt(vol1)} {volUnit}
                        {weightGrams !== null && (
                          <span className="text-xs font-semibold text-teal-700 dark:text-cyan-400 ml-1">
                            (~{fmt(weightGrams)} g)
                          </span>
                        )}
                      </p>
                      {renderRangeStatus(vol1, activeVolMin, activeVolMax, volUnit)}
                    </div>
                  )}
                  {vol2 !== null && (
                    <div className={`space-y-0.5 ${vol1 !== null ? 'pt-1.5 border-t border-slate-100 dark:border-slate-800' : ''}`}>
                      <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                        {tr('Rim Esquerdo:', 'Left Kidney:', 'Riñón Izquierdo:')} {fmt(vol2)} {volUnit}
                        {weightGrams2 !== null && (
                          <span className="text-xs font-semibold text-teal-700 dark:text-cyan-400 ml-1">
                            (~{fmt(weightGrams2)} g)
                          </span>
                        )}
                      </p>
                      {renderRangeStatus(vol2, activeVolMin, activeVolMax, volUnit)}
                    </div>
                  )}
                  {totalRenalVol !== null && bilateralAsymmetryPct !== null && (
                    <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px]">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {tr('Volume Renal Total:', 'Total Renal Volume:', 'Volumen Renal Total:')}{' '}
                        {fmt(totalRenalVol)} {volUnit}
                      </span>
                      <span
                        className={`font-semibold ${
                          bilateralAsymmetryPct > 20
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {tr('Assimetria:', 'Asymmetry:', 'Asimetría:')} {fmt(bilateralAsymmetryPct, 0)}%
                        {bilateralAsymmetryPct > 20
                          ? tr(' (> 20% — atenção)', ' (> 20% — review)', ' (> 20% — revisar)')
                          : tr(' (simétrico)', ' (symmetric)', ' (simétrico)')}
                      </span>
                    </div>
                  )}
                </div>
              ) : isTesticle ? (
                <div className="space-y-1.5">
                  {vol1 !== null && (
                    <div className="space-y-0.5">
                      <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                        {tr('Testículo Direito:', 'Right Testicle:', 'Testículo Derecho:')}{' '}
                        {fmt(vol1, vol1 < 2 ? 2 : 1)} mL{' '}
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          (Lambert · {tr('elipsoide', 'ellipsoid', 'elipsoide')}: {fmt(ellipsoidVol1!, ellipsoidVol1! < 2 ? 2 : 1)} mL)
                        </span>
                      </p>
                      {renderRangeStatus(vol1, activeVolMin, activeVolMax, 'mL')}
                    </div>
                  )}
                  {vol2 !== null && (
                    <div className={`space-y-0.5 ${vol1 !== null ? 'pt-1.5 border-t border-slate-100 dark:border-slate-800' : ''}`}>
                      <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                        {tr('Testículo Esquerdo:', 'Left Testicle:', 'Testículo Izquierdo:')}{' '}
                        {fmt(vol2, vol2 < 2 ? 2 : 1)} mL{' '}
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          (Lambert · {tr('elipsoide', 'ellipsoid', 'elipsoide')}: {fmt(ellipsoidVol2!, ellipsoidVol2! < 2 ? 2 : 1)} mL)
                        </span>
                      </p>
                      {renderRangeStatus(vol2, activeVolMin, activeVolMax, 'mL')}
                    </div>
                  )}
                  {bilateralAsymmetryPct !== null && (
                    <p
                      className={`pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px] font-semibold ${
                        bilateralAsymmetryPct > 20
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {tr('Assimetria testicular:', 'Testicular asymmetry:', 'Asimetría testicular:')}{' '}
                      {fmt(bilateralAsymmetryPct, 0)}%
                      {bilateralAsymmetryPct > 20
                        ? tr(' (> 20% — correlacionar com varicocele / hipotrofia)', ' (> 20% — correlate with varicocele / hypotrophy)', ' (> 20% — correlacionar con varicocele / hipotrofia)')
                        : tr(' (simetria preservada ≤ 20%)', ' (preserved symmetry ≤ 20%)', ' (simetría preservada ≤ 20%)')}
                    </p>
                  )}
                </div>
              ) : isUterusAdult && primaryDisplayVol !== null && uterusProfile ? (
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {tr('Volume Uterino:', 'Uterine Volume:', 'Volumen Uterino:')}{' '}
                    {fmt(primaryDisplayVol)} cm³{' '}
                    {weightGrams !== null && (
                      <span className="text-xs font-semibold text-teal-700 dark:text-cyan-400">
                        (~{fmt(weightGrams)} g)
                      </span>
                    )}
                  </p>
                  {renderRangeStatus(primaryDisplayVol, uterusProfile.volMin, uterusProfile.volMax, 'cm³')}
                  {uterusLenCm !== null && (
                    <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-0.5">
                      <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        {tr('Comprimento uterino:', 'Uterine length:', 'Longitud uterina:')}{' '}
                        {fmt(uterusLenCm)} cm
                      </p>
                      {renderRangeStatus(uterusLenCm, uterusProfile.lenMin, uterusProfile.lenMax, 'cm')}
                    </div>
                  )}
                </div>
              ) : isBladder ? (
                <>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {tr('Volume Pré-Miccional:', 'Pre-Void Volume:', 'Volumen Premiccional:')}{' '}
                    {fmt(vol1!)} mL
                  </p>
                  {vol2 !== null && (
                    <p className="text-xs font-semibold text-teal-700 dark:text-cyan-400">
                      {tr('Resíduo Pós-Miccional:', 'Post-Void Residual:', 'Residuo Posmiccional:')}{' '}
                      {fmt(vol2)} mL ({fmt(postVoidPct ?? 0, 0)}%)
                    </p>
                  )}
                </>
              ) : isSpleen && splenicIndex !== null && primaryDisplayVol !== null ? (
                <>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {tr('Índice Esplênico:', 'Splenic Index:', 'Índice Esplénico:')}{' '}
                    <span className="text-teal-700 dark:text-cyan-300">
                      {fmt(splenicIndex, 0)}
                    </span>
                    <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400 ml-1.5">
                      (C × AP × T)
                    </span>
                  </p>
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {tr('Volume elipsoide:', 'Ellipsoid volume:', 'Volumen elipsoide:')}{' '}
                    {fmt(primaryDisplayVol)} {volUnit}
                    {weightGrams !== null && (
                      <span className="text-teal-700 dark:text-cyan-400 font-semibold">
                        {' '}· {tr('Peso est.', 'Est. weight', 'Peso est.')} ~{fmt(weightGrams)} g
                      </span>
                    )}
                  </p>
                </>
              ) : primaryDisplayVol !== null ? (
                <>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {tr('Volume:', 'Volume:', 'Volumen:')} {fmt(primaryDisplayVol)} {volUnit}{' '}
                    {weightGrams !== null && (
                      <span className="text-xs font-semibold text-teal-700 dark:text-cyan-400">
                        · {tr('Peso est.', 'Est. weight', 'Peso est.')} ~{fmt(weightGrams)} g
                      </span>
                    )}
                  </p>
                  {isProstate && primaryDisplayVol > 30 && (
                    <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                      {primaryDisplayVol <= 50
                        ? tr('Sugestivo de aumento leve (HPB leve: 30–50 cm³)', 'Mild enlargement (30–50 cm³)', 'Aumento leve (HPB leve: 30–50 cm³)')
                        : primaryDisplayVol <= 80
                          ? tr('Sugestivo de aumento moderado (50–80 cm³)', 'Moderate enlargement (50–80 cm³)', 'Aumento moderado (50–80 cm³)')
                          : tr('Sugestivo de aumento acentuado (> 80 cm³)', 'Marked enlargement (> 80 cm³)', 'Aumento marcado (> 80 cm³)')}
                    </p>
                  )}
                </>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => handleCopyText(copySummary)}
              className="px-2 py-1 rounded-md text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1 shrink-0"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? tr('Copiado', 'Copied', 'Copiado') : tr('Copiar', 'Copy', 'Copiar')}</span>
            </button>
          </div>

          {!isKidney && !isTesticle && !isUterusAdult && primaryDisplayVol !== null && (
            isSpleen && splenicIndex !== null
              ? contextLabel
                ? renderRangeStatus(splenicIndex, 0, 480, tr('(corte adulto)', '(adult cutoff)', '(corte adulto)'))
                : renderRangeStatus(splenicIndex, 120, 480, '')
              : isBladder && vol2 !== null
                ? renderRangeStatus(vol2, 0, 50, 'mL')
                : renderRangeStatus(primaryDisplayVol, activeVolMin, activeVolMax, volUnit)
          )}
        </div>
      ) : (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {isSpleen
            ? tr(
                `Informe os 3 eixos em ${unit} para calcular o Índice Esplênico (C × AP × T · normal adulto: 120–480) e o volume (${volUnit}).`,
                `Enter all 3 axes in ${unit} to calculate Splenic Index (L × AP × W · normal adult: 120–480) and volume (${volUnit}).`,
                `Ingrese los 3 ejes en ${unit} para calcular el Índice Esplénico (L × AP × T · normal adulto: 120–480) y volumen (${volUnit}).`
              )
            : isTesticle
              ? tr(
                  `Informe os 3 eixos em ${unit} (fórmula de Lambert: C × AP × T × 0,71). Preencha ambos os lados para calcular a assimetria (%).`,
                  `Enter 3 axes in ${unit} (Lambert formula: L × AP × W × 0.71). Fill both sides to compute asymmetry (%).`,
                  `Ingrese los 3 ejes en ${unit} (fórmula de Lambert: L × AP × T × 0,71). Complete ambos lados para calcular la asimetría (%).`
                )
              : isKidney
                ? tr(
                    `Informe os 3 eixos renais em ${unit} (C × AP × T × 0,523). Preencha ambos os rins para comparar volume total e assimetria.`,
                    `Enter 3 renal axes in ${unit} (L × AP × W × 0.523). Fill both kidneys to compare total volume and asymmetry.`,
                    `Ingrese los 3 ejes renales en ${unit} (L × AP × T × 0,523). Complete ambos riñones para comparar volumen total y asimetría.`
                  )
                : tr(
                    `Informe os 3 eixos em ${unit} para calcular volume (${volUnit})${density ? ' e peso estimado (g)' : ''}.`,
                    `Enter all 3 axes in ${unit} to calculate volume (${volUnit})${density ? ' & estimated weight (g)' : ''}.`,
                    `Ingrese los 3 ejes en ${unit} para calcular volumen (${volUnit})${density ? ' y peso estimado (g)' : ''}.`
                  )}
        </p>
      )}
    </div>
  );
};
