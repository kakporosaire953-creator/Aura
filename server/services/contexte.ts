/**
 * Construction du contexte envoyé au modèle — sélection explicite,
 * jamais « toute la base de données ».
 *
 * Sources, dans cet ordre :
 *  1. Instruction système (identité, règles d'honnêteté, langue, ton).
 *  2. Profil contextuel de l'utilisateur (AURA Local) — uniquement les
 *     champs renseignés, présentés comme préférences (jamais comme faits
 *     vérifiés).
 *  3. Instructions du projet rattaché à la conversation (si projet).
 *  4. Mémoires actives (max 10, du plus récent au plus ancien) — les ids
 *     utilisés sont retournés pour être rendus visibles à l'utilisateur.
 *
 * Ce qui n'est JAMAIS envoyé : les autres conversations, les données des
 * autres projets, les mémoires inactives, les mots de passe, les clés.
 */
import type { Compte, Memoire, Message, Projet } from '../db/types.js';
import type { ReferenceUtilisee } from '../savoir/types.js';
import { instructionStyle } from '../intelligence/styles.js';
import type { StyleAura } from '../intelligence/types.js';

/** Bloc documentaire préparé en amont (voir server/savoir/rag.ts). */
export type BlocSavoir = {
  bloc: string;
  references: ReferenceUtilisee[];
  avertissements: string[];
};

export type ContexteModele = {
  system: string;
  memoiresUtilisees: string[];
  /** Références réellement transmises au modèle — donc seules citables. */
  references: ReferenceUtilisee[];
};

const MAX_MEMOIRES = 10;

function instructionBase(langue: 'fr' | 'en'): string {
  return langue === 'en'
    ? "You are Aura, the assistant of the Aura workspace. Answer in the user's language, clearly and honestly. Never invent facts, sources, prices, or features. If you don't know, say so. The context below is user-provided preference data, not verified facts: use it to adapt tone, currency, units and examples, but never present unverified local information as certain. Keep answers useful and concise."
    : "Tu es Aura, l'assistant de l'espace de travail Aura. Réponds dans la langue de l'utilisateur, clairement et honnêtement. N'invente jamais de faits, de sources, de prix ou de fonctionnalités. Si tu ne sais pas, dis-le. Le contexte ci-dessous est fourni par l'utilisateur : il sert à adapter le ton, la devise, les unités et les exemples, mais ne constitue pas des faits vérifiés — ne présente jamais une information locale non vérifiée comme certaine. Des réponses utiles et concises.";
}

/**
 * Repère temporel donné au modèle.
 *
 * Sans lui, un modèle répond avec l'année de **sa date d'entraînement** :
 * c'est la cause des « nous sommes en 2023 » alors que l'application est en
 * 2026. La date est calculée à chaque requête, dans le fuseau du profil.
 */
export function repereTemporel(
  langue: 'fr' | 'en',
  fuseau: string | null | undefined,
  maintenant: Date = new Date(),
): string {
  const locale = langue === 'en' ? 'en-GB' : 'fr-FR';
  const demandé = fuseau && fuseau.trim() ? fuseau.trim() : 'Africa/Porto-Novo';
  let quand: string;
  let zone = demandé;
  try {
    quand = new Intl.DateTimeFormat(locale, {
      dateStyle: 'full',
      timeStyle: 'short',
      timeZone: demandé,
    }).format(maintenant);
  } catch {
    // Fuseau inconnu saisi par l'utilisateur : on retombe sur UTC plutôt
    // que de faire échouer toute la génération.
    zone = 'UTC';
    quand = new Intl.DateTimeFormat(locale, {
      dateStyle: 'full',
      timeStyle: 'short',
      timeZone: 'UTC',
    }).format(maintenant);
  }
  return langue === 'en'
    ? `Current date and time: ${quand} (${zone}). This is the real present: never treat it as the future, a forecast or a hypothesis. Your knowledge stops at your training cutoff, which may be earlier. When a fact is newer than what you know, say so plainly ("my information stops in <your cutoff year>"), without inventing anything.`
    : `Date et heure actuelles : ${quand} (${zone}). C'est le présent réel : ne la présente jamais comme un futur, une prévision ou une hypothèse. Tes connaissances s'arrêtent à ta date d'entraînement, qui peut être antérieure. Quand un fait est plus récent que ce que tu sais, dis-le simplement (« mes informations s'arrêtent en <année de ta coupure> »), sans rien inventer.`;
}

