import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Download,
  Eye,
  FileDown,
  FileJson,
  FileText,
  FolderCheck,
  FolderOpen,
  FolderPlus,
  HardDrive,
  History,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Stethoscope,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  CLINIC_STATUS_META,
  ClinicAppointment,
  ClinicProfile,
  ClinicRole,
} from '../../types/clinic';
import {
  LocalArchivedPdf,
  LocalFolderStatus,
} from '../../services/localClinicArchiveService';

export interface PrefillPatientInfo {
  name: string;
  cpf: string;
  birthDate: string;
  age: number;
  gender: 'M' | 'F' | 'Outro';
  phone: string;
}

interface ClinicHistoryViewProps {
  clinicProfile: ClinicProfile | null;
  appointments: ClinicAppointment[];
  roleView: ClinicRole;
  localFolderStatus: LocalFolderStatus;
  localFolderName: string | null;
  isBusyFolderAction: boolean;
  localFiles: LocalArchivedPdf[];
  isLoadingLocalFiles: boolean;
  archivingAppointmentId: string | null;
  archiveNotice: { type: 'success' | 'error' | 'info'; message: string } | null;
  onDismissNotice: () => void;
  onSelectLocalFolder: () => void;
  onReauthorizeLocalFolder: () => void;
  onDisconnectLocalFolder: () => void;
  onRefreshLocalFiles: () => void;
  onSaveIndexBackupToFolder: () => void;
  onSaveAppointmentToLocalFolder: (appointment: ClinicAppointment) => Promise<void>;
  onOpenSavedPdfFromFolder: (appointment: ClinicAppointment) => Promise<void>;
  onDownloadAppointmentPdf: (appointment: ClinicAppointment) => Promise<void>;
  onDownloadLocalFile: (file: LocalArchivedPdf) => Promise<void>;
  onDeleteLocalFile: (file: LocalArchivedPdf) => Promise<void>;
  onNewExamForPatient: (patient: PrefillPatientInfo) => void;
}

interface PatientGroup {
  key: string;
  name: string;
  cpf: string;
  birthDate: string;
  age: number;
  gender: 'M' | 'F' | 'Outro';
  phone: string;
  exams: ClinicAppointment[];
  lastDate: string;
  reportedCount: number;
  savedInFolderCount: number;
}

type HistorySubTab = 'patients' | 'exams' | 'folder';

