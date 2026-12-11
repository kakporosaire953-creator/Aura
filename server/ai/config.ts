/**
 * Configuration du système IA multi-fournisseurs.
 *
 * Toutes les lectures d'environnement sont centralisées ici. Les valeurs
 * sont lues à chaque appel (jamais mises en module) pour permettre les
 * tests et les rechargements de configuration.
 *
 * Noms canoniques (mission) + alias historiques conservés pour la
 * migration progressive (environnements existants, Vercel) :
 *   AURA_GEMINI_API_KEY → GEMINI_API_KEY
 *   AURA_MODELE         → GEMINI_MODEL
 *   AURA_MODELE_URL     → GEMINI_API_BASE
 *   AURA_AI_PROVIDER    → AI_DEFAULT_PROVIDER
 *   AURA_MODELE_RECHERCHE → GEMINI_SEARCH_MODEL
 */

export type IdFournisseur = 'gemini' | 'groq' | 'openrouter' | 'mock';

export type ConfigFournisseur = {
  id: IdFournisseur;
  /** Clé API (vide si non configuré) — jamais journalisée ni exposée. */
  cle: string;
  base: string;
  modele: string;
};

function env(primaire: string, alias?: string): string {
  return (process.env[primaire] ?? (alias ? process.env[alias] ?? '' : '')).trim();
}

export function configGemini(): ConfigFournisseur {
  return {
    id: 'gemini',
    cle: env('GEMINI_API_KEY', 'AURA_GEMINI_API_KEY'),
    base: env('GEMINI_API_BASE', 'AURA_MODELE_URL') || 'https://generativelanguage.googleapis.com',
    modele: env('GEMINI_MODEL', 'AURA_MODELE') || 'gemini-3.8-flash',
  };
}

/**
 * Génération d'images — **désactivée par défaut**.
 *
 * Les modèles d'image de Gemini ne sont pas couverts par le même palier
 * gratuit que le texte : rien ne doit être dépensé sans un choix explicite.
 * La fonctionnalité s'active donc uniquement si `GEMINI_IMAGE_MODEL` est
 * renseigné par l'administrateur. Le nom du modèle est fourni, jamais deviné.
 */
export function configImageGemini(): { base: string; cle: string; modele: string } {
  const gemini = configGemini();
  return {
    base: gemini.base,
    cle: gemini.cle,
    modele: env('GEMINI_IMAGE_MODEL'),
  };
}

/**
 * Recherche web automatique en conversation.
 *
 * Sans elle, la recherche n'était attachée qu'au mode « Recherche » : une
 * question d'actualité posée dans le fil normal recevait une réponse de
 * mémoire, donc périmée. Le modèle décide lui-même quand chercher ; attacher
 * l'outil ne force donc aucune requête.
 *
 * `AURA_RECHERCHE_AUTO=0` la désactive (utile pour économiser le quota).
 */
export function rechercheAutomatique(): boolean {
  return (process.env.AURA_RECHERCHE_AUTO ?? '1').trim() !== '0';
}

export function configGroq(): ConfigFournisseur {
  return {
    id: 'groq',
    cle: env('GROQ_API_KEY'),
    base: env('GROQ_API_BASE') || 'https://api.groq.com/openai/v1',
    // `llama-3.3-70b-versatile` a été retiré du palier gratuit Groq le
    // 16 août 2026 (comme Llama 4 Scout et Maverick avant lui) : le défaut
    // pointe désormais sur le modèle que Groq recommande en remplacement.
    modele: env('GROQ_MODEL') || 'openai/gpt-oss-120b',
  };
}

export function configOpenRouter(): ConfigFournisseur {
  return {
    id: 'openrouter',
    cle: env('OPENROUTER_API_KEY'),
    base: env('OPENROUTER_API_BASE') || 'https://openrouter.ai/api/v1',
    modele: env('OPENROUTER_MODEL') || 'openai/gpt-4o-mini',
  };
}

/** Modèle de recherche sourcée (grounding) — Gemini uniquement. */
export function configRechercheGemini(): { modele: string } {
  return { modele: env('GEMINI_SEARCH_MODEL', 'AURA_MODELE_RECHERCHE') || configGemini().modele };
}

/**
 * Fournisseur par défaut : `auto` (défaut), ou `gemini` / `groq` /
 * `openrouter` / `mock` (mock = tests uniquement).
 */
export function fournisseurParDefaut(): string {
  return (env('AI_DEFAULT_PROVIDER', 'AURA_AI_PROVIDER') || 'auto').toLowerCase();
}

/** Le mode mock (tests) est-il explicitement demandé ? */
export function modeMock(): boolean {
  return fournisseurParDefaut() === 'mock';
}

/**
 * Ordre de repli — liste de priorité déterministe.
 * Défaut : gemini, groq, openrouter. Le fournisseur par défaut explicite
 * (hors `auto`) est épinglé en tête.
 */
export function ordreFournisseurs(): IdFournisseur[] {
  const parDefaut = fournisseurParDefaut();
  const brut = (env('AI_FALLBACK_ORDER') || 'gemini,groq,openrouter')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is IdFournisseur =>
      s === 'gemini' || s === 'groq' || s === 'openrouter' || s === 'mock',
    );
  const ordre = brut.length > 0 ? brut : (['gemini', 'groq', 'openrouter'] as IdFournisseur[]);
  if (parDefaut !== 'auto' && ordre.includes(parDefaut as IdFournisseur)) {
    return [parDefaut as IdFournisseur, ...ordre.filter((f) => f !== parDefaut)];
  }
  return ordre;
}

/**
 * Nombre maximal de TENTATIVES SUPPLÉMENTAIRES après la première
 * (AI_MAX_RETRIES, défaut 2 → jusqu'à 3 fournisseurs essayés au total,
 * dans la limite des candidats disponibles).
 */
export function maxReplis(): number {
  const n = Number.parseInt(env('AI_MAX_RETRIES') || '2', 10);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 5) : 2;
}

/** Plafond absolu : la fonction serverless est coupée à 60 s par la
 * plateforme. Un délai fournisseur supérieur produirait une requête tuée
 * sans réponse JSON — le navigateur afficherait alors « le service ne
 * répond pas » au lieu d'une erreur lisible. On garde 10 s de marge. */
export const DELAI_FOURNISSEUR_MAX_MS = 50_000;

/** Délai maximal d'une requête fournisseur (ms), toujours sous le plafond. */
export function timeoutMs(): number {
  const brut = Number.parseInt(env('AI_REQUEST_TIMEOUT_MS') || '45000', 10);
  const n = Number.isFinite(brut) && brut > 0 ? brut : 45_000;
  return Math.min(n, DELAI_FOURNISSEUR_MAX_MS);
}
