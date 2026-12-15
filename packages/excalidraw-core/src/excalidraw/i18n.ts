// i18n-ignore-file — upstream locale self-names (日本語, 简体中文, etc.) are not EasyView UI strings.
import fallbackLangData from "./locales/en.json";
import zhCNLangData from "./locales/zh-CN.json";
import percentages from "./locales/percentages.json";
import { useAtomValue, editorJotaiStore, atom } from "./editor-jotai";
import type { NestedKeyOf } from "./utility-types";

const COMPLETION_THRESHOLD = 85;

export interface Language {
  code: string;
  label: string;
  rtl?: boolean;
}

export type TranslationKeys = NestedKeyOf<typeof fallbackLangData>;

export const defaultLang = { code: "en", label: "English" };

export const languages: Language[] = [
  defaultLang,
  ...[
    { code: "ar-SA", label: "العربية", rtl: true },
    { code: "bg-BG", label: "Български" },
    { code: "ca-ES", label: "Català" },
    { code: "cs-CZ", label: "Česky" },
    { code: "de-DE", label: "Deutsch" },
    { code: "el-GR", label: "Ελληνικά" },
    { code: "es-ES", label: "Español" },
    { code: "eu-ES", label: "Euskara" },
    { code: "fa-IR", label: "فارسی", rtl: true },
    { code: "fi-FI", label: "Suomi" },
    { code: "fr-FR", label: "Français" },
    { code: "gl-ES", label: "Galego" },
    { code: "he-IL", label: "עברית", rtl: true },
    { code: "hi-IN", label: "हिन्दी" },
    { code: "hu-HU", label: "Magyar" },
    { code: "id-ID", label: "Bahasa Indonesia" },
    { code: "it-IT", label: "Italiano" },
    { code: "ja-JP", label: "日本語" },
    { code: "kab-KAB", label: "Taqbaylit" },
    { code: "kk-KZ", label: "Қазақ тілі" },
    { code: "ko-KR", label: "한국어" },
    { code: "ku-TR", label: "Kurdî" },
    { code: "lt-LT", label: "Lietuvių" },
    { code: "lv-LV", label: "Latviešu" },
    { code: "my-MM", label: "Burmese" },
    { code: "nb-NO", label: "Norsk bokmål" },
    { code: "nl-NL", label: "Nederlands" },
    { code: "nn-NO", label: "Norsk nynorsk" },
    { code: "oc-FR", label: "Occitan" },
    { code: "pa-IN", label: "ਪੰਜਾਬੀ" },
    { code: "pl-PL", label: "Polski" },
    { code: "pt-BR", label: "Português Brasileiro" },
    { code: "pt-PT", label: "Português" },
    { code: "ro-RO", label: "Română" },
    { code: "ru-RU", label: "Русский" },
    { code: "sk-SK", label: "Slovenčina" },
    { code: "sv-SE", label: "Svenska" },
    { code: "sl-SI", label: "Slovenščina" },
    { code: "tr-TR", label: "Türkçe" },
    { code: "uk-UA", label: "Українська" },
    { code: "zh-CN", label: "简体中文" },
    { code: "zh-TW", label: "繁體中文" },
    { code: "vi-VN", label: "Tiếng Việt" },
    { code: "mr-IN", label: "मराठी" },
  ]
    .filter(
      (lang) =>
        (percentages as Record<string, number>)[lang.code] >=
        COMPLETION_THRESHOLD,
    )
    .sort((left, right) => (left.label > right.label ? 1 : -1)),
];

const TEST_LANG_CODE = "__test__";
if (import.meta.env.DEV) {
  languages.unshift(
    { code: TEST_LANG_CODE, label: "test language" },
    {
      code: `${TEST_LANG_CODE}.rtl`,
      label: "\u{202a}test language (rtl)\u{202c}",
      rtl: true,
    },
  );
}

let currentLang: Language = defaultLang;
let currentLangData = {};

// Static locale map so esbuild can resolve and chunk each locale.
// `en` is the fallback (already imported above); `zh-CN` is inlined as the
// primary non-English locale for this product. All others are lazy chunks.
/** Locales differ in completeness; loaders are untyped so incomplete packs still resolve. */
type LocaleLoader = () => Promise<unknown>;

