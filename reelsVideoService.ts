import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { GoogleGenAI } from "@google/genai";

const execFileAsync = promisify(execFile);

const TTS_MODEL = "gemini-3.8-flash-lite-tts";
const ALLOWED_VOICES = new Set(["Kore", "Zephyr", "Fenrir", "Puck", "Charon"]);
const VIDEO_FPS = 24;
const TRANSITION_DURATION_SEC = 0.22;
const LEAD_IN_SEC = 0.1;
const INTER_BEAT_GAP_SEC = 0.12;
const FINAL_TAIL_SEC = 0.85;

let cachedTtsClient: { key: string; client: GoogleGenAI } | null = null;

function getTtsAiClient(apiKey: string): GoogleGenAI {
  if (cachedTtsClient && cachedTtsClient.key === apiKey) {
    return cachedTtsClient.client;
  }
  const client = new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
  cachedTtsClient = { key: apiKey, client };
  return client;
}

interface ParsedWav {
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  pcmData: Buffer;
  durationSec: number;
}

function parseWavBuffer(buf: Buffer): ParsedWav {
  if (
    buf.length < 44 ||
    buf.toString("ascii", 0, 4) !== "RIFF" ||
    buf.toString("ascii", 8, 12) !== "WAVE"
  ) {
    const sampleRate = 24000;
    const durationSec = buf.length / (sampleRate * 2);
    return { sampleRate, numChannels: 1, bitsPerSample: 16, pcmData: buf, durationSec };
  }

  let sampleRate = 24000;
  let numChannels = 1;
  let bitsPerSample = 16;
  let pcmData: Buffer | null = null;

  let offset = 12;
  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString("ascii", offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = Math.min(dataStart + chunkSize, buf.length);

    if (chunkId === "fmt " && chunkSize >= 16) {
      numChannels = buf.readUInt16LE(dataStart + 2);
      sampleRate = buf.readUInt32LE(dataStart + 4);
      bitsPerSample = buf.readUInt16LE(dataStart + 14);
    } else if (chunkId === "data") {
      pcmData = buf.subarray(dataStart, dataEnd);
      break;
    }

    offset = dataStart + chunkSize + (chunkSize % 2);
  }

  const finalPcm = pcmData ?? buf.subarray(44);
  const bytesPerSec = Math.max(1, sampleRate * numChannels * (bitsPerSample / 8));
  return {
    sampleRate,
    numChannels,
    bitsPerSample,
    pcmData: finalPcm,
    durationSec: finalPcm.length / bytesPerSec,
  };
}

function encodeMono16Wav(pcmSamples: Int16Array, sampleRate: number): Buffer {
  const dataBytes = pcmSamples.length * 2;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(dataBytes, 40);

  const pcmBuf = Buffer.from(pcmSamples.buffer, pcmSamples.byteOffset, pcmSamples.byteLength);
  return Buffer.concat([header, pcmBuf]);
}

function pcmBufferToMonoFloat(parsed: ParsedWav, targetSampleRate: number): Float32Array {
  const bytesPerSample = Math.max(1, parsed.bitsPerSample / 8);
  const frameSize = bytesPerSample * parsed.numChannels;
  const srcFrames = Math.floor(parsed.pcmData.length / frameSize);
  const srcMono = new Float32Array(srcFrames);

  for (let i = 0; i < srcFrames; i++) {
    let sum = 0;
    for (let ch = 0; ch < parsed.numChannels; ch++) {
      const bytePos = i * frameSize + ch * bytesPerSample;
      const sample = parsed.pcmData.readInt16LE(bytePos) / 32768;
      sum += sample;
    }
    srcMono[i] = sum / parsed.numChannels;
  }

  if (parsed.sampleRate === targetSampleRate) {
    return srcMono;
  }

  const ratio = parsed.sampleRate / targetSampleRate;
  const dstFrames = Math.max(1, Math.round(srcFrames / ratio));
  const dst = new Float32Array(dstFrames);
  for (let i = 0; i < dstFrames; i++) {
    const srcIdx = i * ratio;
    const i0 = Math.floor(srcIdx);
    const i1 = Math.min(srcFrames - 1, i0 + 1);
    const frac = srcIdx - i0;
    dst[i] = srcMono[i0] * (1 - frac) + srcMono[i1] * frac;
  }
  return dst;
}

