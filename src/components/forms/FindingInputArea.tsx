import React, { useEffect, useRef } from 'react';
import { UltrasoundSpecialty, TransducerType } from '../../types/ultrasound';
import { useLanguage } from '../../i18n/LanguageContext';
import { AppLanguage } from '../../i18n/translations';
import { cameraService } from '../../services/cameraService';
import { Camera, FileText, CheckCircle, Wand2, User, MessageSquare, Upload, Loader2, Sparkles, X, Plus } from 'lucide-react';
import { BrandLoader } from '../common/BrandLoader';

interface FindingInputAreaProps {
  inputMode: 'CAMERA_IMAGE' | 'TEXT_FINDING';
  onChangeInputMode: (mode: 'CAMERA_IMAGE' | 'TEXT_FINDING') => void;
  patientName: string;
  onChangePatientName: (name: string) => void;
  patientCpf: string;
  onChangePatientCpf: (cpf: string) => void;
  patientBirthDate: string;
  onChangePatientBirthDate: (birthDate: string) => void;
  patientAge: string;
  onChangePatientAge: (age: string) => void;
  patientGender: 'M' | 'F' | 'Outro';
  onChangePatientGender: (gender: 'M' | 'F' | 'Outro') => void;
  specialty: UltrasoundSpecialty | '';
  onChangeSpecialty: (specialty: UltrasoundSpecialty | '') => void;
  transducer: TransducerType | '';
  onChangeTransducer: (transducer: TransducerType | '') => void;
  textFinding: string;
  onChangeTextFinding: (text: string) => void;
  hasCapturedImage: boolean;
  capturedImages?: string[];
  activeImageIndex?: number;
  maxImages?: number;
  onSelectImageIndex?: (index: number) => void;
  onRemoveImage?: (index: number) => void;
  imageViewer?: React.ReactNode;
  onOpenLiveCamera: () => void;
  onUploadImage: (imageDataUrl: string) => void;
  onUploadImages?: (imageDataUrls: string[]) => void;
  onAnalyze: () => void;
  isAnalyzing: boolean;
  isExtractingImageFields?: boolean;
  extractedFieldsNotice?: string | null;
  extractedFieldsTone?: 'success' | 'warning';
  onDismissExtractedNotice?: () => void;
  hasExistingReport?: boolean;
  viewerMeasurementsCount?: number;
  onOpenChat?: () => void;
}

const DEFAULT_TRANSDUCER_BY_SPECIALTY: Record<UltrasoundSpecialty, TransducerType> = {
  ABDOMEN: 'CONVEX',
  CERVICAL: 'LINEAR',
  THYROID: 'LINEAR',
  BREAST: 'LINEAR',
  AXILLAE: 'LINEAR',
  URINARY_KIDNEYS: 'CONVEX',
  POCUS_FAST: 'SECTOR',
  PELVIC_GYN: 'ENDOCAVITARY',
  OBSTETRIC_INITIAL: 'ENDOCAVITARY',
  OBSTETRIC_MORPH_1ST: 'CONVEX',
  OBSTETRIC_SECOND_TRIMESTER: 'CONVEX',
  OBSTETRIC_MORPH_2ND: 'CONVEX',
  OBSTETRIC_THIRD_TRIMESTER: 'CONVEX',
  CERVICOMETRY: 'ENDOCAVITARY',
  VASCULAR_DOPPLER: 'LINEAR',
  SOFT_TISSUES: 'LINEAR',
  OCULAR: 'LINEAR',
  MSK_SHOULDER: 'LINEAR',
  MSK_ARM: 'LINEAR',
  MSK_ELBOW: 'LINEAR',
  MSK_FOREARM: 'LINEAR',
  MSK_WRIST: 'LINEAR',
  MSK_HAND: 'LINEAR',
  MSK_HIP: 'LINEAR',
  MSK_THIGH: 'LINEAR',
  MSK_KNEE: 'LINEAR',
  MSK_LEG: 'LINEAR',
  MSK_ANKLE: 'LINEAR',
  MSK_FOOT: 'LINEAR',
};

