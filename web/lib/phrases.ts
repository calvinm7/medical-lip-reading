/* Bilingual phrase bank for tracheostomy patients.

   Grounded in: the 40-phrase SRAVI list recovered from its ICU
   feasibility study (Twose et al., Critical Care 2023, suppl.
   Fig. S1), TrachTools' bilingual design, and symptom-prevalence
   research on ventilated patients (thirst 64-71%, pain 36%,
   dyspnea 36%).

   Used to ground LLM cleanup of raw lip-reading output and to
   offer near-match suggestions when a decode is uncertain.

   Spanish adjectives are masculine here; a patient profile can
   swap feminine forms later (incómoda, cansada, nerviosa, sola). */

export type PhraseCategory =
  | "pain"
  | "breathing"
  | "suction"
  | "comfort"
  | "needs"
  | "people"
  | "feelings"
  | "questions"
  | "yes-no"
  | "other";

export interface Phrase {
  en: string;
  es: string;
  category: PhraseCategory;
  /* 1 critical and frequent, 2 common, 3 nice to have */
  priority: 1 | 2 | 3;
}

export const PHRASES: Phrase[] = [
  { en: "I'm in pain", es: "Tengo dolor", category: "pain", priority: 1 },
  { en: "It hurts here", es: "Me duele aquí", category: "pain", priority: 1 },
  { en: "I need pain medicine", es: "Necesito algo para el dolor", category: "pain", priority: 1 },
  { en: "My head hurts", es: "Me duele la cabeza", category: "pain", priority: 2 },
  { en: "My throat hurts", es: "Me duele la garganta", category: "pain", priority: 2 },

  { en: "I can't breathe", es: "No puedo respirar", category: "breathing", priority: 1 },
  { en: "I'm short of breath", es: "Me falta el aire", category: "breathing", priority: 1 },
  { en: "I'm choking", es: "Me ahogo", category: "breathing", priority: 1 },
  { en: "I need oxygen", es: "Necesito oxígeno", category: "breathing", priority: 2 },

  { en: "I need suction", es: "Necesito que me aspiren", category: "suction", priority: 1 },
  { en: "I need to cough", es: "Necesito toser", category: "suction", priority: 1 },
  { en: "I have phlegm", es: "Tengo flemas", category: "suction", priority: 2 },

  { en: "I'm cold", es: "Tengo frío", category: "comfort", priority: 1 },
  { en: "I'm hot", es: "Tengo calor", category: "comfort", priority: 1 },
  { en: "I'm not comfortable", es: "Estoy incómodo", category: "comfort", priority: 1 },
  { en: "Move me", es: "Muévame", category: "comfort", priority: 1 },
  { en: "I want to sit up", es: "Quiero sentarme", category: "comfort", priority: 2 },
  { en: "I'm tired", es: "Estoy cansado", category: "comfort", priority: 2 },
  { en: "I can't sleep", es: "No puedo dormir", category: "comfort", priority: 2 },
  { en: "I want to sleep", es: "Quiero dormir", category: "comfort", priority: 2 },
  { en: "I feel sick", es: "Tengo náuseas", category: "comfort", priority: 2 },
  { en: "I itch", es: "Tengo comezón", category: "comfort", priority: 3 },
  { en: "It's too bright", es: "Hay mucha luz", category: "comfort", priority: 3 },
  { en: "It's too noisy", es: "Hay mucho ruido", category: "comfort", priority: 3 },

  { en: "I'm thirsty", es: "Tengo sed", category: "needs", priority: 1 },
  { en: "My mouth is dry", es: "Tengo la boca seca", category: "needs", priority: 1 },
  { en: "I want water", es: "Quiero agua", category: "needs", priority: 1 },
  { en: "I need the bathroom", es: "Necesito ir al baño", category: "needs", priority: 1 },
  { en: "I want ice", es: "Quiero hielo", category: "needs", priority: 2 },
  { en: "I'm hungry", es: "Tengo hambre", category: "needs", priority: 2 },
  { en: "Clean my mouth", es: "Límpieme la boca", category: "needs", priority: 2 },
  { en: "I want to write", es: "Quiero escribir", category: "needs", priority: 2 },
  { en: "My glasses", es: "Mis lentes", category: "needs", priority: 3 },

  { en: "Call my family", es: "Llame a mi familia", category: "people", priority: 1 },
  { en: "Where is my family?", es: "¿Dónde está mi familia?", category: "people", priority: 1 },
  { en: "I want the doctor", es: "Quiero ver al doctor", category: "people", priority: 1 },
  { en: "I want the nurse", es: "Llame a la enfermera", category: "people", priority: 2 },
  { en: "Have you talked to my family?", es: "¿Hablaron con mi familia?", category: "people", priority: 2 },
  { en: "I want to be alone", es: "Quiero estar solo", category: "people", priority: 3 },

  { en: "I'm scared", es: "Tengo miedo", category: "feelings", priority: 1 },
  { en: "I'm doing OK", es: "Estoy bien", category: "feelings", priority: 1 },
  { en: "I feel anxious", es: "Estoy nervioso", category: "feelings", priority: 2 },
  { en: "I feel sad", es: "Estoy triste", category: "feelings", priority: 2 },
  { en: "I feel better", es: "Me siento mejor", category: "feelings", priority: 2 },

  { en: "Where am I?", es: "¿Dónde estoy?", category: "questions", priority: 1 },
  { en: "What's happening to me?", es: "¿Qué me está pasando?", category: "questions", priority: 1 },
  { en: "When can I go home?", es: "¿Cuándo me voy a casa?", category: "questions", priority: 1 },
  { en: "When does the tube come out?", es: "¿Cuándo me quitan el tubo?", category: "questions", priority: 2 },
  { en: "Why can't I speak?", es: "¿Por qué no puedo hablar?", category: "questions", priority: 2 },
  { en: "What time is it?", es: "¿Qué hora es?", category: "questions", priority: 2 },
  { en: "What day is it?", es: "¿Qué día es hoy?", category: "questions", priority: 2 },

  { en: "Yes", es: "Sí", category: "yes-no", priority: 1 },
  { en: "No", es: "No", category: "yes-no", priority: 1 },
  { en: "I don't know", es: "No sé", category: "yes-no", priority: 2 },

  { en: "Help", es: "Ayuda", category: "other", priority: 1 },
  { en: "Stop", es: "Pare", category: "other", priority: 1 },
  { en: "Wait", es: "Espere", category: "other", priority: 1 },
  { en: "I don't want that", es: "No quiero eso", category: "other", priority: 1 },
  { en: "Please", es: "Por favor", category: "other", priority: 1 },
  { en: "Thank you", es: "Gracias", category: "other", priority: 2 },
];
