import React, { useState, useEffect, useRef } from 'react';
import {
  ClinicDoctor,
  ClinicPlanTier,
  ClinicProfile,
  ClinicStaffMember,
  ClinicStaffRole,
  CreateClinicStaffInput,
  resolveClinicPlanLimits,
} from '../../types/clinic';
import { clinicService } from '../../services/clinicService';
import { PlansShowcaseModal } from '../auth/PlansShowcaseModal';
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
  UserPlus,
  Users,
  KeyRound,
  Copy,
  Lock,
  Unlock,
  Mail,
  Loader2,
  X,
} from 'lucide-react';
import { LocalFolderStatus } from '../../services/localClinicArchiveService';

interface ClinicSettingsViewProps {
  clinicProfile: ClinicProfile | null;
  staffMembers?: ClinicStaffMember[];
  onCreateStaffMember?: (
    input: CreateClinicStaffInput
  ) => Promise<{ member: ClinicStaffMember; tempPassword: string }>;
  onToggleStaffActive?: (memberUid: string, active: boolean) => Promise<void>;
  onSendStaffPasswordReset?: (email: string) => Promise<void>;
  onRemoveStaffMember?: (memberUid: string) => Promise<void>;
  onChangeClinicPlan?: (tier: ClinicPlanTier) => Promise<void>;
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
  staffMembers = [],
  onCreateStaffMember,
  onToggleStaffActive,
  onSendStaffPasswordReset,
  onRemoveStaffMember,
  onChangeClinicPlan,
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

  // Team access provisioning state (Gestor)
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState<ClinicStaffRole>('recepcao');
  const [staffCrm, setStaffCrm] = useState('');
  const DEFAULT_STAFF_TEMP_PASSWORD = '123456';
  const [isCreatingStaff, setIsCreatingStaff] = useState(false);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [staffNotice, setStaffNotice] = useState<string | null>(null);
  const [createdCredentials, setCreatedCredentials] = useState<{
    name: string;
    email: string;
    role: ClinicStaffRole;
    tempPassword: string;
  } | null>(null);
  const [copiedCredentials, setCopiedCredentials] = useState(false);
  const [busyStaffUid, setBusyStaffUid] = useState<string | null>(null);
  const [confirmRemoveUid, setConfirmRemoveUid] = useState<string | null>(null);
  const [isChangingPlan, setIsChangingPlan] = useState(false);
  const [isPlansModalOpen, setIsPlansModalOpen] = useState(false);

