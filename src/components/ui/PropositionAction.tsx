import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icone } from './Icone';
import { usePrefs, useT } from '../../app/prefs';
import * as api from '../../services/api';
import type { PropositionActionChat } from '../../services/types';

/**
 * Carte de proposition d'action.
 *
 * Aucune écriture n'a lieu avant le clic : la carte décrit ce qui sera créé,
 * puis exécute une seule fois (le bouton se désactive dès l'envoi, et le
 * serveur refuse un doublon par identifiant de proposition).
 */
export const PropositionAction: React.FC<{ proposition: PropositionActionChat }> = ({
  proposition,
}) => {
  const t = useT();
  const { lang } = usePrefs();
  const [etat, setEtat] = useState<'attente' | 'envoi' | 'fait' | 'erreur' | 'ignore'>('attente');
  const [erreur, setErreur] = useState<string | null>(null);
  const [cree, setCree] = useState<{ id: string; module: string } | null>(null);

  const libelle = proposition.libelle[lang] ?? proposition.libelle.fr;
  const effet = proposition.effet[lang] ?? proposition.effet.fr;

  const confirmer = async () => {
    if (etat !== 'attente') return;
    setEtat('envoi');
    const r = await api.executerAction(proposition.type, proposition.id, proposition.inputs);
    if (r.ok) {
      setCree({ id: r.donnees.objet.id, module: r.donnees.module });
      setEtat('fait');
    } else {
      setErreur(r.erreur);
      setEtat('erreur');
    }
  };

  if (etat === 'ignore') return null;

  return (
    <aside className="proposition" aria-label={t.ws.propositionActionTitre}>
      <p className="proposition-entete">
        <Icone nom="wand-magic-sparkles" /> <strong>{libelle}</strong>
      </p>
      <p className="proposition-effet">{effet}</p>
      {proposition.inputs.titre || proposition.inputs.nom ? (
        <p className="proposition-detail">
          « {proposition.inputs.titre ?? proposition.inputs.nom} »
        </p>
      ) : null}

      {etat === 'fait' && cree ? (
        <p className="proposition-resultat">
          {t.ws.propositionCree}{' '}
          <Link to={cree.module}>{t.ws.propositionOuvrir}</Link>
        </p>
      ) : (
        <div className="proposition-actions">
          <button
            type="button"
            className="btn-principal"
            onClick={() => void confirmer()}
            disabled={etat === 'envoi'}
          >
            {etat === 'envoi' ? t.ws.propositionEnvoi : t.ws.propositionConfirmer}
          </button>
          <button
            type="button"
            className="btn-fantome"
            onClick={() => setEtat('ignore')}
            disabled={etat === 'envoi'}
          >
            {t.ws.propositionIgnorer}
          </button>
        </div>
      )}
      {erreur && (
        <p className="proposition-erreur" role="status">
          {erreur}
        </p>
      )}
    </aside>
  );
};
