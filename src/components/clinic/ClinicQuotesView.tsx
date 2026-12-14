import React, { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  CalendarPlus,
  Check,
  Copy,
  FileDown,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ClinicAppointment,
  ClinicPaymentType,
  ClinicProfile,
  ClinicQuote,
  ClinicQuoteItem,
  ClinicQuoteStatus,
  ClinicRole,
  CreateClinicQuoteInput,
  formatCurrencyBRL,
  getFutureIsoDate,
  getTodayIsoDate,
  resolveExamDefaultPrice,
} from '../../types/clinic';
import { UltrasoundSpecialty } from '../../types/ultrasound';
import { useLanguage } from '../../i18n/LanguageContext';

interface ClinicQuotesViewProps {
  clinicProfile: ClinicProfile | null;
  quotes: ClinicQuote[];
  appointments: ClinicAppointment[];
  activeRole: ClinicRole;
  onCreateQuote: (input: CreateClinicQuoteInput) => Promise<void>;
  onUpdateQuoteStatus: (quoteId: string, status: ClinicQuoteStatus) => Promise<void>;
  onDeleteQuote: (quoteId: string) => Promise<void>;
  onConvertQuoteToAppointment: (quote: ClinicQuote) => void;
}

type QuoteStageFilter = 'ALL' | 'ABERTO' | 'AGENDADO' | 'REALIZADO';

const SPECIALTY_OPTIONS: UltrasoundSpecialty[] = [
  'ABDOMEN',
  'URINARY_KIDNEYS',
  'PELVIC_GYN',
  'OBSTETRIC_INITIAL',
  'OBSTETRIC_SECOND_TRIMESTER',
  'OBSTETRIC_THIRD_TRIMESTER',
  'OBSTETRIC_MORPH_1ST',
  'OBSTETRIC_MORPH_2ND',
  'CERVICOMETRY',
  'THYROID',
  'CERVICAL',
  'BREAST',
  'AXILLAE',
  'VASCULAR_DOPPLER',
  'SOFT_TISSUES',
  'POCUS_FAST',
  'OCULAR',
  'MSK_SHOULDER',
  'MSK_KNEE',
  'MSK_WRIST',
  'MSK_HAND',
  'MSK_ELBOW',
  'MSK_HIP',
  'MSK_ANKLE',
  'MSK_FOOT',
];

