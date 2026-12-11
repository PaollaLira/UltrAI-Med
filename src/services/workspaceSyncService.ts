import {
  Timestamp,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { OperationType, auth, db, handleFirestoreError } from '../lib/firebase';
import { DeviceSlot } from '../types/auth';
import { Patient } from '../types/patient';
import { UltrasoundExam, getExamImages, MAX_EXAM_IMAGES } from '../types/ultrasound';
import { StandardizedRadiologyReport } from '../types/report';
import { ChatMessage } from '../types/chat';
import { StorageData } from './storageService';

const SYNC_TTL_MS = 24 * 60 * 60 * 1000; // Strict 24-hour cloud retention
const MAX_SYNC_ITEMS = 30; // Enforced in firestore.rules (size() <= 30)
const MAX_CLOUD_IMAGE_CHARS = 240_000; // Max per single photo
const MAX_CLOUD_TOTAL_IMAGES_CHARS = 380_000; // Combined budget across all active exam photos
const MAX_CLOUD_DOC_JSON_BYTES = 850_000; // Safety ceiling below Firestore's 1,048,576 byte limit

interface RemoteSyncWorkspaceDoc {
  uid: string;
  patients: Patient[];
  exams: UltrasoundExam[];
  reports: Record<string, StandardizedRadiologyReport>;
  chatHistories: Record<string, ChatMessage[]>;
  activePatientId: string;
  activeExamId: string;
  updatedByDevice: DeviceSlot;
  updatedBySessionId: string;
  clientRevision: number;
  updatedAt?: Timestamp;
  expiresAt?: Timestamp;
}

export interface RemoteSyncMeta {
  updatedByDevice: DeviceSlot;
  updatedBySessionId: string;
  clientRevision: number;
  expiresAtMs: number;
}

function extractTimestampFromEntityId(id: string): number | null {
  const match = id.match(/^(?:exam|pat)-(\d{12,15})$/);
  if (!match) return null;
  const ms = Number(match[1]);
  return Number.isFinite(ms) ? ms : null;
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    if (value instanceof Timestamp || value instanceof Date) {
      return value;
    }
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

function buildWorkspaceFingerprint(data: StorageData): string {
  const activeExam = data.activeExamId
    ? data.exams.find((e) => e.id === data.activeExamId)
    : data.exams[0];
  const activePatient = activeExam
    ? data.patients.find((p) => p.id === activeExam.patientId)
    : data.patients[0];
  const activeReport = activeExam ? data.reports?.[activeExam.id] : undefined;
  const activeChat = activeExam ? data.chatHistories?.[activeExam.id] : undefined;
  const activeImages = getExamImages(activeExam).slice(0, MAX_EXAM_IMAGES);
  const imgSig = activeImages
    .map((img) => `${img.length}:${img.slice(0, 20)}:${img.slice(-20)}`)
    .join('|');

  return JSON.stringify({
    ap: data.activePatientId || '',
    ae: data.activeExamId || '',
    pc: data.patients.length,
    ec: data.exams.length,
    rc: Object.keys(data.reports || {}).length,
    pat: activePatient
      ? [
          activePatient.id,
          activePatient.name,
          activePatient.cpf || '',
          activePatient.birthDate || '',
          activePatient.age,
          activePatient.gender,
        ]
      : null,
    ex: activeExam
      ? [
          activeExam.id,
          activeExam.specialty,
          activeExam.transducer,
          activeExam.status,
          activeExam.manualFindingText || '',
          activeExam.viewerMeasurements || [],
          imgSig,
        ]
      : null,
    rep: activeReport
      ? [
          activeReport.examId,
          activeReport.createdAt,
          activeReport.technique,
          activeReport.findings,
          activeReport.diagnosticImpression,
        ]
      : null,
    chat: activeChat
      ? [
          activeChat.length,
          activeChat[activeChat.length - 1]?.id || '',
          activeChat[activeChat.length - 1]?.text?.length || 0,
        ]
      : null,
  });
}

class WorkspaceSyncService {
  private pushTimer: ReturnType<typeof setTimeout> | null = null;
  private isPushing = false;
  private queuedPush: {
    uid: string;
    deviceSlot: DeviceSlot;
    sessionId: string;
    data: StorageData;
  } | null = null;

  private lastAppliedRevision = 0;
  private lastPushedFingerprint = '';
  private lastRemoteFingerprint = '';
  private compressedImageCache = new Map<string, string>();
  private hasInitialSnapshot = false;

  private getWorkspaceDocRef(uid: string) {
    return doc(db, 'users', uid, 'sync_state', 'workspace');
  }

  private getImageCacheKey(dataUrl: string, maxChars: number): string {
    return `${maxChars}:${dataUrl.length}:${dataUrl.slice(0, 32)}:${dataUrl.slice(-32)}`;
  }

  private async compressImageForCloud(
    dataUrl: string,
    maxChars = MAX_CLOUD_IMAGE_CHARS
  ): Promise<string | undefined> {
    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      return undefined;
    }

    const cacheKey = this.getImageCacheKey(dataUrl, maxChars);
    const cached = this.compressedImageCache.get(cacheKey);
    if (cached) return cached;

    if (dataUrl.length <= maxChars) {
      this.rememberCompressedImage(cacheKey, dataUrl);
      return dataUrl;
    }

    if (typeof window === 'undefined' || typeof Image === 'undefined') {
      return undefined;
    }

    const encodeAt = (
      img: HTMLImageElement,
      maxDimension: number,
      quality: number
    ): string | null => {
      const scale = Math.min(1, maxDimension / Math.max(img.width, img.height, 1));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      try {
        return canvas.toDataURL('image/jpeg', quality);
      } catch {
        return null;
      }
    };

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode failed'));
        el.src = dataUrl;
      });

      const passes: Array<[number, number]> = [
        [960, 0.72],
        [800, 0.6],
        [640, 0.5],
        [512, 0.45],
        [440, 0.4],
        [360, 0.36],
      ];

      for (const [maxDim, quality] of passes) {
        const encoded = encodeAt(img, maxDim, quality);
        if (encoded && encoded.length <= maxChars) {
          this.rememberCompressedImage(cacheKey, encoded);
          return encoded;
        }
      }

      const smallest = encodeAt(img, 300, 0.34);
      if (smallest && smallest.length <= maxChars) {
        this.rememberCompressedImage(cacheKey, smallest);
        return smallest;
      }
    } catch {
      // Fallback gracefully without image if browser cannot re-encode
    }

    return undefined;
  }

  private rememberCompressedImage(key: string, value: string): void {
    if (this.compressedImageCache.size > 12) {
      const firstKey = this.compressedImageCache.keys().next().value;
      if (firstKey) this.compressedImageCache.delete(firstKey);
    }
    this.compressedImageCache.set(key, value);
  }

  private async prepareCloudPayload(
    uid: string,
    deviceSlot: DeviceSlot,
    sessionId: string,
    raw: StorageData
  ): Promise<Record<string, unknown>> {
    const now = Date.now();
    const cutoff = now - SYNC_TTL_MS;
    const activeExamId = raw.activeExamId || raw.exams[0]?.id || '';

    // Filter exams to active exam + exams created in the last 24h (capped at MAX_SYNC_ITEMS)
    const eligibleExams = raw.exams.filter((exam) => {
      if (exam.id === activeExamId) return true;
      const examTs = extractTimestampFromEntityId(exam.id);
      if (examTs !== null) {
        return examTs >= cutoff;
      }
      const repTs = raw.reports?.[exam.id]?.createdAt
        ? new Date(raw.reports[exam.id].createdAt).getTime()
        : NaN;
      if (Number.isFinite(repTs)) {
        return repTs >= cutoff;
      }
      return false;
    });

    // Guarantee active exam is always first/included within the 30-item cap
    const sortedExams: UltrasoundExam[] = [];
    const activeExamObj = eligibleExams.find((e) => e.id === activeExamId);
    if (activeExamObj) sortedExams.push(activeExamObj);
    for (const exam of eligibleExams) {
      if (exam.id === activeExamId) continue;
      if (sortedExams.length >= MAX_SYNC_ITEMS) break;
      sortedExams.push(exam);
    }

    // Compress images ONLY for the active exam; drop heavy base64 images from older exams
    const syncedExams: UltrasoundExam[] = [];
    for (const exam of sortedExams) {
      const rawImgs = getExamImages(exam).slice(0, MAX_EXAM_IMAGES);
      const { capturedImageUrl: _dropSingle, capturedImageUrls: _dropList, ...cleanBaseExam } = exam;

      if (exam.id === activeExamId && rawImgs.length > 0) {
        const perPhotoBudget = Math.min(
          MAX_CLOUD_IMAGE_CHARS,
          Math.floor(MAX_CLOUD_TOTAL_IMAGES_CHARS / rawImgs.length)
        );
        const compressedImgs: string[] = [];
        for (const rawImg of rawImgs) {
          const compact = await this.compressImageForCloud(rawImg, perPhotoBudget);
          if (compact) {
            compressedImgs.push(compact);
          }
        }
        if (compressedImgs.length > 0) {
          syncedExams.push({
            ...cleanBaseExam,
            capturedImageUrl: compressedImgs[0],
            capturedImageUrls: compressedImgs,
          });
        } else {
          syncedExams.push(cleanBaseExam);
        }
      } else {
        syncedExams.push(cleanBaseExam);
      }
    }

    const keptExamIds = new Set(syncedExams.map((e) => e.id));
    const referencedPatientIds = new Set(syncedExams.map((e) => e.patientId));
    const activePatientId =
      raw.activePatientId || activeExamObj?.patientId || raw.patients[0]?.id || '';
    if (activePatientId) referencedPatientIds.add(activePatientId);

    const syncedPatients: Patient[] = [];
    const activePatientObj = raw.patients.find((p) => p.id === activePatientId);
    if (activePatientObj) syncedPatients.push({ ...activePatientObj });
    for (const patient of raw.patients) {
      if (patient.id === activePatientId) continue;
      if (!referencedPatientIds.has(patient.id)) continue;
      if (syncedPatients.length >= MAX_SYNC_ITEMS) break;
      syncedPatients.push({ ...patient });
    }

    const syncedReports: Record<string, StandardizedRadiologyReport> = {};
    for (const [examId, report] of Object.entries(raw.reports || {})) {
      if (keptExamIds.has(examId) && report) {
        syncedReports[examId] = { ...report };
      }
    }

    const syncedChatHistories: Record<string, ChatMessage[]> = {};
    for (const [examId, messages] of Object.entries(raw.chatHistories || {})) {
      if (keptExamIds.has(examId) && Array.isArray(messages) && messages.length > 0) {
        // Keep the most recent 40 turns per exam and drop raw base64 previews to stay well under 1 MiB
        syncedChatHistories[examId] = messages.slice(-40).map((m) => {
          const { imagePreview: _droppedPreview, ...rest } = m;
          return rest;
        });
      }
    }

    const revision = Math.max(Date.now(), this.lastAppliedRevision + 1);
    this.lastAppliedRevision = revision;

    const basePayload = stripUndefinedDeep({
      uid,
      patients: syncedPatients,
      exams: syncedExams,
      reports: syncedReports,
      chatHistories: syncedChatHistories,
      activePatientId: activePatientId.slice(0, 128),
      activeExamId: activeExamId.slice(0, 128),
      updatedByDevice: deviceSlot,
      updatedBySessionId: sessionId,
      clientRevision: revision,
    });

    // Final Firestore 1 MiB document size guard: if oversized, drop older non-active exams/reports
    const estimatedBytes = JSON.stringify(basePayload).length;
    if (estimatedBytes > MAX_CLOUD_DOC_JSON_BYTES && activeExamObj) {
      const activeOnlyExam = syncedExams.find((e) => e.id === activeExamId);
      const activeOnlyPatient = syncedPatients.find((p) => p.id === activePatientId);
      basePayload.exams = activeOnlyExam ? [activeOnlyExam] : syncedExams.slice(0, 1);
      basePayload.patients = activeOnlyPatient ? [activeOnlyPatient] : syncedPatients.slice(0, 1);
      basePayload.reports = syncedReports[activeExamId]
        ? { [activeExamId]: syncedReports[activeExamId] }
        : {};
      basePayload.chatHistories = syncedChatHistories[activeExamId]
        ? { [activeExamId]: syncedChatHistories[activeExamId] }
        : {};
    }

    return {
      ...basePayload,
      updatedAt: serverTimestamp(),
      expiresAt: Timestamp.fromMillis(now + SYNC_TTL_MS),
    };
  }

  public subscribeWorkspaceSync(params: {
    uid: string;
    localSessionId: string;
    onRemoteWorkspace: (data: StorageData, meta: RemoteSyncMeta, isInitial: boolean) => void;
    onInitialEmpty?: () => void;
    onError?: (error: unknown) => void;
  }): () => void {
    let disposed = false;
    let initialHandled = false;
    this.hasInitialSnapshot = false;
    this.lastAppliedRevision = 0;
    this.lastRemoteFingerprint = '';
    this.lastPushedFingerprint = '';

    const path = `users/${params.uid}/sync_state/workspace`;
    const workspaceRef = this.getWorkspaceDocRef(params.uid);

    const unsubscribe = onSnapshot(
      workspaceRef,
      (snapshot) => {
        if (disposed || snapshot.metadata.hasPendingWrites) return;

        const isInitial = !initialHandled;
        initialHandled = true;
        this.hasInitialSnapshot = true;

        if (!snapshot.exists()) {
          if (isInitial) {
            params.onInitialEmpty?.();
          }
          return;
        }

        const remote = snapshot.data() as Partial<RemoteSyncWorkspaceDoc>;
        const expiresAtMs =
          remote.expiresAt instanceof Timestamp ? remote.expiresAt.toMillis() : 0;

        // Enforce strict 24h auto-expiration on client read (auto-purge expired doc)
        if (expiresAtMs > 0 && expiresAtMs <= Date.now()) {
          void deleteDoc(workspaceRef).catch(() => undefined);
          if (isInitial) {
            params.onInitialEmpty?.();
          }
          return;
        }

        const remoteRevision = typeof remote.clientRevision === 'number' ? remote.clientRevision : 0;
        const remoteSessionId =
          typeof remote.updatedBySessionId === 'string' ? remote.updatedBySessionId : '';

        if (!isInitial && remoteSessionId === params.localSessionId) {
          if (remoteRevision > this.lastAppliedRevision) {
            this.lastAppliedRevision = remoteRevision;
          }
          return;
        }

        if (!isInitial && remoteRevision > 0 && remoteRevision <= this.lastAppliedRevision) {
          return;
        }

        if (remoteRevision > this.lastAppliedRevision) {
          this.lastAppliedRevision = remoteRevision;
        }

        const normalizedData: StorageData = {
          patients: Array.isArray(remote.patients) ? remote.patients : [],
          exams: Array.isArray(remote.exams) ? remote.exams : [],
          reports: remote.reports && typeof remote.reports === 'object' ? remote.reports : {},
          chatHistories:
            remote.chatHistories && typeof remote.chatHistories === 'object'
              ? remote.chatHistories
              : {},
          activePatientId:
            typeof remote.activePatientId === 'string' && remote.activePatientId
              ? remote.activePatientId
              : null,
          activeExamId:
            typeof remote.activeExamId === 'string' && remote.activeExamId
              ? remote.activeExamId
              : null,
        };

        if (normalizedData.exams.length === 0 || normalizedData.patients.length === 0) {
          if (isInitial) {
            params.onInitialEmpty?.();
          }
          return;
        }

        const fp = buildWorkspaceFingerprint(normalizedData);
        this.lastRemoteFingerprint = fp;
        this.lastPushedFingerprint = fp;

        params.onRemoteWorkspace(
          normalizedData,
          {
            updatedByDevice: remote.updatedByDevice === 'mobile' ? 'mobile' : 'desktop',
            updatedBySessionId: remoteSessionId,
            clientRevision: remoteRevision,
            expiresAtMs: expiresAtMs || Date.now() + SYNC_TTL_MS,
          },
          isInitial
        );
      },
      (error) => {
        if (disposed) return;
        this.hasInitialSnapshot = true;
        try {
          handleFirestoreError(error, OperationType.GET, path);
        } catch (formatted) {
          params.onError?.(formatted);
        }
      }
    );

    return () => {
      disposed = true;
      this.cancelPendingPush();
      unsubscribe();
    };
  }

  public schedulePush(params: {
    uid: string;
    deviceSlot: DeviceSlot;
    sessionId: string | null;
    data: StorageData;
    debounceMs?: number;
    allowBeforeInitialSnapshot?: boolean;
  }): void {
    const {
      uid,
      deviceSlot,
      sessionId,
      data,
      debounceMs = 800,
      allowBeforeInitialSnapshot = false,
    } = params;

    if (!sessionId || !/^[a-zA-Z0-9_-]{16,64}$/.test(sessionId)) return;
    if (!auth.currentUser || auth.currentUser.uid !== uid) return;
    if (!this.hasInitialSnapshot && !allowBeforeInitialSnapshot) return;

    const fp = buildWorkspaceFingerprint(data);
    if (fp === this.lastPushedFingerprint || fp === this.lastRemoteFingerprint) {
      return;
    }

    this.queuedPush = { uid, deviceSlot, sessionId, data };

    if (this.pushTimer !== null) {
      clearTimeout(this.pushTimer);
      this.pushTimer = null;
    }

    this.pushTimer = setTimeout(() => {
      this.pushTimer = null;
      void this.flushQueuedPush();
    }, Math.max(0, debounceMs));
  }

  private async flushQueuedPush(): Promise<void> {
    if (this.isPushing || !this.queuedPush) return;
    const job = this.queuedPush;
    this.queuedPush = null;

    if (!auth.currentUser || auth.currentUser.uid !== job.uid) return;

    const fp = buildWorkspaceFingerprint(job.data);
    if (fp === this.lastPushedFingerprint) return;

    this.isPushing = true;
    const path = `users/${job.uid}/sync_state/workspace`;
    try {
      const payload = await this.prepareCloudPayload(
        job.uid,
        job.deviceSlot,
        job.sessionId,
        job.data
      );
      await setDoc(this.getWorkspaceDocRef(job.uid), payload);
      this.lastPushedFingerprint = fp;
      this.lastRemoteFingerprint = fp;
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.WRITE, path);
      } catch {
        // Logged via handleFirestoreError; avoid crashing UI on transient offline drops
      }
    } finally {
      this.isPushing = false;
      if (this.queuedPush) {
        void this.flushQueuedPush();
      }
    }
  }

  public cancelPendingPush(): void {
    if (this.pushTimer !== null) {
      clearTimeout(this.pushTimer);
      this.pushTimer = null;
    }
    this.queuedPush = null;
  }

  public async clearCloudWorkspace(uid: string): Promise<void> {
    this.cancelPendingPush();
    this.lastPushedFingerprint = '';
    this.lastRemoteFingerprint = '';
    if (!auth.currentUser || auth.currentUser.uid !== uid) return;

    const path = `users/${uid}/sync_state/workspace`;
    try {
      await deleteDoc(this.getWorkspaceDocRef(uid));
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, path);
      } catch {
        // Logged cleanly; ignore if doc did not exist yet
      }
    }
  }
}

export const workspaceSyncService = new WorkspaceSyncService();
