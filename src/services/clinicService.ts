import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import {
  CLINIC_PLAN_PRESETS,
  ClinicAppointment,
  ClinicAppointmentStatus,
  ClinicChatChannel,
  ClinicChatMessage,
  ClinicDoctor,
  ClinicPayoutStatus,
  ClinicPlanTier,
  ClinicProfile,
  ClinicQuote,
  ClinicQuoteItem,
  ClinicQuoteStatus,
  ClinicRepasseType,
  ClinicRole,
  CreateClinicAppointmentInput,
  CreateClinicQuoteInput,
  getCurrentTimeHHmm,
  getDefaultTransducerForSpecialty,
  getTodayIsoDate,
} from '../types/clinic';
import { StandardizedRadiologyReport } from '../types/report';
import { TransducerType, UltrasoundSpecialty } from '../types/ultrasound';

const MAX_LOGO_DATA_URL_LENGTH = 165_000;

export function getClinicIdForUser(uid: string): string {
  return `clinic-${uid}`;
}

function timestampToIso(value: unknown): string | undefined {
  if (!value) return undefined;
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    try {
      const fn = (value as { toDate: () => Date }).toDate;
      return fn().toISOString();
    } catch {
      return undefined;
    }
  }
  if (typeof value === 'string') return value;
  return undefined;
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function sanitizeDate(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  return getTodayIsoDate();
}

function sanitizeTime(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (/^\d{2}:\d{2}$/.test(trimmed)) return trimmed;
  return getCurrentTimeHHmm();
}

function sanitizeAge(raw?: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return 0;
  return Math.min(120, Math.round(raw));
}

function sanitizeMoney(raw?: number, max = 100000): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return 0;
  return Number(Math.min(max, raw).toFixed(2));
}

function sanitizeExamPrices(raw?: Record<string, number>): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const clean: Record<string, number> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (typeof key === 'string' && key.length > 0 && key.length <= 40 && typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      clean[key] = sanitizeMoney(val);
    }
  }
  return clean;
}

