/**
 * Types de la couche « intelligence » d'AURA.
 *
 * Cette couche est **distincte** des tâches fournisseur (`TacheAi`) : une
 * intention décrit ce que la personne veut faire ; une tâche décrit ce qu'un
 * moteur doit produire. Les confondre revenait à confondre un besoin et une
 * implémentation — et à router « écris un rapport » vers du code parce que le
 * mode était le seul signal.
 */

/** Ce que la personne cherche à faire. Taxonomie stable, indépendante des fournisseurs. */
export type IntentionAura =
  | 'conversation'
  | 'explication'
  | 'code'
  | 'recherche_actuelle'
  | 'analyse_visuelle'
  | 'traduction'
  | 'creation'
  | 'planification'
  | 'ambigu';

/** Style de réponse d'AURA — la personnalité, pas la longueur. */
export type StyleAura = 'professionnel' | 'pedagogique' | 'naturel' | 'creatif';

/** Choix utilisateur : un style explicite, ou `auto` (détection). */
export type ChoixStyle = StyleAura | 'auto';

/** Capacité réellement nécessaire pour traiter la demande. */
export type CapaciteRequise = 'texte' | 'vision' | 'sources' | 'structure';

/** D'où vient le style appliqué — traçable, jamais deviné à l'affichage. */
export type SourceStyle = 'utilisateur' | 'preference' | 'auto';

export type Detection = {
  intention: IntentionAura;
  /** 0 → 1. En dessous de 0,55, l'interface peut proposer un changement. */
  confiance: number;
  sousIntentions: IntentionAura[];
  capacites: CapaciteRequise[];
  /** Vrai quand la demande est trop vague pour agir sans le dire. */
  clarification: boolean;
  styleSuggere: StyleAura;
  /**
   * Raisons **techniques** (`motif:actualite`, `mode:code`…) : jamais le
   * texte de la personne, jamais un extrait de message.
   */
  raisons: string[];
};

export type StyleResolu = {
  style: StyleAura;
  source: SourceStyle;
};
