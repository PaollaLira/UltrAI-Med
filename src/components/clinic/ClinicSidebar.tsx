import React from 'react';
import {
  ClinicProfile,
  ClinicRole,
  ClinicViewTab,
} from '../../types/clinic';
import {
  ClipboardList,
  CalendarDays,
  Stethoscope,
  Ruler,
  Settings,
  Database,
  Plus,
  Building2,
  Pencil,
  History,
  MessageSquare,
  FileSpreadsheet,
  Wallet,
} from 'lucide-react';

interface ClinicSidebarProps {
  clinicProfile: ClinicProfile | null;
  activeTab: ClinicViewTab;
  onSelectTab: (tab: ClinicViewTab) => void;
  onOpenBackup: () => void;
  onNewExam: () => void;
  onQuickNewAppointment: () => void;
  onEditLogo: () => void;
  activeRole: ClinicRole;
  onChangeRole: (role: ClinicRole) => void;
  canSwitchRole?: boolean;
  canEditLogo?: boolean;
  staffDisplayName?: string;
  waitingCount: number;
  inExamCount: number;
  reportedReadyCount: number;
  chatUnreadCount?: number;
  openQuotesCount?: number;
}

const ROLE_OPTIONS: { id: ClinicRole; label: string }[] = [
  { id: 'gestor', label: 'Gestor' },
  { id: 'recepcao', label: 'Recepção' },
  { id: 'medico', label: 'Médico' },
];

