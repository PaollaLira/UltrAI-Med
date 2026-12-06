import React, { useEffect, useRef, useState } from 'react';
import { toJpeg } from 'html-to-image';
import {
  Download,
  Loader2,
  Sparkles,
  CheckCircle2,
  ArrowLeft,
  Film,
  Volume2,
  Subtitles,
  Music,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Clapperboard,
  Zap,
} from 'lucide-react';
import { TopNavBar } from '../common/TopNavBar';
import { FindingInputArea } from '../forms/FindingInputArea';
import { UltrasoundViewer } from '../viewer/UltrasoundViewer';
import { StructuredReportView } from '../report/StructuredReportView';
import { MeasurementsReferenceView } from '../measurements/MeasurementsReferenceView';
import { RadiologyChatbot } from '../chat/RadiologyChatbot';
import { ExamMeasurement, UltrasoundExam } from '../../types/ultrasound';
import { Patient } from '../../types/patient';
import { StandardizedRadiologyReport } from '../../types/report';
import { AuthSession } from '../../types/auth';
import { ChatMessage } from '../../types/chat';

const DEMO_SESSION: AuthSession = {
  accountId: 'demo-reels',
  name: 'Dra. Ana Paula Costa',
  email: 'contato.ultraimed@gmail.com',
  crm: 'CRM-SP 142890',
  isStudent: false,
  subscriptionStatus: 'trial',
  daysRemaining: 7,
};

const DEMO_PATIENT: Patient = {
  id: 'pat-demo',
  name: 'Maria Clara Oliveira',
  age: 42,
  gender: 'F',
  cpf: '•••.458.912-••',
  birthDate: '14/05/1984',
};

const DEMO_REPORT: StandardizedRadiologyReport = {
  examId: 'exam-demo-reels',
  createdAt: new Date().toISOString(),
  radiologistName: 'Dra. Ana Paula Costa',
  crm: 'CRM-SP 142890',
  isStudent: false,
  technique: {
    protocolName: 'Ultrassonografia de Abdome Total',
    transducerType: 'Convexo Multifrequencial (2.0 a 5.5 MHz)',
  },
  findings: [
    {
      region: 'Fígado',
      description:
        'Dimensões normais, contornos regulares e ecotextura parenquimatosa homogênea, sem lesões focais detectáveis.',
      measurements: 'Lobo direito: 13,4 cm',
    },
    {
      region: 'Vesícula Biliar',
      description:
        'Normodistendida, paredes finas e regulares (2 mm), conteúdo anecoico homogêneo, sem cálculos ou lama biliar.',
      measurements: 'Eixo transverso: 1,2 cm',
    },
    {
      region: 'Vias Biliares e Pâncreas',
      description:
        'Vias biliares intra e extra-hepáticas de calibre preservado. Pâncreas com contornos e ecotextura habituais.',
    },
    {
      region: 'Rins e Baço',
      description:
        'Rins tópicos com relação corticomedular preservada, sem litíase ou hidronefrose. Baço homogêneo.',
    },
  ],
  diagnosticImpression: {
    primaryDiagnosis:
      'Exame ultrassonográfico de abdome total dentro dos limites da normalidade.',
    differentialDiagnoses: [],
  },
  medicalLiterature: [
    {
      guidelineOrStudy: 'Manual de Ultrassonografia Abdominal',
      organizationOrJournal: 'Chammas & Cerri / CBR',
      year: 2023,
      summaryOfEvidence:
        'Padronização da avaliação ecográfica hepática, biliar e renal em adultos.',
    },
  ],
};

const DEMO_EXAM: UltrasoundExam = {
  id: 'exam-demo-reels',
  patientId: 'pat-demo',
  specialty: 'ABDOMEN',
  status: 'REPORTED',
  transducer: 'CONVEX',
  manualFindingText:
    'Fígado homogêneo (13,4 cm). Vesícula biliar normodistendida (1,2 cm), paredes finas, sem cálculos.',
};

const DEMO_CHAT_PHOTO_MESSAGES: ChatMessage[] = [
  {
    id: 'reels-photo-1',
    role: 'user',
    text: 'O que você vê nesta imagem? Há sinais de cálculo ou colecistite?',
    timestamp: '14:32',
    attachedImage: true,
    imagePreview: '/assets/reels/sample-usg-scan.jpg',
  },
  {
    id: 'reels-photo-2',
    role: 'model',
    text: 'Vesícula biliar distendida, conteúdo anecoico homogêneo e paredes finas (2 mm).\n• Sem cálculos ou sombra acústica\n• Sem sinais de colecistite aguda',
    timestamp: '14:32',
  },
];

const DEMO_CHAT_REASONING_MESSAGES: ChatMessage[] = [
  {
    id: 'reels-reason-1',
    role: 'user',
    text: 'Como descrever este achado no laudo e qual o limite de normalidade da parede?',
    timestamp: '14:33',
  },
  {
    id: 'reels-reason-2',
    role: 'model',
    text: 'Sugestão padronizada (CBR):\n"Vesícula biliar tópica, normodistendida, de paredes finas e regulares (< 3 mm), conteúdo anecoico homogêneo, sem imagens calculosas ou líquido perivesicular."\n\n• Espessura normal da parede: até 3 mm em jejum\n• Sinal de Murphy ultrassonográfico: pesquisar se houver dor em HCD',
    timestamp: '14:33',
  },
];