  const planLimits = resolveClinicPlanLimits(clinicProfile);
  const activeDoctorsCount = staffMembers.filter((m) => m.active && m.role === 'medico').length;
  const activeReceptionistsCount = staffMembers.filter(
    (m) => m.active && m.role === 'recepcao'
  ).length;
  const isDoctorsFull = activeDoctorsCount >= planLimits.maxDoctors;
  const isReceptionFull = activeReceptionistsCount >= planLimits.maxReceptionists;
  const isSelectedRoleFull = staffRole === 'medico' ? isDoctorsFull : isReceptionFull;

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

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateStaffMember) return;
    if (isSelectedRoleFull) {
      setStaffError(
        staffRole === 'medico'
          ? `Limite de ${planLimits.maxDoctors} médico(s) laudador(es) do plano ${planLimits.label} atingido. Bloqueie ou remova um acesso ativo ou amplie o plano.`
          : `Limite de ${planLimits.maxReceptionists} acesso(s) de recepção do plano ${planLimits.label} atingido. Bloqueie ou remova um acesso ativo ou amplie o plano.`
      );
      return;
    }
    setStaffError(null);
    setStaffNotice(null);
    setIsCreatingStaff(true);
    try {
      const result = await onCreateStaffMember({
        name: staffName,
        email: staffEmail,
        role: staffRole,
        crm: staffRole === 'medico' ? staffCrm : '',
        tempPassword: DEFAULT_STAFF_TEMP_PASSWORD,
      });
      setCreatedCredentials({
        name: result.member.name,
        email: result.member.email,
        role: result.member.role,
        tempPassword: result.tempPassword,
      });
      setCopiedCredentials(false);
      setStaffName('');
      setStaffEmail('');
      setStaffCrm('');
    } catch (err) {
      setStaffError(
        err instanceof Error
          ? err.message
          : 'Não foi possível criar o acesso da equipe.'
      );
    } finally {
      setIsCreatingStaff(false);
    }
  };

  const handleCopyCredentials = async () => {
    if (!createdCredentials) return;
    const roleLabel = createdCredentials.role === 'medico' ? 'Médico' : 'Recepção';
    const appOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    const message = [
      `Acesso liberado — ${clinicProfile?.name || 'UltrAI Med Clínica'}`,
      `Perfil: ${roleLabel}`,
      appOrigin ? `Link: ${appOrigin}` : '',
      `E-mail: ${createdCredentials.email}`,
      `Senha provisória: ${createdCredentials.tempPassword}`,
      'No primeiro login, o sistema solicitará que você defina sua nova senha pessoal.',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(message);
      setCopiedCredentials(true);
      setTimeout(() => setCopiedCredentials(false), 2500);
    } catch {
      setStaffNotice('Selecione e copie as credenciais exibidas acima.');
    }
  };

  const handleToggleActive = async (member: ClinicStaffMember) => {
    if (!onToggleStaffActive) return;
    setStaffError(null);
    setStaffNotice(null);
    setBusyStaffUid(member.uid);
    try {
      await onToggleStaffActive(member.uid, !member.active);
      setStaffNotice(
        member.active
          ? `Acesso de ${member.name} bloqueado imediatamente.`
          : `Acesso de ${member.name} reativado.`
      );
    } catch (err) {
      setStaffError(
        err instanceof Error ? err.message : 'Erro ao atualizar status do profissional.'
      );
    } finally {
      setBusyStaffUid(null);
    }
  };

  const handleSendReset = async (member: ClinicStaffMember) => {
    if (!onSendStaffPasswordReset) return;
    setStaffError(null);
    setStaffNotice(null);
    setBusyStaffUid(member.uid);
    try {
      await onSendStaffPasswordReset(member.email);
      setStaffNotice(
        `Link oficial de redefinição de senha enviado para ${member.email}.`
      );
    } catch (err) {
      setStaffError(
        err instanceof Error ? err.message : 'Não foi possível enviar o link de redefinição.'
      );
    } finally {
      setBusyStaffUid(null);
    }
  };

  const handleRemoveStaff = async (member: ClinicStaffMember) => {
    if (!onRemoveStaffMember) return;
    setStaffError(null);
    setStaffNotice(null);
    setBusyStaffUid(member.uid);
    try {
      await onRemoveStaffMember(member.uid);
      setConfirmRemoveUid(null);
      setStaffNotice(`Acesso de ${member.name} removido da clínica.`);
    } catch (err) {
      setStaffError(
        err instanceof Error ? err.message : 'Não foi possível remover o acesso.'
      );
    } finally {
      setBusyStaffUid(null);
    }
  };

  const handleSelectClinicPlan = async (tier: ClinicPlanTier) => {
    if (!onChangeClinicPlan || isChangingPlan || planLimits.tier === tier) return;
    setStaffError(null);
    setStaffNotice(null);
    setIsChangingPlan(true);
    try {
      await onChangeClinicPlan(tier);
      setStaffNotice(
        tier === 'solo'
          ? 'Plano alterado para Clínica Solo (1 médico laudador · 1 recepção · 1 gestor).'
          : 'Plano alterado para Clínica Equipe (até 3 médicos laudadores · até 3 recepções · 1 gestor).'
      );
    } catch (err) {
      setStaffError(
        err instanceof Error ? err.message : 'Não foi possível alterar o plano da clínica.'
      );
    } finally {
      setIsChangingPlan(false);
    }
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
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-800 dark:text-cyan-400">
            Identidade, Acessos, Salas e Equipe
          </span>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mt-0.5">
            Configurações da Clínica
          </h1>
        </div>

        <button
          type="submit"
          form="clinic-profile-form"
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

      {/* Team Access & Logins Management (Gestor Only) */}
      {onCreateStaffMember && (
        <section className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-teal-700 dark:text-cyan-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Acessos da Equipe (Login e Permissões)
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onChangeClinicPlan && (
                <div className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px]">
                  <button
                    type="button"
                    disabled={isChangingPlan}
                    onClick={() => void handleSelectClinicPlan('solo')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                      planLimits.tier === 'solo'
                        ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-cyan-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Solo (1+1)
                  </button>
                  <button
                    type="button"
                    disabled={isChangingPlan}
                    onClick={() => void handleSelectClinicPlan('equipe')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                      planLimits.tier === 'equipe'
                        ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-cyan-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Equipe (3+3)
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => setIsPlansModalOpen(true)}
                className="text-xs font-semibold text-teal-700 hover:text-teal-800 dark:text-cyan-400 dark:hover:text-cyan-300 hover:underline whitespace-nowrap"
              >
                Ver planos
              </button>
            </div>
          </div>

          {/* Active Plan Quota Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400 font-medium">Plano ativo</span>
                <span className="font-mono tabular-nums text-[11px] font-semibold text-teal-800 dark:text-cyan-300">
                  {planLimits.priceLabel}
                </span>
              </div>
              <p className="font-bold text-slate-900 dark:text-white mt-1 truncate">
                {planLimits.label}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Gestor principal: <span className="font-mono tabular-nums font-semibold">1/1</span>
              </p>
            </div>

            <div className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400 font-medium">
                  Médicos laudadores
                </span>
                <span
                  className={`font-mono tabular-nums font-bold ${
                    isDoctorsFull
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {activeDoctorsCount}/{planLimits.maxDoctors}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 mt-2 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    isDoctorsFull ? 'bg-amber-500' : 'bg-teal-700 dark:bg-cyan-400'
                  }`}
                  style={{
                    width: `${Math.min(100, Math.round((activeDoctorsCount / Math.max(1, planLimits.maxDoctors)) * 100))}%`,
                  }}
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                {isDoctorsFull
                  ? 'Limite atingido (bloqueie ou amplie)'
                  : `${planLimits.maxDoctors - activeDoctorsCount} vaga(s) livre(s)`}
              </p>
            </div>

            <div className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400 font-medium">
                  Recepção ativa
                </span>
                <span
                  className={`font-mono tabular-nums font-bold ${
                    isReceptionFull
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {activeReceptionistsCount}/{planLimits.maxReceptionists}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 mt-2 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    isReceptionFull ? 'bg-amber-500' : 'bg-teal-700 dark:bg-cyan-400'
                  }`}
                  style={{
                    width: `${Math.min(100, Math.round((activeReceptionistsCount / Math.max(1, planLimits.maxReceptionists)) * 100))}%`,
                  }}
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                {isReceptionFull
                  ? 'Limite atingido (bloqueie ou amplie)'
                  : `${planLimits.maxReceptionists - activeReceptionistsCount} vaga(s) livre(s)`}
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Libere logins individuais para <strong>Recepção</strong> e <strong>Médicos</strong>. Se o gestor também lauda exames, cadastre um login de <strong>Médico</strong> para ele (ocupa 1 vaga de médico laudador do plano). Logins bloqueados ou removidos liberam a vaga automaticamente.
          </p>

          {staffError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{staffError}</span>
            </div>
          )}

          {staffNotice && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{staffNotice}</span>
              </span>
              <button
                type="button"
                onClick={() => setStaffNotice(null)}
                className="text-emerald-700/70 hover:text-emerald-900 dark:text-emerald-300/70"
                aria-label="Fechar aviso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {createdCredentials && (
            <div className="rounded-xl border border-teal-200 dark:border-teal-800/80 bg-teal-50/70 dark:bg-teal-950/40 p-4 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-teal-900 dark:text-cyan-300">
                  <KeyRound className="w-4 h-4 shrink-0" />
                  <span>Acesso criado para {createdCredentials.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setCreatedCredentials(null)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  aria-label="Fechar credenciais"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[11px] text-teal-800/90 dark:text-cyan-200/80">
                Envie os dados abaixo ao profissional. A senha provisória é exibida apenas agora e deverá ser trocada no primeiro login.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-white dark:bg-slate-900 border border-teal-200/80 dark:border-teal-800/60 rounded-lg p-3">
                <div>
                  <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                    Perfil
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {createdCredentials.role === 'medico' ? 'Médico' : 'Recepção'}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                    E-mail
                  </span>
                  <span className="font-mono text-slate-900 dark:text-slate-100 break-all">
                    {createdCredentials.email}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                    Senha provisória
                  </span>
                  <span className="font-mono font-bold text-teal-800 dark:text-cyan-300 select-all">
                    {createdCredentials.tempPassword}
                  </span>
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleCopyCredentials()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-800 hover:bg-teal-700 text-white text-xs font-semibold transition-colors"
                >
                  {copiedCredentials ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-cyan-300" />
                      <span>Credenciais copiadas</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar convite para enviar</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Create New Staff Member Form */}
          <form
            onSubmit={(e) => void handleCreateStaff(e)}
            className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-4 space-y-3 text-xs"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div className="lg:col-span-2">
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nome completo *
                </label>
                <input
                  type="text"
                  required
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="Ex: Dra. Ana Souza ou Carla Lima"
                  maxLength={120}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  E-mail de login *
                </label>
                <input
                  type="email"
                  required
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="profissional@clinica.com"
                  maxLength={160}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
                />
              </div>

              <div className="lg:col-span-1">
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Perfil *
                </label>
                <select
                  value={staffRole}
                  onChange={(e) =>
                    setStaffRole(e.target.value === 'medico' ? 'medico' : 'recepcao')
                  }
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
                >
                  <option value="recepcao">
                    Recepção ({activeReceptionistsCount}/{planLimits.maxReceptionists}
                    {isReceptionFull ? ' · cheio' : ''})
                  </option>
                  <option value="medico">
                    Médico ({activeDoctorsCount}/{planLimits.maxDoctors}
                    {isDoctorsFull ? ' · cheio' : ''})
                  </option>
                </select>
              </div>

              <div className="lg:col-span-1">
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {staffRole === 'medico' ? 'CRM-UF' : 'Registro'}
                </label>
                <input
                  type="text"
                  disabled={staffRole !== 'medico'}
                  value={staffRole === 'medico' ? staffCrm : ''}
                  onChange={(e) => setStaffCrm(e.target.value)}
                  placeholder={staffRole === 'medico' ? 'CRM-SP 12345' : '—'}
                  maxLength={40}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
                />
              </div>
            </div>

            {isSelectedRoleFull && (
              <div className="p-3 rounded-lg border border-amber-300/80 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <span>
                    {staffRole === 'medico'
                      ? `Limite de ${planLimits.maxDoctors} médico(s) laudador(es) do plano ${planLimits.label} atingido. Bloqueie ou remova um acesso abaixo ou amplie seu plano.`
                      : `Limite de ${planLimits.maxReceptionists} acesso(s) de recepção do plano ${planLimits.label} atingido. Bloqueie ou remova um acesso abaixo ou amplie seu plano.`}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setIsPlansModalOpen(true)}
                  className="px-3 py-1.5 rounded-md bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-semibold whitespace-nowrap shrink-0"
                >
                  Ampliar plano
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex-1 min-w-[220px] flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/70 text-[11px] text-slate-600 dark:text-slate-300 select-none">
                <KeyRound className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400 shrink-0" />
                <span>
                  Senha provisória padrão (1º acesso):{' '}
                  <strong className="font-mono text-slate-900 dark:text-white">
                    {DEFAULT_STAFF_TEMP_PASSWORD}
                  </strong>{' '}
                  <span className="text-slate-400 dark:text-slate-500">
                    — troca obrigatória ao entrar.
                  </span>
                </span>
              </div>

              <button
                type="submit"
                disabled={isCreatingStaff || isSelectedRoleFull}
                className="h-9 px-4 rounded-lg bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isCreatingStaff ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Liberando...</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>
                      {isSelectedRoleFull ? 'Limite do Plano Atingido' : 'Liberar Acesso'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Provisioned Staff List */}
          {staffMembers.length === 0 ? (
            <div className="py-5 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
              Nenhum profissional da equipe cadastrado ainda. Crie o primeiro acesso acima.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
              {staffMembers.map((member) => {
                const isBusy = busyStaffUid === member.uid;
                const isConfirmingRemove = confirmRemoveUid === member.uid;
                const statusDot = !member.active
                  ? 'bg-rose-500'
                  : member.mustChangePassword
                    ? 'bg-amber-500'
                    : 'bg-emerald-500';
                const statusText = !member.active
                  ? 'Bloqueado'
                  : member.mustChangePassword
                    ? 'Trocar senha no 1º acesso'
                    : 'Ativo';
                const statusColor = !member.active
                  ? 'text-rose-700 dark:text-rose-400'
                  : member.mustChangePassword
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-emerald-700 dark:text-emerald-400';

                return (
                  <div
                    key={member.uid}
                    className="px-4 py-3 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                          {member.name}
                        </span>
                        <span className="text-[11px] font-semibold text-teal-800 dark:text-cyan-400">
                          · {member.role === 'medico' ? 'Médico' : 'Recepção'}
                        </span>
                        {member.crm && (
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            ({member.crm})
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-mono truncate">{member.email}</span>
                        <span className={`inline-flex items-center gap-1.5 font-medium ${statusColor}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${statusDot}`} />
                          {statusText}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {isConfirmingRemove ? (
                        <>
                          <span className="text-[11px] font-medium text-rose-700 dark:text-rose-300 mr-1">
                            Remover acesso?
                          </span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRemoveStaff(member)}
                            className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold disabled:opacity-50"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmRemoveUid(null)}
                            className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            Cancelar
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={
                              isBusy ||
                              (!member.active &&
                                (member.role === 'medico' ? isDoctorsFull : isReceptionFull))
                            }
                            onClick={() => void handleToggleActive(member)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                              member.active
                                ? 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                                : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100'
                            }`}
                            title={
                              member.active
                                ? 'Pausar acesso imediatamente'
                                : (member.role === 'medico' ? isDoctorsFull : isReceptionFull)
                                  ? 'Limite de vagas ativas do plano atingido para este perfil'
                                  : 'Reativar acesso à clínica'
                            }
                          >
                            {member.active ? (
                              <>
                                <Lock className="w-3 h-3" />
                                <span>Bloquear</span>
                              </>
                            ) : (
                              <>
                                <Unlock className="w-3 h-3" />
                                <span>Reativar</span>
                              </>
                            )}
                          </button>

                          {onSendStaffPasswordReset && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSendReset(member)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-medium transition-colors disabled:opacity-50"
                              title="Enviar link de redefinição de senha para o e-mail do profissional"
                            >
                              <Mail className="w-3 h-3" />
                              <span>Redefinir senha</span>
                            </button>
                          )}

                          {onRemoveStaffMember && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmRemoveUid(member.uid)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors disabled:opacity-50"
                              title="Remover acesso da clínica"
                              aria-label={`Remover acesso de ${member.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
        </section>
      )}

      <form id="clinic-profile-form" onSubmit={handleSubmit} className="space-y-6">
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
      <PlansShowcaseModal
        isOpen={isPlansModalOpen}
        onClose={() => setIsPlansModalOpen(false)}
        isAuthenticated
      />
    </div>
  );
};