export const ClinicSidebar: React.FC<ClinicSidebarProps> = ({
  clinicProfile,
  activeTab,
  onSelectTab,
  onOpenBackup,
  onNewExam,
  onQuickNewAppointment,
  onEditLogo,
  activeRole,
  onChangeRole,
  canSwitchRole = true,
  canEditLogo = true,
  staffDisplayName,
  waitingCount,
  inExamCount,
  reportedReadyCount,
  chatUnreadCount = 0,
  openQuotesCount = 0,
}) => {
  const navItems: {
    id: ClinicViewTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    counter?: number;
    visible: boolean;
  }[] = [
    {
      id: 'clinic_queue',
      label: 'Fila do Dia',
      icon: ClipboardList,
      counter: waitingCount + inExamCount,
      visible: true,
    },
    {
      id: 'clinic_schedule',
      label: 'Agenda',
      icon: CalendarDays,
      visible: true,
    },
    {
      id: 'clinic_quotes',
      label: 'Orçamentos',
      icon: FileSpreadsheet,
      counter: openQuotesCount,
      visible: activeRole === 'recepcao' || activeRole === 'gestor',
    },
    {
      id: 'clinic_history',
      label: 'Pacientes / Histórico',
      icon: History,
      visible: true,
    },
    {
      id: 'diagnostic',
      label: 'Estação de Laudo',
      icon: Stethoscope,
      visible: activeRole !== 'recepcao',
    },
    {
      id: 'measurements',
      label: 'Tabela de Medidas',
      icon: Ruler,
      visible: activeRole !== 'recepcao',
    },
    {
      id: 'clinic_chat',
      label: 'Chat Interno',
      icon: MessageSquare,
      counter: chatUnreadCount,
      visible: true,
    },
    {
      id: 'clinic_finance',
      label: activeRole === 'medico' ? 'Meus Repasses' : 'Financeiro',
      icon: Wallet,
      visible: activeRole === 'gestor' || activeRole === 'medico',
    },
    {
      id: 'clinic_settings',
      label: 'Clínica e Equipe',
      icon: Settings,
      visible: activeRole === 'gestor',
    },
  ];

  const lockedRoleLabel =
    activeRole === 'recepcao'
      ? 'Recepção'
      : activeRole === 'medico'
        ? 'Médico'
        : 'Gestor';

  return (
    <aside className="hidden md:flex md:flex-col w-60 lg:w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 min-h-[calc(100dvh-3.5rem)]">
      {/* Clinic Identity Header */}
      <div className="px-4 py-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {canEditLogo ? (
            <button
              type="button"
              onClick={onEditLogo}
              className="relative group shrink-0 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/50"
              title="Editar logo da clínica"
              aria-label="Editar logo da clínica"
            >
              {clinicProfile?.logoDataUrl ? (
                <img
                  src={clinicProfile.logoDataUrl}
                  alt={clinicProfile.name}
                  className="w-10 h-10 rounded-lg object-contain bg-white border border-slate-200 dark:border-slate-700 p-0.5"
                />
              ) : (
                <div className="w-10 h-10 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-teal-200/80 dark:border-teal-800/70 flex items-center justify-center">
                  <Building2 className="w-4 h-4 text-teal-800 dark:text-cyan-400" />
                </div>
              )}
              <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-teal-800 dark:bg-cyan-600 text-white flex items-center justify-center shadow-xs">
                <Pencil className="w-2.5 h-2.5" />
              </span>
            </button>
          ) : (
            <div className="shrink-0 rounded-lg">
              {clinicProfile?.logoDataUrl ? (
                <img
                  src={clinicProfile.logoDataUrl}
                  alt={clinicProfile.name}
                  className="w-10 h-10 rounded-lg object-contain bg-white border border-slate-200 dark:border-slate-700 p-0.5"
                />
              ) : (
                <div className="w-10 h-10 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-teal-200/80 dark:border-teal-800/70 flex items-center justify-center">
                  <Building2 className="w-4 h-4 text-teal-800 dark:text-cyan-400" />
                </div>
              )}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
              {clinicProfile?.name || 'UltrAI Med Clínica'}
            </p>
            {canEditLogo ? (
              <button
                type="button"
                onClick={onEditLogo}
                className="text-[11px] font-medium text-teal-700 hover:text-teal-900 dark:text-cyan-400 dark:hover:text-cyan-300 transition-colors"
              >
                {clinicProfile?.logoDataUrl ? 'Editar logo da clínica' : 'Adicionar logo'}
              </button>
            ) : (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {staffDisplayName || lockedRoleLabel}
              </p>
            )}
          </div>
        </div>

        {/* Role Perspective Switcher (Gestor only) OR Locked Profile Indicator (Staff) */}
        {canSwitchRole ? (
          <div>
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1.5">
              Visão Operacional
            </span>
            <div
              className="grid grid-cols-3 rounded-lg bg-slate-100 dark:bg-slate-800/90 p-0.5 border border-slate-200/70 dark:border-slate-700/70"
              role="tablist"
              aria-label="Perfil de operação da clínica"
            >
              {ROLE_OPTIONS.map((opt) => {
                const active = activeRole === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onChangeRole(opt.id)}
                    className={`py-1 px-1.5 text-[11px] font-semibold rounded-md transition-colors truncate ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-cyan-300 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 px-2.5 py-1.5 flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Perfil Ativo
            </span>
            <span className="text-[11px] font-bold text-teal-800 dark:text-cyan-300">
              {lockedRoleLabel}
            </span>
          </div>
        )}
      </div>

      {/* Primary Action */}
      <div className="px-3.5 pt-3.5 pb-2 space-y-2">
        <button
          type="button"
          onClick={onQuickNewAppointment}
          className="w-full py-2 px-3 rounded-lg bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-xs"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span>Agendar / Encaixe</span>
        </button>
        {activeRole !== 'recepcao' && (
          <button
            type="button"
            onClick={onNewExam}
            title="Abre um laudo em branco direto, sem precisar cadastrar o paciente na agenda ou fila"
            className="w-full py-1.5 px-3 rounded-lg bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors border border-slate-200/80 dark:border-slate-700"
          >
            <Stethoscope className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0" />
            <span>Laudo Sem Agenda</span>
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-2.5 py-2 space-y-0.5" aria-label="Navegação da clínica">
        {navItems
          .filter((item) => item.visible)
          .map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between gap-2 transition-colors ${
                  isActive
                    ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-cyan-300 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive
                        ? 'text-teal-700 dark:text-cyan-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.counter === 'number' && item.counter > 0 && (
                  <span className="font-mono tabular-nums text-[11px] font-semibold text-teal-800 dark:text-cyan-300">
                    {item.counter}
                  </span>
                )}
              </button>
            );
          })}

        <div className="pt-2 mt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onOpenBackup}
            className="w-full px-3 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100 flex items-center gap-2.5 transition-colors"
          >
            <Database className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
            <span>Dados e Exportação</span>
          </button>
        </div>
      </nav>

      {/* Bottom Live Queue Summary */}
      <div className="px-4 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
        <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
          Resumo de Hoje
        </span>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div>
            <span className="block font-mono tabular-nums text-sm font-bold text-amber-700 dark:text-amber-300">
              {waitingCount}
            </span>
            <span className="block text-[10px] text-slate-500 dark:text-slate-400">
              Espera
            </span>
          </div>
          <div>
            <span className="block font-mono tabular-nums text-sm font-bold text-cyan-700 dark:text-cyan-300">
              {inExamCount}
            </span>
            <span className="block text-[10px] text-slate-500 dark:text-slate-400">
              Sala
            </span>
          </div>
          <div>
            <span className="block font-mono tabular-nums text-sm font-bold text-emerald-700 dark:text-emerald-300">
              {reportedReadyCount}
            </span>
            <span className="block text-[10px] text-slate-500 dark:text-slate-400">
              Laudados
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
};