const LOCALE_LOADERS: Record<string, LocaleLoader> = {
  en: () => Promise.resolve(fallbackLangData),
  "zh-CN": () => Promise.resolve(zhCNLangData),
  "ar-SA": () => import("./locales/ar-SA.json"),
  "az-AZ": () => import("./locales/az-AZ.json"),
  "bg-BG": () => import("./locales/bg-BG.json"),
  "bn-BD": () => import("./locales/bn-BD.json"),
  "ca-ES": () => import("./locales/ca-ES.json"),
  "cs-CZ": () => import("./locales/cs-CZ.json"),
  "da-DK": () => import("./locales/da-DK.json"),
  "de-DE": () => import("./locales/de-DE.json"),
  "el-GR": () => import("./locales/el-GR.json"),
  "es-ES": () => import("./locales/es-ES.json"),
  "eu-ES": () => import("./locales/eu-ES.json"),
  "fa-IR": () => import("./locales/fa-IR.json"),
  "fi-FI": () => import("./locales/fi-FI.json"),
  "fr-FR": () => import("./locales/fr-FR.json"),
  "gl-ES": () => import("./locales/gl-ES.json"),
  "he-IL": () => import("./locales/he-IL.json"),
  "hi-IN": () => import("./locales/hi-IN.json"),
  "hu-HU": () => import("./locales/hu-HU.json"),
  "id-ID": () => import("./locales/id-ID.json"),
  "it-IT": () => import("./locales/it-IT.json"),
  "ja-JP": () => import("./locales/ja-JP.json"),
  "kaa": () => import("./locales/kaa.json"),
  "kab-KAB": () => import("./locales/kab-KAB.json"),
  "kk-KZ": () => import("./locales/kk-KZ.json"),
  "km-KH": () => import("./locales/km-KH.json"),
  "ko-KR": () => import("./locales/ko-KR.json"),
  "ku-TR": () => import("./locales/ku-TR.json"),
  "lt-LT": () => import("./locales/lt-LT.json"),
  "lv-LV": () => import("./locales/lv-LV.json"),
  "mr-IN": () => import("./locales/mr-IN.json"),
  "my-MM": () => import("./locales/my-MM.json"),
  "nb-NO": () => import("./locales/nb-NO.json"),
  "nl-NL": () => import("./locales/nl-NL.json"),
  "nn-NO": () => import("./locales/nn-NO.json"),
  "oc-FR": () => import("./locales/oc-FR.json"),
  "pa-IN": () => import("./locales/pa-IN.json"),
  "pl-PL": () => import("./locales/pl-PL.json"),
  "pt-BR": () => import("./locales/pt-BR.json"),
  "pt-PT": () => import("./locales/pt-PT.json"),
  "ro-RO": () => import("./locales/ro-RO.json"),
  "ru-RU": () => import("./locales/ru-RU.json"),
  "si-LK": () => import("./locales/si-LK.json"),
  "sk-SK": () => import("./locales/sk-SK.json"),
  "sl-SI": () => import("./locales/sl-SI.json"),
  "sv-SE": () => import("./locales/sv-SE.json"),
  "ta-IN": () => import("./locales/ta-IN.json"),
  "th-TH": () => import("./locales/th-TH.json"),
  "tr-TR": () => import("./locales/tr-TR.json"),
  "uk-UA": () => import("./locales/uk-UA.json"),
  "vi-VN": () => import("./locales/vi-VN.json"),
  "zh-HK": () => import("./locales/zh-HK.json"),
  "zh-TW": () => import("./locales/zh-TW.json"),
};

export const setLanguage = async (lang: Language) => {
  currentLang = lang;
  // Intentionally do NOT mutate document.documentElement.dir/lang —
  // the host owns the page-level html attributes. Excalidraw's own
  // langCode prop handles in-editor RTL/LTR.

  if (lang.code.startsWith(TEST_LANG_CODE)) {
    currentLangData = {};
  } else {
    try {
      const loader = LOCALE_LOADERS[currentLang.code];
      if (!loader) {
        throw new Error(`No locale loader for ${currentLang.code}`);
      }
      const mod = await loader();
      currentLangData = ((mod as { default?: unknown }).default ?? mod) as Record<string, unknown>;
    } catch (error: any) {
      console.error(`Failed to load language ${lang.code}:`, error.message);
      currentLangData = fallbackLangData;
    }
  }

  editorJotaiStore.set(editorLangCodeAtom, lang.code);
};

export const getLanguage = () => currentLang;

const findPartsForData = (data: any, parts: string[]) => {
  for (let index = 0; index < parts.length; ++index) {
    const part = parts[index];
    if (data[part] === undefined) {
      return undefined;
    }
    data = data[part];
  }
  if (typeof data !== "string") {
    return undefined;
  }
  return data;
};

export const t = (
  path: NestedKeyOf<typeof fallbackLangData>,
  replacement?: { [key: string]: string | number } | null,
  fallback?: string,
) => {
  if (currentLang.code.startsWith(TEST_LANG_CODE)) {
    const name = replacement
      ? `${path}(${JSON.stringify(replacement).slice(1, -1)})`
      : path;
    return `\u{202a}[[${name}]]\u{202c}`;
  }

  const parts = path.split(".");
  let translation =
    findPartsForData(currentLangData, parts) ||
    findPartsForData(fallbackLangData, parts) ||
    fallback;
  if (translation === undefined) {
    const errorMessage = `Can't find translation for ${path}`;
    // in production, don't blow up the app on a missing translation key
    if (import.meta.env.PROD) {
      console.warn(errorMessage);
      return "";
    }
    throw new Error(errorMessage);
  }

  if (replacement) {
    for (const key in replacement) {
      translation = translation.replace(`{{${key}}}`, String(replacement[key]));
    }
  }
  return translation;
};

/** @private atom used solely to rerender components using `useI18n` hook */
const editorLangCodeAtom = atom(defaultLang.code);

// Should be used in components that fall under these cases:
// - component is rendered as an <Excalidraw> child
// - component is rendered internally by <Excalidraw>, but the component
//   is memoized w/o being updated on `langCode`, `AppState`, or `UIAppState`
export const useI18n = () => {
  const langCode = useAtomValue(editorLangCodeAtom);
  return { t, langCode };
};
