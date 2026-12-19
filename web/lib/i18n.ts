export type Lang = "en" | "es";

/* UI strings. Both languages are first class: nothing is sized to
   fit its English label, and every new string lands in both maps
   in the same change. Keep every line short enough to read at a
   glance from a held phone. */
const en = {
  appName: "Sotto",
  startCamera: "Start camera",
  cameraHint: "Point the camera at the patient's face.",
  holdToRead: "Hold to read",
  modeCamera: "Camera",
  modeBoard: "Board",
  back: "Back",
  suggested: "Suggested",
  typeHere: "Type",
  say: "Say it",
  flipCamera: "Switch camera",
  stateSearching: "Finding face",
  stateReady: "Ready",
  stateReading: "Reading",
  stateDecoding: "Thinking",
  uncertain: "Not sure. Confirm with the patient.",
  emptyTranscript: "Hold the button while the patient speaks.",
  speak: "Speak",
  clear: "Clear conversation",
  theme: "Theme",
  themeAuto: "Auto",
  themeLight: "Light",
  themeDark: "Dark",
  about: "About",
  ok: "OK",
  close: "Close",
  phrases: "Phrases",
  phrasesHint: "Tap to say it aloud. These decode best.",
  categoryLabels: {
    pain: "Pain",
    breathing: "Breathing",
    suction: "Suction",
    comfort: "Comfort",
    needs: "Needs",
    people: "People",
    feelings: "Feelings",
    questions: "Questions",
    "yes-no": "Yes or no",
    other: "More",
  } as Record<import("./phrases").PhraseCategory, string>,
  aboutWhat: "Reads the patient's lips and shows the words here.",
  aboutPrivacy: "Only the mouth area leaves the phone, never the face.",
  demo: "Demo",
  demoBanner: "Demo mode. No live lip reading until inference is set up.",
  aboutDemo:
    "Demo: the camera and mouth tracking are real, the readings come from a fixed script. Set INFERENCE_URL to decode live video.",
  patientLang: "Patient language",
  langEnFull: "Patient speaks English",
  langEsFull: "Patient speaks Spanish",
  cameraDenied: "Camera access is off. Allow it in Settings, then reload.",
  cameraFailed: "The camera did not start. Reload and try again.",
  cameraLost: "The camera stopped. Start it again.",
  decodeFailed: "Could not read that. Ask the patient to try again.",
  tooShort: "Too short. Ask the patient to repeat it slowly.",
  warmingUp: "Starting up. The first result can take half a minute.",
  offline: "No connection. Reading needs internet.",
  justNow: "now",
  minutesAgo: (m: number) => `${m} min ago`,
};

const es: typeof en = {
  appName: "Sotto",
  startCamera: "Iniciar cámara",
  cameraHint: "Apunte la cámara a la cara del paciente.",
  holdToRead: "Mantenga para leer",
  modeCamera: "Cámara",
  modeBoard: "Tablero",
  back: "Atrás",
  suggested: "Sugerencias",
  typeHere: "Escribir",
  say: "Decirlo",
  flipCamera: "Cambiar cámara",
  stateSearching: "Buscando la cara",
  stateReady: "Listo",
  stateReading: "Leyendo",
  stateDecoding: "Pensando",
  uncertain: "No es seguro. Confirme con el paciente.",
  emptyTranscript: "Mantenga el botón mientras el paciente habla.",
  speak: "Escuchar",
  clear: "Borrar conversación",
  theme: "Tema",
  themeAuto: "Automático",
  themeLight: "Claro",
  themeDark: "Oscuro",
  about: "Acerca de",
  ok: "Aceptar",
  close: "Cerrar",
  phrases: "Frases",
  phrasesHint: "Toque para decirla en voz alta. Estas se leen mejor.",
  categoryLabels: {
    pain: "Dolor",
    breathing: "Respiración",
    suction: "Aspiración",
    comfort: "Comodidad",
    needs: "Necesidades",
    people: "Personas",
    feelings: "Ánimo",
    questions: "Preguntas",
    "yes-no": "Sí o no",
    other: "Más",
  },
  aboutWhat: "Lee los labios del paciente y muestra las palabras aquí.",
  aboutPrivacy: "Solo el área de la boca sale del teléfono, nunca la cara.",
  demo: "Demo",
  demoBanner:
    "Modo demo. Sin lectura de labios en vivo hasta configurar la inferencia.",
  aboutDemo:
    "Demo: la cámara y el seguimiento de la boca son reales, las lecturas vienen de un guion fijo. Configure INFERENCE_URL para decodificar video en vivo.",
  patientLang: "Idioma del paciente",
  langEnFull: "El paciente habla inglés",
  langEsFull: "El paciente habla español",
  cameraDenied: "La cámara está desactivada. Permítala en Ajustes y recargue.",
  cameraFailed: "La cámara no se inició. Recargue e intente de nuevo.",
  cameraLost: "La cámara se detuvo. Iníciela de nuevo.",
  decodeFailed: "No se pudo leer. Pida al paciente que repita.",
  tooShort: "Muy corto. Pida al paciente que lo repita despacio.",
  warmingUp: "Iniciando. El primer resultado puede tardar medio minuto.",
  offline: "Sin conexión. La lectura necesita internet.",
  justNow: "ahora",
  minutesAgo: (m: number) => `hace ${m} min`,
};

export const strings: Record<Lang, typeof en> = { en, es };

export function detectUiLang(): Lang {
  if (typeof navigator === "undefined") return "en";
  const langs = navigator.languages ?? [navigator.language];
  for (const l of langs) {
    if (l?.toLowerCase().startsWith("es")) return "es";
    if (l?.toLowerCase().startsWith("en")) return "en";
  }
  return "en";
}
