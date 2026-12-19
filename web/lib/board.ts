import type { Lang } from "@/lib/i18n";

/* The patient board: a digitized bedside communication chart
   (EZ-Board style) used when lip reading is not enough. Two taps
   reach any sentence; pain takes three (level, then place).
   Every option carries a pictogram: sick patients scan pictures
   faster than words, which is why paper boards are picture-first
   too. Every string is the full sentence the patient means, in
   natural first-person patient speech, both languages. */

export interface BoardItem {
  en: string;
  es: string;
  icon: string;
}

export interface BodyPlace {
  en: string;
  es: string;
  /* Highlight position on the 32x40 body silhouette, or "all". */
  spot: { x: number; y: number } | "all";
}

export interface BoardCategory {
  id: string;
  label: BoardItem;
  items: BoardItem[];
}

export const QUICK: BoardItem[] = [
  { en: "Yes", es: "Sí", icon: "👍" },
  { en: "No", es: "No", icon: "👎" },
];

export const PAIN_LABEL: BoardItem = { en: "Pain", es: "Dolor", icon: "🤕" };
export const PAIN_PROMPT = {
  en: "How strong is the pain?",
  es: "¿Qué tan fuerte es el dolor?",
};
export const PAIN_WHERE = {
  en: "Where is it?",
  es: "¿Dónde le duele?",
};

/* Wong-Baker style face for each 0-10 level. */
export function painFace(level: number): string {
  if (level <= 0) return "😊";
  if (level <= 2) return "🙂";
  if (level <= 4) return "😐";
  if (level <= 6) return "🙁";
  if (level <= 8) return "😣";
  return "😫";
}

export const PAIN_PLACES: BodyPlace[] = [
  { en: "in my head", es: "en la cabeza", spot: { x: 16, y: 5 } },
  { en: "in my throat", es: "en la garganta", spot: { x: 16, y: 11 } },
  { en: "in my chest", es: "en el pecho", spot: { x: 16, y: 16 } },
  { en: "in my stomach", es: "en el estómago", spot: { x: 16, y: 22 } },
  { en: "in my back", es: "en la espalda", spot: { x: 22, y: 18 } },
  { en: "in my arms", es: "en los brazos", spot: { x: 7, y: 15 } },
  { en: "in my legs", es: "en las piernas", spot: { x: 13, y: 31 } },
  { en: "all over", es: "en todo el cuerpo", spot: "all" },
];

export function painSentence(
  level: number,
  place: BodyPlace,
  lang: Lang,
): string {
  return lang === "es"
    ? `Mi dolor es ${level} de 10, ${place.es}.`
    : `My pain is ${level} out of 10, ${place.en}.`;
}

export const TYPE_LABEL: BoardItem = { en: "Type", es: "Escribir", icon: "⌨️" };

export const CATEGORIES: BoardCategory[] = [
  {
    id: "feel",
    label: { en: "How I feel", es: "Cómo me siento", icon: "🙂" },
    items: [
      { en: "I am cold", es: "Tengo frío", icon: "🥶" },
      { en: "I am hot", es: "Tengo calor", icon: "🥵" },
      { en: "I am tired", es: "Estoy cansado", icon: "🥱" },
      { en: "I am scared", es: "Tengo miedo", icon: "😨" },
      { en: "I am dizzy", es: "Estoy mareado", icon: "💫" },
      { en: "I feel sick", es: "Tengo náuseas", icon: "🤢" },
      { en: "I am short of breath", es: "Me falta el aire", icon: "😮‍💨" },
      { en: "I am anxious", es: "Estoy nervioso", icon: "😰" },
      { en: "I am comfortable", es: "Estoy cómodo", icon: "😌" },
      { en: "I am not comfortable", es: "Estoy incómodo", icon: "😣" },
    ],
  },
  {
    id: "want",
    label: { en: "I want...", es: "Quiero...", icon: "🙏" },
    items: [
      { en: "I want water", es: "Quiero agua", icon: "💧" },
      { en: "I want ice", es: "Quiero hielo", icon: "🧊" },
      { en: "I need suction", es: "Necesito que me aspiren", icon: "🌬️" },
      { en: "I want a blanket", es: "Quiero una cobija", icon: "🧣" },
      { en: "I want to sleep", es: "Quiero dormir", icon: "😴" },
      { en: "I want to sit up", es: "Quiero sentarme", icon: "🪑" },
      { en: "I want to lie down", es: "Quiero acostarme", icon: "🛌" },
      { en: "I need the bathroom", es: "Necesito ir al baño", icon: "🚻" },
      { en: "I need pain medicine", es: "Necesito algo para el dolor", icon: "💊" },
      { en: "I want quiet", es: "Quiero descansar en silencio", icon: "🤫" },
    ],
  },
  {
    id: "see",
    label: { en: "I want to see...", es: "Quiero ver a...", icon: "👀" },
    items: [
      { en: "I want to see my family", es: "Quiero ver a mi familia", icon: "👨‍👩‍👧" },
      { en: "I want to see my partner", es: "Quiero ver a mi pareja", icon: "❤️" },
      { en: "I want to see my children", es: "Quiero ver a mis hijos", icon: "🧒" },
      { en: "I want the doctor", es: "Quiero ver al doctor", icon: "🩺" },
      { en: "I want the nurse", es: "Llame a la enfermera", icon: "🧑‍⚕️" },
      { en: "I want the chaplain", es: "Quiero ver al capellán", icon: "🕊️" },
      { en: "No visitors right now", es: "No quiero visitas ahora", icon: "🚫" },
    ],
  },
  {
    id: "requests",
    label: { en: "Requests", es: "Peticiones", icon: "🛎️" },
    items: [
      { en: "Move me, please", es: "Muévame, por favor", icon: "🔄" },
      { en: "Clean my mouth", es: "Límpieme la boca", icon: "🪥" },
      { en: "Fix my pillow", es: "Acomode mi almohada", icon: "☁️" },
      { en: "Turn the lights off", es: "Apague la luz", icon: "🌙" },
      { en: "Turn the lights on", es: "Prenda la luz", icon: "💡" },
      { en: "Turn on the TV", es: "Prenda la tele", icon: "📺" },
      { en: "Call my family", es: "Llame a mi familia", icon: "📞" },
      { en: "What time is it?", es: "¿Qué hora es?", icon: "🕐" },
      { en: "When does the tube come out?", es: "¿Cuándo me quitan el tubo?", icon: "📅" },
    ],
  },
];