function trimSilenceEdges(samples: Float32Array, sampleRate: number): Float32Array {
  const threshold = 0.015;
  const padSamples = Math.floor(sampleRate * 0.03);
  let start = 0;
  while (start < samples.length && Math.abs(samples[start]) < threshold) {
    start++;
  }
  let end = samples.length - 1;
  while (end > start && Math.abs(samples[end]) < threshold) {
    end--;
  }
  if (end <= start) return samples;
  const trimmedStart = Math.max(0, start - padSamples);
  const trimmedEnd = Math.min(samples.length, end + padSamples);
  return samples.subarray(trimmedStart, trimmedEnd);
}

/**
 * Clean, energetic modern pop-tech groove (120 BPM):
 * silky electric piano chords, warm round bass, tight soft kick,
 * clean tonal finger-snap on 2 & 4 (zero hiss), smoothly ducked under voice.
 */
function synthesizeCleanPopTechGroove(
  totalSamples: number,
  sampleRate: number,
  voicePresenceMask: Float32Array
): Float32Array {
  const out = new Float32Array(totalSamples);
  const bpm = 120;
  const beatSec = 60 / bpm;
  const eighthSec = beatSec / 2;
  const barSec = beatSec * 4;
  const totalSec = totalSamples / sampleRate;

  const bassRoots = [87.31, 98.0, 82.41, 110.0];
  const chords: number[][] = [
    [261.63, 329.63, 392.0, 440.0],
    [293.66, 329.63, 392.0, 493.88],
    [246.94, 293.66, 329.63, 392.0],
    [261.63, 329.63, 392.0, 493.88],
  ];
  const melodyPlucks: number[][] = [
    [523.25, 659.25, 783.99, 659.25],
    [587.33, 659.25, 783.99, 987.77],
    [493.88, 587.33, 659.25, 783.99],
    [523.25, 659.25, 783.99, 880.0],
  ];

  let lpChord = 0;
  let duckSmooth = 1.0;

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const barIdx = Math.floor(t / barSec) % bassRoots.length;
    const beatPos = t % beatSec;
    const beatInBar = Math.floor((t % barSec) / beatSec);
    const eighthIdx = Math.floor(t / eighthSec);
    const eighthPos = t % eighthSec;

    let kick = 0;
    if ((beatInBar === 0 || beatInBar === 2) && beatPos < 0.16) {
      const env = Math.exp(-beatPos * 24);
      const freq = 52 + 78 * Math.exp(-beatPos * 42);
      kick = Math.sin(2 * Math.PI * freq * beatPos) * env * 0.44;
    }

    let snap = 0;
    if ((beatInBar === 1 || beatInBar === 3) && beatPos < 0.055) {
      const env = Math.exp(-beatPos * 75);
      snap =
        (Math.sin(2 * Math.PI * 1850 * beatPos) * 0.5 +
          Math.sin(2 * Math.PI * 2740 * beatPos) * 0.35 +
          Math.sin(2 * Math.PI * 3620 * beatPos) * 0.15) *
        env *
        0.13;
    }

    const curChord = chords[barIdx];
    const chordTriggerPos = t % (beatSec * 2);
    const chordEnv = Math.exp(-chordTriggerPos * 2.4);
    let rhodes = 0;
    for (let n = 0; n < curChord.length; n++) {
      const f = curChord[n];
      rhodes +=
        (Math.sin(2 * Math.PI * f * t) * 0.78 +
          Math.sin(2 * Math.PI * f * 2 * t) * 0.18 * Math.exp(-chordTriggerPos * 7)) /
        curChord.length;
    }
    lpChord += 0.22 * (rhodes * chordEnv - lpChord);

    const melNotes = melodyPlucks[barIdx];
    const melFreq = melNotes[eighthIdx % melNotes.length];
    const playPluck = eighthIdx % 2 === 0 || eighthIdx % 8 === 5;
    const pluck = playPluck
      ? (Math.sin(2 * Math.PI * melFreq * t) * 0.8 +
          Math.sin(2 * Math.PI * melFreq * 3 * t) * 0.12 * Math.exp(-eighthPos * 28)) *
        Math.exp(-eighthPos * 12) *
        0.18
      : 0;

    const bassFreq = bassRoots[barIdx];
    const bassEnv = Math.exp(-beatPos * 4.5);
    const bass =
      (Math.sin(2 * Math.PI * bassFreq * t) * 0.82 +
        Math.sin(2 * Math.PI * bassFreq * 2 * t) * 0.18) *
      bassEnv *
      0.34;

    const targetDuck = voicePresenceMask[i] > 0.5 ? 0.56 : 1.0;
    duckSmooth += (targetDuck - duckSmooth) * 0.002;

    let env = 1;
    if (t < 0.2) env = t / 0.2;
    if (t > totalSec - 0.85) env = Math.max(0, (totalSec - t) / 0.85);

    out[i] = (kick + snap + lpChord * 0.52 + pluck + bass) * duckSmooth * env * 0.25;
  }

  return out;
}

