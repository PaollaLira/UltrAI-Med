import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  DollarSign,
  Pencil,
  Save,
  SlidersHorizontal,
  Stethoscope,
  Wallet,
  X,
} from 'lucide-react';
import {
  ClinicAppointment,
  ClinicDoctor,
  ClinicPayoutStatus,
  ClinicProfile,
  ClinicRepasseType,
  ClinicRole,
  computeDoctorPayoutForExam,
  formatCurrencyBRL,
  resolveExamDefaultPrice,
} from '../../types/clinic';
import { UltrasoundSpecialty } from '../../types/ultrasound';
import { useLanguage } from '../../i18n/LanguageContext';

interface ClinicFinanceViewProps {
  clinicProfile: ClinicProfile | null;
  appointments: ClinicAppointment[];
  activeRole: ClinicRole;
  onUpdateAppointmentFinance: (
    appointmentId: string,
    updates: {
      examPrice?: number;
      doctorPayoutAmount?: number;
      payoutStatus?: ClinicPayoutStatus;
    }
  ) => Promise<void>;
  onSettleDoctorPayouts: (
    items: Array<{
      appointmentId: string;
      examPrice: number;
      doctorPayoutAmount: number;
    }>
  ) => Promise<void>;
  onSaveFinanceConfig: (updates: {
    doctors?: ClinicDoctor[];
    examPrices?: Record<string, number>;
  }) => Promise<void>;
  lockedDoctorName?: string;
  lockedDoctorCrm?: string;
}

type PeriodFilter = 'this_month' | 'last_month' | 'last_30' | 'all';
type PayoutStatusFilter = 'ALL' | 'PENDENTE' | 'PAGO';

const PRICE_TABLE_SPECIALTIES: UltrasoundSpecialty[] = [
  'ABDOMEN',
  'URINARY_KIDNEYS',
  'PELVIC_GYN',
  'OBSTETRIC_INITIAL',
  'OBSTETRIC_SECOND_TRIMESTER',
  'OBSTETRIC_THIRD_TRIMESTER',
  'OBSTETRIC_MORPH_1ST',
  'OBSTETRIC_MORPH_2ND',
  'CERVICOMETRY',
  'THYROID',
  'CERVICAL',
  'BREAST',
  'AXILLAE',
  'VASCULAR_DOPPLER',
  'SOFT_TISSUES',
  'MSK_SHOULDER',
  'MSK_KNEE',
  'MSK_WRIST',
];

function formatDateBR(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function isInPeriod(dateIso: string, period: PeriodFilter): boolean {
  if (period === 'all') return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return false;
  const now = new Date();
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);

  if (period === 'this_month') {
    return dt.getFullYear() === now.getFullYear() && dt.getMonth() === now.getMonth();
  }
  if (period === 'last_month') {
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return dt.getFullYear() === prev.getFullYear() && dt.getMonth() === prev.getMonth();
  }
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() - 30);
  cutoff.setHours(0, 0, 0, 0);
  return dt >= cutoff;
}

function normalizeDoctorKey(name: string, crm: string): string {
  const cleanCrm = (crm || '').trim().toUpperCase();
  if (cleanCrm) return `crm:${cleanCrm}`;
  return `name:${(name || '').trim().toLowerCase() || 'sem-medico'}`;
}

