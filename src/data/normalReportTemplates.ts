import {
  ExamMeasurement,
  TransducerType,
  UltrasoundSpecialty,
} from '../types/ultrasound';
import { StandardizedRadiologyReport } from '../types/report';
import { AppLanguage } from '../i18n/translations';

export interface ReportTemplatePatch {
  isNormal?: boolean;
  alteredFindings?: Array<{
    region: string;
    description: string;
    measurements?: string;
  }>;
  primaryDiagnosis?: string;
  differentialDiagnoses?: string[];
  classificationScore?: string;
  technicalLimitations?: string;
  medicalLiterature?: Array<{
    guidelineOrStudy: string;
    organizationOrJournal: string;
    year: number;
    summaryOfEvidence: string;
  }>;
}

interface NormalTemplateSpec {
  protocolName: { pt: string; en: string; es: string };
  defaultTransducer: TransducerType;
  findings: Array<{
    region: { pt: string; en: string; es: string };
    description: { pt: string; en: string; es: string };
  }>;
  primaryDiagnosis: { pt: string; en: string; es: string };
  citation: {
    guidelineOrStudy: string;
    organizationOrJournal: string;
    year: number;
    summaryOfEvidence: { pt: string; en: string; es: string };
  };
}

const TRANSDUCER_LABELS: Record<
  TransducerType,
  { pt: string; en: string; es: string }
> = {
  CONVEX: {
    pt: 'Transdutor convexo multifrequencial (2–5 MHz)',
    en: 'Multifrequency curvilinear transducer (2–5 MHz)',
    es: 'Transductor convexo multifrecuencia (2–5 MHz)',
  },
  LINEAR: {
    pt: 'Transdutor linear de alta frequência (7–15 MHz)',
    en: 'High-frequency linear transducer (7–15 MHz)',
    es: 'Transductor lineal de alta frecuencia (7–15 MHz)',
  },
  ENDOCAVITARY: {
    pt: 'Transdutor endocavitário multifrequencial (5–9 MHz)',
    en: 'Multifrequency endocavitary transducer (5–9 MHz)',
    es: 'Transductor endocavitario multifrecuencia (5–9 MHz)',
  },
  SECTOR: {
    pt: 'Transdutor setorial multifrequencial (2–4 MHz)',
    en: 'Multifrequency phased-array transducer (2–4 MHz)',
    es: 'Transductor sectorial multifrecuencia (2–4 MHz)',
  },
};

const DEFAULT_NORMAL_DIAGNOSIS = {
  pt: 'Exame ultrassonográfico dentro dos limites da normalidade.',
  en: 'Ultrasound examination within normal limits.',
  es: 'Estudio ecográfico dentro de los límites de la normalidad.',
};

const MSK_CITATION = {
  guidelineOrStudy: 'Échographie Musculosquelettique (3e éd.)',
  organizationOrJournal: 'Nicolas Sans & Franck Lapègue (Elsevier)',
  year: 2021,
  summaryOfEvidence: {
    pt: 'Padronização sistemática da avaliação ultrassonográfica tendínea, ligamentar e articular.',
    en: 'Systematic ultrasound standardization of tendons, ligaments, and joint recesses.',
    es: 'Estandarización sistemática ecográfica de tendones, ligamentos y recesos articulares.',
  },
};

const CHAMMAS_CITATION = {
  guidelineOrStudy: 'Ultrassonografia Abdominal e Geral',
  organizationOrJournal: 'Chammas & Cerri',
  year: 2021,
  summaryOfEvidence: {
    pt: 'Critérios morfológicos e biométricos de referência para avaliação ultrassonográfica de rotina.',
    en: 'Morphological and biometric reference criteria for routine ultrasound evaluation.',
    es: 'Criterios morfológicos y biométricos de referencia para ecografía de rutina.',
  },
};

const ISUOG_OB_CITATION = {
  guidelineOrStudy: 'ISUOG Practice Guidelines: Routine Obstetric Ultrasound',
  organizationOrJournal: 'ISUOG',
  year: 2022,
  summaryOfEvidence: {
    pt: 'Diretriz internacional para biometria fetal, vitalidade, anexos e rastreamento anatômico.',
    en: 'International guideline for fetal biometry, vitality, annexes, and anatomical screening.',
    es: 'Guía internacional para biometría fetal, vitalidad, anexos y tamizaje anatómico.',
  },
};