function sanitizeDoctors(doctors: ClinicDoctor[]): ClinicDoctor[] {
  return doctors
    .map((d, idx) => {
      const repasseType: ClinicRepasseType = d.repasseType === 'fixed' ? 'fixed' : 'percent';
      const defaultVal = repasseType === 'percent' ? 50 : 0;
      const rawVal =
        typeof d.repasseValue === 'number' && Number.isFinite(d.repasseValue)
          ? Math.max(0, d.repasseValue)
          : defaultVal;
      const repasseValue =
        repasseType === 'percent' ? Math.min(100, Number(rawVal.toFixed(2))) : sanitizeMoney(rawVal);

      return {
        id:
          (d.id || `doc-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) ||
          `doc-${idx + 1}`,
        name: d.name.trim().slice(0, 120),
        crm: d.crm.trim().toUpperCase().slice(0, 40),
        repasseType,
        repasseValue,
      };
    })
    .filter((d) => d.name.length > 0)
    .slice(0, 25);
}

function mapDocToClinicProfile(data: Record<string, unknown>): ClinicProfile {
  const rawRooms = Array.isArray(data.rooms) ? data.rooms : [];
  const rooms = rawRooms
    .filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
    .slice(0, 12);

  const rawDoctors = Array.isArray(data.doctors) ? data.doctors : [];
  const doctors: ClinicDoctor[] = rawDoctors
    .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
    .map((d, idx) => {
      const repasseType: ClinicRepasseType = d.repasseType === 'fixed' ? 'fixed' : 'percent';
      const repasseValue =
        typeof d.repasseValue === 'number' && Number.isFinite(d.repasseValue)
          ? d.repasseValue
          : repasseType === 'percent'
            ? 50
            : 0;
      return {
        id: typeof d.id === 'string' && d.id ? d.id : `doc-${idx + 1}`,
        name: typeof d.name === 'string' ? d.name : '',
        crm: typeof d.crm === 'string' ? d.crm : '',
        repasseType,
        repasseValue,
      };
    })
    .filter((d) => d.name.trim().length > 0)
    .slice(0, 25);

  const rawExamPrices =
    data.examPrices && typeof data.examPrices === 'object'
      ? sanitizeExamPrices(data.examPrices as Record<string, number>)
      : {};

  const clinicPlan: ClinicPlanTier =
    data.clinicPlan === 'solo' || data.clinicPlan === 'equipe' || data.clinicPlan === 'custom'
      ? data.clinicPlan
      : 'equipe';
  const preset =
    clinicPlan === 'solo' ? CLINIC_PLAN_PRESETS.solo : CLINIC_PLAN_PRESETS.equipe;
  const maxDoctors =
    typeof data.maxDoctors === 'number' && Number.isFinite(data.maxDoctors)
      ? Math.max(1, Math.min(25, Math.round(data.maxDoctors)))
      : preset.maxDoctors;
  const maxReceptionists =
    typeof data.maxReceptionists === 'number' && Number.isFinite(data.maxReceptionists)
      ? Math.max(1, Math.min(10, Math.round(data.maxReceptionists)))
      : preset.maxReceptionists;

  return {
    clinicId: String(data.clinicId || ''),
    ownerUid: String(data.ownerUid || ''),
    name: String(data.name || 'Clínica de Ultrassonografia'),
    cnpj: String(data.cnpj || ''),
    address: String(data.address || ''),
    phone: String(data.phone || ''),
    logoDataUrl: String(data.logoDataUrl || ''),
    rooms: rooms.length > 0 ? rooms : ['Sala USG 1'],
    doctors,
    examPrices: rawExamPrices,
    localArchiveFolderName:
      typeof data.localArchiveFolderName === 'string' ? data.localArchiveFolderName : '',
    clinicPlan,
    maxDoctors,
    maxReceptionists,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function mapDocToAppointment(data: Record<string, unknown>): ClinicAppointment {
  const gender =
    data.patientGender === 'M' || data.patientGender === 'F' || data.patientGender === 'Outro'
      ? data.patientGender
      : 'F';
  const paymentType = data.paymentType === 'convenio' ? 'convenio' : 'particular';
  const validStatuses: ClinicAppointmentStatus[] = [
    'AGENDADO',
    'AGUARDANDO',
    'EM_EXAME',
    'LAUDADO',
    'ENTREGUE',
    'CANCELADO',
  ];
  const status: ClinicAppointmentStatus = validStatuses.includes(
    data.status as ClinicAppointmentStatus
  )
    ? (data.status as ClinicAppointmentStatus)
    : 'AGENDADO';

  const payoutStatus: ClinicPayoutStatus = data.payoutStatus === 'PAGO' ? 'PAGO' : 'PENDENTE';

  return {
    appointmentId: String(data.appointmentId || ''),
    clinicId: String(data.clinicId || ''),
    ownerUid: String(data.ownerUid || ''),
    scheduledDate: sanitizeDate(String(data.scheduledDate || '')),
    scheduledTime: sanitizeTime(String(data.scheduledTime || '')),
    patientName: String(data.patientName || ''),
    patientCpf: String(data.patientCpf || ''),
    patientBirthDate: String(data.patientBirthDate || ''),
    patientAge: sanitizeAge(Number(data.patientAge || 0)),
    patientGender: gender,
    patientPhone: String(data.patientPhone || ''),
    specialty: String(data.specialty || '') as UltrasoundSpecialty | '',
    transducer: String(data.transducer || '') as TransducerType | '',
    doctorName: String(data.doctorName || ''),
    doctorCrm: String(data.doctorCrm || ''),
    room: String(data.room || ''),
    paymentType,
    insuranceName: String(data.insuranceName || ''),
    notes: String(data.notes || ''),
    status,
    examId: String(data.examId || ''),
    examPrice:
      typeof data.examPrice === 'number' && Number.isFinite(data.examPrice)
        ? data.examPrice
        : undefined,
    doctorPayoutAmount:
      typeof data.doctorPayoutAmount === 'number' && Number.isFinite(data.doctorPayoutAmount)
        ? data.doctorPayoutAmount
        : undefined,
    payoutStatus,
    payoutPaidAt: timestampToIso(data.payoutPaidAt),
    reportSnapshot:
      data.reportSnapshot && typeof data.reportSnapshot === 'object'
        ? (data.reportSnapshot as StandardizedRadiologyReport)
        : undefined,
    checkedInAt: timestampToIso(data.checkedInAt),
    startedAt: timestampToIso(data.startedAt),
    reportedAt: timestampToIso(data.reportedAt),
    deliveredAt: timestampToIso(data.deliveredAt),
    localPdfRelativePath:
      typeof data.localPdfRelativePath === 'string' ? data.localPdfRelativePath : '',
    localPdfFileName:
      typeof data.localPdfFileName === 'string' ? data.localPdfFileName : '',
    localArchivedAt: timestampToIso(data.localArchivedAt),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function mapDocToMessage(data: Record<string, unknown>): ClinicChatMessage {
  const channel: ClinicChatChannel =
    data.channel === 'recepcao_medicos' || data.channel === 'gestao' ? data.channel : 'geral';
  const senderRole: ClinicRole =
    data.senderRole === 'recepcao' || data.senderRole === 'medico' ? data.senderRole : 'gestor';
  const priority = data.priority === 'urgente' ? 'urgente' : 'normal';

  return {
    messageId: String(data.messageId || ''),
    clinicId: String(data.clinicId || ''),
    ownerUid: String(data.ownerUid || ''),
    channel,
    senderName: String(data.senderName || 'Equipe'),
    senderRole,
    text: String(data.text || ''),
    priority,
    createdAt: timestampToIso(data.createdAt),
  };
}

function mapDocToQuote(data: Record<string, unknown>): ClinicQuote {
  const rawItems = Array.isArray(data.items) ? data.items : [];
  const items: ClinicQuoteItem[] = rawItems
    .filter((i): i is Record<string, unknown> => Boolean(i && typeof i === 'object'))
    .map((i, idx) => ({
      id: typeof i.id === 'string' && i.id ? i.id : `item-${idx + 1}`,
      specialty: String(i.specialty || '') as UltrasoundSpecialty | '',
      description: String(i.description || 'Ultrassonografia'),
      price: sanitizeMoney(Number(i.price || 0)),
    }))
    .slice(0, 15);

  const validStatuses: ClinicQuoteStatus[] = [
    'RASCUNHO',
    'ENVIADO',
    'APROVADO',
    'CONVERTIDO',
    'REALIZADO',
    'RECUSADO',
  ];
  const status: ClinicQuoteStatus = validStatuses.includes(data.status as ClinicQuoteStatus)
    ? (data.status as ClinicQuoteStatus)
    : 'ENVIADO';

  const createdByRole: ClinicRole =
    data.createdByRole === 'recepcao' || data.createdByRole === 'medico'
      ? data.createdByRole
      : 'gestor';

  return {
    quoteId: String(data.quoteId || ''),
    clinicId: String(data.clinicId || ''),
    ownerUid: String(data.ownerUid || ''),
    patientName: String(data.patientName || ''),
    patientPhone: String(data.patientPhone || ''),
    patientCpf: String(data.patientCpf || ''),
    paymentType: data.paymentType === 'convenio' ? 'convenio' : 'particular',
    insuranceName: String(data.insuranceName || ''),
    items,
    subtotal: sanitizeMoney(Number(data.subtotal || 0), 500000),
    discount: sanitizeMoney(Number(data.discount || 0), 500000),
    total: sanitizeMoney(Number(data.total || 0), 500000),
    validUntil: sanitizeDate(String(data.validUntil || '')),
    status,
    notes: String(data.notes || ''),
    createdByRole,
    convertedAppointmentId:
      typeof data.convertedAppointmentId === 'string' ? data.convertedAppointmentId : '',
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

class ClinicService {
  public async ensureClinicProfile(
    uid: string,
    ownerName: string,
    ownerCrm: string
  ): Promise<ClinicProfile> {
    const clinicId = getClinicIdForUser(uid);
    const path = `clinics/${clinicId}`;
    const clinicRef = doc(db, 'clinics', clinicId);

    try {
      const snap = await getDoc(clinicRef);
      if (snap.exists()) {
        return mapDocToClinicProfile(snap.data() as Record<string, unknown>);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }

    const cleanOwnerName = (ownerName || 'Médico(a) Responsável').trim().slice(0, 120);
    const cleanOwnerCrm = (ownerCrm || '').trim().toUpperCase().slice(0, 40);
    const initialDoctors: ClinicDoctor[] = [
      {
        id: 'doc-owner',
        name: cleanOwnerName,
        crm: cleanOwnerCrm,
        repasseType: 'percent',
        repasseValue: 50,
      },
    ];
    const initialRooms = ['Sala USG 1', 'Sala USG 2'];

    const payload = {
      clinicId,
      ownerUid: uid,
      name: 'UltrAI Med Clínica',
      cnpj: '',
      address: '',
      phone: '',
      logoDataUrl: '',
      rooms: initialRooms,
      doctors: initialDoctors,
      examPrices: {},
      clinicPlan: 'equipe' as ClinicPlanTier,
      maxDoctors: CLINIC_PLAN_PRESETS.equipe.maxDoctors,
      maxReceptionists: CLINIC_PLAN_PRESETS.equipe.maxReceptionists,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(clinicRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    return {
      clinicId,
      ownerUid: uid,
      name: payload.name,
      cnpj: '',
      address: '',
      phone: '',
      logoDataUrl: '',
      rooms: initialRooms,
      doctors: initialDoctors,
      examPrices: {},
      clinicPlan: 'equipe',
      maxDoctors: CLINIC_PLAN_PRESETS.equipe.maxDoctors,
      maxReceptionists: CLINIC_PLAN_PRESETS.equipe.maxReceptionists,
    };
  }

  public subscribeClinicProfile(
    clinicId: string,
    onData: (profile: ClinicProfile | null) => void,
    onError?: (error: unknown) => void
  ): () => void {
    const path = `clinics/${clinicId}`;
    const clinicRef = doc(db, 'clinics', clinicId);

    return onSnapshot(
      clinicRef,
      (snap) => {
        if (!snap.exists()) {
          onData(null);
          return;
        }
        onData(mapDocToClinicProfile(snap.data() as Record<string, unknown>));
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, path);
        } catch (formatted) {
          onError?.(formatted);
        }
      }
    );
  }

  public async saveClinicProfile(
    clinicId: string,
    updates: {
      name: string;
      cnpj: string;
      address: string;
      phone: string;
      logoDataUrl: string;
      rooms: string[];
      doctors: ClinicDoctor[];
      examPrices?: Record<string, number>;
    }
  ): Promise<void> {
    const path = `clinics/${clinicId}`;
    const clinicRef = doc(db, 'clinics', clinicId);

    const sanitizedRooms = updates.rooms
      .map((r) => r.trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 12);

    const sanitizedDoctors = sanitizeDoctors(updates.doctors);

    const logoDataUrl =
      updates.logoDataUrl.length <= MAX_LOGO_DATA_URL_LENGTH ? updates.logoDataUrl : '';

    const payload: Record<string, unknown> = {
      name: (updates.name.trim() || 'UltrAI Med Clínica').slice(0, 120),
      cnpj: updates.cnpj.trim().slice(0, 32),
      address: updates.address.trim().slice(0, 240),
      phone: updates.phone.trim().slice(0, 40),
      logoDataUrl,
      rooms: sanitizedRooms.length > 0 ? sanitizedRooms : ['Sala USG 1'],
      doctors: sanitizedDoctors,
      updatedAt: serverTimestamp(),
    };

    if (updates.examPrices !== undefined) {
      payload.examPrices = sanitizeExamPrices(updates.examPrices);
    }

    try {
      await updateDoc(clinicRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  public async saveClinicFinanceConfig(
    clinicId: string,
    updates: {
      doctors?: ClinicDoctor[];
      examPrices?: Record<string, number>;
    }
  ): Promise<void> {
    const path = `clinics/${clinicId}`;
    const clinicRef = doc(db, 'clinics', clinicId);
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.doctors !== undefined) {
      payload.doctors = sanitizeDoctors(updates.doctors);
    }
    if (updates.examPrices !== undefined) {
      payload.examPrices = sanitizeExamPrices(updates.examPrices);
    }
    try {
      await updateDoc(clinicRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  public async saveClinicPlanConfig(
    clinicId: string,
    tier: ClinicPlanTier,
    customLimits?: { maxDoctors?: number; maxReceptionists?: number }
  ): Promise<void> {
    const path = `clinics/${clinicId}`;
    const clinicRef = doc(db, 'clinics', clinicId);
    const preset = tier === 'solo' ? CLINIC_PLAN_PRESETS.solo : CLINIC_PLAN_PRESETS.equipe;
    const maxDoctors =
      tier === 'custom'
        ? Math.max(1, Math.min(25, Math.round(customLimits?.maxDoctors || 5)))
        : preset.maxDoctors;
    const maxReceptionists =
      tier === 'custom'
        ? Math.max(1, Math.min(10, Math.round(customLimits?.maxReceptionists || 3)))
        : preset.maxReceptionists;

    try {
      await updateDoc(clinicRef, {
        clinicPlan: tier,
        maxDoctors,
        maxReceptionists,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  public subscribeClinicAppointments(
    clinicId: string,
    ownerUid: string,
    onData: (appointments: ClinicAppointment[]) => void,
    onError?: (error: unknown) => void
  ): () => void {
    const path = `clinics/${clinicId}/appointments`;
    const appointmentsRef = collection(db, 'clinics', clinicId, 'appointments');
    const q = query(appointmentsRef, where('ownerUid', '==', ownerUid), limit(300));

    return onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => mapDocToAppointment(d.data() as Record<string, unknown>))
          .sort((a, b) => {
            const dateCmp = a.scheduledDate.localeCompare(b.scheduledDate);
            if (dateCmp !== 0) return dateCmp;
            const timeCmp = a.scheduledTime.localeCompare(b.scheduledTime);
            if (timeCmp !== 0) return timeCmp;
            return (a.createdAt || '').localeCompare(b.createdAt || '');
          });
        onData(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (formatted) {
          onError?.(formatted);
        }
      }
    );
  }

  public async createAppointment(
    clinicId: string,
    ownerUid: string,
    input: CreateClinicAppointmentInput
  ): Promise<string> {
    const appointmentId = generateId('apt');
    const path = `clinics/${clinicId}/appointments/${appointmentId}`;
    const docRef = doc(db, 'clinics', clinicId, 'appointments', appointmentId);

    const status: ClinicAppointmentStatus = input.status || 'AGENDADO';
    const resolvedTransducer =
      input.transducer || getDefaultTransducerForSpecialty(input.specialty);

    const payload: Record<string, unknown> = {
      appointmentId,
      clinicId,
      ownerUid,
      scheduledDate: sanitizeDate(input.scheduledDate),
      scheduledTime: sanitizeTime(input.scheduledTime),
      patientName: input.patientName.trim().slice(0, 120),
      patientCpf: (input.patientCpf || '').trim().slice(0, 20),
      patientBirthDate: (input.patientBirthDate || '').trim().slice(0, 20),
      patientAge: sanitizeAge(input.patientAge),
      patientGender: input.patientGender || 'F',
      patientPhone: (input.patientPhone || '').trim().slice(0, 30),
      specialty: (input.specialty || '').slice(0, 40),
      transducer: (resolvedTransducer || '').slice(0, 24),
      doctorName: (input.doctorName || '').trim().slice(0, 120),
      doctorCrm: (input.doctorCrm || '').trim().toUpperCase().slice(0, 40),
      room: (input.room || '').trim().slice(0, 60),
      paymentType: input.paymentType === 'convenio' ? 'convenio' : 'particular',
      insuranceName:
        input.paymentType === 'convenio'
          ? (input.insuranceName || '').trim().slice(0, 80)
          : '',
      notes: (input.notes || '').trim().slice(0, 500),
      status,
      examId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (typeof input.examPrice === 'number' && Number.isFinite(input.examPrice)) {
      payload.examPrice = sanitizeMoney(input.examPrice);
    }
    if (typeof input.doctorPayoutAmount === 'number' && Number.isFinite(input.doctorPayoutAmount)) {
      payload.doctorPayoutAmount = sanitizeMoney(input.doctorPayoutAmount);
    }
    if (input.payoutStatus) {
      payload.payoutStatus = input.payoutStatus === 'PAGO' ? 'PAGO' : 'PENDENTE';
    } else {
      payload.payoutStatus = 'PENDENTE';
    }

    if (status === 'AGUARDANDO') {
      payload.checkedInAt = serverTimestamp();
    }

    try {
      await setDoc(docRef, payload);
      return appointmentId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  public async updateAppointment(
    clinicId: string,
    appointmentId: string,
    updates: Partial<CreateClinicAppointmentInput> & { examId?: string }
  ): Promise<void> {
    const path = `clinics/${clinicId}/appointments/${appointmentId}`;
    const docRef = doc(db, 'clinics', clinicId, 'appointments', appointmentId);

    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };

    if (updates.scheduledDate !== undefined) {
      payload.scheduledDate = sanitizeDate(updates.scheduledDate);
    }
    if (updates.scheduledTime !== undefined) {
      payload.scheduledTime = sanitizeTime(updates.scheduledTime);
    }
    if (updates.patientName !== undefined) {
      const name = updates.patientName.trim().slice(0, 120);
      if (name) payload.patientName = name;
    }
    if (updates.patientCpf !== undefined) {
      payload.patientCpf = updates.patientCpf.trim().slice(0, 20);
    }
    if (updates.patientBirthDate !== undefined) {
      payload.patientBirthDate = updates.patientBirthDate.trim().slice(0, 20);
    }
    if (updates.patientAge !== undefined) {
      payload.patientAge = sanitizeAge(updates.patientAge);
    }
    if (updates.patientGender !== undefined) {
      payload.patientGender = updates.patientGender;
    }
    if (updates.patientPhone !== undefined) {
      payload.patientPhone = updates.patientPhone.trim().slice(0, 30);
    }
    if (updates.specialty !== undefined) {
      payload.specialty = updates.specialty.slice(0, 40);
    }
    if (updates.transducer !== undefined) {
      payload.transducer = updates.transducer.slice(0, 24);
    }
    if (updates.doctorName !== undefined) {
      payload.doctorName = updates.doctorName.trim().slice(0, 120);
    }
    if (updates.doctorCrm !== undefined) {
      payload.doctorCrm = updates.doctorCrm.trim().toUpperCase().slice(0, 40);
    }
    if (updates.room !== undefined) {
      payload.room = updates.room.trim().slice(0, 60);
    }
    if (updates.paymentType !== undefined) {
      payload.paymentType = updates.paymentType === 'convenio' ? 'convenio' : 'particular';
      if (updates.paymentType !== 'convenio') {
        payload.insuranceName = '';
      }
    }
    if (updates.insuranceName !== undefined) {
      payload.insuranceName = updates.insuranceName.trim().slice(0, 80);
    }
    if (updates.notes !== undefined) {
      payload.notes = updates.notes.trim().slice(0, 500);
    }
    if (updates.status !== undefined) {
      payload.status = updates.status;
    }
    if (updates.examId !== undefined) {
      payload.examId = updates.examId.slice(0, 128);
    }
    if (updates.examPrice !== undefined) {
      payload.examPrice = sanitizeMoney(updates.examPrice);
    }
    if (updates.doctorPayoutAmount !== undefined) {
      payload.doctorPayoutAmount = sanitizeMoney(updates.doctorPayoutAmount);
    }
    if (updates.payoutStatus !== undefined) {
      payload.payoutStatus = updates.payoutStatus === 'PAGO' ? 'PAGO' : 'PENDENTE';
      if (updates.payoutStatus === 'PAGO') {
        payload.payoutPaidAt = serverTimestamp();
      }
    }

    try {
      await updateDoc(docRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  public async updateAppointmentFinance(
    clinicId: string,
    appointmentId: string,
    updates: {
      examPrice?: number;
      doctorPayoutAmount?: number;
      payoutStatus?: ClinicPayoutStatus;
    }
  ): Promise<void> {
    const path = `clinics/${clinicId}/appointments/${appointmentId}`;
    const docRef = doc(db, 'clinics', clinicId, 'appointments', appointmentId);
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.examPrice !== undefined) {
      payload.examPrice = sanitizeMoney(updates.examPrice);
    }
    if (updates.doctorPayoutAmount !== undefined) {
      payload.doctorPayoutAmount = sanitizeMoney(updates.doctorPayoutAmount);
    }
    if (updates.payoutStatus !== undefined) {
      payload.payoutStatus = updates.payoutStatus;
      if (updates.payoutStatus === 'PAGO') {
        payload.payoutPaidAt = serverTimestamp();
      }
    }
    try {
      await updateDoc(docRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  public async settleDoctorPayouts(
    clinicId: string,
    items: Array<{
      appointmentId: string;
      examPrice: number;
      doctorPayoutAmount: number;
    }>
  ): Promise<void> {
    if (items.length === 0) return;
    const path = `clinics/${clinicId}/appointments`;
    try {
      const batch = writeBatch(db);
      for (const item of items.slice(0, 100)) {
        const ref = doc(db, 'clinics', clinicId, 'appointments', item.appointmentId);
        batch.update(ref, {
          examPrice: sanitizeMoney(item.examPrice),
          doctorPayoutAmount: sanitizeMoney(item.doctorPayoutAmount),
          payoutStatus: 'PAGO',
          payoutPaidAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  public async transitionAppointmentStatus(
    clinicId: string,
    appointmentId: string,
    nextStatus: ClinicAppointmentStatus,
    extra?: { examId?: string }
  ): Promise<void> {
    const path = `clinics/${clinicId}/appointments/${appointmentId}`;
    const docRef = doc(db, 'clinics', clinicId, 'appointments', appointmentId);

    const payload: Record<string, unknown> = {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    };

    if (nextStatus === 'AGUARDANDO') {
      payload.checkedInAt = serverTimestamp();
    } else if (nextStatus === 'EM_EXAME') {
      payload.startedAt = serverTimestamp();
    } else if (nextStatus === 'LAUDADO') {
      payload.reportedAt = serverTimestamp();
    } else if (nextStatus === 'ENTREGUE') {
      payload.deliveredAt = serverTimestamp();
    }

    if (extra?.examId) {
      payload.examId = extra.examId.slice(0, 128);
    }

    try {
      await updateDoc(docRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  public async finalizeAppointmentReport(
    clinicId: string,
    appointmentId: string,
    report: StandardizedRadiologyReport,
    examId: string
  ): Promise<void> {
    const path = `clinics/${clinicId}/appointments/${appointmentId}`;
    const docRef = doc(db, 'clinics', clinicId, 'appointments', appointmentId);

    const sanitizedReport = stripUndefinedDeep(report);

    try {
      await updateDoc(docRef, {
        status: 'LAUDADO',
        examId: examId.slice(0, 128),
        reportSnapshot: sanitizedReport,
        reportedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  public async saveClinicLocalFolderName(
    clinicId: string,
    folderName: string
  ): Promise<void> {
    const path = `clinics/${clinicId}`;
    const clinicRef = doc(db, 'clinics', clinicId);
    try {
      await updateDoc(clinicRef, {
        localArchiveFolderName: folderName.trim().slice(0, 160),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  public async saveAppointmentLocalArchive(
    clinicId: string,
    appointmentId: string,
    archive: {
      localPdfRelativePath: string;
      localPdfFileName: string;
    }
  ): Promise<void> {
    const path = `clinics/${clinicId}/appointments/${appointmentId}`;
    const docRef = doc(db, 'clinics', clinicId, 'appointments', appointmentId);
    try {
      await updateDoc(docRef, {
        localPdfRelativePath: archive.localPdfRelativePath.trim().slice(0, 320),
        localPdfFileName: archive.localPdfFileName.trim().slice(0, 200),
        localArchivedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  public async clearAppointmentLocalArchive(
    clinicId: string,
    appointmentId: string
  ): Promise<void> {
    const path = `clinics/${clinicId}/appointments/${appointmentId}`;
    const docRef = doc(db, 'clinics', clinicId, 'appointments', appointmentId);
    try {
      await updateDoc(docRef, {
        localPdfRelativePath: '',
        localPdfFileName: '',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  public async deleteAppointment(clinicId: string, appointmentId: string): Promise<void> {
    const path = `clinics/${clinicId}/appointments/${appointmentId}`;
    const docRef = doc(db, 'clinics', clinicId, 'appointments', appointmentId);
    try {
      await deleteDoc(docRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  // ---- INTERNAL CLINIC CHAT ----

  public subscribeClinicMessages(
    clinicId: string,
    ownerUid: string,
    onData: (messages: ClinicChatMessage[]) => void,
    onError?: (error: unknown) => void
  ): () => void {
    const path = `clinics/${clinicId}/messages`;
    const messagesRef = collection(db, 'clinics', clinicId, 'messages');
    const q = query(messagesRef, where('ownerUid', '==', ownerUid), limit(150));

    return onSnapshot(
      q,
      (snapshot) => {
        const pendingIso = '9999-12-31T23:59:59.999Z';
        const list = snapshot.docs
          .map((d) => mapDocToMessage(d.data() as Record<string, unknown>))
          .sort((a, b) => (a.createdAt || pendingIso).localeCompare(b.createdAt || pendingIso));
        onData(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (formatted) {
          onError?.(formatted);
        }
      }
    );
  }

  public async sendClinicMessage(
    clinicId: string,
    ownerUid: string,
    input: {
      channel: ClinicChatChannel;
      senderName: string;
      senderRole: ClinicRole;
      text: string;
      priority?: 'normal' | 'urgente';
    }
  ): Promise<string> {
    const cleanText = input.text.trim().slice(0, 1000);
    if (!cleanText) return '';
    const messageId = generateId('msg');
    const path = `clinics/${clinicId}/messages/${messageId}`;
    const docRef = doc(db, 'clinics', clinicId, 'messages', messageId);

    try {
      await setDoc(docRef, {
        messageId,
        clinicId,
        ownerUid,
        channel: input.channel,
        senderName: (input.senderName.trim() || 'Equipe').slice(0, 120),
        senderRole: input.senderRole,
        text: cleanText,
        priority: input.priority === 'urgente' ? 'urgente' : 'normal',
        createdAt: serverTimestamp(),
      });
      return messageId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  public async deleteClinicMessage(clinicId: string, messageId: string): Promise<void> {
    const path = `clinics/${clinicId}/messages/${messageId}`;
    const docRef = doc(db, 'clinics', clinicId, 'messages', messageId);
    try {
      await deleteDoc(docRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  // ---- CLINIC QUOTES (ORÇAMENTOS) ----

  public subscribeClinicQuotes(
    clinicId: string,
    ownerUid: string,
    onData: (quotes: ClinicQuote[]) => void,
    onError?: (error: unknown) => void
  ): () => void {
    const path = `clinics/${clinicId}/quotes`;
    const quotesRef = collection(db, 'clinics', clinicId, 'quotes');
    const q = query(quotesRef, where('ownerUid', '==', ownerUid), limit(200));

    return onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => mapDocToQuote(d.data() as Record<string, unknown>))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        onData(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (formatted) {
          onError?.(formatted);
        }
      }
    );
  }

  public async createClinicQuote(
    clinicId: string,
    ownerUid: string,
    input: CreateClinicQuoteInput
  ): Promise<string> {
    const quoteId = generateId('qte');
    const path = `clinics/${clinicId}/quotes/${quoteId}`;
    const docRef = doc(db, 'clinics', clinicId, 'quotes', quoteId);

    const sanitizedItems = input.items
      .map((item, idx) => ({
        id: (item.id || `item-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || `item-${idx + 1}`,
        specialty: (item.specialty || '').slice(0, 40),
        description: (item.description.trim() || 'Ultrassonografia').slice(0, 140),
        price: sanitizeMoney(item.price),
      }))
      .slice(0, 15);

    const subtotal = sanitizeMoney(
      sanitizedItems.reduce((acc, item) => acc + item.price, 0),
      500000
    );
    const discount = Math.min(subtotal, sanitizeMoney(input.discount || 0, 500000));
    const total = sanitizeMoney(Math.max(0, subtotal - discount), 500000);

    try {
      await setDoc(docRef, {
        quoteId,
        clinicId,
        ownerUid,
        patientName: input.patientName.trim().slice(0, 120),
        patientPhone: (input.patientPhone || '').trim().slice(0, 30),
        patientCpf: (input.patientCpf || '').trim().slice(0, 20),
        paymentType: input.paymentType === 'convenio' ? 'convenio' : 'particular',
        insuranceName:
          input.paymentType === 'convenio'
            ? (input.insuranceName || '').trim().slice(0, 80)
            : '',
        items: sanitizedItems,
        subtotal,
        discount,
        total,
        validUntil: sanitizeDate(input.validUntil),
        status: input.status || 'ENVIADO',
        notes: (input.notes || '').trim().slice(0, 500),
        createdByRole: input.createdByRole,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return quoteId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  public async updateClinicQuote(
    clinicId: string,
    quoteId: string,
    updates: Partial<Omit<CreateClinicQuoteInput, 'createdByRole'>> & {
      convertedAppointmentId?: string;
    }
  ): Promise<void> {
    const path = `clinics/${clinicId}/quotes/${quoteId}`;
    const docRef = doc(db, 'clinics', clinicId, 'quotes', quoteId);

    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };

    if (updates.patientName !== undefined) {
      const name = updates.patientName.trim().slice(0, 120);
      if (name) payload.patientName = name;
    }
    if (updates.patientPhone !== undefined) {
      payload.patientPhone = updates.patientPhone.trim().slice(0, 30);
    }
    if (updates.patientCpf !== undefined) {
      payload.patientCpf = updates.patientCpf.trim().slice(0, 20);
    }
    if (updates.paymentType !== undefined) {
      payload.paymentType = updates.paymentType === 'convenio' ? 'convenio' : 'particular';
      if (updates.paymentType !== 'convenio') {
        payload.insuranceName = '';
      }
    }
    if (updates.insuranceName !== undefined) {
      payload.insuranceName = updates.insuranceName.trim().slice(0, 80);
    }
    if (updates.items !== undefined) {
      const sanitizedItems = updates.items
        .map((item, idx) => ({
          id: (item.id || `item-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || `item-${idx + 1}`,
          specialty: (item.specialty || '').slice(0, 40),
          description: (item.description.trim() || 'Ultrassonografia').slice(0, 140),
          price: sanitizeMoney(item.price),
        }))
        .slice(0, 15);
      const subtotal = sanitizeMoney(
        sanitizedItems.reduce((acc, item) => acc + item.price, 0),
        500000
      );
      const discount = Math.min(subtotal, sanitizeMoney(updates.discount ?? 0, 500000));
      const total = sanitizeMoney(Math.max(0, subtotal - discount), 500000);
      payload.items = sanitizedItems;
      payload.subtotal = subtotal;
      payload.discount = discount;
      payload.total = total;
    }
    if (updates.validUntil !== undefined) {
      payload.validUntil = sanitizeDate(updates.validUntil);
    }
    if (updates.status !== undefined) {
      payload.status = updates.status;
    }
    if (updates.notes !== undefined) {
      payload.notes = updates.notes.trim().slice(0, 500);
    }
    if (updates.convertedAppointmentId !== undefined) {
      payload.convertedAppointmentId = updates.convertedAppointmentId.slice(0, 128);
    }

    try {
      await updateDoc(docRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  public async deleteClinicQuote(clinicId: string, quoteId: string): Promise<void> {
    const path = `clinics/${clinicId}/quotes/${quoteId}`;
    const docRef = doc(db, 'clinics', clinicId, 'quotes', quoteId);
    try {
      await deleteDoc(docRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  public async compressClinicLogo(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Não foi possível ler o arquivo de imagem.'));
      reader.onload = () => {
        const src = typeof reader.result === 'string' ? reader.result : '';
        if (!src) {
          reject(new Error('Imagem inválida.'));
          return;
        }
        const img = new Image();
        img.onerror = () => reject(new Error('Formato de imagem não suportado.'));
        img.onload = () => {
          const maxW = 360;
          const maxH = 140;
          const ratio = Math.min(maxW / (img.naturalWidth || 1), maxH / (img.naturalHeight || 1), 1);
          const targetW = Math.max(1, Math.round((img.naturalWidth || 1) * ratio));
          const targetH = Math.max(1, Math.round((img.naturalHeight || 1) * ratio));

          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Falha ao processar imagem do logo.'));
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);

          let dataUrl = canvas.toDataURL('image/png');
          if (dataUrl.length > MAX_LOGO_DATA_URL_LENGTH) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          }
          if (dataUrl.length > MAX_LOGO_DATA_URL_LENGTH) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.65);
          }
          resolve(dataUrl);
        };
        img.src = src;
      };
      reader.readAsDataURL(file);
    });
  }
}

export const clinicService = new ClinicService();
