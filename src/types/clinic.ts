import { UltrasoundSpecialty, TransducerType } from './ultrasound';
import { StandardizedRadiologyReport } from './report';

export type ClinicRole = 'gestor' | 'recepcao' | 'medico';

export type ClinicStaffRole = 'recepcao' | 'medico';

export type ClinicPlanTier = 'solo' | 'equipe' | 'custom';

export interface ClinicPlanLimits {
  tier: ClinicPlanTier;
  label: string;
  priceLabel: string;
  maxDoctors: number;
  maxReceptionists: number;
}

export const CLINIC_PLAN_PRESETS: Record<'solo' | 'equipe', ClinicPlanLimits> = {
  solo: {
    tier: 'solo',
    label: 'UltrAI Med Clínica Solo',
    priceLabel: 'R$ 99,90/mês',
    maxDoctors: 1,
    maxReceptionists: 1,
  },
  equipe: {
    tier: 'equipe',
    label: 'UltrAI Med Clínica Equipe',
    priceLabel: 'R$ 199,90/mês',
    maxDoctors: 3,
    maxReceptionists: 3,
  },
};

export function resolveClinicPlanLimits(profile?: ClinicProfile | null): ClinicPlanLimits {
  const tier: ClinicPlanTier =
    profile?.clinicPlan === 'solo' ||
    profile?.clinicPlan === 'equipe' ||
    profile?.clinicPlan === 'custom'
      ? profile.clinicPlan
      : 'equipe';

  if (tier === 'solo') {
    return CLINIC_PLAN_PRESETS.solo;
  }
  if (tier === 'equipe') {
    return CLINIC_PLAN_PRESETS.equipe;
  }
  const maxDoctors =
    typeof profile?.maxDoctors === 'number' && Number.isFinite(profile.maxDoctors)
      ? Math.max(1, Math.min(25, Math.round(profile.maxDoctors)))
      : 5;
  const maxReceptionists =
    typeof profile?.maxReceptionists === 'number' && Number.isFinite(profile.maxReceptionists)
      ? Math.max(1, Math.min(10, Math.round(profile.maxReceptionists)))
      : 3;
  return {
    tier: 'custom',
    label: 'UltrAI Med Clínica Sob Medida',
    priceLabel: 'Sob consulta',
    maxDoctors,
    maxReceptionists,
  };
}

