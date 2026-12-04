import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useT } from '../../app/prefs';
import {
  arreterFlux,
  imageDepuisVideo,
  ouvrirFlux,
  pieceDepuisImage,
  type ErreurCapture,
  type SourceCapture,
} from '../../app/capture';
import { causeRefusMedia, messageRefus, type CauseRefus } from '../../app/acces';
import type { PieceJointeChat } from '../../services/types';
import { Dialogue } from './Primitives';
import { Icone } from './Icone';

/**
 * Panneau de capture : caméra ou écran, une image, puis on coupe.
 *
 * Rien ne tourne en dehors de ce panneau. À la fermeture, au changement de
 * source, au passage en arrière-plan ou après la photo, les pistes sont
 * arrêtées — la caméra ne reste jamais allumée discrètement.
 */
export const Capture: React.FC<{
  ouvert: boolean;
  onFermer: () => void;
  onImage: (piece: PieceJointeChat) => void;
  camera: boolean;
  ecran: boolean;
}> = ({ ouvert, onFermer, onImage, camera, ecran }) => {
  const t = useT();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fluxRef = useRef<MediaStream | null>(null);
  const [source, setSource] = useState<SourceCapture>(camera ? 'camera' : 'ecran');
  // `onFermer` vient du parent : une fonction recréée à chaque rendu
  // relancerait l'abonnement au changement de visibilité pour rien.
  const fermerRef = useRef(onFermer);
  fermerRef.current = onFermer;
  const [erreur, setErreur] = useState<ErreurCapture | null>(null);
  // Pourquoi le navigateur refuse — utile seulement quand il refuse.
  const [cause, setCause] = useState<CauseRefus | null>(null);
  const [prete, setPrete] = useState(false);

  const couper = useCallback(() => {
    arreterFlux(fluxRef.current);
    fluxRef.current = null;
    setPrete(false);
  }, []);

  // Ouverture du flux demandé, coupure systématique au démontage.
  useEffect(() => {
    if (!ouvert) return;
    let annule = false;
    setErreur(null);
    setCause(null);
    setPrete(false);
    void ouvrirFlux(source).then((r) => {
      if (annule) {
        arreterFlux(r.flux);
        return;
      }
      if (!r.flux) {
        setErreur(r.erreur ?? 'inconnu');
        // Un refus d'écran est souvent un simple « annuler » : on ne
        // l'explique que pour la caméra, où le blocage est réel.
        if (r.erreur === 'refus' && source === 'camera') {
          void causeRefusMedia('camera').then((c) => {
            if (!annule) setCause(c);
          });
        }
        return;
      }
      fluxRef.current = r.flux;
      const video = videoRef.current;
      if (video) {
        video.srcObject = r.flux;
        void video.play?.().catch(() => {});
      }
      // L'utilisateur peut arrêter le partage depuis la barre du navigateur.
      for (const piste of r.flux.getVideoTracks()) {
        piste.addEventListener('ended', () => {
          if (!annule) setErreur('inconnu');
          couper();
        });
      }
      setPrete(true);
    });
    return () => {
      annule = true;
      couper();
    };
  }, [ouvert, source, couper]);

  // Onglet caché : on ne filme pas ce que personne ne regarde.
  useEffect(() => {
    if (!ouvert) return;
    const surVisibilite = () => {
      if (document.hidden) {
        couper();
        fermerRef.current();
      }
    };
    document.addEventListener('visibilitychange', surVisibilite);
    return () => document.removeEventListener('visibilitychange', surVisibilite);
  }, [ouvert, couper]);

  const fermer = useCallback(() => {
    couper();
    onFermer();
  }, [couper, onFermer]);

  const prendre = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const dataUrl = imageDepuisVideo(video);
    if (!dataUrl) {
      setErreur('inconnu');
      return;
    }
    onImage(pieceDepuisImage(dataUrl, source));
    fermer();
  }, [fermer, onImage, source]);

  const messageErreur =
    erreur === 'refus'
      ? cause
        ? messageRefus(cause, t.ws)
        : t.ws.captureRefus
      : erreur === 'indisponible'
        ? t.ws.captureIndisponible
        : erreur
          ? t.ws.captureErreur
          : null;

  return (
    <Dialogue
      ouvert={ouvert}
      onFermer={fermer}
      titre={t.ws.captureTitre}
      large
      pied={
        <>
          <button type="button" className="btn-simple" onClick={fermer}>
            {t.ws.annuler}
          </button>
          <button
            type="button"
            className="btn-principal"
            onClick={prendre}
            disabled={!prete || Boolean(erreur)}
          >
            <Icone nom="camera" /> {t.ws.capturePrendre}
          </button>
        </>
      }
    >
      <div className="capture-tete">
        {camera && (
          <button
            type="button"
            className={`capture-onglet${source === 'camera' ? ' actif' : ''}`}
            aria-pressed={source === 'camera'}
            onClick={() => setSource('camera')}
          >
            <Icone nom="camera" /> {t.ws.captureCamera}
          </button>
        )}
        {ecran && (
          <button
            type="button"
            className={`capture-onglet${source === 'ecran' ? ' actif' : ''}`}
            aria-pressed={source === 'ecran'}
            onClick={() => setSource('ecran')}
          >
            <Icone nom="capture-ecran" /> {t.ws.captureEcran}
          </button>
        )}
      </div>

      <div className="capture-scene">
        <video ref={videoRef} className="capture-video" autoPlay muted playsInline />
        {prete && (
          <span className="capture-temoin" role="status">
            <span className="capture-point" aria-hidden /> {t.ws.captureEnCours}
          </span>
        )}
        {messageErreur && (
          <p className="capture-erreur" role="status">
            {messageErreur}
          </p>
        )}
      </div>

      <p className="capture-aide">{t.ws.captureAide}</p>
    </Dialogue>
  );
};
