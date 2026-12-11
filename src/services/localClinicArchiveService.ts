import { ClinicAppointment, ClinicProfile } from '../types/clinic';

export type LocalFolderStatus = 'unsupported' | 'disconnected' | 'needs_permission' | 'ready';

export interface LocalFolderState {
  supported: boolean;
  status: LocalFolderStatus;
  folderName: string | null;
}

export interface LocalArchivedPdf {
  relativePath: string;
  fileName: string;
  folderLabel: string;
  size: number;
  lastModified: number;
}

interface PermissionCapableDirHandle extends FileSystemDirectoryHandle {
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

const DB_NAME = 'ultrai_med_clinic_local_fs';
const STORE_NAME = 'handles';
const HANDLE_KEY = 'clinic-archive-dir';

const MONTH_LABELS_PT = [
  '01 - Janeiro',
  '02 - Fevereiro',
  '03 - Marco',
  '04 - Abril',
  '05 - Maio',
  '06 - Junho',
  '07 - Julho',
  '08 - Agosto',
  '09 - Setembro',
  '10 - Outubro',
  '11 - Novembro',
  '12 - Dezembro',
];

function openHandlesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível neste navegador.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Erro ao abrir armazenamento local.'));
  });
}

async function saveDirHandleToIdb(handle: FileSystemDirectoryHandle): Promise<void> {
  const db = await openHandlesDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(handle, HANDLE_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Falha ao salvar referência da pasta.'));
  });
  db.close();
}