function normalizePatientKey(apt: ClinicAppointment): string {
  const digits = (apt.patientCpf || '').replace(/\D/g, '');
  if (digits.length >= 11) {
    return `cpf:${digits}`;
  }
  const cleanName = (apt.patientName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  return `name:${cleanName || apt.appointmentId}`;
}

function formatIsoDateBR(iso: string): string {
  if (!iso) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }
  return iso;
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'PDF';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTimestampBR(ms: number): string {
  if (!ms) return '';
  try {
    return new Date(ms).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const ClinicHistoryView: React.FC<ClinicHistoryViewProps> = ({
  clinicProfile,
  appointments,
  roleView,
  localFolderStatus,
  localFolderName,
  isBusyFolderAction,
  localFiles,
  isLoadingLocalFiles,
  archivingAppointmentId,
  archiveNotice,
  onDismissNotice,
  onSelectLocalFolder,
  onReauthorizeLocalFolder,
  onDisconnectLocalFolder,
  onRefreshLocalFiles,
  onSaveIndexBackupToFolder,
  onSaveAppointmentToLocalFolder,
  onOpenSavedPdfFromFolder,
  onDownloadAppointmentPdf,
  onDownloadLocalFile,
  onDeleteLocalFile,
  onNewExamForPatient,
}) => {
  const [subTab, setSubTab] = useState<HistorySubTab>('patients');
  const [searchTerm, setSearchTerm] = useState('');
  const [dateScope, setDateScope] = useState<'none' | 'today' | '7d' | '30d'>('none');
  const [onlyWithReport, setOnlyWithReport] = useState(false);
  const [onlySavedInFolder, setOnlySavedInFolder] = useState(false);
  const [selectedPatientKey, setSelectedPatientKey] = useState<string | null>(null);
  const [previewAppointment, setPreviewAppointment] = useState<ClinicAppointment | null>(null);
  const [confirmDeleteFile, setConfirmDeleteFile] = useState<LocalArchivedPdf | null>(null);
  const [isDeletingFile, setIsDeletingFile] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const isFolderReady = localFolderStatus === 'ready';
  const hasActiveSearchOrFilter =
    searchTerm.trim().length > 0 ||
    dateScope !== 'none' ||
    onlyWithReport ||
    onlySavedInFolder;

  const sortedAppointmentsDesc = useMemo(() => {
    return [...appointments].sort((a, b) => {
      const dateCmp = b.scheduledDate.localeCompare(a.scheduledDate);
      if (dateCmp !== 0) return dateCmp;
      const timeCmp = b.scheduledTime.localeCompare(a.scheduledTime);
      if (timeCmp !== 0) return timeCmp;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [appointments]);

  const filteredAppointments = useMemo(() => {
    if (!hasActiveSearchOrFilter) return [];
    const q = searchTerm.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    return sortedAppointmentsDesc.filter((apt) => {
      if (onlyWithReport && !apt.reportSnapshot) return false;
      if (onlySavedInFolder && !apt.localPdfRelativePath) return false;

      if (dateScope === 'today' && apt.scheduledDate !== todayIso) return false;
      if (dateScope === '7d' || dateScope === '30d') {
        const days = dateScope === '7d' ? 7 : 30;
        const cutoff = new Date(now);
        cutoff.setDate(cutoff.getDate() - days);
        cutoff.setHours(0, 0, 0, 0);
        const [y, m, d] = apt.scheduledDate.split('-').map(Number);
        const aptDate = new Date(y, (m || 1) - 1, d || 1);
        if (aptDate < cutoff) return false;
      }

      if (!q) return true;

      const haystack = [
        apt.patientName,
        apt.patientCpf,
        apt.patientPhone,
        apt.specialty,
        apt.doctorName,
        apt.room,
        apt.reportSnapshot?.technique?.protocolName || '',
        apt.reportSnapshot?.diagnosticImpression?.primaryDiagnosis || '',
        apt.scheduledDate,
        formatIsoDateBR(apt.scheduledDate),
      ]
        .join(' ')
        .toLowerCase();

      if (haystack.includes(q)) return true;
      if (qDigits && (apt.patientCpf || '').replace(/\D/g, '').includes(qDigits)) return true;
      return false;
    });
  }, [
    sortedAppointmentsDesc,
    hasActiveSearchOrFilter,
    searchTerm,
    dateScope,
    onlyWithReport,
    onlySavedInFolder,
  ]);

  const patientGroups = useMemo<PatientGroup[]>(() => {
    const map = new Map<string, PatientGroup>();
    for (const apt of filteredAppointments) {
      const key = normalizePatientKey(apt);
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key,
          name: apt.patientName,
          cpf: apt.patientCpf || '',
          birthDate: apt.patientBirthDate || '',
          age: apt.patientAge || 0,
          gender: apt.patientGender || 'F',
          phone: apt.patientPhone || '',
          exams: [apt],
          lastDate: apt.scheduledDate,
          reportedCount: apt.reportSnapshot ? 1 : 0,
          savedInFolderCount: apt.localPdfRelativePath ? 1 : 0,
        });
      } else {
        existing.exams.push(apt);
        if (!existing.cpf && apt.patientCpf) existing.cpf = apt.patientCpf;
        if (!existing.phone && apt.patientPhone) existing.phone = apt.patientPhone;
        if (!existing.birthDate && apt.patientBirthDate) existing.birthDate = apt.patientBirthDate;
        if (!existing.age && apt.patientAge) existing.age = apt.patientAge;
        if (apt.scheduledDate > existing.lastDate) existing.lastDate = apt.scheduledDate;
        if (apt.reportSnapshot) existing.reportedCount += 1;
        if (apt.localPdfRelativePath) existing.savedInFolderCount += 1;
      }
    }

    return Array.from(map.values()).sort((a, b) => b.lastDate.localeCompare(a.lastDate));
  }, [filteredAppointments]);

  const activePatientGroup = useMemo(() => {
    if (patientGroups.length === 0) return null;
    if (selectedPatientKey) {
      const found = patientGroups.find((g) => g.key === selectedPatientKey);
      if (found) return found;
    }
    return patientGroups[0];
  }, [patientGroups, selectedPatientKey]);

  const filteredLocalFiles = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return localFiles;
    return localFiles.filter(
      (file) =>
        file.fileName.toLowerCase().includes(q) ||
        file.folderLabel.toLowerCase().includes(q)
    );
  }, [localFiles, searchTerm]);

  const totalUniquePatients = useMemo(() => {
    const keys = new Set<string>();
    for (const apt of appointments) {
      keys.add(normalizePatientKey(apt));
    }
    return keys.size;
  }, [appointments]);

  const totalReported = useMemo(
    () => appointments.filter((a) => Boolean(a.reportSnapshot)).length,
    [appointments]
  );
  const totalSavedLocally = useMemo(
    () => appointments.filter((a) => Boolean(a.localPdfRelativePath)).length,
    [appointments]
  );

  const handleDownloadPdfClick = async (apt: ClinicAppointment) => {
    setDownloadingId(apt.appointmentId);
    try {
      await onDownloadAppointmentPdf(apt);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleOpenSavedPdfClick = async (apt: ClinicAppointment) => {
    setDownloadingId(`local-${apt.appointmentId}`);
    try {
      await onOpenSavedPdfFromFolder(apt);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadLocalFileClick = async (file: LocalArchivedPdf) => {
    setDownloadingId(file.relativePath);
    try {
      await onDownloadLocalFile(file);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleConfirmDeleteLocalFile = async () => {
    if (!confirmDeleteFile) return;
    setIsDeletingFile(true);
    try {
      await onDeleteLocalFile(confirmDeleteFile);
      setConfirmDeleteFile(null);
    } finally {
      setIsDeletingFile(false);
    }
  };

  const roleHint =
    roleView === 'recepcao'
      ? 'Recepção: consulte o histórico do paciente, reimprima laudos antigos ou agende um retorno com 1 clique.'
      : roleView === 'medico'
        ? 'Médico: pesquise exames anteriores, veja a data do último exame e compare a evolução clínica.'
        : 'Gestor: acompanhe o prontuário pesquisável e os arquivos salvos na pasta local sob responsabilidade da clínica.';

  const displayedFolderName =
    localFolderName || clinicProfile?.localArchiveFolderName || '';

  return (
    <div className="space-y-4">
      {/* Header + Summary */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-teal-700 dark:text-teal-400 text-xs font-bold uppercase tracking-wider mb-1">
            <History className="w-3.5 h-3.5" />
            Prontuário Pesquisável & Arquivo Local
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Pacientes & Histórico de Exames
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{roleHint}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
          <span>
            Pacientes no índice:{' '}
            <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
              {totalUniquePatients}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Laudos:{' '}
            <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
              {totalReported}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            PDFs na pasta:{' '}
            <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              {totalSavedLocally}
            </strong>
          </span>
        </div>
      </div>

      {/* Local Clinic Folder Strip */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isFolderReady
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800'
                  : localFolderStatus === 'needs_permission'
                    ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
              }`}
            >
              {isFolderReady ? (
                <FolderCheck className="w-5 h-5" />
              ) : (
                <HardDrive className="w-5 h-5" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Pasta Local da Clínica (Computador / Rede)
                </h2>
                {isFolderReady ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    <CheckCircle2 className="w-3 h-3" />
                    Conectada: {displayedFolderName}
                  </span>
                ) : localFolderStatus === 'needs_permission' ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                    Aguardando permissão ({displayedFolderName})
                  </span>
                ) : localFolderStatus === 'unsupported' ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    Use Chrome ou Edge no PC para gravação automática
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    Nenhuma pasta vinculada neste computador
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                {isFolderReady ? (
                  <>
                    Os PDFs finalizados (com logo e fotos) são gravados automaticamente em{' '}
                    <span className="font-mono text-[11px] text-teal-700 dark:text-teal-300">
                      {displayedFolderName} / Ano / Mês
                    </span>
                    , junto com o backup do índice. A guarda e o backup dessa pasta são de total
                    responsabilidade da clínica.
                  </>
                ) : (
                  <>
                    O histórico pesquisável em texto fica aqui no sistema, enquanto os PDFs completos
                    com fotos são salvos na pasta escolhida no computador ou rede da clínica (ex.:
                    pasta do OneDrive/Dropbox/servidor), sob total responsabilidade da clínica.
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isFolderReady ? (
              <>
                <button
                  type="button"
                  onClick={onSaveIndexBackupToFolder}
                  disabled={isBusyFolderAction}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors disabled:opacity-60"
                  title="Salva o arquivo indice_prontuarios_ultrai.json na pasta da clínica"
                >
                  <FileJson className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  Salvar Backup
                </button>
                <button
                  type="button"
                  onClick={onRefreshLocalFiles}
                  disabled={isLoadingLocalFiles}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingLocalFiles ? 'animate-spin' : ''}`} />
                  Atualizar
                </button>
                <button
                  type="button"
                  onClick={onSelectLocalFolder}
                  disabled={isBusyFolderAction}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  Trocar Pasta
                </button>
                <button
                  type="button"
                  onClick={onDisconnectLocalFolder}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                >
                  Desvincular
                </button>
              </>
            ) : localFolderStatus === 'needs_permission' ? (
              <>
                <button
                  type="button"
                  onClick={onReauthorizeLocalFolder}
                  disabled={isBusyFolderAction}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-teal-700 hover:bg-teal-800 text-white shadow-sm transition-colors disabled:opacity-60"
                >
                  {isBusyFolderAction ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-4 h-4" />
                  )}
                  Reautorizar Pasta ({displayedFolderName})
                </button>
                <button
                  type="button"
                  onClick={onSelectLocalFolder}
                  disabled={isBusyFolderAction}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Escolher Outra
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onSelectLocalFolder}
                disabled={isBusyFolderAction || localFolderStatus === 'unsupported'}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-teal-700 hover:bg-teal-800 text-white shadow-sm transition-colors disabled:opacity-50"
              >
                {isBusyFolderAction ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FolderPlus className="w-4 h-4" />
                )}
                Escolher Pasta da Clínica
              </button>
            )}
          </div>
        </div>

        {archiveNotice && (
          <div
            className={`mt-3 px-3 py-2 rounded-lg text-xs flex items-center justify-between gap-2 border ${
              archiveNotice.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
                : archiveNotice.type === 'error'
                  ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800'
                  : 'bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 border-sky-200 dark:border-sky-800'
            }`}
          >
            <span>{archiveNotice.message}</span>
            <button
              type="button"
              onClick={onDismissNotice}
              className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10"
              aria-label="Fechar aviso"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Controls Bar: Sub-tabs + Search-First Filter */}
      <div className="space-y-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 gap-1 self-start">
            <button
              type="button"
              onClick={() => setSubTab('patients')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                subTab === 'patients'
                  ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              Por Paciente{hasActiveSearchOrFilter ? ` (${patientGroups.length})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setSubTab('exams')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                subTab === 'exams'
                  ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Exames{hasActiveSearchOrFilter ? ` (${filteredAppointments.length})` : ''}
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab('folder');
                if (isFolderReady && localFiles.length === 0) {
                  onRefreshLocalFiles();
                }
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                subTab === 'folder'
                  ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Pasta Local ({localFiles.length})
            </button>
          </div>

          {subTab !== 'folder' && hasActiveSearchOrFilter && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setDateScope('none');
                setOnlyWithReport(false);
                setOnlySavedInFolder(false);
                setSelectedPatientKey(null);
              }}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white self-start md:self-auto"
            >
              Limpar filtros
            </button>
          )}
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                subTab === 'folder'
                  ? 'Filtrar PDF na pasta local por nome ou mês...'
                  : 'Digite o nome do paciente, CPF, telefone, exame ou diagnóstico para pesquisar...'
              }
              className="w-full pl-10 pr-9 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500/40"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label="Limpar busca"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {subTab !== 'folder' && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={dateScope}
                onChange={(e) => setDateScope(e.target.value as 'none' | 'today' | '7d' | '30d')}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-700 dark:text-slate-200 font-medium"
                aria-label="Filtrar por período"
              >
                <option value="none">Período: Pesquisar em todos</option>
                <option value="today">Somente hoje</option>
                <option value="7d">Últimos 7 dias</option>
                <option value="30d">Últimos 30 dias</option>
              </select>

              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40">
                <input
                  type="checkbox"
                  checked={onlyWithReport}
                  onChange={(e) => setOnlyWithReport(e.target.checked)}
                  className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                />
                Com laudo
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40">
                <input
                  type="checkbox"
                  checked={onlySavedInFolder}
                  onChange={(e) => setOnlySavedInFolder(e.target.checked)}
                  className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                />
                Na pasta
              </label>
            </div>
          )}
        </div>
      </div>

      {/* SEARCH-ONLY GATE: Do not dump full patient/exam lists until user searches or selects a filter */}
      {subTab !== 'folder' && !hasActiveSearchOrFilter && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-12 text-center space-y-3">
          <div className="w-11 h-11 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-cyan-400 flex items-center justify-center mx-auto">
            <Search className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Pesquise um paciente para abrir o prontuário
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
            Para manter esta tela leve mesmo com milhares de atendimentos, a lista completa fica oculta. Digite o{' '}
            <strong className="text-slate-700 dark:text-slate-200">nome, CPF, telefone ou tipo de exame</strong>{' '}
            no campo acima ou escolha um filtro rápido de período.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setDateScope('today')}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Ver atendimentos de hoje
            </button>
            <button
              type="button"
              onClick={() => setDateScope('7d')}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Últimos 7 dias
            </button>
          </div>
        </div>
      )}

      {/* TAB 1: POR PACIENTE (Master-Detail Longitudinal History — only when searching/filtering) */}
      {subTab === 'patients' && hasActiveSearchOrFilter && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left column: Matching Patients */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col max-h-[640px]">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Resultados da Busca
              </span>
              <span className="font-mono tabular-nums text-[11px] text-slate-400">
                {patientGroups.length} paciente(s)
              </span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto flex-1">
              {patientGroups.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Nenhum paciente encontrado com os filtros atuais.
                </div>
              ) : (
                patientGroups.map((group) => {
                  const isSelected = activePatientGroup?.key === group.key;
                  return (
                    <button
                      key={group.key}
                      type="button"
                      onClick={() => setSelectedPatientKey(group.key)}
                      className={`w-full text-left px-4 py-3 transition-colors flex items-center justify-between gap-2 ${
                        isSelected
                          ? 'bg-teal-50/80 dark:bg-teal-950/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {group.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {group.cpf && <span>CPF: {group.cpf}</span>}
                          <span>Último exame: {formatIsoDateBR(group.lastDate)}</span>
                        </div>
                        <div className="flex items-center gap-2 mt-1 text-[11px]">
                          <span className="font-semibold text-teal-700 dark:text-teal-300">
                            {group.exams.length} exame(s)
                          </span>
                          {group.savedInFolderCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                              <FolderCheck className="w-3 h-3" />
                              {group.savedInFolderCount} na pasta
                            </span>
                          )}
                        </div>
                      </div>
                      <ChevronRight
                        className={`w-4 h-4 shrink-0 ${
                          isSelected ? 'text-teal-600' : 'text-slate-300 dark:text-slate-600'
                        }`}
                      />
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right column: Selected Patient Longitudinal Timeline */}
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden flex flex-col">
            {!activePatientGroup ? (
              <div className="p-12 text-center text-sm text-slate-500 dark:text-slate-400">
                Selecione um paciente à esquerda para ver o histórico de exames.
              </div>
            ) : (
              <>
                <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                      {activePatientGroup.name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400 mt-1">
                      {activePatientGroup.cpf && <span>CPF: {activePatientGroup.cpf}</span>}
                      {activePatientGroup.age > 0 && <span>{activePatientGroup.age} anos</span>}
                      <span>
                        Sexo:{' '}
                        {activePatientGroup.gender === 'M'
                          ? 'Masculino'
                          : activePatientGroup.gender === 'F'
                            ? 'Feminino'
                            : 'Outro'}
                      </span>
                      {activePatientGroup.phone && <span>Tel: {activePatientGroup.phone}</span>}
                      <span className="font-semibold text-teal-700 dark:text-teal-300">
                        Último exame: {formatIsoDateBR(activePatientGroup.lastDate)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onNewExamForPatient({
                        name: activePatientGroup.name,
                        cpf: activePatientGroup.cpf,
                        birthDate: activePatientGroup.birthDate,
                        age: activePatientGroup.age,
                        gender: activePatientGroup.gender,
                        phone: activePatientGroup.phone,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-teal-700 hover:bg-teal-800 text-white shadow-sm transition-colors self-start sm:self-auto"
                  >
                    <Plus className="w-4 h-4" />
                    Novo Exame para Paciente
                  </button>
                </div>

                <div className="p-4 sm:p-5 space-y-3 overflow-y-auto max-h-[540px]">
                  {activePatientGroup.exams.map((apt) => {
                    const hasReport = Boolean(apt.reportSnapshot);
                    const isArchiving = archivingAppointmentId === apt.appointmentId;
                    const isDownloading = downloadingId === apt.appointmentId;
                    const isOpeningLocal = downloadingId === `local-${apt.appointmentId}`;
                    return (
                      <div
                        key={apt.appointmentId}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-4 hover:border-teal-300 dark:hover:border-teal-700 transition-colors"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-900 dark:text-white">
                                <Calendar className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                                {formatIsoDateBR(apt.scheduledDate)} às {apt.scheduledTime}
                              </span>
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                                {CLINIC_STATUS_META[apt.status].label}
                              </span>
                              {apt.localPdfRelativePath && (
                                <span
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                                  title={apt.localPdfRelativePath}
                                >
                                  <FolderCheck className="w-3 h-3" />
                                  Salvo na Pasta
                                </span>
                              )}
                            </div>
                            <div className="text-sm font-bold text-teal-800 dark:text-teal-300 mt-1">
                              {apt.reportSnapshot?.technique?.protocolName ||
                                apt.specialty ||
                                'Ultrassonografia'}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap gap-x-3">
                              {apt.doctorName && (
                                <span className="inline-flex items-center gap-1">
                                  <Stethoscope className="w-3 h-3" />
                                  {apt.doctorName}
                                  {apt.doctorCrm ? ` (${apt.doctorCrm})` : ''}
                                </span>
                              )}
                              {apt.room && <span>{apt.room}</span>}
                            </div>
                            {apt.localPdfRelativePath && (
                              <div className="text-[11px] font-mono text-slate-400 dark:text-slate-500 mt-1 truncate">
                                Arquivo: {apt.localPdfRelativePath}
                              </div>
                            )}
                          </div>
                        </div>

                        {apt.reportSnapshot?.diagnosticImpression?.primaryDiagnosis && (
                          <div className="mt-2.5 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200">
                            <span className="font-bold text-slate-900 dark:text-white">
                              Impressão:{' '}
                            </span>
                            {apt.reportSnapshot.diagnosticImpression.primaryDiagnosis}
                          </div>
                        )}

                        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                          {hasReport ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setPreviewAppointment(apt)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-colors"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Ver Laudo
                              </button>
                              {apt.localPdfRelativePath && isFolderReady && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenSavedPdfClick(apt)}
                                  disabled={isOpeningLocal}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 transition-colors disabled:opacity-60"
                                >
                                  {isOpeningLocal ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <FolderOpen className="w-3.5 h-3.5" />
                                  )}
                                  Abrir PDF da Pasta
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDownloadPdfClick(apt)}
                                disabled={isDownloading}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-60"
                              >
                                {isDownloading ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Download className="w-3.5 h-3.5" />
                                )}
                                Baixar PDF
                              </button>
                              <button
                                type="button"
                                onClick={() => void onSaveAppointmentToLocalFolder(apt)}
                                disabled={isArchiving}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-60"
                              >
                                {isArchiving ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600" />
                                ) : (
                                  <FileDown className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                                )}
                                {apt.localPdfRelativePath ? 'Regravar na Pasta' : 'Salvar na Pasta'}
                              </button>
                            </>
                          ) : (
                            <span className="text-[11px] text-slate-400 italic">
                              Atendimento sem laudo finalizado ainda.
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: EXAMES (Chronological Table — only when searching/filtering) */}
      {subTab === 'exams' && hasActiveSearchOrFilter && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Data / Hora</th>
                  <th className="py-3 px-4">Paciente</th>
                  <th className="py-3 px-4">Exame / Diagnóstico</th>
                  <th className="py-3 px-4">Médico</th>
                  <th className="py-3 px-4">Arquivo Local</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredAppointments.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-10 text-center text-slate-500 dark:text-slate-400"
                    >
                      Nenhum exame encontrado para os filtros aplicados.
                    </td>
                  </tr>
                ) : (
                  filteredAppointments.map((apt) => {
                    const hasReport = Boolean(apt.reportSnapshot);
                    const isArchiving = archivingAppointmentId === apt.appointmentId;
                    const isDownloading = downloadingId === apt.appointmentId;
                    return (
                      <tr
                        key={apt.appointmentId}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {formatIsoDateBR(apt.scheduledDate)}
                          </div>
                          <div className="text-[11px] text-slate-500">{apt.scheduledTime}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {apt.patientName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {apt.patientCpf
                              ? `CPF ${apt.patientCpf}`
                              : CLINIC_STATUS_META[apt.status].label}
                          </div>
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <div className="font-semibold text-teal-800 dark:text-teal-300 truncate">
                            {apt.reportSnapshot?.technique?.protocolName ||
                              apt.specialty ||
                              'Ultrassonografia'}
                          </div>
                          {apt.reportSnapshot?.diagnosticImpression?.primaryDiagnosis && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {apt.reportSnapshot.diagnosticImpression.primaryDiagnosis}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {apt.doctorName || '—'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {apt.localPdfRelativePath ? (
                            <span
                              className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold"
                              title={apt.localPdfRelativePath}
                            >
                              <FolderCheck className="w-3.5 h-3.5" />
                              Na pasta
                            </span>
                          ) : (
                            <span className="text-slate-400">Índice pesquisável</span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-right">
                          {hasReport ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPreviewAppointment(apt)}
                                className="px-2.5 py-1.5 rounded-md font-semibold bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/60"
                              >
                                Ver
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadPdfClick(apt)}
                                disabled={isDownloading}
                                className="px-2.5 py-1.5 rounded-md font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60"
                              >
                                {isDownloading ? '...' : 'PDF'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void onSaveAppointmentToLocalFolder(apt)}
                                disabled={isArchiving}
                                className="px-2.5 py-1.5 rounded-md font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60"
                                title="Salvar PDF na pasta local da clínica"
                              >
                                {isArchiving ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin inline" />
                                ) : (
                                  <FileDown className="w-3.5 h-3.5 inline text-teal-600" />
                                )}
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">Sem laudo</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: ARQUIVOS NA PASTA LOCAL */}
      {subTab === 'folder' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden">
          {!isFolderReady ? (
            <div className="p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-500">
                <HardDrive className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {localFolderStatus === 'needs_permission'
                  ? `Reautorize a pasta "${displayedFolderName}" para listar os PDFs salvos`
                  : 'Vincule a pasta local da clínica para navegar pelos PDFs arquivados'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Os PDFs completos com fotos ficam guardados diretamente no computador ou rede da
                clínica (organizados em <strong>Ano / Mês</strong>), sob total responsabilidade da
                clínica.
              </p>
              <div className="pt-1">
                {localFolderStatus === 'needs_permission' ? (
                  <button
                    type="button"
                    onClick={onReauthorizeLocalFolder}
                    disabled={isBusyFolderAction}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-teal-700 hover:bg-teal-800 text-white"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Reautorizar Pasta
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onSelectLocalFolder}
                    disabled={isBusyFolderAction || localFolderStatus === 'unsupported'}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-teal-700 hover:bg-teal-800 text-white disabled:opacity-50"
                  >
                    <FolderPlus className="w-4 h-4" />
                    Escolher Pasta da Clínica
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div>
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  PDFs salvos em &ldquo;{displayedFolderName}&rdquo;
                </span>
                <button
                  type="button"
                  onClick={onRefreshLocalFiles}
                  disabled={isLoadingLocalFiles}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingLocalFiles ? 'animate-spin' : ''}`} />
                  Atualizar lista
                </button>
              </div>

              {isLoadingLocalFiles && filteredLocalFiles.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
                  Lendo arquivos da pasta local...
                </div>
              ) : filteredLocalFiles.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  Nenhum PDF salvo nessa pasta ainda. Finalize um laudo ou clique em{' '}
                  <strong>Salvar na Pasta</strong> no histórico do paciente.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredLocalFiles.map((file) => {
                    const isDownloading = downloadingId === file.relativePath;
                    return (
                      <div
                        key={file.relativePath}
                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="min-w-0 flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                              {file.fileName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-2">
                              <span className="font-mono">{file.folderLabel}</span>
                              <span>• {formatFileSize(file.size)}</span>
                              {file.lastModified > 0 && (
                                <span>• {formatTimestampBR(file.lastModified)}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleDownloadLocalFileClick(file)}
                            disabled={isDownloading}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/60 disabled:opacity-60"
                          >
                            {isDownloading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Download className="w-3.5 h-3.5" />
                            )}
                            Baixar / Abrir
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFile(file)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            title="Remover arquivo da pasta local"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* FULL REPORT PREVIEW MODAL */}
      {previewAppointment && previewAppointment.reportSnapshot && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 bg-slate-50/80 dark:bg-slate-800/40">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                  Visualização de Laudo Histórico
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {previewAppointment.patientName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {formatIsoDateBR(previewAppointment.scheduledDate)} às{' '}
                  {previewAppointment.scheduledTime}
                  {previewAppointment.doctorName ? ` • ${previewAppointment.doctorName}` : ''}
                  {previewAppointment.room ? ` • ${previewAppointment.room}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewAppointment(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-700"
                aria-label="Fechar laudo"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-sm">
              {/* Protocol Banner */}
              <div className="rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 p-3.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                  Exame Realizado
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                  {previewAppointment.reportSnapshot.technique.protocolName}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  <strong>Transdutor:</strong>{' '}
                  {previewAppointment.reportSnapshot.technique.transducerType}
                  {previewAppointment.reportSnapshot.technique.technicalLimitations && (
                    <span className="block mt-0.5">
                      <strong>Condições técnicas:</strong>{' '}
                      {previewAppointment.reportSnapshot.technique.technicalLimitations}
                    </span>
                  )}
                </div>
              </div>

              {/* Findings */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400 border-b border-slate-200 dark:border-slate-800 pb-1.5 mb-3">
                  Achados Radiológicos
                </h4>
                <div className="space-y-3">
                  {previewAppointment.reportSnapshot.findings.map((finding, idx) => (
                    <div key={idx} className="text-xs sm:text-sm">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {finding.region}
                        {finding.measurements ? ` (${finding.measurements})` : ''}
                      </div>
                      <p className="text-slate-700 dark:text-slate-300 mt-0.5 leading-relaxed">
                        {finding.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Impression */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400 border-b border-slate-200 dark:border-slate-800 pb-1.5 mb-3">
                  Impressão Diagnóstica
                </h4>
                <div className="space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                  <p>
                    <strong className="text-slate-900 dark:text-white">
                      Diagnóstico Principal:{' '}
                    </strong>
                    {previewAppointment.reportSnapshot.diagnosticImpression.primaryDiagnosis}
                  </p>
                  {previewAppointment.reportSnapshot.diagnosticImpression.classificationScore && (
                    <p>
                      <strong className="text-slate-900 dark:text-white">
                        Classificação / Escore:{' '}
                      </strong>
                      {previewAppointment.reportSnapshot.diagnosticImpression.classificationScore}
                    </p>
                  )}
                  {previewAppointment.reportSnapshot.diagnosticImpression.differentialDiagnoses
                    .length > 0 && (
                    <div>
                      <strong className="text-slate-900 dark:text-white">
                        Diagnósticos Diferenciais:
                      </strong>
                      <ul className="list-disc pl-5 mt-1 space-y-0.5">
                        {previewAppointment.reportSnapshot.diagnosticImpression.differentialDiagnoses.map(
                          (diff, idx) => (
                            <li key={idx}>{diff}</li>
                          )
                        )}
                      </ul>
                    </div>
                  )}
                  {previewAppointment.reportSnapshot.diagnosticImpression.comparativeEvolution && (
                    <p>
                      <strong className="text-slate-900 dark:text-white">
                        Evolução Comparativa:{' '}
                      </strong>
                      {previewAppointment.reportSnapshot.diagnosticImpression.comparativeEvolution}
                    </p>
                  )}
                </div>
              </div>

              {/* References */}
              {previewAppointment.reportSnapshot.medicalLiterature.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400 border-b border-slate-200 dark:border-slate-800 pb-1.5 mb-2.5">
                    Referências Médicas
                  </h4>
                  <div className="space-y-2">
                    {previewAppointment.reportSnapshot.medicalLiterature.map((lit, idx) => (
                      <div key={idx} className="text-xs">
                        <div className="font-bold text-slate-800 dark:text-slate-200">
                          {lit.guidelineOrStudy} ({lit.organizationOrJournal}, {lit.year})
                        </div>
                        <p className="text-slate-600 dark:text-slate-400">
                          {lit.summaryOfEvidence}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {previewAppointment.localPdfRelativePath && isFolderReady && (
                  <button
                    type="button"
                    onClick={() => handleOpenSavedPdfClick(previewAppointment)}
                    disabled={downloadingId === `local-${previewAppointment.appointmentId}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white transition-colors disabled:opacity-60"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Abrir PDF da Pasta
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDownloadPdfClick(previewAppointment)}
                  disabled={downloadingId === previewAppointment.appointmentId}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-teal-700 hover:bg-teal-800 text-white transition-colors disabled:opacity-60"
                >
                  {downloadingId === previewAppointment.appointmentId ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  Baixar PDF
                </button>
                <button
                  type="button"
                  onClick={() => void onSaveAppointmentToLocalFolder(previewAppointment)}
                  disabled={archivingAppointmentId === previewAppointment.appointmentId}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-60"
                >
                  {archivingAppointmentId === previewAppointment.appointmentId ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileDown className="w-3.5 h-3.5 text-teal-600" />
                  )}
                  {previewAppointment.localPdfRelativePath ? 'Regravar na Pasta' : 'Salvar na Pasta'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setPreviewAppointment(null)}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM DELETE LOCAL FILE MODAL */}
      {confirmDeleteFile && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Excluir PDF da pasta local?
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  O arquivo{' '}
                  <strong className="text-slate-900 dark:text-white">
                    {confirmDeleteFile.fileName}
                  </strong>{' '}
                  será removido da pasta local da clínica. O histórico em texto no UltrAI Med
                  permanece intacto.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteFile(null)}
                disabled={isDeletingFile}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteLocalFile}
                disabled={isDeletingFile}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white transition-colors disabled:opacity-60"
              >
                {isDeletingFile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
