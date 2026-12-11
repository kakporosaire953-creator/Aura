/**
 * Génération d'images (Gemini) — un seul point d'entrée, désactivé par défaut.
 *
 * Choix assumés :
 *  - **aucun coût silencieux** : sans `GEMINI_IMAGE_MODEL`, la fonction
 *    refuse et l'interface le dit. L'administrateur active la dépense en
 *    connaissance de cause ;
 *  - le modèle vient de la configuration, jamais d'un nom deviné ici ;
 *  - l'image est renvoyée en `data:` URL et **jamais stockée** : pas de
 *    fichier sur le serveur, pas de compte à rebours de suppression à gérer.
 */
import { configImageGemini, timeoutMs } from './config.js';
import { ErreurAi } from './errors.js';
import { appelJson } from './transport.js';

export type ImageGeneree = {
  /** `data:image/png;base64,…` — prête à afficher, jamais écrite sur disque. */
  image: string;
  texte: string;
  modele: string;
};

type ReponseImage = {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string; inlineData?: { mimeType?: string; data?: string } }> };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
};

/** Le modèle est-il configuré ? (sinon : fonctionnalité fermée, pas cassée) */
export function imageDisponible(): boolean {
  return Boolean(configImageGemini().modele) && Boolean(configImageGemini().cle);
}

/**
 * Récupère la première image d'une réponse `generateContent`.
 * Exportée pour être testable sans réseau.
 */
export function imageDepuisReponse(d: ReponseImage): { image: string; texte: string } | null {
  const parts = d.candidates?.[0]?.content?.parts ?? [];
  const image = parts.find((p) => p.inlineData?.data);
  if (!image?.inlineData?.data) return null;
  const mime = image.inlineData.mimeType ?? 'image/png';
  // On ne fait confiance qu'aux types d'image : un `data:` texte serait un
  // vecteur d'injection dans la balise <img>.
  if (!/^image\/(png|jpeg|webp|gif)$/.test(mime)) return null;
  const texte = parts
    .map((p) => p.text ?? '')
    .join(' ')
    .trim();
  return { image: `data:${mime};base64,${image.inlineData.data}`, texte };
}

export async function genererImage(prompt: string): Promise<ImageGeneree> {
  const { base, cle, modele } = configImageGemini();
  if (!cle) {
    throw new ErreurAi(
      'La création d’images n’est pas configurée sur cet environnement.',
      'aucun-fournisseur',
      503,
      'config',
    );
  }
  if (!modele) {
    throw new ErreurAi(
      'La création d’images est désactivée : aucun modèle d’image n’est choisi par l’administrateur.',
      'aucun-fournisseur',
      503,
      'config',
    );
  }

  const r = await appelJson(`${base}/v1beta/models/${modele}:generateContent`, {
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cle },
    corps: {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
    },
    timeoutMs: timeoutMs(),
  });

  const donnees = (await r.json()) as ReponseImage;
  if (donnees.promptFeedback?.blockReason) {
    throw new ErreurAi('Demande refusée par le modèle.', 'bloque', 422, 'contenu');
  }
  const trouve = imageDepuisReponse(donnees);
  if (!trouve) {
    throw new ErreurAi(
      'Le modèle n’a renvoyé aucune image. Reformulez la demande.',
      'vide',
      502,
      'contenu',
    );
  }
  return { ...trouve, modele };
}

/**
 * Modèles d'image réellement disponibles sur la clé configurée.
 *
 * Sert à répondre à « quel nom mettre dans `GEMINI_IMAGE_MODEL` ? » sans
 * jamais exposer la clé ni deviner un nom. On ne garde que les modèles qui
 * génèrent du contenu et dont le nom évoque une image.
 */
export function filtrerModelesImage(liste: unknown): string[] {
  if (!Array.isArray(liste)) return [];
  const noms: string[] = [];
  for (const m of liste) {
    const nom = (m as { name?: unknown }).name;
    const methodes = (m as { supportedGenerationMethods?: unknown }).supportedGenerationMethods;
    if (typeof nom !== 'string') continue;
    const court = nom.replace(/^models\//, '');
    if (!/image|imagen/i.test(court)) continue;
    if (Array.isArray(methodes) && !methodes.includes('generateContent')) continue;
    noms.push(court);
  }
  return [...new Set(noms)].sort();
}

export async function listerModelesImage(): Promise<string[]> {
  const { base, cle } = configImageGemini();
  if (!cle) {
    throw new ErreurAi(
      'Aucune clé Gemini n’est configurée sur cet environnement.',
      'aucun-fournisseur',
      503,
      'config',
    );
  }
  const r = await appelJson(`${base}/v1beta/models`, {
    method: 'GET',
    headers: { 'x-goog-api-key': cle },
    corps: undefined,
    timeoutMs: timeoutMs(),
  });
  const d = (await r.json()) as { models?: unknown };
  return filtrerModelesImage(d.models);
}