const DEFAULT_REELS_SCRIPTS: string[] = [
  'Chega de perder tempo digitando laudo! No UltrAI Med, você cria laudos por foto do monitor ou digitando seus achados.',
  'Se enviar a foto, nossa IA especializada já lê paciente, medidas e achados na hora.',
  'Em segundos, o laudo sai completo, padronizado na literatura médica e pronto para editar, copiar ou exportar em PDF.',
  'E você ainda tem calculadoras e valores de referência adulto, pediátrico e fetal sempre na palma da mão.',
  'Bateu dúvida em uma imagem? Mande no chat e discuta o caso na hora com uma IA especialista em ultrassonografia.',
  'UltrAI Med no celular e computador. Teste grátis por 7 dias no link abaixo!',
];

const SCENE_LABELS: string[] = [
  'Bloco 1 (3 cortes) — Médica Cansada + Foto no Monitor (Flash) + App',
  'Bloco 2 (1 corte) — Leitura da Foto + Scanner IA Laser',
  'Bloco 3 (2 cortes) — Laudo Completo + Impressão & Literatura CBR',
  'Bloco 4 (2 cortes) — Calculadoras Adulto + Referências Fetal',
  'Bloco 5 (3 cortes) — Médica no Celular + Chat com Foto + Raciocínio Clínico',
  'Bloco 6 (2 cortes) — Médica Sorrindo (Celular e Notebook) + Capa 7 Dias Grátis',
];

const VOICE_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'Zephyr', label: 'Feminina vibrante e ágil (Recomendada)' },
  { id: 'Kore', label: 'Feminina confiante e firme' },
  { id: 'Puck', label: 'Masculina dinâmica' },
  { id: 'Fenrir', label: 'Masculina grave e firme' },
];

interface PhoneFrameProps {
  children: React.ReactNode;
}

const PhoneFrame: React.FC<PhoneFrameProps> = ({ children }) => {
  // Renders the real UltrAI Med mobile UI at a natural 440px width and scales cleanly into 322x476
  return (
    <div className="relative mx-auto w-[322px] h-[476px] rounded-[30px] border-[5px] border-slate-700/90 bg-slate-950 shadow-[0_24px_60px_-15px_rgba(6,182,212,0.35)] overflow-hidden">
      <div className="absolute top-1.5 left-1/2 -translate-x-1/2 w-20 h-3.5 rounded-full bg-black z-30 pointer-events-none" />
      <div
        className="origin-top-left w-[440px] h-[650px] overflow-hidden bg-slate-950 text-slate-100"
        style={{ transform: 'scale(0.7318)' }}
      >
        {children}
      </div>
    </div>
  );
};

