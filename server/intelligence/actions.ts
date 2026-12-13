/**
 * Registre des actions Workspace proposables depuis le Chat.
 *
 * Règle du plan : **une proposition n'est pas une commande**. Le serveur ne
 * déduit jamais d'un paragraphe qu'il faut écrire quelque chose ; il produit
 * une proposition structurée, l'interface l'affiche, et rien n'est enregistré
 * avant une confirmation explicite.
 *
 * Ce module ne contient aucun accès aux données : il décrit, valide et
 * résume. L'exécution vit dans `server/v1/routesActions.ts`.
 */
import type { Detection, IntentionAura } from './types.js';

export type TypeAction = 'creer_mission' | 'creer_creation' | 'creer_projet';

/**
 * Niveau d'impact, au sens du plan.
 *
 * Toutes les actions actuelles créent un objet personnel, réversible par
 * suppression : `reversible`. Aucune action `destructive` n'existe ici, et
 * aucune ne doit être ajoutée sans confirmation forte.
 */
export type ImpactAction = 'read_only' | 'reversible' | 'consequential' | 'destructive';

export type DefinitionAction = {
  type: TypeAction;
  libelle: { fr: string; en: string };
  /** Ce que la confirmation va réellement produire, en une phrase. */
  effet: { fr: string; en: string };
  impact: ImpactAction;
  requiresConfirmation: boolean;
  /** Champs acceptés à l'exécution — tout autre champ est refusé. */
  champs: { nom: string; obligatoire: boolean; max: number }[];
  /** Page du module concerné, pour le lien de résultat. */
  module: string;
};

export const ACTIONS: Record<TypeAction, DefinitionAction> = {
  creer_mission: {
    type: 'creer_mission',
    libelle: { fr: 'Créer une mission', en: 'Create a task' },
    effet: {
      fr: 'Ajoute une mission dans Missions. Rien n’est enregistré avant votre confirmation.',
      en: 'Adds one task in Missions. Nothing is saved before you confirm.',
    },
    impact: 'reversible',
    requiresConfirmation: true,
    champs: [
      { nom: 'titre', obligatoire: true, max: 160 },
      { nom: 'description', obligatoire: false, max: 2000 },
    ],
    module: '/missions',
  },
  creer_creation: {
    type: 'creer_creation',
    libelle: { fr: 'Préparer un document', en: 'Prepare a document' },
    effet: {
      fr: 'Ouvre un brouillon dans Studio avec votre demande. Studio rédige à la première révision.',
      en: 'Opens a draft in Studio with your request. Studio writes it on the first revision.',
    },
    impact: 'reversible',
    requiresConfirmation: true,
    champs: [
      { nom: 'titre', obligatoire: true, max: 160 },
      { nom: 'instruction', obligatoire: true, max: 2000 },
    ],
    module: '/studio',
  },
  creer_projet: {
    type: 'creer_projet',
    libelle: { fr: 'Créer un projet', en: 'Create a project' },
    effet: {
      fr: 'Crée un projet vide dans Projets, avec votre objectif.',
      en: 'Creates an empty project in Projects, with your objective.',
    },
    impact: 'consequential',
    requiresConfirmation: true,
    champs: [
      { nom: 'nom', obligatoire: true, max: 120 },
      { nom: 'objectif', obligatoire: false, max: 2000 },
    ],
    module: '/projets',
  },
};

export const TYPES_ACTION = Object.keys(ACTIONS) as TypeAction[];

export function estTypeAction(valeur: unknown): valeur is TypeAction {
  return typeof valeur === 'string' && (TYPES_ACTION as string[]).includes(valeur);
}

/** Proposition affichée dans le Chat — jamais exécutée automatiquement. */
export type PropositionAction = {
  /** Identifiant d'idempotence : réexécuter deux fois ne crée qu'un objet. */
  id: string;
  type: TypeAction;
  libelle: { fr: string; en: string };
  effet: { fr: string; en: string };
  impact: ImpactAction;
  requiresConfirmation: boolean;
  module: string;
  inputs: Record<string, string>;
};

/** Intentions à partir desquelles une proposition a un sens. */
const INTENTIONS_PROPOSABLES: IntentionAura[] = ['creation', 'planification', 'conversation'];

/** Demande explicite de projet : « crée un projet », « nouveau projet ». */
const MOTIF_PROJET = /\b(cr[ée]e[rz]?|ouvre[rz]?|nouveau|nouvelle)\b[^.!?\n]{0,20}\bprojet\b/i;

