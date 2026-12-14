export type UltrasoundSpecialty =
  | 'ABDOMEN'                     // Abdome Total / Superior
  | 'CERVICAL'                    // Cervical (Linfonodos / Glândulas Salivares / Pescoço)
  | 'THYROID'                     // Tireoide (TI-RADS)
  | 'BREAST'                      // Mamas (BI-RADS USG)
  | 'AXILLAE'                     // Axilas
  | 'URINARY_KIDNEYS'             // Rins e Vias Urinárias
  | 'POCUS_FAST'                  // POCUS / E-FAST Trauma
  | 'PELVIC_GYN'                  // Pélvico / Ginecológico
  | 'OBSTETRIC_INITIAL'           // Obstétrico Inicial (1º Trimestre)
  | 'OBSTETRIC_MORPH_1ST'         // Morfológico 1º Trimestre (11–14 semanas)
  | 'OBSTETRIC_SECOND_TRIMESTER'  // Obstétrico Segundo Trimestre
  | 'OBSTETRIC_MORPH_2ND'         // Morfológico 2º Trimestre (20–24 semanas)
  | 'OBSTETRIC_THIRD_TRIMESTER'   // Obstétrico Terceiro Trimestre
  | 'CERVICOMETRY'                // Cervicometria (Medida do Colo Uterino)
  | 'VASCULAR_DOPPLER'            // Doppler Vascular
  | 'SOFT_TISSUES'                // Partes Moles
  | 'OCULAR'                      // Olhos (Globo Ocular e Órbita)
  | 'MSK_WRIST'                   // Músculo-Esquelético - Punho
  | 'MSK_HAND'                    // Músculo-Esquelético - Mão
  | 'MSK_FOOT'                    // Músculo-Esquelético - Pé
  | 'MSK_SHOULDER'                // Músculo-Esquelético - Ombro
  | 'MSK_ANKLE'                   // Músculo-Esquelético - Tornozelo
  | 'MSK_HIP'                     // Músculo-Esquelético - Quadril
  | 'MSK_KNEE'                    // Músculo-Esquelético - Joelho
  | 'MSK_ELBOW'                   // Músculo-Esquelético - Cotovelo
  | 'MSK_ARM'                     // Músculo-Esquelético - Braço
  | 'MSK_FOREARM'                 // Músculo-Esquelético - Antebraço
  | 'MSK_THIGH'                   // Músculo-Esquelético - Coxa
  | 'MSK_LEG';                    // Músculo-Esquelético - Perna

export type TransducerType = 'CONVEX' | 'LINEAR' | 'SECTOR' | 'ENDOCAVITARY';

export interface ExamMeasurement {
  id: string;
  label?: string;
  value: string;
  source: 'caliper' | 'manual';
}

export const MAX_EXAM_IMAGES = 8;

export interface UltrasoundExam {
  id: string;
  patientId: string;
  specialty: UltrasoundSpecialty | '';
  status: 'PENDING' | 'REPORTED';
  transducer: TransducerType | '';
  capturedImageUrl?: string;
  capturedImageUrls?: string[];
  manualFindingText?: string;
  viewerMeasurements?: ExamMeasurement[];
}

export function getExamImages(
  exam?: Pick<UltrasoundExam, 'capturedImageUrl' | 'capturedImageUrls'> | null
): string[] {
  if (!exam) return [];
  if (Array.isArray(exam.capturedImageUrls) && exam.capturedImageUrls.length > 0) {
    return exam.capturedImageUrls.filter((u): u is string => typeof u === 'string' && u.length > 0);
  }
  if (typeof exam.capturedImageUrl === 'string' && exam.capturedImageUrl.length > 0) {
    return [exam.capturedImageUrl];
  }
  return [];
}