function addCleanTransitionSfx(
  mix: Float32Array,
  sampleRate: number,
  transitionTimesSec: number[],
  finalRevealSec: number
): void {
  for (const centerSec of transitionTimesSec) {
    const durSec = 0.18;
    const startIdx = Math.max(0, Math.floor((centerSec - durSec * 0.5) * sampleRate));
    const len = Math.floor(durSec * sampleRate);
    for (let j = 0; j < len && startIdx + j < mix.length; j++) {
      const u = j / len;
      const env = Math.sin(Math.PI * u);
      const t = j / sampleRate;
      const tone = Math.sin(2 * Math.PI * (380 + 520 * u) * t) * env * env * 0.065;
      mix[startIdx + j] += tone;
    }
  }

  const chimeStart = Math.max(0, Math.floor(finalRevealSec * sampleRate));
  const chimeLen = Math.floor(1.0 * sampleRate);
  for (let j = 0; j < chimeLen && chimeStart + j < mix.length; j++) {
    const t = j / sampleRate;
    const n1 = Math.sin(2 * Math.PI * 523.25 * t) * Math.exp(-t * 4.8);
    const n2 =
      t > 0.08 ? Math.sin(2 * Math.PI * 659.25 * (t - 0.08)) * Math.exp(-(t - 0.08) * 4.4) : 0;
    const n3 =
      t > 0.16 ? Math.sin(2 * Math.PI * 1046.5 * (t - 0.16)) * Math.exp(-(t - 0.16) * 3.6) : 0;
    mix[chimeStart + j] += (n1 * 0.45 + n2 * 0.48 + n3 * 0.4) * 0.14;
  }
}

