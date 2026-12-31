const HINDI: Record<string, string> = {
  "एंड्रॉइड": "android",
  "ऐप": "app",
  "एप": "app",
  "बनाओ": "banao",
  "बना": "bana",
  "बनाना": "banana",
  "बनाके": "banake",
  "बनादो": "banado",
  "क्रिएट": "create",
  "करो": "karo",
  "लिखो": "likho",
  "कोड": "code",
  "फाइल्स": "files",
  "फाइल": "file",
  "चाहिए": "chahiye",
  "दो": "do",
  "में": "mein",
  "से": "se",
  "के": "ke",
  "साथ": "sath",
  "कोटलिन": "kotlin",
  "जावा": "java",
  "एक्सएमएल": "xml",
  "रस्ट": "rust",
  "जेटपैक": "jetpack",
  "कंपोज़": "compose",
  "कंपोज": "compose",
  "कैसे": "kaise",
  "क्या": "kya",
  "बताओ": "batao",
  "समझाओ": "samjhao",
  "संरचना": "structure",
  "डेटाबेस": "database",
  "नोट्स": "notes",
  "टूडू": "todo",
  "कैलकुलेटर": "calculator",
  "चैट": "chat",
  "म्यूजिक": "music",
  "प्लेयर": "player",
  "कैमरा": "camera",
  "स्कैनर": "scanner",
  "वेदर": "weather",
  "लॉगिन": "login",
  "क्विज": "quiz",
  "एक्सपेंस": "expense",
  "ट्रैकर": "tracker",
  "स्टॉपवॉच": "stopwatch",
  "टाइमर": "timer",
  "सर्च": "search",
  "डार्क": "dark",
  "मोड": "mode",
  "थीम": "theme",
  "एनिमेशन": "animation",
  "घुमाओ": "ghumao",
  "बटन": "button",
  "अनुमति": "permission",
  "वीडियो": "video",
};

export function normalize(text: string): string {
  let out = text;
  for (const [hindi, latin] of Object.entries(HINDI)) {
    out = out.replaceAll(hindi, ` ${latin} `);
  }
  return out.trim().split(/\s+/).filter(Boolean).join(" ");
}

export function isFollowUp(text: string): boolean {
  return /^(aur|or|and|more|isko|isme|iske|is app|iss app)\b|aur batao|more detail|और/i.test(text);
}
