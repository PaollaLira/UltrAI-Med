import React, { useMemo, useState } from 'react';
import {
  CLINIC_STATUS_META,
  ClinicAppointment,
  ClinicAppointmentStatus,
  ClinicProfile,
  ClinicRole,
  getTodayIsoDate,
} from '../../types/clinic';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  Plus,
  Search,
  UserCheck,
  Play,
  FileDown,
  CheckCheck,
  Edit3,
  Trash2,
  ClipboardList,
  RotateCcw,
  FolderCheck,
} from 'lucide-react';

interface ClinicQueueViewProps {
  clinicProfile: ClinicProfile | null;
  appointments: ClinicAppointment[];
  activeRole: ClinicRole;
  isLoading: boolean;
  activeClinicAppointmentId: string | null;
  onNewWalkIn: () => void;
  onEditAppointment: (apt: ClinicAppointment) => void;
  onCheckIn: (apt: ClinicAppointment) => Promise<void>;
  onStartExam: (apt: ClinicAppointment) => Promise<void>;
  onMarkDelivered: (apt: ClinicAppointment) => Promise<void>;
  onReopenToWaiting: (apt: ClinicAppointment) => Promise<void>;
  onDownloadReportPdf: (apt: ClinicAppointment) => Promise<void>;
  onDeleteAppointment: (apt: ClinicAppointment) => Promise<void>;
}

type QueueFilter = 'ALL' | ClinicAppointmentStatus;

const STATUS_FILTERS: { id: QueueFilter; label: string }[] = [
  { id: 'ALL', label: 'Todos' },
  { id: 'AGENDADO', label: 'Agendados' },
  { id: 'AGUARDANDO', label: 'Aguardando' },
  { id: 'EM_EXAME', label: 'Em Exame' },
  { id: 'LAUDADO', label: 'Laudados' },
  { id: 'ENTREGUE', label: 'Entregues' },
];

function formatDatePtBr(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
  });
}

