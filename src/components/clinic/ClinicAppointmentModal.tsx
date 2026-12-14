import React, { useState, useEffect } from 'react';
import {
  ClinicAppointment,
  ClinicAppointmentStatus,
  ClinicPaymentType,
  ClinicProfile,
  ClinicQuote,
  CreateClinicAppointmentInput,
  computeDoctorPayoutForExam,
  getCurrentTimeHHmm,
  getDefaultTransducerForSpecialty,
  getTodayIsoDate,
  resolveExamDefaultPrice,
} from '../../types/clinic';
import { UltrasoundSpecialty } from '../../types/ultrasound';
import { useLanguage } from '../../i18n/LanguageContext';
import { X, CalendarPlus, Check, AlertCircle } from 'lucide-react';

interface ClinicAppointmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  clinicProfile: ClinicProfile | null;
  defaultDate?: string;
  defaultStatus?: ClinicAppointmentStatus;
  editingAppointment?: ClinicAppointment | null;
  prefillPatient?: {
    name: string;
    cpf: string;
    birthDate: string;
    age: number;
    gender: 'M' | 'F' | 'Outro';
    phone: string;
  } | null;
  prefillQuote?: ClinicQuote | null;
  onSubmit: (
    data: CreateClinicAppointmentInput,
    editingAppointmentId?: string
  ) => Promise<void>;
}

const SPECIALTY_OPTIONS: UltrasoundSpecialty[] = [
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
  'POCUS_FAST',
  'OCULAR',
  'MSK_SHOULDER',
  'MSK_KNEE',
  'MSK_WRIST',
  'MSK_HAND',
  'MSK_ELBOW',
  'MSK_HIP',
  'MSK_ANKLE',
  'MSK_FOOT',
  'MSK_ARM',
  'MSK_FOREARM',
  'MSK_THIGH',
  'MSK_LEG',
];

