import { Patient } from '../types/patient';
import {
  UltrasoundExam,
  UltrasoundSpecialty,
  TransducerType,
} from '../types/ultrasound';
import { StandardizedRadiologyReport } from '../types/report';
import { AppLanguage } from '../i18n/translations';
import { authService } from './authService';

import {
  getNormalReportTemplate,
  isNormalOnlyFindingText,
  mergePatchIntoNormalTemplate,
  ReportTemplatePatch,
} from '../data/normalReportTemplates';

interface ExtractedMonitorFields {
  patientName?: string;
  patientCpf?: string;
  patientBirthDate?: string;
  patientAge?: number;
  patientGender?: 'M' | 'F';
  specialty?: UltrasoundSpecialty;
  transducer?: TransducerType;
  measurements?: Array<{ label?: string; value: string }>;
  imageFindings?: string;
  reportPatch?: ReportTemplatePatch;
}

interface ExtractImageFieldsResult {
  fields: ExtractedMonitorFields | null;
  error?: string;
}

class AiRadiologyEngine {
  /**
   * Processa a análise do exame de ultrassonografia via Gemini no backend (/api/analyze-exam)
   * e retorna o laudo estruturado completo no padrão de 4 seções para imagem ou texto.
   * No modo manual (texto):
   * - Exames normais ("Sem achados significativos") são montados instantaneamente a partir
   *   da máscara padrão (0 requisições de IA).
   * - Exames com achados patológicos usam patchMode leve só de texto para aprimorar a escrita
   *   médica apenas dos órgãos alterados e encaixar no padrão de normalidade.
   */
  public static async analyzeExam(
    exam: UltrasoundExam,
    patient: Patient,
    options: {
      inputMode: 'CAMERA_IMAGE' | 'TEXT_FINDING';
      imageDataUrl?: string;
      imageDataUrls?: string[];
      customFindingText?: string;
      language?: AppLanguage;
    }
  ): Promise<StandardizedRadiologyReport> {
    const lang = options.language || 'pt';
    const normalizedImageUrls = (
      options.imageDataUrls && options.imageDataUrls.length > 0
        ? options.imageDataUrls
        : options.imageDataUrl
          ? [options.imageDataUrl]
          : []
    ).filter((u): u is string => typeof u === 'string' && u.length > 0);

    const effectiveManualText = (
      options.customFindingText ??
      exam.manualFindingText ??
      ''
    ).trim();
    const hasViewerMeasurements = Boolean(
      exam.viewerMeasurements && exam.viewerMeasurements.length > 0
    );
    const canUseManualTemplate =
      options.inputMode === 'TEXT_FINDING' &&
      normalizedImageUrls.length === 0 &&
      Boolean(exam.specialty);

    const baseNormalTemplate =
      canUseManualTemplate && exam.specialty
        ? getNormalReportTemplate(
            exam.specialty,
            exam.transducer || '',
            lang,
            exam.id
          )
        : null;

    // 1. Normal manual exam with no measurements -> instant normal mask (0 AI requests)
    if (
      baseNormalTemplate &&
      !hasViewerMeasurements &&
      isNormalOnlyFindingText(effectiveManualText)
    ) {
      return baseNormalTemplate;
    }

    const useTemplatePatchMode = Boolean(baseNormalTemplate);

    const token = await authService.getIdToken();
    if (!token) {
      throw new Error(
        lang === 'en'
          ? 'Your session has expired. Please sign in again.'
          : lang === 'es'
          ? 'Su sesión ha expirado. Inicie sesión nuevamente.'
          : 'Sua sessão expirou. Faça login novamente.'
      );
    }

    const sessionId = authService.getCurrentActiveSessionId();
    const requestHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
    if (sessionId) {
      requestHeaders['X-Session-Id'] = sessionId;
    }

    let response!: Response;
    let rawBody = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeoutId = controller ? setTimeout(() => controller.abort(), 95_000) : null;
      try {
        response = await fetch('/api/analyze-exam', {
          method: 'POST',
          headers: requestHeaders,
          ...(controller ? { signal: controller.signal } : {}),
          body: JSON.stringify({
            patient,
            exam,
            inputMode: options.inputMode,
            imageDataUrl: normalizedImageUrls[0],
            imageDataUrls: normalizedImageUrls.length > 0 ? normalizedImageUrls : undefined,
            customFindingText: options.customFindingText,
            language: lang,
            ...(useTemplatePatchMode && baseNormalTemplate
              ? {
                  patchMode: true,
                  templateRegions: baseNormalTemplate.findings.map((f) => f.region),
                }
              : {}),
          }),
        });
      } catch (err: unknown) {
        const isTimeout =
          err instanceof DOMException &&
          (err.name === 'TimeoutError' || err.name === 'AbortError');
        if (isTimeout) {
          throw new Error(
            lang === 'en'
              ? 'Report generation timed out due to AI service congestion. Please try again.'
              : lang === 'es'
              ? 'La generación del informe agotó el tiempo de espera por congestión de la IA. Inténtelo de nuevo.'
              : 'A geração do laudo excedeu o tempo limite por congestionamento da IA. Tente novamente.'
          );
        }
        throw err;
      } finally {
        if (timeoutId !== null) clearTimeout(timeoutId);
      }

      rawBody = await response.text();
      if (
        attempt === 0 &&
        (response.status === 503 || response.status === 502 || response.status === 504)
      ) {
        await new Promise((resolve) => setTimeout(resolve, 1400));
        continue;
      }
      break;
    }

