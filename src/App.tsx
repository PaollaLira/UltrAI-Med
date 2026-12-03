import { useState, useEffect, useRef } from 'react';
import { storageService } from './services/storageService';
import { aiRadiologyEngine } from './services/aiRadiologyEngine';
import { cameraService } from './services/cameraService';
import { Patient } from './types/patient';
import { UltrasoundExam, UltrasoundSpecialty, TransducerType, ExamMeasurement } from './types/ultrasound';
import { StandardizedRadiologyReport } from './types/report';
import { ChatMessage } from './types/chat';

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
import { authService } from './services/authService';
import {
  flushPendingInstallEvents,
  trackInstallEvent,
} from './services/installTrackingService';
import { AuthSession, ExpiredAccountPreview } from './types/auth';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { BrandLoader } from './components/common/BrandLoader';
import { SupportFooter } from './components/common/SupportFooter';

import { Activity, MessageSquare, AlertCircle } from 'lucide-react';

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

  // Estado da Estação de Laudo
  const [inputMode, setInputMode] = useState<'CAMERA_IMAGE' | 'TEXT_FINDING'>('TEXT_FINDING');
  const [patientName, setPatientName] = useState<string>('');
  const [patientCpf, setPatientCpf] = useState<string>('');
  const [patientBirthDate, setPatientBirthDate] = useState<string>('');
  const [patientAge, setPatientAge] = useState<string>('');
  const [patientGender, setPatientGender] = useState<'M' | 'F' | 'Outro'>('F');
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [originalCapturedImage, setOriginalCapturedImage] = useState<string | null>(null);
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
  const formTopRef = useRef<HTMLDivElement>(null);
  const reportSectionRef = useRef<HTMLDivElement>(null);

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

  // Carregamento inicial do Storage local e assinatura em tempo real do Firebase Auth
  useEffect(() => {
    refreshData();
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
        const shouldRefreshData = !hadActiveSession;
        hadActiveSession = true;
        setSession(authState.session);
        setExpiredStartupAccount(null);
        setPendingVerifyEmail(null);
        setNeedsProfileCompletion(null);
        setPaymentNotice(null);
        setLoginNotice(null);
        if (shouldRefreshData) {
          refreshData();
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

  const refreshData = () => {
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

    setSpecialty(rawExam.specialty);
    setTransducer(rawExam.transducer);
    setFindingText(rawExam.manualFindingText || '');
    setCapturedImage(rawExam.capturedImageUrl || null);
    setOriginalCapturedImage(rawExam.capturedImageUrl || null);
    setViewerMeasurements(rawExam.viewerMeasurements || []);
    setActiveCaliperValue(null);
    setInputMode(rawExam.capturedImageUrl ? 'CAMERA_IMAGE' : 'TEXT_FINDING');
    extractRequestIdRef.current += 1;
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

        if (fields.imageFindings && !(latestExam.manualFindingText || '').trim()) {
          nextExam.manualFindingText = fields.imageFindings;
          setFindingText(fields.imageFindings);
          examChanged = true;
          filledCategories.push(
            lang === 'en'
              ? 'Image findings'
              : lang === 'es'
                ? 'Hallazgos de la imagen'
                : 'Achados da imagem'
          );
        }

        if (patientChanged) {
          storageService.savePatient(nextPatient);
          setPatients(storageService.getPatients());
        }
        if (examChanged) {
          storageService.saveExam(nextExam);
          setExams(storageService.getExams());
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

  const applyImageToActiveExam = (imageDataUrl: string) => {
    setCapturedImage(imageDataUrl);
    setOriginalCapturedImage(imageDataUrl);
    setActiveCaliperValue(null);
    setInputMode('CAMERA_IMAGE');
    setAnalysisError(null);

    const targetExamId = activeExamId || exams[0]?.id || null;
    if (targetExamId) {
      const exam = storageService.getExamById(targetExamId);
      if (exam) {
        exam.capturedImageUrl = imageDataUrl;
        storageService.saveExam(exam);
        setExams(storageService.getExams());
      }
    }
    setActiveTab('diagnostic');

    if (!targetExamId) return;
    runImageFieldExtraction(imageDataUrl, targetExamId);
  };

  const handleRotateCapturedImage = async () => {
    if (!capturedImage || isRotatingImage) return;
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
      setCapturedImage(rotated);
      setOriginalCapturedImage(rotatedOriginal || rotated);
      setActiveCaliperValue(null);
      const targetExamId = activeExamId || exams[0]?.id || null;
      if (targetExamId) {
        const exam = storageService.getExamById(targetExamId);
        if (exam) {
          exam.capturedImageUrl = rotated;
          storageService.saveExam(exam);
          setExams(storageService.getExams());
        }
      }
    } finally {
      setIsRotatingImage(false);
    }
  };

  const handleCropCapturedImage = (croppedDataUrl: string) => {
    setCapturedImage(croppedDataUrl);
    setActiveCaliperValue(null);
    const targetExamId = activeExamId || exams[0]?.id || null;
    if (targetExamId) {
      const exam = storageService.getExamById(targetExamId);
      if (exam) {
        exam.capturedImageUrl = croppedDataUrl;
        storageService.saveExam(exam);
        setExams(storageService.getExams());
      }
    }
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
        capturedImageUrl: capturedImage || undefined,
        viewerMeasurements: combinedViewerMeasurements,
      };
      storageService.saveExam(updatedExam);

      const report = await aiRadiologyEngine.analyzeExam(updatedExam, patientForAnalysis, {
        inputMode,
        imageDataUrl: inputMode === 'CAMERA_IMAGE' ? capturedImage || undefined : undefined,
        customFindingText: findingText,
        language: lang,
      });

      if (session) {
        report.radiologistName = session.name;
        report.isStudent = Boolean(session.isStudent);
        report.crm = session.isStudent ? '' : session.crm;
      }

      storageService.saveReport(report);
      setActiveReport(report);
      setJustGeneratedReport(true);
      setExams(storageService.getExams());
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
    setCapturedImage(null);
    setOriginalCapturedImage(null);
    setViewerMeasurements([]);
    setActiveCaliperValue(null);
    setFindingText('');
    setInputMode('TEXT_FINDING');
    setActiveReport(null);
    extractRequestIdRef.current += 1;
    setIsExtractingImageFields(false);
    setExtractedFieldsNotice(null);
    setJustGeneratedReport(false);
    setChatMessages([]);
    setAnalysisError(null);
    setIsChatOpen(false);
    setActiveTab('diagnostic');
    setTimeout(() => {
      formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleChatMessagesChange = (nextMessages: ChatMessage[]) => {
    setChatMessages(nextMessages);
    if (activeExamId) {
      storageService.saveChatHistory(activeExamId, nextMessages);
    }
  };

  const handleClearChat = () => {
    setChatMessages([]);
    if (activeExamId) {
      storageService.clearChatHistory(activeExamId);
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
  };

  const activePatient = patients.find((p) => p.id === activePatientId) || patients[0];
  const activeExam = exams.find((e) => e.id === activeExamId) || exams[0];

  const handleLogout = () => {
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
              refreshData();
            }
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans">
      {/* Top Navigation Bar */}
      <TopNavBar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab === 'backup') {
            setIsBackupModalOpen(true);
          } else {
            setActiveTab(tab);
          }
        }}
        isDarkMode={isDarkMode}
        onToggleDarkMode={handleToggleDarkMode}
        onNewExam={handleNewBlankReport}
        session={session}
        onOpenSubscription={() => setShowPaywallUpgrade(true)}
        onLogout={handleLogout}
      />

      {/* Main View Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-3.5 sm:p-6 pb-6 pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))]">
        {activeTab === 'measurements' ? (
          <MeasurementsReferenceView />
        ) : (
          activePatient &&
          activeExam && (
            <div ref={formTopRef} className="max-w-4xl mx-auto space-y-6 scroll-mt-20">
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
                hasCapturedImage={!!capturedImage}
                imageViewer={
                  capturedImage ? (
                    <UltrasoundViewer
                      imageUrl={capturedImage}
                      originalImageUrl={originalCapturedImage}
                      examTitle={`USG ${specialty ? t.specialties[specialty] : lang === 'pt' ? 'Geral' : 'General'} — ${activePatient.name || (lang === 'en' ? 'Patient' : 'Paciente')}`}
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
                    <div className={isAnalyzing ? 'opacity-35 pointer-events-none select-none transition-opacity' : 'transition-opacity'}>
                      <StructuredReportView
                        report={activeReport}
                        patient={activePatient}
                        session={session}
                        imageDataUrl={capturedImage}
                        justGenerated={justGeneratedReport && !isAnalyzing}
                        onUpdateReport={(updated) => {
                          storageService.saveReport(updated);
                          setActiveReport(updated);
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
          )
        )}
      </main>

      <SupportFooter variant="app" />

      {/* Botão flutuante para abrir o Chatbot quando fechado (apenas na aba de Laudo) */}
      {activeTab === 'diagnostic' && !isChatOpen && (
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
        onDataChanged={refreshData}
        patients={patients}
        exams={exams}
        activePatient={activePatient}
        activeExam={activeExam}
        activeReport={activeReport}
        activeImageDataUrl={capturedImage}
        session={session}
      />
      <OfflineIndicator />
    </div>
  );
}