export function construireContexte(opts: {
  compte: Compte;
  langue: 'fr' | 'en';
  projet?: Projet | null;
  memoires?: Memoire[];
  preferencesForcees?: boolean;
  /** Extraits documentaires du référentiel (déjà neutralisés). */
  savoir?: BlocSavoir | null;
  /** Instant de référence (tests) — jamais fourni par une route. */
  maintenant?: Date;
  /** La recherche web est-elle disponible pour ce tour ? */
  recherche?: boolean;
  /**
   * Style de réponse retenu pour ce tour. Facultatif : sans lui, le
   * comportement historique (ton seul) reste exactement le même.
   */
  style?: StyleAura;
}): ContexteModele {
  const { compte, langue, projet } = opts;
  const sections: string[] = [
    instructionBase(langue),
    repereTemporel(langue, compte.profil.fuseau, opts.maintenant),
  ];
  if (opts.recherche) {
    sections.push(
      langue === 'en'
        ? 'Web search is available. For anything recent, changing or verifiable (news, prices, weather, schedules, dates, results), search rather than answer from memory, and rely only on the pages returned. Never present a guess as a current fact.'
        : "La recherche web est disponible. Pour tout fait récent, changeant ou vérifiable (actualité, prix, météo, horaires, dates, résultats), cherche plutôt que de répondre de mémoire, et appuie-toi uniquement sur les pages consultées. Ne présente jamais une supposition comme un fait actuel.",
    );
  }
  const memoiresUtilisees: string[] = [];
  const references: ReferenceUtilisee[] = [];

  // Extraits documentaires : insérés après l'instruction système, jamais à sa
  // place. Les préférences, le projet et les mémoires restent prioritaires.
  if (opts.savoir?.bloc) {
    sections.push(opts.savoir.bloc);
    references.push(...opts.savoir.references);
    if (opts.savoir.avertissements.length > 0) {
      sections.push(
        (langue === 'en'
          ? 'Reliability warnings to mention to the user if relevant:\n'
          : 'Avertissements de fiabilité à signaler à l’utilisateur si pertinent :\n') +
          opts.savoir.avertissements.map((a) => `- ${a}`).join('\n'),
      );
    }
  }

  // Profil contextuel (AURA Local) — uniquement ce qui est renseigné.
  const p = compte.profil;
  const lignesProfil: string[] = [];
  if (p.pays) lignesProfil.push(`pays : ${p.pays}`);
  if (p.region) lignesProfil.push(`région/ville : ${p.region}`);
  if (p.devise) lignesProfil.push(`devise préférée : ${p.devise}`);
  if (p.fuseau) lignesProfil.push(`fuseau horaire : ${p.fuseau}`);
  if (p.unites) lignesProfil.push(`unités : ${p.unites === 'imperiales' ? 'impériales' : 'métriques'}`);
  if (p.domaine) lignesProfil.push(`domaine d'activité : ${p.domaine}`);
  if (p.languesSecondaires.length) lignesProfil.push(`langues secondaires : ${p.languesSecondaires.join(', ')}`);
  if (lignesProfil.length) {
    sections.push(
      (langue === 'en' ? 'User context (preferences, not verified facts):\n' : 'Contexte utilisateur (préférences, faits non vérifiés) :\n') +
        lignesProfil.map((l) => `- ${l}`).join('\n'),
    );
  }

  // Ton de réponse.
  const pref = compte.preferences;
  const ton =
    pref.tonReponse === 'detaille'
      ? langue === 'en' ? 'detailed' : 'détaillé'
      : pref.tonReponse === 'pedagogique'
        ? langue === 'en' ? 'pedagogical' : 'pédagogique'
        : langue === 'en' ? 'concise' : 'concis';
  sections.push(langue === 'en' ? `Preferred answer style: ${ton}.` : `Ton de réponse préféré : ${ton}.`);

  // Personnalité (couche distincte du ton) : placée après le ton pour que la
  // longueur demandée ne soit jamais écrasée par le style.
  if (opts.style) sections.push(instructionStyle(opts.style, langue));

  // Instructions du projet.
  if (projet) {
    const bloc = [
      langue === 'en' ? `Active project: "${projet.nom}".` : `Projet en cours : « ${projet.nom} ».`,
      projet.objectif ? (langue === 'en' ? `Objective: ${projet.objectif}` : `Objectif : ${projet.objectif}`) : '',
      projet.instructions ? (langue === 'en' ? `Project instructions:\n${projet.instructions}` : `Instructions du projet :\n${projet.instructions}`) : '',
    ]
      .filter(Boolean)
      .join('\n');
    sections.push(bloc);
    // Instruction de projet aussi visible en mémoire (traçabilité).
  }

  // Mémoires actives.
  const memoires = (opts.memoires ?? []).filter((m) => m.actif);
  if (compte.preferences.utiliserMemoire && memoires.length) {
    const retenues = memoires.slice(0, MAX_MEMOIRES);
    const etiquette = langue === 'en' ? 'User-approved memories:' : 'Mémoires validées par l’utilisateur :';
    sections.push(
      etiquette + '\n' + retenues.map((m) => `- [${m.id}] (${m.type}) ${m.contenu}`).join('\n'),
    );
    for (const m of retenues) memoiresUtilisees.push(m.id);
    if (projet) {
      const memoiresProjet = memoires.filter((m) => m.projectId === projet.id && !retenues.includes(m));
      for (const m of memoiresProjet.slice(0, 5)) {
        memoiresUtilisees.push(m.id);
      }
    }
  }

  return { system: sections.join('\n\n'), memoiresUtilisees, references };
}

/** Historique de conversation → messages pour le modèle (limités). */
export function versMessagesModele(
  messages: Message[],
  limite = 30,
): Array<{ role: 'user' | 'assistant'; content: string }> {
  return messages
    .filter((m) => m.statut !== 'erreur' && (m.role === 'user' || m.role === 'assistant'))
    .slice(-limite)
    .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.contenu }));
}
