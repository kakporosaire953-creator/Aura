/**
 * Phase 6 — propositions d'action et exécution confirmée.
 *
 * Ce que ces tests protègent :
 *  - une proposition n'est **jamais** exécutée par le simple fait d'écrire
 *    dans le chat : la base ne bouge pas avant confirmation ;
 *  - une demande ambiguë, de code ou purement conversationnelle ne propose
 *    rien (une proposition inutile est déjà du bruit) ;
 *  - la route d'exécution refuse un type inconnu, un champ inconnu, un champ
 *    trop long, et n'écrit que dans le compte authentifié ;
 *  - deux clics sur « Confirmer » ne créent qu'un objet.
 */
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';

const dossier = mkdtempSync(path.join(tmpdir(), 'aura-actions-'));
process.env.AURA_DATA_DIR = dossier;
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;
process.env.AURA_AI_PROVIDER = 'mock';

const { detecterIntention } = await import('../server/intelligence/intent');
const { proposerAction, validerEntrees, estTypeAction } = await import('../server/intelligence/actions');
const { createApiApp } = await import('../server/api');

let serveur: Server;
let base = '';

before(async () => {
  const app = express();
  app.use('/api', createApiApp());
  await new Promise<void>((resolve) => {
    serveur = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
});

after(async () => {
  await new Promise<void>((res) => serveur.close(() => res()));
  await new Promise<void>((res) => serveur.close(() => res()));
  rmSync(dossier, { recursive: true, force: true });
});

function client() {
  let cookie = '';
  return async (
    methode: string,
    route: string,
    corps?: unknown,
  ): Promise<{ statut: number; json: Record<string, unknown> }> => {
    // `/auth/*` vit sous `/api` (routes historiques) ; les routes déjà
    // versionnées (`/v1/...`) ne reçoivent pas de second préfixe.
    const url = route.startsWith('/auth')
      ? `${base}/api${route}`
      : route.startsWith('/v1')
        ? `${base}/api${route}`
        : `${base}/api/v1${route}`;
    const r = await fetch(url, {
      method: methode,
      headers: {
        'Content-Type': 'application/json',
        ...(cookie ? { cookie } : {}),
      },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    });
    const brut = r.headers.get('set-cookie');
    if (brut) cookie = brut.split(';')[0];
    const texte = await r.text();
    return { statut: r.status, json: texte ? JSON.parse(texte) : {} };
  };
}

describe('Génération de proposition', () => {
  const cas = (question: string, mode?: string) =>
    proposerAction({ question, detection: detecterIntention({ question, mode: mode as never }), mode });

  test('une planification propose une mission, sans rien écrire', () => {
    const p = cas('Organise le lancement de ma boutique en étapes');
    assert.ok(p, 'une proposition était attendue');
    assert.equal(p!.type, 'creer_mission');
    assert.equal(p!.requiresConfirmation, true);
    assert.equal(p!.impact, 'reversible');
    assert.ok(p!.inputs.titre.length > 0 && p!.inputs.titre.length <= 160);
    assert.match(p!.id, /^prop-/);
  });

  test('une demande de rédaction propose un brouillon Studio', () => {
    const p = cas('Rédige un rapport de deux pages sur la filière coton');
    assert.equal(p?.type, 'creer_creation');
    assert.ok(p!.inputs.instruction.includes('coton'));
  });

  test('une demande explicite de projet propose un projet', () => {
    const p = cas('Crée un projet pour ma boutique de tissus à Cotonou');
    assert.equal(p?.type, 'creer_projet');
    assert.ok(p!.inputs.nom.length > 0);
  });

  test('une demande ambiguë, du code ou une salutation ne proposent rien', () => {
    for (const q of ['ok', '?', 'Bonjour', 'Corrige ce bug dans mon script Python']) {
      assert.equal(cas(q), null, `aucune proposition ne doit sortir de « ${q} »`);
    }
  });

  test('le mode code coupe la proposition même sur un texte évocateur', () => {
    const p = cas('Rédige un rapport sur la filière coton', 'code');
    assert.equal(p, null);
  });

  test('la proposition est déterministe : même demande, même identifiant', () => {
    const a = cas('Organise le lancement de ma boutique en étapes');
    const b = cas('Organise le lancement de ma boutique en étapes');
    assert.equal(a?.id, b?.id);
  });
});

describe('Validation stricte des entrées', () => {
  test('un champ inconnu est refusé', () => {
    const v = validerEntrees('creer_mission', { titre: 'Faire', projectId: 'autre' });
    assert.equal(v.ok, false);
  });

  test('un champ trop long est refusé', () => {
    const v = validerEntrees('creer_mission', { titre: 'x'.repeat(200) });
    assert.equal(v.ok, false);
  });

  test('un champ obligatoire absent est refusé', () => {
    const v = validerEntrees('creer_creation', { titre: 'Rapport' });
    assert.equal(v.ok, false);
  });

  test('un type inconnu n’est pas une action', () => {
    assert.equal(estTypeAction('supprimer_tout'), false);
    assert.equal(estTypeAction('creer_mission'), true);
  });
});

describe('Exécution : la base ne bouge qu’après confirmation', () => {
  // Un seul compte pour toute la suite : l'inscription est limitée par IP, et
  // créer cinq comptes ici testerait la limite, pas les actions.
  let c: ReturnType<typeof client>;

  before(async () => {
    c = client();
    const r = await c('POST', '/auth/register', {
      email: 'actions@test.dev',
      password: 'motdepasse123',
      nom: 'Actions',
    });
    assert.equal(r.statut, 201);
  });

  const demander = async (contenu: string) => {
    const conv = await c('POST', '/v1/conversations', {});
    const convId = (conv.json.conversation as { id: string }).id;
    const r = await c('POST', `/v1/conversations/${convId}/messages`, { contenu, stream: false });
    assert.equal(r.statut, 200);
    return (
      r.json.reponse as { meta: { proposition?: { id: string; type: string; inputs: Record<string, string> } } }
    ).meta.proposition;
  };

  const nbMissions = async (): Promise<number> => {
    const r = await c('GET', '/v1/missions');
    return (r.json.missions as unknown[]).length;
  };

  test('le chat produit une proposition mais n’écrit aucune mission', async () => {
    const avant = await nbMissions();
    const proposition = await demander('Organise le lancement de ma boutique en étapes');
    assert.ok(proposition, 'la réponse doit porter une proposition');
    assert.equal(proposition!.type, 'creer_mission');
    assert.equal(await nbMissions(), avant, 'aucune écriture avant confirmation');
  });

  test('la confirmation crée une mission, une seule fois', async () => {
    const proposition = await demander('Organise le lancement de ma boutique en étapes');
    const avant = await nbMissions();

    const premier = await c('POST', '/v1/actions/creer_mission', {
      propositionId: proposition!.id,
      inputs: proposition!.inputs,
    });
    assert.equal(premier.statut, 201);
    assert.equal(premier.json.deja, false);

    // Double clic : même objet, aucune seconde mission.
    const second = await c('POST', '/v1/actions/creer_mission', {
      propositionId: proposition!.id,
      inputs: proposition!.inputs,
    });
    assert.equal(second.statut, 200);
    assert.equal(second.json.deja, true);
    assert.equal(
      (second.json.objet as { id: string }).id,
      (premier.json.objet as { id: string }).id,
    );
    assert.equal(await nbMissions(), avant + 1);
  });

  test('un brouillon Studio est créé sans consommer de génération', async () => {
    const r = await c('POST', '/v1/actions/creer_creation', {
      propositionId: 'prop-test-brouillon',
      inputs: { titre: 'Rapport coton', instruction: 'Rédige un rapport sur la filière coton' },
    });
    assert.equal(r.statut, 201);
    const objet = r.json.objet as { statut: string; versions: unknown[] };
    assert.equal(objet.statut, 'en_attente');
    assert.deepEqual(objet.versions, []);
  });

  test('un champ inconnu est refusé par la route, sans rien écrire', async () => {
    const avant = await nbMissions();
    const r = await c('POST', '/v1/actions/creer_mission', {
      propositionId: 'prop-champ',
      inputs: { titre: 'Test', userId: 'autre-compte' },
    });
    assert.equal(r.statut, 400);
    assert.equal(await nbMissions(), avant);
  });

  test('sans authentification, aucune action n’est possible', async () => {
    const r = await fetch(`${base}/api/v1/actions/creer_mission`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ propositionId: 'prop-anon', inputs: { titre: 'Test' } }),
    });
    assert.ok(r.status === 401 || r.status === 403, `statut inattendu : ${r.status}`);
  });
});
