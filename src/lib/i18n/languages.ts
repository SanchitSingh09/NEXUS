export type TextDirection = "ltr" | "rtl";

export type SupportedChallengeLanguage = {
  code: string;
  name: string;
  nativeName: string;
  script: string;
  dir: TextDirection;
  capabilities: {
    recognition: boolean;
    translation: boolean;
    semanticAnalysis: boolean;
  };
};

export const PRIORITY_CHALLENGE_LANGUAGES: readonly SupportedChallengeLanguage[] = [
  {
    code: "en",
    name: "English",
    nativeName: "English",
    script: "Latin",
    dir: "ltr",
    capabilities: { recognition: true, translation: true, semanticAnalysis: true },
  },
  {
    code: "hi",
    name: "Hindi",
    nativeName: "हिन्दी",
    script: "Devanagari",
    dir: "ltr",
    capabilities: { recognition: true, translation: true, semanticAnalysis: true },
  },
  {
    code: "pa",
    name: "Punjabi",
    nativeName: "ਪੰਜਾਬੀ",
    script: "Gurmukhi",
    dir: "ltr",
    capabilities: { recognition: true, translation: true, semanticAnalysis: true },
  },
  {
    code: "bn",
    name: "Bengali",
    nativeName: "বাংলা",
    script: "Bengali",
    dir: "ltr",
    capabilities: { recognition: true, translation: true, semanticAnalysis: true },
  },
  {
    code: "ta",
    name: "Tamil",
    nativeName: "தமிழ்",
    script: "Tamil",
    dir: "ltr",
    capabilities: { recognition: true, translation: true, semanticAnalysis: true },
  },
  {
    code: "te",
    name: "Telugu",
    nativeName: "తెలుగు",
    script: "Telugu",
    dir: "ltr",
    capabilities: { recognition: true, translation: true, semanticAnalysis: true },
  },
  {
    code: "mr",
    name: "Marathi",
    nativeName: "मराठी",
    script: "Devanagari",
    dir: "ltr",
    capabilities: { recognition: true, translation: true, semanticAnalysis: true },
  },
  {
    code: "gu",
    name: "Gujarati",
    nativeName: "ગુજરાતી",
    script: "Gujarati",
    dir: "ltr",
    capabilities: { recognition: true, translation: true, semanticAnalysis: true },
  },
  {
    code: "ur",
    name: "Urdu",
    nativeName: "اردو",
    script: "Arabic",
    dir: "rtl",
    capabilities: { recognition: true, translation: true, semanticAnalysis: true },
  },
  {
    code: "kn",
    name: "Kannada",
    nativeName: "ಕನ್ನಡ",
    script: "Kannada",
    dir: "ltr",
    capabilities: { recognition: true, translation: true, semanticAnalysis: true },
  },
  {
    code: "ml",
    name: "Malayalam",
    nativeName: "മലയാളം",
    script: "Malayalam",
    dir: "ltr",
    capabilities: { recognition: true, translation: true, semanticAnalysis: true },
  },
  {
    code: "or",
    name: "Odia",
    nativeName: "ଓଡ଼ିଆ",
    script: "Odia",
    dir: "ltr",
    capabilities: { recognition: true, translation: true, semanticAnalysis: true },
  },
  {
    code: "as",
    name: "Assamese",
    nativeName: "অসমীয়া",
    script: "Bengali-Assamese",
    dir: "ltr",
    capabilities: { recognition: true, translation: true, semanticAnalysis: true },
  },
];

const RTL_LANG_CODES = new Set(["ur", "ar", "fa", "he", "ps", "sd", "ks"]);

export function getLanguageDirection(code?: string | null, text?: string): TextDirection {
  if (code && RTL_LANG_CODES.has(code.toLowerCase().split("-")[0])) {
    return "rtl";
  }
  if (text && /[\u0600-\u06FF\u0750-\u077F\u0590-\u05FF]/.test(text)) {
    return "rtl";
  }
  return "ltr";
}

export function getLanguageMeta(code: string): SupportedChallengeLanguage | undefined {
  const norm = code.toLowerCase().split("-")[0];
  return PRIORITY_CHALLENGE_LANGUAGES.find((l) => l.code === norm);
}