export interface ClinicStaffMember {
  uid: string;
  clinicId: string;
  ownerUid: string;
  email: string;
  name: string;
  role: ClinicStaffRole;
  crm: string;
  active: boolean;
  mustChangePassword: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateClinicStaffInput {
  name: string;
  email: string;
  role: ClinicStaffRole;
  crm?: string;
  tempPassword: string;
}

export type ClinicViewTab =
  | 'clinic_queue'
  | 'clinic_schedule'
  | 'clinic_quotes'
  | 'clinic_history'
  | 'clinic_chat'
  | 'clinic_finance'
  | 'diagnostic'
  | 'measurements'
  | 'clinic_settings';

export type ClinicAppointmentStatus =
  | 'AGENDADO'
  | 'AGUARDANDO'
  | 'EM_EXAME'
  | 'LAUDADO'
  | 'ENTREGUE'
  | 'CANCELADO';

export type ClinicPaymentType = 'particular' | 'convenio';

export type ClinicPayoutStatus = 'PENDENTE' | 'PAGO';

export type ClinicRepasseType = 'percent' | 'fixed';

export interface ClinicDoctor {
  id: string;
  name: string;
  crm: string;
  repasseType?: ClinicRepasseType;
  repasseValue?: number;
}

export interface ClinicBranding {
  name: string;
  cnpj?: string;
  address?: string;
  phone?: string;
  logoDataUrl?: string;
}

export interface ClinicProfile {
  clinicId: string;
  ownerUid: string;
  name: string;
  cnpj: string;
  address: string;
  phone: string;
  logoDataUrl: string;
  rooms: string[];
  doctors: ClinicDoctor[];
  examPrices?: Record<string, number>;
  localArchiveFolderName?: string;
  clinicPlan?: ClinicPlanTier;
  maxDoctors?: number;
  maxReceptionists?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ClinicAppointment {
  appointmentId: string;
  clinicId: string;
  ownerUid: string;
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime: string; // HH:mm
  patientName: string;
  patientCpf: string;
  patientBirthDate: string; // DD/MM/YYYY or YYYY-MM-DD
  patientAge: number;
  patientGender: 'M' | 'F' | 'Outro';
  patientPhone: string;
  specialty: UltrasoundSpecialty | '';
  transducer: TransducerType | '';
  doctorName: string;
  doctorCrm: string;
  room: string;
  paymentType: ClinicPaymentType;
  insuranceName: string;
  notes: string;
  status: ClinicAppointmentStatus;
  examId: string;
  examPrice?: number;
  doctorPayoutAmount?: number;
  payoutStatus?: ClinicPayoutStatus;
  payoutPaidAt?: string;
  reportSnapshot?: StandardizedRadiologyReport;
  checkedInAt?: string;
  startedAt?: string;
  reportedAt?: string;
  deliveredAt?: string;
  localPdfRelativePath?: string;
  localPdfFileName?: string;
  localArchivedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateClinicAppointmentInput {
  scheduledDate: string;
  scheduledTime: string;
  patientName: string;
  patientCpf?: string;
  patientBirthDate?: string;
  patientAge?: number;
  patientGender: 'M' | 'F' | 'Outro';
  patientPhone?: string;
  specialty: UltrasoundSpecialty | '';
  transducer?: TransducerType | '';
  doctorName?: string;
  doctorCrm?: string;
  room?: string;
  paymentType: ClinicPaymentType;
  insuranceName?: string;
  notes?: string;
  status?: ClinicAppointmentStatus;
  examPrice?: number;
  doctorPayoutAmount?: number;
  payoutStatus?: ClinicPayoutStatus;
}

export type ClinicChatChannel = 'geral' | 'recepcao_medicos' | 'gestao';

export interface ClinicChatMessage {
  messageId: string;
  clinicId: string;
  ownerUid: string;
  channel: ClinicChatChannel;
  senderName: string;
  senderRole: ClinicRole;
  text: string;
  priority: 'normal' | 'urgente';
  createdAt?: string;
}

export type ClinicQuoteStatus =
  | 'RASCUNHO'
  | 'ENVIADO'
  | 'APROVADO'
  | 'CONVERTIDO'
  | 'REALIZADO'
  | 'RECUSADO';

export interface ClinicQuoteItem {
  id: string;
  specialty: UltrasoundSpecialty | '';
  description: string;
  price: number;
}

export interface ClinicQuote {
  quoteId: string;
  clinicId: string;
  ownerUid: string;
  patientName: string;
  patientPhone: string;
  patientCpf: string;
  paymentType: ClinicPaymentType;
  insuranceName: string;
  items: ClinicQuoteItem[];
  subtotal: number;
  discount: number;
  total: number;
  validUntil: string; // YYYY-MM-DD
  status: ClinicQuoteStatus;
  notes: string;
  createdByRole: ClinicRole;
  convertedAppointmentId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateClinicQuoteInput {
  patientName: string;
  patientPhone?: string;
  patientCpf?: string;
  paymentType: ClinicPaymentType;
  insuranceName?: string;
  items: ClinicQuoteItem[];
  discount?: number;
  validUntil: string;
  status?: ClinicQuoteStatus;
  notes?: string;
  createdByRole: ClinicRole;
}

const DEFAULT_EXAM_PRICES_BRL: Partial<Record<UltrasoundSpecialty, number>> = {
  ABDOMEN: 220,
  URINARY_KIDNEYS: 200,
  PELVIC_GYN: 210,
  OBSTETRIC_INITIAL: 220,
  OBSTETRIC_MORPH_1ST: 380,
  OBSTETRIC_SECOND_TRIMESTER: 320,
  OBSTETRIC_MORPH_2ND: 420,
  OBSTETRIC_THIRD_TRIMESTER: 260,
  CERVICOMETRY: 180,
  THYROID: 200,
  CERVICAL: 210,
  BREAST: 220,
  AXILLAE: 180,
  VASCULAR_DOPPLER: 340,
  SOFT_TISSUES: 190,
  POCUS_FAST: 220,
  OCULAR: 260,
  MSK_SHOULDER: 230,
  MSK_KNEE: 230,
  MSK_WRIST: 210,
  MSK_HAND: 210,
  MSK_ELBOW: 210,
  MSK_HIP: 230,
  MSK_ANKLE: 210,
  MSK_FOOT: 210,
  MSK_ARM: 210,
  MSK_FOREARM: 210,
  MSK_THIGH: 210,
  MSK_LEG: 210,
};

export function resolveExamDefaultPrice(
  specialty: UltrasoundSpecialty | '',
  customPrices?: Record<string, number>
): number {
  if (!specialty) return 0;
  const custom = customPrices?.[specialty];
  if (typeof custom === 'number' && Number.isFinite(custom) && custom >= 0) {
    return custom;
  }
  return DEFAULT_EXAM_PRICES_BRL[specialty] ?? 200;
}

export function computeDoctorPayoutForExam(
  examPrice: number,
  doctor?: ClinicDoctor | null
): number {
  const safePrice = Number.isFinite(examPrice) && examPrice > 0 ? examPrice : 0;
  if (!doctor) return 0;
  const type: ClinicRepasseType = doctor.repasseType === 'fixed' ? 'fixed' : 'percent';
  const val =
    typeof doctor.repasseValue === 'number' && Number.isFinite(doctor.repasseValue)
      ? Math.max(0, doctor.repasseValue)
      : type === 'percent'
        ? 50
        : 0;

  if (type === 'fixed') {
    return Number(val.toFixed(2));
  }
  const pct = Math.min(100, val);
  return Number(((safePrice * pct) / 100).toFixed(2));
}

export function formatCurrencyBRL(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export const CLINIC_STATUS_META: Record<
  ClinicAppointmentStatus,
  { label: string; shortLabel: string; dotClass: string; textClass: string }
> = {
  AGENDADO: {
    label: 'Agendado',
    shortLabel: 'Agendado',
    dotClass: 'bg-slate-400 dark:bg-slate-500',
    textClass: 'text-slate-600 dark:text-slate-300',
  },
  AGUARDANDO: {
    label: 'Aguardando',
    shortLabel: 'Aguardando',
    dotClass: 'bg-amber-500',
    textClass: 'text-amber-700 dark:text-amber-300',
  },
  EM_EXAME: {
    label: 'Em Exame',
    shortLabel: 'Em Exame',
    dotClass: 'bg-cyan-500',
    textClass: 'text-cyan-700 dark:text-cyan-300',
  },
  LAUDADO: {
    label: 'Laudado',
    shortLabel: 'Laudado',
    dotClass: 'bg-emerald-500',
    textClass: 'text-emerald-700 dark:text-emerald-300',
  },
  ENTREGUE: {
    label: 'Entregue',
    shortLabel: 'Entregue',
    dotClass: 'bg-teal-700 dark:bg-teal-400',
    textClass: 'text-teal-800 dark:text-teal-300',
  },
  CANCELADO: {
    label: 'Cancelado',
    shortLabel: 'Cancelado',
    dotClass: 'bg-rose-500',
    textClass: 'text-rose-700 dark:text-rose-400',
  },
};

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getFutureIsoDate(daysAhead: number): string {
  const now = new Date();
  now.setDate(now.getDate() + daysAhead);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentTimeHHmm(): string {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function getDefaultTransducerForSpecialty(
  specialty: UltrasoundSpecialty | ''
): TransducerType | '' {
  if (!specialty) return '';
  switch (specialty) {
    case 'ABDOMEN':
    case 'URINARY_KIDNEYS':
    case 'POCUS_FAST':
    case 'OBSTETRIC_MORPH_1ST':
    case 'OBSTETRIC_SECOND_TRIMESTER':
    case 'OBSTETRIC_MORPH_2ND':
    case 'OBSTETRIC_THIRD_TRIMESTER':
      return 'CONVEX';
    case 'PELVIC_GYN':
    case 'OBSTETRIC_INITIAL':
    case 'CERVICOMETRY':
      return 'ENDOCAVITARY';
    default:
      return 'LINEAR';
  }
}