function formatDateBR(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function getEffectiveStage(
  quote: ClinicQuote,
  appointmentById: Map<string, ClinicAppointment>
): 'ABERTO' | 'AGENDADO' | 'REALIZADO' {
  if (quote.status === 'REALIZADO') return 'REALIZADO';
  if (quote.convertedAppointmentId) {
    const linked = appointmentById.get(quote.convertedAppointmentId);
    if (linked && (linked.status === 'LAUDADO' || linked.status === 'ENTREGUE')) {
      return 'REALIZADO';
    }
  }
  if (quote.status === 'CONVERTIDO') return 'AGENDADO';
  return 'ABERTO';
}

const STAGE_STYLE: Record<'ABERTO' | 'AGENDADO' | 'REALIZADO', string> = {
  ABERTO: 'text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/70',
  AGENDADO: 'text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/70',
  REALIZADO: 'text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70',
};

export const ClinicQuotesView: React.FC<ClinicQuotesViewProps> = ({
  clinicProfile,
  quotes,
  appointments,
  activeRole,
  onCreateQuote,
  onUpdateQuoteStatus,
  onDeleteQuote,
  onConvertQuoteToAppointment,
}) => {
  const { t } = useLanguage();
  const [stageFilter, setStageFilter] = useState<QuoteStageFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // New Quote form state
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [patientCpf, setPatientCpf] = useState('');
  const [paymentType, setPaymentType] = useState<ClinicPaymentType>('particular');
  const [insuranceName, setInsuranceName] = useState('');
  const [validUntil, setValidUntil] = useState(getFutureIsoDate(15));
  const [discountStr, setDiscountStr] = useState('0');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<ClinicQuoteItem[]>([]);
  const [selectedSpecialty, setSelectedSpecialty] = useState<UltrasoundSpecialty | ''>('');
  const [customExamPrice, setCustomExamPrice] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const isManager = activeRole === 'gestor';
  const todayIso = getTodayIsoDate();

  const appointmentById = useMemo(() => {
    const map = new Map<string, ClinicAppointment>();
    for (const apt of appointments) {
      map.set(apt.appointmentId, apt);
    }
    return map;
  }, [appointments]);

  // Exclude legacy RECUSADO quotes from active view since Aprovados/Recusados were removed
  const activeQuotes = useMemo(
    () => quotes.filter((q) => q.status !== 'RECUSADO'),
    [quotes]
  );

  const openNewQuoteModal = () => {
    setPatientName('');
    setPatientPhone('');
    setPatientCpf('');
    setPaymentType('particular');
    setInsuranceName('');
    setValidUntil(getFutureIsoDate(15));
    setDiscountStr('0');
    setNotes('Valores sujeitos à confirmação no agendamento. Informar preparo no ato da marcação.');
    setSelectedSpecialty('');
    setCustomExamPrice('');
    setItems([]);
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSelectSpecialty = (raw: string) => {
    if (!raw) {
      setSelectedSpecialty('');
      setCustomExamPrice('');
      return;
    }
    const spec = raw as UltrasoundSpecialty;
    setSelectedSpecialty(spec);
    setCustomExamPrice(String(resolveExamDefaultPrice(spec, clinicProfile?.examPrices)));
  };

  const handleAddItem = () => {
    if (!selectedSpecialty || items.length >= 15) return;
    const parsedPrice = Number(customExamPrice.replace(',', '.'));
    const safePrice = Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 0;
    const desc = t.specialties[selectedSpecialty] || 'Ultrassonografia';
    setItems((prev) => [
      ...prev,
      {
        id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        specialty: selectedSpecialty,
        description: desc,
        price: Number(safePrice.toFixed(2)),
      },
    ]);
    // Reset add-exam controls back to blank/zeroed
    setSelectedSpecialty('');
    setCustomExamPrice('');
  };

  const handleUpdateItemPrice = (id: string, raw: string) => {
    const parsed = Number(raw.replace(',', '.'));
    const safe = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, price: safe } : it)));
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const subtotal = useMemo(
    () => items.reduce((acc, it) => acc + (Number.isFinite(it.price) ? it.price : 0), 0),
    [items]
  );
  const parsedDiscount = Math.max(
    0,
    Math.min(subtotal, Number(discountStr.replace(',', '.')) || 0)
  );
  const finalTotal = Math.max(0, subtotal - parsedDiscount);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientName.trim()) {
      setFormError('Informe o nome do paciente.');
      return;
    }
    if (items.length === 0) {
      setFormError('Adicione pelo menos um exame ao orçamento.');
      return;
    }
    setFormError(null);
    setIsSaving(true);
    try {
      await onCreateQuote({
        patientName: patientName.trim(),
        patientPhone: patientPhone.trim(),
        patientCpf: patientCpf.trim(),
        paymentType,
        insuranceName: paymentType === 'convenio' ? insuranceName.trim() : '',
        items,
        discount: parsedDiscount,
        validUntil,
        status: 'ENVIADO',
        notes: notes.trim(),
        createdByRole: activeRole,
      });
      setIsModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar orçamento.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyWhatsAppText = async (quote: ClinicQuote) => {
    const lines = [
      `*${clinicProfile?.name || 'UltrAI Med Clínica'}* — Orçamento de Exames`,
      `Paciente: ${quote.patientName}`,
      '',
      ...quote.items.map((it) => `• ${it.description}: ${formatCurrencyBRL(it.price)}`),
      '',
      ...(quote.discount > 0
        ? [
            `Subtotal: ${formatCurrencyBRL(quote.subtotal)}`,
            `Desconto: -${formatCurrencyBRL(quote.discount)}`,
          ]
        : []),
      `*Total: ${formatCurrencyBRL(quote.total)}*`,
      `Validade: ${formatDateBR(quote.validUntil)}`,
      ...(quote.notes ? ['', quote.notes] : []),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedId(quote.quoteId);
      setTimeout(() => setCopiedId(null), 2200);
    } catch {
      // Fallback ignored gracefully
    }
  };

  const handleDownloadQuotePdf = (quote: ClinicQuote) => {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const clinicName = clinicProfile?.name || 'UltrAI Med Clínica';
    let y = 18;

    if (clinicProfile?.logoDataUrl) {
      try {
        const format = clinicProfile.logoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
        doc.addImage(clinicProfile.logoDataUrl, format, 15, 12, 28, 14);
      } catch {
        // Continue without logo if invalid format
      }
    }

    const headerX = clinicProfile?.logoDataUrl ? 48 : 15;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(clinicName, headerX, y);
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    const details = [clinicProfile?.cnpj ? `CNPJ: ${clinicProfile.cnpj}` : '', clinicProfile?.phone]
      .filter(Boolean)
      .join(' · ');
    if (details) {
      doc.text(details, headerX, y);
      y += 4;
    }
    if (clinicProfile?.address) {
      doc.text(clinicProfile.address, headerX, y);
    }

    y = 34;
    doc.setDrawColor(226, 232, 240);
    doc.line(15, y, 195, y);
    y += 9;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 118, 110);
    doc.text('ORÇAMENTO DE EXAMES DE ULTRASSONOGRAFIA', 15, y);
    y += 8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    doc.text(`Paciente: ${quote.patientName}`, 15, y);
    doc.text(`Validade: ${formatDateBR(quote.validUntil)}`, 145, y);
    y += 5.5;
    if (quote.patientPhone || quote.patientCpf) {
      const info = [
        quote.patientPhone ? `Telefone: ${quote.patientPhone}` : '',
        quote.patientCpf ? `CPF: ${quote.patientCpf}` : '',
      ]
        .filter(Boolean)
        .join('   |   ');
      doc.text(info, 15, y);
      y += 5.5;
    }
    doc.text(
      `Modalidade: ${
        quote.paymentType === 'convenio'
          ? `Convênio${quote.insuranceName ? ` (${quote.insuranceName})` : ''}`
          : 'Particular'
      }`,
      15,
      y
    );
    y += 9;

    // Table header
    doc.setFillColor(241, 245, 249);
    doc.rect(15, y - 4.5, 180, 7.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text('Exame / Procedimento', 18, y);
    doc.text('Valor', 192, y, { align: 'right' });
    y += 8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    for (const item of quote.items) {
      doc.text(item.description, 18, y);
      doc.text(formatCurrencyBRL(item.price), 192, y, { align: 'right' });
      y += 6.5;
      doc.setDrawColor(241, 245, 249);
      doc.line(15, y - 2, 195, y - 2);
    }

    y += 4;
    if (quote.discount > 0) {
      doc.setFontSize(9.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`Subtotal: ${formatCurrencyBRL(quote.subtotal)}`, 192, y, { align: 'right' });
      y += 5.5;
      doc.text(`Desconto: -${formatCurrencyBRL(quote.discount)}`, 192, y, { align: 'right' });
      y += 6.5;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 118, 110);
    doc.text(`Total: ${formatCurrencyBRL(quote.total)}`, 192, y, { align: 'right' });
    y += 12;

    if (quote.notes) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);
      doc.text('Observações:', 15, y);
      y += 5;
      doc.setFont('helvetica', 'normal');
      const wrapped = doc.splitTextToSize(quote.notes, 180);
      doc.text(wrapped, 15, y);
    }

    const safePatient = quote.patientName
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .slice(0, 35);
    doc.save(`Orcamento_${safePatient || 'Paciente'}.pdf`);
  };

  const filteredQuotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeQuotes.filter((item) => {
      const stage = getEffectiveStage(item, appointmentById);
      if (stageFilter !== 'ALL' && stage !== stageFilter) return false;
      if (!q) return true;
      const hay = [
        item.patientName,
        item.patientPhone,
        item.patientCpf,
        ...item.items.map((i) => i.description),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [activeQuotes, appointmentById, stageFilter, searchQuery]);

  const metrics = useMemo(() => {
    let totalQuoted = 0;
    let openCount = 0;
    let openTotal = 0;
    let scheduledCount = 0;
    let realizedCount = 0;
    let realizedTotal = 0;

    for (const quote of activeQuotes) {
      totalQuoted += quote.total;
      const stage = getEffectiveStage(quote, appointmentById);
      if (stage === 'ABERTO') {
        openCount += 1;
        openTotal += quote.total;
      } else if (stage === 'AGENDADO') {
        scheduledCount += 1;
      } else if (stage === 'REALIZADO') {
        realizedCount += 1;
        realizedTotal += quote.total;
      }
    }

    return {
      totalCount: activeQuotes.length,
      totalQuoted,
      openCount,
      openTotal,
      scheduledCount,
      realizedCount,
      realizedTotal,
    };
  }, [activeQuotes, appointmentById]);

  const handleStageSelectChange = async (
    quote: ClinicQuote,
    nextStage: 'ABERTO' | 'AGENDADO' | 'REALIZADO'
  ) => {
    const mappedStatus: ClinicQuoteStatus =
      nextStage === 'REALIZADO'
        ? 'REALIZADO'
        : nextStage === 'AGENDADO'
          ? 'CONVERTIDO'
          : 'ENVIADO';
    await onUpdateQuoteStatus(quote.quoteId, mappedStatus);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <span className="text-xs font-semibold text-teal-700 dark:text-cyan-400">
            Recepção e Gestão Comercial
          </span>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Orçamentos de Exames
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Monte propostas rápidas com múltiplos exames, copie para o WhatsApp, gere PDF com sua logo ou converta direto em agendamento.
          </p>
        </div>

        <button
          type="button"
          onClick={openNewQuoteModal}
          className="px-4 py-2 rounded-lg bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Novo Orçamento</span>
        </button>
      </div>

      {/* KPI Strip: Values for Gestor, Counts-only for Recepção */}
      {isManager ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-xs text-slate-500 dark:text-slate-400">Total Orçado</span>
            <p className="font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-white mt-1">
              {formatCurrencyBRL(metrics.totalQuoted)}
            </p>
            <span className="text-[11px] text-slate-400">
              {metrics.totalCount} orçamento(s) registrado(s)
            </span>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-xs text-slate-500 dark:text-slate-400">Em Aberto</span>
            <p className="font-mono tabular-nums text-xl font-bold text-amber-700 dark:text-amber-300 mt-1">
              {formatCurrencyBRL(metrics.openTotal)}
            </p>
            <span className="text-[11px] text-slate-400">
              {metrics.openCount} aguardando retorno · {metrics.scheduledCount} agendado(s)
            </span>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-xs text-slate-500 dark:text-slate-400">Realizados</span>
            <p className="font-mono tabular-nums text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
              {formatCurrencyBRL(metrics.realizedTotal)}
            </p>
            <span className="text-[11px] text-slate-400">
              {metrics.realizedCount} convertido(s) em exame realizado
            </span>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Orçamentos em Aberto
            </span>
            <p className="font-mono tabular-nums text-2xl font-bold text-amber-700 dark:text-amber-300 mt-1">
              {metrics.openCount}
            </p>
            <span className="text-[11px] text-slate-400">
              aguardando retorno do paciente
            </span>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Orçamentos Agendados
            </span>
            <p className="font-mono tabular-nums text-2xl font-bold text-blue-700 dark:text-blue-400 mt-1">
              {metrics.scheduledCount}
            </p>
            <span className="text-[11px] text-slate-400">
              já marcados na agenda da clínica
            </span>
          </div>
        </div>
      )}

      {/* Filters Bar (Aprovados e Recusados removidos) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
        <div className="inline-flex flex-wrap rounded-lg bg-slate-100 dark:bg-slate-800 p-1 gap-1">
          {(
            [
              { id: 'ALL', label: 'Todos' },
              { id: 'ABERTO', label: 'Em Aberto' },
              { id: 'AGENDADO', label: 'Agendados' },
              { id: 'REALIZADO', label: 'Realizados' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStageFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                stageFilter === tab.id
                  ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-cyan-300 shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar paciente ou exame..."
            className="w-full pl-9 pr-8 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              aria-label="Limpar busca"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Quotes Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filteredQuotes.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <FileSpreadsheet className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              Nenhum orçamento encontrado
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Clique em &ldquo;Novo Orçamento&rdquo; para cotar exames e enviar ao paciente.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Paciente</th>
                  <th className="py-3 px-4">Exames Cotados</th>
                  <th className="py-3 px-4">Validade</th>
                  <th className="py-3 px-4 pr-6 text-right">Total</th>
                  <th className="py-3 px-4">Situação</th>
                  <th className="py-3 px-4 text-left">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredQuotes.map((quote) => {
                  const stage = getEffectiveStage(quote, appointmentById);
                  const isExpired =
                    stage === 'ABERTO' && Boolean(quote.validUntil) && quote.validUntil < todayIso;
                  const isConfirmDel = confirmDeleteId === quote.quoteId;
                  return (
                    <tr
                      key={quote.quoteId}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-3 px-4 align-top">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {quote.patientName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {[
                            quote.patientPhone,
                            quote.paymentType === 'convenio'
                              ? quote.insuranceName || 'Convênio'
                              : 'Particular',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </td>

                      <td className="py-3 px-4 align-top max-w-xs">
                        <ul className="space-y-0.5 text-slate-700 dark:text-slate-300">
                          {quote.items.map((it) => (
                            <li key={it.id} className="truncate">
                              {it.description}{' '}
                              <span className="font-mono tabular-nums text-[11px] text-slate-400">
                                ({formatCurrencyBRL(it.price)})
                              </span>
                            </li>
                          ))}
                        </ul>
                      </td>

                      <td className="py-3 px-4 align-top whitespace-nowrap font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        <span>{formatDateBR(quote.validUntil)}</span>
                        {isExpired && (
                          <span className="block font-sans text-[11px] font-semibold text-rose-600 dark:text-rose-400 mt-0.5">
                            Vencido
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 pr-6 align-top whitespace-nowrap text-right">
                        <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                          {formatCurrencyBRL(quote.total)}
                        </span>
                        {quote.discount > 0 && (
                          <span className="block font-mono tabular-nums text-[11px] text-emerald-700 dark:text-emerald-400">
                            -{formatCurrencyBRL(quote.discount)} desc.
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <select
                          value={stage}
                          onChange={(e) =>
                            void handleStageSelectChange(
                              quote,
                              e.target.value as 'ABERTO' | 'AGENDADO' | 'REALIZADO'
                            )
                          }
                          className={`bg-white dark:bg-slate-900 border rounded-md px-2 py-1 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-teal-600/30 cursor-pointer ${STAGE_STYLE[stage]}`}
                          aria-label="Alterar situação do orçamento"
                        >
                          <option
                            value="ABERTO"
                            className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                          >
                            Em Aberto
                          </option>
                          <option
                            value="AGENDADO"
                            className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                          >
                            Agendado
                          </option>
                          <option
                            value="REALIZADO"
                            className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                          >
                            Realizado
                          </option>
                        </select>
                      </td>

                      <td className="py-3 px-4 align-top whitespace-nowrap text-left">
                        {isConfirmDel ? (
                          <div className="flex items-center justify-start gap-2 text-[11px]">
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteQuote(quote.quoteId);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 rounded bg-rose-600 text-white font-semibold"
                            >
                              Excluir
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-start gap-1.5">
                            {stage === 'ABERTO' && (
                              <button
                                type="button"
                                onClick={() => onConvertQuoteToAppointment(quote)}
                                className="px-2.5 py-1.5 rounded-md bg-teal-800 hover:bg-teal-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                                title="Transformar orçamento em agendamento"
                              >
                                <CalendarPlus className="w-3.5 h-3.5" />
                                <span>Agendar</span>
                              </button>
                            )}
                            {stage === 'ABERTO' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyWhatsAppText(quote)}
                                  className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-medium inline-flex items-center gap-1"
                                  title="Copiar resumo formatado para WhatsApp"
                                >
                                  {copiedId === quote.quoteId ? (
                                    <>
                                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                                      <span>Copiado</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3.5 h-3.5" />
                                      <span>Copiar</span>
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDownloadQuotePdf(quote)}
                                  className="px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-medium inline-flex items-center gap-1"
                                  title="Baixar orçamento em PDF"
                                >
                                  <FileDown className="w-3.5 h-3.5" />
                                  <span>PDF</span>
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(quote.quoteId)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                              title="Excluir orçamento"
                              aria-label="Excluir orçamento"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Quote Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Novo orçamento"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl max-h-[90dvh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 sticky top-0 bg-white dark:bg-slate-900 z-10">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Novo Orçamento de Exames
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nome do Paciente *
                  </label>
                  <input
                    type="text"
                    required
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    placeholder="Ex: Ana Paula Ferreira"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Telefone / WhatsApp
                  </label>
                  <input
                    type="tel"
                    value={patientPhone}
                    onChange={(e) => setPatientPhone(e.target.value)}
                    placeholder="(00) 99999-0000"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Modalidade
                  </label>
                  <select
                    value={paymentType}
                    onChange={(e) => setPaymentType(e.target.value as ClinicPaymentType)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="particular">Particular</option>
                    <option value="convenio">Convênio</option>
                  </select>
                </div>
                {paymentType === 'convenio' ? (
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Convênio
                    </label>
                    <input
                      type="text"
                      value={insuranceName}
                      onChange={(e) => setInsuranceName(e.target.value)}
                      placeholder="Ex: Unimed"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      CPF (opcional)
                    </label>
                    <input
                      type="text"
                      value={patientCpf}
                      onChange={(e) => setPatientCpf(e.target.value)}
                      placeholder="000.000.000-00"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
                    />
                  </div>
                )}
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Válido até
                  </label>
                  <input
                    type="date"
                    required
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
                  />
                </div>
              </div>

              {/* Add Exam Row (starts zeroed/blank) */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Adicionar Exames ao Orçamento
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <select
                    value={selectedSpecialty}
                    onChange={(e) => handleSelectSpecialty(e.target.value)}
                    className="sm:col-span-6 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Selecione um exame...</option>
                    {SPECIALTY_OPTIONS.map((spec) => (
                      <option key={spec} value={spec}>
                        {t.specialties[spec]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={customExamPrice}
                    onChange={(e) => setCustomExamPrice(e.target.value)}
                    placeholder="Valor (R$)"
                    className="sm:col-span-3 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={handleAddItem}
                    disabled={!selectedSpecialty}
                    className="sm:col-span-3 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Incluir</span>
                  </button>
                </div>

                {/* Items List */}
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden mt-2">
                  {items.length === 0 ? (
                    <div className="p-4 text-center text-slate-400">
                      Nenhum exame adicionado. Selecione acima e clique em Incluir.
                    </div>
                  ) : (
                    items.map((item) => (
                      <div
                        key={item.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 bg-slate-50/50 dark:bg-slate-950/30"
                      >
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate flex-1">
                          {item.description}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-slate-400">R$</span>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={item.price}
                            onChange={(e) => handleUpdateItemPrice(item.id, e.target.value)}
                            className="w-24 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.id)}
                            className="p-1 text-slate-400 hover:text-rose-600"
                            aria-label={`Remover ${item.description}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Totals & Discount */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end pt-2 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Desconto (R$)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={discountStr}
                    onChange={(e) => setDiscountStr(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono tabular-nums"
                  />
                </div>
                <div className="text-right sm:text-left">
                  <span className="block text-[11px] text-slate-500">Subtotal</span>
                  <span className="font-mono tabular-nums text-sm font-semibold text-slate-700 dark:text-slate-300">
                    {formatCurrencyBRL(subtotal)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="block text-[11px] text-slate-500">Valor Final</span>
                  <span className="font-mono tabular-nums text-lg font-bold text-teal-800 dark:text-cyan-300">
                    {formatCurrencyBRL(finalTotal)}
                  </span>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Observações / Condições de Pagamento
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              {formError && (
                <p className="text-rose-600 dark:text-rose-400 font-medium">{formError}</p>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 rounded-lg bg-teal-800 hover:bg-teal-700 text-white font-semibold disabled:opacity-50"
                >
                  {isSaving ? 'Salvando...' : 'Salvar Orçamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