async function generateBeatSpeechWav(
  ttsAi: GoogleGenAI,
  text: string,
  voiceName: string
): Promise<ParsedWav> {
  const maxAttempts = 3;
  let lastErr: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await ttsAi.models.generateContent({
        model: TTS_MODEL,
        contents: [
          {
            role: "user",
            parts: [
              {
                text,
                speechMetadata: {
                  style:
                    "Locução vibrante, moderna, ágil e natural em português do Brasil para Instagram Reels de tecnologia médica: voz carismática e empolgante, ritmo dinâmico e didático, sem pausas longas e sem soar robótico.",
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        throw new Error("O modelo de voz não retornou áudio para esta cena.");
      }
      const wavBuf = Buffer.from(base64Audio, "base64");
      return parseWavBuffer(wavBuf);
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error("Falha ao gerar narração de IA.");
}

function formatAssTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const centis = Math.floor((safe - Math.floor(safe)) * 100);
  return `${hours}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(
    centis
  ).padStart(2, "0")}`;
}

function escapeAssText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\{/g, "\\{").replace(/\}/g, "\\}");
}

function highlightKeywordsForAss(rawChunk: string): string {
  const escaped = escapeAssText(rawChunk);
  return escaped.replace(
    /(UltrAI Med|IA especializada|IA especialista|laudos|padronizado|PDF|foto do monitor|calculadoras|fetal|pediátrico|adulto|chat|7 dias grátis|7 dias|3 dias grátis|3 dias|link da bio)/gi,
    "{\\c&HEED322&}$1{\\c&HFFFFFF&}"
  );
}

function splitDynamicReelsChunks(script: string): string[] {
  const words = script.trim().split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  let current: string[] = [];
  let currentLen = 0;

  for (const word of words) {
    const projected = currentLen + (current.length > 0 ? 1 : 0) + word.length;
    const endsPunct = /[.!?,;:]$/.test(word);

    if (current.length > 0 && (projected > 22 || current.length >= 3)) {
      chunks.push(current.join(" "));
      current = [word];
      currentLen = word.length;
    } else {
      current.push(word);
      currentLen = projected;
    }

    if (endsPunct && current.length >= 2) {
      chunks.push(current.join(" "));
      current = [];
      currentLen = 0;
    }
  }

  if (current.length > 0) {
    if (current.length === 1 && chunks.length > 0 && chunks[chunks.length - 1].length < 16) {
      chunks[chunks.length - 1] = `${chunks[chunks.length - 1]} ${current[0]}`;
    } else {
      chunks.push(current.join(" "));
    }
  }

  return chunks;
}

function buildDynamicAssSubtitles(
  beats: Array<{ script: string; voiceStartSec: number; voiceEndSec: number }>
): string {
  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: 720
PlayResY: 1280
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: ReelsTopPill,Noto Sans,36,&H00FFFFFF,&H00EED322,&HAA020617,&HAA020617,-1,0,0,0,100,100,0.3,0,3,11,0,8,48,48,210,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const events: string[] = [];
  for (let bIdx = 0; bIdx < beats.length; bIdx++) {
    const beat = beats[bIdx];
    const chunks = splitDynamicReelsChunks(beat.script);
    if (chunks.length === 0) continue;

    const totalWeight = chunks.reduce((acc, c) => acc + Math.max(4, c.length), 0);
    const duration = Math.max(0.35, beat.voiceEndSec - beat.voiceStartSec);
    let cursor = beat.voiceStartSec;

    for (let i = 0; i < chunks.length; i++) {
      const weight = Math.max(4, chunks[i].length);
      const chunkDur = (weight / totalWeight) * duration;
      const start = cursor;
      const end = i === chunks.length - 1 ? beat.voiceEndSec : cursor + chunkDur;
      cursor = end;

      const posOverride = bIdx === beats.length - 1 ? "\\an2\\pos(360,1100)" : "";
      const styled = `{${posOverride}\\fscx88\\fscy88\\t(0,80,\\fscx104\\fscy104)\\t(80,140,\\fscx100\\fscy100)}${highlightKeywordsForAss(
        chunks[i]
      )}`;
      events.push(
        `Dialogue: 0,${formatAssTimestamp(start)},${formatAssTimestamp(end)},ReelsTopPill,,0,0,0,,${styled}`
      );
    }
  }

  return header + events.join("\n") + "\n";
}

function decodeBase64Image(dataUrlOrBase64: string): Buffer {
  const commaIdx = dataUrlOrBase64.indexOf(",");
  const raw = commaIdx >= 0 ? dataUrlOrBase64.slice(commaIdx + 1) : dataUrlOrBase64;
  return Buffer.from(raw, "base64");
}

interface RenderReelsVideoInput {
  apiKey: string;
  /**
   * 8 real app screen captures in didactic storyboard order:
   * [0] Exam Setup (Foto ou Texto + Especialidades)
   * [1] Ultrasound Viewer (Escaneamento + Medidas extraídas)
   * [2] Structured Report Top (Editar Laudo, Copiar, Exportar PDF)
   * [3] Structured Report Bottom (Impressão Diagnóstica + Literatura CBR)
   * [4] Measurements — Adulto
   * [5] Measurements — Fetal
   * [6] Chat IA — Pergunta com Foto do Ultrassom
   * [7] Chat IA — Resposta Clínica em Modo Raciocínio
   */
  slidesBase64: string[];
  /**
   * 6 natural narration beats matching the 11 fast visual shots:
   * [0] Hook + Foto ou Texto  -> splits across Doctor Intro + Slide[0]
   * [1] Leitura da Foto       -> Slide[1] (with animated cyan scan beam)
   * [2] Laudo Completo & CBR  -> splits across Slide[2] + Slide[3]
   * [3] Calculadoras          -> splits across Slide[4] (Adulto) + Slide[5] (Fetal)
   * [4] Chat IA Especialista  -> splits across Slide[6] (Pergunta) + Slide[7] (Resposta)
   * [5] Encerramento CTA      -> splits across 2x2 Bento + Official Cover
   */
  scripts: string[];
  voiceName?: string;
  includeCaptions?: boolean;
  includeMusic?: boolean;
  includeDoctorIntro?: boolean;
  staticCoverPath: string;
  doctorIntroPath: string;
  appIconPath: string;
  onProgress?: (stage: string) => void;
}

export async function renderReelsMp4Video(input: RenderReelsVideoInput): Promise<Buffer> {
  const voiceName =
    input.voiceName && ALLOWED_VOICES.has(input.voiceName) ? input.voiceName : "Zephyr";
  const includeCaptions = input.includeCaptions === true;
  const includeMusic = input.includeMusic !== false;
  const includeDoctorIntro =
    input.includeDoctorIntro !== false && fs.existsSync(input.doctorIntroPath);

  const scripts = input.scripts
    .map((s) => (typeof s === "string" ? s.trim().slice(0, 280) : ""))
    .slice(0, 6);

  if (scripts.length !== 6 || scripts.some((s) => s.length < 4)) {
    throw new Error("É necessário fornecer os 6 blocos de narração do storyboard.");
  }

  if (input.slidesBase64.length < 8) {
    throw new Error("É necessário capturar as 8 telas reais do UltrAI Med.");
  }

  const ttsAi = getTtsAiClient(input.apiKey);

  input.onProgress?.("Gerando narração dinâmica com voz de IA em português (6 blocos)...");
  const beatWavs: ParsedWav[] = await Promise.all(
    scripts.map((script) => generateBeatSpeechWav(ttsAi, script, voiceName))
  );

  input.onProgress?.("Sincronizando 11 cortes rápidos, batida moderna e efeitos sonoros...");
  const sampleRate = 24000;
  const beatFloats = beatWavs.map((w) =>
    trimSilenceEdges(pcmBufferToMonoFloat(w, sampleRate), sampleRate)
  );

  const beatTimings: Array<{
    script: string;
    voiceStartSec: number;
    voiceEndSec: number;
    spanStartSec: number;
    spanEndSec: number;
    spanSec: number;
  }> = [];

  let cursorSec = LEAD_IN_SEC;
  for (let i = 0; i < 6; i++) {
    const speechDur = beatFloats[i].length / sampleRate;
    const voiceStartSec = cursorSec;
    const voiceEndSec = voiceStartSec + speechDur;
    const gapAfter = i < 5 ? INTER_BEAT_GAP_SEC : FINAL_TAIL_SEC;
    cursorSec = voiceEndSec + gapAfter;

    beatTimings.push({
      script: scripts[i],
      voiceStartSec,
      voiceEndSec,
      spanStartSec: 0,
      spanEndSec: 0,
      spanSec: 0,
    });
  }

  const totalAudioSec = cursorSec;
  for (let i = 0; i < 6; i++) {
    const spanStartSec =
      i === 0 ? 0 : beatTimings[i - 1].voiceEndSec + INTER_BEAT_GAP_SEC * 0.5;
    const spanEndSec =
      i === 5 ? totalAudioSec : beatTimings[i].voiceEndSec + INTER_BEAT_GAP_SEC * 0.5;
    beatTimings[i].spanStartSec = spanStartSec;
    beatTimings[i].spanEndSec = spanEndSec;
    beatTimings[i].spanSec = Math.max(1.4, spanEndSec - spanStartSec);
  }

  // Build exact shot list (10 or 11 fast shots — ~2.5s to 3.4s each!)
  interface ShotPlan {
    sourceKey:
      | "intro"
      | "slide0"
      | "slide1"
      | "slide2"
      | "slide3"
      | "slide4"
      | "slide5"
      | "slide6"
      | "slide7"
      | "bento"
      | "cover";
    visibleSec: number;
    transitionAfter?: string;
    addScanBeam?: boolean;
    motion: (frames: number) => string;
  }

  const shots: ShotPlan[] = [];

  // Beat 0: Doctor Hook (~44%) + Real Exam Setup "Foto ou Texto" (~56%)
  if (includeDoctorIntro) {
    const d0 = Math.max(1.8, Math.min(3.1, beatTimings[0].spanSec * 0.44));
    const d1 = Math.max(1.5, beatTimings[0].spanSec - d0);
    shots.push(
      {
        sourceKey: "intro",
        visibleSec: d0,
        transitionAfter: "slideup",
        motion: (f) =>
          `zoompan=z='1+0.09*(on/${f})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)+10*(on/${f})':d=${f}:s=720x1280:fps=${VIDEO_FPS}`,
      },
      {
        sourceKey: "slide0",
        visibleSec: d1,
        transitionAfter: "smoothleft",
        motion: (f) =>
          `zoompan=z='if(lt(on,6),1.13-0.11*(on/6),1.02+0.09*(on/${f}))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)+14*(on/${f})':d=${f}:s=720x1280:fps=${VIDEO_FPS}`,
      }
    );
  } else {
    shots.push({
      sourceKey: "slide0",
      visibleSec: beatTimings[0].spanSec,
      transitionAfter: "smoothleft",
      motion: (f) =>
        `zoompan=z='if(lt(on,6),1.13-0.11*(on/6),1.02+0.09*(on/${f}))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)+14*(on/${f})':d=${f}:s=720x1280:fps=${VIDEO_FPS}`,
    });
  }

  // Beat 1: Real Ultrasound Viewer + Animated Cyan AI Scanner Line
  shots.push({
    sourceKey: "slide1",
    visibleSec: beatTimings[1].spanSec,
    addScanBeam: true,
    transitionAfter: "slideup",
    motion: (f) =>
      `zoompan=z='if(lt(on,6),1.14-0.12*(on/6),1.02+0.10*(on/${f}))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)+16*(on/${f})':d=${f}:s=720x1280:fps=${VIDEO_FPS}`,
  });

  // Beat 2: Report Top (Editar / Copiar / PDF — 52%) -> Report Bottom (Impressão Diagnóstica + CBR — 48%)
  {
    const rTop = Math.max(1.5, beatTimings[2].spanSec * 0.52);
    const rBot = Math.max(1.5, beatTimings[2].spanSec - rTop);
    shots.push(
      {
        sourceKey: "slide2",
        visibleSec: rTop,
        transitionAfter: "wipeup",
        motion: (f) =>
          `zoompan=z='if(lt(on,6),1.14-0.12*(on/6),1.02+0.09*(on/${f}))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)-10*(on/${f})':d=${f}:s=720x1280:fps=${VIDEO_FPS}`,
      },
      {
        sourceKey: "slide3",
        visibleSec: rBot,
        transitionAfter: "slideleft",
        motion: (f) =>
          `zoompan=z='1.09-0.07*(on/${f})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)+12*(on/${f})':d=${f}:s=720x1280:fps=${VIDEO_FPS}`,
      }
    );
  }

  // Beat 3: Calculadoras Adulto (50%) -> Calculadoras Fetal (50%) — dynamic tab switch feel!
  {
    const mAdu = Math.max(1.4, beatTimings[3].spanSec * 0.5);
    const mFet = Math.max(1.4, beatTimings[3].spanSec - mAdu);
    shots.push(
      {
        sourceKey: "slide4",
        visibleSec: mAdu,
        transitionAfter: "smoothleft",
        motion: (f) =>
          `zoompan=z='if(lt(on,6),1.13-0.11*(on/6),1.02+0.09*(on/${f}))':x='iw/2-(iw/zoom/2)-10*(on/${f})':y='ih/2-(ih/zoom/2)':d=${f}:s=720x1280:fps=${VIDEO_FPS}`,
      },
      {
        sourceKey: "slide5",
        visibleSec: mFet,
        transitionAfter: "slideup",
        motion: (f) =>
          `zoompan=z='if(lt(on,6),1.13-0.11*(on/6),1.02+0.09*(on/${f}))':x='iw/2-(iw/zoom/2)+10*(on/${f})':y='ih/2-(ih/zoom/2)':d=${f}:s=720x1280:fps=${VIDEO_FPS}`,
      }
    );
  }

  // Beat 4: Chat IA Foto + Pergunta (46%) -> Chat IA Resposta Clínica Raciocínio (54%)
  {
    const cAsk = Math.max(1.4, beatTimings[4].spanSec * 0.46);
    const cAns = Math.max(1.5, beatTimings[4].spanSec - cAsk);
    shots.push(
      {
        sourceKey: "slide6",
        visibleSec: cAsk,
        transitionAfter: "wipeup",
        motion: (f) =>
          `zoompan=z='if(lt(on,6),1.12-0.10*(on/6),1.02+0.10*(on/${f}))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)-14*(on/${f})':d=${f}:s=720x1280:fps=${VIDEO_FPS}`,
      },
      {
        sourceKey: "slide7",
        visibleSec: cAns,
        transitionAfter: "fade",
        motion: (f) =>
          `zoompan=z='1.03+0.10*(on/${f})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)+20*(on/${f})':d=${f}:s=720x1280:fps=${VIDEO_FPS}`,
      }
    );
  }

  // Beat 5: 2x2 Bento Mosaic Showcase (46%) -> Official UltrAI Med Cover (54%)
  {
    const bSec = Math.max(1.5, Math.min(2.8, beatTimings[5].spanSec * 0.46));
    const cSec = Math.max(1.8, beatTimings[5].spanSec - bSec);
    shots.push(
      {
        sourceKey: "bento",
        visibleSec: bSec,
        transitionAfter: "radial",
        motion: (f) =>
          `zoompan=z='1.12-0.10*(on/${f})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${f}:s=720x1280:fps=${VIDEO_FPS}`,
      },
      {
        sourceKey: "cover",
        visibleSec: cSec,
        motion: (f) =>
          `zoompan=z='if(lt(on,7),1.16-0.14*(on/7),1.02+0.08*(on/${f})+0.012*sin(on/3))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${f}:s=720x1280:fps=${VIDEO_FPS}`,
      }
    );
  }

  // Compute exact transition timestamps for SFX
  const transitionTimesSec: number[] = [];
  let tAccum = 0;
  for (let i = 0; i < shots.length - 1; i++) {
    tAccum += shots[i].visibleSec;
    transitionTimesSec.push(tAccum);
  }
  const finalRevealSec = transitionTimesSec[transitionTimesSec.length - 1] ?? totalAudioSec - 2.5;

  // Build master audio mix (24kHz mono)
  const totalSamples = Math.ceil(totalAudioSec * sampleRate);
  const voiceMask = new Float32Array(totalSamples);
  for (let i = 0; i < 6; i++) {
    const sIdx = Math.floor(beatTimings[i].voiceStartSec * sampleRate);
    const eIdx = Math.min(totalSamples, Math.ceil(beatTimings[i].voiceEndSec * sampleRate));
    for (let j = sIdx; j < eIdx; j++) {
      voiceMask[j] = 1;
    }
  }

  const mix = new Float32Array(totalSamples);
  if (includeMusic) {
    const groove = synthesizeCleanPopTechGroove(totalSamples, sampleRate, voiceMask);
    for (let i = 0; i < totalSamples; i++) {
      mix[i] += groove[i];
    }
    addCleanTransitionSfx(mix, sampleRate, transitionTimesSec, finalRevealSec);
  }

  for (let i = 0; i < 6; i++) {
    const samples = beatFloats[i];
    let peak = 0.01;
    for (let j = 0; j < samples.length; j++) {
      const a = Math.abs(samples[j]);
      if (a > peak) peak = a;
    }
    const gain = Math.min(1.4, 0.9 / peak);
    const startIdx = Math.floor(beatTimings[i].voiceStartSec * sampleRate);
    for (let j = 0; j < samples.length && startIdx + j < totalSamples; j++) {
      mix[startIdx + j] += samples[j] * gain;
    }
  }

  const masterInt16 = new Int16Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    const v = Math.tanh(mix[i]);
    masterInt16[i] = Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
  }

  const tempDir = fs.mkdtempSync(
    path.join(os.tmpdir(), `ultrai-reels-${crypto.randomBytes(4).toString("hex")}-`)
  );

  try {
    const slideFiles: Record<string, string> = {};
    for (let i = 0; i < 8; i++) {
      const p = path.join(tempDir, `slide_${i}.jpg`);
      fs.writeFileSync(p, decodeBase64Image(input.slidesBase64[i]));
      slideFiles[`slide${i}`] = p;
    }

    const coverPath = path.join(tempDir, "cover.jpg");
    fs.copyFileSync(input.staticCoverPath, coverPath);
    slideFiles.cover = coverPath;

    input.onProgress?.("Compondo abertura no consultório e mosaico das telas reais...");

    if (includeDoctorIntro) {
      const introCardPath = path.join(tempDir, "intro_doctor.jpg");
      const hasIcon = fs.existsSync(input.appIconPath);
      if (hasIcon) {
        await execFileAsync(
          "ffmpeg",
          [
            "-y",
            "-threads",
            "1",
            "-i",
            input.doctorIntroPath,
            "-i",
            input.appIconPath,
            "-filter_complex",
            [
              "[0:v]scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280[bg]",
              "[1:v]scale=78:78:force_original_aspect_ratio=increase,crop=78:78[ico]",
              "[bg]drawbox=x=176:y=78:w=368:h=92:color=0x040d1a@0.78:t=fill[box]",
              "[box][ico]overlay=188:85[withico]",
              "[withico]drawtext=font='Noto Sans':text='UltrAI Med':fontcolor=0xffffff:fontsize=36:x=282:y=92[t1]",
              "[t1]drawtext=font='Noto Sans':text='IA Especializada em USG':fontcolor=0x22d3ee:fontsize=19:x=283:y=136[out]",
            ].join(";"),
            "-map",
            "[out]",
            "-frames:v",
            "1",
            "-q:v",
            "2",
            introCardPath,
          ],
          { timeout: 30_000 }
        );
      } else {
        fs.copyFileSync(input.doctorIntroPath, introCardPath);
      }
      slideFiles.intro = introCardPath;
    }

    // 2x2 Bento Mosaic showcasing the 4 hero features: Laudo (slide2), USG Scan (slide1), Medidas (slide4), Chat IA (slide6)
    const bentoPath = path.join(tempDir, "bento_4up.jpg");
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-threads",
        "1",
        "-i",
        slideFiles.slide2,
        "-i",
        slideFiles.slide1,
        "-i",
        slideFiles.slide4,
        "-i",
        slideFiles.slide6,
        "-filter_complex",
        [
          "color=c=0x040d1a:s=720x1280:d=1[bg]",
          "[0:v]scale=324:576:force_original_aspect_ratio=increase,crop=324:576[t0]",
          "[1:v]scale=324:576:force_original_aspect_ratio=increase,crop=324:576[t1]",
          "[2:v]scale=324:576:force_original_aspect_ratio=increase,crop=324:576[t2]",
          "[3:v]scale=324:576:force_original_aspect_ratio=increase,crop=324:576[t3]",
          "[bg][t0]overlay=24:96[b1]",
          "[b1][t1]overlay=372:96[b2]",
          "[b2][t2]overlay=24:688[b3]",
          "[b3][t3]overlay=372:688[b4]",
          "[b4]drawtext=font='Noto Sans':text='UltrAI Med':fontcolor=0x22d3ee:fontsize=38:x=(w-text_w)/2:y=34[bout]",
        ].join(";"),
        "-map",
        "[bout]",
        "-frames:v",
        "1",
        "-q:v",
        "2",
        bentoPath,
      ],
      { timeout: 30_000 }
    );
    slideFiles.bento = bentoPath;

    const audioPath = path.join(tempDir, "master_audio.wav");
    fs.writeFileSync(audioPath, encodeMono16Wav(masterInt16, sampleRate));

    const assPath = path.join(tempDir, "captions.ass");
    if (includeCaptions) {
      fs.writeFileSync(assPath, buildDynamicAssSubtitles(beatTimings), "utf-8");
    }

    const outputPath = path.join(tempDir, "ultrai-med-reels.mp4");

    input.onProgress?.("Renderizando vídeo MP4 dinâmico (11 cenas rápidas em 9:16)...");

    const filterParts: string[] = [];
    const clipDurs: number[] = [];

    for (let i = 0; i < shots.length; i++) {
      const shot = shots[i];
      const clipDur = shot.visibleSec + (i < shots.length - 1 ? TRANSITION_DURATION_SEC : 0);
      clipDurs.push(clipDur);
      const frames = Math.max(20, Math.round(clipDur * VIDEO_FPS));
      const baseChain = `[${i}:v]scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,setsar=1,${shot.motion(
        frames
      )},format=yuv420p,setpts=PTS-STARTPTS`;

      if (shot.addScanBeam) {
        const beamDur = (clipDur + 0.5).toFixed(2);
        filterParts.push(`${baseChain}[v${i}raw]`);
        filterParts.push(
          `color=c=0x22d3ee@0.78:s=480x5:r=${VIDEO_FPS}:d=${beamDur},format=rgba[beam${i}]`
        );
        filterParts.push(
          `[v${i}raw][beam${i}]overlay=x=120:y='468+86*sin(t*3.2)':shortest=1:format=auto,format=yuv420p[v${i}]`
        );
      } else {
        filterParts.push(`${baseChain}[v${i}]`);
      }
    }

    let prevLabel = "v0";
    let cumulativeSec = clipDurs[0];
    for (let i = 1; i < shots.length; i++) {
      const outLabel = i === shots.length - 1 ? "vmerged" : `vx${i}`;
      const offset = Math.max(0.1, cumulativeSec - TRANSITION_DURATION_SEC);
      const trans = shots[i - 1].transitionAfter ?? "fade";
      filterParts.push(
        `[${prevLabel}][v${i}]xfade=transition=${trans}:duration=${TRANSITION_DURATION_SEC.toFixed(
          2
        )}:offset=${offset.toFixed(3)}[${outLabel}]`
      );
      prevLabel = outLabel;
      cumulativeSec = offset + clipDurs[i];
    }

    const safeTotal = Math.max(1, totalAudioSec).toFixed(2);
    const barDur = (totalAudioSec + 1).toFixed(2);
    filterParts.push(`color=c=0x22d3ee@0.92:s=720x7:r=${VIDEO_FPS}:d=${barDur},format=rgba[pbar]`);
    filterParts.push(
      `[vmerged][pbar]overlay=x='-w+(w*min(1,t/${safeTotal}))':y=0:shortest=1:format=auto,format=yuv420p[vbar]`
    );

    if (includeCaptions) {
      const escapedAssPath = assPath
        .replace(/\\/g, "\\\\")
        .replace(/:/g, "\\:")
        .replace(/'/g, "\\'");
      filterParts.push(`[vbar]ass='${escapedAssPath}'[vfinal]`);
    } else {
      filterParts.push(`[vbar]copy[vfinal]`);
    }

    const audioInputIdx = shots.length;
    const ffmpegArgs: string[] = ["-y", "-threads", "1"];
    for (const shot of shots) {
      ffmpegArgs.push("-i", slideFiles[shot.sourceKey]);
    }
    ffmpegArgs.push(
      "-i",
      audioPath,
      "-filter_complex",
      filterParts.join(";"),
      "-map",
      "[vfinal]",
      "-map",
      `${audioInputIdx}:a`,
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "24",
      "-maxrate",
      "1100k",
      "-bufsize",
      "2200k",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-ar",
      "44100",
      "-movflags",
      "+faststart",
      "-shortest",
      outputPath
    );

    await execFileAsync("ffmpeg", ffmpegArgs, {
      timeout: 120_000,
      maxBuffer: 10 * 1024 * 1024,
    });

    return fs.readFileSync(outputPath);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}
