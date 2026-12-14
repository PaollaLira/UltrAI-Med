import { FirebaseError, getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { OperationType, auth, db, handleFirestoreError } from '../lib/firebase';
import {
  ClinicPlanLimits,
  ClinicStaffMember,
  ClinicStaffRole,
  CreateClinicStaffInput,
} from '../types/clinic';

const PROVISIONER_APP_NAME = 'clinic-staff-provisioner';

function getStaffProvisionerAuth() {
  const existing = getApps().find((a) => a.name === PROVISIONER_APP_NAME);
  const provisionerApp = existing ?? initializeApp(firebaseConfig, PROVISIONER_APP_NAME);
  return getAuth(provisionerApp);
}

function timestampToIso(value: unknown): string | undefined {
  if (!value) return undefined;
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return undefined;
    }
  }
  if (typeof value === 'string') return value;
  return undefined;
}

function mapDocToStaffMember(data: Record<string, unknown>): ClinicStaffMember {
  const role: ClinicStaffRole = data.role === 'recepcao' ? 'recepcao' : 'medico';
  return {
    uid: String(data.uid || ''),
    clinicId: String(data.clinicId || ''),
    ownerUid: String(data.ownerUid || ''),
    email: String(data.email || ''),
    name: String(data.name || ''),
    role,
    crm: String(data.crm || ''),
    active: Boolean(data.active),
    mustChangePassword: Boolean(data.mustChangePassword),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function mapProvisioningError(error: unknown): string {
  const code = error instanceof FirebaseError ? error.code : '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'Este e-mail já está em uso no UltrAI Med. Use um e-mail exclusivo para liberar o acesso deste profissional na clínica.';
    case 'auth/invalid-email':
      return 'Informe um endereço de e-mail válido.';
    case 'auth/weak-password':
      return 'A senha provisória deve ter pelo menos 6 caracteres.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas em sequência. Aguarde alguns instantes e tente novamente.';
    case 'auth/network-request-failed':
      return 'Sem conexão com a internet. Verifique a rede e tente novamente.';
    default:
      return error instanceof Error && error.message
        ? error.message
        : 'Não foi possível liberar o acesso do profissional. Tente novamente.';
  }
}

class ClinicStaffService {
  public subscribeClinicStaff(
    clinicId: string,
    ownerUid: string,
    onData: (members: ClinicStaffMember[]) => void,
    onError?: (error: unknown) => void
  ): () => void {
    const path = 'clinic_memberships';
    const ref = collection(db, 'clinic_memberships');
    const q = query(
      ref,
      where('ownerUid', '==', ownerUid),
      where('clinicId', '==', clinicId),
      limit(60)
    );

    return onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => mapDocToStaffMember(d.data() as Record<string, unknown>))
          .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
        onData(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (formatted) {
          onError?.(formatted);
        }
      }
    );
  }

  private async assertSeatAvailable(
    clinicId: string,
    ownerUid: string,
    role: ClinicStaffRole,
    planLimits?: Pick<ClinicPlanLimits, 'label' | 'maxDoctors' | 'maxReceptionists'>,
    ignoreMemberUid?: string
  ): Promise<void> {
    if (!planLimits) return;
    const ref = collection(db, 'clinic_memberships');
    const q = query(
      ref,
      where('ownerUid', '==', ownerUid),
      where('clinicId', '==', clinicId),
      limit(60)
    );
    const snap = await getDocs(q);
    let activeCount = 0;
    for (const item of snap.docs) {
      const data = item.data() as Record<string, unknown>;
      const uid = String(data.uid || item.id);
      if (ignoreMemberUid && uid === ignoreMemberUid) continue;
      if (Boolean(data.active) && data.role === role) {
        activeCount += 1;
      }
    }
    const maxAllowed =
      role === 'medico' ? planLimits.maxDoctors : planLimits.maxReceptionists;
    if (activeCount >= maxAllowed) {
      const rolePlural =
        role === 'medico'
          ? maxAllowed === 1
            ? 'médico laudador'
            : 'médicos laudadores'
          : maxAllowed === 1
            ? 'acesso de recepção'
            : 'acessos de recepção';
      throw new Error(
        `Limite do plano ${planLimits.label} atingido (${activeCount}/${maxAllowed} ${rolePlural} ativo${maxAllowed === 1 ? '' : 's'}). Bloqueie ou remova um acesso existente ou amplie o plano da clínica.`
      );
    }
  }

  public async createClinicStaffMember(
    clinicId: string,
    ownerUid: string,
    input: CreateClinicStaffInput,
    planLimits?: Pick<ClinicPlanLimits, 'label' | 'maxDoctors' | 'maxReceptionists'>
  ): Promise<{ member: ClinicStaffMember; tempPassword: string }> {
    const cleanName = input.name.trim().slice(0, 120);
    const normalizedEmail = input.email.trim().toLowerCase().slice(0, 160);
    const role: ClinicStaffRole = input.role === 'recepcao' ? 'recepcao' : 'medico';
    const cleanCrm = role === 'medico' ? (input.crm || '').trim().toUpperCase().slice(0, 40) : '';
    const tempPassword = input.tempPassword.trim();

    if (cleanName.length < 2) {
      throw new Error('Informe o nome completo do profissional (mínimo 2 caracteres).');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      throw new Error('Informe um endereço de e-mail válido.');
    }
    if (tempPassword.length < 6) {
      throw new Error('A senha provisória deve ter pelo menos 6 caracteres.');
    }

    // Validate active seat quota BEFORE provisioning a Firebase Auth user
    await this.assertSeatAvailable(clinicId, ownerUid, role, planLimits);

    const provisionerAuth = getStaffProvisionerAuth();
    let createdUid = '';

    try {
      const cred = await createUserWithEmailAndPassword(
        provisionerAuth,
        normalizedEmail,
        tempPassword
      );
      createdUid = cred.user.uid;
      await updateProfile(cred.user, { displayName: cleanName }).catch(() => undefined);
    } catch (error) {
      throw new Error(mapProvisioningError(error));
    } finally {
      await signOut(provisionerAuth).catch(() => undefined);
    }

    const path = `clinic_memberships/${createdUid}`;
    const docRef = doc(db, 'clinic_memberships', createdUid);
    const payload = {
      uid: createdUid,
      clinicId,
      ownerUid,
      email: normalizedEmail,
      name: cleanName,
      role,
      crm: cleanCrm,
      active: true,
      mustChangePassword: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(docRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    return {
      member: {
        uid: createdUid,
        clinicId,
        ownerUid,
        email: normalizedEmail,
        name: cleanName,
        role,
        crm: cleanCrm,
        active: true,
        mustChangePassword: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      tempPassword,
    };
  }

  public async setStaffMemberActive(
    memberUid: string,
    active: boolean,
    quotaCheck?: {
      clinicId: string;
      ownerUid: string;
      role: ClinicStaffRole;
      planLimits: Pick<ClinicPlanLimits, 'label' | 'maxDoctors' | 'maxReceptionists'>;
    }
  ): Promise<void> {
    if (active && quotaCheck) {
      await this.assertSeatAvailable(
        quotaCheck.clinicId,
        quotaCheck.ownerUid,
        quotaCheck.role,
        quotaCheck.planLimits,
        memberUid
      );
    }
    const path = `clinic_memberships/${memberUid}`;
    const docRef = doc(db, 'clinic_memberships', memberUid);
    try {
      await updateDoc(docRef, {
        active: Boolean(active),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  public async sendStaffPasswordReset(email: string): Promise<void> {
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      throw new Error('E-mail inválido para redefinição de senha.');
    }
    try {
      auth.languageCode = 'pt-BR';
      await sendPasswordResetEmail(auth, normalizedEmail);
    } catch (error) {
      throw new Error(mapProvisioningError(error));
    }
  }

  public async removeClinicStaffMember(memberUid: string): Promise<void> {
    const path = `clinic_memberships/${memberUid}`;
    const docRef = doc(db, 'clinic_memberships', memberUid);
    try {
      await deleteDoc(docRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }
}

export const clinicStaffService = new ClinicStaffService();
