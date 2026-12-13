/**
 * API v1 — exécution d'une action Workspace **confirmée** par l'utilisateur.
 *
 * Rien ici n'est déclenché par le modèle : la route n'existe que pour une
 * proposition que la personne a explicitement validée dans l'interface.
 *
 * Trois garanties :
 *  1. **validation stricte** : type connu, champs connus, longueurs bornées —
 *     le client ne dicte pas la forme des données ;
 *  2. **idempotence** : un même identifiant de proposition ne crée qu'un seul
 *     objet, même si le bouton est cliqué deux fois ;
 *  3. **propriété** : tout est écrit dans l'entrepôt du compte authentifié,
 *     jamais dans celui d'un autre.
 */
import express from 'express';
import { authRequise, asyncRoute, invalide, limiteParCompte, type ReqV1 } from './middlewares.js';
import { nouvelId } from '../db/entrepots.js';
import { ACTIONS, estTypeAction, validerEntrees } from '../intelligence/actions.js';
import type { Creation, Mission, Projet } from '../db/types.js';

export function createRoutesActions(): express.Router {
  const a = express.Router();
  a.use(authRequise);
  a.use(limiteParCompte(20, 5 * 60 * 1000));

  a.post(
    '/:type',
    asyncRoute(async (req, res) => {
      const r = req as ReqV1;
      const type = req.params.type;
      if (!estTypeAction(type)) {
        invalide(res, { action: 'type-inconnu' });
        return;
      }
      const corps = (req.body ?? {}) as Record<string, unknown>;

      // Identifiant d'idempotence fourni par la proposition affichée.
      const propositionId =
        typeof corps.propositionId === 'string' && corps.propositionId.length <= 80
          ? corps.propositionId
          : '';
      if (!propositionId) {
        invalide(res, { propositionId: 'requis' });
        return;
      }

      const validation = validerEntrees(type, corps.inputs);
      if (!validation.ok) {
        invalide(res, { inputs: validation.erreur });
        return;
      }
      const inputs = validation.inputs;
      const maintenant = new Date().toISOString();

      /* ── Mission ─────────────────────────────────────────────────── */
      if (type === 'creer_mission') {
        const existante = (await r.donnees!.missions()).find((m) => m.actionId === propositionId);
        if (existante) {
          res.status(200).json({ action: type, module: ACTIONS[type].module, objet: existante, deja: true });
          return;
        }
        const mission: Mission = {
          id: nouvelId('mis'),
          userId: r.compte!.id,
          projectId: null,
          titre: inputs.titre,
          description: inputs.description ?? '',
          priorite: 'moyenne',
          statut: 'a_faire',
          echeance: null,
          ordre: 0,
          sousTaches: [],
          notes: '',
          cree: maintenant,
          maj: maintenant,
          actionId: propositionId,
        } as Mission;
        const creee = await r.donnees!.creerMission(mission);
        await r.donnees!.enregistrerEvenement({
          id: nouvelId('evt'),
          genre: 'autre',
          cree: maintenant,
          meta: { action: type, propositionId },
        });
        res.status(201).json({ action: type, module: ACTIONS[type].module, objet: creee, deja: false });
        return;
      }

      /* ── Projet ──────────────────────────────────────────────────── */
      if (type === 'creer_projet') {
        const existant = (await r.donnees!.projets({ inclureArchives: true })).find(
          (p) => p.actionId === propositionId,
        );
        if (existant) {
          res.status(200).json({ action: type, module: ACTIONS[type].module, objet: existant, deja: true });
          return;
        }
        const projet: Projet = {
          id: nouvelId('prj'),
          userId: r.compte!.id,
          nom: inputs.nom,
          description: '',
          objectif: inputs.objectif ?? '',
          categorie: '',
          statut: 'actif',
          instructions: '',
          cree: maintenant,
          maj: maintenant,
          actionId: propositionId,
        } as Projet;
        const cree = await r.donnees!.creerProjet(projet);
        await r.donnees!.enregistrerEvenement({
          id: nouvelId('evt'),
          genre: 'autre',
          cree: maintenant,
          meta: { action: type, propositionId },
        });
        res.status(201).json({ action: type, module: ACTIONS[type].module, objet: cree, deja: false });
        return;
      }

      /* ── Brouillon Studio ────────────────────────────────────────── */
      const existante = (await r.donnees!.creations()).find((c) => c.actionId === propositionId);
      if (existante) {
        res.status(200).json({ action: type, module: ACTIONS[type].module, objet: existante, deja: true });
        return;
      }
      const brouillon: Creation = {
        id: nouvelId('job'),
        userId: r.compte!.id,
        projectId: null,
        type: 'document',
        titre: inputs.titre,
        instruction: inputs.instruction,
        // Volontairement sans génération : le brouillon ne consomme aucun
        // quota et n'affirme aucun contenu. Studio rédige à la première
        // révision, quand la personne le décide.
        statut: 'en_attente',
        erreur: null,
        versions: [],
        cree: maintenant,
        maj: maintenant,
        actionId: propositionId,
      } as Creation;
      const cree = await r.donnees!.creerCreation(brouillon);
      await r.donnees!.enregistrerEvenement({
        id: nouvelId('evt'),
        genre: 'creation',
        cree: maintenant,
        meta: { action: type, propositionId },
      });
      res.status(201).json({ action: type, module: ACTIONS[type].module, objet: cree, deja: false });
    }),
  );

  return a;
}
