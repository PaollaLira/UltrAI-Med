import { ClinicAppointment, ClinicProfile } from '../types/clinic';
import { UltrasoundSpecialty } from '../types/ultrasound';

function formatIsoToBr(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function getExamPrepInstruction(specialty: UltrasoundSpecialty | ''): string {
  switch (specialty) {
    case 'ABDOMEN':
      return 'Preparo: jejum de 6 a 8 horas (pode tomar pequenos goles de água se precisar de medicação).';
    case 'URINARY_KIDNEYS':
    case 'PELVIC_GYN':
    case 'OBSTETRIC_INITIAL':
      return 'Preparo: comparecer com a bexiga cheia (tomar cerca de 4 copos de água 1 hora antes do exame).';
    default:
      return 'Lembrete: traga documento com foto, pedido médico e exames anteriores, se tiver.';
  }
}

export function normalizeBrazilianWhatsAppDigits(rawPhone?: string): string | null {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length < 10) return null;
  if (digits.startsWith('55') && digits.length >= 12) {
    return digits;
  }
  return `55${digits}`;
}

export function buildAppointmentConfirmationMessage(
  apt: ClinicAppointment,
  examLabel: string,
  clinicProfile: ClinicProfile | null
): string {
  const clinicName = clinicProfile?.name || 'UltrAI Med Clínica';
  const prep = getExamPrepInstruction(apt.specialty);

  const lines = [
    `Olá, *${apt.patientName}*!`,
    `Confirmamos o seu agendamento na *${clinicName}*:`,
    '',
    `• Exame: ${examLabel}`,
    `• Data: ${formatIsoToBr(apt.scheduledDate)} às ${apt.scheduledTime}`,
    ...(apt.doctorName ? [`• Profissional: ${apt.doctorName}`] : []),
    ...(clinicProfile?.address ? [`• Endereço: ${clinicProfile.address}`] : []),
    '',
    prep,
    '',
    'Por favor, responda *SIM* para confirmar sua presença ou avise caso precise remarcar.',
  ];

  return lines.join('\n');
}

export function buildWhatsAppConfirmationHref(
  apt: ClinicAppointment,
  examLabel: string,
  clinicProfile: ClinicProfile | null
): string | null {
  const digits = normalizeBrazilianWhatsAppDigits(apt.patientPhone);
  if (!digits) return null;
  const msg = buildAppointmentConfirmationMessage(apt, examLabel, clinicProfile);
  return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
}
