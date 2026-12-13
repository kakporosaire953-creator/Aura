import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { CONTENT, Lang, Theme, Content } from './dictionaries';

const CLE_LANG = 'aura_lang';
const CLE_THEME = 'aura_theme';

interface Prefs {
  lang: Lang;
  setLang: (l: Lang) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  toggleTheme: () => void;
  t: Content;
}

const PrefsContext = createContext<Prefs | null>(null);

/**
 * Langue préférée du navigateur — sans jamais deviner au-delà de fr/en.
 *
 * Un visiteur international dont le navigateur parle anglais ne doit pas
 * arriver sur une interface française. On ne « devine » pas plus loin : une
 * langue inconnue retombe sur le français, la langue de référence du produit.
 */
export function langueNavigateur(langues?: readonly string[]): Lang {
  const liste = langues && langues.length > 0 ? langues : [];
  for (const brute of liste) {
    const base = String(brute).toLowerCase().split('-')[0];
    if (base === 'en') return 'en';
    if (base === 'fr') return 'fr';
  }
  return 'fr';
}

/**
 * Ordre de décision, du plus explicite au plus implicite :
 *   1. `?lang=en` — un lien partagé dit ce qu'il veut, et devient le choix ;
 *   2. le choix mémorisé sur cet appareil ;
 *   3. la langue du navigateur ;
 *   4. le français.
 */
export function langueInitiale(entree: {
  recherche?: string;
  memorisee?: string | null;
  navigateur?: readonly string[];
}): Lang {
  const demandee = new URLSearchParams(entree.recherche ?? '').get('lang');
  if (demandee === 'fr' || demandee === 'en') return demandee;
  if (entree.memorisee === 'fr' || entree.memorisee === 'en') return entree.memorisee;
  return langueNavigateur(entree.navigateur);
}

function lireLang(): Lang {
  let recherche = '';
  let memorisee: string | null = null;
  try {
    recherche = window.location.search ?? '';
  } catch {
    /* ignoré */
  }
  try {
    memorisee = localStorage.getItem(CLE_LANG);
  } catch {
    /* ignoré */
  }
  let navigateur: string[] = [];
  try {
    // `window.navigator` d'abord : c'est le navigateur réel du document (et
    // celui que simulent les tests), pas un global de runtime.
    const nav = window.navigator ?? navigator;
    navigateur = nav.languages && nav.languages.length > 0 ? [...nav.languages] : [nav.language];
  } catch {
    /* ignoré */
  }

  const langue = langueInitiale({ recherche, memorisee, navigateur });

  // Un lien `?lang=` est une intention explicite : il devient le choix.
  if (new URLSearchParams(recherche).get('lang') === langue) {
    try {
      localStorage.setItem(CLE_LANG, langue);
    } catch {
      /* ignoré */
    }
  }
  return langue;
}

/** Textes de référence pour les moteurs et les aperçus de lien. */
export const DESCRIPTIONS: Record<Lang, string> = {
  fr: "AURA réunit conversation, recherche sourcée, création et exécution dans un seul fil de pensée. De l'idée au résultat.",
  en: 'AURA brings conversation, sourced research, document creation and task execution into one thread of thought. From idea to result.',
};

function lireTheme(): Theme {
  try {
    const v = localStorage.getItem(CLE_THEME);
    if (v === 'dark' || v === 'light') return v;
  } catch {
    /* stockage indisponible */
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export const PrefsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Lang>(lireLang);
  const [theme, setThemeState] = useState<Theme>(lireTheme);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = CONTENT[lang].title;
    // Aperçus de lien et moteurs : sans cela, un partage en anglais
    // s'afficherait avec un titre et une description français.
    const poser = (selecteur: string, valeur: string) => {
      const el = document.querySelector(selecteur);
      if (el) el.setAttribute('content', valeur);
    };
    poser('meta[name="description"]', DESCRIPTIONS[lang]);
    poser('meta[property="og:title"]', CONTENT[lang].title);
    poser('meta[property="og:description"]', DESCRIPTIONS[lang]);
    poser('meta[property="og:locale"]', lang === 'fr' ? 'fr_FR' : 'en_GB');
  }, [lang]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Suit le système tant qu'aucun choix explicite n'a été fait
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystem = (e: MediaQueryListEvent) => {
      let choix: string | null = null;
      try {
        choix = localStorage.getItem(CLE_THEME);
      } catch {
        /* ignoré */
      }
      if (!choix) setThemeState(e.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', onSystem);
    return () => mq.removeEventListener('change', onSystem);
  }, []);

  const value = useMemo<Prefs>(
    () => ({
      lang,
      setLang: (l) => {
        setLangState(l);
        try {
          localStorage.setItem(CLE_LANG, l);
        } catch {
          /* ignoré */
        }
      },
      theme,
      setTheme: (th) => {
        setThemeState(th);
        try {
          localStorage.setItem(CLE_THEME, th);
        } catch {
          /* ignoré */
        }
      },
      toggleTheme: () => {
        setThemeState((prev) => {
          const suivant: Theme = prev === 'dark' ? 'light' : 'dark';
          try {
            localStorage.setItem(CLE_THEME, suivant);
          } catch {
            /* ignoré */
          }
          return suivant;
        });
      },
      t: CONTENT[lang],
    }),
    [lang, theme],
  );

  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
};

export function usePrefs(): Prefs {
  const ctx = useContext(PrefsContext);
  if (!ctx) throw new Error('usePrefs doit être utilisé dans PrefsProvider');
  return ctx;
}

/** Raccourci : le contenu traduit de la page. */
export function useT(): Content {
  return usePrefs().t;
}