export const ClinicQueueView: React.FC<ClinicQueueViewProps> = ({
  clinicProfile,
  appointments,
  activeRole,
  isLoading,
  activeClinicAppointmentId,
  onNewWalkIn,
  onEditAppointment,
  onCheckIn,
  onStartExam,
  onMarkDelivered,
  onReopenToWaiting,
  onDownloadReportPdf,
  onDeleteAppointment,
}) => {
  const { t } = useLanguage();
  const todayIso = getTodayIsoDate();

  const [statusFilter, setStatusFilter] = useState<QueueFilter>('ALL');
  const [roomFilter, setRoomFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const showActionsColumn = activeRole !== 'gestor';

  const todayAppointments = useMemo(
    () =>
      appointments.filter(
        (a) => a.scheduledDate === todayIso && a.status !== 'CANCELADO'
      ),
    [appointments, todayIso]
  );

  const counts = useMemo(() => {
    const map: Record<ClinicAppointmentStatus, number> = {
      AGENDADO: 0,
      AGUARDANDO: 0,
      EM_EXAME: 0,
      LAUDADO: 0,
      ENTREGUE: 0,
      CANCELADO: 0,
    };
    for (const apt of todayAppointments) {
      map[apt.status] = (map[apt.status] || 0) + 1;
    }
    return map;
  }, [todayAppointments]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return todayAppointments.filter((apt) => {
      if (statusFilter !== 'ALL' && apt.status !== statusFilter) return false;
      if (roomFilter !== 'ALL' && apt.room !== roomFilter) return false;
      if (q) {
        const specialtyName = apt.specialty ? t.specialties[apt.specialty].toLowerCase() : '';
        const haystack = `${apt.patientName} ${apt.patientCpf} ${apt.doctorName} ${apt.room} ${apt.insuranceName} ${specialtyName}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [todayAppointments, statusFilter, roomFilter, searchQuery, t.specialties]);

  const runAction = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  };

  const rooms = clinicProfile?.rooms || [];

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-800 dark:text-cyan-400">
            Fila em Tempo Real · {formatDatePtBr(todayIso)}
          </span>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mt-0.5">
            Fila do Dia
          </h1>
        </div>

        <button
          type="button"
          onClick={onNewWalkIn}
          className="px-3.5 py-2 rounded-lg bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>Novo Paciente / Encaixe</span>
        </button>
      </div>

      {/* Flat Tabular KPI Strip (single elevation, zero-pill discipline) */}
      <div className="grid grid-cols-2 sm:grid-cols-5 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
        <div className="px-4 py-3">
          <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Agendados
          </span>
          <span className="block font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
            {counts.AGENDADO}
          </span>
        </div>
        <div className="px-4 py-3">
          <span className="block text-[11px] font-medium text-amber-700 dark:text-amber-300">
            Aguardando
          </span>
          <span className="block font-mono tabular-nums text-xl font-bold text-amber-700 dark:text-amber-300 mt-0.5">
            {counts.AGUARDANDO}
          </span>
        </div>
        <div className="px-4 py-3">
          <span className="block text-[11px] font-medium text-cyan-700 dark:text-cyan-300">
            Em Exame
          </span>
          <span className="block font-mono tabular-nums text-xl font-bold text-cyan-700 dark:text-cyan-300 mt-0.5">
            {counts.EM_EXAME}
          </span>
        </div>
        <div className="px-4 py-3">
          <span className="block text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
            Laudados
          </span>
          <span className="block font-mono tabular-nums text-xl font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
            {counts.LAUDADO}
          </span>
        </div>
        <div className="px-4 py-3 col-span-2 sm:col-span-1">
          <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Entregues
          </span>
          <span className="block font-mono tabular-nums text-xl font-bold text-teal-800 dark:text-teal-300 mt-0.5">
            {counts.ENTREGUE}
          </span>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 border border-slate-200 dark:border-slate-800 rounded-lg p-0.5 bg-white dark:bg-slate-900">
          {STATUS_FILTERS.map((f) => {
            const active = statusFilter === f.id;
            const countVal = f.id === 'ALL' ? todayAppointments.length : counts[f.id];
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 ${
                  active
                    ? 'bg-slate-100 dark:bg-slate-800 text-teal-900 dark:text-cyan-300 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span>{f.label}</span>
                <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
                  {countVal}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
          {rooms.length > 1 && (
            <select
              value={roomFilter}
              onChange={(e) => setRoomFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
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

          <div className="relative flex-1 sm:w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar paciente, CPF ou exame..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
            />
          </div>
        </div>
      </div>

      {/* Queue Table */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
        {isLoading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800/70 animate-pulse"
              />
            ))}
          </div>
        ) : filteredList.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-2.5">
            <ClipboardList className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {todayAppointments.length === 0
                ? 'Nenhum paciente na fila de hoje'
                : 'Nenhum atendimento encontrado com este filtro'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {todayAppointments.length === 0
                ? 'Cadastre um agendamento ou encaixe rápido para acompanhar o check-in da recepção até a entrega do laudo.'
                : 'Altere o filtro de status, sala ou termo de busca para visualizar os atendimentos.'}
            </p>
            {todayAppointments.length === 0 && (
              <button
                type="button"
                onClick={onNewWalkIn}
                className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-800 hover:bg-teal-700 text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Adicionar primeiro paciente</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/40 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pl-4 pr-3 w-20">Hora</th>
                  <th className="py-2.5 px-3">Paciente</th>
                  <th className="py-2.5 px-3">Exame e Sala</th>
                  <th className="py-2.5 px-3">Status</th>
                  {showActionsColumn && (
                    <th className="py-2.5 pl-3 pr-4 text-left">Ações</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {filteredList.map((apt) => {
                  const meta = CLINIC_STATUS_META[apt.status];
                  const isBusy = busyId === apt.appointmentId;
                  const isLinkedActive = activeClinicAppointmentId === apt.appointmentId;
                  const examLabel = apt.specialty
                    ? t.specialties[apt.specialty]
                    : 'Ultrassonografia Geral';

                  return (
                    <tr
                      key={apt.appointmentId}
                      className={`transition-colors ${
                        isLinkedActive
                          ? 'bg-teal-50/50 dark:bg-teal-950/30'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-3 pl-4 pr-3 align-top font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {apt.scheduledTime}
                      </td>

                      <td className="py-3 px-3 align-top min-w-[200px]">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {apt.patientName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                          {apt.patientAge > 0 && <span>{apt.patientAge} anos</span>}
                          {apt.patientAge > 0 && <span aria-hidden="true">·</span>}
                          <span>
                            {apt.patientGender === 'M'
                              ? 'Masc.'
                              : apt.patientGender === 'F'
                                ? 'Fem.'
                                : 'Outro'}
                          </span>
                          {apt.patientCpf && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">{apt.patientCpf}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>
                            {apt.paymentType === 'convenio'
                              ? apt.insuranceName || 'Convênio'
                              : 'Particular'}
                          </span>
                        </div>
                        {apt.notes && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 italic mt-0.5 line-clamp-1">
                            {apt.notes}
                          </p>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top min-w-[180px]">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {examLabel}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {[apt.room, apt.doctorName].filter(Boolean).join(' · ') || 'Sem sala definida'}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1.5 font-semibold ${meta.textClass}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                          <span>{meta.label}</span>
                        </span>
                        {apt.localPdfRelativePath && (
                          <span
                            title={apt.localPdfRelativePath}
                            className="mt-1 flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
                          >
                            <FolderCheck className="w-3 h-3" />
                            <span>Na pasta</span>
                          </span>
                        )}
                      </td>

                      {showActionsColumn && (
                        <td className="py-3 pl-3 pr-4 align-top text-left whitespace-nowrap">
                          <div className="flex items-center justify-start gap-1.5">
                            {/* Primary Contextual Workflow Action */}
                            {apt.status === 'AGENDADO' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => runAction(apt.appointmentId, () => onCheckIn(apt))}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Check-in</span>
                              </button>
                            )}

                            {(apt.status === 'AGUARDANDO' || apt.status === 'AGENDADO') &&
                              activeRole !== 'recepcao' && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => runAction(apt.appointmentId, () => onStartExam(apt))}
                                  className="px-2.5 py-1.5 rounded-lg bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                                >
                                  <Play className="w-3 h-3" />
                                  <span>Iniciar Exame</span>
                                </button>
                              )}

                            {apt.status === 'EM_EXAME' && activeRole !== 'recepcao' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => runAction(apt.appointmentId, () => onStartExam(apt))}
                                className="px-2.5 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                              >
                                <Play className="w-3 h-3" />
                                <span>Continuar Laudo</span>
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
                                  className="px-2.5 py-1.5 rounded-lg bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                                >
                                  <FileDown className="w-3.5 h-3.5" />
                                  <span>{apt.status === 'ENTREGUE' ? 'Reimprimir PDF' : 'Baixar PDF'}</span>
                                </button>
                              )}

                            {apt.status === 'LAUDADO' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  runAction(apt.appointmentId, () => onMarkDelivered(apt))
                                }
                                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                              >
                                <CheckCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                <span>Entregue</span>
                              </button>
                            )}

                            {apt.status === 'EM_EXAME' && activeRole === 'recepcao' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  runAction(apt.appointmentId, () => onReopenToWaiting(apt))
                                }
                                className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 text-[11px] inline-flex items-center gap-1"
                                title="Retornar para Aguardando"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Voltar Espera</span>
                              </button>
                            )}

                            {/* Secondary Row Actions */}
                            {apt.status !== 'LAUDADO' && apt.status !== 'ENTREGUE' && (
                              <button
                                type="button"
                                onClick={() => onEditAppointment(apt)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                title="Editar dados do agendamento"
                                aria-label="Editar"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {confirmDeleteId === apt.appointmentId ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  void runAction(apt.appointmentId, () => onDeleteAppointment(apt));
                                }}
                                className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold"
                              >
                                Confirmar
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(apt.appointmentId)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                                title="Remover da fila"
                                aria-label="Excluir"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
