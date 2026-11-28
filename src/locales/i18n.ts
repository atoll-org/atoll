import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import { LANGUAGE_STORAGE_KEY, resolveLanguage } from "../lib/language";
import en from "./en.json";
import zhCN from "./zh-CN.json";

// 首次加载即确定语言。切换语言走 localStorage + i18n.changeLanguage()，
// 不需要重启（PRD §6.5）。
const detected = resolveLanguage(
  navigator.language,
  localStorage.getItem(LANGUAGE_STORAGE_KEY),
);

void i18n.use(initReactI18next).init({
  resources: {
    "zh-CN": { translation: zhCN },
    en: { translation: en },
  },
  lng: detected,
  fallbackLng: "en",
  interpolation: { escapeValue: false },
  returnNull: false,
});

export default i18n;
