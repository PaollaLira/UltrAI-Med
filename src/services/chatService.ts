import { ChatMessage, ChatModelMode } from '../types/chat';
import { Patient } from '../types/patient';
import { UltrasoundExam } from '../types/ultrasound';
import { StandardizedRadiologyReport } from '../types/report';
import { AppLanguage } from '../i18n/translations';
import { authService } from './authService';

export class ChatService {
  public static async sendMessage(params: {
    messages: ChatMessage[];
    patient?: Patient;
    exam?: UltrasoundExam;
    report?: StandardizedRadiologyReport | null;
    imageDataUrl?: string | null;
    attachImage?: boolean;
    modelMode: ChatModelMode;
    language?: AppLanguage;
  }): Promise<{ reply: string }> {
    const lang = params.language || 'pt';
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

    const reportSummary = params.report
      ? `Diagnóstico Principal: ${params.report.diagnosticImpression.primaryDiagnosis}${
          params.report.diagnosticImpression.classificationScore
            ? ` | Classificação: ${params.report.diagnosticImpression.classificationScore}`
            : ''
        }`
      : undefined;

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
      const timeoutId = controller ? setTimeout(() => controller.abort(), 50_000) : null;
      try {
        response = await fetch('/api/chat', {
          method: 'POST',
          headers: requestHeaders,
          ...(controller ? { signal: controller.signal } : {}),
          body: JSON.stringify({
            messages: params.messages.map((m) => ({
              role: m.role,
              text: m.text,
            })),
            patient: params.patient,
            exam: params.exam,
            reportSummary,
            imageDataUrl: params.attachImage ? params.imageDataUrl : undefined,
            attachImage: !!params.attachImage,
            modelMode: params.modelMode,
            language: lang,
          }),
        });
      } catch (err: unknown) {
        const isTimeout =
          err instanceof DOMException &&
          (err.name === 'TimeoutError' || err.name === 'AbortError');
        if (isTimeout) {
          throw new Error(
            lang === 'en'
              ? 'The assistant took too long to respond. Please try again.'
              : lang === 'es'
              ? 'El asistente tardó demasiado en responder. Inténtelo de nuevo.'
              : 'O assistente demorou além do esperado para responder. Tente novamente.'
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
        await new Promise((resolve) => setTimeout(resolve, 1200));
        continue;
      }
      break;
    }

    let data: { reply?: string; error?: string; code?: string } = {};
    try {
      data = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      data = {};
    }

    if (response.status === 401 && data.code === 'SESSION_REPLACED') {
      void authService.handleRemoteSessionReplaced(lang);
    }

    if (!response.ok || !data.reply) {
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
                ? 'Failed to communicate with UltrAI Med assistant.'
                : lang === 'es'
                ? 'Error al comunicarse con el asistente UltrAI Med.'
                : 'Falha ao consultar o assistente UltrAI Med.')
      );
    }

    return {
      reply: data.reply,
    };
  }
}
