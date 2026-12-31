export type Lang = "en" | "hinglish" | "hi";

const HINGLISH = new Set([
  "hai",
  "h",
  "kya",
  "kaise",
  "kese",
  "karo",
  "kro",
  "mujhe",
  "batao",
  "aap",
  "tum",
  "nahi",
  "banao",
  "ko",
  "me",
  "mein",
  "shukriya",
  "namaste",
]);

export function language(text: string): Lang {
  if (/[\u0900-\u097f]/.test(text)) return "hi";
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  return words.some((w) => HINGLISH.has(w)) ? "hinglish" : "en";
}

const TALK: Array<[RegExp, Record<Lang, string>]> = [
  [
    /\b(hello|hi|hey|namaste)\b|नमस्ते|हेलो/,
    {
      en: "Hello! What would you like to build or learn?",
      hinglish: "Namaste! Aaj kya banana ya samajhna hai?",
      hi: "नमस्ते! आज क्या बनाना या समझना है?",
    },
  ],
  [
    /how are you|kaise ho\b|kese ho\b|कैसे हो/,
    {
      en: "I'm a program, running fine. How can I help?",
      hinglish: "Main ek program hoon, theek chal raha hoon. Kya madad karun?",
      hi: "मैं एक प्रोग्राम हूँ, ठीक चल रहा हूँ। क्या मदद करूँ?",
    },
  ],
  [
    /\b(thanks|thank you|shukriya|dhanyavad)\b|धन्यवाद|शुक्रिया/,
    {
      en: "You're welcome!",
      hinglish: "Koi baat nahi!",
      hi: "कोई बात nahi!",
    },
  ],
  [
    /what can you do|kya kar sakte|क्या कर सकते/,
    {
      en: "Android notes, app plans, animations and compile checks.",
      hinglish: "Android notes, app plan, animation aur compile check.",
      hi: "Android नोट्स, ऐप प्लान, एनिमेशन और कम्पाइल जाँच।",
    },
  ],
];

export const UNSURE: Record<Lang, string> = {
  en: "I didn't understand. Is it about an app, an animation, or an Android question?",
  hinglish: "Samajh nahi aaya. App banana hai, animation chahiye, ya Android ka sawal hai?",
  hi: "समझ नहीं आया। ऐप बनाना है, एनिमेशन चाहिए, या Android का सवाल है?",
};

export function run(text: string): string | null {
  const low = text.toLowerCase();
  for (const [pattern, answers] of TALK) {
    if (pattern.test(low)) {
      return answers[language(text)];
    }
  }
  return null;
}
