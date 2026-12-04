/**
 * Accès aux périphériques — dire *pourquoi* le navigateur refuse.
 *
 * Constat sur le terrain : micro et caméra affichent « refusé » alors que
 * l'autorisation est déjà accordée. Ce n'est presque jamais un oubli de
 * l'utilisateur, c'est l'environnement qui bloque avant lui :
 *
 *  - une application ouverte dans son navigateur intégré (WhatsApp, Facebook,
 *    Instagram, WebView Android) : la permission est héritée mais le moteur
 *    refuse `getUserMedia` et `SpeechRecognition` ;
 *  - une page affichée dans une iframe sans autorisation explicite ;
 *  - une adresse non sécurisée (http) ;
 *  - un blocage réel dans les réglages du site.
 *
 * Ce module ne devine pas : il interroge l'API Permissions et le contexte,
 * et renvoie une cause que l'interface peut nommer honnêtement.
 *
 * Aucun appel réseau, aucune donnée envoyée.
 */

export type Media = 'microphone' | 'camera';

export type CauseRefus = 'application' | 'cadre' | 'contexte' | 'reglages' | 'inconnue';

/**
 * Navigateur intégré à une application, ou WebView Android.
 * Fonction pure : l'agent de l'utilisateur est passé en argument.
 */
export function navigateurIntegre(ua: string): boolean {
  if (!ua) return false;
  // `; wv)` = WebView Android. Les autres jetons désignent les navigateurs
  // embarqués des applications les plus courantes.
  if (/;\s*wv\)/i.test(ua)) return true;
  return /(FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|MicroMessenger|Snapchat|Twitter|GSA\/)/i.test(
    ua,
  );
}

/** La page est-elle affichée dans un cadre ? */
export function dansCadre(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    // Accès refusé entre origines : c'est justement le cas d'une iframe.
    return true;
  }
}

function contexteSecurise(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as { isSecureContext?: boolean };
  // Les navigateurs anciens ne l'exposent pas : on ne conclut pas au pire.
  return w.isSecureContext === undefined ? true : Boolean(w.isSecureContext);
}

/** État déclaré par le navigateur pour un périphérique. */
export async function etatPermission(
  nom: Media,
): Promise<'granted' | 'denied' | 'prompt' | 'inconnu'> {
  const nav = typeof navigator === 'undefined' ? null : navigator;
  const permissions = nav?.permissions as
    | { query?: (d: { name: string }) => Promise<{ state: string }> }
    | undefined;
  if (!permissions?.query) return 'inconnu';
  try {
    const r = await permissions.query({ name: nom });
    if (r.state === 'granted' || r.state === 'denied' || r.state === 'prompt') {
      return r.state;
    }
    return 'inconnu';
  } catch {
    // Safari ne connaît pas encore ces noms : pas d'information, pas de
    // conclusion abusive.
    return 'inconnu';
  }
}

/** La cause la plus probable d'un refus — de la plus structurelle à la plus locale. */
export async function causeRefusMedia(nom: Media): Promise<CauseRefus> {
  if (!contexteSecurise()) return 'contexte';
  if (typeof navigator !== 'undefined' && navigateurIntegre(navigator.userAgent)) {
    return 'application';
  }
  if (dansCadre()) return 'cadre';
  const etat = await etatPermission(nom);
  if (etat === 'denied') return 'reglages';
  return 'inconnue';
}

/**
 * Le micro répond-il vraiment ? Ouvre puis referme aussitôt une piste audio.
 *
 * Utile après un refus de la dictée : si `getUserMedia` réussit, le micro est
 * bon et c'est la reconnaissance vocale qui a été refusée — un second essai a
 * alors une chance réelle d'aboutir.
 */
export async function microAccessible(): Promise<boolean> {
  const nav = typeof navigator === 'undefined' ? null : navigator;
  const md = nav?.mediaDevices;
  if (!md?.getUserMedia) return false;
  try {
    const flux = await md.getUserMedia({ audio: true });
    for (const piste of flux.getTracks()) piste.stop();
    return true;
  } catch {
    return false;
  }
}

/** Textes de refus, quel que soit l'écran qui les affiche. */
export type TextesRefus = {
  refusApplication: string;
  refusCadre: string;
  refusContexte: string;
  refusReglages: string;
  refusInconnu: string;
};

/** Le texte à montrer pour une cause — jamais un reproche à l'utilisateur. */
export function messageRefus(cause: CauseRefus, t: TextesRefus): string {
  switch (cause) {
    case 'application':
      return t.refusApplication;
    case 'cadre':
      return t.refusCadre;
    case 'contexte':
      return t.refusContexte;
    case 'reglages':
      return t.refusReglages;
    default:
      return t.refusInconnu;
  }
}