const QUICK_PHRASES: Record<AppLanguage, Partial<Record<UltrasoundSpecialty, string[]>>> = {
  pt: {
    ABDOMEN: [
      'Vesícula biliar distendida com cálculo de 19 mm impactado no colo, espessamento parietal de 5,4 mm com halo hipoecogênico, líquido perivesicular laminar e sinal de Murphy ultrassonográfico positivo.',
      'Fígado com aumento difuso da ecogenicidade e atenuação acústica posterior profunda, compatível com esteatose hepática moderada a grave. Demais órgãos abdominais sem alterações.',
      'Exame abdominal dentro dos limites da normalidade, sem lesões focais hepáticas, litíase biliar, dilatação pielocalicinal ou líquido livre.',
    ],
    CERVICAL: [
      'Linfonodomegalia cervical em cadeia jugulodigástrica direita (nível II) medindo 24 x 14 mm, aspecto reacional com hilo ecogênico preservado.',
      'Glândula submandibular direita aumentada de volume, heterogênea, com cálculo ductal hiperecogênico de 6 mm promovendo dilatação ductal a montante.',
    ],
    THYROID: [
      'Nódulo sólido marcadamente hipoecoico em terço médio do lobo direito medindo 15 x 11 x 13 mm. Relação mais alto que largo, margens microlobuladas e microcalcificações centrais puntiformes. ACR TI-RADS 5.',
      'Nódulo isoecoico espongiforme em lobo esquerdo medindo 12 mm, com halo fino hipoecoico regular completo e ausência de calcificações. ACR TI-RADS 2.',
      'Tireoide difusamente heterogênea e hipoecogênica com traves ecogênicas e micronodulações, compatível com tireoidite crônica autoimune (Hashimoto).',
    ],
    BREAST: [
      'Nódulo anecoico oval, circunscrito, de paredes finas e reforço acústico posterior límpido no QSE da mama esquerda às 2h, medindo 8 x 5 mm. Sem vascularização ao Doppler (BI-RADS 2).',
      'Nódulo hipoecoico de orientação não paralela à pele no QSL da mama direita medindo 14 x 11 mm, com margens espiculadas e sombra acústica posterior (BI-RADS 5).',
    ],
    AXILLAE: [
      'Linfonodo axilar esquerdo com espessamento cortical focal de 4,5 mm e perda parcial da definição do hilo gorduroso.',
      'Regiões axilares sem linfonodomegalias suspeitas, nódulos sólidos ou coleções líquidas; linfonodos habituais com córtex fino e hilo ecogênico preservado.',
    ],
    URINARY_KIDNEYS: [
      'Moderada a importante ectasia pielocalicinal no rim esquerdo (pelve 23 mm). Imagem hiperecogênica com 8 mm no terço distal do ureter esquerdo / junção ureterovesical, produzindo sombra acústica e artefato de cintilação.',
      'Cisto cortical simples no polo superior do rim direito medindo 32 mm, com paredes finas e conteúdo puramente anecoico (Bosniak I). Rins de dimensões normais.',
    ],
    POCUS_FAST: [
      'E-FAST Trauma: Presença de lâmina líquida anecoica franca em recesso hepatorrenal de Morrison (espessura 16 mm) e lâmina em recesso esplenorrenal. Janela pericárdica livre e deslizamento pleural preservado bilateralmente.',
      'FAST Negativo em 4 quadrantes abdominais. Ausência de líquido livre intraperitoneal em Morrison, esplenorrenal e escavação pélvica.',
    ],
    PELVIC_GYN: [
      'Útero em anteversoflexão de contornos regulares e miométrio homogêneo. Endométrio centrado e linear medindo 4 mm em fase pós-menopausa.',
      'Formação cística anexial direita com conteúdo espesso finamente particulado em "vidro fosco" medindo 42 mm, sugestiva de endometrioma ovariano.',
    ],
    OBSTETRIC_INITIAL: [
      'Saco gestacional tópico normoinserido, contendo vesícula vitelínica preservada e embrião único vivo com CCN de 18 mm (8s2d) e FCF de 162 bpm. Ausência de hematomas subcoriônicos.',
      'Feto único vivo com CCN de 58 mm (12s2d), translucência nucal medindo 1,4 mm, osso nasal presente e FCF de 156 bpm.',
    ],
    OBSTETRIC_MORPH_1ST: [
      'Morfológico 1º trimestre: feto único vivo, CCN 62 mm (12s4d), FCF 158 bpm. Translucência nucal 1,5 mm (< p95), osso nasal presente, ducto venoso com onda A positiva e ausência de regurgitação tricúspide. Calota craniana, plexos coroides, estômago, parede abdominal, bexiga e 4 membros íntegros. IP médio das artérias uterinas 1,65.',
      'Morfológico 1º trimestre: feto único vivo, CCN 66 mm (12s6d), FCF 160 bpm, translucência nucal aumentada medindo 3,6 mm (> p99), osso nasal hipoplásico/ausente e onda A reversa no ducto venoso.',
    ],
    OBSTETRIC_SECOND_TRIMESTER: [
      'Gestação única tópica em situação longitudinal. Biometria fetal compatível com 21 semanas e 4 dias, peso fetal estimado de 435 g, placenta corporal anterior grau I e ILA normal.',
      'Avaliação obstétrica de 2º trimestre sem intercorrências, biometria concordante com idade gestacional, placenta normoinserida e líquido amniótico normal.',
    ],
    OBSTETRIC_MORPH_2ND: [
      'Morfológico 2º trimestre (22s1d): biometria proporcional (PFE 485 g). SNC sem alterações (CSP presente, átrio ventricular 6,2 mm, cerebelo 22 mm, cisterna magna 5,1 mm, prega nucal 3,8 mm). Face e lábio superior íntegros, osso nasal presente. Coração com situs solitus, 4 câmaras simétricas, vias de saída e 3VT normais, FCF 148 bpm. Estômago, rins (pelves < 4 mm), bexiga (2 artérias umbilicais), coluna e membros preservados. Placenta anterior grau I, ILA normal, IP médio art. uterinas 0,92.',
      'Morfológico 2º trimestre (21s4d): pielectasia renal bilateral leve (pelves renais medindo 4,8 mm à direita e 4,5 mm à esquerda) sem dilatação calicinal ou ureteral. Demais segmentos anatômicos fetais, coração (4 câmaras e vias de saída), SNC, face, coluna e extremidades sem alterações.',
    ],
    OBSTETRIC_THIRD_TRIMESTER: [
      'Feto único vivo em apresentação cefálica, biometria compatível com 34 semanas, peso fetal estimado de 2.350 g, placenta fúndico-posterior grau II, maior bolsão vertical de 4,8 cm e Dopplerfluxometria umbilical/ACM normal.',
      'Restrição de crescimento fetal tardia (peso fetal estimado abaixo do percentil 10 para 36 semanas), com aumento da resistência da artéria umbilical e relação cérebro-placentária reduzida.',
    ],
    CERVICOMETRY: [
      'Colo uterino avaliado por via transvaginal com bexiga vazia, medindo 36 mm de comprimento linear entre o orifício interno e o externo, sem afunilamento, canal endocervical fechado e ausência de sludge.',
      'Colo uterino curto medindo 19 mm por via transvaginal, associado a afunilamento em "Y" do orifício interno e discreto material ecogênico em suspensão (sludge).',
    ],
    VASCULAR_DOPPLER: [
      'Veia femoral comum e veia poplítea esquerdas incompressíveis à manobra do transdutor, com conteúdo ecogênico intraluminal e ausência de fluxo ao Doppler colorido e espectral (Trombose Venosa Profunda Aguda).',
      'Bulbos e bifurcações carotídeas sem placas ateromatosas estenosantes significativas. Velocidades de pico sistólico normais bilateralmente.',
    ],
    SOFT_TISSUES: [
      'Formação nodular ovalada, bem delimitada, isoecogênica com estrias lineares ecogênicas em plano subcutâneo medindo 28 x 12 mm, compatível com lipoma subcutâneo.',
      'Defeito aponeurótico na região umbilical medindo 14 mm com insinuação de conteúdo adiposo omental à manobra de Valsalva, redutível ao repouso (hérnia umbilical).',
    ],
    OCULAR: [
      'Globos oculares de dimensões, contornos e esfericidade preservados, cristalinos tópicos, câmaras vítreas anecoicas, sem sinais de descolamento de retina ou coroide. Bainhas dos nervos ópticos de calibre habitual.',
      'Membrana hiperecogênica espessa e ondulada na câmara vítrea do olho direito, aderida à papila óptica, sem cruzamento da linha média, compatível com descolamento de retina.',
      'Ecos puntiformes móveis em suspensão na câmara vítrea com movimentação aos movimentos oculares (after-movement), sugestivos de hemorragia vítrea / opacidades vítreas.',
    ],
    MSK_SHOULDER: [
      'Tendão do supraespinal espessado e heterogêneo com rotura parcial articular de 7 mm próximo à inserção na tuberosidade maior. Discreto líquido na bursa subacromial-subdeltoidea.',
      'Tendinopatia calcária do supraespinal com foco hiperecogênico de 9 mm promovendo sombra acústica posterior. Demais tendões do manguito rotador íntegros.',
    ],
    MSK_ARM: [
      'Ventres musculares do bíceps braquial e braquial anterior com ecotextura fibrilar preservada. Sem coleções, roturas musculares ou massas sólidas.',
      'Rotura parcial da junção miotendínea distal do bíceps braquial com pequeno hematoma hipoecogênico laminar associado (18 x 6 mm).',
    ],
    MSK_ELBOW: [
      'Tendão extensor comum no epicôndilo lateral espessado e hipoecoico com focos de hiperemia ao Doppler de amplitude, compatível com epicondilite lateral.',
      'Distensão líquida discreta da bursa olecraniana com espessamento sinovial focal.',
    ],
    MSK_FOREARM: [
      'Planos musculares dos compartimentos flexor e extensor do antebraço com arquitetura fibrilar preservada, sem coleções ou lesões focais.',
      'Estiramento muscular grau II no ventre do flexor radial do carpo com área de descontinuidade focal de 12 mm e edema interfascial.',
    ],
    MSK_WRIST: [
      'Cisto sinovial (ganglion) anecoico multiloculado em face dorsal do punho medindo 13 x 7 mm, com colo comunicante junto à articulação escafossemilunar.',
      'Espessamento da bainha sinovial do 1º compartimento extensor (abdutor longo e extensor curto do polegar) com líquido peritendíneo (tenossinovite de De Quervain).',
    ],
    MSK_HAND: [
      'Espessamento focal da polia A1 do 3º quirodáctilo associado a edema da bainha dos tendões flexores (dedo em gatilho / tenossinovite estenosante).',
      'Pequeno cisto sinovial volar junto à articulação metacarpofalângica do 2º dedo medindo 6 x 4 mm.',
    ],
    MSK_HIP: [
      'Derrame articular coxofemoral com distensão do recesso capsular anterior medindo 8 mm (assimetria > 2 mm em relação ao contralateral).',
      'Tendinopatia insercional do glúteo médio associada a discreta distensão líquida da bursa trocantérica.',
    ],
    MSK_THIGH: [
      'Lesão muscular grau II no reto femoral (terço médio) com descontinuidade parcial de fibras e pequena coleção hemática de 25 x 9 mm.',
      'Musculatura dos compartimentos anterior, medial e posterior da coxa com ecotextura fibrilar habitual, sem roturas ou hematomas.',
    ],
    MSK_KNEE: [
      'Derrame articular moderado no recesso suprapatelar. Cisto de Baker anecoico em fossa poplítea medindo 34 x 14 mm, sem sinais de rotura.',
      'Tendinopatia patelar proximal com espessamento focal (6,5 mm) e hipoecogenicidade junto ao polo inferior da patela.',
    ],
    MSK_LEG: [
      'Rotura parcial da junção miotendínea medial do músculo gastrocnêmio ("tennis leg") com coleção líquida anecoica/hipoecogênica laminar de 32 x 8 mm.',
      'Ventres musculares da perna com arquitetura preservada, sem coleções ou achados sugestivos de TVP nos segmentos avaliados.',
    ],
    MSK_ANKLE: [
      'Rotura completa do ligamento talofibular anterior (LTFA) com descontinuidade das fibras, edema pericapsular e pequeno derrame articular tibiotalar.',
      'Tendinopatia do tendão calcâneo (Aquiles) em seu terço médio, espessado (8,2 mm) e heterogêneo, sem rotura completa.',
    ],
    MSK_FOOT: [
      'Fáscia plantar espessada na inserção calcânea medindo 5,8 mm e hipoecoica, compatível com fascite plantar.',
      'Lesão hipoecogênica bem delimitada no 3º espaço intermetatarsal medindo 8 x 5 mm, sugestiva de neuroma de Morton.',
    ],
  },
  en: {
    ABDOMEN: [
      'Distended gallbladder with a 19 mm calculus impacted at the neck, 5.4 mm wall thickening with hypoechoic mural halo, pericholecystic fluid, and positive sonographic Murphy sign.',
      'Liver with diffusely increased echogenicity and deep posterior acoustic attenuation, consistent with moderate-to-severe hepatic steatosis. Remaining abdominal organs unremarkable.',
    ],
    CERVICAL: [
      'Enlarged right jugulodigastric (level II) lymph node measuring 24 x 14 mm, reactive appearance with preserved fatty hilum.',
      'Enlarged, heterogeneous right submandibular gland with a 6 mm hyperechoic sialolith causing proximal ductal dilation.',
    ],
    THYROID: [
      'Markedly hypoechoic solid nodule in the mid right thyroid lobe measuring 15 x 11 x 13 mm. Taller-than-wide shape, microlobulated margins, and punctate echogenic foci. ACR TI-RADS 5.',
      'Spongiform isoechoic nodule in the left lobe measuring 12 mm, with a thin regular halo and no calcifications. ACR TI-RADS 2.',
    ],
    BREAST: [
      'Oval, circumscribed anechoic cyst with thin walls and crisp posterior acoustic enhancement in the left breast UOQ at 2 o’clock, measuring 8 x 5 mm. No internal Doppler flow (BI-RADS 2).',
      'Anti-parallel hypoechoic solid mass in the right breast UOQ measuring 14 x 11 mm, with spiculated margins and posterior acoustic shadowing (BI-RADS 5).',
    ],
    AXILLAE: [
      'Left axillary lymph node demonstrating focal cortical thickening (4.5 mm) and partial effacement of the fatty hilum.',
      'Bilateral axillae without suspicious lymphadenopathy, focal solid masses, or fluid collections; normal nodes with preserved fatty hila.',
    ],
    URINARY_KIDNEYS: [
      'Moderate-to-severe left pelvicalyceal ectasia (renal pelvis 23 mm). Hyperechoic 8 mm calculus at the distal left ureter / UVJ producing posterior acoustic shadowing and twinkling artifact.',
      'Simple cortical cyst in the upper pole of the right kidney measuring 32 mm, thin walls, purely anechoic content (Bosniak I). Normal renal dimensions.',
    ],
    POCUS_FAST: [
      'E-FAST Trauma: Frank anechoic free fluid stripe in the hepatorenal recess / Morison pouch (16 mm depth) and splenorenal recess. Clear pericardial window and preserved bilateral lung sliding.',
      'Negative 4-quadrant abdominal FAST. No intraperitoneal free fluid in Morison pouch, splenorenal recess, or pelvic cul-de-sac.',
    ],
    PELVIC_GYN: [
      'Anteverted uterus with smooth contours and homogeneous myometrium. Centered linear endometrium measuring 4 mm in postmenopausal status.',
      'Right adnexal cystic lesion with homogeneous low-level internal echoes ("ground-glass" appearance) measuring 42 mm, suggestive of ovarian endometrioma.',
    ],
    OBSTETRIC_INITIAL: [
      'Single live intrauterine embryo with CRL 18 mm (8w2d), yolk sac intact, FHR 162 bpm. No subchorionic hematoma.',
      'Single live fetus with CRL 58 mm (12w2d), nuchal translucency 1.4 mm, nasal bone present, FHR 156 bpm.',
    ],
    OBSTETRIC_MORPH_1ST: [
      '1st trimester morphology: single live fetus, CRL 62 mm (12w4d), FHR 158 bpm. NT 1.5 mm (< 95th percentile), nasal bone present, ductus venosus positive a-wave, no tricuspid regurgitation. Normal cranium, choroid plexuses, stomach, abdominal wall, bladder, and four limbs. Mean uterine artery PI 1.65.',
    ],
    OBSTETRIC_SECOND_TRIMESTER: [
      'Single live intrauterine fetus in longitudinal lie; biometry consistent with 21w4d, EFW 435 g, anterior grade I placenta, normal amniotic fluid.',
    ],
    OBSTETRIC_MORPH_2ND: [
      '2nd trimester morphology (22w1d): normal biometry (EFW 485 g). Normal CNS (CSP present, lateral ventricle 6.2 mm, TCD 22 mm, cisterna magna 5.1 mm, nuchal fold 3.8 mm), intact upper lip/profile, normal 4-chamber heart, outflow tracts, and 3VT view (FHR 148 bpm), normal stomach, kidneys (pelvis < 4 mm), 3-vessel cord, spine, and extremities. Mean UtA PI 0.92.',
    ],
    OBSTETRIC_THIRD_TRIMESTER: [
      'Single live fetus in cephalic presentation, biometry consistent with 34 weeks, EFW 2,350 g, posterior grade II placenta, SDP 4.8 cm, normal umbilical/MCA Doppler.',
      'Late fetal growth restriction (EFW < 10th percentile at 36 weeks) with elevated umbilical artery PI and reduced cerebroplacental ratio.',
    ],
    CERVICOMETRY: [
      'Transvaginal cervical length measured with an empty bladder is 36 mm from internal to external os, closed endocervical canal, no funneling, and no amniotic fluid sludge.',
      'Short cervix measuring 19 mm transvaginally, with Y-shaped internal os funneling and mild amniotic fluid sludge near the internal os.',
    ],
    VASCULAR_DOPPLER: [
      'Non-compressible left common femoral and popliteal veins with intraluminal echogenic thrombus and absent color/spectral Doppler flow (Acute Deep Vein Thrombosis).',
      'Bilateral carotid bulbs and bifurcations without hemodynamically significant stenotic plaque. Normal peak systolic velocities bilaterally.',
    ],
    SOFT_TISSUES: [
      'Oval, well-circumscribed, mildly echogenic subcutaneous nodule with fine linear striations measuring 28 x 12 mm, consistent with a subcutaneous lipoma.',
      'Umbilical fascial defect measuring 14 mm with reducible omental fat herniation during Valsalva maneuver.',
    ],
    OCULAR: [
      'Bilateral globes with normal shape, size, and anechoic vitreous chambers. Lenses are normal in position. No retinal or choroidal detachment; normal optic nerve sheath diameters.',
      'Thick, undulating echogenic membrane within the right vitreous chamber tethered to the optic disc, consistent with retinal detachment.',
    ],
    MSK_SHOULDER: [
      'Thickened, heterogeneous supraspinatus tendon with a 7 mm articular-sided partial-thickness tear near the greater tuberosity footprint. Mild subacromial-subdeltoid bursal fluid.',
    ],
    MSK_WRIST: [
      'Multiloculated anechoic dorsal wrist ganglion cyst measuring 13 x 7 mm communicating with the scapholunate joint.',
      'Thickened 1st extensor compartment synovial sheath (APL/EPB) with surrounding fluid (De Quervain tenosynovitis).',
    ],
    MSK_KNEE: [
      'Moderate suprapatellar joint effusion. Anechoic popliteal Baker cyst measuring 34 x 14 mm without signs of rupture.',
    ],
    MSK_ANKLE: [
      'Complete tear of the anterior talofibular ligament (ATFL) with fiber discontinuity, pericapsular edema, and small tibiotalar effusion.',
    ],
  },
  es: {
    ABDOMEN: [
      'Vesícula biliar distendida con cálculo de 19 mm enclavado en el cuello, engrosamiento parietal de 5,4 mm con halo hipoecogénico, líquido pericolecístico laminar y signo de Murphy ecográfico positivo.',
      'Hígado con aumento difuso de la ecogenicidad y atenuación acústica posterior, compatible con esteatosis hepática moderada a grave. Resto de órganos abdominales sin alteraciones.',
    ],
    CERVICAL: [
      'Adenomegalia cervical reactiva en cadena yugulodigástrica derecha (nivel II) de 24 x 14 mm, con hilio graso ecogénico conservado.',
      'Glándula submandibular derecha aumentada de tamaño, heterogénea, con sialolito hiperecogénico de 6 mm y dilatación ductal retrógrada.',
    ],
    THYROID: [
      'Nódulo sólido marcadamente hipoecogénico en el tercio medio del lóbulo derecho de 15 x 11 x 13 mm. Más alto que ancho, márgenes microlobulados y microcalcificaciones puntiformes. ACR TI-RADS 5.',
      'Nódulo isoecogénico espongiforme en lóbulo izquierdo de 12 mm, con halo fino regular y sin calcificaciones. ACR TI-RADS 2.',
    ],
    BREAST: [
      'Quiste anecoico ovalado, circunscrito, de paredes finas y refuerzo acústico posterior en el CSE de la mama izquierda (radio 2 h), de 8 x 5 mm. Sin flujo Doppler (BI-RADS 2).',
      'Nódulo sólido hipoecogénico de orientación no paralela en el CSE de la mama derecha de 14 x 11 mm, con márgenes espiculados y sombra acústica posterior (BI-RADS 5).',
    ],
    AXILLAE: [
      'Ganglio axilar izquierdo con engrosamiento cortical focal de 4,5 mm y borramiento parcial del hilio graso.',
      'Regiones axilares sin adenomegalias sospechosas ni colecciones líquidas; ganglios de aspecto habitual con hilio conservado.',
    ],
    URINARY_KIDNEYS: [
      'Ectasia pielocalicial izquierda moderada a grave (pelvis de 23 mm). Cálculo hiperecogénico de 8 mm en uréter distal izquierdo / unión ureterovesical con sombra acústica y artefacto de centelleo.',
      'Quiste cortical simple en polo superior del riñón derecho de 32 mm, paredes finas y contenido anecoico puro (Bosniak I).',
    ],
    POCUS_FAST: [
      'E-FAST Trauma: Lámina de líquido libre anecoico en el espacio hepatorrenal de Morrison (16 mm) y en el receso esplenorrenal. Ventana pericárdica libre y deslizamiento pleural bilateral conservado.',
      'FAST negativo en los 4 cuadrantes abdominales. Sin líquido libre intraperitoneal.',
    ],
    PELVIC_GYN: [
      'Útero en anteversoflexión de contornos regulares y miometrio homogéneo. Endometrio lineal de 4 mm en paciente posmenopáusica.',
      'Lesión quística anexial derecha con ecos internos finos en "vidrio esmerilado" de 42 mm, sugestiva de endometrioma ovárico.',
    ],
    OBSTETRIC_INITIAL: [
      'Saco gestacional normoinserto con vesícula vitelina conservada y embrión único vivo con LCC de 18 mm (8s2d) y FCF de 162 lpm. Sin hematomas subcoriónicos.',
      'Feto único vivo con LCC de 58 mm (12s2d), translucencia nucal de 1,4 mm, hueso nasal presente y FCF de 156 lpm.',
    ],
    OBSTETRIC_MORPH_1ST: [
      'Morfológico 1.er trimestre: feto único vivo, LCC 62 mm (12s4d), FCF 158 lpm. TN 1,5 mm (< p95), hueso nasal presente, ducto venoso con onda A positiva y sin regurgitación tricuspídea. Anatomía temprana conservada. IP medio de arterias uterinas 1,65.',
    ],
    OBSTETRIC_SECOND_TRIMESTER: [
      'Gestación única con biometría acorde a 21s4d, peso fetal estimado de 435 g, placenta anterior grado I y líquido amniótico normal.',
    ],
    OBSTETRIC_MORPH_2ND: [
      'Morfológico 2.º trimestre (22s1d): biometría proporcional (PFE 485 g). SNC normal (CSP, atrio ventricular 6,2 mm, cerebelo 22 mm, cisterna magna 5,1 mm, pliegue nucal 3,8 mm), cara/labio íntegros, corazón 4 cámaras, tractos de salida y 3VT normales, abdomen, riñones (pelvis < 4 mm), columna y extremidades sin alteraciones. IP medio uterinas 0,92.',
    ],
    OBSTETRIC_THIRD_TRIMESTER: [
      'Feto único vivo en presentación cefálica, biometría acorde a 34 semanas, PFE de 2.350 g, placenta posterior grado II, bolsillo máximo vertical de 4,8 cm y Doppler normal.',
      'Restricción del crecimiento fetal tardío (PFE < p10 para 36 semanas) con aumento de resistencia en arteria umbilical.',
    ],
    CERVICOMETRY: [
      'Longitud cervical por vía transvaginal con vejiga vacía de 36 mm entre orificio interno y externo, canal endocervical cerrado, sin embudización y sin sludge.',
      'Cérvix corto de 19 mm por vía transvaginal, con embudización en "Y" del orificio interno y discreto sludge cercano al orificio interno.',
    ],
    VASCULAR_DOPPLER: [
      'Venas femoral común y poplítea izquierdas no compresibles, con material ecogénico intraluminal y ausencia de flujo Doppler (Trombosis Venosa Profunda Aguda).',
      'Bifurcaciones carotídeas sin placas estenosantes hemodinámicamente significativas. Velocidades sistólicas normales bilateralmente.',
    ],
    SOFT_TISSUES: [
      'Nódulo subcutáneo ovalado, bien delimitado, con estriaciones lineales finas de 28 x 12 mm, compatible con lipoma subcutáneo.',
      'Defecto aponeurótico umbilical de 14 mm con protrusión de grasa omental reducible tras Valsalva.',
    ],
    OCULAR: [
      'Globos oculares de forma y dimensiones normales, cristalinos tópicos, cámaras vítreas anecoicas, sin desprendimiento de retina ni coroides. Vainas del nervio óptico conservadas.',
      'Membrana hiperecogénica ondulada en cámara vítrea derecha fijada a la papila óptica, compatible con desprendimiento de retina.',
    ],
    MSK_SHOULDER: [
      'Tendón del supraespinoso engrosado y heterogéneo con rotura parcial articular de 7 mm próxima a su inserción. Discreto líquido en bursa subacromio-subdeltoidea.',
    ],
    MSK_WRIST: [
      'Quiste sinovial (ganglión) dorsal anecoico multiloculado de 13 x 7 mm en comunicación con la articulación escafosemilunar.',
    ],
    MSK_KNEE: [
      'Derrame articular suprapatelar moderado. Quiste de Baker anecoico en hueco poplíteo de 34 x 14 mm sin signos de rotura.',
    ],
    MSK_ANKLE: [
      'Rotura completa del ligamento peroneoastragalino anterior (LPAA) con discontinuidad fibrilar y derrame articular tibiotalar.',
    ],
  },
};

