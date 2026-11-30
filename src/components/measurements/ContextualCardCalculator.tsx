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
}

const EFW_GA_ANCHORS: Array<{ week: number; grams: number }> = [
  { week: 15, grams: 117 },
  { week: 16, grams: 146 },
  { week: 18, grams: 223 },
  { week: 20, grams: 331 },
  { week: 22, grams: 478 },
  { week: 24, grams: 670 },
  { week: 26, grams: 913 },
  { week: 28, grams: 1210 },
  { week: 30, grams: 1559 },
  { week: 32, grams: 1953 },
  { week: 34, grams: 2377 },
  { week: 36, grams: 2813 },
  { week: 38, grams: 3236 },
  { week: 40, grams: 3619 },
];

function estimateGaFromWeight(grams: number): string | null {
  if (!Number.isFinite(grams) || grams < 90 || grams > 4500) return null;
  if (grams <= EFW_GA_ANCHORS[0].grams) return '~15s';
  const last = EFW_GA_ANCHORS[EFW_GA_ANCHORS.length - 1];
  if (grams >= last.grams) return '≥ 40s';

  for (let i = 0; i < EFW_GA_ANCHORS.length - 1; i++) {
    const a = EFW_GA_ANCHORS[i];
    const b = EFW_GA_ANCHORS[i + 1];
    if (grams >= a.grams && grams <= b.grams) {
      const ratio = (grams - a.grams) / (b.grams - a.grams);
      const exactWeeks = a.week + ratio * (b.week - a.week);
      const wholeWeeks = Math.floor(exactWeeks);
      const days = Math.round((exactWeeks - wholeWeeks) * 7);
      return `${wholeWeeks}s${days > 0 ? `${days}d` : ''}`;
    }
  }
  return null;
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
}) => {
  const tr = (pt: string, en: string, es: string) =>
    lang === 'en' ? en : lang === 'es' ? es : pt;

  const defaultUnit: 'mm' | 'cm' =
    calculatorType === 'fetal_weight' ||
    calculatorType === 'fetal_msd' ||
    calculatorType === 'fetal_crl' ||
    calculatorType === 'thyroid' ||
    calculatorType === 'prostate'
      ? 'mm'
      : 'cm';

  const [unit, setUnit] = useState<'mm' | 'cm'>(defaultUnit);
  const [copied, setCopied] = useState(false);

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

  // Additional fetal calculators: CRL dating, AFI 4 quadrants, CPR Doppler
  const [crl, setCrl] = useState('');
  const [q1, setQ1] = useState('');
  const [q2, setQ2] = useState('');
  const [q3, setQ3] = useState('');
  const [q4, setQ4] = useState('');
  const [mcaPi, setMcaPi] = useState('');
  const [uaPi, setUaPi] = useState('');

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

    if (status === 'low') {
      return (
        <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
          <ArrowDown className="w-3.5 h-3.5 shrink-0" />
          <span>
            {tr(
              `Abaixo da referência (< ${fmt(min!)} ${u})`,
              `Below reference (< ${fmt(min!)} ${u})`,
              `Por debajo de referencia (< ${fmt(min!)} ${u})`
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
              `Acima da referência (> ${fmt(max!)} ${u})`,
              `Above reference (> ${fmt(max!)} ${u})`,
              `Por encima de referencia (> ${fmt(max!)} ${u})`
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
                `Dentro da referência (${fmt(min)}–${fmt(max!)} ${u})`,
                `Within reference (${fmt(min)}–${fmt(max!)} ${u})`,
                `Dentro de referencia (${fmt(min)}–${fmt(max!)} ${u})`
              )
            : tr(
                `Dentro da referência (≤ ${fmt(max!)} ${u})`,
                `Within reference (≤ ${fmt(max!)} ${u})`,
                `Dentro de referencia (≤ ${fmt(max!)} ${u})`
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
  // 1. FETAL WEIGHT CALCULATOR (HADLOCK IV / III / II)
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

    const estGa = efwGrams ? estimateGaFromWeight(efwGrams) : null;
    const hasAny = Boolean(bpd || hc || ac || fl);
    const summaryText = efwGrams
      ? `${tr('Peso Fetal Estimado', 'Estimated Fetal Weight', 'Peso Fetal Estimado')} (${formulaUsed}): ${Math.round(efwGrams)} g (${fmt(efwGrams / 1000, 2)} kg)${estGa ? ` · ~${estGa}` : ''}`
      : '';

    return (
      <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
        {renderUnitHeader(
          tr(
            'Calculadora de Peso Fetal (Hadlock)',
            'Fetal Weight Calculator (Hadlock)',
            'Calculadora de Peso Fetal (Hadlock)'
          ),
          hasAny
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              {tr('DBP', 'BPD', 'DBP')} ({unit})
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
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              {tr('CC', 'HC', 'CC')} ({unit})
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
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              {tr('CA', 'AC', 'CA')} ({unit})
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
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              {tr('CF', 'FL', 'LF')} ({unit})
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

        {efwGrams ? (
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800/70 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                  {formulaUsed}
                </span>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {Math.round(efwGrams)} g{' '}
                  <span className="text-xs font-semibold text-teal-700 dark:text-cyan-400">
                    ({fmt(efwGrams / 1000, 2)} kg)
                  </span>
                  {estGa && (
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 ml-2">
                      · {tr('IG aprox.', 'Est. GA', 'EG aprox.')} {estGa}
                    </span>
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
            {renderRangeStatus(efwGrams, volMin, volMax, 'g')}
          </div>
        ) : (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {tr(
              'Preencha os 4 parâmetros (Hadlock IV) ou pelo menos CA + CF + DBP/CC (Hadlock II/III).',
              'Enter all 4 parameters (Hadlock IV) or at least AC + FL + BPD/HC (Hadlock II/III).',
              'Complete los 4 parámetros (Hadlock IV) o al menos CA + LF + DBP/CC (Hadlock II/III).'
            )}
          </p>
        )}
      </div>
    );
  }

  // =========================================================================
  // 2. VOLUME / WEIGHT / SPLEEN / THYROID / PROSTATE / BLADDER CALCULATORS
  // =========================================================================
  const vL1 = parseNum(len1);
  const vA1 = parseNum(ap1);
  const vT1 = parseNum(tr1);
  const hasPrimary = Boolean(vL1 && vA1 && vT1);
  const vol1 = hasPrimary ? toCm(vL1!) * toCm(vA1!) * toCm(vT1!) * 0.523 : null;

  const vL2 = parseNum(len2);
  const vA2 = parseNum(ap2);
  const vT2 = parseNum(tr2);
  const hasSecondary = Boolean(vL2 && vA2 && vT2);
  const vol2 = hasSecondary ? toCm(vL2!) * toCm(vA2!) * toCm(vT2!) * 0.523 : null;

  const hasAny = Boolean(len1 || ap1 || tr1 || len2 || ap2 || tr2);

  // Determine combined metrics depending on calculatorType
  const isThyroid = calculatorType === 'thyroid';
  const isBladder = calculatorType === 'bladder';
  const isSpleen = calculatorType === 'spleen';
  const isProstate = calculatorType === 'prostate';

  const totalThyroidVol = isThyroid && vol1 !== null ? vol1 + (vol2 ?? 0) : null;
  const splenicIndex =
    isSpleen && hasPrimary ? toCm(vL1!) * toCm(vA1!) * toCm(vT1!) : null;
  const postVoidPct =
    isBladder && vol1 !== null && vol2 !== null && vol1 > 0
      ? (vol2 / vol1) * 100
      : null;

  const primaryDisplayVol = isThyroid ? totalThyroidVol : vol1;
  const weightGrams =
    primaryDisplayVol !== null && density
      ? primaryDisplayVol * density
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

  return (
    <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
      {renderUnitHeader(
        isThyroid
          ? tr(
              'Calculadora de Volume & Peso Tireoidiano',
              'Thyroid Volume & Weight Calculator',
              'Calculadora de Volumen y Peso Tiroideo'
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

      {/* Primary 3-axis row */}
      <div className="space-y-1.5">
        {(isThyroid || isBladder) && (
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block">
            {isThyroid
              ? tr('Lobo Direito (ou Único)', 'Right Lobe (or Single)', 'Lóbulo Derecho (o Único)')
              : tr('Bexiga Pré-Miccional', 'Pre-Void Bladder', 'Vejiga Premiccional')}
          </span>
        )}
        <div className="grid grid-cols-3 gap-2">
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
                  : primaryAxisPlaceholder('1,6', '16')
              }
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
        </div>
      </div>

      {/* Optional secondary 3-axis row for Thyroid Left Lobe or Bladder Post-Void */}
      {(isThyroid || isBladder) && (
        <div className="space-y-1.5 pt-1 border-t border-slate-200/80 dark:border-slate-800">
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block">
            {isThyroid
              ? tr('Lobo Esquerdo (opcional, para somar total)', 'Left Lobe (optional, for total volume)', 'Lóbulo Izquierdo (opcional, suma total)')
              : tr('Pós-Miccional (opcional, para resíduo)', 'Post-Void (optional, for PVR)', 'Posmiccional (opcional, residuo)')}
          </span>
          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              inputMode="decimal"
              value={len2}
              onChange={(e) => setLen2(e.target.value)}
              placeholder={`${tr('Comp.', 'Length', 'Long.')} (${unit})`}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
            <input
              type="text"
              inputMode="decimal"
              value={ap2}
              onChange={(e) => setAp2(e.target.value)}
              placeholder={`AP (${unit})`}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
            <input
              type="text"
              inputMode="decimal"
              value={tr2}
              onChange={(e) => setTr2(e.target.value)}
              placeholder={`${tr('Transv.', 'Width', 'Transv.')} (${unit})`}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
        </div>
      )}

      {/* Results block */}
      {primaryDisplayVol !== null ? (
        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800/70 space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-0.5">
              {isThyroid ? (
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
              ) : isSpleen && splenicIndex !== null ? (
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
              ) : (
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
              )}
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

          {isSpleen && splenicIndex !== null
            ? contextLabel
              ? renderRangeStatus(splenicIndex, 0, 480, tr('(corte adulto)', '(adult cutoff)', '(corte adulto)'))
              : renderRangeStatus(splenicIndex, 120, 480, '')
            : isBladder && vol2 !== null
              ? renderRangeStatus(vol2, 0, 50, 'mL')
              : renderRangeStatus(primaryDisplayVol, volMin, volMax, volUnit)}
        </div>
      ) : (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {isSpleen
            ? tr(
                `Informe os 3 eixos em ${unit} para calcular o Índice Esplênico (C × AP × T · normal adulto: 120–480) e o volume (${volUnit}).`,
                `Enter all 3 axes in ${unit} to calculate Splenic Index (L × AP × W · normal adult: 120–480) and volume (${volUnit}).`,
                `Ingrese los 3 ejes en ${unit} para calcular el Índice Esplénico (L × AP × T · normal adulto: 120–480) y volumen (${volUnit}).`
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