function tronquer(texte: string, max: number): string {
  const t = texte.replace(/\s+/g, ' ').trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}

/** Titre court et lisible, tiré de la demande — jamais inventé. */
function titreDe(question: string, max = 160): string {
  const premiere = question
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s/)[0] ?? '';
  const base = premiere || question;
  return tronquer(base.replace(/^(s['’]il te pla[iî]t|please)\s+/i, ''), max);
}

/** Identifiant d'idempotence déterministe : même tour, même proposition. */
export function identifiantProposition(type: TypeAction, inputs: Record<string, string>): string {
  const source = `${type}|${JSON.stringify(Object.entries(inputs).sort())}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < source.length; i++) {
    h ^= source.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `prop-${(h >>> 0).toString(36)}`;
}

/**
 * Décide s'il y a lieu de proposer une action — et laquelle.
 *
 * Prudence assumée : une demande ambiguë, une demande de code, une question
 * purement conversationnelle ne produisent **aucune** proposition. Une
 * proposition inutile est déjà une forme de bruit.
 */
export function proposerAction(opts: {
  question: string;
  detection: Detection;
  /** Le mode explicite de l'interface, s'il y en a un. */
  mode?: string;
}): PropositionAction | null {
  const question = (opts.question ?? '').trim();
  if (question.length < 8) return null;
  const { detection } = opts;
  if (detection.intention === 'ambigu' || detection.intention === 'code') return null;
  if (opts.mode === 'code' || opts.mode === 'raisonnement' || opts.mode === 'recherche') return null;
  if (!INTENTIONS_PROPOSABLES.includes(detection.intention)) return null;

  let type: TypeAction | null = null;
  let inputs: Record<string, string> = {};

  if (MOTIF_PROJET.test(question)) {
    type = 'creer_projet';
    inputs = { nom: titreDe(question, 120), objectif: tronquer(question, 2000) };
  } else if (detection.intention === 'planification') {
    type = 'creer_mission';
    inputs = { titre: titreDe(question, 160), description: tronquer(question, 2000) };
  } else if (detection.intention === 'creation') {
    type = 'creer_creation';
    inputs = { titre: titreDe(question, 160), instruction: tronquer(question, 2000) };
  }

  if (!type) return null;
  const definition = ACTIONS[type];
  // Un champ obligatoire vide invaliderait la confirmation : on ne propose pas.
  for (const champ of definition.champs) {
    if (champ.obligatoire && !inputs[champ.nom]?.trim()) return null;
  }

  return {
    id: identifiantProposition(type, inputs),
    type,
    libelle: definition.libelle,
    effet: definition.effet,
    impact: definition.impact,
    requiresConfirmation: definition.requiresConfirmation,
    module: definition.module,
    inputs,
  };
}

export type ResultatValidation =
  | { ok: true; inputs: Record<string, string> }
  | { ok: false; erreur: string };

/**
 * Validation stricte côté serveur : type connu, champs connus, longueurs
 * bornées, aucune clé supplémentaire. Le client ne dicte pas la forme.
 */
export function validerEntrees(type: TypeAction, brut: unknown): ResultatValidation {
  if (brut === undefined || brut === null) return { ok: true, inputs: {} };
  if (typeof brut !== 'object' || Array.isArray(brut)) {
    return { ok: false, erreur: 'Entrées invalides.' };
  }
  const autorises = new Map(ACTIONS[type].champs.map((c) => [c.nom, c]));
  const sortie: Record<string, string> = {};
  for (const [cle, valeur] of Object.entries(brut as Record<string, unknown>)) {
    const champ = autorises.get(cle);
    if (!champ) return { ok: false, erreur: `Champ inconnu : ${cle}.` };
    if (typeof valeur !== 'string') return { ok: false, erreur: `Champ ${cle} : texte attendu.` };
    const texte = valeur.trim();
    if (texte.length > champ.max) return { ok: false, erreur: `Champ ${cle} : ${champ.max} caractères maximum.` };
    if (texte) sortie[cle] = texte;
  }
  for (const champ of ACTIONS[type].champs) {
    if (champ.obligatoire && !sortie[champ.nom]) {
      return { ok: false, erreur: `Champ ${champ.nom} requis.` };
    }
  }
  return { ok: true, inputs: sortie };
}
