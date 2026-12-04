import React from 'react';
import { Icone } from '../ui/Icone';

/**
 * Bouton du mode vocal : un seul contrôle, trois états lisibles.
 *
 * Le bouton ne s'affiche que si le navigateur fournit réellement la
 * reconnaissance vocale (voir `ChatPage`) : jamais de bouton mort.
 */

export type EtatVoix = 'repos' | 'ecoute' | 'parle';

export const BoutonVoix: React.FC<{
  actif: boolean;
  etat: EtatVoix;
  onBasculer: () => void;
  libelles: { mode: string; quitter: string; ecoute: string; parle: string };
}> = ({ actif, etat, onBasculer, libelles }) => {
  const description = !actif
    ? libelles.mode
    : etat === 'ecoute'
      ? libelles.ecoute
      : etat === 'parle'
        ? libelles.parle
        : libelles.mode;

  return (
    <button
      type="button"
      className={`chat-vocal-mode${actif ? ' actif' : ''}`}
      data-etat={actif ? etat : 'repos'}
      aria-pressed={actif}
      aria-label={actif ? `${libelles.quitter} — ${description}` : libelles.mode}
      title={actif ? libelles.quitter : libelles.mode}
      onClick={onBasculer}
    >
      <Icone nom={!actif || etat === 'repos' ? 'volume-high' : etat === 'parle' ? 'bars-staggered' : 'microphone'} />
      <span className="sr-only">{actif ? libelles.quitter : libelles.mode}</span>
    </button>
  );
};