const NORMAL_TEMPLATES: Record<UltrasoundSpecialty, NormalTemplateSpec> = {
  ABDOMEN: {
    protocolName: {
      pt: 'Ultrassonografia de Abdome Total',
      en: 'Complete Abdominal Ultrasound',
      es: 'Ecografía de Abdomen Total',
    },
    defaultTransducer: 'CONVEX',
    findings: [
      {
        region: { pt: 'Fígado', en: 'Liver', es: 'Hígado' },
        description: {
          pt: 'Dimensões, contornos e ecotextura parenquimatosa normais, sem lesões focais.',
          en: 'Normal size, smooth contours, and homogeneous parenchymal echotexture without focal lesions.',
          es: 'Dimensiones, contornos y ecoestructura parenquimatosa normales, sin lesiones focales.',
        },
      },
      {
        region: { pt: 'Vesícula Biliar e Vias Biliares', en: 'Gallbladder & Bile Ducts', es: 'Vesícula y Vías Biliares' },
        description: {
          pt: 'Vesícula biliar normodistendida, paredes finas, conteúdo anecoico sem cálculos; vias biliares intra e extra-hepáticas de calibre preservado.',
          en: 'Normally distended thin-walled gallbladder without calculi; no intrahepatic or extrahepatic biliary dilation.',
          es: 'Vesícula normodistendida de paredes finas sin cálculos; vías biliares sin dilatación.',
        },
      },
      {
        region: { pt: 'Pâncreas', en: 'Pancreas', es: 'Páncreas' },
        description: {
          pt: 'Dimensões, contornos e ecotextura habituais nos segmentos acessíveis, sem dilatação ductal.',
          en: 'Normal size and echotexture in visualized segments without ductal dilation.',
          es: 'Dimensiones y ecoestructura habituales en segmentos accesibles, sin dilatación ductal.',
        },
      },
      {
        region: { pt: 'Baço', en: 'Spleen', es: 'Bazo' },
        description: {
          pt: 'Dimensões normais, contornos regulares e parênquima homogêneo.',
          en: 'Normal size, regular contours, and homogeneous parenchyma.',
          es: 'Dimensiones normales, contornos regulares y parénquima homogéneo.',
        },
      },
      {
        region: { pt: 'Rins', en: 'Kidneys', es: 'Riñones' },
        description: {
          pt: 'Tópicos, dimensões e relação corticomedular preservadas, sem cálculos ou hidronefrose.',
          en: 'Normal position, size, and corticomedullary differentiation without calculi or hydronephrosis.',
          es: 'Tópicos, dimensiones y diferenciación corticomedular conservadas, sin cálculos ni hidronefrosis.',
        },
      },
      {
        region: { pt: 'Aorta Abdominal e Veia Cava Inferior', en: 'Abdominal Aorta & IVC', es: 'Aorta Abdominal y VCI' },
        description: {
          pt: 'Calibre e trajeto preservados nos segmentos avaliados.',
          en: 'Normal caliber and course in visualized segments.',
          es: 'Calibre y trayecto conservados en los segmentos evaluados.',
        },
      },
      {
        region: { pt: 'Bexiga e Cavidade Peritoneal', en: 'Bladder & Peritoneal Cavity', es: 'Vejiga y Cavidad Peritoneal' },
        description: {
          pt: 'Bexiga de paredes regulares e conteúdo anecoico; ausência de líquido livre na cavidade abdominal.',
          en: 'Smooth-walled anechoic urinary bladder; no free intraperitoneal fluid.',
          es: 'Vejiga de paredes regulares y contenido anecoico; sin líquido libre peritoneal.',
        },
      },
    ],
    primaryDiagnosis: DEFAULT_NORMAL_DIAGNOSIS,
    citation: CHAMMAS_CITATION,
  },

  URINARY_KIDNEYS: {
    protocolName: {
      pt: 'Ultrassonografia de Rins e Vias Urinárias',
      en: 'Renal and Urinary Tract Ultrasound',
      es: 'Ecografía Renal y de Vías Urinarias',
    },
    defaultTransducer: 'CONVEX',
    findings: [
      {
        region: { pt: 'Rim Direito', en: 'Right Kidney', es: 'Riñón Derecho' },
        description: {
          pt: 'Tópico, dimensões e contornos normais, parênquima de espessura e ecogenicidade preservadas, sem cálculos ou dilatação pielocalicinal.',
          en: 'Normal position, size, and parenchymal echogenicity without calculi or pelvicalyceal dilation.',
          es: 'Tópico, dimensiones y ecogenicidad parenquimatosa normales, sin cálculos ni dilatación.',
        },
      },
      {
        region: { pt: 'Rim Esquerdo', en: 'Left Kidney', es: 'Riñón Izquierdo' },
        description: {
          pt: 'Tópico, dimensões e contornos normais, parênquima de espessura e ecogenicidade preservadas, sem cálculos ou dilatação pielocalicinal.',
          en: 'Normal position, size, and parenchymal echogenicity without calculi or pelvicalyceal dilation.',
          es: 'Tópico, dimensiones y ecogenicidad parenquimatosa normales, sin cálculos ni dilatación.',
        },
      },
      {
        region: { pt: 'Ureteres', en: 'Ureters', es: 'Uréteres' },
        description: {
          pt: 'Sem sinais de dilatação nos segmentos acessíveis.',
          en: 'No dilation in visualized segments.',
          es: 'Sin signos de dilatación en los segmentos accesibles.',
        },
      },
      {
        region: { pt: 'Bexiga Urinária', en: 'Urinary Bladder', es: 'Vejiga Urinaria' },
        description: {
          pt: 'Boa repleção, paredes finas e regulares, conteúdo anecoico sem lesões vegetantes ou cálculos.',
          en: 'Adequately distended with smooth thin walls and anechoic lumen without calculi or masses.',
          es: 'Buena repleción, paredes finas y regulares, contenido anecoico sin litiasis ni masas.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia de rins e vias urinárias dentro dos limites da normalidade.',
      en: 'Renal and urinary tract ultrasound within normal limits.',
      es: 'Ecografía renal y de vías urinarias dentro de límites normales.',
    },
    citation: {
      guidelineOrStudy: 'ACR–AIUM Practice Parameter for Urinary Tract Ultrasound',
      organizationOrJournal: 'ACR / AIUM',
      year: 2023,
      summaryOfEvidence: {
        pt: 'Protocolo de referência para rastreamento de nefrolitíase, hidronefrose e avaliação vesical.',
        en: 'Reference protocol for nephrolithiasis, hydronephrosis, and urinary bladder evaluation.',
        es: 'Protocolo de referencia para nefrolitiasis, hidronefrosis y evaluación vesical.',
      },
    },
  },

  PELVIC_GYN: {
    protocolName: {
      pt: 'Ultrassonografia Pélvica / Transvaginal',
      en: 'Pelvic / Transvaginal Ultrasound',
      es: 'Ecografía Pélvica / Transvaginal',
    },
    defaultTransducer: 'ENDOCAVITARY',
    findings: [
      {
        region: { pt: 'Útero', en: 'Uterus', es: 'Útero' },
        description: {
          pt: 'Em anteversoflexão, dimensões e contornos normais, miométrio homogêneo sem lesões focais.',
          en: 'Anteverted, normal size and smooth contours, homogeneous myometrium without focal lesions.',
          es: 'En anteversoflexión, dimensiones y contornos normales, miometrio homogéneo sin lesiones focales.',
        },
      },
      {
        region: { pt: 'Endométrio', en: 'Endometrium', es: 'Endometrio' },
        description: {
          pt: 'Centrado, homogêneo e de espessura compatível com a fase do ciclo.',
          en: 'Centered, homogeneous, with thickness appropriate for menstrual phase.',
          es: 'Centrado, homogéneo y de grosor acorde a la fase del ciclo.',
        },
      },
      {
        region: { pt: 'Ovário Direito', en: 'Right Ovary', es: 'Ovario Derecho' },
        description: {
          pt: 'Tópico, dimensões e ecotextura folicular preservadas, sem cistos patológicos.',
          en: 'Normal position, volume, and follicular appearance without pathologic cysts.',
          es: 'Tópico, volumen y ecoestructura folicular normales, sin quistes patológicos.',
        },
      },
      {
        region: { pt: 'Ovário Esquerdo', en: 'Left Ovary', es: 'Ovario Izquierdo' },
        description: {
          pt: 'Tópico, dimensões e ecotextura folicular preservadas, sem cistos patológicos.',
          en: 'Normal position, volume, and follicular appearance without pathologic cysts.',
          es: 'Tópico, volumen y ecoestructura folicular normales, sin quistes patológicos.',
        },
      },
      {
        region: { pt: 'Fundo de Saco Posterior', en: 'Posterior Cul-de-sac', es: 'Fondo de Saco Posterior' },
        description: {
          pt: 'Livre, sem líquido livre patológico ou massas anexiais.',
          en: 'Clear, without pathologic free fluid or adnexal masses.',
          es: 'Libre, sin líquido libre patológico ni masas anexiales.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia pélvica ginecológica dentro dos limites da normalidade.',
      en: 'Gynecologic pelvic ultrasound within normal limits.',
      es: 'Ecografía pélvica ginecológica dentro de límites normales.',
    },
    citation: {
      guidelineOrStudy: 'Ultrassonografia em Ginecologia e Obstetrícia',
      organizationOrJournal: 'Luiz Antônio Bailão',
      year: 2020,
      summaryOfEvidence: {
        pt: 'Critérios ecográficos padronizados para avaliação uterina, endometrial e anexial.',
        en: 'Standardized sonographic criteria for uterine, endometrial, and adnexal assessment.',
        es: 'Criterios ecográficos estandarizados para evaluación uterina, endometrial y anexial.',
      },
    },
  },

  OBSTETRIC_INITIAL: {
    protocolName: {
      pt: 'Ultrassonografia Obstétrica do 1º Trimestre',
      en: 'First-Trimester Obstetric Ultrasound',
      es: 'Ecografía Obstétrica del 1.er Trimestre',
    },
    defaultTransducer: 'ENDOCAVITARY',
    findings: [
      {
        region: { pt: 'Saco Gestacional', en: 'Gestational Sac', es: 'Saco Gestacional' },
        description: {
          pt: 'Tópico, intrauterino, de contornos regulares e reação decidual preservada, sem hematomas subcoriônicos.',
          en: 'Intrauterine, regular contours with preserved decidual reaction and no subchorionic hematoma.',
          es: 'Intrauterino, contornos regulares y reacción decidual conservada, sin hematoma subcoriónico.',
        },
      },
      {
        region: { pt: 'Vesícula Vitelínica', en: 'Yolk Sac', es: 'Vesícula Vitelina' },
        description: {
          pt: 'Presente, morfologia e dimensões habituais.',
          en: 'Present with normal morphology and diameter.',
          es: 'Presente, morfología y dimensiones habituales.',
        },
      },
      {
        region: { pt: 'Embrião e Vitalidade', en: 'Embryo & Vitality', es: 'Embrión y Vitalidad' },
        description: {
          pt: 'Embrião único identificado com atividade cardíaca presente e ritmo regular.',
          en: 'Single live embryo identified with regular cardiac activity.',
          es: 'Embrión único identificado con actividad cardíaca presente y regular.',
        },
      },
      {
        region: { pt: 'Útero e Anexos', en: 'Uterus & Adnexa', es: 'Útero y Anexos' },
        description: {
          pt: 'Miométrio homogêneo e regiões anexiais sem alterações patológicas; colo uterino fechado.',
          en: 'Homogeneous myometrium, unremarkable adnexa, and closed cervix.',
          es: 'Miometrio homogéneo, anexos sin alteraciones y cérvix cerrado.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Gestação tópica única de 1º trimestre com vitalidade preservada, sem alterações ecográficas.',
      en: 'Single live intrauterine first-trimester pregnancy within normal limits.',
      es: 'Gestación intrauterina única del 1.er trimestre con vitalidad conservada.',
    },
    citation: ISUOG_OB_CITATION,
  },

  OBSTETRIC_SECOND_TRIMESTER: {
    protocolName: {
      pt: 'Ultrassonografia Obstétrica do 2º Trimestre',
      en: 'Second-Trimester Obstetric Ultrasound',
      es: 'Ecografía Obstétrica del 2.º Trimestre',
    },
    defaultTransducer: 'CONVEX',
    findings: [
      {
        region: { pt: 'Vitalidade e Estática Fetal', en: 'Fetal Vitality & Lie', es: 'Vitalidad y Estática Fetal' },
        description: {
          pt: 'Feto único, ativo, com batimentos cardíacos presentes e ritmo regular.',
          en: 'Single active fetus with regular cardiac activity.',
          es: 'Feto único, activo, con actividad cardíaca presente y regular.',
        },
      },
      {
        region: { pt: 'Biometria Fetal', en: 'Fetal Biometry', es: 'Biometría Fetal' },
        description: {
          pt: 'Parâmetros biométricos proporcionais e adequados para a idade gestacional.',
          en: 'Biometric parameters symmetric and appropriate for gestational age.',
          es: 'Parámetros biométricos proporcionados y acordes a la edad gestacional.',
        },
      },
      {
        region: { pt: 'Placenta', en: 'Placenta', es: 'Placenta' },
        description: {
          pt: 'Normoinserida, ecotextura homogênea compatível com a idade gestacional, sem áreas de descolamento.',
          en: 'Normally implanted with homogeneous echotexture appropriate for gestational age and no abruption.',
          es: 'Normoinserta, ecoestructura homogénea acorde a la edad gestacional, sin desprendimiento.',
        },
      },
      {
        region: { pt: 'Líquido Amniótico e Cordão', en: 'Amniotic Fluid & Cord', es: 'Líquido Amniótico y Cordón' },
        description: {
          pt: 'Volume de líquido amniótico normal; cordão umbilical com inserção habitual.',
          en: 'Normal amniotic fluid volume; normal umbilical cord appearance.',
          es: 'Volumen de líquido amniótico normal; cordón umbilical de aspecto habitual.',
        },
      },
      {
        region: { pt: 'Colo Uterino', en: 'Cervix', es: 'Cérvix' },
        description: {
          pt: 'Fechado e de aspecto preservado à avaliação.',
          en: 'Closed with preserved appearance.',
          es: 'Cerrado y de aspecto conservado.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Gestação tópica única de 2º trimestre com vitalidade, biometria e anexos dentro da normalidade.',
      en: 'Single live second-trimester pregnancy with normal biometry and annexes.',
      es: 'Gestación única del 2.º trimestre con vitalidad, biometría y anexos normales.',
    },
    citation: ISUOG_OB_CITATION,
  },

  OBSTETRIC_THIRD_TRIMESTER: {
    protocolName: {
      pt: 'Ultrassonografia Obstétrica do 3º Trimestre',
      en: 'Third-Trimester Obstetric Ultrasound',
      es: 'Ecografía Obstétrica del 3.er Trimestre',
    },
    defaultTransducer: 'CONVEX',
    findings: [
      {
        region: { pt: 'Vitalidade e Apresentação Fetal', en: 'Fetal Vitality & Presentation', es: 'Vitalidad y Presentación Fetal' },
        description: {
          pt: 'Feto único em apresentação cefálica, com batimentos cardíacos regulares e movimentação ativa presente.',
          en: 'Single fetus in cephalic presentation with regular cardiac activity and active movements.',
          es: 'Feto único en presentación cefálica con actividad cardíaca regular y movimientos activos.',
        },
      },
      {
        region: { pt: 'Biometria e Crescimento Fetal', en: 'Fetal Biometry & Growth', es: 'Biometría y Crecimiento Fetal' },
        description: {
          pt: 'Crescimento e estimativa ponderal adequados para a idade gestacional.',
          en: 'Interval growth and estimated fetal weight appropriate for gestational age.',
          es: 'Crecimiento y peso fetal estimado acordes a la edad gestacional.',
        },
      },
      {
        region: { pt: 'Placenta', en: 'Placenta', es: 'Placenta' },
        description: {
          pt: 'Normoinserida, grau de maturação compatível com a idade gestacional, sem sinais de descolamento.',
          en: 'Normally implanted with maturation grade appropriate for gestational age and no abruption.',
          es: 'Normoinserta, grado de maduración acorde a la edad gestacional, sin desprendimiento.',
        },
      },
      {
        region: { pt: 'Líquido Amniótico e Cordão', en: 'Amniotic Fluid & Cord', es: 'Líquido Amniótico y Cordón' },
        description: {
          pt: 'Volume de líquido amniótico normal (ILA/MBV preservado); cordão umbilical sem alterações evidentes.',
          en: 'Normal amniotic fluid volume (preserved AFI/SDP); unremarkable umbilical cord.',
          es: 'Volumen de líquido amniótico normal (ILA/BVM conservado); cordón umbilical sin alteraciones.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Gestação tópica única de 3º trimestre com vitalidade, crescimento fetal e líquido amniótico normais.',
      en: 'Single live third-trimester pregnancy with normal fetal growth and amniotic fluid.',
      es: 'Gestación única del 3.er trimestre con vitalidad, crecimiento y líquido amniótico normales.',
    },
    citation: ISUOG_OB_CITATION,
  },

  OBSTETRIC_MORPH_1ST: {
    protocolName: {
      pt: 'Ultrassonografia Morfológica do 1º Trimestre (11–14 Semanas)',
      en: 'First-Trimester Morphological Ultrasound (11–14 Weeks)',
      es: 'Ecografía Morfológica del 1.er Trimestre (11–14 Semanas)',
    },
    defaultTransducer: 'CONVEX',
    findings: [
      {
        region: { pt: 'Vitalidade e Biometria (1º Trimestre)', en: 'Vitality & 1st-Tri Biometry', es: 'Vitalidad y Biometría (1.er Tri)' },
        description: {
          pt: 'Feto único, ativo, com batimentos cardíacos regulares e CCN compatível com o período morfológico do 1º trimestre.',
          en: 'Single active fetus with regular cardiac activity and CRL within the 11–14 week window.',
          es: 'Feto único, activo, con actividad cardíaca regular y LCC compatible con el 1.er trimestre.',
        },
      },
      {
        region: { pt: 'Marcadores Cromossômicos (TN / Osso Nasal / Ducto Venoso)', en: 'Chromosomal Markers (NT / NB / DV)', es: 'Marcadores Cromosómicos (TN / HN / DV)' },
        description: {
          pt: 'Translucência nucal dentro da normalidade para o CCN, osso nasal presente e ducto venoso com onda-A positiva.',
          en: 'Nuchal translucency within normal limits for CRL, nasal bone present, and positive ductus venosus a-wave.',
          es: 'Translucencia nucal normal para LCC, hueso nasal presente y ductus venoso con onda-A positiva.',
        },
      },
      {
        region: { pt: 'Anatomia Fetal Precoce', en: 'Early Fetal Anatomy', es: 'Anatomía Fetal Temprana' },
        description: {
          pt: 'Calota craniana íntegra, foice e plexos coroides simétricos, estômago tópico, parede abdominal anterior íntegra, bexiga visualizada e quatro membros identificados.',
          en: 'Intact cranial vault with symmetric choroid plexuses, normal stomach bubble, intact anterior abdominal wall, visible bladder, and four limbs identified.',
          es: 'Calota craneal íntegra, plexos coroideos simétricos, estómago tópico, pared abdominal íntegra, vejiga visible y cuatro extremidades identificadas.',
        },
      },
      {
        region: { pt: 'Placenta e Líquido Amniótico', en: 'Placenta & Amniotic Fluid', es: 'Placenta y Líquido Amniótico' },
        description: {
          pt: 'Trofoblasto/placenta de aspecto homogêneo sem hematomas; volume de líquido amniótico preservado.',
          en: 'Homogeneous placenta/trophoblast without hematoma; normal amniotic fluid volume.',
          es: 'Trofoblasto/placenta homogénea sin hematomas; volumen de líquido amniótico normal.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia morfológica do 1º trimestre dentro dos limites da normalidade para a idade gestacional.',
      en: 'First-trimester morphological ultrasound within normal limits for gestational age.',
      es: 'Ecografía morfológica del 1.er trimestre dentro de los límites de la normalidad.',
    },
    citation: {
      guidelineOrStudy: 'ISUOG Practice Guidelines: 11–14 Week Fetal Ultrasound Scan',
      organizationOrJournal: 'ISUOG / FMF',
      year: 2023,
      summaryOfEvidence: {
        pt: 'Protocolo sistemático para rastreamento morfológico e marcadores cromossômicos do 1º trimestre.',
        en: 'Systematic protocol for first-trimester fetal anatomy and chromosomal marker screening.',
        es: 'Protocolo sistemático para anatomía fetal y marcadores cromosómicos del 1.er trimestre.',
      },
    },
  },

  OBSTETRIC_MORPH_2ND: {
    protocolName: {
      pt: 'Ultrassonografia Morfológica do 2º Trimestre (20–24 Semanas)',
      en: 'Second-Trimester Morphological / Anatomy Ultrasound (20–24 Weeks)',
      es: 'Ecografía Morfológica del 2.º Trimestre (20–24 Semanas)',
    },
    defaultTransducer: 'CONVEX',
    findings: [
      {
        region: { pt: 'Vitalidade e Biometria Fetal', en: 'Fetal Vitality & Biometry', es: 'Vitalidad y Biometría Fetal' },
        description: {
          pt: 'Feto único, ativo, com batimentos cardíacos regulares e biometria proporcional adequada para a idade gestacional.',
          en: 'Single active fetus with regular cardiac activity and symmetric biometry appropriate for gestational age.',
          es: 'Feto único, activo, con actividad cardíaca regular y biometría proporcionada.',
        },
      },
      {
        region: { pt: 'Crânio e Sistema Nervoso Central', en: 'Cranium & CNS', es: 'Cráneo y SNC' },
        description: {
          pt: 'Calota craniana íntegra, linha média centrada, cavum do septo pelúcido e tálamos normais, átrios ventriculares (< 10 mm), cerebelo, cisterna magna e prega nucal (< 6 mm) preservados.',
          en: 'Intact skull, centered falx, normal CSP and thalami, lateral ventricles < 10 mm, normal cerebellum, cisterna magna, and nuchal fold < 6 mm.',
          es: 'Calota íntegra, línea media centrada, CSP y tálamos normales, ventrículos < 10 mm, cerebelo, cisterna magna y pliegue nucal normales.',
        },
      },
      {
        region: { pt: 'Face e Pescoço', en: 'Face & Neck', es: 'Cara y Cuello' },
        description: {
          pt: 'Órbitas simétricas, osso nasal presente, lábio superior contínuo e perfil facial harmônico.',
          en: 'Symmetric orbits, nasal bone present, intact upper lip, and normal facial profile.',
          es: 'Órbitas simétricas, hueso nasal presente, labio superior íntegro y perfil facial normal.',
        },
      },
      {
        region: { pt: 'Tórax e Coração Fetal', en: 'Thorax & Fetal Heart', es: 'Tórax y Corazón Fetal' },
        description: {
          pt: 'Campos pulmonares homogêneos, diafragma íntegro, situs solitus, corte de quatro câmaras simétrico, vias de saída (VSVE/VSVD) e corte de três vasos e traqueia preservados.',
          en: 'Homogeneous lungs, intact diaphragm, situs solitus, symmetric four-chamber view, and normal outflow tracts and 3VT view.',
          es: 'Pulmones homogéneos, diafragma íntegro, situs solitus, 4 cámaras simétricas, tractos de salida y corte 3VT normales.',
        },
      },
      {
        region: { pt: 'Abdome e Trato Urinário', en: 'Abdomen & Urinary Tract', es: 'Abdomen y Tracto Urinario' },
        description: {
          pt: 'Parede abdominal íntegra com cordão de 3 vasos, estômago tópico, alças intestinais normoecogênicas, rins tópicos sem pielectasia e bexiga contornada por duas artérias umbilicais.',
          en: 'Intact abdominal wall with 3-vessel cord, normal stomach and bowel, normal kidneys without pyelectasis, and bladder flanked by two umbilical arteries.',
          es: 'Pared abdominal íntegra con cordón de 3 vasos, estómago tópico, asas normales, riñones sin pielectasia y vejiga con 2 arterias umbilicales.',
        },
      },
      {
        region: { pt: 'Coluna Vertebral e Extremidades', en: 'Spine & Extremities', es: 'Columna Vertebral y Extremidades' },
        description: {
          pt: 'Coluna vertebral alinhada com revestimento cutâneo íntegro; ossos longos, mãos e pés bem formados e móveis.',
          en: 'Aligned spine with intact overlying skin; well-formed symmetric long bones, hands, and feet.',
          es: 'Columna alineada con cobertura cutánea íntegra; huesos largos, manos y pies bien conformados.',
        },
      },
      {
        region: { pt: 'Placenta e Líquido Amniótico', en: 'Placenta & Amniotic Fluid', es: 'Placenta y Líquido Amniótico' },
        description: {
          pt: 'Placenta normoinserida e homogênea; volume de líquido amniótico normal.',
          en: 'Normally implanted homogeneous placenta; normal amniotic fluid volume.',
          es: 'Placenta normoinserta homogénea; volumen de líquido amniótico normal.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia morfológica do 2º trimestre sem alterações anatômicas detectáveis pelo método.',
      en: 'Second-trimester morphological ultrasound without detectable structural anomalies.',
      es: 'Ecografía morfológica del 2.º trimestre sin anomalías estructurales detectables.',
    },
    citation: {
      guidelineOrStudy: 'ISUOG Practice Guidelines: Mid-Trimester Fetal Ultrasound Scan',
      organizationOrJournal: 'ISUOG',
      year: 2022,
      summaryOfEvidence: {
        pt: 'Checklist anatômico sistemático do 2º trimestre para rastreamento de malformações fetais.',
        en: 'Systematic mid-trimester anatomical checklist for fetal structural anomaly screening.',
        es: 'Lista de verificación anatómica sistemática del 2.º trimestre para tamizaje fetal.',
      },
    },
  },

  CERVICOMETRY: {
    protocolName: {
      pt: 'Ultrassonografia Transvaginal para Cervicometria',
      en: 'Transvaginal Cervicometry Ultrasound',
      es: 'Ecografía Transvaginal de Cervicometría',
    },
    defaultTransducer: 'ENDOCAVITARY',
    findings: [
      {
        region: { pt: 'Colo Uterino (Comprimento Linear)', en: 'Cervical Length', es: 'Longitud Cervical' },
        description: {
          pt: 'Colo uterino avaliado por via transvaginal com comprimento linear preservado (≥ 25 mm) entre o orifício interno e o externo.',
          en: 'Transvaginal linear cervical length preserved (≥ 25 mm) from internal to external os.',
          es: 'Longitud lineal cervical por vía transvaginal conservada (≥ 25 mm) entre orificio interno y externo.',
        },
      },
      {
        region: { pt: 'Orifício Interno e Canal Endocervical', en: 'Internal Os & Endocervical Canal', es: 'Orificio Interno y Canal Endocervical' },
        description: {
          pt: 'Orifício interno fechado, sem sinais de afunilamento ao repouso ou à manobra de compressão; canal endocervical fechado e regular.',
          en: 'Closed internal os without funneling at rest or with fundal pressure; regular closed endocervical canal.',
          es: 'Orificio interno cerrado sin embudización; canal endocervical cerrado y regular.',
        },
      },
      {
        region: { pt: 'Pesquisa de Sludge', en: 'Amniotic Fluid Sludge', es: 'Búsqueda de Sludge' },
        description: {
          pt: 'Ausência de material ecogênico livre (sludge) junto ao orifício interno.',
          en: 'No amniotic fluid sludge identified adjacent to the internal os.',
          es: 'Ausencia de material ecogénico (sludge) junto al orificio interno.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Cervicometria transvaginal dentro dos limites da normalidade, sem sinais de encurtamento cervical ou afunilamento.',
      en: 'Transvaginal cervicometry within normal limits, without cervical shortening or funneling.',
      es: 'Cervicometría transvaginal dentro de límites normales, sin acortamiento ni embudización.',
    },
    citation: {
      guidelineOrStudy: 'ISUOG Practice Guidelines: Role of Ultrasound in Prediction of Preterm Birth',
      organizationOrJournal: 'ISUOG',
      year: 2022,
      summaryOfEvidence: {
        pt: 'Critérios técnicos transvaginais para medida linear do colo uterino e pesquisa de afunilamento.',
        en: 'Technical transvaginal criteria for linear cervical length measurement and funneling assessment.',
        es: 'Criterios técnicos transvaginales para longitud cervical y detección de embudización.',
      },
    },
  },

  THYROID: {
    protocolName: {
      pt: 'Ultrassonografia da Tireoide',
      en: 'Thyroid Ultrasound',
      es: 'Ecografía de Tiroides',
    },
    defaultTransducer: 'LINEAR',
    findings: [
      {
        region: { pt: 'Lobo Direito', en: 'Right Lobe', es: 'Lóbulo Derecho' },
        description: {
          pt: 'Tópico, dimensões e contornos normais, ecotextura parenquimatosa homogênea, sem nódulos ou cistos.',
          en: 'Normal size, smooth contours, and homogeneous parenchyma without nodules or cysts.',
          es: 'Dimensiones y contornos normales, parénquima homogéneo sin nódulos ni quistes.',
        },
      },
      {
        region: { pt: 'Lobo Esquerdo', en: 'Left Lobe', es: 'Lóbulo Izquierdo' },
        description: {
          pt: 'Tópico, dimensões e contornos normais, ecotextura parenquimatosa homogênea, sem nódulos ou cistos.',
          en: 'Normal size, smooth contours, and homogeneous parenchyma without nodules or cysts.',
          es: 'Dimensiones y contornos normales, parénquima homogéneo sin nódulos ni quistes.',
        },
      },
      {
        region: { pt: 'Istmo', en: 'Isthmus', es: 'Istmo' },
        description: {
          pt: 'Espessura e ecotextura preservadas, sem lesões focais.',
          en: 'Normal thickness and echotexture without focal lesions.',
          es: 'Grosor y ecoestructura conservados, sin lesiones focales.',
        },
      },
      {
        region: { pt: 'Linfonodos Cervicais', en: 'Cervical Lymph Nodes', es: 'Ganglios Cervicales' },
        description: {
          pt: 'Sem linfonodomegalias suspeitas nas cadeias cervicais avaliadas.',
          en: 'No suspicious cervical lymphadenopathy in visualized chains.',
          es: 'Sin adenomegalias sospechosas en las cadenas cervicales evaluadas.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia da glândula tireoide dentro dos limites da normalidade.',
      en: 'Thyroid ultrasound within normal limits.',
      es: 'Ecografía tiroidea dentro de los límites de la normalidad.',
    },
    citation: {
      guidelineOrStudy: 'ACR TI-RADS White Paper',
      organizationOrJournal: 'American College of Radiology (ACR)',
      year: 2017,
      summaryOfEvidence: {
        pt: 'Sistema padronizado de estratificação e descrição ecográfica do parênquima e nódulos tireoidianos.',
        en: 'Standardized reporting and risk stratification system for thyroid parenchyma and nodules.',
        es: 'Sistema estandarizado de informe y estratificación ecográfica tiroidea.',
      },
    },
  },

  CERVICAL: {
    protocolName: {
      pt: 'Ultrassonografia da Região Cervical',
      en: 'Cervical Soft Tissue & Gland Ultrasound',
      es: 'Ecografía de Región Cervical',
    },
    defaultTransducer: 'LINEAR',
    findings: [
      {
        region: { pt: 'Glândula Tireoide', en: 'Thyroid Gland', es: 'Glándula Tiroides' },
        description: {
          pt: 'Tópica, dimensões preservadas e parênquima homogêneo, sem nódulos.',
          en: 'Normal size and homogeneous parenchyma without nodules.',
          es: 'Dimensiones conservadas y parénquima homogéneo, sin nódulos.',
        },
      },
      {
        region: { pt: 'Glândulas Parótidas', en: 'Parotid Glands', es: 'Glándulas Parótidas' },
        description: {
          pt: 'Simétricas, dimensões e ecotextura homogêneas, sem lesões focais ou dilatação ductal.',
          en: 'Symmetric with homogeneous echotexture, without focal lesions or ductal dilation.',
          es: 'Simétricas, ecoestructura homogénea, sin lesiones focales ni dilatación ductal.',
        },
      },
      {
        region: { pt: 'Glândulas Submandibulares', en: 'Submandibular Glands', es: 'Glándulas Submandibulares' },
        description: {
          pt: 'Dimensões e ecotextura normais bilateralmente, sem cálculos ou massas.',
          en: 'Normal bilateral size and echotexture without calculi or masses.',
          es: 'Dimensiones y ecoestructura normales bilateralmente, sin litiasis ni masas.',
        },
      },
      {
        region: { pt: 'Cadeias Linfonodais Cervicais', en: 'Cervical Lymph Nodes', es: 'Cadenas Ganglionares Cervicales' },
        description: {
          pt: 'Ausência de linfonodomegalias de aspecto suspeito bilateralmente.',
          en: 'No suspicious bilateral cervical lymphadenopathy.',
          es: 'Ausencia de adenomegalias de aspecto sospechoso bilateralmente.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia cervical dentro dos limites da normalidade.',
      en: 'Cervical ultrasound within normal limits.',
      es: 'Ecografía cervical dentro de los límites de la normalidad.',
    },
    citation: CHAMMAS_CITATION,
  },

  BREAST: {
    protocolName: {
      pt: 'Ultrassonografia das Mamas',
      en: 'Breast Ultrasound',
      es: 'Ecografía Mamaria',
    },
    defaultTransducer: 'LINEAR',
    findings: [
      {
        region: { pt: 'Pele e Tecido Subcutâneo', en: 'Skin & Subcutaneous Tissue', es: 'Piel y Tejido Subcutáneo' },
        description: {
          pt: 'Pele de espessura normal e plano adiposo subcutâneo preservado bilateralmente.',
          en: 'Normal skin thickness and preserved bilateral subcutaneous fat planes.',
          es: 'Piel de grosor normal y plano subcutáneo conservado bilateralmente.',
        },
      },
      {
        region: { pt: 'Parênquima Fibroglandular', en: 'Fibroglandular Parenchyma', es: 'Parénquima Fibroglandular' },
        description: {
          pt: 'Ecotextura fibroglandular homogênea bilateralmente, sem nódulos sólidos, cistos ou distorções arquiteturais.',
          en: 'Homogeneous bilateral fibroglandular parenchyma without solid masses, cysts, or architectural distortion.',
          es: 'Parénquima fibroglandular homogéneo bilateralmente, sin nódulos sólidos, quistes ni distorsión.',
        },
      },
      {
        region: { pt: 'Ductos Retroareolares', en: 'Retroareolar Ducts', es: 'Conductos Retroareolares' },
        description: {
          pt: 'Calibre preservado, sem ectasia ductal ou conteúdo intraluminal.',
          en: 'Normal caliber without ductal ectasia or intraluminal lesions.',
          es: 'Calibre conservado, sin ectasia ductal ni lesiones intraluminales.',
        },
      },
      {
        region: { pt: 'Planos Musculares Peitorais', en: 'Pectoral Muscle Planes', es: 'Planos Musculares Pectorales' },
        description: {
          pt: 'Preservados bilateralmente, sem coleções ou alterações focais.',
          en: 'Preserved bilaterally without collections or focal abnormalities.',
          es: 'Conservados bilateralmente, sin colecciones ni alteraciones focales.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia mamária bilateral sem alterações ecográficas (BI-RADS 1).',
      en: 'Normal bilateral breast ultrasound (BI-RADS 1).',
      es: 'Ecografía mamaria bilateral normal (BI-RADS 1).',
    },
    citation: {
      guidelineOrStudy: 'ACR BI-RADS Atlas — Ultrasound (5th Edition)',
      organizationOrJournal: 'American College of Radiology (ACR)',
      year: 2013,
      summaryOfEvidence: {
        pt: 'Léxico padronizado e categorização diagnóstica BI-RADS para ultrassonografia mamária.',
        en: 'Standardized lexicon and BI-RADS diagnostic categorization for breast ultrasound.',
        es: 'Léxico estandarizado y categorización BI-RADS para ecografía mamaria.',
      },
    },
  },

  AXILLAE: {
    protocolName: {
      pt: 'Ultrassonografia das Regiões Axilares',
      en: 'Axillary Ultrasound',
      es: 'Ecografía de Regiones Axilares',
    },
    defaultTransducer: 'LINEAR',
    findings: [
      {
        region: { pt: 'Pele e Subcutâneo Axilar', en: 'Axillary Skin & Subcutis', es: 'Piel y Subcutáneo Axilar' },
        description: {
          pt: 'Espessura e ecogenicidade preservadas bilateralmente, sem coleções ou nódulos superficiais.',
          en: 'Normal bilateral thickness and echogenicity without collections or superficial masses.',
          es: 'Grosor y ecogenicidad conservados bilateralmente, sin colecciones ni nódulos.',
        },
      },
      {
        region: { pt: 'Gordura Axilar', en: 'Axillary Fat', es: 'Grasa Axilar' },
        description: {
          pt: 'Ecotextura habitual bilateralmente, sem tecido mamário acessório ou massas.',
          en: 'Normal bilateral echotexture without accessory breast tissue or masses.',
          es: 'Ecoestructura habitual bilateralmente, sin masas ni colecciones.',
        },
      },
      {
        region: { pt: 'Linfonodos Axilares', en: 'Axillary Lymph Nodes', es: 'Ganglios Axilares' },
        description: {
          pt: 'Linfonodos habituais de morfologia ovalada, cortical fina e hilo gorduroso preservado, sem linfonodomegalias suspeitas.',
          en: 'Benign-appearing oval lymph nodes with thin cortex and preserved fatty hilum; no suspicious adenopathy.',
          es: 'Ganglios de morfología ovalada, cortical fina e hilio graso conservado, sin adenomegalias sospechosas.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia das regiões axilares dentro dos limites da normalidade.',
      en: 'Bilateral axillary ultrasound within normal limits.',
      es: 'Ecografía axilar bilateral dentro de límites normales.',
    },
    citation: {
      guidelineOrStudy: 'ACR BI-RADS Atlas — Axillary Evaluation',
      organizationOrJournal: 'American College of Radiology (ACR)',
      year: 2013,
      summaryOfEvidence: {
        pt: 'Critérios morfológicos para diferenciação entre linfonodos axilares reacionais e suspeitos.',
        en: 'Morphological criteria for evaluating benign versus suspicious axillary lymph nodes.',
        es: 'Criterios morfológicos para evaluación de ganglios axilares normales y sospechosos.',
      },
    },
  },

  POCUS_FAST: {
    protocolName: {
      pt: 'Ultrassonografia POCUS / Protocolo FAST',
      en: 'POCUS / FAST Ultrasound',
      es: 'Ecografía POCUS / Protocolo FAST',
    },
    defaultTransducer: 'SECTOR',
    findings: [
      {
        region: { pt: 'Espaço Hepatorrenal (Morison)', en: 'Hepatorenal Recess (Morison)', es: 'Espacio Hepatorrenal (Morison)' },
        description: {
          pt: 'Ausência de líquido livre no espaço hepatorrenal.',
          en: 'No free fluid in the hepatorenal recess.',
          es: 'Ausencia de líquido libre en el espacio hepatorrenal.',
        },
      },
      {
        region: { pt: 'Espaço Esplenorrenal', en: 'Splenorenal Recess', es: 'Espacio Esplenorrenal' },
        description: {
          pt: 'Ausência de líquido livre no espaço esplenorrenal.',
          en: 'No free fluid in the splenorenal recess.',
          es: 'Ausencia de líquido libre en el espacio esplenorrenal.',
        },
      },
      {
        region: { pt: 'Janela Pélvica (Retovesical / Retouterina)', en: 'Pelvic Window', es: 'Ventana Pélvica' },
        description: {
          pt: 'Ausência de líquido livre na cavidade pélvica.',
          en: 'No free pelvic fluid.',
          es: 'Ausencia de líquido libre en la cavidad pélvica.',
        },
      },
      {
        region: { pt: 'Janela Subxifoide (Pericárdio)', en: 'Subxiphoid Window (Pericardium)', es: 'Ventana Subxifoidea (Pericardio)' },
        description: {
          pt: 'Ausência de derrame pericárdico; contratilidade cardíaca preservada.',
          en: 'No pericardial effusion; preserved cardiac contractility.',
          es: 'Ausencia de derrame pericárdico; contractilidad cardíaca conservada.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Protocolo FAST negativo para líquido livre intraperitoneal e derrame pericárdico.',
      en: 'FAST examination negative for free intraperitoneal fluid and pericardial effusion.',
      es: 'Protocolo FAST negativo para líquido libre intraperitoneal y derrame pericárdico.',
    },
    citation: {
      guidelineOrStudy: 'ACEP Emergency Ultrasound Guidelines',
      organizationOrJournal: 'ACEP',
      year: 2023,
      summaryOfEvidence: {
        pt: 'Padronização das janelas acústicas do protocolo FAST na avaliação à beira-leito.',
        en: 'Standardized FAST acoustic windows for point-of-care emergency assessment.',
        es: 'Estandarización de ventanas acústicas FAST en evaluación a pie de cama.',
      },
    },
  },

  VASCULAR_DOPPLER: {
    protocolName: {
      pt: 'Ultrassonografia Vascular com Doppler Colorido',
      en: 'Color Doppler Vascular Ultrasound',
      es: 'Ecografía Vascular con Doppler Color',
    },
    defaultTransducer: 'LINEAR',
    findings: [
      {
        region: { pt: 'Trajeto e Paredes Vasculares', en: 'Vessel Course & Walls', es: 'Trayecto y Paredes Vasculares' },
        description: {
          pt: 'Vasos avaliados de calibre e trajeto habituais, paredes regulares e compressibilidade venosa preservada.',
          en: 'Evaluated vessels demonstrate normal caliber, regular walls, and preserved venous compressibility.',
          es: 'Vasos de calibre y trayecto habituales, paredes regulares y compresibilidad venosa conservada.',
        },
      },
      {
        region: { pt: 'Estudo Doppler Colorido e Espectral', en: 'Color & Spectral Doppler', es: 'Estudio Doppler Color y Espectral' },
        description: {
          pt: 'Fluxo preservado, fásico e sem sinais de trombose, estenose hemodinamicamente significativa ou refluxo patológico.',
          en: 'Preserved phasic flow without thrombosis, hemodynamically significant stenosis, or pathologic reflux.',
          es: 'Flujo conservado sin signos de trombosis, estenosis significativa ni reflujo patológico.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Estudo vascular com Doppler colorido dentro dos limites da normalidade.',
      en: 'Color Doppler vascular ultrasound within normal limits.',
      es: 'Estudio vascular Doppler color dentro de límites normales.',
    },
    citation: CHAMMAS_CITATION,
  },

  SOFT_TISSUES: {
    protocolName: {
      pt: 'Ultrassonografia de Partes Moles',
      en: 'Soft Tissue Ultrasound',
      es: 'Ecografía de Partes Blandas',
    },
    defaultTransducer: 'LINEAR',
    findings: [
      {
        region: { pt: 'Pele e Tecido Celular Subcutâneo', en: 'Skin & Subcutaneous Tissue', es: 'Piel y Tejido Subcutáneo' },
        description: {
          pt: 'Espessura e ecogenicidade preservadas na região avaliada, sem edema difuso ou espessamento.',
          en: 'Normal thickness and echogenicity without diffuse edema or thickening.',
          es: 'Grosor y ecogenicidad conservados sin edema difuso ni engrosamiento.',
        },
      },
      {
        region: { pt: 'Fáscia e Planos Musculares', en: 'Fascia & Muscle Planes', es: 'Fascia y Planos Musculares' },
        description: {
          pt: 'Planos fasciais e musculares íntegros e de arquitetura fibrilar preservada, sem herniações ou coleções.',
          en: 'Intact fascia and muscle planes with preserved fibrillar architecture, without hernias or collections.',
          es: 'Planos fasciales y musculares íntegros sin hernias ni colecciones.',
        },
      },
      {
        region: { pt: 'Pesquisa de Massas ou Coleções', en: 'Masses or Collections', es: 'Búsqueda de Masas o Colecciones' },
        description: {
          pt: 'Ausência de formações nodulares, cistos, hematomas, abscessos ou corpos estranhos na área estudada.',
          en: 'No focal masses, cysts, hematomas, abscesses, or foreign bodies identified.',
          es: 'Ausencia de nódulos, quistes, hematomas, abscesos o cuerpos extraños.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia de partes moles dentro dos limites da normalidade.',
      en: 'Soft tissue ultrasound within normal limits.',
      es: 'Ecografía de partes blandas dentro de límites normales.',
    },
    citation: CHAMMAS_CITATION,
  },

  OCULAR: {
    protocolName: {
      pt: 'Ultrassonografia Ocular (Globo e Órbita)',
      en: 'Ocular Ultrasound',
      es: 'Ecografía Ocular',
    },
    defaultTransducer: 'LINEAR',
    findings: [
      {
        region: { pt: 'Câmara Anterior e Cristalino', en: 'Anterior Chamber & Lens', es: 'Cámara Anterior y Cristalino' },
        description: {
          pt: 'Câmara anterior anecoica e cristalino tópico em sua posição anatômica habitual.',
          en: 'Anechoic anterior chamber and normally positioned lens.',
          es: 'Cámara anterior anecoica y cristalino en posición anatómica habitual.',
        },
      },
      {
        region: { pt: 'Cavidade Vítrea', en: 'Vitreous Cavity', es: 'Cavidad Vítrea' },
        description: {
          pt: 'Anecoica, livre de ecos anômalos, membranas ou hemorragia vítrea.',
          en: 'Anechoic and clear without membranes or vitreous hemorrhage.',
          es: 'Anecoica, libre de membranas o hemorragia vítrea.',
        },
      },
      {
        region: { pt: 'Retina e Coroide', en: 'Retina & Choroid', es: 'Retina y Coroides' },
        description: {
          pt: 'Retina aplicada em toda a sua extensão, sem espessamento coroidiano ou lesões elevadas.',
          en: 'Retina fully attached without choroidal thickening or elevated lesions.',
          es: 'Retina aplicada en toda su extensión, sin engrosamiento coroideo ni lesiones.',
        },
      },
      {
        region: { pt: 'Nervo Óptico e Gordura Retrobulbar', en: 'Optic Nerve & Retrobulbar Fat', es: 'Nervio Óptico y Grasa Retrobulbar' },
        description: {
          pt: 'Bainha do nervo óptico de calibre normal e compartimento retrobulbar preservado.',
          en: 'Normal optic nerve sheath diameter and unremarkable retrobulbar space.',
          es: 'Vaina del nervio óptico de calibre normal y espacio retrobulbar conservado.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia ocular dentro dos limites da normalidade.',
      en: 'Ocular ultrasound within normal limits.',
      es: 'Ecografía ocular dentro de límites normales.',
    },
    citation: {
      guidelineOrStudy: 'AIUM Practice Parameter for Ophthalmic Ultrasound',
      organizationOrJournal: 'AIUM',
      year: 2020,
      summaryOfEvidence: {
        pt: 'Critérios ecográficos de avaliação do segmento posterior, retina e nervo óptico.',
        en: 'Sonographic standards for posterior segment, retina, and optic nerve assessment.',
        es: 'Criterios ecográficos para segmento posterior, retina y nervio óptico.',
      },
    },
  },

  MSK_SHOULDER: {
    protocolName: {
      pt: 'Ultrassonografia do Ombro',
      en: 'Shoulder Ultrasound',
      es: 'Ecografía de Hombro',
    },
    defaultTransducer: 'LINEAR',
    findings: [
      {
        region: { pt: 'Tendão da Cabeça Longa do Bíceps', en: 'Long Head of Biceps Tendon', es: 'Tendón de la Cabeza Larga del Bíceps' },
        description: {
          pt: 'Tópico no sulco intertubercular, espessura e padrão fibrilar preservados, sem derrame peritendíneo.',
          en: 'Located within the bicipital groove with preserved fibrillar pattern and no sheath effusion.',
          es: 'Tópico en la corredera bicipital, patrón fibrilar conservado y sin derrame.',
        },
      },
      {
        region: { pt: 'Tendão Subescapular', en: 'Subscapularis Tendon', es: 'Tendón Subescapular' },
        description: {
          pt: 'Íntegro, espessura e ecotextura preservadas sem roturas.',
          en: 'Intact with normal thickness and echotexture without tears.',
          es: 'Íntegro, grosor y ecoestructura normales sin desgarros.',
        },
      },
      {
        region: { pt: 'Tendão Supraespinal', en: 'Supraspinatus Tendon', es: 'Tendón Supraespinoso' },
        description: {
          pt: 'Íntegro, espessura e padrão fibrilar normais, sem tendinopatia, calcificações ou roturas.',
          en: 'Intact with normal fibrillar pattern, without tendinopathy, calcifications, or tears.',
          es: 'Íntegro, patrón fibrilar normal, sin tendinopatía, calcificaciones ni roturas.',
        },
      },
      {
        region: { pt: 'Tendão Infraespinal e Redondo Menor', en: 'Infraspinatus & Teres Minor', es: 'Tendón Infraespinoso y Redondo Menor' },
        description: {
          pt: 'Íntegros, sem alterações focais ou atrofia muscular.',
          en: 'Intact without focal tears or muscle atrophy.',
          es: 'Íntegros, sin alteraciones focales ni atrofia muscular.',
        },
      },
      {
        region: { pt: 'Bursa Subacromial-Subdeltoidea e Articulação AC', en: 'SASD Bursa & AC Joint', es: 'Bursa SASD y Articulación AC' },
        description: {
          pt: 'Bursa sem espessamento ou distensão líquida; articulação acromioclavicular alinhada e cortical óssea regular.',
          en: 'No bursal thickening or effusion; aligned AC joint with smooth cortical bone.',
          es: 'Bursa sin engrosamiento ni derrame; articulación acromioclavicular alineada y cortical regular.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia do ombro dentro dos limites da normalidade.',
      en: 'Shoulder ultrasound within normal limits.',
      es: 'Ecografía de hombro dentro de límites normales.',
    },
    citation: MSK_CITATION,
  },

  MSK_ELBOW: {
    protocolName: {
      pt: 'Ultrassonografia do Cotovelo',
      en: 'Elbow Ultrasound',
      es: 'Ecografía de Codo',
    },
    defaultTransducer: 'LINEAR',
    findings: [
      {
        region: { pt: 'Tendão Comum dos Extensores', en: 'Common Extensor Tendon', es: 'Tendón Común de los Extensores' },
        description: {
          pt: 'Íntegro em sua inserção no epicôndilo lateral, sem tendinopatia ou roturas.',
          en: 'Intact at the lateral epicondyle without tendinopathy or tears.',
          es: 'Íntegro en el epicóndilo lateral sin tendinopatía ni roturas.',
        },
      },
      {
        region: { pt: 'Tendão Comum dos Flexores', en: 'Common Flexor Tendon', es: 'Tendón Común de los Flexores' },
        description: {
          pt: 'Íntegro em sua inserção no epicôndilo medial, ecotextura preservada.',
          en: 'Intact at the medial epicondyle with normal echotexture.',
          es: 'Íntegro en el epicóndilo medial, ecoestructura conservada.',
        },
      },
      {
        region: { pt: 'Tendões Distais do Bíceps e Tríceps', en: 'Distal Biceps & Triceps Tendons', es: 'Tendones Distales del Bíceps y Tríceps' },
        description: {
          pt: 'Íntegros, contínuos e sem sinais de bursite olecraniana.',
          en: 'Intact and continuous without olecranon bursitis.',
          es: 'Íntegros y continuos sin bursitis olecraniana.',
        },
      },
      {
        region: { pt: 'Recessos Articulares e Nervo Ulnar', en: 'Joint Recesses & Ulnar Nerve', es: 'Recesos Articulares y Nervio Cubital' },
        description: {
          pt: 'Sem derrame articular; nervo ulnar tópico no túnel cubital e de calibre preservado.',
          en: 'No joint effusion; ulnar nerve normal in caliber within the cubital tunnel.',
          es: 'Sin derrame articular; nervio cubital tópico y de calibre conservado.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia do cotovelo dentro dos limites da normalidade.',
      en: 'Elbow ultrasound within normal limits.',
      es: 'Ecografía de codo dentro de límites normales.',
    },
    citation: MSK_CITATION,
  },

  MSK_WRIST: {
    protocolName: {
      pt: 'Ultrassonografia do Punho',
      en: 'Wrist Ultrasound',
      es: 'Ecografía de Muñeca',
    },
    defaultTransducer: 'LINEAR',
    findings: [
      {
        region: { pt: 'Compartimentos Extensores', en: 'Extensor Compartments', es: 'Compartimentos Extensores' },
        description: {
          pt: 'Tendões extensores (1º ao 6º compartimentos) íntegros, sem tenossinovite.',
          en: 'Extensor tendons (compartments 1–6) intact without tenosynovitis.',
          es: 'Tendones extensores íntegros, sin tenosinovitis.',
        },
      },
      {
        region: { pt: 'Túnel do Carpo e Nervo Mediano', en: 'Carpal Tunnel & Median Nerve', es: 'Túnel Carpiano y Nervio Mediano' },
        description: {
          pt: 'Nervo mediano de calibre e ecotextura fascicular normais; tendões flexores íntegros.',
          en: 'Median nerve with normal cross-sectional area and fascicular pattern; intact flexor tendons.',
          es: 'Nervio mediano de calibre y patrón fascicular normales; tendones flexores íntegros.',
        },
      },
      {
        region: { pt: 'Recessos Articulares e Partes Moles', en: 'Joint Recesses & Soft Tissues', es: 'Recesos Articulares y Partes Blandas' },
        description: {
          pt: 'Sem derrame articular radiocarpal/intercarpal ou cistos sinoviais.',
          en: 'No radiocarpal or intercarpal joint effusion or ganglion cysts.',
          es: 'Sin derrame articular ni quistes sinoviales.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia do punho dentro dos limites da normalidade.',
      en: 'Wrist ultrasound within normal limits.',
      es: 'Ecografía de muñeca dentro de límites normales.',
    },
    citation: MSK_CITATION,
  },

  MSK_HAND: {
    protocolName: {
      pt: 'Ultrassonografia da Mão',
      en: 'Hand Ultrasound',
      es: 'Ecografía de Mano',
    },
    defaultTransducer: 'LINEAR',
    findings: [
      {
        region: { pt: 'Tendões Flexores e Polias', en: 'Flexor Tendons & Pulleys', es: 'Tendones Flexores y Poleas' },
        description: {
          pt: 'Íntegros, deslizamento preservado e polias sem espessamento ou tenossinovite.',
          en: 'Intact with smooth gliding and normal pulleys without tenosynovitis.',
          es: 'Íntegros, deslizamiento normal y poleas sin engrosamiento ni tenosinovitis.',
        },
      },
      {
        region: { pt: 'Tendões Extensores', en: 'Extensor Tendons', es: 'Tendones Extensores' },
        description: {
          pt: 'Contínuos e de ecotextura fibrilar habitual.',
          en: 'Continuous with normal fibrillar echotexture.',
          es: 'Continuos y de ecoestructura fibrilar habitual.',
        },
      },
      {
        region: { pt: 'Articulações e Partes Moles', en: 'Joints & Soft Tissues', es: 'Articulaciones y Partes Blandas' },
        description: {
          pt: 'Recessos articulares sem derrame ou sinovite; ausência de cistos ou nódulos.',
          en: 'Joint recesses free of effusion or synovitis; no cysts or nodules.',
          es: 'Recesos articulares sin derrame ni sinovitis; ausencia de quistes o nódulos.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia da mão dentro dos limites da normalidade.',
      en: 'Hand ultrasound within normal limits.',
      es: 'Ecografía de mano dentro de límites normales.',
    },
    citation: MSK_CITATION,
  },

  MSK_HIP: {
    protocolName: {
      pt: 'Ultrassonografia do Quadril',
      en: 'Hip Ultrasound',
      es: 'Ecografía de Cadera',
    },
    defaultTransducer: 'CONVEX',
    findings: [
      {
        region: { pt: 'Recesso Articular Anterior', en: 'Anterior Joint Recess', es: 'Receso Articular Anterior' },
        description: {
          pt: 'Sem derrame articular ou espessamento sinovial; cortical da cabeça e colo femoral regular.',
          en: 'No joint effusion or synovial thickening; smooth femoral head-neck cortex.',
          es: 'Sin derrame articular ni engrosamiento sinovial; cortical femoral regular.',
        },
      },
      {
        region: { pt: 'Tendões Iliopsoas e Reto Femoral', en: 'Iliopsoas & Rectus Femoris', es: 'Tendones Iliopsoas y Recto Femoral' },
        description: {
          pt: 'Íntegros, sem tendinopatia ou bursite do iliopsoas.',
          en: 'Intact without tendinopathy or iliopsoas bursitis.',
          es: 'Íntegros, sin tendinopatía ni bursitis del iliopsoas.',
        },
      },
      {
        region: { pt: 'Tendões Glúteos e Bursa Trocantérica', en: 'Gluteal Tendons & Trochanteric Bursa', es: 'Tendones Glúteos y Bursa Trocantérica' },
        description: {
          pt: 'Tendões glúteos médio e mínimo íntegros; ausência de distensão líquida na bursa trocantérica.',
          en: 'Intact gluteus medius and minimus tendons; no trochanteric bursal effusion.',
          es: 'Tendones glúteos medio y menor íntegros; sin bursitis trocantérica.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia do quadril dentro dos limites da normalidade.',
      en: 'Hip ultrasound within normal limits.',
      es: 'Ecografía de cadera dentro de límites normales.',
    },
    citation: MSK_CITATION,
  },

  MSK_KNEE: {
    protocolName: {
      pt: 'Ultrassonografia do Joelho',
      en: 'Knee Ultrasound',
      es: 'Ecografía de Rodilla',
    },
    defaultTransducer: 'LINEAR',
    findings: [
      {
        region: { pt: 'Tendões Quadricipital e Patelar', en: 'Quadriceps & Patellar Tendons', es: 'Tendones Cuadricipital y Rotuliano' },
        description: {
          pt: 'Íntegros, espessura e padrão fibrilar preservados, sem tendinopatia ou calcificações.',
          en: 'Intact with preserved thickness and fibrillar architecture, without tendinopathy.',
          es: 'Íntegros, grosor y patrón fibrilar normales, sin tendinopatía.',
        },
      },
      {
        region: { pt: 'Recesso Suprapatelar', en: 'Suprapatellar Recess', es: 'Receso Suprarrotuliano' },
        description: {
          pt: 'Ausência de derrame articular ou hipertrofia sinovial significativa.',
          en: 'No significant joint effusion or synovial hypertrophy.',
          es: 'Ausencia de derrame articular o hipertrofia sinovial.',
        },
      },
      {
        region: { pt: 'Ligamentos Colaterais Medial e Lateral', en: 'MCL & LCL', es: 'Ligamentos Colaterales Medial y Lateral' },
        description: {
          pt: 'Íntegros, contínuos e sem sinais de estiramento ou edema periligamentar.',
          en: 'Intact and continuous without sprain or periligamentous edema.',
          es: 'Íntegros y continuos sin signos de esguince ni edema.',
        },
      },
      {
        region: { pt: 'Fossa Poplítea', en: 'Popliteal Fossa', es: 'Fosa Poplítea' },
        description: {
          pt: 'Livre, sem cisto de Baker ou coleções.',
          en: 'Clear, without Baker cyst or collections.',
          es: 'Libre, sin quiste de Baker ni colecciones.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia do joelho dentro dos limites da normalidade.',
      en: 'Knee ultrasound within normal limits.',
      es: 'Ecografía de rodilla dentro de límites normales.',
    },
    citation: MSK_CITATION,
  },

  MSK_ANKLE: {
    protocolName: {
      pt: 'Ultrassonografia do Tornozelo',
      en: 'Ankle Ultrasound',
      es: 'Ecografía de Tobillo',
    },
    defaultTransducer: 'LINEAR',
    findings: [
      {
        region: { pt: 'Compartimento Anterior', en: 'Anterior Compartment', es: 'Compartimento Anterior' },
        description: {
          pt: 'Tendão tibial anterior e extensores íntegros; recesso articular tibiotalar sem derrame.',
          en: 'Intact anterior tibial and extensor tendons; no tibiotalar joint effusion.',
          es: 'Tendón tibial anterior y extensores íntegros; sin derrame articular.',
        },
      },
      {
        region: { pt: 'Compartimento Medial (Túnel do Tarso)', en: 'Medial Compartment', es: 'Compartimento Medial' },
        description: {
          pt: 'Tendões tibial posterior, flexor longo dos dedos e do hálux íntegros, sem tenossinovite; ligamento deltoide preservado.',
          en: 'Intact posterior tibial and flexor tendons without tenosynovitis; intact deltoid ligament.',
          es: 'Tendones tibial posterior y flexores íntegros sin tenosinovitis; ligamento deltoideo normal.',
        },
      },
      {
        region: { pt: 'Compartimento Lateral e Ligamentos', en: 'Lateral Compartment & Ligaments', es: 'Compartimento Lateral y Ligamentos' },
        description: {
          pt: 'Tendões fibulares íntegros e tópicos; ligamento talofibular anterior e calcaneofibular preservados.',
          en: 'Intact peroneal tendons; preserved ATFL and CFL.',
          es: 'Tendones peroneos íntegros; ligamentos peroneoastragalino anterior y peroneocalcáneo normales.',
        },
      },
      {
        region: { pt: 'Tendão Calcâneo e Fáscia Plantar', en: 'Achilles Tendon & Plantar Fascia', es: 'Tendón de Aquiles y Fascia Plantar' },
        description: {
          pt: 'Tendão calcâneo de espessura e ecotextura preservadas, sem bursite retrocalcânea; fáscia plantar de espessura normal.',
          en: 'Normal Achilles tendon without retrocalcaneal bursitis; normal plantar fascia thickness.',
          es: 'Tendón de Aquiles normal sin bursitis; fascia plantar de grosor normal.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia do tornozelo dentro dos limites da normalidade.',
      en: 'Ankle ultrasound within normal limits.',
      es: 'Ecografía de tobillo dentro de límites normales.',
    },
    citation: MSK_CITATION,
  },

  MSK_FOOT: {
    protocolName: {
      pt: 'Ultrassonografia do Pé',
      en: 'Foot Ultrasound',
      es: 'Ecografía de Pie',
    },
    defaultTransducer: 'LINEAR',
    findings: [
      {
        region: { pt: 'Fáscia Plantar', en: 'Plantar Fascia', es: 'Fascia Plantar' },
        description: {
          pt: 'Espessura (< 4,0 mm) e ecotextura preservadas em sua inserção calcânea e trajeto plantar.',
          en: 'Normal thickness (< 4.0 mm) and fibrillar echotexture along its plantar course.',
          es: 'Grosor (< 4,0 mm) y ecoestructura normales en todo su trayecto.',
        },
      },
      {
        region: { pt: 'Tendões Extensores e Flexores', en: 'Extensor & Flexor Tendons', es: 'Tendones Extensores y Flexores' },
        description: {
          pt: 'Íntegros, sem tenossinovite ou roturas.',
          en: 'Intact without tenosynovitis or tears.',
          es: 'Íntegros, sin tenosinovitis ni roturas.',
        },
      },
      {
        region: { pt: 'Articulações e Espaços Interdigitais', en: 'Joints & Interdigital Spaces', es: 'Articulaciones y Espacios Interdigitales' },
        description: {
          pt: 'Sem derrame articular, bursite intermetatarsal ou neuroma de Morton.',
          en: 'No joint effusion, intermetatarsal bursitis, or Morton neuroma.',
          es: 'Sin derrame articular, bursitis ni neuroma de Morton.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia do pé dentro dos limites da normalidade.',
      en: 'Foot ultrasound within normal limits.',
      es: 'Ecografía de pie dentro de límites normales.',
    },
    citation: MSK_CITATION,
  },

  MSK_ARM: {
    protocolName: {
      pt: 'Ultrassonografia do Braço',
      en: 'Arm Ultrasound',
      es: 'Ecografía de Brazo',
    },
    defaultTransducer: 'LINEAR',
    findings: [
      {
        region: { pt: 'Planos Musculares', en: 'Muscle Planes', es: 'Planos Musculares' },
        description: {
          pt: 'Ventres musculares do bíceps, braquial e tríceps com arquitetura fibrilar preservada, sem roturas ou hematomas.',
          en: 'Biceps, brachialis, and triceps muscle bellies with preserved fibrillar architecture and no tears or hematomas.',
          es: 'Vientres musculares con arquitectura fibrilar conservada, sin desgarros ni hematomas.',
        },
      },
      {
        region: { pt: 'Fáscias, Subcutâneo e Cortical Óssea', en: 'Fascia, Subcutis & Cortex', es: 'Fascia, Subcutáneo y Cortical' },
        description: {
          pt: 'Tecido subcutâneo e fáscias íntegros sem coleções; cortical óssea umeral acessível regular.',
          en: 'Intact subcutis and fascia without collections; smooth visualized humeral cortex.',
          es: 'Subcutáneo y fascias íntegros sin colecciones; cortical humeral regular.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia do braço dentro dos limites da normalidade.',
      en: 'Arm ultrasound within normal limits.',
      es: 'Ecografía de brazo dentro de límites normales.',
    },
    citation: MSK_CITATION,
  },

  MSK_FOREARM: {
    protocolName: {
      pt: 'Ultrassonografia do Antebraço',
      en: 'Forearm Ultrasound',
      es: 'Ecografía de Antebrazo',
    },
    defaultTransducer: 'LINEAR',
    findings: [
      {
        region: { pt: 'Compartimentos Musculares Flexor e Extensor', en: 'Flexor & Extensor Compartments', es: 'Compartimentos Flexor y Extensor' },
        description: {
          pt: 'Ventres musculares e junções miotendíneas íntegros, sem lesões fibrilares ou coleções.',
          en: 'Intact muscle bellies and myotendinous junctions without tears or collections.',
          es: 'Vientres musculares y uniones miotendinosas íntegros, sin desgarros ni colecciones.',
        },
      },
      {
        region: { pt: 'Planos Superficiais e Cortical Óssea', en: 'Superficial Planes & Cortex', es: 'Planos Superficiales y Cortical' },
        description: {
          pt: 'Pele e subcutâneo preservados sem nódulos; corticais ósseas acessíveis regulares.',
          en: 'Preserved skin and subcutis without masses; smooth visualized bone cortices.',
          es: 'Piel y subcutáneo conservados sin nódulos; corticales óseas regulares.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia do antebraço dentro dos limites da normalidade.',
      en: 'Forearm ultrasound within normal limits.',
      es: 'Ecografía de antebrazo dentro de límites normales.',
    },
    citation: MSK_CITATION,
  },

  MSK_THIGH: {
    protocolName: {
      pt: 'Ultrassonografia da Coxa',
      en: 'Thigh Ultrasound',
      es: 'Ecografía de Muslo',
    },
    defaultTransducer: 'LINEAR',
    findings: [
      {
        region: { pt: 'Compartimento Anterior (Quadríceps)', en: 'Anterior Compartment (Quadriceps)', es: 'Compartimento Anterior (Cuádriceps)' },
        description: {
          pt: 'Ventres musculares e junções miotendíneas com arquitetura fibrilar preservada, sem roturas ou hematomas.',
          en: 'Preserved fibrillar architecture of quadriceps muscles without tears or hematomas.',
          es: 'Arquitectura fibrilar del cuádriceps conservada, sin desgarros ni hematomas.',
        },
      },
      {
        region: { pt: 'Compartimentos Medial e Posterior', en: 'Medial & Posterior Compartments', es: 'Compartimentos Medial y Posterior' },
        description: {
          pt: 'Adutores e isquiotibiais íntegros nos segmentos avaliados, sem lesões focais ou coleções.',
          en: 'Adductors and hamstrings intact in evaluated segments without focal tears or collections.',
          es: 'Aductores e isquiotibiales íntegros sin lesiones focales ni colecciones.',
        },
      },
      {
        region: { pt: 'Fáscias, Subcutâneo e Cortical Óssea', en: 'Fascia, Subcutis & Cortex', es: 'Fascia, Subcutáneo y Cortical' },
        description: {
          pt: 'Planos superficiais preservados e cortical femoral acessível regular.',
          en: 'Preserved superficial planes and smooth visualized femoral cortex.',
          es: 'Planos superficiales conservados y cortical femoral regular.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia da coxa dentro dos limites da normalidade.',
      en: 'Thigh ultrasound within normal limits.',
      es: 'Ecografía de muslo dentro de límites normales.',
    },
    citation: MSK_CITATION,
  },

  MSK_LEG: {
    protocolName: {
      pt: 'Ultrassonografia da Perna',
      en: 'Lower Leg Ultrasound',
      es: 'Ecografía de Pierna',
    },
    defaultTransducer: 'LINEAR',
    findings: [
      {
        region: { pt: 'Compartimento Posterior (Tríceps Sural)', en: 'Posterior Compartment (Calf)', es: 'Compartimento Posterior (Tríceps Sural)' },
        description: {
          pt: 'Gastrocnêmios e sóleo íntegros, junção miotendínea preservada, sem roturas ou hematomas.',
          en: 'Intact gastrocnemius and soleus muscles with preserved myotendinous junction and no hematomas.',
          es: 'Gastrocnemios y sóleo íntegros, unión miotendinosa conservada sin hematomas.',
        },
      },
      {
        region: { pt: 'Compartimentos Anterior e Lateral', en: 'Anterior & Lateral Compartments', es: 'Compartimentos Anterior y Lateral' },
        description: {
          pt: 'Arquitetura muscular preservada, sem coleções ou lesões focais.',
          en: 'Preserved muscular architecture without collections or focal lesions.',
          es: 'Arquitectura muscular conservada sin colecciones ni lesiones focales.',
        },
      },
      {
        region: { pt: 'Planos Superficiais', en: 'Superficial Planes', es: 'Planos Superficiales' },
        description: {
          pt: 'Pele e tecido celular subcutâneo preservados, sem sinais de edema focal ou massas.',
          en: 'Normal skin and subcutaneous tissue without focal edema or masses.',
          es: 'Piel y tejido subcutáneo normales sin edema focal ni masas.',
        },
      },
    ],
    primaryDiagnosis: {
      pt: 'Ultrassonografia da perna dentro dos limites da normalidade.',
      en: 'Lower leg ultrasound within normal limits.',
      es: 'Ecografía de pierna dentro de límites normales.',
    },
    citation: MSK_CITATION,
  },
};

function normalizeMatchText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const NORMAL_ONLY_LINE_PATTERNS: RegExp[] = [
  /^sem achados significativos$/,
  /^sem alteracoes( ecograficas| significativas)?$/,
  /^exame( ultrassonografico)?( dentro dos limites da)? normal(idade)?$/,
  /^normal$/,
  /^dentro dos limites da normalidade$/,
  /^no significant findings$/,
  /^normal ultrasound( exam(ination)?)?$/,
  /^within normal limits$/,
  /^sin hallazgos significativos$/,
  /^sin alteraciones( ecograficas| significativas)?$/,
  /^estudio( ecografico)?( dentro de los limites de la)? normal(idad)?$/,
];

/**
 * Returns true ONLY when the physician's manual text exclusively expresses a
 * normal exam (e.g. "Sem achados significativos") with no pathological notes.
 */
export function isNormalOnlyFindingText(text: string): boolean {
  const lines = text
    .split(/\r?\n/)
    .map((line) => normalizeMatchText(line))
    .filter(Boolean);
  if (lines.length === 0) return false;
  return lines.every((line) =>
    NORMAL_ONLY_LINE_PATTERNS.some((pattern) => pattern.test(line))
  );
}

export function getNormalReportTemplate(
  specialty: UltrasoundSpecialty,
  transducer: TransducerType | '',
  lang: AppLanguage,
  examId: string
): StandardizedRadiologyReport {
  const spec = NORMAL_TEMPLATES[specialty];
  const resolvedTransducer = transducer || spec.defaultTransducer;
  return {
    examId,
    createdAt: new Date().toISOString(),
    technique: {
      protocolName: spec.protocolName[lang],
      transducerType: TRANSDUCER_LABELS[resolvedTransducer][lang],
    },
    findings: spec.findings.map((f) => ({
      region: f.region[lang],
      description: f.description[lang],
    })),
    diagnosticImpression: {
      primaryDiagnosis: spec.primaryDiagnosis[lang],
      differentialDiagnoses: [],
    },
    medicalLiterature: [
      {
        guidelineOrStudy: spec.citation.guidelineOrStudy,
        organizationOrJournal: spec.citation.organizationOrJournal,
        year: spec.citation.year,
        summaryOfEvidence: spec.citation.summaryOfEvidence[lang],
      },
    ],
  };
}

function findMatchingFindingIndex(
  existingRegions: string[],
  targetRegion: string
): number {
  const normTarget = normalizeMatchText(targetRegion);
  if (!normTarget) return -1;

  // 1. Exact or substring match
  for (let i = 0; i < existingRegions.length; i++) {
    const normExisting = normalizeMatchText(existingRegions[i]);
    if (
      normExisting === normTarget ||
      normExisting.includes(normTarget) ||
      normTarget.includes(normExisting)
    ) {
      return i;
    }
  }

  // 2. Significant keyword overlap (>= 4 chars)
  const stopWords = new Set([
    'para',
    'com',
    'sem',
    'dos',
    'das',
    'and',
    'the',
    'del',
    'las',
    'los',
    'regiao',
    'estudo',
    'tendao',
    'tendoes',
    'glandula',
  ]);
  const targetTokens = normTarget
    .split(' ')
    .filter((w) => w.length >= 4 && !stopWords.has(w));
  if (targetTokens.length === 0) return -1;

  let bestIdx = -1;
  let bestScore = 0;
  for (let i = 0; i < existingRegions.length; i++) {
    const existingTokens = new Set(
      normalizeMatchText(existingRegions[i])
        .split(' ')
        .filter((w) => w.length >= 4 && !stopWords.has(w))
    );
    let score = 0;
    for (const tok of targetTokens) {
      if (existingTokens.has(tok)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestScore > 0 ? bestIdx : -1;
}

/**
 * Merges an AI-generated abnormal-organ patch cleanly into a normal report
 * template, replacing only the altered regions while keeping all normal organs
 * intact and standardized.
 */
export function mergePatchIntoNormalTemplate(
  baseReport: StandardizedRadiologyReport,
  patch: ReportTemplatePatch,
  viewerMeasurements?: ExamMeasurement[]
): StandardizedRadiologyReport {
  const mergedFindings = baseReport.findings.map((f) => ({ ...f }));
  const unmatchedAdditions: Array<{
    region: string;
    description: string;
    measurements?: string;
  }> = [];

  if (Array.isArray(patch.alteredFindings)) {
    for (const item of patch.alteredFindings) {
      const region = (item.region || '').trim();
      const description = (item.description || '').trim();
      const measurements = (item.measurements || '').trim();
      if (!region || !description) continue;

      const idx = findMatchingFindingIndex(
        mergedFindings.map((f) => f.region),
        region
      );
      if (idx >= 0) {
        mergedFindings[idx] = {
          region: mergedFindings[idx].region,
          description,
          ...(measurements ? { measurements } : {}),
        };
      } else {
        unmatchedAdditions.push({
          region,
          description,
          ...(measurements ? { measurements } : {}),
        });
      }
    }
  }

  const finalFindings =
    unmatchedAdditions.length > 0
      ? [...unmatchedAdditions, ...mergedFindings]
      : mergedFindings;

  // Ensure any explicit viewer/OCR measurements that were not already embedded
  // into a finding remain visible in the report.
  if (viewerMeasurements && viewerMeasurements.length > 0) {
    const joinedText = finalFindings
      .map((f) => `${f.description} ${f.measurements || ''}`)
      .join(' ')
      .toLowerCase();
    const missingMeas = viewerMeasurements
      .map((m) => (m.label ? `${m.label}: ${m.value}` : m.value))
      .filter((entry) => entry.trim() && !joinedText.includes(entry.toLowerCase()));
    if (missingMeas.length > 0 && finalFindings.length > 0) {
      const targetIdx =
        patch.alteredFindings && patch.alteredFindings.length > 0 ? 0 : 0;
      const existingMeas = finalFindings[targetIdx].measurements;
      finalFindings[targetIdx] = {
        ...finalFindings[targetIdx],
        measurements: existingMeas
          ? `${existingMeas}; ${missingMeas.join('; ')}`
          : missingMeas.join('; '),
      };
    }
  }

  const primaryDiagnosis =
    patch.primaryDiagnosis?.trim() || baseReport.diagnosticImpression.primaryDiagnosis;
  const differentialDiagnoses =
    Array.isArray(patch.differentialDiagnoses) && !patch.isNormal
      ? patch.differentialDiagnoses.map((d) => d.trim()).filter(Boolean)
      : [];
  const classificationScore =
    patch.classificationScore?.trim() && !patch.isNormal
      ? patch.classificationScore.trim()
      : undefined;
  const technicalLimitations = patch.technicalLimitations?.trim() || undefined;
  const medicalLiterature =
    Array.isArray(patch.medicalLiterature) && patch.medicalLiterature.length > 0
      ? patch.medicalLiterature
      : baseReport.medicalLiterature;

  return {
    ...baseReport,
    createdAt: new Date().toISOString(),
    technique: {
      ...baseReport.technique,
      ...(technicalLimitations ? { technicalLimitations } : {}),
    },
    findings: finalFindings,
    diagnosticImpression: {
      primaryDiagnosis,
      differentialDiagnoses,
      ...(classificationScore ? { classificationScore } : {}),
    },
    medicalLiterature,
  };
}