async function loadDirHandleFromIdb(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openHandlesDb();
    const handle = await new Promise<FileSystemDirectoryHandle | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(HANDLE_KEY);
      req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

async function clearDirHandleFromIdb(): Promise<void> {
  try {
    const db = await openHandlesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IDB cleanup failures
  }
}

function getYearAndMonthFromDate(scheduledDate?: string): { year: string; monthLabel: string } {
  if (scheduledDate && /^\d{4}-\d{2}-\d{2}$/.test(scheduledDate)) {
    const [year, monthStr] = scheduledDate.split('-');
    const monthIdx = Math.max(0, Math.min(11, Number(monthStr) - 1));
    return {
      year,
      monthLabel: MONTH_LABELS_PT[monthIdx] || monthStr,
    };
  }
  const now = new Date();
  return {
    year: String(now.getFullYear()),
    monthLabel: MONTH_LABELS_PT[now.getMonth()] || String(now.getMonth() + 1).padStart(2, '0'),
  };
}

function sanitizeSegment(raw: string): string {
  return raw
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

class LocalClinicArchiveService {
  private dirHandle: PermissionCapableDirHandle | null = null;

  public isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker ===
        'function'
    );
  }

  public async restoreSavedFolder(): Promise<LocalFolderState> {
    if (!this.isSupported()) {
      return { supported: false, status: 'unsupported', folderName: null };
    }

    const saved = (await loadDirHandleFromIdb()) as PermissionCapableDirHandle | null;
    if (!saved) {
      this.dirHandle = null;
      return { supported: true, status: 'disconnected', folderName: null };
    }

    this.dirHandle = saved;
    try {
      const perm = saved.queryPermission
        ? await saved.queryPermission({ mode: 'readwrite' })
        : 'prompt';
      if (perm === 'granted') {
        return { supported: true, status: 'ready', folderName: saved.name };
      }
      return { supported: true, status: 'needs_permission', folderName: saved.name };
    } catch {
      return { supported: true, status: 'needs_permission', folderName: saved.name };
    }
  }

  public async selectClinicFolder(): Promise<LocalFolderState> {
    if (!this.isSupported()) {
      throw new Error(
        'Seu navegador atual não permite gravar direto em pasta local. Abra o UltrAI Med no Google Chrome ou Microsoft Edge no computador.'
      );
    }

    try {
      const picker = (
        window as unknown as {
          showDirectoryPicker: (options?: {
            id?: string;
            mode?: 'read' | 'readwrite';
            startIn?: 'documents' | 'desktop' | 'downloads';
          }) => Promise<PermissionCapableDirHandle>;
        }
      ).showDirectoryPicker;

      const handle = await picker({
        id: 'ultrai-med-clinic-archive',
        mode: 'readwrite',
        startIn: 'documents',
      });

      const perm = handle.requestPermission
        ? await handle.requestPermission({ mode: 'readwrite' })
        : 'granted';

      if (perm !== 'granted') {
        throw new Error('Permissão de gravação na pasta local não foi concedida.');
      }

      this.dirHandle = handle;
      await saveDirHandleToIdb(handle);
      return { supported: true, status: 'ready', folderName: handle.name };
    } catch (error: unknown) {
      if (error instanceof DOMException) {
        if (error.name === 'AbortError') {
          throw new Error('Seleção da pasta cancelada.');
        }
        if (error.name === 'SecurityError') {
          throw new Error(
            'A janela incorporada bloqueou o seletor de pastas do computador. Abra o link do UltrAI Med diretamente em uma aba do Chrome ou Edge para vincular a pasta local.'
          );
        }
      }
      if (error instanceof Error) {
        throw error;
      }
      throw new Error('Não foi possível vincular a pasta local da clínica.');
    }
  }

  public async reauthorizeSavedFolder(): Promise<LocalFolderState> {
    if (!this.isSupported()) {
      return { supported: false, status: 'unsupported', folderName: null };
    }
    if (!this.dirHandle) {
      const saved = (await loadDirHandleFromIdb()) as PermissionCapableDirHandle | null;
      if (!saved) {
        return { supported: true, status: 'disconnected', folderName: null };
      }
      this.dirHandle = saved;
    }

    try {
      const perm = this.dirHandle.requestPermission
        ? await this.dirHandle.requestPermission({ mode: 'readwrite' })
        : 'granted';
      if (perm === 'granted') {
        return { supported: true, status: 'ready', folderName: this.dirHandle.name };
      }
      return { supported: true, status: 'needs_permission', folderName: this.dirHandle.name };
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === 'SecurityError') {
        throw new Error(
          'Abra o link do UltrAI Med diretamente em uma aba do Chrome ou Edge para autorizar a pasta local.'
        );
      }
      throw new Error('Não foi possível reautorizar a pasta local. Tente escolher a pasta novamente.');
    }
  }

  public async disconnectFolder(): Promise<LocalFolderState> {
    this.dirHandle = null;
    await clearDirHandleFromIdb();
    return {
      supported: this.isSupported(),
      status: this.isSupported() ? 'disconnected' : 'unsupported',
      folderName: null,
    };
  }

  private async ensureWritableDir(): Promise<PermissionCapableDirHandle> {
    if (!this.dirHandle) {
      const saved = (await loadDirHandleFromIdb()) as PermissionCapableDirHandle | null;
      if (saved) {
        this.dirHandle = saved;
      }
    }
    if (!this.dirHandle) {
      throw new Error('Nenhuma pasta local da clínica vinculada.');
    }

    const perm = this.dirHandle.queryPermission
      ? await this.dirHandle.queryPermission({ mode: 'readwrite' })
      : 'granted';
    if (perm !== 'granted') {
      const requested = this.dirHandle.requestPermission
        ? await this.dirHandle.requestPermission({ mode: 'readwrite' })
        : 'granted';
      if (requested !== 'granted') {
        throw new Error('Permissão da pasta local expirou. Clique em "Reautorizar Pasta".');
      }
    }
    return this.dirHandle;
  }

  public async savePdfToClinicFolder(params: {
    blob: Blob;
    fileName: string;
    scheduledDate?: string;
  }): Promise<{ relativePath: string; fileName: string }> {
    const rootDir = await this.ensureWritableDir();
    const { year, monthLabel } = getYearAndMonthFromDate(params.scheduledDate);
    const safeFileName = sanitizeSegment(
      params.fileName.endsWith('.pdf') ? params.fileName : `${params.fileName}.pdf`
    );

    const yearDir = await rootDir.getDirectoryHandle(year, { create: true });
    const monthDir = await yearDir.getDirectoryHandle(monthLabel, { create: true });
    const fileHandle = await monthDir.getFileHandle(safeFileName, { create: true });

    const writable = await fileHandle.createWritable();
    await writable.write(params.blob);
    await writable.close();

    return {
      relativePath: `${year}/${monthLabel}/${safeFileName}`,
      fileName: safeFileName,
    };
  }

  public async saveIndexBackupToClinicFolder(
    clinicProfile: ClinicProfile | null,
    appointments: ClinicAppointment[]
  ): Promise<string> {
    const rootDir = await this.ensureWritableDir();
    const backupFileName = 'indice_prontuarios_ultrai.json';
    const fileHandle = await rootDir.getFileHandle(backupFileName, { create: true });

    const payload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      clinic: clinicProfile
        ? {
            name: clinicProfile.name,
            cnpj: clinicProfile.cnpj,
            address: clinicProfile.address,
            phone: clinicProfile.phone,
            rooms: clinicProfile.rooms,
            doctors: clinicProfile.doctors,
          }
        : null,
      totalAppointments: appointments.length,
      appointments: appointments.map((apt) => ({
        appointmentId: apt.appointmentId,
        scheduledDate: apt.scheduledDate,
        scheduledTime: apt.scheduledTime,
        status: apt.status,
        patientName: apt.patientName,
        patientCpf: apt.patientCpf,
        patientBirthDate: apt.patientBirthDate,
        patientAge: apt.patientAge,
        patientGender: apt.patientGender,
        patientPhone: apt.patientPhone,
        specialty: apt.specialty,
        doctorName: apt.doctorName,
        doctorCrm: apt.doctorCrm,
        room: apt.room,
        localPdfRelativePath: apt.localPdfRelativePath || '',
        localPdfFileName: apt.localPdfFileName || '',
        reportSnapshot: apt.reportSnapshot || null,
      })),
    };

    const writable = await fileHandle.createWritable();
    await writable.write(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    );
    await writable.close();

    return backupFileName;
  }

  public async listSavedPdfsInFolder(): Promise<LocalArchivedPdf[]> {
    const rootDir = await this.ensureWritableDir();
    const found: LocalArchivedPdf[] = [];

    const walk = async (
      dir: PermissionCapableDirHandle,
      prefixSegments: string[],
      depth: number
    ) => {
      if (depth > 3 || !dir.values) return;
      for await (const entry of dir.values()) {
        if (entry.kind === 'directory') {
          await walk(
            entry as PermissionCapableDirHandle,
            [...prefixSegments, entry.name],
            depth + 1
          );
        } else if (entry.kind === 'file' && entry.name.toLowerCase().endsWith('.pdf')) {
          try {
            const file = await (entry as FileSystemFileHandle).getFile();
            found.push({
              relativePath: [...prefixSegments, entry.name].join('/'),
              fileName: entry.name,
              folderLabel: prefixSegments.join(' / ') || 'Raiz da pasta',
              size: file.size,
              lastModified: file.lastModified,
            });
          } catch {
            // Skip unreadable entry
          }
        }
      }
    };

    await walk(rootDir, [], 0);
    return found.sort((a, b) => b.lastModified - a.lastModified);
  }

  public async readPdfFileFromFolder(relativePath: string): Promise<File | null> {
    const rootDir = await this.ensureWritableDir();
    const segments = relativePath
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length === 0) return null;

    let currentDir: FileSystemDirectoryHandle = rootDir;
    try {
      for (let i = 0; i < segments.length - 1; i++) {
        currentDir = await currentDir.getDirectoryHandle(segments[i]);
      }
      const fileHandle = await currentDir.getFileHandle(segments[segments.length - 1]);
      return await fileHandle.getFile();
    } catch {
      return null;
    }
  }

  public async downloadSavedPdfFromFolder(
    relativePath: string,
    fallbackFileName?: string
  ): Promise<boolean> {
    const file = await this.readPdfFileFromFolder(relativePath);
    if (!file) return false;

    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name || fallbackFileName || 'Laudo_USG.pdf';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1200);
    return true;
  }

  public async deleteSavedPdfFromFolder(relativePath: string): Promise<void> {
    const rootDir = await this.ensureWritableDir();
    const segments = relativePath
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length === 0) return;

    let currentDir: FileSystemDirectoryHandle = rootDir;
    for (let i = 0; i < segments.length - 1; i++) {
      currentDir = await currentDir.getDirectoryHandle(segments[i]);
    }
    await currentDir.removeEntry(segments[segments.length - 1]);
  }
}

export const localClinicArchiveService = new LocalClinicArchiveService();
