import { useState, useEffect, useRef } from 'react';
import { StorageData, storageService } from './services/storageService';
import { workspaceSyncService } from './services/workspaceSyncService';
import { aiRadiologyEngine } from './services/aiRadiologyEngine';
import { cameraService } from './services/cameraService';
import { Patient } from './types/patient';
import {
  UltrasoundExam,
  UltrasoundSpecialty,
  TransducerType,
  ExamMeasurement,
  MAX_EXAM_IMAGES,
  getExamImages,
} from './types/ultrasound';
import { StandardizedRadiologyReport } from './types/report';
import { ChatMessage } from './types/chat';
import {
  getNormalReportTemplate,
  mergePatchIntoNormalTemplate,
  ReportTemplatePatch,
} from './data/normalReportTemplates';

import { useLanguage } from './i18n/LanguageContext';

import { TopNavBar } from './components/common/TopNavBar';
import { FindingInputArea } from './components/forms/FindingInputArea';
import { UltrasoundViewer } from './components/viewer/UltrasoundViewer';
import { StructuredReportView } from './components/report/StructuredReportView';
import { CameraModal } from './components/camera/CameraModal';
import { DataManagementModal } from './components/modal/DataManagementModal';
import { RadiologyChatbot } from './components/chat/RadiologyChatbot';
import { MeasurementsReferenceView } from './components/measurements/MeasurementsReferenceView';
import { AuthAndPaywallScreen, AuthViewMode } from './components/auth/AuthAndPaywallScreen';
import { FirstLoginPasswordChangeScreen } from './components/auth/FirstLoginPasswordChangeScreen';
import { authService } from './services/authService';
import {
  flushPendingInstallEvents,
  trackInstallEvent,
} from './services/installTrackingService';
import { AuthSession, ExpiredAccountPreview } from './types/auth';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { BrandLoader } from './components/common/BrandLoader';
import { SupportFooter } from './components/common/SupportFooter';
import {
  CLINIC_STATUS_META,
  ClinicAppointment,
  ClinicAppointmentStatus,
  ClinicBranding,
  ClinicChatChannel,
  ClinicChatMessage,
  ClinicDoctor,
  ClinicPayoutStatus,
  ClinicPlanTier,
  ClinicProfile,
  ClinicQuote,
  ClinicQuoteStatus,
  ClinicRole,
  ClinicStaffMember,
  ClinicViewTab,
  CreateClinicAppointmentInput,
  CreateClinicQuoteInput,
  CreateClinicStaffInput,
  getDefaultTransducerForSpecialty,
  getTodayIsoDate,
  resolveClinicPlanLimits,
} from './types/clinic';
import { clinicService, getClinicIdForUser } from './services/clinicService';
import { clinicStaffService } from './services/clinicStaffService';
import {
  LocalArchivedPdf,
  LocalFolderStatus,
  localClinicArchiveService,
} from './services/localClinicArchiveService';
import { PdfReportService } from './services/pdfReportService';
import { ClinicSidebar } from './components/clinic/ClinicSidebar';
import { ClinicQueueView } from './components/clinic/ClinicQueueView';
import { ClinicScheduleView } from './components/clinic/ClinicScheduleView';
import {
  ClinicHistoryView,
  PrefillPatientInfo,
} from './components/clinic/ClinicHistoryView';
import { ClinicChatView } from './components/clinic/ClinicChatView';
import { ClinicQuotesView } from './components/clinic/ClinicQuotesView';
import { ClinicFinanceView } from './components/clinic/ClinicFinanceView';
import { ClinicSettingsView } from './components/clinic/ClinicSettingsView';
import { ClinicAppointmentModal } from './components/clinic/ClinicAppointmentModal';
import { MobileClinicQueueDrawer } from './components/clinic/MobileClinicQueueDrawer';
import { ClinicLogoModal } from './components/clinic/ClinicLogoModal';

import { Activity, MessageSquare, AlertCircle, Send, ArrowLeft, CheckCircle2 } from 'lucide-react';

const LOWERCASE_NAME_PARTICLES = new Set([
  'da',
  'de',
  'do',
  'das',
  'dos',
  'e',
  'y',
  'del',
  'la',
  'las',
  'los',
]);

function formatExtractedPatientName(raw: string): string {
  let cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';

  if (cleaned.includes('^')) {
    const parts = cleaned
      .split('^')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      cleaned = [...parts.slice(1), parts[0]].join(' ');
    } else if (parts.length === 1) {
      cleaned = parts[0];
    }
  } else if (/^[^,]+,\s*[^,]+$/.test(cleaned)) {
    const [last, first] = cleaned.split(',').map((p) => p.trim());
    if (last && first) {
      cleaned = `${first} ${last}`;
    }
  }

  return cleaned
    .split(/\s+/)
    .filter(Boolean)
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && LOWERCASE_NAME_PARTICLES.has(lower)) {
        return lower;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ')
    .slice(0, 120);
}

function computeAgeFromDob(dob: string): number | null {
  const match = dob.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const birth = new Date(year, month - 1, day);
  if (
    birth.getFullYear() !== year ||
    birth.getMonth() !== month - 1 ||
    birth.getDate() !== day
  ) {
    return null;
  }
  const today = new Date();
  let age = today.getFullYear() - year;
  const monthDiff = today.getMonth() - (month - 1);
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < day)) {
    age -= 1;
  }
  if (age < 0 || age > 120) return null;
  return age;
}