export const ReelsKitPage: React.FC = () => {
  const [scanImage, setScanImage] = useState<string>('/assets/reels/sample-usg-scan.jpg');
  const [measurements, setMeasurements] = useState<ExamMeasurement[]>([
    { id: 'm1', label: 'Vesícula biliar', value: '1,2 cm', source: 'caliper' },
    { id: 'm2', label: 'Lobo hepático D', value: '13,4 cm', source: 'manual' },
  ]);
  const [chatPhotoMessages, setChatPhotoMessages] = useState<ChatMessage[]>(
    DEMO_CHAT_PHOTO_MESSAGES
  );
  const [chatReasoningMessages, setChatReasoningMessages] = useState<ChatMessage[]>(
    DEMO_CHAT_REASONING_MESSAGES
  );
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const [scripts, setScripts] = useState<string[]>(DEFAULT_REELS_SCRIPTS);
  const [voiceName, setVoiceName] = useState<string>('Zephyr');
  const [includeCaptions, setIncludeCaptions] = useState<boolean>(false);
  const [includeMusic, setIncludeMusic] = useState<boolean>(true);
  const [includeDoctorIntro, setIncludeDoctorIntro] = useState<boolean>(true);
  const [showScriptEditor, setShowScriptEditor] = useState<boolean>(false);
  const [isGeneratingVideo, setIsGeneratingVideo] = useState<boolean>(false);
  const [videoStage, setVideoStage] = useState<string>('');
  const [videoUrl, setVideoUrl] = useState<string | null>(() => {
    try {
      return window.sessionStorage.getItem('ultrai_last_reels_url');
    } catch {
      return null;
    }
  });

  const slide0Ref = useRef<HTMLDivElement>(null);
  const slide1Ref = useRef<HTMLDivElement>(null);
  const slide2Ref = useRef<HTMLDivElement>(null);
  const slide3Ref = useRef<HTMLDivElement>(null);
  const slide4Ref = useRef<HTMLDivElement>(null);
  const slide5Ref = useRef<HTMLDivElement>(null);
  const slide6Ref = useRef<HTMLDivElement>(null);
  const slide7Ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  useEffect(() => {
    if (!videoUrl) return;
    let active = true;
    fetch(videoUrl, { method: 'HEAD', cache: 'no-store' })
      .then((res) => {
        if (!res.ok && active) {
          setVideoUrl(null);
          try {
            window.sessionStorage.removeItem('ultrai_last_reels_url');
          } catch {
            // ignore storage errors
          }
        }
      })
      .catch(() => {
        // keep current URL on transient error
      });
    return () => {
      active = false;
    };
  }, [videoUrl]);

  const captureSlideAsJpeg = async (
    node: HTMLDivElement,
    quality = 0.96,
    pixelRatio = 3
  ): Promise<string> => {
    const baseOptions = {
      pixelRatio,
      quality,
      backgroundColor: '#020617',
      cacheBust: true,
    };
    try {
      return await toJpeg(node, baseOptions);
    } catch {
      return await toJpeg(node, { ...baseOptions, skipFonts: true });
    }
  };

  const downloadSlideElement = async (
    key: string,
    node: HTMLDivElement | null,
    filename: string
  ) => {
    if (!node) return;
    setExportingKey(key);
    setExportError(null);
    try {
      const dataUrl = await captureSlideAsJpeg(node);
      const link = document.createElement('a');
      link.download = filename;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      setExportError(
        'Não foi possível exportar este print automaticamente neste navegador. Tente novamente no Chrome.'
      );
    } finally {
      setExportingKey(null);
    }
  };

  const downloadStaticCapa = () => {
    const link = document.createElement('a');
    link.href = '/assets/reels/print-4-capa.jpg?v=7d';
    link.download = 'ultrai-med-print-9-capa-7-dias.jpg';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleDownloadAll = async () => {
    setExportingKey('all');
    setExportError(null);
    try {
      const targets: Array<{ ref: React.RefObject<HTMLDivElement | null>; name: string }> = [
        { ref: slide0Ref, name: 'ultrai-med-print-1-foto-ou-texto.jpg' },
        { ref: slide1Ref, name: 'ultrai-med-print-2-leitura-imagem.jpg' },
        { ref: slide2Ref, name: 'ultrai-med-print-3-laudo-pdf.jpg' },
        { ref: slide3Ref, name: 'ultrai-med-print-4-impressao-cbr.jpg' },
        { ref: slide4Ref, name: 'ultrai-med-print-5-calculadoras-adulto.jpg' },
        { ref: slide5Ref, name: 'ultrai-med-print-6-referencias-fetal.jpg' },
        { ref: slide6Ref, name: 'ultrai-med-print-7-chat-foto.jpg' },
        { ref: slide7Ref, name: 'ultrai-med-print-8-chat-raciocinio.jpg' },
      ];
      for (const item of targets) {
        if (!item.ref.current) continue;
        const dataUrl = await captureSlideAsJpeg(item.ref.current);
        const link = document.createElement('a');
        link.download = item.name;
        link.href = dataUrl;
        document.body.appendChild(link);
        link.click();
        link.remove();
        await new Promise((r) => setTimeout(r, 320));
      }
      downloadStaticCapa();
    } catch {
      setExportError(
        'Não foi possível baixar todos de uma vez. Use os botões individuais de cada print.'
      );
    } finally {
      setExportingKey(null);
    }
  };

  const handleGenerateMp4Video = async () => {
    if (isGeneratingVideo || exportingKey !== null) return;
    setIsGeneratingVideo(true);
    setExportError(null);
    setVideoStage('Capturando as 8 telas reais do UltrAI Med (1/8)...');

    try {
      const refs = [
        slide0Ref,
        slide1Ref,
        slide2Ref,
        slide3Ref,
        slide4Ref,
        slide5Ref,
        slide6Ref,
        slide7Ref,
      ];
      const capturedSlides: string[] = [];
      for (let i = 0; i < refs.length; i++) {
        const node = refs[i].current;
        if (!node) {
          throw new Error(`Tela ${i + 1} não está pronta para captura.`);
        }
        setVideoStage(`Capturando as 8 telas reais do UltrAI Med (${i + 1}/8)...`);
        // pixelRatio 2 (720x1280) + 0.85 JPEG keeps upload super light and crisp
        const jpgDataUrl = await captureSlideAsJpeg(node, 0.85, 2);
        capturedSlides.push(jpgDataUrl);
      }

      setVideoStage('Enviando roteiro cinematográfico (13 cortes dinâmicos) para o servidor...');

      const startRes = await fetch('/api/reels/render-jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slides: capturedSlides,
          scripts,
          voiceName,
          includeCaptions,
          includeMusic,
          includeDoctorIntro,
        }),
      });

      if (!startRes.ok) {
        let errorMessage = `Não foi possível iniciar a geração (HTTP ${startRes.status}).`;
        try {
          const payload = (await startRes.json()) as { error?: string };
          if (payload.error) errorMessage = payload.error;
        } catch {
          // ignore json parse failure
        }
        throw new Error(errorMessage);
      }

      const started = (await startRes.json()) as { jobId: string; stage?: string };
      if (started.stage) setVideoStage(started.stage);

      // Poll job status every 2s, tolerating transient network/proxy hiccups
      const deadline = Date.now() + 210_000;
      let downloadUrl: string | null = null;
      let consecutivePollFailures = 0;

      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 2000));
        try {
          const pollRes = await fetch(`/api/reels/render-jobs/${started.jobId}`, {
            cache: 'no-store',
          });
          if (pollRes.status === 404) {
            throw new Error('Sessão de renderização reiniciada. Clique novamente para gerar.');
          }
          if (!pollRes.ok) {
            consecutivePollFailures++;
            if (consecutivePollFailures >= 6) {
              throw new Error(`Servidor temporariamente indisponível (HTTP ${pollRes.status}).`);
            }
            continue;
          }
          consecutivePollFailures = 0;

          const statusData = (await pollRes.json()) as {
            status: 'rendering' | 'done' | 'error';
            stage?: string;
            error?: string;
            downloadUrl?: string;
          };

          if (statusData.stage) {
            setVideoStage(statusData.stage);
          }

          if (statusData.status === 'error') {
            throw new Error(statusData.error || 'Erro ao renderizar o vídeo MP4.');
          }

          if (statusData.status === 'done' && statusData.downloadUrl) {
            downloadUrl = statusData.downloadUrl;
            break;
          }
        } catch (pollErr) {
          if (
            pollErr instanceof Error &&
            (pollErr.message.includes('reiniciada') ||
              pollErr.message.includes('Erro ao renderizar'))
          ) {
            throw pollErr;
          }
          consecutivePollFailures++;
          if (consecutivePollFailures >= 6) {
            throw new Error('A conexão oscilou durante a renderização. Tente novamente.');
          }
        }
      }

      if (!downloadUrl) {
        throw new Error('A renderização demorou mais que o esperado. Tente novamente.');
      }

      setVideoUrl(downloadUrl);
      try {
        window.sessionStorage.setItem('ultrai_last_reels_url', downloadUrl);
      } catch {
        // ignore storage errors
      }
      setVideoStage('');
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Erro ao gerar o vídeo Reels MP4. Tente novamente.';
      setExportError(message);
      setVideoStage('');
    } finally {
      setIsGeneratingVideo(false);
    }
  };

  const handleScriptChange = (index: number, value: string) => {
    setScripts((prev) => prev.map((item, idx) => (idx === index ? value : item)));
  };

  const noop = () => {};

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100 py-6 px-4 sm:px-6 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-800">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <a
                href="/"
                className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 transition-colors"
                title="Voltar para o UltrAI Med"
              >
                <ArrowLeft className="w-4 h-4" />
              </a>
              <h1 className="text-lg sm:text-xl font-bold text-white">
                UltrAI Med — Estúdio Reels Pro (13 Cortes Cinematográficos · Sem Marca d&apos;Água)
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-slate-400">
              Edição comercial de alta retenção: <strong>13 cortes dinâmicos (~1,8 a 2,9s por cena)</strong> intercalando <strong>4 cenas reais com a médica no consultório</strong>, <strong>8 telas reais do app</strong> com flash de câmera e scanner laser IA + capa oficial 7 dias grátis.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleDownloadAll()}
            disabled={exportingKey !== null || isGeneratingVideo}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 border border-slate-700 text-slate-100 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-all"
          >
            {exportingKey === 'all' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>Baixar todos os 9 prints (JPG)</span>
          </button>
        </div>

        {/* MP4 REELS VIDEO GENERATOR STUDIO */}
        <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 sm:p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-cyan-300 text-xs font-bold uppercase tracking-wide">
                <Film className="w-4 h-4" />
                <span>Reels Comercial MP4 · 13 cortes cinematográficos · 9:16 HD · Zero marca d&apos;água</span>
              </div>
              <p className="text-xs sm:text-sm text-slate-300">
                Visual de comercial profissional de IA: alterna <strong>4 cenas cinematográficas da médica no consultório</strong> (cansada digitando, fotografando o monitor com flash, tirando dúvida no chat e sorrindo no celular/notebook) com as <strong>8 telas reais do app</strong> e a <strong>capa oficial 7 dias grátis</strong>.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleGenerateMp4Video()}
              disabled={isGeneratingVideo || exportingKey !== null}
              className="px-5 py-3 rounded-xl bg-gradient-to-r from-teal-600 to-cyan-600 hover:from-teal-500 hover:to-cyan-500 disabled:opacity-60 text-white text-sm font-bold shadow-lg shadow-cyan-950/50 flex items-center justify-center gap-2.5 transition-all shrink-0"
            >
              {isGeneratingVideo ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Zap className="w-4 h-4" />
              )}
              <span>
                {isGeneratingVideo ? 'Gerando Vídeo Comercial...' : 'Gerar Vídeo Reels Comercial (MP4)'}
              </span>
            </button>
          </div>

          {/* Controls row */}
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800/80">
            <label className="flex items-center gap-2 text-xs text-slate-300 bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2">
              <Volume2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="font-semibold text-slate-400">Voz:</span>
              <select
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value)}
                disabled={isGeneratingVideo}
                className="bg-transparent text-slate-100 font-medium focus:outline-none"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id} className="bg-slate-900 text-slate-100">
                    {v.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-2 text-xs text-slate-200 bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeDoctorIntro}
                onChange={(e) => setIncludeDoctorIntro(e.target.checked)}
                disabled={isGeneratingVideo}
                className="rounded border-slate-600 bg-slate-900 text-cyan-500 focus:ring-cyan-500"
              />
              <Clapperboard className="w-3.5 h-3.5 text-cyan-400" />
              <span>Cenas com médica no consultório (4 cortes)</span>
            </label>

            <label className="flex items-center gap-2 text-xs text-slate-200 bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeMusic}
                onChange={(e) => setIncludeMusic(e.target.checked)}
                disabled={isGeneratingVideo}
                className="rounded border-slate-600 bg-slate-900 text-cyan-500 focus:ring-cyan-500"
              />
              <Music className="w-3.5 h-3.5 text-cyan-400" />
              <span>Trilha moderna + transições sonoras</span>
            </label>

            <label className="flex items-center gap-2 text-xs text-slate-200 bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeCaptions}
                onChange={(e) => setIncludeCaptions(e.target.checked)}
                disabled={isGeneratingVideo}
                className="rounded border-slate-600 bg-slate-900 text-cyan-500 focus:ring-cyan-500"
              />
              <Subtitles className="w-3.5 h-3.5 text-cyan-400" />
              <span>Legendas na tela</span>
            </label>

            <button
              type="button"
              onClick={() => setShowScriptEditor((prev) => !prev)}
              className="ml-auto px-3 py-2 rounded-lg bg-slate-950/70 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-cyan-300 flex items-center gap-1.5 transition-colors"
            >
              <span>
                {showScriptEditor ? 'Ocultar roteiro narrado' : 'Ver / editar roteiro (6 blocos)'}
              </span>
              {showScriptEditor ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {/* Collapsible 6-beat narration editor */}
          {showScriptEditor && (
            <div className="pt-2 space-y-3 border-t border-slate-800/80">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300">
                  Cada bloco narra 1 ou 2 telas rápidas (~3 segundos cada tela) — opcional editar:
                </span>
                <button
                  type="button"
                  onClick={() => setScripts(DEFAULT_REELS_SCRIPTS)}
                  disabled={isGeneratingVideo}
                  className="text-[11px] text-slate-400 hover:text-cyan-300 flex items-center gap-1 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Restaurar padrão</span>
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {scripts.map((text, idx) => (
                  <div key={idx} className="space-y-1">
                    <label className="text-[11px] font-bold text-cyan-300 block">
                      {SCENE_LABELS[idx]}
                    </label>
                    <textarea
                      rows={3}
                      value={text}
                      onChange={(e) => handleScriptChange(idx, e.target.value)}
                      disabled={isGeneratingVideo}
                      maxLength={280}
                      className="w-full rounded-lg bg-slate-950 border border-slate-800 focus:border-cyan-500 px-3 py-2 text-xs text-slate-100 leading-relaxed focus:outline-none resize-none"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Generation progress */}
          {isGeneratingVideo && videoStage && (
            <div className="p-3.5 rounded-xl bg-cyan-950/40 border border-cyan-800/60 flex items-center gap-3 text-xs sm:text-sm text-cyan-200">
              <Loader2 className="w-4 h-4 animate-spin text-cyan-400 shrink-0" />
              <span>{videoStage}</span>
            </div>
          )}

          {/* Generated MP4 Video Preview + Download */}
          {videoUrl && !isGeneratingVideo && (
            <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row items-center gap-5">
              <video
                src={videoUrl}
                controls
                playsInline
                className="w-[220px] aspect-[9/16] rounded-xl border border-slate-700 bg-black shadow-xl shrink-0"
              />
              <div className="space-y-3 text-center sm:text-left">
                <div className="inline-flex items-center gap-1.5 text-emerald-400 text-xs font-bold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Vídeo Reels MP4 pronto para postar no Instagram!</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-300 max-w-md">
                  Formato vertical <strong>9:16 HD (MP4 H.264/AAC)</strong>, 100% sem marca d&apos;água, com <strong>13 cortes cinematográficos</strong> intercalando 4 cenas reais com a médica, 8 telas reais do app, flash de câmera, scanner laser IA, trilha moderna e narração natural em português.
                </p>
                <a
                  href={`${videoUrl}?download=1`}
                  download="ultrai-med-reels.mp4"
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold shadow-lg inline-flex items-center gap-2 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>Baixar Vídeo MP4 (ultrai-med-reels.mp4)</span>
                </a>
              </div>
            </div>
          )}
        </div>

        {exportError && (
          <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-800 text-xs text-rose-200">
            {exportError}
          </div>
        )}

        {/* Storyboard Section Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <h2 className="text-sm font-bold text-slate-200">
            Storyboard Real do Vídeo (8 Telas Reais do UltrAI Med + Capa Oficial 7 Dias)
          </h2>
          <span className="text-xs text-slate-400">
            Ritmo comercial (~1,8 a 2,9s por corte) alternando a médica no consultório com as telas reais do app
          </span>
        </div>

        {/* 8 Real-UI Vertical 9:16 Slides + Official Cover */}
        <div className="flex flex-wrap justify-center gap-6">
          {/* SLIDE 0: EXAM SETUP — FOTO OU TEXTO */}
          <div className="flex flex-col items-center gap-3">
            <div
              ref={slide0Ref}
              className="w-[360px] h-[640px] rounded-2xl overflow-hidden relative flex flex-col justify-between px-4 pt-6 pb-5"
              style={{
                background:
                  'radial-gradient(circle at 50% 32%, rgba(13,148,136,0.34) 0%, rgba(2,6,23,1) 68%)',
              }}
            >
              <div className="text-center space-y-1 z-10">
                <h3 className="text-[21px] font-extrabold tracking-tight text-white leading-tight">
                  FOTO OU TEXTO — VOCÊ ESCOLHE
                </h3>
                <p className="text-[12px] font-semibold text-cyan-300 leading-snug">
                  Envie a foto do monitor ou digite os achados
                </p>
              </div>

              <PhoneFrame>
                <div className="pt-3">
                  <TopNavBar
                    activeTab="diagnostic"
                    onSelectTab={noop}
                    isDarkMode={true}
                    onToggleDarkMode={noop}
                    onNewExam={noop}
                    session={DEMO_SESSION}
                  />
                  <div className="p-2.5">
                    <FindingInputArea
                      inputMode="TEXT_FINDING"
                      onChangeInputMode={noop}
                      patientName={DEMO_PATIENT.name}
                      onChangePatientName={noop}
                      patientCpf={DEMO_PATIENT.cpf ?? ''}
                      onChangePatientCpf={noop}
                      patientBirthDate={DEMO_PATIENT.birthDate ?? ''}
                      onChangePatientBirthDate={noop}
                      patientAge={String(DEMO_PATIENT.age)}
                      onChangePatientAge={noop}
                      patientGender="F"
                      onChangePatientGender={noop}
                      specialty="ABDOMEN"
                      onChangeSpecialty={noop}
                      transducer="CONVEX"
                      onChangeTransducer={noop}
                      textFinding={DEMO_EXAM.manualFindingText ?? ''}
                      onChangeTextFinding={noop}
                      hasCapturedImage={false}
                      onOpenLiveCamera={noop}
                      onUploadImage={noop}
                      onAnalyze={noop}
                      isAnalyzing={false}
                      onOpenChat={noop}
                    />
                  </div>
                </div>
              </PhoneFrame>
            </div>

            <button
              type="button"
              onClick={() =>
                void downloadSlideElement(
                  's0',
                  slide0Ref.current,
                  'ultrai-med-print-1-foto-ou-texto.jpg'
                )
              }
              disabled={exportingKey !== null}
              className="w-[360px] py-2.5 rounded-xl bg-teal-800 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              {exportingKey === 's0' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>Print 1 — Tela Foto ou Texto</span>
            </button>
          </div>

          {/* SLIDE 1: ULTRASOUND VIEWER + AUTO EXTRACTION */}
          <div className="flex flex-col items-center gap-3">
            <div
              ref={slide1Ref}
              className="w-[360px] h-[640px] rounded-2xl overflow-hidden relative flex flex-col justify-between px-4 pt-6 pb-5"
              style={{
                background:
                  'radial-gradient(circle at 50% 32%, rgba(6,182,212,0.34) 0%, rgba(2,6,23,1) 68%)',
              }}
            >
              <div className="text-center space-y-1 z-10">
                <h3 className="text-[21px] font-extrabold tracking-tight text-white leading-tight">
                  LEITURA INTELIGENTE DA FOTO
                </h3>
                <p className="text-[12px] font-semibold text-cyan-300 leading-snug">
                  IA extrai paciente, medidas e achados na hora
                </p>
              </div>

              <PhoneFrame>
                <div className="pt-3">
                  <TopNavBar
                    activeTab="diagnostic"
                    onSelectTab={noop}
                    isDarkMode={true}
                    onToggleDarkMode={noop}
                    onNewExam={noop}
                    session={DEMO_SESSION}
                  />
                  <div className="p-3 space-y-2.5">
                    <UltrasoundViewer
                      imageUrl={scanImage}
                      originalImageUrl="/assets/reels/sample-usg-scan.jpg"
                      examTitle="USG Abdome Total — Maria Clara"
                      measurements={measurements}
                      onMeasurementsChange={setMeasurements}
                      onRotateImage={noop}
                      onCropImage={setScanImage}
                    />

                    <div className="rounded-xl bg-emerald-950/60 border border-emerald-700/60 px-3 py-2 flex items-center gap-2 text-[11px] text-emerald-200">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>
                        Preenchido pela foto: Dados do paciente, Especialidade, Medições e Achados.
                      </span>
                    </div>

                    <div className="rounded-xl bg-slate-900 border border-slate-800 p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-cyan-300">
                          Achados da Imagem (revise ou digite)
                        </span>
                        <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                      </div>
                      <p className="text-[11px] text-slate-200 leading-relaxed">
                        Fígado de dimensões preservadas e ecotextura homogênea. Vesícula biliar
                        normodistendida (1,2 cm), paredes finas, sem cálculos.
                      </p>
                    </div>
                  </div>
                </div>
              </PhoneFrame>
            </div>

            <button
              type="button"
              onClick={() =>
                void downloadSlideElement(
                  's1',
                  slide1Ref.current,
                  'ultrai-med-print-2-leitura-imagem.jpg'
                )
              }
              disabled={exportingKey !== null}
              className="w-[360px] py-2.5 rounded-xl bg-teal-800 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              {exportingKey === 's1' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>Print 2 — Leitura da Foto + Scanner</span>
            </button>
          </div>

          {/* SLIDE 2: STRUCTURED REPORT TOP (EDITAR / COPIAR / PDF) */}
          <div className="flex flex-col items-center gap-3">
            <div
              ref={slide2Ref}
              className="w-[360px] h-[640px] rounded-2xl overflow-hidden relative flex flex-col justify-between px-4 pt-6 pb-5"
              style={{
                background:
                  'radial-gradient(circle at 50% 32%, rgba(13,148,136,0.38) 0%, rgba(2,6,23,1) 68%)',
              }}
            >
              <div className="text-center space-y-1 z-10">
                <h3 className="text-[21px] font-extrabold tracking-tight text-white leading-tight">
                  LAUDO COMPLETO EM SEGUNDOS
                </h3>
                <p className="text-[12px] font-semibold text-cyan-300 leading-snug">
                  Pronto para Editar, Copiar ou Exportar PDF
                </p>
              </div>

              <PhoneFrame>
                <div className="pt-3">
                  <TopNavBar
                    activeTab="diagnostic"
                    onSelectTab={noop}
                    isDarkMode={true}
                    onToggleDarkMode={noop}
                    onNewExam={noop}
                    session={DEMO_SESSION}
                  />
                  <div className="p-2.5">
                    <StructuredReportView
                      report={DEMO_REPORT}
                      patient={DEMO_PATIENT}
                      session={DEMO_SESSION}
                      imageDataUrl={scanImage}
                      justGenerated={true}
                    />
                  </div>
                </div>
              </PhoneFrame>
            </div>

            <button
              type="button"
              onClick={() =>
                void downloadSlideElement('s2', slide2Ref.current, 'ultrai-med-print-3-laudo-pdf.jpg')
              }
              disabled={exportingKey !== null}
              className="w-[360px] py-2.5 rounded-xl bg-teal-800 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              {exportingKey === 's2' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>Print 3 — Laudo Completo &amp; PDF</span>
            </button>
          </div>

          {/* SLIDE 3: STRUCTURED REPORT BOTTOM (IMPRESSÃO + LITERATURA CBR) */}
          <div className="flex flex-col items-center gap-3">
            <div
              ref={slide3Ref}
              className="w-[360px] h-[640px] rounded-2xl overflow-hidden relative flex flex-col justify-between px-4 pt-6 pb-5"
              style={{
                background:
                  'radial-gradient(circle at 50% 32%, rgba(20,184,166,0.34) 0%, rgba(2,6,23,1) 68%)',
              }}
            >
              <div className="text-center space-y-1 z-10">
                <h3 className="text-[21px] font-extrabold tracking-tight text-white leading-tight">
                  PADRÃO MÉDICO E LITERATURA
                </h3>
                <p className="text-[12px] font-semibold text-cyan-300 leading-snug">
                  Impressão diagnóstica + referências CBR
                </p>
              </div>

              <PhoneFrame>
                <div className="pt-3">
                  <TopNavBar
                    activeTab="diagnostic"
                    onSelectTab={noop}
                    isDarkMode={true}
                    onToggleDarkMode={noop}
                    onNewExam={noop}
                    session={DEMO_SESSION}
                  />
                  <div className="p-2.5 overflow-hidden h-[590px]">
                    <div className="-mt-[435px]">
                      <StructuredReportView
                        report={DEMO_REPORT}
                        patient={DEMO_PATIENT}
                        session={DEMO_SESSION}
                        imageDataUrl={scanImage}
                      />
                    </div>
                  </div>
                </div>
              </PhoneFrame>
            </div>

            <button
              type="button"
              onClick={() =>
                void downloadSlideElement(
                  's3',
                  slide3Ref.current,
                  'ultrai-med-print-4-impressao-cbr.jpg'
                )
              }
              disabled={exportingKey !== null}
              className="w-[360px] py-2.5 rounded-xl bg-teal-800 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              {exportingKey === 's3' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>Print 4 — Impressão &amp; Literatura CBR</span>
            </button>
          </div>

          {/* SLIDE 4: MEASUREMENTS — ADULTO CALCULATOR */}
          <div className="flex flex-col items-center gap-3">
            <div
              ref={slide4Ref}
              className="w-[360px] h-[640px] rounded-2xl overflow-hidden relative flex flex-col justify-between px-4 pt-6 pb-5"
              style={{
                background:
                  'radial-gradient(circle at 50% 32%, rgba(6,182,212,0.34) 0%, rgba(2,6,23,1) 68%)',
              }}
            >
              <div className="text-center space-y-1 z-10">
                <h3 className="text-[21px] font-extrabold tracking-tight text-white leading-tight">
                  CALCULADORAS — ADULTO
                </h3>
                <p className="text-[12px] font-semibold text-cyan-300 leading-snug">
                  Referências e volumes na palma da mão
                </p>
              </div>

              <PhoneFrame>
                <div className="pt-3">
                  <TopNavBar
                    activeTab="measurements"
                    onSelectTab={noop}
                    isDarkMode={true}
                    onToggleDarkMode={noop}
                    onNewExam={noop}
                    session={DEMO_SESSION}
                  />
                  <div className="p-2.5">
                    <MeasurementsReferenceView
                      initialGroup="adult"
                      initialCalculatorId="adu-figado-lhd"
                    />
                  </div>
                </div>
              </PhoneFrame>
            </div>

            <button
              type="button"
              onClick={() =>
                void downloadSlideElement(
                  's4',
                  slide4Ref.current,
                  'ultrai-med-print-5-calculadoras-adulto.jpg'
                )
              }
              disabled={exportingKey !== null}
              className="w-[360px] py-2.5 rounded-xl bg-teal-800 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              {exportingKey === 's4' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>Print 5 — Calculadoras Adulto</span>
            </button>
          </div>

          {/* SLIDE 5: MEASUREMENTS — FETAL & PEDIATRIA */}
          <div className="flex flex-col items-center gap-3">
            <div
              ref={slide5Ref}
              className="w-[360px] h-[640px] rounded-2xl overflow-hidden relative flex flex-col justify-between px-4 pt-6 pb-5"
              style={{
                background:
                  'radial-gradient(circle at 50% 32%, rgba(14,165,233,0.34) 0%, rgba(2,6,23,1) 68%)',
              }}
            >
              <div className="text-center space-y-1 z-10">
                <h3 className="text-[21px] font-extrabold tracking-tight text-white leading-tight">
                  REFERÊNCIAS FETAL E PEDIATRIA
                </h3>
                <p className="text-[12px] font-semibold text-cyan-300 leading-snug">
                  Tabelas obstétricas e pediátricas rápidas
                </p>
              </div>

              <PhoneFrame>
                <div className="pt-3">
                  <TopNavBar
                    activeTab="measurements"
                    onSelectTab={noop}
                    isDarkMode={true}
                    onToggleDarkMode={noop}
                    onNewExam={noop}
                    session={DEMO_SESSION}
                  />
                  <div className="p-2.5">
                    <MeasurementsReferenceView initialGroup="fetal" />
                  </div>
                </div>
              </PhoneFrame>
            </div>

            <button
              type="button"
              onClick={() =>
                void downloadSlideElement(
                  's5',
                  slide5Ref.current,
                  'ultrai-med-print-6-referencias-fetal.jpg'
                )
              }
              disabled={exportingKey !== null}
              className="w-[360px] py-2.5 rounded-xl bg-teal-800 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              {exportingKey === 's5' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>Print 6 — Referências Fetal</span>
            </button>
          </div>

          {/* SLIDE 6: SPECIALIZED AI CHAT WITH IMAGE */}
          <div className="flex flex-col items-center gap-3">
            <div
              ref={slide6Ref}
              className="w-[360px] h-[640px] rounded-2xl overflow-hidden relative flex flex-col justify-between px-4 pt-6 pb-5"
              style={{
                background:
                  'radial-gradient(circle at 50% 32%, rgba(13,148,136,0.36) 0%, rgba(2,6,23,1) 68%)',
              }}
            >
              <div className="text-center space-y-1 z-10">
                <h3 className="text-[21px] font-extrabold tracking-tight text-white leading-tight">
                  CHAT IA — ENVIE A FOTO
                </h3>
                <p className="text-[12px] font-semibold text-cyan-300 leading-snug">
                  Tire dúvidas sobre qualquer imagem na hora
                </p>
              </div>

              <PhoneFrame>
                <div className="h-[650px] pt-2">
                  <RadiologyChatbot
                    isOpen={true}
                    embedded={true}
                    initialModelMode="reasoning"
                    onClose={noop}
                    patient={DEMO_PATIENT}
                    exam={DEMO_EXAM}
                    report={DEMO_REPORT}
                    imageDataUrl={null}
                    messages={chatPhotoMessages}
                    onMessagesChange={setChatPhotoMessages}
                    onClearHistory={() => setChatPhotoMessages(DEMO_CHAT_PHOTO_MESSAGES)}
                  />
                </div>
              </PhoneFrame>
            </div>

            <button
              type="button"
              onClick={() =>
                void downloadSlideElement('s6', slide6Ref.current, 'ultrai-med-print-7-chat-foto.jpg')
              }
              disabled={exportingKey !== null}
              className="w-[360px] py-2.5 rounded-xl bg-teal-800 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              {exportingKey === 's6' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>Print 7 — Chat IA com Foto</span>
            </button>
          </div>

          {/* SLIDE 7: SPECIALIZED AI CHAT — CLINICAL REASONING FOLLOW-UP */}
          <div className="flex flex-col items-center gap-3">
            <div
              ref={slide7Ref}
              className="w-[360px] h-[640px] rounded-2xl overflow-hidden relative flex flex-col justify-between px-4 pt-6 pb-5"
              style={{
                background:
                  'radial-gradient(circle at 50% 32%, rgba(6,182,212,0.36) 0%, rgba(2,6,23,1) 68%)',
              }}
            >
              <div className="text-center space-y-1 z-10">
                <h3 className="text-[21px] font-extrabold tracking-tight text-white leading-tight">
                  RACIOCÍNIO CLÍNICO EM USG
                </h3>
                <p className="text-[12px] font-semibold text-cyan-300 leading-snug">
                  Sugestão de frase padronizada e conduta
                </p>
              </div>

              <PhoneFrame>
                <div className="h-[650px] pt-2">
                  <RadiologyChatbot
                    isOpen={true}
                    embedded={true}
                    initialModelMode="reasoning"
                    onClose={noop}
                    patient={DEMO_PATIENT}
                    exam={DEMO_EXAM}
                    report={DEMO_REPORT}
                    imageDataUrl={null}
                    messages={chatReasoningMessages}
                    onMessagesChange={setChatReasoningMessages}
                    onClearHistory={() => setChatReasoningMessages(DEMO_CHAT_REASONING_MESSAGES)}
                  />
                </div>
              </PhoneFrame>
            </div>

            <button
              type="button"
              onClick={() =>
                void downloadSlideElement(
                  's7',
                  slide7Ref.current,
                  'ultrai-med-print-8-chat-raciocinio.jpg'
                )
              }
              disabled={exportingKey !== null}
              className="w-[360px] py-2.5 rounded-xl bg-teal-800 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              {exportingKey === 's7' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>Print 8 — Chat Raciocínio Clínico</span>
            </button>
          </div>

          {/* CARD 9: OFFICIAL BRANDING COVER / CTA */}
          <div className="flex flex-col items-center gap-3">
            <div className="w-[360px] h-[640px] rounded-2xl overflow-hidden border border-slate-800 bg-slate-900">
              <img
                src="/assets/reels/print-4-capa.jpg?v=7d"
                alt="Capa UltrAI Med — Teste Grátis por 7 Dias"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>

            <button
              type="button"
              onClick={downloadStaticCapa}
              disabled={exportingKey !== null}
              className="w-[360px] py-2.5 rounded-xl bg-teal-800 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Print 9 — Capa Oficial / 7 Dias Grátis</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReelsKitPage;
