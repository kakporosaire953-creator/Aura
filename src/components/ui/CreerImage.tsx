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
  /** Le serveur sait-il générer ? Sinon, on explique et on aide à choisir. */
  disponible: boolean;
}> = ({ ouvert, onFermer, disponible }) => {
  const t = useT();
  const [prompt, setPrompt] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [modeles, setModeles] = useState<string[] | null>(null);
  const [copie, setCopie] = useState('');
  const [erreurModeles, setErreurModeles] = useState<string | null>(null);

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

  const chargerModeles = async () => {
    setErreurModeles(null);
    const r = await api.listerModelesImage();
    if (r.ok) setModeles(r.donnees.modeles);
    else setErreurModeles(r.erreur);
  };

  const copier = (nom: string) => {
    void navigator.clipboard?.writeText(nom);
    setCopie(nom);
    setTimeout(() => setCopie(''), 1500);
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
            disabled={!disponible || !prompt.trim() || enCours}
          >
            <Icone nom={enCours ? 'circle-notch' : 'wand-magic-sparkles'} />{' '}
            {enCours ? t.ws.creerImageEnCours : t.ws.generer}
          </button>
        </>
      }
    >
      {!disponible && (
        <div className="image-desactive">
          <p>{t.ws.creerImageDesactive}</p>
          <button type="button" className="btn-simple" onClick={() => void chargerModeles()}>
            <Icone nom="magnifying-glass" /> {t.ws.creerImageVoirModeles}
          </button>
          {erreurModeles && <p className="capture-erreur">{erreurModeles}</p>}
          {modeles && modeles.length === 0 && (
            <p className="image-aide">{t.ws.creerImageAucunModele}</p>
          )}
          {modeles && modeles.length > 0 && (
            <>
              <ul className="image-modeles">
                {modeles.map((m) => (
                  <li key={m}>
                    <code>{m}</code>
                    <button type="button" className="btn-simple" onClick={() => copier(m)}>
                      {copie === m ? t.ws.creerImageCopie : t.ws.creerImageCopier}
                    </button>
                  </li>
                ))}
              </ul>
              <p className="image-aide">{t.ws.creerImageOuMettre}</p>
            </>
          )}
        </div>
      )}

      <label className="champ" hidden={!disponible}>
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
