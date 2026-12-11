import React, { useMemo, useState } from 'react';
import {
  CLINIC_STATUS_META,
  ClinicAppointment,
  ClinicProfile,
  ClinicRole,
  getTodayIsoDate,
} from '../../types/clinic';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Plus,
  UserCheck,
  Play,
  Edit3,
  FileDown,
  XCircle,
} from 'lucide-react';
import {
  buildAppointmentConfirmationMessage,
  buildWhatsAppConfirmationHref,
} from '../../utils/clinicWhatsapp';

interface ClinicScheduleViewProps {
  clinicProfile: ClinicProfile | null;
  appointments: ClinicAppointment[];
  activeRole: ClinicRole;
  onNewAppointmentForDate: (dateIso: string) => void;
  onEditAppointment: (apt: ClinicAppointment) => void;
  onCheckIn: (apt: ClinicAppointment) => Promise<void>;
  onStartExam: (apt: ClinicAppointment) => Promise<void>;
  onCancelAppointment: (apt: ClinicAppointment) => Promise<void>;
  onDownloadReportPdf: (apt: ClinicAppointment) => Promise<void>;
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function formatDateFull(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export const ClinicScheduleView: React.FC<ClinicScheduleViewProps> = ({
  clinicProfile,
  appointments,
  activeRole,
  onNewAppointmentForDate,
  onEditAppointment,
  onCheckIn,
  onStartExam,
  onCancelAppointment,
  onDownloadReportPdf,
}) => {
  const { t } = useLanguage();
  const todayIso = getTodayIsoDate();
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [roomFilter, setRoomFilter] = useState<string>('ALL');
  const [doctorFilter, setDoctorFilter] = useState<string>('ALL');
  const [showCanceled, setShowCanceled] = useState<boolean>(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedConfirmId, setCopiedConfirmId] = useState<string | null>(null);

  const dayAppointments = useMemo(() => {
    return appointments
      .filter((a) => a.scheduledDate === selectedDate)
      .filter((a) => (showCanceled ? true : a.status !== 'CANCELADO'))
      .filter((a) => (roomFilter === 'ALL' ? true : a.room === roomFilter))
      .filter((a) => (doctorFilter === 'ALL' ? true : a.doctorName === doctorFilter));
  }, [appointments, selectedDate, showCanceled, roomFilter, doctorFilter]);

  const activeDayTotal = useMemo(
    () =>
      appointments.filter(
        (a) => a.scheduledDate === selectedDate && a.status !== 'CANCELADO'
      ).length,
    [appointments, selectedDate]
  );

  const rooms = clinicProfile?.rooms || [];
  const doctors = clinicProfile?.doctors || [];

  const runAction = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-800 dark:text-cyan-400">
            Agenda de Ultrassonografia
          </span>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mt-0.5 capitalize">
            {formatDateFull(selectedDate)}
          </h1>
        </div>

        <button
          type="button"
          onClick={() => onNewAppointmentForDate(selectedDate)}
          className="px-3.5 py-2 rounded-lg bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>Agendar Horário</span>
        </button>
      </div>

      {/* Date Navigator & Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedDate((prev) => shiftIsoDate(prev, -1))}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Dia anterior"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <input
            type="date"
            value={selectedDate}
            onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100"
            aria-label="Selecionar data"
          />

          <button
            type="button"
            onClick={() => setSelectedDate((prev) => shiftIsoDate(prev, 1))}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Próximo dia"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          {selectedDate !== todayIso && (
            <button
              type="button"
              onClick={() => setSelectedDate(todayIso)}
              className="ml-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-teal-800 dark:text-cyan-300 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800/70"
            >
              Hoje
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 mr-1">
            {activeDayTotal} {activeDayTotal === 1 ? 'exame' : 'exames'}
          </span>

          {rooms.length > 0 && (
            <select
              value={roomFilter}
              onChange={(e) => setRoomFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
              aria-label="Filtrar por sala"
            >
              <option value="ALL">Todas as salas</option>
              {rooms.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          )}

          {doctors.length > 1 && (
            <select
              value={doctorFilter}
              onChange={(e) => setDoctorFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
              aria-label="Filtrar por médico"
            >
              <option value="ALL">Todos os médicos</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
          )}

          <label className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 cursor-pointer select-none pl-1">
            <input
              type="checkbox"
              checked={showCanceled}
              onChange={(e) => setShowCanceled(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700 text-teal-700 focus:ring-teal-600"
            />
            <span>Mostrar cancelados</span>
          </label>
        </div>
      </div>

      {/* Chronological Agenda List */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
        {dayAppointments.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-2.5">
            <CalendarDays className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Agenda livre nesta data
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Nenhum exame marcado para o dia selecionado. Clique abaixo para agendar um novo horário.
            </p>
            <button
              type="button"
              onClick={() => onNewAppointmentForDate(selectedDate)}
              className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-800 hover:bg-teal-700 text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Agendar neste dia</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {dayAppointments.map((apt) => {
              const meta = CLINIC_STATUS_META[apt.status];
              const isBusy = busyId === apt.appointmentId;
              const examLabel = apt.specialty
                ? t.specialties[apt.specialty]
                : 'Ultrassonografia Geral';

              return (
                <div
                  key={apt.appointmentId}
                  className={`px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs transition-colors ${
                    apt.status === 'CANCELADO'
                      ? 'opacity-55 bg-slate-50/60 dark:bg-slate-950/30'
                      : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-start gap-4 min-w-0 flex-1">
                    <div className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100 w-14 shrink-0 pt-0.5">
                      {apt.scheduledTime}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <span className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
                          {apt.patientName}
                        </span>
                        <span className={`inline-flex items-center gap-1.5 font-semibold text-[11px] ${meta.textClass}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                          <span>{meta.label}</span>
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {examLabel}
                        </span>
                        {apt.room && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{apt.room}</span>
                          </>
                        )}
                        {apt.doctorName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{apt.doctorName}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>
                          {apt.paymentType === 'convenio'
                            ? apt.insuranceName || 'Convênio'
                            : 'Particular'}
                        </span>
                        {apt.patientPhone && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{apt.patientPhone}</span>
                          </>
                        )}
                      </div>

                      {apt.notes && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 italic mt-1">
                          {apt.notes}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Quick Actions */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {activeRole === 'gestor' ? (
                      <>
                        {(apt.status === 'LAUDADO' || apt.status === 'ENTREGUE') &&
                          apt.reportSnapshot && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                runAction(apt.appointmentId, () => onDownloadReportPdf(apt))
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-teal-800 hover:bg-teal-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <FileDown className="w-3.5 h-3.5" />
                              <span>PDF</span>
                            </button>
                          )}

                        {(apt.status === 'AGENDADO' ||
                          apt.status === 'AGUARDANDO' ||
                          apt.status === 'EM_EXAME') && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              runAction(apt.appointmentId, () => onCancelAppointment(apt))
                            }
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            title="Cancelar horário"
                            aria-label="Cancelar"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        {apt.status === 'AGENDADO' &&
                          activeRole === 'recepcao' &&
                          (() => {
                            const waHref = buildWhatsAppConfirmationHref(
                              apt,
                              examLabel,
                              clinicProfile
                            );
                            if (waHref) {
                              return (
                                <a
                                  href={waHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                                  title="Abrir WhatsApp da clínica com mensagem de confirmação pronta (custo zero)"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  <span>Confirmar WhatsApp</span>
                                </a>
                              );
                            }
                            return (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    const msg = buildAppointmentConfirmationMessage(
                                      apt,
                                      examLabel,
                                      clinicProfile
                                    );
                                    await navigator.clipboard.writeText(msg);
                                    setCopiedConfirmId(apt.appointmentId);
                                    setTimeout(() => setCopiedConfirmId(null), 2200);
                                  } catch {
                                    // Ignore clipboard permission errors
                                  }
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                                title="Sem telefone cadastrado — copiar mensagem de confirmação para colar no WhatsApp"
                              >
                                {copiedConfirmId === apt.appointmentId ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Copiado</span>
                                  </>
                                ) : (
                                  <>
                                    <MessageCircle className="w-3.5 h-3.5" />
                                    <span>Copiar WhatsApp</span>
                                  </>
                                )}
                              </button>
                            );
                          })()}

                        {apt.status === 'AGENDADO' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => runAction(apt.appointmentId, () => onCheckIn(apt))}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Check-in</span>
                          </button>
                        )}

                        {(apt.status === 'AGUARDANDO' || apt.status === 'EM_EXAME') &&
                          activeRole !== 'recepcao' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => runAction(apt.appointmentId, () => onStartExam(apt))}
                              className="px-2.5 py-1.5 rounded-lg bg-teal-800 hover:bg-teal-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <Play className="w-3 h-3" />
                              <span>{apt.status === 'EM_EXAME' ? 'Continuar' : 'Iniciar'}</span>
                            </button>
                          )}

                        {(apt.status === 'LAUDADO' || apt.status === 'ENTREGUE') &&
                          apt.reportSnapshot && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                runAction(apt.appointmentId, () => onDownloadReportPdf(apt))
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-teal-800 hover:bg-teal-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <FileDown className="w-3.5 h-3.5" />
                              <span>PDF</span>
                            </button>
                          )}

                        {apt.status !== 'LAUDADO' && apt.status !== 'ENTREGUE' && (
                          <button
                            type="button"
                            onClick={() => onEditAppointment(apt)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Editar agendamento"
                            aria-label="Editar"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {apt.status !== 'CANCELADO' &&
                          apt.status !== 'LAUDADO' &&
                          apt.status !== 'ENTREGUE' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                runAction(apt.appointmentId, () => onCancelAppointment(apt))
                              }
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              title="Cancelar horário"
                              aria-label="Cancelar"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