    let data: {
      report?: StandardizedRadiologyReport;
      reportPatch?: ReportTemplatePatch;
      error?: string;
      code?: string;
    } = {};
    try {
      data = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      data = {};
    }

    if (response.status === 401 && data.code === 'SESSION_REPLACED') {
      void authService.handleRemoteSessionReplaced(lang);
    }

    if (!response.ok || (!data.report && !data.reportPatch)) {
      throw new Error(
        data.error ||
          (response.status === 429
            ? lang === 'en'
              ? 'Request limit temporarily reached. Please wait a moment and try again.'
              : lang === 'es'
              ? 'Límite de solicitudes alcanzado temporalmente. Espere un momento e inténtelo de nuevo.'
              : 'Limite temporário de requisições atingido. Aguarde um momento e tente novamente.'
            : response.status === 503
              ? lang === 'en'
                ? 'The AI service is temporarily experiencing high demand. Please wait a few seconds and try again.'
                : lang === 'es'
                ? 'El servicio de IA tiene alta demanda temporalmente. Espere unos segundos e inténtelo de nuevo.'
                : 'O serviço de IA está temporariamente com alta demanda. Aguarde alguns segundos e tente novamente.'
              : lang === 'en'
                ? 'Failed to process clinical ultrasound analysis with AI.'
                : lang === 'es'
                ? 'Error al procesar el análisis ecográfico con la IA.'
                : 'Erro ao processar análise ecográfica com a IA.')
      );
    }

    if (data.reportPatch && baseNormalTemplate) {
      return mergePatchIntoNormalTemplate(
        baseNormalTemplate,
        data.reportPatch,
        exam.viewerMeasurements
      );
    }

    const r = data.report!;
    const now = new Date().toISOString();

    const report: StandardizedRadiologyReport = {
      examId: exam.id,
      createdAt: now,
      technique: r.technique,
      findings: r.findings || [],
      diagnosticImpression: r.diagnosticImpression,
      medicalLiterature: r.medicalLiterature || [],
    };

    return report;
  }

  /**
   * Lê dados visíveis no monitor de ultrassonografia (nome, DN/idade, sexo,
   * especialidade, transdutor e medidas) para pré-preencher a aba de laudos.
   */
  public static async extractImageFields(
    imageDataUrl: string,
    language: AppLanguage = 'pt'
  ): Promise<ExtractImageFieldsResult> {
    const token = await authService.getIdToken();
    if (!token) {
      return {
        fields: null,
        error:
          language === 'en'
            ? 'Session expired. Sign in again to read monitor data.'
            : language === 'es'
              ? 'Sesión expirada. Inicie sesión de nuevo para leer los datos.'
              : 'Sessão expirada. Faça login novamente para ler os dados da foto.',
      };
    }

    const sessionId = authService.getCurrentActiveSessionId();
    const requestHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
    if (sessionId) {
      requestHeaders['X-Session-Id'] = sessionId;
    }

    const extractController = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const extractTimeoutId = extractController
      ? setTimeout(() => extractController.abort(), 32_000)
      : null;
    try {
      const response = await fetch('/api/extract-image-fields', {
        method: 'POST',
        headers: requestHeaders,
        ...(extractController ? { signal: extractController.signal } : {}),
        body: JSON.stringify({
          imageDataUrl,
          language,
        }),
      });

      const rawBody = await response.text();
      let data: { fields?: ExtractedMonitorFields; error?: string; code?: string } = {};
      try {
        data = rawBody ? JSON.parse(rawBody) : {};
      } catch {
        data = {};
      }

      if (response.status === 401 && data.code === 'SESSION_REPLACED') {
        void authService.handleRemoteSessionReplaced(language);
        return { fields: null };
      }

      if (!response.ok || !data.fields) {
        return {
          fields: null,
          error:
            data.error ||
            (language === 'en'
              ? 'Could not read monitor data from this photo.'
              : language === 'es'
                ? 'No fue posible leer los datos del monitor en esta foto.'
                : 'Não foi possível ler os dados do monitor nesta foto.'),
        };
      }

      return { fields: data.fields };
    } catch (err: unknown) {
      const isTimeout =
        err instanceof DOMException &&
        (err.name === 'TimeoutError' || err.name === 'AbortError');
      return {
        fields: null,
        error: isTimeout
          ? language === 'en'
            ? 'Automatic photo reading timed out. You can fill in the patient fields manually.'
            : language === 'es'
              ? 'La lectura automática de la foto tardó demasiado. Puede completar los datos manualmente.'
              : 'A leitura automática da foto demorou mais que o esperado. Você pode preencher os dados manualmente.'
          : language === 'en'
            ? 'Connection issue while reading monitor data. You can fill in the fields manually.'
            : language === 'es'
              ? 'Problema de conexión al leer los datos del monitor. Puede completar los campos manualmente.'
              : 'Falha de conexão ao ler os dados da foto. Você pode preencher os campos manualmente.',
      };
    } finally {
      if (extractTimeoutId !== null) clearTimeout(extractTimeoutId);
    }
  }
}

export const aiRadiologyEngine = AiRadiologyEngine;