function maskCpf(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

function maskBirthDate(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function calcAgeFromDob(dob: string): number | null {
  const match = dob.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const d = Number(match[1]);
  const m = Number(match[2]);
  const y = Number(match[3]);
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  const today = new Date();
  let age = today.getFullYear() - y;
  const md = today.getMonth() - (m - 1);
  if (md < 0 || (md === 0 && today.getDate() < d)) age -= 1;
  if (age < 0 || age > 120) return null;
  return age;
}

export const ClinicAppointmentModal: React.FC<ClinicAppointmentModalProps> = ({
  isOpen,
  onClose,
  clinicProfile,
  defaultDate,
  defaultStatus = 'AGENDADO',
  editingAppointment,
  prefillPatient,
  prefillQuote,
  onSubmit,
}) => {
  const { t } = useLanguage();

  const [patientName, setPatientName] = useState('');
  const [patientCpf, setPatientCpf] = useState('');
  const [patientBirthDate, setPatientBirthDate] = useState('');
  const [patientAge, setPatientAge] = useState('');
  const [patientGender, setPatientGender] = useState<'M' | 'F' | 'Outro'>('F');
  const [patientPhone, setPatientPhone] = useState('');
  const [scheduledDate, setScheduledDate] = useState(defaultDate || getTodayIsoDate());
  const [scheduledTime, setScheduledTime] = useState(getCurrentTimeHHmm());
  const [specialty, setSpecialty] = useState<UltrasoundSpecialty | ''>('ABDOMEN');
  const [room, setRoom] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [paymentType, setPaymentType] = useState<ClinicPaymentType>('particular');
  const [insuranceName, setInsuranceName] = useState('');
  const [examPriceStr, setExamPriceStr] = useState('');
  const [status, setStatus] = useState<ClinicAppointmentStatus>(defaultStatus);
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    const rooms = clinicProfile?.rooms || ['Sala USG 1'];
    const doctors = clinicProfile?.doctors || [];

    if (editingAppointment) {
      setPatientName(editingAppointment.patientName);
      setPatientCpf(editingAppointment.patientCpf);
      setPatientBirthDate(editingAppointment.patientBirthDate);
      setPatientAge(editingAppointment.patientAge > 0 ? String(editingAppointment.patientAge) : '');
      setPatientGender(editingAppointment.patientGender);
      setPatientPhone(editingAppointment.patientPhone);
      setScheduledDate(editingAppointment.scheduledDate);
      setScheduledTime(editingAppointment.scheduledTime);
      setSpecialty(editingAppointment.specialty);
      setRoom(editingAppointment.room || rooms[0] || 'Sala USG 1');
      const matchedDoc = doctors.find(
        (d) =>
          d.name.toLowerCase() === editingAppointment.doctorName.toLowerCase() ||
          (d.crm && d.crm === editingAppointment.doctorCrm)
      );
      setDoctorId(matchedDoc?.id || doctors[0]?.id || '');
      setPaymentType(editingAppointment.paymentType);
      setInsuranceName(editingAppointment.insuranceName);
      const effectivePrice =
        typeof editingAppointment.examPrice === 'number'
          ? editingAppointment.examPrice
          : resolveExamDefaultPrice(editingAppointment.specialty, clinicProfile?.examPrices);
      setExamPriceStr(effectivePrice > 0 ? String(effectivePrice) : '');
      setStatus(editingAppointment.status);
      setNotes(editingAppointment.notes);
    } else if (prefillQuote) {
      const firstSpec = prefillQuote.items.find((i) => i.specialty)?.specialty || 'ABDOMEN';
      const extraExamsNote =
        prefillQuote.items.length > 1
          ? `Orçamento (${prefillQuote.items.map((i) => i.description).join(', ')}). ${prefillQuote.notes || ''}`.trim()
          : prefillQuote.notes || '';
      setPatientName(prefillQuote.patientName || '');
      setPatientCpf(prefillQuote.patientCpf || '');
      setPatientBirthDate('');
      setPatientAge('');
      setPatientGender('F');
      setPatientPhone(prefillQuote.patientPhone || '');
      setScheduledDate(defaultDate || getTodayIsoDate());
      setScheduledTime(getCurrentTimeHHmm());
      setSpecialty(firstSpec);
      setRoom(rooms[0] || 'Sala USG 1');
      setDoctorId(doctors[0]?.id || '');
      setPaymentType(prefillQuote.paymentType);
      setInsuranceName(prefillQuote.insuranceName || '');
      setExamPriceStr(String(prefillQuote.total));
      setStatus(defaultStatus);
      setNotes(extraExamsNote.slice(0, 500));
    } else {
      setPatientName(prefillPatient?.name || '');
      setPatientCpf(prefillPatient?.cpf || '');
      setPatientBirthDate(prefillPatient?.birthDate || '');
      setPatientAge(prefillPatient?.age && prefillPatient.age > 0 ? String(prefillPatient.age) : '');
      setPatientGender(prefillPatient?.gender || 'F');
      setPatientPhone(prefillPatient?.phone || '');
      setScheduledDate(defaultDate || getTodayIsoDate());
      setScheduledTime(getCurrentTimeHHmm());
      setSpecialty('ABDOMEN');
      setRoom(rooms[0] || 'Sala USG 1');
      setDoctorId(doctors[0]?.id || '');
      setPaymentType('particular');
      setInsuranceName('');
      setExamPriceStr(String(resolveExamDefaultPrice('ABDOMEN', clinicProfile?.examPrices)));
      setStatus(defaultStatus);
      setNotes('');
    }
  }, [isOpen, editingAppointment, prefillPatient, prefillQuote, clinicProfile, defaultDate, defaultStatus]);

  if (!isOpen) return null;

  const rooms = clinicProfile?.rooms?.length ? clinicProfile.rooms : ['Sala USG 1'];
  const doctors = clinicProfile?.doctors || [];

  const handleDobChange = (raw: string) => {
    const masked = maskBirthDate(raw);
    setPatientBirthDate(masked);
    const computed = calcAgeFromDob(masked);
    if (computed !== null) {
      setPatientAge(String(computed));
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = patientName.trim();
    if (!trimmedName) {
      setErrorMsg('Informe o nome do paciente.');
      return;
    }

    const selectedDoctor = doctors.find((d) => d.id === doctorId) || doctors[0];
    const parsedAge = Number(patientAge);
    const sanitizedAge =
      patientAge.trim() !== '' && Number.isFinite(parsedAge) && parsedAge >= 0
        ? Math.min(120, Math.round(parsedAge))
        : 0;
    const parsedPrice = Number(examPriceStr.replace(',', '.'));
    const sanitizedPrice =
      examPriceStr.trim() !== '' && Number.isFinite(parsedPrice) && parsedPrice >= 0
        ? Number(parsedPrice.toFixed(2))
        : resolveExamDefaultPrice(specialty, clinicProfile?.examPrices);
    const computedPayout = computeDoctorPayoutForExam(sanitizedPrice, selectedDoctor);

    setIsSaving(true);
    setErrorMsg(null);
    try {
      await onSubmit(
        {
          scheduledDate,
          scheduledTime,
          patientName: trimmedName,
          patientCpf: patientCpf.trim(),
          patientBirthDate: patientBirthDate.trim(),
          patientAge: sanitizedAge,
          patientGender,
          patientPhone: patientPhone.trim(),
          specialty,
          transducer: getDefaultTransducerForSpecialty(specialty),
          doctorName: selectedDoctor?.name || editingAppointment?.doctorName || '',
          doctorCrm: selectedDoctor?.crm || editingAppointment?.doctorCrm || '',
          room: room || rooms[0] || 'Sala USG 1',
          paymentType,
          insuranceName: paymentType === 'convenio' ? insuranceName.trim() : '',
          notes: notes.trim(),
          status,
          examPrice: sanitizedPrice,
          doctorPayoutAmount:
            editingAppointment?.doctorPayoutAmount !== undefined
              ? editingAppointment.doctorPayoutAmount
              : computedPayout,
          payoutStatus: editingAppointment?.payoutStatus || 'PENDENTE',
        },
        editingAppointment?.appointmentId
      );
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível salvar o agendamento. Tente novamente.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={editingAppointment ? 'Editar agendamento' : 'Novo agendamento ou encaixe'}
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-xl max-h-[90dvh] overflow-y-auto shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 sticky top-0 bg-white dark:bg-slate-900 z-10">
          <div className="flex items-center gap-2">
            <CalendarPlus className="w-4 h-4 text-teal-700 dark:text-cyan-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {editingAppointment ? 'Editar Agendamento' : 'Novo Agendamento / Encaixe'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-5 space-y-4 text-xs">
          {/* Patient Name & Sex */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nome do Paciente *
              </label>
              <input
                type="text"
                required
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="Ex: Maria Clara da Silva"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Sexo
              </label>
              <select
                value={patientGender}
                onChange={(e) => setPatientGender(e.target.value as 'M' | 'F' | 'Outro')}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              >
                <option value="F">Feminino</option>
                <option value="M">Masculino</option>
                <option value="Outro">Outro</option>
              </select>
            </div>
          </div>

          {/* CPF, DOB, Age, Phone */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                CPF
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={patientCpf}
                onChange={(e) => setPatientCpf(maskCpf(e.target.value))}
                placeholder="000.000.000-00"
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nascimento
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={patientBirthDate}
                onChange={(e) => handleDobChange(e.target.value)}
                placeholder="DD/MM/AAAA"
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Idade
              </label>
              <input
                type="number"
                min={0}
                max={120}
                value={patientAge}
                onChange={(e) => setPatientAge(e.target.value)}
                placeholder="Anos"
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Telefone / WhatsApp
              </label>
              <input
                type="tel"
                value={patientPhone}
                onChange={(e) => setPatientPhone(e.target.value)}
                placeholder="(00) 99999-0000"
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              />
            </div>
          </div>

          {/* Date, Time, Exam Type */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Data *
              </label>
              <input
                type="date"
                required
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Horário *
              </label>
              <input
                type="time"
                required
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              />
            </div>
            <div className="col-span-2">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Exame de Ultrassonografia
              </label>
              <select
                value={specialty}
                onChange={(e) => {
                  const nextSpec = e.target.value as UltrasoundSpecialty | '';
                  setSpecialty(nextSpec);
                  if (!editingAppointment && !prefillQuote) {
                    const defaultVal = resolveExamDefaultPrice(nextSpec, clinicProfile?.examPrices);
                    setExamPriceStr(defaultVal > 0 ? String(defaultVal) : '');
                  }
                }}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              >
                <option value="">Selecionar exame...</option>
                {SPECIALTY_OPTIONS.map((code) => (
                  <option key={code} value={code}>
                    {t.specialties[code]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Room, Doctor, Initial Queue Status */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Sala
              </label>
              <select
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              >
                {rooms.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Médico Executante
              </label>
              <select
                value={doctorId}
                onChange={(e) => setDoctorId(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              >
                {doctors.length === 0 && <option value="">Médico padrão</option>}
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} {d.crm ? `(${d.crm})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Situação Inicial
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ClinicAppointmentStatus)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              >
                <option value="AGENDADO">Agendado</option>
                <option value="AGUARDANDO">Aguardando (Já chegou)</option>
                {editingAppointment && (
                  <>
                    <option value="EM_EXAME">Em Exame</option>
                    <option value="LAUDADO">Laudado</option>
                    <option value="ENTREGUE">Entregue</option>
                    <option value="CANCELADO">Cancelado</option>
                  </>
                )}
              </select>
            </div>
          </div>

          {/* Payment Type, Insurance & Exam Value */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Atendimento
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['particular', 'convenio'] as const).map((pt) => (
                  <button
                    key={pt}
                    type="button"
                    onClick={() => setPaymentType(pt)}
                    className={`py-2 px-2.5 rounded-lg border font-semibold transition-colors ${
                      paymentType === pt
                        ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-600 dark:border-cyan-500 text-teal-900 dark:text-cyan-300'
                        : 'bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {pt === 'particular' ? 'Particular' : 'Convênio'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Valor do Exame (R$)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={examPriceStr}
                onChange={(e) => setExamPriceStr(e.target.value)}
                placeholder="Ex: 220,00"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              />
            </div>

            {paymentType === 'convenio' && (
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nome do Convênio
                </label>
                <input
                  type="text"
                  value={insuranceName}
                  onChange={(e) => setInsuranceName(e.target.value)}
                  placeholder="Ex: Unimed, Bradesco"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
                />
              </div>
            )}
          </div>

          {/* Notes */}
          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Observações / Pedido Médico
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Indicação clínica, preparo (jejum / bexiga cheia) ou observação da recepção..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
            />
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 rounded-lg bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>
                {isSaving
                  ? 'Salvando...'
                  : editingAppointment
                    ? 'Salvar Alterações'
                    : 'Confirmar Agendamento'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
