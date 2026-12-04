/**
 * Capture — caméra et partage d'écran, ponctuels et consentis.
 *
 * Règles tenues par ce module :
 *  - rien ne s'ouvre sans un geste explicite de l'utilisateur ;
 *  - le flux est coupé dès la photo prise, ou dès la fermeture du panneau ;
 *  - aucune image n'est produite en arrière-plan, ni quand l'onglet est caché ;
 *  - le navigateur peut refuser : on le dit, on ne simule rien.
 *
 * Aucune donnée ne part d'ici : l'image devient une pièce jointe, envoyée
 * avec le message — et seulement si l'utilisateur l'envoie.
 */
import type { PieceJointeChat } from '../services/types';

export const MAX_COTE = 1280;
export const QUALITE_JPEG = 0.82;

export type SourceCapture = 'camera' | 'ecran';
export type ErreurCapture = 'refus' | 'indisponible' | 'inconnu';

/* ───────────────────────── Détection ───────────────────────── */

function media(): MediaDevices | null {
  if (typeof navigator === 'undefined') return null;
  return navigator.mediaDevices ?? null;
}

export function captureDisponible(): boolean {
  return Boolean(media()?.getUserMedia);
}

export function ecranDisponible(): boolean {
  return Boolean(media()?.getDisplayMedia);
}

export function capturePossible(): boolean {
  return captureDisponible() || ecranDisponible();
}

/* ───────────────────────── Géométrie ───────────────────────── */

/**
 * Taille de l'image produite : jamais plus grande que `max`, proportions
 * conservées, jamais nulle. Fonction pure — testée sans navigateur.
 */
export function dimensionsCapture(
  largeur: number,
  hauteur: number,
  max = MAX_COTE,
): { largeur: number; hauteur: number } {
  const l = Math.max(1, Math.round(Number.isFinite(largeur) ? largeur : 1));
  const h = Math.max(1, Math.round(Number.isFinite(hauteur) ? hauteur : 1));
  const echelle = Math.min(1, max / Math.max(l, h));
  return { largeur: Math.max(1, Math.round(l * echelle)), hauteur: Math.max(1, Math.round(h * echelle)) };
}

/* ───────────────────────── Flux ───────────────────────── */

export type ResultatFlux = { flux: MediaStream | null; erreur: ErreurCapture | null };

function classerErreur(e: unknown): ErreurCapture {
  const nom = (e as { name?: string } | null)?.name ?? '';
  if (nom === 'NotAllowedError' || nom === 'SecurityError') return 'refus';
  if (nom === 'NotFoundError' || nom === 'NotSupportedError' || nom === 'OverconstrainedError') {
    return 'indisponible';
  }
  return 'inconnu';
}

/** Ouvre la caméra avant. Le flux doit être coupé par l'appelant. */
export async function ouvrirCamera(): Promise<ResultatFlux> {
  const m = media();
  if (!m?.getUserMedia) return { flux: null, erreur: 'indisponible' };
  try {
    const flux = await m.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    return { flux, erreur: null };
  } catch (e) {
    return { flux: null, erreur: classerErreur(e) };
  }
}

/** Demande une fenêtre ou un écran à partager. */
export async function ouvrirEcran(): Promise<ResultatFlux> {
  const m = media();
  if (!m?.getDisplayMedia) return { flux: null, erreur: 'indisponible' };
  try {
    const flux = await m.getDisplayMedia({
      video: { width: { ideal: 1600 }, height: { ideal: 900 } },
      audio: false,
    });
    return { flux, erreur: null };
  } catch (e) {
    return { flux: null, erreur: classerErreur(e) };
  }
}

export function ouvrirFlux(source: SourceCapture): Promise<ResultatFlux> {
  return source === 'ecran' ? ouvrirEcran() : ouvrirCamera();
}

/** Coupe réellement toutes les pistes — sans cela, la caméra reste allumée. */
export function arreterFlux(flux: MediaStream | null | undefined): void {
  if (!flux) return;
  for (const piste of flux.getTracks()) {
    try {
      piste.stop();
    } catch {
      /* déjà arrêtée */
    }
  }
}

/* ───────────────────────── Image ───────────────────────── */

/** Dessine l'image courante de la vidéo sur un canvas et renvoie un JPEG. */
export function imageDepuisVideo(video: HTMLVideoElement): string | null {
  const l = video.videoWidth;
  const h = video.videoHeight;
  if (!l || !h) return null;
  const dims = dimensionsCapture(l, h);
  const toile = document.createElement('canvas');
  toile.width = dims.largeur;
  toile.height = dims.hauteur;
  const ctx = toile.getContext('2d');
  if (!ctx) return null;
  // Fond clair : une capture d'écran à fond transparent resterait noire.
  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(0, 0, toile.width, toile.height);
  ctx.drawImage(video, 0, 0, toile.width, toile.height);
  try {
    return toile.toDataURL('image/jpeg', QUALITE_JPEG);
  } catch {
    return null;
  }
}

export function pieceDepuisImage(dataUrl: string, source: SourceCapture): PieceJointeChat {
  const nom = source === 'ecran' ? 'capture-ecran.jpg' : 'photo.jpg';
  return {
    nom,
    type: 'image/jpeg',
    taille: Math.round((dataUrl.length * 3) / 4),
    data: dataUrl,
  };
}
