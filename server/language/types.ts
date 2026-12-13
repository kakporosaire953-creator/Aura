/**
 * Langues — types du registre.
 *
 * Trois dimensions restent **séparées** : la langue de l'interface, la langue
 * de la conversation, la langue de traitement interne. Les confondre revenait
 * à promettre une compétence linguistique parce qu'un code de langue existait.
 */

export type LangueId = 'fr' | 'en' | 'fon' | 'yoruba' | 'dendi' | 'bariba';

/**
 * Statut d'une langue dans le produit — jamais déduit d'un code ISO.
 *
 * - `production` : interface, conversation et traitements testés ;
 * - `experimental` : activable derrière un drapeau, résultats publiés et limites affichées ;
 * - `preparation` : présente au registre, **aucune** capacité promise ;
 * - `indisponible` : retirée, conservée pour ne pas réécrire l'histoire.
 */
export type StatutLangue = 'production' | 'experimental' | 'preparation' | 'indisponible';

/** État d'une tâche pour une langue donnée. */
export type EtatTache = 'non-evalue' | 'teste' | 'production';

export type TachesLangue = {
  comprehension: EtatTache;
  generation: EtatTache;
  traduction: EtatTache;
  asr: EtatTache;
  tts: EtatTache;
};

export type EvaluationLangue = {
  /** Nom du jeu ou du protocole, versionné. */
  jeu: string;
  date: string;
  /** Métrique principale, telle que définie par le protocole. */
  metrique: string;
  valeur: number;
  /** Nombre d'exemples réellement évalués. */
  exemples: number;
  /** Validation par des locuteurs compétents ? Jamais supposée. */
  revueHumaine: boolean;
};

export type Langue = {
  id: LangueId;
  nom: { fr: string; en: string };
  /** Nom dans la langue elle-même, si une graphie validée existe. */
  endonyme?: string;
  statut: StatutLangue;
  variantes: string[];
  script: string;
  taches: TachesLangue;
  evaluations: EvaluationLangue[];
  limitations: { fr: string; en: string }[];
};

/** Résultat d'une détection : une langue probable, jamais une certitude. */
export type DetectionLangue = {
  langue: LangueId;
  /** 0 → 1. En dessous de 0,55, la détection n'est pas fiable. */
  confiance: number;
  /** Vrai quand plusieurs langues restent plausibles. */
  incertain: boolean;
  alternatives: LangueId[];
  /** Étiquettes techniques, jamais un extrait du texte. */
  raisons: string[];
};