export const ClinicFinanceView: React.FC<ClinicFinanceViewProps> = ({
  clinicProfile,
  appointments,
  activeRole,
  onUpdateAppointmentFinance,
  onSettleDoctorPayouts,
  onSaveFinanceConfig,
  lockedDoctorName,
  lockedDoctorCrm,
}) => {
  const { t } = useLanguage();
  const isManager = activeRole === 'gestor';
  const doctors = clinicProfile?.doctors || [];
  const isLockedToDoctor = !isManager && Boolean((lockedDoctorName || '').trim() || (lockedDoctorCrm || '').trim());
  const lockedDoctorKey = useMemo(
    () =>
      isLockedToDoctor
        ? normalizeDoctorKey(lockedDoctorName || '', lockedDoctorCrm || '')
        : null,
    [isLockedToDoctor, lockedDoctorName, lockedDoctorCrm]
  );

  const [subTab, setSubTab] = useState<'overview' | 'config'>('overview');
  const [period, setPeriod] = useState<PeriodFilter>('this_month');
  const [statusFilter, setStatusFilter] = useState<PayoutStatusFilter>('ALL');
  const [onlyCompletedExams, setOnlyCompletedExams] = useState(true);
  const [selectedDoctorKey, setSelectedDoctorKey] = useState<string>(() =>
    isManager
      ? 'ALL'
      : lockedDoctorKey
        ? lockedDoctorKey
        : doctors[0]
          ? normalizeDoctorKey(doctors[0].name, doctors[0].crm)
          : 'ALL'
  );

  // Inline editing state for manager
  const [editingAptId, setEditingAptId] = useState<string | null>(null);
  const [editPriceStr, setEditPriceStr] = useState('');
  const [editPayoutStr, setEditPayoutStr] = useState('');
  const [savingAptId, setSavingAptId] = useState<string | null>(null);
  const [confirmSettleDoctorKey, setConfirmSettleDoctorKey] = useState<string | null>(null);
  const [settlingDoctorKey, setSettlingDoctorKey] = useState<string | null>(null);

  // Rules & price table config state (Gestor)
  const [draftDoctors, setDraftDoctors] = useState<ClinicDoctor[]>([]);
  const [draftPrices, setDraftPrices] = useState<Record<string, number>>({});
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [configSavedOk, setConfigSavedOk] = useState(false);

  useEffect(() => {
    if (!clinicProfile) return;
    setDraftDoctors(
      clinicProfile.doctors.map((d) => ({
        ...d,
        repasseType: d.repasseType === 'fixed' ? 'fixed' : 'percent',
        repasseValue:
          typeof d.repasseValue === 'number'
            ? d.repasseValue
            : d.repasseType === 'fixed'
              ? 0
              : 50,
      }))
    );
    const mergedPrices: Record<string, number> = {};
    for (const spec of PRICE_TABLE_SPECIALTIES) {
      mergedPrices[spec] = resolveExamDefaultPrice(spec, clinicProfile.examPrices);
    }
    setDraftPrices(mergedPrices);
  }, [clinicProfile]);

  useEffect(() => {
    if (isManager) {
      setSelectedDoctorKey('ALL');
    } else if (lockedDoctorKey) {
      setSelectedDoctorKey(lockedDoctorKey);
      setSubTab('overview');
    } else if (doctors.length > 0) {
      const firstKey = normalizeDoctorKey(doctors[0].name, doctors[0].crm);
      setSelectedDoctorKey((prev) =>
        prev === 'ALL' || !doctors.some((d) => normalizeDoctorKey(d.name, d.crm) === prev)
          ? firstKey
          : prev
      );
      setSubTab('overview');
    }
  }, [isManager, lockedDoctorKey, doctors.length]);

  const findDoctorForAppointment = (apt: ClinicAppointment): ClinicDoctor | undefined => {
    return doctors.find(
      (d) =>
        (d.crm && apt.doctorCrm && d.crm.toUpperCase() === apt.doctorCrm.toUpperCase()) ||
        (d.name && apt.doctorName && d.name.toLowerCase() === apt.doctorName.toLowerCase())
    );
  };

  // Enrich appointments with effective examPrice and doctorPayoutAmount
  const enrichedEntries = useMemo(() => {
    return appointments
      .filter((apt) => apt.status !== 'CANCELADO')
      .filter((apt) => {
        if (onlyCompletedExams) {
          return apt.status === 'LAUDADO' || apt.status === 'ENTREGUE';
        }
        return true;
      })
      .filter((apt) => isInPeriod(apt.scheduledDate, period))
      .map((apt) => {
        const matchedDoc = findDoctorForAppointment(apt);
        const effectivePrice =
          typeof apt.examPrice === 'number' && Number.isFinite(apt.examPrice)
            ? apt.examPrice
            : resolveExamDefaultPrice(apt.specialty, clinicProfile?.examPrices);
        const effectivePayout =
          typeof apt.doctorPayoutAmount === 'number' && Number.isFinite(apt.doctorPayoutAmount)
            ? apt.doctorPayoutAmount
            : computeDoctorPayoutForExam(effectivePrice, matchedDoc || {
                id: 'fallback',
                name: apt.doctorName,
                crm: apt.doctorCrm,
                repasseType: 'percent',
                repasseValue: 50,
              });
        const payoutStatus: ClinicPayoutStatus = apt.payoutStatus === 'PAGO' ? 'PAGO' : 'PENDENTE';
        const docKey = normalizeDoctorKey(apt.doctorName, apt.doctorCrm);

        return {
          apt,
          matchedDoc,
          docKey,
          doctorLabel: apt.doctorName || matchedDoc?.name || 'Sem profissional atribuído',
          doctorCrm: apt.doctorCrm || matchedDoc?.crm || '',
          effectivePrice,
          effectivePayout,
          clinicNet: Math.max(0, Number((effectivePrice - effectivePayout).toFixed(2))),
          payoutStatus,
        };
      })
      .sort((a, b) => {
        const dCmp = b.apt.scheduledDate.localeCompare(a.apt.scheduledDate);
        if (dCmp !== 0) return dCmp;
        return b.apt.scheduledTime.localeCompare(a.apt.scheduledTime);
      });
  }, [appointments, onlyCompletedExams, period, clinicProfile, doctors]);

  const visibleEntries = useMemo(() => {
    const cleanLockedCrm = (lockedDoctorCrm || '').trim().toUpperCase();
    const cleanLockedName = (lockedDoctorName || '').trim().toLowerCase();

    return enrichedEntries.filter((entry) => {
      if (isLockedToDoctor && lockedDoctorKey) {
        const entryCrm = (entry.doctorCrm || '').trim().toUpperCase();
        const entryName = (entry.doctorLabel || '').trim().toLowerCase();
        const matches =
          entry.docKey === lockedDoctorKey ||
          (cleanLockedCrm !== '' && entryCrm === cleanLockedCrm) ||
          (cleanLockedName !== '' && entryName === cleanLockedName);
        if (!matches) return false;
      } else if (selectedDoctorKey !== 'ALL' && entry.docKey !== selectedDoctorKey) {
        return false;
      }
      if (statusFilter !== 'ALL' && entry.payoutStatus !== statusFilter) return false;
      return true;
    });
  }, [enrichedEntries, selectedDoctorKey, statusFilter, isLockedToDoctor, lockedDoctorKey, lockedDoctorCrm, lockedDoctorName]);

  // Per-doctor rollup (for Manager table)
  const doctorRollups = useMemo(() => {
    const map = new Map<
      string,
      {
        docKey: string;
        name: string;
        crm: string;
        ruleLabel: string;
        examCount: number;
        grossTotal: number;
        pendingPayout: number;
        paidPayout: number;
        pendingItems: Array<{
          appointmentId: string;
          examPrice: number;
          doctorPayoutAmount: number;
        }>;
      }
    >();

    for (const doc of doctors) {
      const key = normalizeDoctorKey(doc.name, doc.crm);
      const ruleLabel =
        doc.repasseType === 'fixed'
          ? `${formatCurrencyBRL(doc.repasseValue || 0)} / exame`
          : `${doc.repasseValue ?? 50}% por exame`;
      map.set(key, {
        docKey: key,
        name: doc.name,
        crm: doc.crm,
        ruleLabel,
        examCount: 0,
        grossTotal: 0,
        pendingPayout: 0,
        paidPayout: 0,
        pendingItems: [],
      });
    }

    for (const entry of enrichedEntries) {
      const existing = map.get(entry.docKey);
      const target = existing || {
        docKey: entry.docKey,
        name: entry.doctorLabel,
        crm: entry.doctorCrm,
        ruleLabel: '50% (padrão)',
        examCount: 0,
        grossTotal: 0,
        pendingPayout: 0,
        paidPayout: 0,
        pendingItems: [],
      };
      target.examCount += 1;
      target.grossTotal += entry.effectivePrice;
      if (entry.payoutStatus === 'PAGO') {
        target.paidPayout += entry.effectivePayout;
      } else {
        target.pendingPayout += entry.effectivePayout;
        target.pendingItems.push({
          appointmentId: entry.apt.appointmentId,
          examPrice: entry.effectivePrice,
          doctorPayoutAmount: entry.effectivePayout,
        });
      }
      map.set(entry.docKey, target);
    }

    return Array.from(map.values()).sort((a, b) => b.pendingPayout - a.pendingPayout);
  }, [doctors, enrichedEntries]);

  const kpis = useMemo(() => {
    let gross = 0;
    let pending = 0;
    let paid = 0;
    for (const item of visibleEntries) {
      gross += item.effectivePrice;
      if (item.payoutStatus === 'PAGO') {
        paid += item.effectivePayout;
      } else {
        pending += item.effectivePayout;
      }
    }
    const totalPayouts = pending + paid;
    return {
      gross,
      pending,
      paid,
      clinicNet: Math.max(0, gross - totalPayouts),
      examCount: visibleEntries.length,
    };
  }, [visibleEntries]);

  const activeDoctorForMedicoView = useMemo(() => {
    if (isManager) return null;
    if (isLockedToDoctor) {
      const cleanLockedCrm = (lockedDoctorCrm || '').trim().toUpperCase();
      const cleanLockedName = (lockedDoctorName || '').trim().toLowerCase();
      return (
        doctors.find(
          (d) =>
            normalizeDoctorKey(d.name, d.crm) === lockedDoctorKey ||
            (cleanLockedCrm !== '' && (d.crm || '').trim().toUpperCase() === cleanLockedCrm) ||
            (cleanLockedName !== '' && (d.name || '').trim().toLowerCase() === cleanLockedName)
        ) || null
      );
    }
    return doctors.find((d) => normalizeDoctorKey(d.name, d.crm) === selectedDoctorKey) || doctors[0] || null;
  }, [isManager, isLockedToDoctor, lockedDoctorKey, lockedDoctorCrm, lockedDoctorName, doctors, selectedDoctorKey]);

  const startEditingEntry = (entry: (typeof enrichedEntries)[number]) => {
    setEditingAptId(entry.apt.appointmentId);
    setEditPriceStr(String(entry.effectivePrice));
    setEditPayoutStr(String(entry.effectivePayout));
  };

  const handleSaveInlineEntry = async (appointmentId: string) => {
    const parsedPrice = Math.max(0, Number(editPriceStr.replace(',', '.')) || 0);
    const parsedPayout = Math.max(0, Number(editPayoutStr.replace(',', '.')) || 0);
    setSavingAptId(appointmentId);
    try {
      await onUpdateAppointmentFinance(appointmentId, {
        examPrice: parsedPrice,
        doctorPayoutAmount: parsedPayout,
      });
      setEditingAptId(null);
    } finally {
      setSavingAptId(null);
    }
  };

  const handleTogglePayoutStatus = async (entry: (typeof enrichedEntries)[number]) => {
    const nextStatus: ClinicPayoutStatus = entry.payoutStatus === 'PAGO' ? 'PENDENTE' : 'PAGO';
    setSavingAptId(entry.apt.appointmentId);
    try {
      await onUpdateAppointmentFinance(entry.apt.appointmentId, {
        examPrice: entry.effectivePrice,
        doctorPayoutAmount: entry.effectivePayout,
        payoutStatus: nextStatus,
      });
    } finally {
      setSavingAptId(null);
    }
  };

  const handleSettleDoctor = async (
    docKey: string,
    items: Array<{ appointmentId: string; examPrice: number; doctorPayoutAmount: number }>
  ) => {
    setSettlingDoctorKey(docKey);
    try {
      await onSettleDoctorPayouts(items);
      setConfirmSettleDoctorKey(null);
    } finally {
      setSettlingDoctorKey(null);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingConfig(true);
    setConfigSavedOk(false);
    try {
      await onSaveFinanceConfig({
        doctors: draftDoctors,
        examPrices: draftPrices,
      });
      setConfigSavedOk(true);
      setTimeout(() => setConfigSavedOk(false), 2600);
    } finally {
      setIsSavingConfig(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <span className="text-xs font-semibold text-teal-700 dark:text-cyan-400">
            {isManager ? 'Gestão Financeira e Repasses' : 'Extrato do Profissional'}
          </span>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
            {isManager ? 'Financeiro & Repasse Médico' : 'Meus Repasses a Receber'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isManager
              ? 'Acompanhe o faturamento da clínica, controle quanto precisa pagar para cada profissional e dê baixa nos repasses.'
              : 'Consulte seus exames realizados no período, o valor de repasse de cada exame e o total a receber.'}
          </p>
        </div>

        {isManager && (
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 gap-1 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setSubTab('overview')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                subTab === 'overview'
                  ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-cyan-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Repasses e Exames</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('config')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                subTab === 'config'
                  ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-cyan-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Regras e Preços</span>
            </button>
          </div>
        )}
      </div>

      {/* TAB: CONFIG (GESTOR ONLY) */}
      {isManager && subTab === 'config' ? (
        <form onSubmit={handleSaveConfig} className="space-y-5">
          {/* Doctor Repasse Rules */}
          <section className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Stethoscope className="w-4 h-4 text-teal-700 dark:text-cyan-400" />
                  Regra de Repasse por Profissional
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Defina se cada médico recebe um percentual (%) do exame ou um valor fixo em reais (R$).
                </p>
              </div>
              <button
                type="submit"
                disabled={isSavingConfig}
                className="px-4 py-2 rounded-lg bg-teal-800 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {configSavedOk ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                <span>{isSavingConfig ? 'Salvando...' : configSavedOk ? 'Salvo' : 'Salvar Regras'}</span>
              </button>
            </div>

            {draftDoctors.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                Cadastre os médicos em &ldquo;Clínica e Equipe&rdquo; para configurar os repasses.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {draftDoctors.map((doc) => (
                  <div
                    key={doc.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{doc.name}</p>
                      {doc.crm && (
                        <span className="font-mono text-[11px] text-slate-400">{doc.crm}</span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={doc.repasseType || 'percent'}
                        onChange={(e) => {
                          const nextType = e.target.value as ClinicRepasseType;
                          setDraftDoctors((prev) =>
                            prev.map((d) =>
                              d.id === doc.id
                                ? {
                                    ...d,
                                    repasseType: nextType,
                                    repasseValue: nextType === 'percent' ? 50 : 100,
                                  }
                                : d
                            )
                          );
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      >
                        <option value="percent">Percentual (%)</option>
                        <option value="fixed">Valor fixo por exame (R$)</option>
                      </select>

                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={0}
                          max={doc.repasseType === 'fixed' ? 100000 : 100}
                          step="0.5"
                          value={doc.repasseValue ?? 50}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            setDraftDoctors((prev) =>
                              prev.map((d) =>
                                d.id === doc.id ? { ...d, repasseValue: val } : d
                              )
                            );
                          }}
                          className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100"
                        />
                        <span className="text-slate-500 font-semibold w-6">
                          {doc.repasseType === 'fixed' ? 'R$' : '%'}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Default Exam Price Table */}
          <section className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-teal-700 dark:text-cyan-400" />
                Tabela Padrão de Valores de Exames (Particular)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Estes valores são preenchidos automaticamente em novos agendamentos e orçamentos (podem ser ajustados individualmente a qualquer momento).
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {PRICE_TABLE_SPECIALTIES.map((spec) => (
                <div
                  key={spec}
                  className="flex items-center justify-between gap-3 py-2 px-3 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30"
                >
                  <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                    {t.specialties[spec]}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-slate-400">R$</span>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={draftPrices[spec] ?? 0}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        setDraftPrices((prev) => ({ ...prev, [spec]: val }));
                      }}
                      className="w-24 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </form>
      ) : (
        <>
          {/* Filters Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value as PeriodFilter)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 font-medium"
                aria-label="Período"
              >
                <option value="this_month">Mês atual</option>
                <option value="last_month">Mês anterior</option>
                <option value="last_30">Últimos 30 dias</option>
                <option value="all">Todo o período</option>
              </select>

              {isManager ? (
                <select
                  value={selectedDoctorKey}
                  onChange={(e) => setSelectedDoctorKey(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 font-medium"
                  aria-label="Filtrar profissional"
                >
                  <option value="ALL">Todos os profissionais</option>
                  {doctorRollups.map((d) => (
                    <option key={d.docKey} value={d.docKey}>
                      {d.name}
                    </option>
                  ))}
                </select>
              ) : isLockedToDoctor ? (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 font-medium">
                  <Stethoscope className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400" />
                  <span>
                    {lockedDoctorName || activeDoctorForMedicoView?.name || 'Médico'}
                    {lockedDoctorCrm || activeDoctorForMedicoView?.crm
                      ? ` (${lockedDoctorCrm || activeDoctorForMedicoView?.crm})`
                      : ''}
                  </span>
                </div>
              ) : (
                doctors.length > 0 && (
                  <select
                    value={selectedDoctorKey}
                    onChange={(e) => setSelectedDoctorKey(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 font-medium"
                    aria-label="Selecionar profissional"
                  >
                    {doctors.map((d) => {
                      const key = normalizeDoctorKey(d.name, d.crm);
                      return (
                        <option key={d.id} value={key}>
                          {d.name} {d.crm ? `(${d.crm})` : ''}
                        </option>
                      );
                    })}
                  </select>
                )
              )}

              <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
                {(
                  [
                    { id: 'ALL', label: 'Todos' },
                    { id: 'PENDENTE', label: isManager ? 'A pagar' : 'A receber' },
                    { id: 'PAGO', label: 'Pagos' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStatusFilter(st.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                      statusFilter === st.id
                        ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-cyan-300 font-semibold shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyCompletedExams}
                onChange={(e) => setOnlyCompletedExams(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>Somente exames laudados / entregues</span>
            </label>
          </div>

          {/* KPI Strip */}
          {isManager ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Faturamento Bruto
                </span>
                <p className="font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-white mt-1">
                  {formatCurrencyBRL(kpis.gross)}
                </p>
                <span className="text-[11px] text-slate-400">
                  {kpis.examCount} exame(s) no filtro
                </span>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Repasses a Pagar (Pendente)
                </span>
                <p className="font-mono tabular-nums text-xl font-bold text-amber-700 dark:text-amber-300 mt-1">
                  {formatCurrencyBRL(kpis.pending)}
                </p>
                <span className="text-[11px] text-slate-400">Acertos pendentes com a equipe</span>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Repasses Já Pagos
                </span>
                <p className="font-mono tabular-nums text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
                  {formatCurrencyBRL(kpis.paid)}
                </p>
                <span className="text-[11px] text-slate-400">Quitados no período</span>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Líquido da Clínica
                </span>
                <p className="font-mono tabular-nums text-xl font-bold text-teal-800 dark:text-cyan-300 mt-1">
                  {formatCurrencyBRL(kpis.clinicNet)}
                </p>
                <span className="text-[11px] text-slate-400">Após descontar repasses</span>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Total a Receber (Pendente)
                </span>
                <p className="font-mono tabular-nums text-xl font-bold text-amber-700 dark:text-amber-300 mt-1">
                  {formatCurrencyBRL(kpis.pending)}
                </p>
                <span className="text-[11px] text-slate-400">Aguardando acerto da gestão</span>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Já Recebido no Período
                </span>
                <p className="font-mono tabular-nums text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
                  {formatCurrencyBRL(kpis.paid)}
                </p>
                <span className="text-[11px] text-slate-400">Repasses quitados</span>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Exames no Período
                </span>
                <p className="font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-white mt-1">
                  {kpis.examCount}
                </p>
                <span className="text-[11px] text-slate-400">
                  Produção bruta: {formatCurrencyBRL(kpis.gross)}
                </span>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Regra de Repasse
                </span>
                <p className="font-mono tabular-nums text-lg font-bold text-teal-800 dark:text-cyan-300 mt-1">
                  {activeDoctorForMedicoView
                    ? activeDoctorForMedicoView.repasseType === 'fixed'
                      ? `${formatCurrencyBRL(activeDoctorForMedicoView.repasseValue || 0)}/exame`
                      : `${activeDoctorForMedicoView.repasseValue ?? 50}% por exame`
                    : '50% por exame'}
                </p>
                <span className="text-[11px] text-slate-400">Definida pela gestão</span>
              </div>
            </div>
          )}

          {/* MANAGER ONLY: Per-Doctor Payout Summary */}
          {isManager && (
            <section className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Quanto Pagar por Profissional
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Resumo consolidado no período selecionado com baixa rápida por profissional.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSubTab('config')}
                  className="text-xs font-semibold text-teal-700 dark:text-cyan-400 hover:underline whitespace-nowrap"
                >
                  Ajustar % / valor fixo
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">Profissional</th>
                      <th className="py-2.5 px-4">Regra</th>
                      <th className="py-2.5 px-4 text-right">Exames</th>
                      <th className="py-2.5 px-4 text-right">Faturado</th>
                      <th className="py-2.5 px-4 text-right">A Pagar</th>
                      <th className="py-2.5 px-4 text-right">Já Pago</th>
                      <th className="py-2.5 px-4 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {doctorRollups.map((doc) => {
                      const isConfirming = confirmSettleDoctorKey === doc.docKey;
                      const isSettling = settlingDoctorKey === doc.docKey;
                      return (
                        <tr
                          key={doc.docKey}
                          className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
                        >
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedDoctorKey((prev) =>
                                  prev === doc.docKey ? 'ALL' : doc.docKey
                                )
                              }
                              className="text-left hover:underline"
                            >
                              <span className="font-semibold text-slate-900 dark:text-white block">
                                {doc.name}
                              </span>
                              {doc.crm && (
                                <span className="font-mono text-[11px] text-slate-400">
                                  {doc.crm}
                                </span>
                              )}
                            </button>
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {doc.ruleLabel}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                            {doc.examCount}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                            {formatCurrencyBRL(doc.grossTotal)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-amber-700 dark:text-amber-300">
                            {formatCurrencyBRL(doc.pendingPayout)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatCurrencyBRL(doc.paidPayout)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {doc.pendingItems.length === 0 ? (
                              <span className="text-[11px] text-slate-400">Em dia</span>
                            ) : isConfirming ? (
                              <div className="inline-flex items-center gap-1.5 text-[11px]">
                                <button
                                  type="button"
                                  disabled={isSettling}
                                  onClick={() =>
                                    void handleSettleDoctor(doc.docKey, doc.pendingItems)
                                  }
                                  className="px-2.5 py-1 rounded bg-emerald-700 text-white font-semibold disabled:opacity-50"
                                >
                                  {isSettling ? 'Quitando...' : 'Confirmar pago'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmSettleDoctorKey(null)}
                                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                                >
                                  Cancelar
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmSettleDoctorKey(doc.docKey)}
                                className="px-3 py-1.5 rounded-lg bg-teal-800 hover:bg-teal-700 text-white text-[11px] font-semibold"
                              >
                                Dar Baixa ({doc.pendingItems.length})
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Detailed Exam Ledger */}
          <section className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Detalhamento por Exame ({visibleEntries.length})
              </h2>
              {isManager && selectedDoctorKey !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setSelectedDoctorKey('ALL')}
                  className="text-xs font-medium text-teal-700 dark:text-cyan-400 hover:underline"
                >
                  Mostrar todos os profissionais
                </button>
              )}
            </div>

            {visibleEntries.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                Nenhum exame encontrado para os filtros selecionados. Finalize exames na Estação de Laudo ou desmarque &ldquo;Somente exames laudados&rdquo; para ver agendamentos futuros.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">Data</th>
                      <th className="py-2.5 px-4">Paciente / Exame</th>
                      {isManager && <th className="py-2.5 px-4">Profissional</th>}
                      <th className="py-2.5 px-4 text-right">Valor Exame</th>
                      <th className="py-2.5 px-4 text-right">
                        {isManager ? 'Repasse Médico' : 'Meu Repasse'}
                      </th>
                      <th className="py-2.5 px-4">Situação</th>
                      {isManager && <th className="py-2.5 px-4 text-right">Ações</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {visibleEntries.map((entry) => {
                      const isEditing = editingAptId === entry.apt.appointmentId;
                      const isSavingRow = savingAptId === entry.apt.appointmentId;
                      const examLabel = entry.apt.specialty
                        ? t.specialties[entry.apt.specialty]
                        : 'Ultrassonografia';

                      return (
                        <tr
                          key={entry.apt.appointmentId}
                          className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
                        >
                          <td className="py-3 px-4 whitespace-nowrap font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {formatDateBR(entry.apt.scheduledDate)}
                            <span className="block text-[11px] text-slate-400">
                              {entry.apt.scheduledTime}
                            </span>
                          </td>

                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {entry.apt.patientName}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {examLabel} ·{' '}
                              {entry.apt.paymentType === 'convenio'
                                ? entry.apt.insuranceName || 'Convênio'
                                : 'Particular'}
                            </p>
                          </td>

                          {isManager && (
                            <td className="py-3 px-4 whitespace-nowrap text-slate-700 dark:text-slate-300">
                              {entry.doctorLabel}
                            </td>
                          )}

                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {isEditing ? (
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                value={editPriceStr}
                                onChange={(e) => setEditPriceStr(e.target.value)}
                                className="w-24 px-2 py-1 rounded border border-teal-500 bg-white dark:bg-slate-950 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100"
                              />
                            ) : (
                              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                                {formatCurrencyBRL(entry.effectivePrice)}
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {isEditing ? (
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                value={editPayoutStr}
                                onChange={(e) => setEditPayoutStr(e.target.value)}
                                className="w-24 px-2 py-1 rounded border border-teal-500 bg-white dark:bg-slate-950 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100"
                              />
                            ) : (
                              <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                                {formatCurrencyBRL(entry.effectivePayout)}
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap">
                            {entry.payoutStatus === 'PAGO' ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Pago
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300">
                                <Clock className="w-3.5 h-3.5" />
                                {isManager ? 'A pagar' : 'A receber'}
                              </span>
                            )}
                          </td>

                          {isManager && (
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {isEditing ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isSavingRow}
                                    onClick={() =>
                                      void handleSaveInlineEntry(entry.apt.appointmentId)
                                    }
                                    className="px-2.5 py-1 rounded bg-teal-800 text-white text-[11px] font-semibold"
                                  >
                                    Salvar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingAptId(null)}
                                    className="p-1 rounded text-slate-400 hover:text-slate-700"
                                    aria-label="Cancelar edição"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => startEditingEntry(entry)}
                                    className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                                    title="Editar valor do exame / repasse"
                                    aria-label="Editar valores"
                                  >
                                    <Pencil className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isSavingRow}
                                    onClick={() => void handleTogglePayoutStatus(entry)}
                                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                                      entry.payoutStatus === 'PAGO'
                                        ? 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                                        : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                                    }`}
                                  >
                                    {entry.payoutStatus === 'PAGO' ? 'Estornar' : 'Marcar Pago'}
                                  </button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