export default function App() {
  const { lang, t } = useLanguage();

  // Dados do storage local
  const [patients, setPatients] = useState<Patient[]>([]);
  const [exams, setExams] = useState<UltrasoundExam[]>([]);
  const [activePatientId, setActivePatientId] = useState<string | null>(null);
  const [activeExamId, setActiveExamId] = useState<string | null>(null);
  const [activeReport, setActiveReport] = useState<StandardizedRadiologyReport | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  // Autenticação e Assinatura (Firebase Auth + perfil Firestore /users/{uid})
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isRestoringSession, setIsRestoringSession] = useState<boolean>(true);
  const [expiredStartupAccount, setExpiredStartupAccount] = useState<ExpiredAccountPreview | null>(null);
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState<string | null>(null);
  const [needsProfileCompletion, setNeedsProfileCompletion] = useState<{
    email: string;
    defaultName: string;
  } | null>(null);
  const [showPaywallUpgrade, setShowPaywallUpgrade] = useState<boolean>(false);
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const pendingStripeReturnRef = useRef<{
    checkout?: string | null;
    sessionId?: string | null;
    portal?: string | null;
  }>({});

  // Navegação e modais
  const [activeTab, setActiveTab] = useState<'diagnostic' | 'measurements' | 'backup'>('diagnostic');
  const [isDarkMode, setIsDarkMode] = useState<boolean>(true);
  const [isCameraOpen, setIsCameraOpen] = useState<boolean>(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState<boolean>(false);
  const [isChatOpen, setIsChatOpen] = useState<boolean>(false);

  // UltrAI Med Clínica (exclusivo para paollalira@outlook.com)
  const [clinicProfile, setClinicProfile] = useState<ClinicProfile | null>(null);
  const [clinicAppointments, setClinicAppointments] = useState<ClinicAppointment[]>([]);
  const [clinicMessages, setClinicMessages] = useState<ClinicChatMessage[]>([]);
  const [clinicQuotes, setClinicQuotes] = useState<ClinicQuote[]>([]);
  const [clinicStaffMembers, setClinicStaffMembers] = useState<ClinicStaffMember[]>([]);
  const [seenChatMessageCount, setSeenChatMessageCount] = useState<number>(0);
  const hasLoadedInitialChatRef = useRef<boolean>(false);
  const [isLoadingClinic, setIsLoadingClinic] = useState<boolean>(false);
  const [clinicRole, setClinicRole] = useState<ClinicRole>('gestor');
  const [clinicTab, setClinicTab] = useState<ClinicViewTab>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 768 ? 'clinic_queue' : 'diagnostic'
  );
  const [activeClinicAppointmentId, setActiveClinicAppointmentId] = useState<string | null>(null);
  const [isAppointmentModalOpen, setIsAppointmentModalOpen] = useState<boolean>(false);
  const [editingAppointment, setEditingAppointment] = useState<ClinicAppointment | null>(null);
  const [appointmentModalDefaultDate, setAppointmentModalDefaultDate] = useState<string>(
    getTodayIsoDate()
  );
  const [appointmentModalDefaultStatus, setAppointmentModalDefaultStatus] =
    useState<ClinicAppointmentStatus>('AGENDADO');
  const [isMobileQueueOpen, setIsMobileQueueOpen] = useState<boolean>(false);
  const [isLogoModalOpen, setIsLogoModalOpen] = useState<boolean>(false);
  const [isFinalizingClinicReport, setIsFinalizingClinicReport] = useState<boolean>(false);
  const [clinicReleaseNotice, setClinicReleaseNotice] = useState<string | null>(null);
  const [prefillPatientForModal, setPrefillPatientForModal] =
    useState<PrefillPatientInfo | null>(null);
  const [prefillQuoteForModal, setPrefillQuoteForModal] = useState<ClinicQuote | null>(null);

  // Pasta Local da Clínica (arquivos PDF e backup sob total responsabilidade da clínica)
  const [localFolderStatus, setLocalFolderStatus] = useState<LocalFolderStatus>(() =>
    localClinicArchiveService.isSupported() ? 'disconnected' : 'unsupported'
  );
  const [localFolderName, setLocalFolderName] = useState<string | null>(null);
  const [isBusyFolderAction, setIsBusyFolderAction] = useState<boolean>(false);
  const [localFiles, setLocalFiles] = useState<LocalArchivedPdf[]>([]);
  const [isLoadingLocalFiles, setIsLoadingLocalFiles] = useState<boolean>(false);
  const [archivingAppointmentId, setArchivingAppointmentId] = useState<string | null>(null);
  const [localArchiveNotice, setLocalArchiveNotice] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  // Estado da Estação de Laudo
  const [inputMode, setInputMode] = useState<'CAMERA_IMAGE' | 'TEXT_FINDING'>('TEXT_FINDING');
  const [patientName, setPatientName] = useState<string>('');
  const [patientCpf, setPatientCpf] = useState<string>('');
  const [patientBirthDate, setPatientBirthDate] = useState<string>('');
  const [patientAge, setPatientAge] = useState<string>('');
  const [patientGender, setPatientGender] = useState<'M' | 'F' | 'Outro'>('F');
  const [capturedImages, setCapturedImages] = useState<string[]>([]);
  const [originalCapturedImages, setOriginalCapturedImages] = useState<string[]>([]);
  const [activeImageIndex, setActiveImageIndex] = useState<number>(0);
  const capturedImage = capturedImages[activeImageIndex] || capturedImages[0] || null;
  const originalCapturedImage =
    originalCapturedImages[activeImageIndex] || capturedImage;
  const [viewerMeasurements, setViewerMeasurements] = useState<ExamMeasurement[]>([]);
  const [activeCaliperValue, setActiveCaliperValue] = useState<string | null>(null);
  const [specialty, setSpecialty] = useState<UltrasoundSpecialty | ''>('');
  const [transducer, setTransducer] = useState<TransducerType | ''>('');
  const [findingText, setFindingText] = useState<string>('');
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [isRotatingImage, setIsRotatingImage] = useState<boolean>(false);
  const [isExtractingImageFields, setIsExtractingImageFields] = useState<boolean>(false);
  const [extractedFieldsNotice, setExtractedFieldsNotice] = useState<string | null>(null);
  const [extractedFieldsTone, setExtractedFieldsTone] = useState<'success' | 'warning'>('success');
  const [justGeneratedReport, setJustGeneratedReport] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const extractRequestIdRef = useRef<number>(0);
  const photoReadyDraftRef = useRef<{
    examId: string;
    imageUrl: string;
    specialty: UltrasoundSpecialty | '';
    findingText: string;
    measurementsKey: string;
    reportPatch: ReportTemplatePatch;
  } | null>(null);
  const formTopRef = useRef<HTMLDivElement>(null);
  const reportSectionRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<AuthSession | null>(null);
  const activeExamIdRef = useRef<string | null>(null);
  const isApplyingRemoteSyncRef = useRef<boolean>(false);

  const buildMeasurementsSignature = (list: ExamMeasurement[]) =>
    list
      .map((m) => `${(m.label || '').trim().toLowerCase()}|${m.value.trim().toLowerCase()}`)
      .join(';;');

  sessionRef.current = session;
  activeExamIdRef.current = activeExamId;

  const pushWorkspaceToCloud = (debounceMs = 750, allowBeforeInitialSnapshot = true) => {
    const activeSession = sessionRef.current;
    if (!activeSession?.multiDeviceSyncEnabled || isApplyingRemoteSyncRef.current) {
      return;
    }
    workspaceSyncService.schedulePush({
      uid: activeSession.accountId,
      deviceSlot: activeSession.deviceSlot || 'desktop',
      sessionId: authService.getCurrentActiveSessionId(),
      data: storageService.getData(),
      debounceMs,
      allowBeforeInitialSnapshot,
    });
  };

  // Registra evento de instalação confirmada do PWA (enviado ao Firestore em install_events)
  useEffect(() => {
    const handleAppInstalled = () => {
      void trackInstallEvent('app_installed', 'browser_event');
    };
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  // Envia cliques no botão Instalar registrados antes do login assim que a conta for autenticada
  useEffect(() => {
    if (!session) return;
    void flushPendingInstallEvents();
  }, [session]);

  const hasClinicAccess = Boolean(session?.clinicAccessEnabled);
  const isClinicOwner = Boolean(session?.clinicAccessEnabled && session?.isClinicOwner);
  const activeClinicOwnerUid = session?.clinicOwnerUid || session?.accountId || '';
  const activeClinicId =
    session?.clinicId ||
    clinicProfile?.clinicId ||
    (activeClinicOwnerUid ? getClinicIdForUser(activeClinicOwnerUid) : '');
  const effectiveClinicRole: ClinicRole = isClinicOwner
    ? clinicRole
    : session?.clinicRole || 'medico';

  // UltrAI Med Clínica: carrega perfil da clínica e assina fila/agenda/equipe em tempo real (Gestor + Equipe autorizada)
  useEffect(() => {
    if (!session?.clinicAccessEnabled || !session.accountId || session.mustChangePassword) {
      setClinicProfile(null);
      setClinicAppointments([]);
      setClinicMessages([]);
      setClinicQuotes([]);
      setClinicStaffMembers([]);
      hasLoadedInitialChatRef.current = false;
      setActiveClinicAppointmentId(null);
      setIsLoadingClinic(false);
      return;
    }

    let cancelled = false;
    let unsubProfile: (() => void) | null = null;
    let unsubAppointments: (() => void) | null = null;
    let unsubMessages: (() => void) | null = null;
    let unsubQuotes: (() => void) | null = null;
    let unsubStaff: (() => void) | null = null;

    const ownerUid = session.clinicOwnerUid || session.accountId;
    const clinicId = session.clinicId || getClinicIdForUser(ownerUid);
    const ownerMode = Boolean(session.isClinicOwner);
    const assignedRole = session.clinicRole || 'medico';
    setIsLoadingClinic(true);

    void (async () => {
      try {
        if (ownerMode) {
          const ensured = await clinicService.ensureClinicProfile(
            ownerUid,
            session.name,
            session.crm
          );
          if (cancelled) return;
          setClinicProfile(ensured);
        }

        unsubProfile = clinicService.subscribeClinicProfile(
          clinicId,
          (profile) => {
            if (!cancelled && profile) {
              setClinicProfile(profile);
            }
          },
          (err) => {
            console.error('Erro ao sincronizar perfil da clínica:', err);
          }
        );

        unsubAppointments = clinicService.subscribeClinicAppointments(
          clinicId,
          ownerUid,
          (list) => {
            if (!cancelled) {
              setClinicAppointments(list);
              setIsLoadingClinic(false);
            }
          },
          (err) => {
            console.error('Erro ao sincronizar fila da clínica:', err);
            if (!cancelled) setIsLoadingClinic(false);
          }
        );

        unsubMessages = clinicService.subscribeClinicMessages(
          clinicId,
          ownerUid,
          (list) => {
            if (!cancelled) {
              setClinicMessages(list);
              if (!hasLoadedInitialChatRef.current) {
                hasLoadedInitialChatRef.current = true;
                setSeenChatMessageCount(list.length);
              }
            }
          },
          (err) => {
            console.error('Erro ao sincronizar chat interno:', err);
          }
        );

        if (ownerMode || assignedRole === 'recepcao') {
          unsubQuotes = clinicService.subscribeClinicQuotes(
            clinicId,
            ownerUid,
            (list) => {
              if (!cancelled) {
                setClinicQuotes(list);
              }
            },
            (err) => {
              console.error('Erro ao sincronizar orçamentos da clínica:', err);
            }
          );
        } else {
          setClinicQuotes([]);
        }

        if (ownerMode) {
          unsubStaff = clinicStaffService.subscribeClinicStaff(
            clinicId,
            ownerUid,
            (members) => {
              if (!cancelled) {
                setClinicStaffMembers(members);
              }
            },
            (err) => {
              console.error('Erro ao sincronizar equipe da clínica:', err);
            }
          );
        } else {
          setClinicStaffMembers([]);
        }
      } catch (err) {
        console.error('Erro ao inicializar UltrAI Med Clínica:', err);
        if (!cancelled) setIsLoadingClinic(false);
      }
    })();

    return () => {
      cancelled = true;
      unsubProfile?.();
      unsubAppointments?.();
      unsubMessages?.();
      unsubQuotes?.();
      unsubStaff?.();
    };
  }, [
    session?.accountId,
    session?.clinicAccessEnabled,
    session?.clinicId,
    session?.clinicOwnerUid,
    session?.isClinicOwner,
    session?.clinicRole,
    session?.mustChangePassword,
  ]);

  // Garante que profissionais da equipe (Recepção / Médico) permaneçam sempre nas abas permitidas do seu perfil
  useEffect(() => {
    if (!hasClinicAccess || isClinicOwner) return;
    if (
      effectiveClinicRole === 'recepcao' &&
      (clinicTab === 'diagnostic' ||
        clinicTab === 'measurements' ||
        clinicTab === 'clinic_settings' ||
        clinicTab === 'clinic_finance')
    ) {
      setClinicTab('clinic_queue');
    } else if (
      effectiveClinicRole === 'medico' &&
      (clinicTab === 'clinic_settings' || clinicTab === 'clinic_quotes')
    ) {
      setClinicTab(
        typeof window !== 'undefined' && window.innerWidth >= 768 ? 'clinic_queue' : 'diagnostic'
      );
    }
  }, [hasClinicAccess, isClinicOwner, effectiveClinicRole, clinicTab]);

  useEffect(() => {
    if (clinicTab === 'clinic_chat') {
      setSeenChatMessageCount(clinicMessages.length);
    }
  }, [clinicTab, clinicMessages.length]);

  // Restaura referência da pasta local da clínica salva no IndexedDB (quando houver)
  useEffect(() => {
    if (!session?.clinicAccessEnabled) return;
    let cancelled = false;
    void (async () => {
      const state = await localClinicArchiveService.restoreSavedFolder();
      if (cancelled) return;
      setLocalFolderStatus(state.status);
      setLocalFolderName(state.folderName);
      if (state.status === 'ready') {
        try {
          const files = await localClinicArchiveService.listSavedPdfsInFolder();
          if (!cancelled) setLocalFiles(files);
        } catch {
          // Ignore silent listing error on startup
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session?.clinicAccessEnabled]);

  // Sincronização em tempo real (24h) entre 1 Celular + 1 Computador para contas UltrAI Med Pro
  useEffect(() => {
    if (!session?.multiDeviceSyncEnabled) {
      workspaceSyncService.cancelPendingPush();
      return;
    }

    const localSessionId = authService.getCurrentActiveSessionId();
    if (!localSessionId) return;

    const applyRemoteSnapshot = (remoteData: StorageData, isInitial: boolean) => {
      if (isInitial) {
        // Ao abrir o app ou entrar novamente, mantém sempre o laudo ativo zerado na tela,
        // mesclando apenas o histórico remoto (últimas 24h) em segundo plano para o resumo de plantão.
        const localData = storageService.getData();
        const activeLocalExam = localData.activeExamId
          ? localData.exams.find((e) => e.id === localData.activeExamId)
          : localData.exams[0];
        const activeLocalPatient = activeLocalExam
          ? localData.patients.find((p) => p.id === activeLocalExam.patientId)
          : localData.patients[0];

        if (activeLocalExam && activeLocalPatient) {
          isApplyingRemoteSyncRef.current = true;
          try {
            const mergedPatients: Patient[] = [
              activeLocalPatient,
              ...remoteData.patients.filter((p) => p.id !== activeLocalPatient.id),
              ...localData.patients.filter(
                (p) =>
                  p.id !== activeLocalPatient.id &&
                  !remoteData.patients.some((rp) => rp.id === p.id)
              ),
            ].slice(0, 30);

            const mergedExams: UltrasoundExam[] = [
              activeLocalExam,
              ...remoteData.exams.filter((e) => e.id !== activeLocalExam.id),
              ...localData.exams.filter(
                (e) =>
                  e.id !== activeLocalExam.id &&
                  !remoteData.exams.some((re) => re.id === e.id)
              ),
            ].slice(0, 30);

            storageService.replaceData({
              patients: mergedPatients,
              exams: mergedExams,
              reports: { ...(remoteData.reports || {}), ...(localData.reports || {}) },
              chatHistories: {
                ...(remoteData.chatHistories || {}),
                ...(localData.chatHistories || {}),
              },
              activePatientId: activeLocalPatient.id,
              activeExamId: activeLocalExam.id,
            });
            const applied = storageService.getData();
            setPatients(applied.patients);
            setExams(applied.exams);
          } finally {
            isApplyingRemoteSyncRef.current = false;
          }
        }
        return;
      }

      isApplyingRemoteSyncRef.current = true;
      try {
        const previousExamId = activeExamIdRef.current;
        storageService.replaceData(remoteData);
        const applied = storageService.getData();
        setPatients(applied.patients);
        setExams(applied.exams);

        const nextExamId = applied.activeExamId || applied.exams[0]?.id;
        if (!nextExamId) return;
        const rawExam = applied.exams.find((e) => e.id === nextExamId);
        if (!rawExam) return;

        const resolvedPatientId = applied.activePatientId || rawExam.patientId;
        const rawPatient = applied.patients.find((p) => p.id === resolvedPatientId);
        const switchedExam = previousExamId !== nextExamId;

        setActiveExamId(nextExamId);
        setActivePatientId(resolvedPatientId);
        setPatientName(rawPatient?.name || '');
        setPatientCpf(rawPatient?.cpf || '');
        const storedBirthDate = rawPatient?.birthDate || '';
        const displayBirthDate = /^\d{4}-\d{2}-\d{2}$/.test(storedBirthDate)
          ? `${storedBirthDate.slice(8, 10)}/${storedBirthDate.slice(5, 7)}/${storedBirthDate.slice(0, 4)}`
          : storedBirthDate;
        setPatientBirthDate(displayBirthDate);
        setPatientAge(
          rawPatient?.age && rawPatient.age > 0
            ? String(rawPatient.age)
            : displayBirthDate.length === 10
              ? '0'
              : ''
        );
        setPatientGender(rawPatient?.gender || 'F');

        const syncedImgs = getExamImages(rawExam).slice(0, MAX_EXAM_IMAGES);
        setSpecialty(rawExam.specialty);
        setTransducer(rawExam.transducer);
        setFindingText(rawExam.manualFindingText || '');
        setCapturedImages(syncedImgs);
        setOriginalCapturedImages(syncedImgs);
        setActiveImageIndex((prev) =>
          syncedImgs.length === 0 ? 0 : Math.min(prev, syncedImgs.length - 1)
        );
        setViewerMeasurements(rawExam.viewerMeasurements || []);
        setInputMode(syncedImgs.length > 0 ? 'CAMERA_IMAGE' : 'TEXT_FINDING');
        setActiveReport(applied.reports?.[nextExamId] || null);
        setChatMessages(applied.chatHistories?.[nextExamId] || []);

        if (switchedExam) {
          setActiveCaliperValue(null);
          extractRequestIdRef.current += 1;
          photoReadyDraftRef.current = null;
          setIsExtractingImageFields(false);
          setExtractedFieldsNotice(null);
          setJustGeneratedReport(false);
          setAnalysisError(null);
        }
      } finally {
        isApplyingRemoteSyncRef.current = false;
      }
    };

    const unsubscribeSync = workspaceSyncService.subscribeWorkspaceSync({
      uid: session.accountId,
      localSessionId,
      onRemoteWorkspace: (remoteData, _meta, isInitial) => {
        applyRemoteSnapshot(remoteData, isInitial);
      },
      onInitialEmpty: () => {
        if (storageService.hasMeaningfulActiveExam()) {
          pushWorkspaceToCloud(250, true);
        }
      },
    });

    return () => {
      unsubscribeSync();
    };
  }, [session?.accountId, session?.multiDeviceSyncEnabled]);

  // Carregamento inicial do Storage local e assinatura em tempo real do Firebase Auth
  useEffect(() => {
    restoreActiveExamFromStorage();
    document.documentElement.classList.add('dark');

    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search);
      const checkout = searchParams.get('checkout');
      const sessionId = searchParams.get('session_id');
      const portal = searchParams.get('portal');
      if (checkout || sessionId || portal) {
        pendingStripeReturnRef.current = { checkout, sessionId, portal };
        if (checkout === 'canceled') {
          setPaymentNotice(
            lang === 'en'
              ? 'Checkout was canceled. No charge was made to your card.'
              : lang === 'es'
                ? 'El pago fue cancelado. No se realizó ningún cargo a su tarjeta.'
                : 'Checkout cancelado. Nenhuma cobrança foi feita no seu cartão.'
          );
        }
        window.history.replaceState({}, '', window.location.pathname);
      }
    }

    let hadActiveSession = false;

    const applyAuthState = (
      authState: Awaited<ReturnType<typeof authService.refreshCurrentUserState>>
    ) => {
      if (authState.status === 'authenticated') {
        const shouldRestore = !hadActiveSession;
        hadActiveSession = true;
        setSession(authState.session);
        setExpiredStartupAccount(null);
        setPendingVerifyEmail(null);
        setNeedsProfileCompletion(null);
        setPaymentNotice(null);
        setLoginNotice(null);
        if (shouldRestore) {
          restoreActiveExamFromStorage();
        }
      } else if (authState.status === 'pending_verification') {
        hadActiveSession = false;
        setSession(null);
        setExpiredStartupAccount(null);
        setPendingVerifyEmail(authState.email);
        setNeedsProfileCompletion(null);
      } else if (authState.status === 'needs_profile_completion') {
        hadActiveSession = false;
        setSession(null);
        setExpiredStartupAccount(null);
        setPendingVerifyEmail(null);
        setNeedsProfileCompletion({
          email: authState.email,
          defaultName: authState.defaultName,
        });
      } else if (authState.status === 'expired') {
        hadActiveSession = false;
        setSession(null);
        setExpiredStartupAccount(authState.account);
        setPendingVerifyEmail(null);
        setNeedsProfileCompletion(null);
      } else {
        hadActiveSession = false;
        setSession(null);
        setExpiredStartupAccount(null);
        setPendingVerifyEmail(null);
        setNeedsProfileCompletion(null);
        ensureBlankActiveExam();
        if (authState.notice) {
          setLoginNotice(authState.notice);
          setShowPaywallUpgrade(false);
          setIsChatOpen(false);
        }
      }
    };

    const unsubscribe = authService.subscribeAuthState(
      lang,
      async (authState) => {
        const pendingReturn = pendingStripeReturnRef.current;
        if (
          (authState.status === 'authenticated' || authState.status === 'expired') &&
          (pendingReturn.checkout === 'success' || pendingReturn.portal === 'return')
        ) {
          pendingStripeReturnRef.current = {};
          try {
            if (pendingReturn.checkout === 'success' && pendingReturn.sessionId) {
              await authService.confirmStripeCheckout(pendingReturn.sessionId, lang);
            }
            const refreshedState = await authService.refreshCurrentUserState(lang, true);
            applyAuthState(refreshedState);
          } catch {
            applyAuthState(authState);
          }
          setIsRestoringSession(false);
          return;
        }

        applyAuthState(authState);
        setIsRestoringSession(false);
      },
      (err) => {
        console.error('Erro na restauração de sessão Firebase:', err);
        setIsRestoringSession(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, []);

  const restoreActiveExamFromStorage = () => {
    const data = storageService.getData();
    const currentEx =
      (data.activeExamId ? data.exams.find((e) => e.id === data.activeExamId) : undefined) ||
      data.exams[0];
    const currentPat = currentEx
      ? data.patients.find((p) => p.id === currentEx.patientId) || data.patients[0]
      : data.patients[0];

    if (currentEx && currentPat) {
      setPatients(data.patients);
      setExams(data.exams);
      setActivePatientId(currentPat.id);
      setActiveExamId(currentEx.id);
      loadExamState(currentEx.id, currentPat.id);
      return;
    }

    ensureBlankActiveExam();
  };

  const ensureBlankActiveExam = () => {
    const data = storageService.getData();
    const currentEx = data.activeExamId
      ? data.exams.find((e) => e.id === data.activeExamId)
      : undefined;
    const currentPat = currentEx
      ? data.patients.find((p) => p.id === currentEx.patientId)
      : undefined;
    const hasSavedReport = currentEx ? Boolean(data.reports[currentEx.id]) : false;

    const isCurrentBlank =
      Boolean(currentEx && currentPat) &&
      !hasSavedReport &&
      currentEx!.status === 'PENDING' &&
      !currentEx!.specialty &&
      !currentEx!.transducer &&
      !currentEx!.capturedImageUrl &&
      !(currentEx!.capturedImageUrls && currentEx!.capturedImageUrls.length > 0) &&
      !currentEx!.manualFindingText?.trim() &&
      !(currentEx!.viewerMeasurements && currentEx!.viewerMeasurements.length > 0) &&
      !currentPat!.name.trim() &&
      !(currentPat!.cpf || '').trim() &&
      !(currentPat!.birthDate || '').trim() &&
      !currentPat!.age;

    if (isCurrentBlank && currentEx && currentPat) {
      setPatients(data.patients);
      setExams(data.exams);
      setActivePatientId(currentPat.id);
      setActiveExamId(currentEx.id);
      loadExamState(currentEx.id, currentPat.id);
      return;
    }

    const now = Date.now();
    const newPatientId = `pat-${now}`;
    const newExamId = `exam-${now}`;

    const newPatient: Patient = {
      id: newPatientId,
      name: '',
      age: 0,
      gender: 'F',
      cpf: '',
      birthDate: '',
    };

    const newExam: UltrasoundExam = {
      id: newExamId,
      patientId: newPatientId,
      specialty: '',
      status: 'PENDING',
      transducer: '',
      manualFindingText: '',
    };

    storageService.savePatient(newPatient);
    storageService.saveExam(newExam);
    storageService.setActiveSelection(newPatientId, newExamId);

    setPatients(storageService.getPatients());
    setExams(storageService.getExams());
    loadExamState(newExamId, newPatientId);
  };

  const loadExamState = (examId: string, patientId?: string | null) => {
    const rawExam = storageService.getExamById(examId);
    if (!rawExam) return;

    const resolvedPatientId = patientId || rawExam.patientId;
    const rawPatient = storageService.getPatientById(resolvedPatientId);

    setActiveExamId(examId);
    setActivePatientId(resolvedPatientId);
    setPatientName(rawPatient?.name || '');
    setPatientCpf(rawPatient?.cpf || '');
    const storedBirthDate = rawPatient?.birthDate || '';
    const displayBirthDate = /^\d{4}-\d{2}-\d{2}$/.test(storedBirthDate)
      ? `${storedBirthDate.slice(8, 10)}/${storedBirthDate.slice(5, 7)}/${storedBirthDate.slice(0, 4)}`
      : storedBirthDate;
    setPatientBirthDate(displayBirthDate);
    setPatientAge(
      rawPatient?.age && rawPatient.age > 0
        ? String(rawPatient.age)
        : displayBirthDate.length === 10
          ? '0'
          : ''
    );
    setPatientGender(rawPatient?.gender || 'F');

    const examImgs = getExamImages(rawExam).slice(0, MAX_EXAM_IMAGES);
    setSpecialty(rawExam.specialty);
    setTransducer(rawExam.transducer);
    setFindingText(rawExam.manualFindingText || '');
    setCapturedImages(examImgs);
    setOriginalCapturedImages(examImgs);
    setActiveImageIndex(0);
    setViewerMeasurements(rawExam.viewerMeasurements || []);
    setActiveCaliperValue(null);
    setInputMode(examImgs.length > 0 ? 'CAMERA_IMAGE' : 'TEXT_FINDING');
    extractRequestIdRef.current += 1;
    photoReadyDraftRef.current = null;
    setIsExtractingImageFields(false);
    setExtractedFieldsNotice(null);
    setJustGeneratedReport(false);
    setAnalysisError(null);

    const report = storageService.getReport(examId);
    setActiveReport(report || null);
    setChatMessages(storageService.getChatHistory(examId));
  };

  const handleToggleDarkMode = () => {
    setIsDarkMode((prev) => {
      const next = !prev;
      if (next) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
      return next;
    });
  };

  const runImageFieldExtraction = (imageDataUrl: string, targetExamId: string) => {
    const reqId = ++extractRequestIdRef.current;
    setIsExtractingImageFields(true);
    setExtractedFieldsNotice(null);
    setExtractedFieldsTone('success');

    void (async () => {
      try {
        const { fields, error } = await aiRadiologyEngine.extractImageFields(imageDataUrl, lang);
        if (reqId !== extractRequestIdRef.current) return;

        if (error || !fields) {
          if (error) {
            setExtractedFieldsTone('warning');
            setExtractedFieldsNotice(error);
          }
          return;
        }

        const latestExam = storageService.getExamById(targetExamId);
        const latestPatient = latestExam
          ? storageService.getPatientById(latestExam.patientId)
          : undefined;
        if (!latestExam || !latestPatient) return;

        const filledCategories: string[] = [];
        let patientChanged = false;
        let examChanged = false;

        const nextPatient: Patient = { ...latestPatient };
        const nextExam: UltrasoundExam = { ...latestExam };

        const wasPatientUntouched =
          !latestPatient.name.trim() &&
          !(latestPatient.cpf || '').trim() &&
          !(latestPatient.birthDate || '').trim() &&
          !latestPatient.age;

        const patientLabel = lang === 'en' ? 'Patient' : 'Paciente';

        if (fields.patientName && !latestPatient.name.trim()) {
          const formattedName = formatExtractedPatientName(fields.patientName);
          if (formattedName) {
            nextPatient.name = formattedName;
            setPatientName(formattedName);
            patientChanged = true;
            filledCategories.push(patientLabel);
          }
        }

        if (fields.patientCpf && !(latestPatient.cpf || '').trim()) {
          nextPatient.cpf = fields.patientCpf;
          setPatientCpf(fields.patientCpf);
          patientChanged = true;
          filledCategories.push('CPF');
        }

        let computedAgeFromDob: number | null = null;
        if (fields.patientBirthDate && !(latestPatient.birthDate || '').trim()) {
          nextPatient.birthDate = fields.patientBirthDate;
          setPatientBirthDate(fields.patientBirthDate);
          patientChanged = true;
          computedAgeFromDob = computeAgeFromDob(fields.patientBirthDate);
          if (!latestPatient.age && computedAgeFromDob !== null) {
            nextPatient.age = computedAgeFromDob;
            setPatientAge(String(computedAgeFromDob));
          }
          if (!filledCategories.includes(patientLabel)) {
            filledCategories.push(
              lang === 'en' ? 'Birth date' : lang === 'es' ? 'Nacimiento' : 'Nascimento'
            );
          }
        }

        if (fields.patientAge && !latestPatient.age && computedAgeFromDob === null) {
          nextPatient.age = fields.patientAge;
          setPatientAge(String(fields.patientAge));
          patientChanged = true;
          if (!filledCategories.includes(patientLabel)) {
            filledCategories.push(
              lang === 'en' ? 'Age' : lang === 'es' ? 'Edad' : 'Idade'
            );
          }
        }

        if (
          fields.patientGender &&
          wasPatientUntouched &&
          fields.patientGender !== latestPatient.gender
        ) {
          nextPatient.gender = fields.patientGender;
          setPatientGender(fields.patientGender);
          patientChanged = true;
          if (!filledCategories.includes(patientLabel)) {
            filledCategories.push(lang === 'en' ? 'Sex' : 'Sexo');
          }
        }

        if (fields.specialty && !latestExam.specialty) {
          nextExam.specialty = fields.specialty;
          setSpecialty(fields.specialty);
          examChanged = true;
          filledCategories.push(
            lang === 'en' ? 'Exam' : lang === 'es' ? 'Examen' : 'Exame'
          );
        }

        if (fields.transducer && !latestExam.transducer) {
          nextExam.transducer = fields.transducer;
          setTransducer(fields.transducer);
          examChanged = true;
          filledCategories.push(
            lang === 'en' ? 'Transducer' : lang === 'es' ? 'Transductor' : 'Transdutor'
          );
        }

        if (fields.measurements && fields.measurements.length > 0) {
          const existing = latestExam.viewerMeasurements || [];
          const existingKeys = new Set(
            existing.map(
              (m) => `${(m.label || '').trim().toLowerCase()}|${m.value.trim().toLowerCase()}`
            )
          );
          const added: ExamMeasurement[] = [];
          const nowTs = Date.now();
          fields.measurements.forEach((m, idx) => {
            const label = m.label?.trim();
            const value = m.value.trim();
            if (!value) return;
            const key = `${(label || '').toLowerCase()}|${value.toLowerCase()}`;
            if (existingKeys.has(key)) return;
            existingKeys.add(key);
            added.push({
              id: `ocr-${nowTs}-${idx}`,
              label: label || undefined,
              value,
              source: 'manual',
            });
          });
          if (added.length > 0) {
            const merged = [...existing, ...added];
            nextExam.viewerMeasurements = merged;
            setViewerMeasurements(merged);
            examChanged = true;
            filledCategories.push(
              lang === 'en'
                ? `${added.length} ${added.length === 1 ? 'measurement' : 'measurements'}`
                : `${added.length} ${added.length === 1 ? 'medida' : 'medidas'}`
            );
          }
        }

        const hadExistingTextBeforeExtract = Boolean(
          (latestExam.manualFindingText || '').trim()
        );

        if (fields.imageFindings) {
          const existingText = (latestExam.manualFindingText || '').trim();
          const newFinding = fields.imageFindings.trim();
          if (newFinding && !existingText) {
            nextExam.manualFindingText = newFinding;
            setFindingText(newFinding);
            examChanged = true;
            filledCategories.push(
              lang === 'en'
                ? 'Image findings'
                : lang === 'es'
                  ? 'Hallazgos de la imagen'
                  : 'Achados da imagem'
            );
          } else if (
            newFinding &&
            existingText &&
            !existingText.toLowerCase().includes(newFinding.toLowerCase())
          ) {
            const combinedText = `${existingText}\n${newFinding}`;
            nextExam.manualFindingText = combinedText;
            setFindingText(combinedText);
            examChanged = true;
            filledCategories.push(
              lang === 'en'
                ? 'Additional image findings'
                : lang === 'es'
                  ? 'Hallazgos adicionales'
                  : 'Achados adicionais da foto'
            );
          }
        }

        if (!hadExistingTextBeforeExtract && fields.reportPatch) {
          photoReadyDraftRef.current = {
            examId: targetExamId,
            imageUrl: imageDataUrl,
            specialty: nextExam.specialty || '',
            findingText: (nextExam.manualFindingText || '').trim(),
            measurementsKey: buildMeasurementsSignature(
              nextExam.viewerMeasurements || []
            ),
            reportPatch: fields.reportPatch,
          };
        } else {
          photoReadyDraftRef.current = null;
        }

        if (patientChanged) {
          storageService.savePatient(nextPatient);
          setPatients(storageService.getPatients());
        }
        if (examChanged) {
          storageService.saveExam(nextExam);
          setExams(storageService.getExams());
        }
        if (patientChanged || examChanged) {
          pushWorkspaceToCloud(200);
        }

        if (filledCategories.length > 0) {
          const list = filledCategories.join(', ');
          setExtractedFieldsTone('success');
          setExtractedFieldsNotice(
            lang === 'en'
              ? `Auto-filled from photo: ${list}. Review before generating the report.`
              : lang === 'es'
                ? `Completado desde la foto: ${list}. Revise antes de generar el informe.`
                : `Preenchido pela foto: ${list}. Confira antes de gerar o laudo.`
          );
        } else {
          const hasAnyExtracted = Boolean(
            fields.patientName ||
              fields.patientCpf ||
              fields.patientBirthDate ||
              fields.patientAge ||
              fields.patientGender ||
              fields.specialty ||
              fields.transducer ||
              fields.imageFindings ||
              (fields.measurements && fields.measurements.length > 0)
          );
          if (!hasAnyExtracted) {
            setExtractedFieldsTone('warning');
            setExtractedFieldsNotice(
              lang === 'en'
                ? 'No legible patient/monitor data found in this photo. You can fill in the fields manually.'
                : lang === 'es'
                  ? 'No se detectaron datos legibles del paciente en esta foto. Puede completar los campos manualmente.'
                  : 'Não encontramos dados legíveis do paciente nessa foto. Você pode preencher os campos manualmente.'
            );
          }
        }
      } finally {
        if (reqId === extractRequestIdRef.current) {
          setIsExtractingImageFields(false);
        }
      }
    })();
  };

  const persistExamImages = (nextImages: string[], targetExamId: string | null) => {
    if (!targetExamId) return;
    const exam = storageService.getExamById(targetExamId);
    if (!exam) return;
    const cleaned = nextImages.filter((u) => typeof u === 'string' && u.length > 0).slice(0, MAX_EXAM_IMAGES);
    const updatedExam: UltrasoundExam = {
      ...exam,
      capturedImageUrl: cleaned[0],
      capturedImageUrls: cleaned.length > 0 ? cleaned : undefined,
    };
    storageService.saveExam(updatedExam);
    setExams(storageService.getExams());
    pushWorkspaceToCloud(200);
  };

  const applyImagesToActiveExam = (incomingUrls: string[]) => {
    const validIncoming = incomingUrls.filter((u) => typeof u === 'string' && u.length > 0);
    if (validIncoming.length === 0) return;

    const targetExamId = activeExamId || exams[0]?.id || null;
    const availableSlots = Math.max(0, MAX_EXAM_IMAGES - capturedImages.length);
    if (availableSlots <= 0) {
      setExtractedFieldsTone('warning');
      setExtractedFieldsNotice(
        lang === 'en'
          ? `Maximum of ${MAX_EXAM_IMAGES} photos per report reached. Remove a photo to add another.`
          : lang === 'es'
            ? `Se alcanzó el máximo de ${MAX_EXAM_IMAGES} fotos por informe. Elimine una para añadir otra.`
            : `Limite de ${MAX_EXAM_IMAGES} fotos por laudo atingido. Remova uma foto para adicionar outra.`
      );
      return;
    }

    const toAppend = validIncoming.slice(0, availableSlots);
    const nextImages = [...capturedImages, ...toAppend];
    const nextOriginals = [...originalCapturedImages, ...toAppend];
    const firstNewIndex = capturedImages.length;

    setCapturedImages(nextImages);
    setOriginalCapturedImages(nextOriginals);
    setActiveImageIndex(firstNewIndex);
    setActiveCaliperValue(null);
    setInputMode('CAMERA_IMAGE');
    setAnalysisError(null);

    persistExamImages(nextImages, targetExamId);
    setActiveTab('diagnostic');

    if (!targetExamId) return;
    // Lê automaticamente apenas na 1ª foto do exame; fotos adicionais são
    // complementares (aparecem no visualizador/PDF) e não disparam nova IA.
    if (firstNewIndex === 0) {
      runImageFieldExtraction(toAppend[0], targetExamId);
    }
  };

  const applyImageToActiveExam = (imageDataUrl: string) => {
    applyImagesToActiveExam([imageDataUrl]);
  };

  const handleRemoveCapturedImage = (indexToRemove: number) => {
    if (indexToRemove < 0 || indexToRemove >= capturedImages.length) return;
    if (indexToRemove === 0) {
      photoReadyDraftRef.current = null;
    }
    const nextImages = capturedImages.filter((_, idx) => idx !== indexToRemove);
    const nextOriginals = originalCapturedImages.filter((_, idx) => idx !== indexToRemove);

    setCapturedImages(nextImages);
    setOriginalCapturedImages(nextOriginals);
    setActiveImageIndex((prev) => {
      if (nextImages.length === 0) return 0;
      if (prev > indexToRemove) return prev - 1;
      return Math.min(prev, nextImages.length - 1);
    });
    setActiveCaliperValue(null);

    const targetExamId = activeExamId || exams[0]?.id || null;
    persistExamImages(nextImages, targetExamId);
  };

  const handleRotateCapturedImage = async () => {
    if (!capturedImage || isRotatingImage) return;
    const currentIndex = Math.min(activeImageIndex, Math.max(0, capturedImages.length - 1));
    setIsRotatingImage(true);
    try {
      const shouldRotateOriginalSeparately =
        Boolean(originalCapturedImage) && originalCapturedImage !== capturedImage;
      const [rotated, rotatedOriginal] = await Promise.all([
        cameraService.rotateImageDataUrl(capturedImage, 90),
        shouldRotateOriginalSeparately && originalCapturedImage
          ? cameraService.rotateImageDataUrl(originalCapturedImage, 90)
          : Promise.resolve(null),
      ]);
      const nextImages = capturedImages.map((img, idx) =>
        idx === currentIndex ? rotated : img
      );
      const nextOriginals = originalCapturedImages.map((img, idx) =>
        idx === currentIndex ? rotatedOriginal || rotated : img
      );
      setCapturedImages(nextImages);
      setOriginalCapturedImages(nextOriginals);
      setActiveCaliperValue(null);
      const targetExamId = activeExamId || exams[0]?.id || null;
      persistExamImages(nextImages, targetExamId);
    } finally {
      setIsRotatingImage(false);
    }
  };

  const handleCropCapturedImage = (croppedDataUrl: string) => {
    if (capturedImages.length === 0) return;
    const currentIndex = Math.min(activeImageIndex, capturedImages.length - 1);
    const nextImages = capturedImages.map((img, idx) =>
      idx === currentIndex ? croppedDataUrl : img
    );
    setCapturedImages(nextImages);
    setActiveCaliperValue(null);
    const targetExamId = activeExamId || exams[0]?.id || null;
    persistExamImages(nextImages, targetExamId);
  };

  const handleViewerMeasurementsChange = (nextMeasurements: ExamMeasurement[]) => {
    setViewerMeasurements(nextMeasurements);
    const targetId = activeExamId || exams[0]?.id;
    const currentEx = targetId ? storageService.getExamById(targetId) : undefined;
    if (!currentEx) return;
    const updatedExam: UltrasoundExam = {
      ...currentEx,
      viewerMeasurements: nextMeasurements,
    };
    storageService.saveExam(updatedExam);
    setExams(storageService.getExams());
    pushWorkspaceToCloud(250);
  };

  const combinedViewerMeasurements: ExamMeasurement[] = [
    ...viewerMeasurements.filter(
      (m) => !(activeCaliperValue && m.id === 'caliper-live')
    ),
    ...(activeCaliperValue
      ? [
          {
            id: 'caliper-live',
            value: activeCaliperValue,
            source: 'caliper' as const,
          },
        ]
      : []),
  ];

  const handleAnalyzeAndGenerateReport = async () => {
    const rawPatient = patients.find((p) => p.id === activePatientId);
    const currentExam = exams.find((e) => e.id === activeExamId);

    if (!rawPatient || !currentExam) {
      setAnalysisError(t.station.invalidSelectionError);
      return;
    }

    const trimmedPatientName = patientName.trim();
    const trimmedCpf = patientCpf.trim();
    const trimmedBirthDate = patientBirthDate.trim();
    const parsedAge = Number(patientAge);
    const sanitizedAge =
      patientAge.trim() !== '' && Number.isFinite(parsedAge) && parsedAge > 0
        ? Math.min(120, Math.round(parsedAge))
        : 0;
    const hasPatientChanges =
      trimmedPatientName !== rawPatient.name ||
      trimmedCpf !== (rawPatient.cpf || '') ||
      trimmedBirthDate !== (rawPatient.birthDate || '') ||
      sanitizedAge !== rawPatient.age ||
      patientGender !== rawPatient.gender;

    const patientForAnalysis: Patient = hasPatientChanges
      ? {
          ...rawPatient,
          name: trimmedPatientName,
          cpf: trimmedCpf,
          birthDate: trimmedBirthDate,
          age: sanitizedAge,
          gender: patientGender,
        }
      : rawPatient;

    if (hasPatientChanges) {
      storageService.savePatient(patientForAnalysis);
      setPatients((prev) =>
        prev.map((p) => (p.id === patientForAnalysis.id ? patientForAnalysis : p))
      );
    }

    setIsAnalyzing(true);
    setJustGeneratedReport(false);
    setAnalysisError(null);

    try {
      const updatedExam: UltrasoundExam = {
        ...currentExam,
        specialty,
        transducer,
        manualFindingText: findingText,
        capturedImageUrl: capturedImages[0] || undefined,
        capturedImageUrls: capturedImages.length > 0 ? capturedImages : undefined,
        viewerMeasurements: combinedViewerMeasurements,
      };
      storageService.saveExam(updatedExam);

      const hasAttachedPhotos = capturedImages.length > 0;
      const readyDraft = photoReadyDraftRef.current;
      const currentMeasSig = buildMeasurementsSignature(combinedViewerMeasurements);
      const canReuseFirstPhotoDraft =
        !activeReport &&
        capturedImages.length >= 1 &&
        Boolean(specialty) &&
        Boolean(readyDraft) &&
        readyDraft!.examId === currentExam.id &&
        readyDraft!.imageUrl === capturedImages[0] &&
        readyDraft!.findingText === findingText.trim() &&
        readyDraft!.measurementsKey === currentMeasSig &&
        (!readyDraft!.specialty || readyDraft!.specialty === specialty);

      let report: StandardizedRadiologyReport;
      if (canReuseFirstPhotoDraft && specialty && readyDraft) {
        // Reaproveita o texto médico estruturado já devolvido na leitura da 1ª foto
        // dentro da máscara padrão, sem gastar uma 2ª requisição de IA mesmo com
        // fotos complementares anexadas.
        const baseTemplate = getNormalReportTemplate(
          specialty,
          transducer,
          lang,
          updatedExam.id
        );
        report = mergePatchIntoNormalTemplate(
          baseTemplate,
          readyDraft.reportPatch,
          combinedViewerMeasurements
        );
        photoReadyDraftRef.current = null;
      } else {
        report = await aiRadiologyEngine.analyzeExam(updatedExam, patientForAnalysis, {
          inputMode: hasAttachedPhotos ? 'CAMERA_IMAGE' : inputMode,
          imageDataUrl: hasAttachedPhotos ? capturedImages[0] : undefined,
          imageDataUrls: hasAttachedPhotos ? [capturedImages[0]] : undefined,
          customFindingText: findingText,
          language: lang,
        });
      }

      if (session) {
        report.radiologistName = session.name;
        report.isStudent = Boolean(session.isStudent);
        report.crm = session.isStudent ? '' : session.crm;
      }

      storageService.saveReport(report);
      setActiveReport(report);
      setJustGeneratedReport(true);
      setExams(storageService.getExams());
      pushWorkspaceToCloud(150);
      setTimeout(() => {
        reportSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    } catch (err: unknown) {
      console.error('Erro na análise diagnóstica com UltrAI Med:', err);
      const message =
        err instanceof Error ? err.message : t.station.genericError;
      setAnalysisError(message);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleNewBlankReport = () => {
    const now = Date.now();
    const newPatientId = `pat-${now}`;
    const newExamId = `exam-${now}`;

    const newPatient: Patient = {
      id: newPatientId,
      name: '',
      age: 0,
      gender: 'F',
      cpf: '',
      birthDate: '',
    };

    const newExam: UltrasoundExam = {
      id: newExamId,
      patientId: newPatientId,
      specialty: '',
      status: 'PENDING',
      transducer: '',
      manualFindingText: '',
    };

    storageService.savePatient(newPatient);
    storageService.saveExam(newExam);
    storageService.setActiveSelection(newPatientId, newExamId);

    setPatients(storageService.getPatients());
    setExams(storageService.getExams());
    setActivePatientId(newPatientId);
    setActiveExamId(newExamId);
    setPatientName('');
    setPatientCpf('');
    setPatientBirthDate('');
    setPatientAge('');
    setPatientGender('F');
    setSpecialty('');
    setTransducer('');
    setCapturedImages([]);
    setOriginalCapturedImages([]);
    setActiveImageIndex(0);
    setViewerMeasurements([]);
    setActiveCaliperValue(null);
    setFindingText('');
    setInputMode('TEXT_FINDING');
    setActiveReport(null);
    extractRequestIdRef.current += 1;
    photoReadyDraftRef.current = null;
    setIsExtractingImageFields(false);
    setExtractedFieldsNotice(null);
    setJustGeneratedReport(false);
    setChatMessages([]);
    setAnalysisError(null);
    setIsChatOpen(false);
    setActiveClinicAppointmentId(null);
    setClinicReleaseNotice(null);
    setActiveTab('diagnostic');
    if (session?.clinicAccessEnabled && effectiveClinicRole !== 'recepcao') {
      setClinicTab('diagnostic');
    }
    pushWorkspaceToCloud(200);
    setTimeout(() => {
      formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleChatMessagesChange = (nextMessages: ChatMessage[]) => {
    setChatMessages(nextMessages);
    if (activeExamId) {
      storageService.saveChatHistory(activeExamId, nextMessages);
      pushWorkspaceToCloud(200);
    }
  };

  const handleClearChat = () => {
    setChatMessages([]);
    if (activeExamId) {
      storageService.clearChatHistory(activeExamId);
      pushWorkspaceToCloud(200);
    }
  };

  const handlePatientNameChange = (nextName: string) => {
    setPatientName(nextName);
    const trimmed = nextName.trim();
    const currentPat = patients.find((p) => p.id === activePatientId) || patients[0];
    if (!currentPat) return;
    const updatedPatient: Patient = {
      ...currentPat,
      name: trimmed,
    };
    storageService.savePatient(updatedPatient);
    setPatients((prev) =>
      prev.map((p) => (p.id === updatedPatient.id ? updatedPatient : p))
    );
    pushWorkspaceToCloud(750);
  };

  const handlePatientAgeChange = (nextAge: string) => {
    setPatientAge(nextAge);
    const parsed = Number(nextAge);
    const sanitizedAge =
      nextAge.trim() !== '' && Number.isFinite(parsed) && parsed > 0
        ? Math.min(120, Math.round(parsed))
        : 0;
    const currentPat = patients.find((p) => p.id === activePatientId) || patients[0];
    if (!currentPat) return;
    const updatedPatient: Patient = {
      ...currentPat,
      age: sanitizedAge,
    };
    storageService.savePatient(updatedPatient);
    setPatients((prev) =>
      prev.map((p) => (p.id === updatedPatient.id ? updatedPatient : p))
    );
    pushWorkspaceToCloud(750);
  };

  const handlePatientCpfChange = (nextCpf: string) => {
    setPatientCpf(nextCpf);
    const currentPat = patients.find((p) => p.id === activePatientId) || patients[0];
    if (!currentPat) return;
    const updatedPatient: Patient = {
      ...currentPat,
      cpf: nextCpf.trim(),
    };
    storageService.savePatient(updatedPatient);
    setPatients((prev) =>
      prev.map((p) => (p.id === updatedPatient.id ? updatedPatient : p))
    );
    pushWorkspaceToCloud(750);
  };

  const handlePatientBirthDateChange = (nextBirthDate: string) => {
    setPatientBirthDate(nextBirthDate);

    let nextAgeValue: number | null = null;
    if (!nextBirthDate) {
      nextAgeValue = 0;
      setPatientAge('');
    } else {
      let y = 0;
      let m = 0;
      let d = 0;
      let hasDateParts = false;

      if (/^\d{2}\/\d{2}\/\d{4}$/.test(nextBirthDate)) {
        [d, m, y] = nextBirthDate.split('/').map(Number);
        hasDateParts = true;
      } else if (/^\d{4}-\d{2}-\d{2}$/.test(nextBirthDate)) {
        [y, m, d] = nextBirthDate.split('-').map(Number);
        hasDateParts = true;
      }

      if (hasDateParts && m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1900) {
        const parsedDate = new Date(y, m - 1, d);
        const today = new Date();
        const isValidCalendarDate =
          parsedDate.getFullYear() === y &&
          parsedDate.getMonth() === m - 1 &&
          parsedDate.getDate() === d &&
          parsedDate <= today;

        if (isValidCalendarDate) {
          let age = today.getFullYear() - y;
          const monthDiff = today.getMonth() + 1 - m;
          if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < d)) {
            age--;
          }
          if (age >= 0 && age <= 120) {
            nextAgeValue = age;
            setPatientAge(String(age));
          }
        }
      }
    }

    const currentPat = patients.find((p) => p.id === activePatientId) || patients[0];
    if (!currentPat) return;
    const updatedPatient: Patient = {
      ...currentPat,
      birthDate: nextBirthDate,
      ...(nextAgeValue !== null ? { age: nextAgeValue } : {}),
    };
    storageService.savePatient(updatedPatient);
    setPatients((prev) =>
      prev.map((p) => (p.id === updatedPatient.id ? updatedPatient : p))
    );
    pushWorkspaceToCloud(750);
  };

  const handlePatientGenderChange = (nextGender: 'M' | 'F' | 'Outro') => {
    setPatientGender(nextGender);
    const currentPat = patients.find((p) => p.id === activePatientId) || patients[0];
    if (!currentPat) return;
    const updatedPatient: Patient = {
      ...currentPat,
      gender: nextGender,
    };
    storageService.savePatient(updatedPatient);
    setPatients((prev) =>
      prev.map((p) => (p.id === updatedPatient.id ? updatedPatient : p))
    );
    pushWorkspaceToCloud(250);
  };

  const handleSpecialtyChange = (nextSpecialty: UltrasoundSpecialty | '') => {
    setSpecialty(nextSpecialty);
    const targetId = activeExamId || exams[0]?.id;
    const currentEx = targetId ? storageService.getExamById(targetId) : undefined;
    if (!currentEx) return;
    const updatedExam: UltrasoundExam = {
      ...currentEx,
      specialty: nextSpecialty,
    };
    storageService.saveExam(updatedExam);
    setExams(storageService.getExams());
    pushWorkspaceToCloud(250);
  };

  const handleTransducerChange = (nextTransducer: TransducerType | '') => {
    setTransducer(nextTransducer);
    const targetId = activeExamId || exams[0]?.id;
    const currentEx = targetId ? storageService.getExamById(targetId) : undefined;
    if (!currentEx) return;
    const updatedExam: UltrasoundExam = {
      ...currentEx,
      transducer: nextTransducer,
    };
    storageService.saveExam(updatedExam);
    setExams(storageService.getExams());
    pushWorkspaceToCloud(250);
  };

  const handleFindingTextChange = (nextText: string) => {
    setFindingText(nextText);
    const targetId = activeExamId || exams[0]?.id;
    const currentEx = targetId ? storageService.getExamById(targetId) : undefined;
    if (!currentEx) return;
    const updatedExam: UltrasoundExam = {
      ...currentEx,
      manualFindingText: nextText,
    };
    storageService.saveExam(updatedExam);
    setExams(storageService.getExams());
    pushWorkspaceToCloud(750);
  };

  const activePatient = patients.find((p) => p.id === activePatientId) || patients[0];
  const activeExam = exams.find((e) => e.id === activeExamId) || exams[0];

  const clinicBranding: ClinicBranding | null =
    hasClinicAccess && clinicProfile
      ? {
          name: clinicProfile.name,
          cnpj: clinicProfile.cnpj,
          address: clinicProfile.address,
          phone: clinicProfile.phone,
          logoDataUrl: clinicProfile.logoDataUrl,
        }
      : null;

  const todayIso = getTodayIsoDate();
  const todayClinicAppointments = clinicAppointments.filter(
    (a) => a.scheduledDate === todayIso && a.status !== 'CANCELADO'
  );
  const clinicWaitingCount = todayClinicAppointments.filter(
    (a) => a.status === 'AGUARDANDO'
  ).length;
  const clinicInExamCount = todayClinicAppointments.filter(
    (a) => a.status === 'EM_EXAME'
  ).length;
  const clinicReportedReadyCount = todayClinicAppointments.filter(
    (a) => a.status === 'LAUDADO'
  ).length;
  const activeClinicAppointment = activeClinicAppointmentId
    ? clinicAppointments.find((a) => a.appointmentId === activeClinicAppointmentId) || null
    : null;

  const clinicChatUnreadCount =
    clinicTab === 'clinic_chat'
      ? 0
      : Math.max(0, clinicMessages.length - seenChatMessageCount);
  const clinicOpenQuotesCount = clinicQuotes.filter(
    (q) =>
      q.status !== 'CONVERTIDO' &&
      q.status !== 'REALIZADO' &&
      q.status !== 'RECUSADO'
  ).length;

  const handleChangeClinicRole = (nextRole: ClinicRole) => {
    if (!isClinicOwner) return;
    setClinicRole(nextRole);
    if (
      nextRole === 'recepcao' &&
      (clinicTab === 'diagnostic' ||
        clinicTab === 'measurements' ||
        clinicTab === 'clinic_settings' ||
        clinicTab === 'clinic_finance')
    ) {
      setClinicTab('clinic_queue');
    } else if (
      nextRole === 'medico' &&
      (clinicTab === 'clinic_settings' || clinicTab === 'clinic_quotes')
    ) {
      setClinicTab('clinic_queue');
    }
  };

  const openNewAppointmentModal = (
    dateIso = getTodayIsoDate(),
    defaultStatus: ClinicAppointmentStatus = 'AGENDADO',
    prefillPatient: PrefillPatientInfo | null = null,
    prefillQuote: ClinicQuote | null = null
  ) => {
    setEditingAppointment(null);
    setPrefillPatientForModal(prefillPatient);
    setPrefillQuoteForModal(prefillQuote);
    setAppointmentModalDefaultDate(dateIso);
    setAppointmentModalDefaultStatus(defaultStatus);
    setIsAppointmentModalOpen(true);
  };

  const handleSaveAppointment = async (
    input: CreateClinicAppointmentInput,
    editingAppointmentId?: string
  ) => {
    if (!session?.clinicAccessEnabled || !activeClinicId || !activeClinicOwnerUid) return;
    if (editingAppointmentId) {
      await clinicService.updateAppointment(activeClinicId, editingAppointmentId, input);
    } else {
      const createdId = await clinicService.createAppointment(
        activeClinicId,
        activeClinicOwnerUid,
        input
      );
      if (prefillQuoteForModal) {
        await clinicService.updateClinicQuote(activeClinicId, prefillQuoteForModal.quoteId, {
          status: 'CONVERTIDO',
          convertedAppointmentId: createdId,
        });
        setPrefillQuoteForModal(null);
      }
    }
  };

  const handleSendClinicMessage = async (input: {
    channel: ClinicChatChannel;
    senderName: string;
    senderRole: ClinicRole;
    text: string;
    priority: 'normal' | 'urgente';
  }) => {
    if (!session?.clinicAccessEnabled || !activeClinicId || !activeClinicOwnerUid) return;
    await clinicService.sendClinicMessage(activeClinicId, activeClinicOwnerUid, input);
  };

  const handleDeleteClinicMessage = async (messageId: string) => {
    if (!session?.clinicAccessEnabled || !activeClinicId) return;
    await clinicService.deleteClinicMessage(activeClinicId, messageId);
  };

  const handleCreateClinicQuote = async (input: CreateClinicQuoteInput) => {
    if (!session?.clinicAccessEnabled || !activeClinicId || !activeClinicOwnerUid) return;
    await clinicService.createClinicQuote(activeClinicId, activeClinicOwnerUid, input);
  };

  const handleUpdateClinicQuoteStatus = async (quoteId: string, status: ClinicQuoteStatus) => {
    if (!session?.clinicAccessEnabled || !activeClinicId) return;
    await clinicService.updateClinicQuote(activeClinicId, quoteId, { status });
  };

  const handleDeleteClinicQuote = async (quoteId: string) => {
    if (!session?.clinicAccessEnabled || !activeClinicId) return;
    await clinicService.deleteClinicQuote(activeClinicId, quoteId);
  };

  const handleConvertQuoteToAppointment = (quote: ClinicQuote) => {
    openNewAppointmentModal(getTodayIsoDate(), 'AGENDADO', null, quote);
  };

  const handleUpdateAppointmentFinance = async (
    appointmentId: string,
    updates: {
      examPrice?: number;
      doctorPayoutAmount?: number;
      payoutStatus?: ClinicPayoutStatus;
    }
  ) => {
    if (!isClinicOwner || !activeClinicId) return;
    await clinicService.updateAppointmentFinance(activeClinicId, appointmentId, updates);
  };

  const handleSettleDoctorPayouts = async (
    items: Array<{
      appointmentId: string;
      examPrice: number;
      doctorPayoutAmount: number;
    }>
  ) => {
    if (!isClinicOwner || !activeClinicId) return;
    await clinicService.settleDoctorPayouts(activeClinicId, items);
  };

  const handleSaveClinicFinanceConfig = async (updates: {
    doctors?: ClinicDoctor[];
    examPrices?: Record<string, number>;
  }) => {
    if (!isClinicOwner || !activeClinicId) return;
    await clinicService.saveClinicFinanceConfig(activeClinicId, updates);
  };

  const handleCreateClinicStaffMember = async (input: CreateClinicStaffInput) => {
    if (!isClinicOwner || !activeClinicId || !activeClinicOwnerUid) {
      throw new Error('Somente o gestor da clínica pode criar acessos da equipe.');
    }
    const planLimits = resolveClinicPlanLimits(clinicProfile);
    const created = await clinicStaffService.createClinicStaffMember(
      activeClinicId,
      activeClinicOwnerUid,
      input,
      planLimits
    );

    if (created.member.role === 'medico' && clinicProfile) {
      const existingDoctors = clinicProfile.doctors || [];
      const cleanCrm = created.member.crm.trim().toUpperCase();
      const cleanName = created.member.name.trim().toLowerCase();
      const alreadyListed = existingDoctors.some(
        (doc) =>
          (cleanCrm !== '' && (doc.crm || '').trim().toUpperCase() === cleanCrm) ||
          (doc.name || '').trim().toLowerCase() === cleanName
      );
      if (!alreadyListed) {
        const newDoctorEntry: ClinicDoctor = {
          id: `doc-${created.member.uid}`,
          name: created.member.name,
          crm: created.member.crm,
          repasseType: 'percent',
          repasseValue: 50,
        };
        await clinicService
          .saveClinicFinanceConfig(activeClinicId, {
            doctors: [...existingDoctors, newDoctorEntry],
          })
          .catch((err) => {
            console.error('Aviso ao sincronizar médico na lista da clínica:', err);
          });
      }
    }

    return created;
  };

  const handleToggleStaffActive = async (memberUid: string, active: boolean) => {
    if (!isClinicOwner) return;
    const targetMember = clinicStaffMembers.find((m) => m.uid === memberUid);
    const planLimits = resolveClinicPlanLimits(clinicProfile);
    await clinicStaffService.setStaffMemberActive(
      memberUid,
      active,
      active && targetMember && activeClinicId && activeClinicOwnerUid
        ? {
            clinicId: activeClinicId,
            ownerUid: activeClinicOwnerUid,
            role: targetMember.role,
            planLimits,
          }
        : undefined
    );
  };

  const handleChangeClinicPlan = async (tier: ClinicPlanTier) => {
    if (!isClinicOwner || !activeClinicId) return;
    await clinicService.saveClinicPlanConfig(activeClinicId, tier);
  };

  const handleSendStaffPasswordReset = async (email: string) => {
    if (!isClinicOwner) return;
    await clinicStaffService.sendStaffPasswordReset(email);
  };

  const handleRemoveClinicStaffMember = async (memberUid: string) => {
    if (!isClinicOwner) return;
    await clinicStaffService.removeClinicStaffMember(memberUid);
  };

  const handleClinicCheckIn = async (apt: ClinicAppointment) => {
    if (!session?.clinicAccessEnabled || !activeClinicId) return;
    await clinicService.transitionAppointmentStatus(activeClinicId, apt.appointmentId, 'AGUARDANDO');
  };

  const handleStartClinicExam = async (apt: ClinicAppointment) => {
    if (!session?.clinicAccessEnabled || !activeClinicId) return;
    const clinicId = activeClinicId;

    const existingExam = apt.examId ? storageService.getExamById(apt.examId) : undefined;
    let targetExamId = existingExam?.id || '';

    if (existingExam) {
      storageService.setActiveSelection(existingExam.patientId, existingExam.id);
      loadExamState(existingExam.id, existingExam.patientId);
    } else {
      const now = Date.now();
      const newPatientId = `pat-${now}`;
      const newExamId = `exam-${now}`;
      targetExamId = newExamId;

      const resolvedTransducer =
        apt.transducer || getDefaultTransducerForSpecialty(apt.specialty);

      const newPatient: Patient = {
        id: newPatientId,
        name: apt.patientName,
        age: apt.patientAge || 0,
        gender: apt.patientGender || 'F',
        cpf: apt.patientCpf || '',
        birthDate: apt.patientBirthDate || '',
      };

      const newExam: UltrasoundExam = {
        id: newExamId,
        patientId: newPatientId,
        specialty: apt.specialty || '',
        status: 'PENDING',
        transducer: resolvedTransducer,
        manualFindingText: '',
      };

      storageService.savePatient(newPatient);
      storageService.saveExam(newExam);
      storageService.setActiveSelection(newPatientId, newExamId);

      setPatients(storageService.getPatients());
      setExams(storageService.getExams());
      loadExamState(newExamId, newPatientId);
      pushWorkspaceToCloud(150);
    }

    if (apt.status === 'AGENDADO' || apt.status === 'AGUARDANDO') {
      await clinicService.transitionAppointmentStatus(
        clinicId,
        apt.appointmentId,
        'EM_EXAME',
        { examId: targetExamId }
      );
    } else if (targetExamId && targetExamId !== apt.examId) {
      await clinicService.updateAppointment(clinicId, apt.appointmentId, {
        examId: targetExamId,
      });
    }

    setActiveClinicAppointmentId(apt.appointmentId);
    setClinicReleaseNotice(null);
    setActiveTab('diagnostic');
    setClinicTab('diagnostic');
    setTimeout(() => {
      formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleFinalizeAndReleaseToReception = async () => {
    if (
      !session?.clinicAccessEnabled ||
      !activeClinicId ||
      !activeClinicAppointment ||
      !activeReport ||
      !activeExam ||
      isFinalizingClinicReport
    ) {
      return;
    }
    const clinicId = activeClinicId;
    setIsFinalizingClinicReport(true);
    try {
      const reportToRelease: StandardizedRadiologyReport = {
        ...activeReport,
        radiologistName:
          activeClinicAppointment.doctorName || activeReport.radiologistName || session.name,
        crm: activeClinicAppointment.doctorCrm || activeReport.crm || session.crm,
        isStudent: Boolean(session.isStudent),
      };
      await clinicService.finalizeAppointmentReport(
        clinicId,
        activeClinicAppointment.appointmentId,
        reportToRelease,
        activeExam.id
      );

      // Se a pasta local da clínica estiver conectada, salva automaticamente o PDF completo (com fotos) e o backup do índice
      if (localFolderStatus === 'ready') {
        try {
          const patientForPdf: Patient = {
            id: activePatient?.id || activeClinicAppointment.appointmentId,
            name: activeClinicAppointment.patientName,
            age: activeClinicAppointment.patientAge || activePatient?.age || 0,
            gender: activeClinicAppointment.patientGender || activePatient?.gender || 'F',
            cpf: activeClinicAppointment.patientCpf || activePatient?.cpf || '',
            birthDate: activeClinicAppointment.patientBirthDate || activePatient?.birthDate || '',
          };
          const { blob, fileName } = await PdfReportService.buildReportPdfBlob({
            report: reportToRelease,
            patient: patientForPdf,
            physicianName: reportToRelease.radiologistName || session.name,
            physicianCRM: reportToRelease.crm || '',
            isStudent: Boolean(reportToRelease.isStudent),
            imageDataUrl: capturedImages[0],
            imageDataUrls: capturedImages,
            lang,
            clinicBranding,
          });
          const saved = await localClinicArchiveService.savePdfToClinicFolder({
            blob,
            fileName,
            scheduledDate: activeClinicAppointment.scheduledDate,
          });
          await clinicService.saveAppointmentLocalArchive(
            clinicId,
            activeClinicAppointment.appointmentId,
            {
              localPdfRelativePath: saved.relativePath,
              localPdfFileName: saved.fileName,
            }
          );
          const updatedAppointmentsSnapshot = clinicAppointments.map((item) =>
            item.appointmentId === activeClinicAppointment.appointmentId
              ? {
                  ...item,
                  status: 'LAUDADO' as const,
                  reportSnapshot: reportToRelease,
                  localPdfRelativePath: saved.relativePath,
                  localPdfFileName: saved.fileName,
                }
              : item
          );
          void localClinicArchiveService
            .saveIndexBackupToClinicFolder(clinicProfile, updatedAppointmentsSnapshot)
            .catch(() => undefined);
          setClinicReleaseNotice(
            `Laudo de ${activeClinicAppointment.patientName} liberado para a recepção e salvo na pasta local (${saved.relativePath})!`
          );
        } catch (localErr) {
          console.error('Erro ao salvar automaticamente na pasta local da clínica:', localErr);
          setClinicReleaseNotice(
            `Laudo de ${activeClinicAppointment.patientName} liberado para a recepção! (Você pode salvar o PDF na pasta pelo Histórico.)`
          );
        }
      } else {
        setClinicReleaseNotice(
          `Laudo de ${activeClinicAppointment.patientName} liberado para a recepção!`
        );
      }
    } finally {
      setIsFinalizingClinicReport(false);
    }
  };

  const handleClinicMarkDelivered = async (apt: ClinicAppointment) => {
    if (!session?.clinicAccessEnabled || !activeClinicId) return;
    await clinicService.transitionAppointmentStatus(activeClinicId, apt.appointmentId, 'ENTREGUE');
  };

  const handleClinicReopenToWaiting = async (apt: ClinicAppointment) => {
    if (!session?.clinicAccessEnabled || !activeClinicId) return;
    await clinicService.transitionAppointmentStatus(activeClinicId, apt.appointmentId, 'AGUARDANDO');
  };

  const handleClinicCancelAppointment = async (apt: ClinicAppointment) => {
    if (!session?.clinicAccessEnabled || !activeClinicId) return;
    await clinicService.transitionAppointmentStatus(activeClinicId, apt.appointmentId, 'CANCELADO');
  };

  const handleClinicDeleteAppointment = async (apt: ClinicAppointment) => {
    if (!session?.clinicAccessEnabled || !activeClinicId) return;
    await clinicService.deleteAppointment(activeClinicId, apt.appointmentId);
    if (activeClinicAppointmentId === apt.appointmentId) {
      setActiveClinicAppointmentId(null);
    }
  };

  const handleDownloadClinicAppointmentPdf = async (apt: ClinicAppointment) => {
    if (!apt.reportSnapshot || !session) return;
    const linkedExam = apt.examId ? storageService.getExamById(apt.examId) : undefined;
    const imageUrls = linkedExam ? getExamImages(linkedExam) : [];

    const patientForPdf: Patient = {
      id: linkedExam?.patientId || apt.appointmentId,
      name: apt.patientName,
      age: apt.patientAge || 0,
      gender: apt.patientGender || 'F',
      cpf: apt.patientCpf || '',
      birthDate: apt.patientBirthDate || '',
    };

    const physicianName =
      apt.doctorName || apt.reportSnapshot.radiologistName || session.name;
    const physicianCRM =
      apt.doctorCrm || apt.reportSnapshot.crm || session.crm || '';

    await PdfReportService.exportReportToPdf({
      report: apt.reportSnapshot,
      patient: patientForPdf,
      physicianName,
      physicianCRM,
      isStudent: Boolean(apt.reportSnapshot.isStudent),
      imageDataUrl: imageUrls[0],
      imageDataUrls: imageUrls,
      lang,
      clinicBranding,
    });
  };

  const handleSaveClinicProfile = async (updates: {
    name: string;
    cnpj: string;
    address: string;
    phone: string;
    logoDataUrl: string;
    rooms: string[];
    doctors: ClinicDoctor[];
  }) => {
    if (!isClinicOwner || !activeClinicId) return;
    await clinicService.saveClinicProfile(activeClinicId, updates);
  };

  const handleSaveClinicLogo = async (nextLogoDataUrl: string) => {
    if (!isClinicOwner || !activeClinicId || !activeClinicOwnerUid) return;
    const baseProfile =
      clinicProfile ||
      (await clinicService.ensureClinicProfile(
        activeClinicOwnerUid,
        session?.name || '',
        session?.crm || ''
      ));
    await clinicService.saveClinicProfile(activeClinicId, {
      name: baseProfile.name,
      cnpj: baseProfile.cnpj,
      address: baseProfile.address,
      phone: baseProfile.phone,
      logoDataUrl: nextLogoDataUrl,
      rooms: baseProfile.rooms,
      doctors: baseProfile.doctors,
    });
  };

  const handleRefreshLocalFiles = async () => {
    setIsLoadingLocalFiles(true);
    try {
      const files = await localClinicArchiveService.listSavedPdfsInFolder();
      setLocalFiles(files);
    } catch (err) {
      setLocalArchiveNotice({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Não foi possível ler os arquivos da pasta local da clínica.',
      });
    } finally {
      setIsLoadingLocalFiles(false);
    }
  };

  const handleSelectLocalFolder = async () => {
    if (!session?.clinicAccessEnabled || isBusyFolderAction) return;
    setIsBusyFolderAction(true);
    setLocalArchiveNotice(null);
    try {
      const state = await localClinicArchiveService.selectClinicFolder();
      setLocalFolderStatus(state.status);
      setLocalFolderName(state.folderName);
      if (state.folderName && isClinicOwner && activeClinicId) {
        void clinicService.saveClinicLocalFolderName(activeClinicId, state.folderName);
      }
      if (state.status === 'ready') {
        setLocalArchiveNotice({
          type: 'success',
          message: `Pasta local "${state.folderName}" vinculada! Os próximos laudos finalizados serão gravados automaticamente em Ano / Mês nessa pasta.`,
        });
        await handleRefreshLocalFiles();
      }
    } catch (err) {
      setLocalArchiveNotice({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Não foi possível vincular a pasta local da clínica.',
      });
    } finally {
      setIsBusyFolderAction(false);
    }
  };

  const handleReauthorizeLocalFolder = async () => {
    if (!session?.clinicAccessEnabled || isBusyFolderAction) return;
    setIsBusyFolderAction(true);
    setLocalArchiveNotice(null);
    try {
      const state = await localClinicArchiveService.reauthorizeSavedFolder();
      setLocalFolderStatus(state.status);
      setLocalFolderName(state.folderName);
      if (state.status === 'ready') {
        setLocalArchiveNotice({
          type: 'success',
          message: `Pasta "${state.folderName}" autorizada novamente para esta sessão.`,
        });
        await handleRefreshLocalFiles();
      }
    } catch (err) {
      setLocalArchiveNotice({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Não foi possível reautorizar a pasta local.',
      });
    } finally {
      setIsBusyFolderAction(false);
    }
  };

  const handleDisconnectLocalFolder = async () => {
    const state = await localClinicArchiveService.disconnectFolder();
    setLocalFolderStatus(state.status);
    setLocalFolderName(state.folderName);
    setLocalFiles([]);
    setLocalArchiveNotice({
      type: 'info',
      message: 'Pasta local desvinculada deste navegador. Os arquivos já salvos permanecem na sua pasta.',
    });
  };

  const handleSaveIndexBackupToFolder = async () => {
    if (!session?.clinicAccessEnabled || isBusyFolderAction) return;
    setIsBusyFolderAction(true);
    setLocalArchiveNotice(null);
    try {
      const fileName = await localClinicArchiveService.saveIndexBackupToClinicFolder(
        clinicProfile,
        clinicAppointments
      );
      setLocalArchiveNotice({
        type: 'success',
        message: `Backup do índice de prontuários salvo em "${localFolderName}/${fileName}" (${clinicAppointments.length} registro(s)).`,
      });
    } catch (err) {
      setLocalArchiveNotice({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Não foi possível gravar o arquivo de backup na pasta local.',
      });
    } finally {
      setIsBusyFolderAction(false);
    }
  };

  const handleSaveAppointmentToLocalFolder = async (apt: ClinicAppointment) => {
    if (!session?.clinicAccessEnabled || !apt.reportSnapshot) return;
    if (localFolderStatus !== 'ready') {
      if (localFolderStatus === 'needs_permission') {
        await handleReauthorizeLocalFolder();
      } else {
        await handleSelectLocalFolder();
      }
    }

    if (!activeClinicId) return;
    const clinicId = activeClinicId;
    setArchivingAppointmentId(apt.appointmentId);
    setLocalArchiveNotice(null);

    try {
      const linkedExam = apt.examId ? storageService.getExamById(apt.examId) : undefined;
      const imageUrls = linkedExam ? getExamImages(linkedExam) : [];
      const patientForPdf: Patient = {
        id: linkedExam?.patientId || apt.appointmentId,
        name: apt.patientName,
        age: apt.patientAge || 0,
        gender: apt.patientGender || 'F',
        cpf: apt.patientCpf || '',
        birthDate: apt.patientBirthDate || '',
      };

      const physicianName =
        apt.doctorName || apt.reportSnapshot.radiologistName || session.name;
      const physicianCRM = apt.doctorCrm || apt.reportSnapshot.crm || session.crm || '';

      const { blob, fileName } = await PdfReportService.buildReportPdfBlob({
        report: apt.reportSnapshot,
        patient: patientForPdf,
        physicianName,
        physicianCRM,
        isStudent: Boolean(apt.reportSnapshot.isStudent),
        imageDataUrl: imageUrls[0],
        imageDataUrls: imageUrls,
        lang,
        clinicBranding,
      });

      const saved = await localClinicArchiveService.savePdfToClinicFolder({
        blob,
        fileName,
        scheduledDate: apt.scheduledDate,
      });

      await clinicService.saveAppointmentLocalArchive(clinicId, apt.appointmentId, {
        localPdfRelativePath: saved.relativePath,
        localPdfFileName: saved.fileName,
      });

      void localClinicArchiveService
        .saveIndexBackupToClinicFolder(clinicProfile, clinicAppointments)
        .catch(() => undefined);

      setLocalArchiveNotice({
        type: 'success',
        message: `PDF salvo na pasta local em "${saved.relativePath}".`,
      });
      await handleRefreshLocalFiles();
    } catch (err) {
      setLocalArchiveNotice({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Erro ao gravar o PDF na pasta local da clínica.',
      });
    } finally {
      setArchivingAppointmentId(null);
    }
  };

  const handleOpenSavedPdfFromFolder = async (apt: ClinicAppointment) => {
    if (!apt.localPdfRelativePath) {
      await handleDownloadClinicAppointmentPdf(apt);
      return;
    }
    try {
      const ok = await localClinicArchiveService.downloadSavedPdfFromFolder(
        apt.localPdfRelativePath,
        apt.localPdfFileName
      );
      if (!ok) {
        setLocalArchiveNotice({
          type: 'info',
          message:
            'O PDF original não foi encontrado nessa pasta local (pode estar em outro computador). Gerando nova via em PDF a partir do prontuário...',
        });
        await handleDownloadClinicAppointmentPdf(apt);
      }
    } catch (err) {
      setLocalArchiveNotice({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Não foi possível abrir o PDF salvo na pasta local.',
      });
    }
  };

  const handleDownloadLocalFile = async (file: LocalArchivedPdf) => {
    try {
      const ok = await localClinicArchiveService.downloadSavedPdfFromFolder(
        file.relativePath,
        file.fileName
      );
      if (!ok) {
        setLocalArchiveNotice({
          type: 'error',
          message: `Arquivo "${file.fileName}" não encontrado na pasta local.`,
        });
      }
    } catch (err) {
      setLocalArchiveNotice({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Falha ao abrir arquivo da pasta local.',
      });
    }
  };

  const handleDeleteLocalFile = async (file: LocalArchivedPdf) => {
    if (!session?.clinicAccessEnabled) return;
    try {
      await localClinicArchiveService.deleteSavedPdfFromFolder(file.relativePath);
      setLocalFiles((prev) => prev.filter((f) => f.relativePath !== file.relativePath));

      const linkedApt = clinicAppointments.find(
        (a) => a.localPdfRelativePath === file.relativePath
      );
      if (linkedApt && activeClinicId) {
        await clinicService.clearAppointmentLocalArchive(activeClinicId, linkedApt.appointmentId);
      }

      setLocalArchiveNotice({
        type: 'info',
        message: `Arquivo "${file.fileName}" removido da pasta local.`,
      });
    } catch (err) {
      setLocalArchiveNotice({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Não foi possível excluir o arquivo da pasta local.',
      });
    }
  };

  const handleLogout = () => {
    workspaceSyncService.cancelPendingPush();
    void authService.logout();
    setSession(null);
    setExpiredStartupAccount(null);
    setPendingVerifyEmail(null);
    setNeedsProfileCompletion(null);
    setShowPaywallUpgrade(false);
    setPaymentNotice(null);
    setLoginNotice(null);
    setIsChatOpen(false);
    setActiveTab('diagnostic');
    setClinicProfile(null);
    setClinicAppointments([]);
    setClinicMessages([]);
    setClinicQuotes([]);
    setClinicStaffMembers([]);
    setActiveClinicAppointmentId(null);
    setClinicReleaseNotice(null);
    setLocalArchiveNotice(null);
    setLocalFiles([]);
    setPrefillPatientForModal(null);
    setIsMobileQueueOpen(false);
    setIsLogoModalOpen(false);
    setIsAppointmentModalOpen(false);
    ensureBlankActiveExam();
  };

  if (isRestoringSession) {
    return (
      <div className="min-h-dvh w-full bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <BrandLoader size="lg" />
      </div>
    );
  }

  if (!session || showPaywallUpgrade) {
    const authInitialMode: AuthViewMode =
      showPaywallUpgrade || expiredStartupAccount
        ? 'payment'
        : pendingVerifyEmail
          ? 'verify_email'
          : needsProfileCompletion
            ? 'complete_profile'
            : 'login';

    return (
      <>
        <AuthAndPaywallScreen
          isDarkMode={isDarkMode}
          onToggleDarkMode={handleToggleDarkMode}
          initialMode={authInitialMode}
          existingSession={session}
          initialExpiredAccount={expiredStartupAccount}
          initialVerifyEmail={pendingVerifyEmail}
          initialDefaultName={needsProfileCompletion?.defaultName}
          initialPaymentNotice={paymentNotice}
          initialLoginNotice={loginNotice}
          onLogout={handleLogout}
          onCancelUpgrade={() => setShowPaywallUpgrade(false)}
          onAuthenticated={(nextSession) => {
            const wasLoggedOut = !session;
            setSession(nextSession);
            setExpiredStartupAccount(null);
            setPendingVerifyEmail(null);
            setNeedsProfileCompletion(null);
            setPaymentNotice(null);
            setLoginNotice(null);
            setShowPaywallUpgrade(false);
            if (wasLoggedOut) {
              ensureBlankActiveExam();
            }
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (session.mustChangePassword) {
    return (
      <>
        <FirstLoginPasswordChangeScreen
          session={session}
          onCompleted={(updatedSession) => {
            setSession(updatedSession);
          }}
          onLogout={handleLogout}
        />
        <OfflineIndicator />
      </>
    );
  }

  const effectiveView: ClinicViewTab = hasClinicAccess
    ? clinicTab
    : activeTab === 'measurements'
      ? 'measurements'
      : 'diagnostic';

  const isReportStationActive = effectiveView === 'diagnostic';

  const renderReportStation = () =>
    activePatient &&
    activeExam && (
      <div ref={formTopRef} className="max-w-4xl mx-auto space-y-6 scroll-mt-20">
        {/* Linked Clinic Appointment Context Bar (paollalira@outlook.com only) */}
        {hasClinicAccess && activeClinicAppointment && (
          <div className="rounded-xl border border-teal-200 dark:border-teal-800/80 bg-teal-50/80 dark:bg-teal-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-teal-900 dark:text-cyan-300">
                <span className="uppercase tracking-wider">Atendimento da Fila</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {activeClinicAppointment.scheduledTime}
                </span>
                {activeClinicAppointment.room && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{activeClinicAppointment.room}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{CLINIC_STATUS_META[activeClinicAppointment.status].label}</span>
              </div>
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {activeClinicAppointment.patientName}
              </p>
              {clinicReleaseNotice && (
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1 pt-0.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{clinicReleaseNotice}</span>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setClinicTab('clinic_queue')}
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Voltar à Fila</span>
              </button>

              <button
                type="button"
                disabled={!activeReport || isFinalizingClinicReport}
                onClick={() => void handleFinalizeAndReleaseToReception()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white text-xs font-semibold shadow-xs disabled:opacity-45 disabled:pointer-events-none"
                title={
                  activeReport
                    ? 'Salva o laudo na fila para a recepção baixar e entregar o PDF'
                    : 'Gere o laudo abaixo para liberar para a recepção'
                }
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {isFinalizingClinicReport
                    ? 'Liberando...'
                    : activeClinicAppointment.status === 'LAUDADO'
                      ? 'Atualizar Laudo na Recepção'
                      : 'Finalizar e Liberar para Recepção'}
                </span>
              </button>
            </div>
          </div>
        )}

        <FindingInputArea
          inputMode={inputMode}
          onChangeInputMode={setInputMode}
          patientName={patientName}
          onChangePatientName={handlePatientNameChange}
          patientCpf={patientCpf}
          onChangePatientCpf={handlePatientCpfChange}
          patientBirthDate={patientBirthDate}
          onChangePatientBirthDate={handlePatientBirthDateChange}
          patientAge={patientAge}
          onChangePatientAge={handlePatientAgeChange}
          patientGender={patientGender}
          onChangePatientGender={handlePatientGenderChange}
          specialty={specialty}
          onChangeSpecialty={handleSpecialtyChange}
          transducer={transducer}
          onChangeTransducer={handleTransducerChange}
          textFinding={findingText}
          onChangeTextFinding={handleFindingTextChange}
          hasCapturedImage={capturedImages.length > 0}
          capturedImages={capturedImages}
          activeImageIndex={activeImageIndex}
          maxImages={MAX_EXAM_IMAGES}
          onSelectImageIndex={(idx) => {
            setActiveImageIndex(idx);
            setActiveCaliperValue(null);
          }}
          onRemoveImage={handleRemoveCapturedImage}
          imageViewer={
            capturedImage ? (
              <UltrasoundViewer
                imageUrl={capturedImage}
                originalImageUrl={originalCapturedImage}
                examTitle={`USG ${specialty ? t.specialties[specialty] : lang === 'pt' ? 'Geral' : 'General'} — ${activePatient.name || (lang === 'en' ? 'Patient' : 'Paciente')}${capturedImages.length > 1 ? ` (${lang === 'en' ? 'Photo' : 'Foto'} ${activeImageIndex + 1}/${capturedImages.length})` : ''}`}
                measurements={viewerMeasurements}
                onMeasurementsChange={handleViewerMeasurementsChange}
                onActiveCaliperChange={setActiveCaliperValue}
                onRotateImage={handleRotateCapturedImage}
                onCropImage={handleCropCapturedImage}
                isRotating={isRotatingImage}
              />
            ) : undefined
          }
          onOpenLiveCamera={() => setIsCameraOpen(true)}
          onUploadImage={applyImageToActiveExam}
          onUploadImages={applyImagesToActiveExam}
          onAnalyze={handleAnalyzeAndGenerateReport}
          isAnalyzing={isAnalyzing}
          isExtractingImageFields={isExtractingImageFields}
          extractedFieldsNotice={extractedFieldsNotice}
          extractedFieldsTone={extractedFieldsTone}
          onDismissExtractedNotice={() => setExtractedFieldsNotice(null)}
          hasExistingReport={!!activeReport}
          viewerMeasurementsCount={combinedViewerMeasurements.length}
          onOpenChat={() => setIsChatOpen(true)}
        />

        {analysisError && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold block">{t.station.analysisErrorTitle}</span>
              <span>{analysisError}</span>
            </div>
          </div>
        )}

        <div ref={reportSectionRef} className="scroll-mt-20 space-y-4">
          {isAnalyzing && (
            <div className="bg-teal-50/90 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/70 rounded-xl p-6 text-center space-y-2.5 shadow-sm">
              <div className="flex justify-center">
                <BrandLoader size="md" />
              </div>
              <h3 className="text-sm font-bold text-teal-900 dark:text-cyan-200">
                {t.station.generatingNewTitle}
              </h3>
              <p className="text-xs text-teal-700 dark:text-cyan-300/80 max-w-md mx-auto">
                {activeReport
                  ? t.station.generatingReplaceDesc
                  : t.station.generatingInitialDesc}
              </p>
            </div>
          )}

          {activeReport ? (
            <div
              className={
                isAnalyzing
                  ? 'opacity-35 pointer-events-none select-none transition-opacity'
                  : 'transition-opacity'
              }
            >
              <StructuredReportView
                report={activeReport}
                patient={activePatient}
                session={session}
                imageDataUrl={capturedImage}
                imageDataUrls={capturedImages}
                justGenerated={justGeneratedReport && !isAnalyzing}
                clinicBranding={clinicBranding}
                onUpdateReport={(updated) => {
                  storageService.saveReport(updated);
                  setActiveReport(updated);
                  pushWorkspaceToCloud(400);
                }}
              />
            </div>
          ) : (
            !isAnalyzing && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
                <Activity className="w-8 h-8 text-teal-700 dark:text-cyan-400 mx-auto" />
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                  {t.station.awaitingTitle}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  {t.station.awaitingDesc}
                </p>
              </div>
            )
          )}
        </div>
      </div>
    );

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans">
      {/* Top Navigation Bar */}
      <TopNavBar
        activeTab={effectiveView === 'measurements' ? 'measurements' : 'diagnostic'}
        onSelectTab={(tab) => {
          if (tab === 'backup') {
            setIsBackupModalOpen(true);
          } else {
            setActiveTab(tab);
            if (hasClinicAccess) {
              setClinicTab(tab);
            }
          }
        }}
        isDarkMode={isDarkMode}
        onToggleDarkMode={handleToggleDarkMode}
        onNewExam={handleNewBlankReport}
        session={session}
        onOpenSubscription={() => setShowPaywallUpgrade(true)}
        onLogout={handleLogout}
        isClinicDesktop={hasClinicAccess}
        clinicName={clinicProfile?.name}
        mobileClinicQueueCount={
          hasClinicAccess ? clinicWaitingCount + clinicInExamCount : undefined
        }
        onOpenMobileClinicQueue={
          hasClinicAccess ? () => setIsMobileQueueOpen(true) : undefined
        }
      />

      {/* Body Layout: Desktop Clinic Sidebar (strictly paollalira@outlook.com) OR standard full-width workspace */}
      {hasClinicAccess ? (
        <div className="flex-1 flex min-w-0">
          <ClinicSidebar
            clinicProfile={clinicProfile}
            activeTab={clinicTab}
            onSelectTab={(nextTab) => {
              setClinicTab(nextTab);
              if (nextTab === 'diagnostic' || nextTab === 'measurements') {
                setActiveTab(nextTab);
              }
            }}
            onOpenBackup={() => setIsBackupModalOpen(true)}
            onNewExam={handleNewBlankReport}
            onQuickNewAppointment={() => openNewAppointmentModal(getTodayIsoDate(), 'AGUARDANDO')}
            onEditLogo={() => {
              if (isClinicOwner) setIsLogoModalOpen(true);
            }}
            activeRole={effectiveClinicRole}
            onChangeRole={handleChangeClinicRole}
            canSwitchRole={isClinicOwner}
            canEditLogo={isClinicOwner}
            staffDisplayName={session.name}
            waitingCount={clinicWaitingCount}
            inExamCount={clinicInExamCount}
            reportedReadyCount={clinicReportedReadyCount}
            chatUnreadCount={clinicChatUnreadCount}
            openQuotesCount={clinicOpenQuotesCount}
          />

          <div className="flex-1 min-w-0 flex flex-col">
            <main className="flex-1 w-full max-w-6xl mx-auto p-3.5 sm:p-6 pb-6 pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))]">
              {clinicTab === 'clinic_queue' ? (
                <ClinicQueueView
                  clinicProfile={clinicProfile}
                  appointments={clinicAppointments}
                  activeRole={effectiveClinicRole}
                  isLoading={isLoadingClinic}
                  activeClinicAppointmentId={activeClinicAppointmentId}
                  onNewWalkIn={() => openNewAppointmentModal(getTodayIsoDate(), 'AGUARDANDO')}
                  onEditAppointment={(apt) => {
                    setEditingAppointment(apt);
                    setIsAppointmentModalOpen(true);
                  }}
                  onCheckIn={handleClinicCheckIn}
                  onStartExam={handleStartClinicExam}
                  onMarkDelivered={handleClinicMarkDelivered}
                  onReopenToWaiting={handleClinicReopenToWaiting}
                  onDownloadReportPdf={handleDownloadClinicAppointmentPdf}
                  onDeleteAppointment={handleClinicDeleteAppointment}
                />
              ) : clinicTab === 'clinic_schedule' ? (
                <ClinicScheduleView
                  clinicProfile={clinicProfile}
                  appointments={clinicAppointments}
                  activeRole={effectiveClinicRole}
                  onNewAppointmentForDate={(dateIso) =>
                    openNewAppointmentModal(dateIso, 'AGENDADO')
                  }
                  onEditAppointment={(apt) => {
                    setEditingAppointment(apt);
                    setIsAppointmentModalOpen(true);
                  }}
                  onCheckIn={handleClinicCheckIn}
                  onStartExam={handleStartClinicExam}
                  onCancelAppointment={handleClinicCancelAppointment}
                  onDownloadReportPdf={handleDownloadClinicAppointmentPdf}
                />
              ) : clinicTab === 'clinic_quotes' &&
                (isClinicOwner || effectiveClinicRole === 'recepcao') ? (
                <ClinicQuotesView
                  clinicProfile={clinicProfile}
                  quotes={clinicQuotes}
                  appointments={clinicAppointments}
                  activeRole={effectiveClinicRole}
                  onCreateQuote={handleCreateClinicQuote}
                  onUpdateQuoteStatus={handleUpdateClinicQuoteStatus}
                  onDeleteQuote={handleDeleteClinicQuote}
                  onConvertQuoteToAppointment={handleConvertQuoteToAppointment}
                />
              ) : clinicTab === 'clinic_history' ? (
                <ClinicHistoryView
                  clinicProfile={clinicProfile}
                  appointments={clinicAppointments}
                  roleView={effectiveClinicRole}
                  localFolderStatus={localFolderStatus}
                  localFolderName={localFolderName}
                  isBusyFolderAction={isBusyFolderAction}
                  localFiles={localFiles}
                  isLoadingLocalFiles={isLoadingLocalFiles}
                  archivingAppointmentId={archivingAppointmentId}
                  archiveNotice={localArchiveNotice}
                  onDismissNotice={() => setLocalArchiveNotice(null)}
                  onSelectLocalFolder={() => void handleSelectLocalFolder()}
                  onReauthorizeLocalFolder={() => void handleReauthorizeLocalFolder()}
                  onDisconnectLocalFolder={() => void handleDisconnectLocalFolder()}
                  onRefreshLocalFiles={() => void handleRefreshLocalFiles()}
                  onSaveIndexBackupToFolder={() => void handleSaveIndexBackupToFolder()}
                  onSaveAppointmentToLocalFolder={handleSaveAppointmentToLocalFolder}
                  onOpenSavedPdfFromFolder={handleOpenSavedPdfFromFolder}
                  onDownloadAppointmentPdf={handleDownloadClinicAppointmentPdf}
                  onDownloadLocalFile={handleDownloadLocalFile}
                  onDeleteLocalFile={handleDeleteLocalFile}
                  onNewExamForPatient={(patient) =>
                    openNewAppointmentModal(getTodayIsoDate(), 'AGUARDANDO', patient)
                  }
                />
              ) : clinicTab === 'clinic_chat' ? (
                <ClinicChatView
                  clinicProfile={clinicProfile}
                  messages={clinicMessages}
                  activeRole={effectiveClinicRole}
                  defaultSenderName={
                    session.name ||
                    (effectiveClinicRole === 'recepcao'
                      ? 'Recepção'
                      : effectiveClinicRole === 'medico'
                        ? 'Médico'
                        : 'Gestor')
                  }
                  onSendMessage={handleSendClinicMessage}
                  onDeleteMessage={handleDeleteClinicMessage}
                />
              ) : clinicTab === 'clinic_finance' &&
                (isClinicOwner || effectiveClinicRole === 'medico') ? (
                <ClinicFinanceView
                  clinicProfile={clinicProfile}
                  appointments={clinicAppointments}
                  activeRole={effectiveClinicRole}
                  lockedDoctorName={
                    !isClinicOwner && effectiveClinicRole === 'medico' ? session.name : undefined
                  }
                  lockedDoctorCrm={
                    !isClinicOwner && effectiveClinicRole === 'medico' ? session.crm : undefined
                  }
                  onUpdateAppointmentFinance={handleUpdateAppointmentFinance}
                  onSettleDoctorPayouts={handleSettleDoctorPayouts}
                  onSaveFinanceConfig={handleSaveClinicFinanceConfig}
                />
              ) : clinicTab === 'clinic_settings' && isClinicOwner ? (
                <ClinicSettingsView
                  clinicProfile={clinicProfile}
                  staffMembers={clinicStaffMembers}
                  onCreateStaffMember={handleCreateClinicStaffMember}
                  onToggleStaffActive={handleToggleStaffActive}
                  onSendStaffPasswordReset={handleSendStaffPasswordReset}
                  onRemoveStaffMember={handleRemoveClinicStaffMember}
                  onOpenLogoEditor={() => setIsLogoModalOpen(true)}
                  localFolderStatus={localFolderStatus}
                  localFolderName={localFolderName}
                  isBusyFolderAction={isBusyFolderAction}
                  onSelectLocalFolder={() => void handleSelectLocalFolder()}
                  onReauthorizeLocalFolder={() => void handleReauthorizeLocalFolder()}
                  onDisconnectLocalFolder={() => void handleDisconnectLocalFolder()}
                  onSaveIndexBackupToFolder={() => void handleSaveIndexBackupToFolder()}
                  onSaveProfile={handleSaveClinicProfile}
                  onChangeClinicPlan={isClinicOwner ? handleChangeClinicPlan : undefined}
                />
              ) : clinicTab === 'measurements' && effectiveClinicRole !== 'recepcao' ? (
                <MeasurementsReferenceView />
              ) : effectiveClinicRole !== 'recepcao' ? (
                renderReportStation()
              ) : (
                <ClinicQueueView
                  clinicProfile={clinicProfile}
                  appointments={clinicAppointments}
                  activeRole={effectiveClinicRole}
                  isLoading={isLoadingClinic}
                  activeClinicAppointmentId={activeClinicAppointmentId}
                  onNewWalkIn={() => openNewAppointmentModal(getTodayIsoDate(), 'AGUARDANDO')}
                  onEditAppointment={(apt) => {
                    setEditingAppointment(apt);
                    setIsAppointmentModalOpen(true);
                  }}
                  onCheckIn={handleClinicCheckIn}
                  onStartExam={handleStartClinicExam}
                  onMarkDelivered={handleClinicMarkDelivered}
                  onReopenToWaiting={handleClinicReopenToWaiting}
                  onDownloadReportPdf={handleDownloadClinicAppointmentPdf}
                  onDeleteAppointment={handleClinicDeleteAppointment}
                />
              )}
            </main>
            <SupportFooter variant="app" />
          </div>
        </div>
      ) : (
        <>
          <main className="flex-1 max-w-7xl w-full mx-auto p-3.5 sm:p-6 pb-6 pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))]">
            {activeTab === 'measurements' ? (
              <MeasurementsReferenceView />
            ) : (
              renderReportStation()
            )}
          </main>
          <SupportFooter variant="app" />
        </>
      )}

      {/* Botão flutuante para abrir o Chatbot quando fechado (apenas na Estação de Laudo) */}
      {isReportStationActive && !isChatOpen && (
        <button
          onClick={() => setIsChatOpen(true)}
          className="no-print fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom))] right-[calc(1rem+env(safe-area-inset-right))] sm:right-5 z-40 px-4 py-3 rounded-full bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white shadow-xl flex items-center gap-2 text-xs font-semibold transition-transform hover:scale-[1.02] active:scale-[0.98]"
          aria-label={t.chat.title}
        >
          <MessageSquare className="w-4 h-4 text-cyan-300" />
          <span>{t.chat.fabLabel}</span>
        </button>
      )}

      {/* Chatbot Radiológico Multi-Turno (Gemini) */}
      <RadiologyChatbot
        isOpen={isChatOpen}
        onClose={() => setIsChatOpen(false)}
        patient={activePatient}
        exam={activeExam}
        report={activeReport}
        imageDataUrl={capturedImage}
        messages={chatMessages}
        onMessagesChange={handleChatMessagesChange}
        onClearHistory={handleClearChat}
      />

      {/* Modal da Câmera do Smartphone */}
      <CameraModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onCapture={applyImageToActiveExam}
      />

      {/* Modal de Exportação Clínica e Dados Locais */}
      <DataManagementModal
        isOpen={isBackupModalOpen}
        onClose={() => setIsBackupModalOpen(false)}
        onDataChanged={restoreActiveExamFromStorage}
        patients={patients}
        exams={exams}
        activePatient={activePatient}
        activeExam={activeExam}
        activeReport={activeReport}
        activeImageDataUrl={capturedImage}
        activeImageDataUrls={capturedImages}
        session={session}
        clinicBranding={clinicBranding}
      />

      {/* Modais exclusivos do UltrAI Med Clínica (paollalira@outlook.com) */}
      {hasClinicAccess && (
        <>
          <ClinicAppointmentModal
            isOpen={isAppointmentModalOpen}
            onClose={() => {
              setIsAppointmentModalOpen(false);
              setEditingAppointment(null);
              setPrefillPatientForModal(null);
              setPrefillQuoteForModal(null);
            }}
            clinicProfile={clinicProfile}
            defaultDate={appointmentModalDefaultDate}
            defaultStatus={appointmentModalDefaultStatus}
            editingAppointment={editingAppointment}
            prefillPatient={prefillPatientForModal}
            prefillQuote={prefillQuoteForModal}
            onSubmit={handleSaveAppointment}
          />
          <MobileClinicQueueDrawer
            isOpen={isMobileQueueOpen}
            onClose={() => setIsMobileQueueOpen(false)}
            clinicName={clinicProfile?.name}
            appointments={clinicAppointments}
            activeClinicAppointmentId={activeClinicAppointmentId}
            onSelectAppointment={handleStartClinicExam}
            onQuickAdd={() => openNewAppointmentModal(getTodayIsoDate(), 'AGUARDANDO')}
          />
          {isClinicOwner && (
            <ClinicLogoModal
              isOpen={isLogoModalOpen}
              onClose={() => setIsLogoModalOpen(false)}
              clinicName={clinicProfile?.name || 'UltrAI Med Clínica'}
              currentLogoDataUrl={clinicProfile?.logoDataUrl || ''}
              onSaveLogo={handleSaveClinicLogo}
            />
          )}
        </>
      )}

      <OfflineIndicator />
    </div>
  );
}
