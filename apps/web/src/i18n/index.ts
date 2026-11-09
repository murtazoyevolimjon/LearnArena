import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en.json';
import uz from './uz.json';

// Standart til: o'zbekcha. Ingliz tili tayyor, keyinroq til almashtirgich qo'shiladi.
void i18n.use(initReactI18next).init({
  resources: { uz: { translation: uz }, en: { translation: en } },
  lng: 'uz',
  fallbackLng: 'uz',
  interpolation: { escapeValue: false }, // React o'zi escape qiladi
});

export default i18n;
