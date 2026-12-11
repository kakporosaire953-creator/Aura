import React, { useState } from 'react';
import { useT } from '../../app/prefs';
import * as api from '../../services/api';
import { Dialogue } from './Primitives';
import { Icone } from './Icone';

/**
 * Création d'image — un dialogue, pas une illusion.
 *
 * L'image affichée vient du serveur et n'est **pas conservée** : rien n'est
 * écrit sur le disque, rien n'est ajouté à la conversation. Si la
 * fonctionnalité est désactivée, le message du serveur est affiché tel quel.
 */
export const CreerImage: React.FC<{
  ouvert: boolean;
  onFermer: () => void;
}> = ({ ouvert, onFermer }) => {
  const t = useT();
  const [prompt, setPrompt] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const lancer = async () => {
    if (!prompt.trim() || enCours) return;
    setEnCours(true);
    setErreur(null);
    setImage(null);
    const r = await api.genererImage(prompt.trim());
    setEnCours(false);
    if (r.ok) {
      setImage(r.donnees.image);
      setDescription(r.donnees.description ?? '');
    } else {
      setErreur(r.erreur);
    }
  };

  const fermer = () => {
    onFermer();
    setErreur(null);
  };

  return (
    <Dialogue
      ouvert={ouvert}
      onFermer={fermer}
      titre={t.ws.creerImageTitre}
      large
      pied={
        <>
          <button type="button" className="btn-simple" onClick={fermer}>
            {t.ws.annuler}
          </button>
          <button
            type="button"
            className="btn-principal"
            onClick={() => void lancer()}
            disabled={!prompt.trim() || enCours}
          >
            <Icone nom={enCours ? 'circle-notch' : 'wand-magic-sparkles'} />{' '}
            {enCours ? t.ws.creerImageEnCours : t.ws.generer}
          </button>
        </>
      }
    >
      <label className="champ">
        <span>{t.ws.creerImagePrompt}</span>
        <textarea
          rows={3}
          maxLength={1000}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={t.ws.creerImagePlaceholder}
        />
      </label>

      {erreur && (
        <p className="capture-erreur" role="status">
          {erreur}
        </p>
      )}

      {image && (
        <figure className="image-generee">
          <img src={image} alt={prompt} />
          {description && <figcaption>{description}</figcaption>}
          <a className="btn-simple" href={image} download="aura-image.png">
            <Icone nom="download" /> {t.ws.telechargerImage}
          </a>
        </figure>
      )}
    </Dialogue>
  );
};
