import React, { useState, useEffect, useRef } from 'react';
import { ClinicDoctor, ClinicProfile } from '../../types/clinic';
import { clinicService } from '../../services/clinicService';
import {
  Building2,
  Upload,
  Trash2,
  Plus,
  Save,
  Check,
  AlertCircle,
  Stethoscope,
  DoorOpen,
  Pencil,
  HardDrive,
  FolderCheck,
  FolderPlus,
  FileJson,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react';
import { LocalFolderStatus } from '../../services/localClinicArchiveService';

interface ClinicSettingsViewProps {
  clinicProfile: ClinicProfile | null;
  onOpenLogoEditor?: () => void;
  localFolderStatus?: LocalFolderStatus;
  localFolderName?: string | null;
  isBusyFolderAction?: boolean;
  onSelectLocalFolder?: () => void;
  onReauthorizeLocalFolder?: () => void;
  onDisconnectLocalFolder?: () => void;
  onSaveIndexBackupToFolder?: () => void;
  onSaveProfile: (updates: {
    name: string;
    cnpj: string;
    address: string;
    phone: string;
    logoDataUrl: string;
    rooms: string[];
    doctors: ClinicDoctor[];
  }) => Promise<void>;
}

export const ClinicSettingsView: React.FC<ClinicSettingsViewProps> = ({
  clinicProfile,
  onOpenLogoEditor,
  localFolderStatus = 'disconnected',
  localFolderName = null,
  isBusyFolderAction = false,
  onSelectLocalFolder,
  onReauthorizeLocalFolder,
  onDisconnectLocalFolder,
  onSaveIndexBackupToFolder,
  onSaveProfile,
}) => {
  const [name, setName] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [logoDataUrl, setLogoDataUrl] = useState('');
  const [rooms, setRooms] = useState<string[]>(['Sala USG 1']);
  const [newRoomName, setNewRoomName] = useState('');
  const [doctors, setDoctors] = useState<ClinicDoctor[]>([]);
  const [newDoctorName, setNewDoctorName] = useState('');
  const [newDoctorCrm, setNewDoctorCrm] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!clinicProfile) return;
    setName(clinicProfile.name || '');
    setCnpj(clinicProfile.cnpj || '');
    setAddress(clinicProfile.address || '');
    setPhone(clinicProfile.phone || '');
    setLogoDataUrl(clinicProfile.logoDataUrl || '');
    setRooms(clinicProfile.rooms?.length ? clinicProfile.rooms : ['Sala USG 1']);
    setDoctors(clinicProfile.doctors || []);
  }, [clinicProfile]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const compressed = await clinicService.compressClinicLogo(file);
      setLogoDataUrl(compressed);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível carregar o logo.'
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddRoom = () => {
    const trimmed = newRoomName.trim();
    if (!trimmed || rooms.length >= 12) return;
    if (rooms.some((r) => r.toLowerCase() === trimmed.toLowerCase())) return;
    setRooms((prev) => [...prev, trimmed]);
    setNewRoomName('');
  };

  const handleRemoveRoom = (idx: number) => {
    if (rooms.length <= 1) return;
    setRooms((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAddDoctor = () => {
    const cleanName = newDoctorName.trim();
    const cleanCrm = newDoctorCrm.trim().toUpperCase();
    if (!cleanName || doctors.length >= 25) return;
    setDoctors((prev) => [
      ...prev,
      {
        id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        crm: cleanCrm,
        repasseType: 'percent',
        repasseValue: 50,
      },
    ]);
    setNewDoctorName('');
    setNewDoctorCrm('');
  };

  const handleRemoveDoctor = (id: string) => {
    setDoctors((prev) => prev.filter((d) => d.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedOk(false);
    setIsSaving(true);
    try {
      await onSaveProfile({
        name: name.trim() || 'UltrAI Med Clínica',
        cnpj: cnpj.trim(),
        address: address.trim(),
        phone: phone.trim(),
        logoDataUrl,
        rooms,
        doctors,
      });
      setSavedOk(true);
      setTimeout(() => setSavedOk(false), 3000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Erro ao salvar as configurações da clínica.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-800 dark:text-cyan-400">
            Identidade, Salas e Equipe
          </span>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mt-0.5">
            Configurações da Clínica
          </h1>
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="px-4 py-2 rounded-lg bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs disabled:opacity-50"
        >
          {savedOk ? <Check className="w-4 h-4 text-cyan-300" /> : <Save className="w-4 h-4" />}
          <span>
            {isSaving
              ? 'Salvando...'
              : savedOk
                ? 'Configurações salvas'
                : 'Salvar Alterações'}
          </span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Institutional Data & Logo */}
      <section className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <Building2 className="w-4 h-4 text-teal-700 dark:text-cyan-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Cabeçalho Institucional do Laudo (PDF)
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-start">
          {/* Logo Upload Box */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Logo da Clínica
            </label>
            <div className="h-28 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-center p-3 overflow-hidden">
              {logoDataUrl ? (
                <img
                  src={logoDataUrl}
                  alt="Logo da clínica"
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <span className="text-[11px] text-slate-400 text-center">
                  PNG ou JPG · aparece no topo de todos os laudos PDF
                </span>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleLogoUpload}
              className="hidden"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onOpenLogoEditor ? onOpenLogoEditor() : fileInputRef.current?.click()
                }
                className="flex-1 py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5"
              >
                {logoDataUrl ? (
                  <>
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Editar logo</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" />
                    <span>Enviar logo</span>
                  </>
                )}
              </button>
              {logoDataUrl && (
                <button
                  type="button"
                  onClick={() => setLogoDataUrl('')}
                  className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  title="Remover logo"
                  aria-label="Remover logo"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Clinic Fields */}
          <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nome da Clínica / Centro de Diagnóstico *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Clínica Imagem Diagnóstica"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                CNPJ
              </label>
              <input
                type="text"
                value={cnpj}
                onChange={(e) => setCnpj(e.target.value)}
                placeholder="00.000.000/0001-00"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Telefone / WhatsApp da Recepção
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(00) 3333-4444"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Endereço Completo
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Rua Exemplo, 120 - Centro · Cidade/UF"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Rooms & Doctors Two-Column Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Ultrasound Rooms */}
        <section className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <DoorOpen className="w-4 h-4 text-teal-700 dark:text-cyan-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Salas de Ultrassom
              </h2>
            </div>
            <span className="font-mono tabular-nums text-[11px] text-slate-400">
              {rooms.length}/12
            </span>
          </div>

          <div className="flex gap-2 text-xs">
            <input
              type="text"
              value={newRoomName}
              onChange={(e) => setNewRoomName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddRoom();
                }
              }}
              placeholder="Ex: Sala USG 3 (Obstetrícia)"
              className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
            />
            <button
              type="button"
              onClick={handleAddRoom}
              className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar</span>
            </button>
          </div>

          <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {rooms.map((r, idx) => (
              <li key={`${r}-${idx}`} className="py-2 flex items-center justify-between gap-2">
                <span className="font-medium text-slate-800 dark:text-slate-200">{r}</span>
                {rooms.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveRoom(idx)}
                    className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                    aria-label={`Remover ${r}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>

        {/* Medical Roster */}
        <section className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Stethoscope className="w-4 h-4 text-teal-700 dark:text-cyan-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Equipe Médica
              </h2>
            </div>
            <span className="font-mono tabular-nums text-[11px] text-slate-400">
              {doctors.length}/25
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
            <input
              type="text"
              value={newDoctorName}
              onChange={(e) => setNewDoctorName(e.target.value)}
              placeholder="Nome do(a) médico(a)"
              className="sm:col-span-3 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
            />
            <input
              type="text"
              value={newDoctorCrm}
              onChange={(e) => setNewDoctorCrm(e.target.value)}
              placeholder="CRM-UF"
              className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-teal-600/40"
            />
          </div>
          <button
            type="button"
            onClick={handleAddDoctor}
            className="w-full py-1.5 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Adicionar Médico à Escala</span>
          </button>

          <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {doctors.length === 0 ? (
              <li className="py-3 text-slate-400 text-center">
                Nenhum médico cadastrado na escala.
              </li>
            ) : (
              doctors.map((doc) => (
                <li key={doc.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-medium text-slate-800 dark:text-slate-200 block truncate">
                      {doc.name}
                    </span>
                    {doc.crm && (
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {doc.crm}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveDoctor(doc.id)}
                    className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 shrink-0"
                    aria-label={`Remover ${doc.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))
            )}
          </ul>
        </section>
      </div>

      {/* Clinic Local Folder Archive */}
      <section className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            {localFolderStatus === 'ready' ? (
              <FolderCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <HardDrive className="w-4 h-4 text-slate-400" />
            )}
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Armazenamento Local da Clínica (Pasta do Computador)
            </h2>
          </div>
          {localFolderStatus === 'ready' ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Conectada
            </span>
          ) : localFolderStatus === 'needs_permission' ? (
            <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
              Aguardando permissão
            </span>
          ) : (
            <span className="text-[11px] text-slate-400">Não vinculada</span>
          )}
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          O histórico pesquisável em texto fica disponível no sistema, enquanto os PDFs completos com
          fotos e o arquivo de backup (<span className="font-mono">indice_prontuarios_ultrai.json</span>)
          são gravados diretamente na pasta escolhida no computador ou rede da clínica (organizados por
          Ano e Mês). A guarda e o backup dos arquivos são de <strong>total responsabilidade da clínica</strong>.
        </p>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            {localFolderStatus === 'ready' ? (
              <span>
                Pasta vinculada:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {localFolderName || clinicProfile?.localArchiveFolderName}
                </strong>
              </span>
            ) : localFolderName || clinicProfile?.localArchiveFolderName ? (
              <span>
                Última pasta utilizada:{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {localFolderName || clinicProfile?.localArchiveFolderName}
                </strong>
              </span>
            ) : (
              <span className="text-slate-400">Nenhuma pasta local vinculada neste computador.</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {localFolderStatus === 'ready' ? (
              <>
                {onSaveIndexBackupToFolder && (
                  <button
                    type="button"
                    onClick={onSaveIndexBackupToFolder}
                    disabled={isBusyFolderAction}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    <FileJson className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    Salvar Backup
                  </button>
                )}
                {onSelectLocalFolder && (
                  <button
                    type="button"
                    onClick={onSelectLocalFolder}
                    disabled={isBusyFolderAction}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Trocar Pasta
                  </button>
                )}
                {onDisconnectLocalFolder && (
                  <button
                    type="button"
                    onClick={onDisconnectLocalFolder}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    Desvincular
                  </button>
                )}
              </>
            ) : localFolderStatus === 'needs_permission' && onReauthorizeLocalFolder ? (
              <button
                type="button"
                onClick={onReauthorizeLocalFolder}
                disabled={isBusyFolderAction}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Reautorizar Pasta
              </button>
            ) : (
              onSelectLocalFolder && (
                <button
                  type="button"
                  onClick={onSelectLocalFolder}
                  disabled={isBusyFolderAction || localFolderStatus === 'unsupported'}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white disabled:opacity-50"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  Escolher Pasta da Clínica
                </button>
              )
            )}
          </div>
        </div>
      </section>
    </form>
  );
};