const GENERAL_SPECIALTIES: UltrasoundSpecialty[] = [
  'ABDOMEN',
  'CERVICAL',
  'THYROID',
  'BREAST',
  'AXILLAE',
  'URINARY_KIDNEYS',
  'POCUS_FAST',
  'PELVIC_GYN',
  'VASCULAR_DOPPLER',
  'SOFT_TISSUES',
  'OCULAR',
];

const OBSTETRIC_SPECIALTIES: UltrasoundSpecialty[] = [
  'OBSTETRIC_INITIAL',
  'OBSTETRIC_SECOND_TRIMESTER',
  'OBSTETRIC_THIRD_TRIMESTER',
  'OBSTETRIC_MORPH_1ST',
  'OBSTETRIC_MORPH_2ND',
  'CERVICOMETRY',
];

const MSK_SPECIALTIES: UltrasoundSpecialty[] = [
  'MSK_SHOULDER',
  'MSK_ARM',
  'MSK_ELBOW',
  'MSK_FOREARM',
  'MSK_WRIST',
  'MSK_HAND',
  'MSK_HIP',
  'MSK_THIGH',
  'MSK_KNEE',
  'MSK_LEG',
  'MSK_ANKLE',
  'MSK_FOOT',
];

export const FindingInputArea: React.FC<FindingInputAreaProps> = ({
  inputMode,
  onChangeInputMode,
  patientName,
  onChangePatientName,
  patientCpf,
  onChangePatientCpf,
  patientBirthDate,
  onChangePatientBirthDate,
  patientAge,
  onChangePatientAge,
  patientGender,
  onChangePatientGender,
  specialty,
  onChangeSpecialty,
  transducer,
  onChangeTransducer,
  textFinding,
  onChangeTextFinding,
  hasCapturedImage,
  capturedImages = [],
  activeImageIndex = 0,
  maxImages = 8,
  onSelectImageIndex,
  onRemoveImage,
  imageViewer,
  onOpenLiveCamera,
  onUploadImage,
  onUploadImages,
  onAnalyze,
  isAnalyzing,
  isExtractingImageFields = false,
  extractedFieldsNotice = null,
  extractedFieldsTone = 'success',
  onDismissExtractedNotice,
  hasExistingReport = false,
  viewerMeasurementsCount = 0,
  onOpenChat,
}) => {
  const { lang, t } = useLanguage();
  const photoUploadRef = useRef<HTMLInputElement>(null);
  const findingsTextareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = findingsTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(88, el.scrollHeight)}px`;
  }, [textFinding]);

  const remainingPhotoSlots = Math.max(0, maxImages - capturedImages.length);
  const canAddMorePhotos = remainingPhotoSlots > 0;

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    e.target.value = '';

    const allowedFiles = files.slice(0, Math.max(1, remainingPhotoSlots));
    try {
      const compressedList = await Promise.all(
        allowedFiles.map((file) => cameraService.compressImageFile(file))
      );
      const validList = compressedList.filter((url) => typeof url === 'string' && url.length > 0);
      if (validList.length === 0) return;

      if (onUploadImages) {
        onUploadImages(validList);
      } else {
        onUploadImage(validList[0]);
      }
    } catch (err) {
      console.error('Erro ao carregar foto do exame:', err);
    }
  };

  const isShortcutSelected = (phrase: string): boolean => {
    const trimmedPhrase = phrase.trim();
    if (!trimmedPhrase) return false;
    return textFinding
      .split('\n')
      .some((line) => line.trim() === trimmedPhrase);
  };

  const handleTogglePresetPhrase = (phrase: string, isNormalShortcut = false) => {
    const trimmedPhrase = phrase.trim();
    if (!trimmedPhrase) return;

    const normalTrimmed = t.findingInput.noFindingsShortcut.trim();
    const currentLines = textFinding
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const alreadyIncluded = currentLines.includes(trimmedPhrase);

    if (alreadyIncluded) {
      const remaining = currentLines.filter((l) => l !== trimmedPhrase);
      onChangeTextFinding(remaining.join('\n'));
      return;
    }

    if (isNormalShortcut) {
      // Clicking "Normal" clears conflicting altered findings or toggles cleanly
      onChangeTextFinding(trimmedPhrase);
      return;
    }

    // Adding an altered/specific finding removes the "Normal / No significant findings" line if present
    const cleanedLines = currentLines.filter((l) => l !== normalTrimmed);
    onChangeTextFinding([...cleanedLines, trimmedPhrase].join('\n'));
  };

  const handleCpfInput = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 11);
    const formatted = digits
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d)/, '.$1-$2');
    onChangePatientCpf(formatted);
  };

  const handleBirthDateInput = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 8);
    let formatted = digits;
    if (digits.length > 4) {
      formatted = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
    } else if (digits.length > 2) {
      formatted = `${digits.slice(0, 2)}/${digits.slice(2)}`;
    }
    onChangePatientBirthDate(formatted);
  };

  const quickPhrasesForSpecialty = specialty ? QUICK_PHRASES[lang][specialty] : undefined;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 text-slate-800 dark:text-slate-200 max-w-full overflow-hidden">
      {/* Selector: Camera vs Confirmed Finding */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800 mb-4">
        <div className="min-w-0">
          <span className="text-xs uppercase font-bold tracking-wider text-teal-800 dark:text-cyan-400 block">
            {t.findingInput.header}
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {t.findingInput.subheader}
          </span>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
          <button
            onClick={() => onChangeInputMode('CAMERA_IMAGE')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 ${
              inputMode === 'CAMERA_IMAGE'
                ? 'bg-white dark:bg-slate-700 text-teal-900 dark:text-cyan-200 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.findingInput.modeCamera}</span>
            <span className="sm:hidden">{t.findingInput.modeCameraShort}</span>
          </button>
          <button
            onClick={() => onChangeInputMode('TEXT_FINDING')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 ${
              inputMode === 'TEXT_FINDING'
                ? 'bg-white dark:bg-slate-700 text-teal-900 dark:text-cyan-200 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.findingInput.modeText}</span>
            <span className="sm:hidden">{t.findingInput.modeTextShort}</span>
          </button>
        </div>
      </div>

      <input
        ref={photoUploadRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handlePhotoFileChange}
        className="hidden"
      />

      {/* Mode A: Camera Capture & Photo Upload (positioned first so photo auto-fills patient fields below) */}
      {(inputMode === 'CAMERA_IMAGE' || hasCapturedImage) &&
        (hasCapturedImage ? (
          <div className="mb-3 px-3.5 py-2.5 rounded-xl border border-teal-200/80 dark:border-teal-800/60 bg-teal-50/70 dark:bg-teal-950/30 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle className="w-4 h-4 text-teal-600 dark:text-cyan-400 shrink-0" />
              <span className="text-xs font-semibold text-teal-900 dark:text-cyan-200 truncate">
                {capturedImages.length > 1
                  ? lang === 'en'
                    ? `${capturedImages.length}/${maxImages} photos attached to this report`
                    : lang === 'es'
                      ? `${capturedImages.length}/${maxImages} fotos adjuntas en este informe`
                      : `${capturedImages.length}/${maxImages} fotos anexadas neste laudo`
                  : `${t.findingInput.photoLoaded} (1/${maxImages})`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onOpenLiveCamera}
                disabled={!canAddMorePhotos}
                className="px-2.5 py-1.5 rounded-lg bg-teal-800 hover:bg-teal-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-[11px] font-semibold flex items-center gap-1.5 transition-colors shadow-xs"
                title={
                  canAddMorePhotos
                    ? lang === 'en'
                      ? 'Take another photo for this same report'
                      : lang === 'es'
                        ? 'Tomar otra foto para este mismo informe'
                        : 'Tirar outra foto para este mesmo laudo'
                    : lang === 'en'
                      ? `Maximum of ${maxImages} photos reached`
                      : lang === 'es'
                        ? `Máximo de ${maxImages} fotos alcanzado`
                        : `Limite de ${maxImages} fotos atingido`
                }
              >
                <Camera className="w-3.5 h-3.5" />
                <span>
                  {lang === 'en'
                    ? '+ Take Photo'
                    : lang === 'es'
                      ? '+ Tomar Foto'
                      : '+ Tirar Foto'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => photoUploadRef.current?.click()}
                disabled={!canAddMorePhotos}
                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-45 disabled:cursor-not-allowed dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold flex items-center gap-1.5 transition-colors"
                title={
                  canAddMorePhotos
                    ? lang === 'en'
                      ? 'Add one or more photos from gallery'
                      : lang === 'es'
                        ? 'Añadir una o más fotos desde la galería'
                        : 'Adicionar uma ou mais fotos da galeria'
                    : lang === 'en'
                      ? `Maximum of ${maxImages} photos reached`
                      : lang === 'es'
                        ? `Máximo de ${maxImages} fotos alcanzado`
                        : `Limite de ${maxImages} fotos atingido`
                }
              >
                <Upload className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400" />
                <span>
                  {lang === 'en'
                    ? '+ Add Photo'
                    : lang === 'es'
                      ? '+ Añadir Foto'
                      : '+ Adicionar Foto'}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mb-4 p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 flex flex-col items-center justify-center text-center gap-3">
            <div className="w-12 h-12 rounded-full bg-teal-100 dark:bg-teal-900/60 flex items-center justify-center text-teal-800 dark:text-cyan-300">
              <Camera className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                {t.findingInput.photoCaptureTitle}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mt-0.5">
                {t.findingInput.photoCaptureDesc}{' '}
                <span className="font-medium text-teal-700 dark:text-cyan-400">
                  {lang === 'en'
                    ? `(Up to ${maxImages} photos per report)`
                    : lang === 'es'
                      ? `(Hasta ${maxImages} fotos por informe)`
                      : `(Até ${maxImages} fotos por laudo)`}
                </span>
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={onOpenLiveCamera}
                className="px-4 py-2.5 rounded-lg bg-teal-800 hover:bg-teal-700 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                <Camera className="w-4 h-4" />
                <span>{t.findingInput.openCameraBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => photoUploadRef.current?.click()}
                className="px-4 py-2.5 rounded-lg bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                <Upload className="w-4 h-4 text-teal-700 dark:text-cyan-400" />
                <span>{t.findingInput.uploadPhotoBtn}</span>
              </button>
            </div>
          </div>
        ))}

      {/* Multi-photo thumbnail strip */}
      {capturedImages.length > 0 && (
        <div className="mb-3 flex items-center gap-2 overflow-x-auto pb-1">
          {capturedImages.map((imgUrl, idx) => {
            const isSelected = idx === activeImageIndex;
            const photoLabel =
              lang === 'en'
                ? `Photo ${idx + 1}`
                : lang === 'es'
                  ? `Foto ${idx + 1}`
                  : `Foto ${idx + 1}`;
            return (
              <div
                key={`thumb-${idx}-${imgUrl.length}`}
                className={`relative shrink-0 rounded-lg overflow-hidden border-2 transition-all bg-black ${
                  isSelected
                    ? 'border-teal-600 dark:border-cyan-400 ring-2 ring-teal-500/30'
                    : 'border-slate-200 dark:border-slate-700 opacity-80 hover:opacity-100'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectImageIndex?.(idx)}
                  className="block w-16 h-14 sm:w-20 sm:h-16 focus:outline-none"
                  aria-label={photoLabel}
                >
                  <img
                    src={imgUrl}
                    alt={photoLabel}
                    className="w-full h-full object-cover"
                  />
                  <span
                    className={`absolute bottom-0 inset-x-0 text-[9px] font-bold text-center py-0.5 leading-none ${
                      isSelected
                        ? 'bg-teal-700/90 text-white'
                        : 'bg-black/70 text-slate-200'
                    }`}
                  >
                    {photoLabel}
                  </span>
                </button>
                {onRemoveImage && (
                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      onRemoveImage(idx);
                    }}
                    aria-label={
                      lang === 'en'
                        ? `Remove ${photoLabel}`
                        : lang === 'es'
                          ? `Eliminar ${photoLabel}`
                          : `Remover ${photoLabel}`
                    }
                    title={
                      lang === 'en'
                        ? `Remove ${photoLabel}`
                        : lang === 'es'
                          ? `Eliminar ${photoLabel}`
                          : `Remover ${photoLabel}`
                    }
                    className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/75 hover:bg-rose-600 text-white flex items-center justify-center transition-colors"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            );
          })}

          {canAddMorePhotos && (
            <button
              type="button"
              onClick={() => photoUploadRef.current?.click()}
              className="shrink-0 w-16 h-14 sm:w-20 sm:h-16 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-teal-600 dark:hover:border-cyan-400 bg-slate-50 dark:bg-slate-800/50 hover:bg-teal-50/50 dark:hover:bg-teal-950/30 text-slate-500 dark:text-slate-400 hover:text-teal-700 dark:hover:text-cyan-300 flex flex-col items-center justify-center gap-0.5 transition-colors"
              title={
                lang === 'en'
                  ? 'Add another photo from gallery'
                  : lang === 'es'
                    ? 'Añadir otra foto desde la galería'
                    : 'Adicionar mais uma foto'
              }
            >
              <Plus className="w-4 h-4" />
              <span className="text-[9px] font-semibold leading-none">
                {lang === 'en' ? 'Add' : lang === 'es' ? 'Añadir' : 'Mais'}
              </span>
            </button>
          )}
        </div>
      )}

      {isExtractingImageFields && (
        <div className="mb-4 px-3.5 py-2 rounded-xl border border-cyan-200/80 dark:border-cyan-800/60 bg-cyan-50/70 dark:bg-cyan-950/30 flex items-center gap-2 text-xs text-teal-900 dark:text-cyan-200">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700 dark:text-cyan-400 shrink-0" />
          <span className="font-medium">
            {lang === 'en'
              ? 'Reading monitor data from photo...'
              : lang === 'es'
                ? 'Leyendo datos del monitor desde la foto...'
                : 'Lendo dados do monitor pela foto...'}
          </span>
        </div>
      )}

      {!isExtractingImageFields && extractedFieldsNotice && (
        <div
          className={`mb-4 px-3.5 py-2 rounded-xl border flex items-start justify-between gap-2 text-xs ${
            extractedFieldsTone === 'warning'
              ? 'border-amber-200/80 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
              : 'border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-start gap-2 min-w-0">
            <Sparkles
              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                extractedFieldsTone === 'warning'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            />
            <span className="leading-snug">{extractedFieldsNotice}</span>
          </div>
          {onDismissExtractedNotice && (
            <button
              type="button"
              onClick={onDismissExtractedNotice}
              aria-label={lang === 'en' ? 'Dismiss' : lang === 'es' ? 'Cerrar' : 'Fechar'}
              className={`p-0.5 rounded shrink-0 ${
                extractedFieldsTone === 'warning'
                  ? 'text-amber-700/70 hover:text-amber-900 dark:text-amber-300/70 dark:hover:text-amber-100'
                  : 'text-emerald-700/70 hover:text-emerald-900 dark:text-emerald-300/70 dark:hover:text-emerald-100'
              }`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {hasCapturedImage && imageViewer && <div className="mb-4">{imageViewer}</div>}

      {/* Patient Name, CPF, Sex, Birth Date & Age Inputs for Report */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 mb-3.5">
        <div className="sm:col-span-6 min-w-0">
          <label
            htmlFor="finding-patient-name"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            {t.findingInput.patientNameLabel}
          </label>
          <div className="relative">
            <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="finding-patient-name"
              type="text"
              value={patientName}
              onChange={(e) => onChangePatientName(e.target.value)}
              placeholder={t.findingInput.patientNamePlaceholder}
              className="w-full min-w-0 max-w-full box-border text-xs sm:text-sm pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
          </div>
        </div>

        <div className="sm:col-span-3 min-w-0">
          <label
            htmlFor="finding-patient-cpf"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            {t.findingInput.cpfLabel}
          </label>
          <input
            id="finding-patient-cpf"
            type="text"
            inputMode="numeric"
            maxLength={14}
            value={patientCpf}
            onChange={(e) => handleCpfInput(e.target.value)}
            placeholder={t.findingInput.cpfPlaceholder}
            className="w-full min-w-0 max-w-full box-border text-xs sm:text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 font-mono"
          />
        </div>

        <div className="sm:col-span-3 min-w-0">
          <label
            htmlFor="finding-patient-gender"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            {t.findingInput.genderLabel}
          </label>
          <select
            id="finding-patient-gender"
            value={patientGender}
            onChange={(e) => onChangePatientGender(e.target.value as 'M' | 'F' | 'Outro')}
            className="w-full min-w-0 max-w-full box-border text-xs sm:text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
          >
            <option value="F">{t.report.female}</option>
            <option value="M">{t.report.male}</option>
            <option value="Outro">{t.report.other}</option>
          </select>
        </div>

        <div className="sm:col-span-6 min-w-0">
          <label
            htmlFor="finding-patient-birth-date"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            {t.findingInput.birthDateLabel}
          </label>
          <input
            id="finding-patient-birth-date"
            type="text"
            inputMode="numeric"
            autoComplete="bday"
            maxLength={10}
            value={patientBirthDate}
            onChange={(e) => handleBirthDateInput(e.target.value)}
            placeholder={t.findingInput.birthDatePlaceholder}
            className="w-full min-w-0 max-w-full box-border text-xs sm:text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 font-mono"
          />
        </div>

        <div className="sm:col-span-6 min-w-0">
          <label
            htmlFor="finding-patient-age"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            {t.findingInput.ageLabel}
          </label>
          <input
            id="finding-patient-age"
            type="number"
            min="0"
            max="120"
            value={patientAge}
            onChange={(e) => onChangePatientAge(e.target.value)}
            placeholder={t.findingInput.agePlaceholder}
            className="w-full min-w-0 max-w-full box-border text-xs sm:text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
          />
        </div>
      </div>

      {/* Specialty and Transducer Selectors */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
        <div className="min-w-0">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            {t.findingInput.specialtyLabel}
          </label>
          <select
            value={specialty}
            onChange={(e) => {
              const newSpec = e.target.value as UltrasoundSpecialty | '';
              onChangeSpecialty(newSpec);
              onChangeTransducer(newSpec ? DEFAULT_TRANSDUCER_BY_SPECIALTY[newSpec] : '');
            }}
            className="w-full min-w-0 max-w-full box-border text-xs sm:text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
          >
            <option value="">{t.findingInput.specialtyPlaceholder}</option>
            <optgroup label={t.specialtyGroups.general}>
              {GENERAL_SPECIALTIES.map((key) => (
                <option key={key} value={key}>
                  {t.specialties[key]}
                </option>
              ))}
            </optgroup>
            <optgroup label={t.specialtyGroups.obstetric}>
              {OBSTETRIC_SPECIALTIES.map((key) => (
                <option key={key} value={key}>
                  {t.specialties[key]}
                </option>
              ))}
            </optgroup>
            <optgroup label={t.specialtyGroups.msk}>
              {MSK_SPECIALTIES.map((key) => (
                <option key={key} value={key}>
                  {t.specialties[key]}
                </option>
              ))}
            </optgroup>
          </select>
        </div>

        <div className="min-w-0">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            {t.findingInput.transducerLabel}
          </label>
          <select
            value={transducer}
            onChange={(e) => onChangeTransducer(e.target.value as TransducerType | '')}
            className="w-full min-w-0 max-w-full box-border text-xs sm:text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
          >
            <option value="">{t.findingInput.transducerPlaceholder}</option>
            <option value="CONVEX">{t.transducers.CONVEX}</option>
            <option value="LINEAR">{t.transducers.LINEAR}</option>
            <option value="SECTOR">{t.transducers.SECTOR}</option>
            <option value="ENDOCAVITARY">{t.transducers.ENDOCAVITARY}</option>
          </select>
        </div>
      </div>

      {/* Quick Clinical Shortcuts (multi-select composable) */}
      <div className="mb-3">
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
          <div className="flex items-center gap-1.5">
            <Wand2 className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
            <span>{t.findingInput.quickShortcuts}</span>
          </div>
          <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
            {lang === 'en'
              ? 'Select one or more to combine'
              : lang === 'es'
                ? 'Seleccione uno o más para combinar'
                : 'Toque em um ou mais para compor'}
          </span>
        </div>
        <div className="space-y-1.5">
          {(() => {
            const normalSelected = isShortcutSelected(t.findingInput.noFindingsShortcut);
            return (
              <button
                type="button"
                aria-pressed={normalSelected}
                onClick={() => handleTogglePresetPhrase(t.findingInput.noFindingsShortcut, true)}
                className={`w-full text-left p-2 rounded-lg text-xs border transition-colors flex items-start justify-between gap-2 ${
                  normalSelected
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-700 text-emerald-950 dark:text-emerald-100'
                    : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 border-slate-200/80 dark:border-slate-700/60 text-slate-700 dark:text-slate-300'
                }`}
              >
                <span className="min-w-0">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400 mr-1.5">
                    {t.findingInput.normalPrefix}:
                  </span>
                  {t.findingInput.noFindingsShortcut}
                </span>
                {normalSelected ? (
                  <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <Plus className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                )}
              </button>
            );
          })()}
          {quickPhrasesForSpecialty?.map((phrase, idx) => {
            const selected = isShortcutSelected(phrase);
            return (
              <button
                key={idx}
                type="button"
                aria-pressed={selected}
                onClick={() => handleTogglePresetPhrase(phrase, false)}
                className={`w-full text-left p-2 rounded-lg text-xs border transition-colors flex items-start justify-between gap-2 ${
                  selected
                    ? 'bg-teal-50 dark:bg-teal-950/45 border-teal-500 dark:border-cyan-500/70 text-teal-950 dark:text-cyan-100'
                    : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 border-slate-200/80 dark:border-slate-700/60 text-slate-700 dark:text-slate-300'
                }`}
              >
                <span className="min-w-0 line-clamp-2">
                  <span className="font-semibold text-teal-700 dark:text-cyan-400 mr-1.5">
                    {t.findingInput.optionPrefix} {idx + 1}:
                  </span>
                  {phrase}
                </span>
                {selected ? (
                  <CheckCircle className="w-4 h-4 text-teal-600 dark:text-cyan-400 shrink-0 mt-0.5" />
                ) : (
                  <Plus className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Textarea for Findings */}
      <div className="mb-4">
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
          {inputMode === 'TEXT_FINDING'
            ? t.findingInput.textLabelModeText
            : t.findingInput.textLabelModeImage}
        </label>
        <textarea
          ref={findingsTextareaRef}
          rows={3}
          value={textFinding}
          onChange={(e) => onChangeTextFinding(e.target.value)}
          placeholder={t.findingInput.placeholder}
          className="w-full min-h-[88px] overflow-hidden resize-none text-xs sm:text-sm p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 leading-relaxed font-sans"
        />
      </div>

      {/* Primary & Copilot Action Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <button
          onClick={onAnalyze}
          disabled={isAnalyzing || (!textFinding.trim() && !hasCapturedImage)}
          className="flex-1 py-3 px-4 rounded-xl bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white font-semibold text-sm transition-all flex items-center justify-center gap-2 shadow-md shadow-teal-900/20 disabled:opacity-50 disabled:pointer-events-none active:scale-[0.99]"
        >
          {isAnalyzing ? (
            <>
              <BrandLoader size="sm" />
              <span>{t.findingInput.processing}</span>
            </>
          ) : (
            <span>
              {hasExistingReport
                ? t.findingInput.regenerateBtn
                : t.findingInput.generateBtn}
              {viewerMeasurementsCount > 0
                ? ` (${viewerMeasurementsCount} ${
                    viewerMeasurementsCount === 1
                      ? lang === 'en'
                        ? 'meas.'
                        : 'med.'
                      : lang === 'en'
                        ? 'meas.'
                        : 'meds.'
                  })`
                : ''}
            </span>
          )}
        </button>

        {onOpenChat && (
          <button
            type="button"
            onClick={onOpenChat}
            className="py-3 px-4 rounded-xl text-xs sm:text-sm font-semibold bg-cyan-50 hover:bg-cyan-100 dark:bg-cyan-950/60 dark:hover:bg-cyan-900/60 text-teal-900 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800/60 transition-colors flex items-center justify-center gap-2 shrink-0"
          >
            <MessageSquare className="w-4 h-4" />
            <span>{t.station.discussRadia}</span>
          </button>
        )}
      </div>
    </div>
  );
};
