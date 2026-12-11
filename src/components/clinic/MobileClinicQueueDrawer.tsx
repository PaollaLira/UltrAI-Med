import React from 'react';
import {
  CLINIC_STATUS_META,
  ClinicAppointment,
  getTodayIsoDate,
} from '../../types/clinic';
import { useLanguage } from '../../i18n/LanguageContext';
import { X, Play, ClipboardList, Plus } from 'lucide-react';

interface MobileClinicQueueDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  clinicName?: string;
  appointments: ClinicAppointment[];
  activeClinicAppointmentId: string | null;
  onSelectAppointment: (apt: ClinicAppointment) => Promise<void>;
  onQuickAdd: () => void;
}

export const MobileClinicQueueDrawer: React.FC<MobileClinicQueueDrawerProps> = ({
  isOpen,
  onClose,
  clinicName,
  appointments,
  activeClinicAppointmentId,
  onSelectAppointment,
  onQuickAdd,
}) => {
  const { t } = useLanguage();
  if (!isOpen) return null;

  const todayIso = getTodayIsoDate();
  const activeQueue = appointments.filter(
    (a) =>
      a.scheduledDate === todayIso &&
      (a.status === 'AGUARDANDO' || a.status === 'EM_EXAME' || a.status === 'AGENDADO')
  );

  return (
    <div
      className="fixed inset-0 z-50 md:hidden bg-black/60 backdrop-blur-xs flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Fila da Clínica"
    >
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 h-full flex flex-col border-l border-slate-200 dark:border-slate-800 shadow-2xl pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-teal-800 dark:text-cyan-400 block">
              {clinicName || 'UltrAI Med Clínica'}
            </span>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Fila de Hoje ({activeQueue.length})
            </h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onQuickAdd();
              }}
              className="px-2.5 py-1.5 rounded-lg bg-teal-800 text-white text-[11px] font-semibold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Encaixe</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              aria-label="Fechar fila"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {activeQueue.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <ClipboardList className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Nenhum paciente aguardando agora
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Assim que a recepção fizer o check-in no computador, o paciente aparece aqui em tempo real.
              </p>
            </div>
          ) : (
            activeQueue.map((apt) => {
              const meta = CLINIC_STATUS_META[apt.status];
              const isSelected = activeClinicAppointmentId === apt.appointmentId;
              const examLabel = apt.specialty
                ? t.specialties[apt.specialty]
                : 'Ultrassonografia';

              return (
                <button
                  key={apt.appointmentId}
                  type="button"
                  onClick={() => {
                    void onSelectAppointment(apt);
                    onClose();
                  }}
                  className={`w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                    isSelected
                      ? 'bg-teal-50/70 dark:bg-teal-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono tabular-nums text-xs font-bold text-slate-900 dark:text-slate-100">
                        {apt.scheduledTime}
                      </span>
                      <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${meta.textClass}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                        <span>{meta.label}</span>
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                      {apt.patientName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {examLabel} {apt.room ? `· ${apt.room}` : ''}
                    </p>
                  </div>

                  <span className="px-2.5 py-1.5 rounded-lg bg-teal-800 dark:bg-teal-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0">
                    <Play className="w-3 h-3" />
                    <span>Abrir</span>
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
