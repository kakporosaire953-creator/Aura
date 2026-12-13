/**
 * Phase 2 — fondations linguistiques.
 *
 * Ce que ces tests protègent :
 *  - aucune capacité n'est déclarée sur la seule base d'un code de langue ;
 *  - la détection rend une langue **probable**, avec son incertitude ;
 *  - la normalisation ne détruit jamais un caractère fon (ɖ, ɛ, ɔ) ni un ton ;
 *  - fr/en restent stables, et le Fon n'est pas annoncé comme maîtrisé ;
 *  - l'endpoint public ne fuit aucun secret et n'invente aucun statut.
 */
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

const dossier = mkdtempSync(path.join(tmpdir(), 'aura-langue-'));
process.env.AURA_AI_PROVIDER = 'mock';
process.env.AURA_DATA_DIR = dossier;
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;

const { detecterLangue } = await import('../server/language/detect');
const { normaliserLangue, contientCaracteresSensibles } = await import('../server/language/normalize');
const {
  LANGUES,
  ORDRE_LANGUES,
  languesPour,
  languesSelectionnables,
  registrePublic,
} = await import('../server/language/registry');
const { createApiApp } = await import('../server/api');

describe('Registre des langues', () => {
  test('chaque langue a un statut, un script et des limitations écrites', () => {
    for (const id of ORDRE_LANGUES) {
      const l = LANGUES[id];
      assert.equal(l.id, id);
      assert.ok(l.nom.fr && l.nom.en);
      assert.ok(l.script.length > 0);
      assert.ok(l.limitations.length > 0, `${id} doit déclarer ses limites`);
    }
  });

  test('aucune tâche n’est déclarée en production sans évaluation', () => {
    for (const id of ORDRE_LANGUES) {
      const l = LANGUES[id];
      for (const [tache, etat] of Object.entries(l.taches)) {
        if (etat === 'production' && l.statut !== 'production') {
          assert.fail(`${id}.${tache} est en production alors que la langue ne l'est pas`);
        }
      }
    }
  });

  test('le Fon est en préparation, sans aucune capacité promise', () => {
    const fon = LANGUES.fon;
    assert.equal(fon.statut, 'preparation');
    for (const etat of Object.values(fon.taches)) {
      assert.equal(etat, 'non-evalue');
    }
    assert.equal(fon.evaluations.length, 0);
  });

  test('seul fr/en sont sélectionnables', () => {
    assert.deepEqual(languesSelectionnables(), ['fr', 'en']);
  });

  test('la traduction en production ne liste que les langues réellement évaluées', () => {
    const langues = languesPour('traduction', 'production');
    assert.ok(langues.includes('fr') && langues.includes('en'));
    assert.ok(!langues.includes('fon'), 'aucune traduction Fon ne doit être promise');
  });
});

describe('Détection de langue', () => {
  test('le français courant est reconnu', () => {
    const d = detecterLangue('Comment obtenir un acte de naissance à la mairie ?');
    assert.equal(d.langue, 'fr');
    assert.ok(d.confiance > 0.5);
  });

  test('l’anglais courant est reconnu', () => {
    const d = detecterLangue('How can I get a birth certificate at the city hall?');
    assert.equal(d.langue, 'en');
  });

  test('le Fon est reconnu à ses caractères, pas à un code supposé', () => {
    const d = detecterLangue('Nɔ e wɛ nyi? Un ɖo na wa nu ɖo xwé tɔn mɛ.');
    assert.equal(d.langue, 'fon');
    assert.ok(d.raisons.includes('signal:caracteres-fon'));
  });

  test('l’incertitude est déclarée, jamais masquée', () => {
    const d = detecterLangue('un');
    assert.equal(d.incertain, true);
    assert.ok(d.confiance < 0.6);
  });

  test('un texte vide retombe sur le défaut, en le disant', () => {
    const d = detecterLangue('');
    assert.equal(d.langue, 'fr');
    assert.equal(d.incertain, true);
    assert.ok(d.raisons.includes('texte:vide'));
  });

  test('une langue forcée n’est jamais contredite', () => {
    const d = detecterLangue('How are you?', { forcee: 'fr' });
    assert.equal(d.langue, 'fr');
    assert.equal(d.confiance, 1);
  });

  test('les raisons ne contiennent aucun extrait du texte', () => {
    const phrase = 'Mon numéro est 01970000 et je veux un acte';
    const d = detecterLangue(phrase);
    assert.ok(!JSON.stringify(d).includes('01970000'));
  });
});

describe('Normalisation qui préserve l’écriture', () => {
  test('les caractères fon et les tons sont intacts', () => {
    const source = 'Fɔngbè ɖo nɔ̀ mɛ : ɖɛ̀ ɛ̀ ɔ̀';
    const n = normaliserLangue(source, 'fon');
    assert.equal(n.derive, source);
    assert.equal(n.cle, source.toLowerCase());
    for (const c of ['ɖ', 'ɛ', 'ɔ', 'ɔ̀']) {
      assert.ok(n.derive.includes(c), `le caractère ${c} a été perdu`);
    }
  });

  test('les guillemets et les espaces sont unifiés, pas les accents', () => {
    const n = normaliserLangue('  « Été »\t' + '  déjà  ', 'fr');
    assert.ok(n.derive.includes('déjà'), 'l’accent ne doit pas disparaître');
    assert.ok(!n.derive.includes('\t'));
    assert.ok(n.regles.some((r) => r.startsWith('version:')));
  });

  test('les caractères invisibles sont retirés, la longueur utile reste', () => {
    const n = normaliserLangue('bon\u200Bjour', 'fr');
    assert.equal(n.derive, 'bonjour');
    assert.ok(n.regles.includes('retrait:caracteres-invisibles'));
  });

  test('l’original est conservé tel quel', () => {
    const source = '  Un texte   avec espaces  ';
    const n = normaliserLangue(source, 'fr');
    assert.equal(n.original, source);
    assert.notEqual(n.derive, source);
  });

  test('la détection de caractères sensibles fonctionne', () => {
    assert.equal(contientCaracteresSensibles('ɖɛ'), true);
    assert.equal(contientCaracteresSensibles('de'), false);
  });
});

describe('Endpoint /languages', () => {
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
    rmSync(dossier, { recursive: true, force: true });
  });

  test('le registre public est lisible sans compte et ne fuit rien', async () => {
    const r = await fetch(`${base}/api/v1/languages`);
    assert.equal(r.status, 200);
    const json = (await r.json()) as {
      langues: Array<{ id: string; statut: string; taches: Record<string, string> }>;
      selectionnables: string[];
      traduction: string[];
    };
    assert.ok(json.langues.length >= 2);
    const fon = json.langues.find((l) => l.id === 'fon');
    assert.equal(fon?.statut, 'preparation');
    assert.deepEqual(json.selectionnables, ['fr', 'en']);
    assert.ok(!json.traduction.includes('fon'));
    assert.ok(!JSON.stringify(json).match(/clé|api[_-]?key|token/i));
  });

  test('le registre public correspond au registre interne', async () => {
    const r = await fetch(`${base}/api/v1/languages`);
    const json = (await r.json()) as { langues: Array<{ id: string }> };
    assert.deepEqual(
      json.langues.map((l) => l.id),
      registrePublic().map((l) => l.id),
    );
  });
});

describe('Langue de conversation ≠ langue de l’interface', () => {
  test('en préférence auto, c’est le texte écrit qui décide', async () => {
    const app = express();
    app.use('/api', createApiApp());
    const srv: Server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const adresse = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
    let cookie = '';
    const appel = async (route: string, corps?: unknown) => {
      const r = await fetch(`${adresse}${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
        body: JSON.stringify(corps ?? {}),
      });
      const set = r.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { statut: r.status, json: (await r.json().catch(() => ({}))) as Record<string, unknown> };
    };

    // Inscription (route historique sous /api).
    const reg = await appel('/api/auth/register', {
      email: 'langue@test.dev',
      password: 'motdepasse123',
      nom: 'Langue',
    });
    assert.equal(reg.statut, 201);

    const conv = await appel('/api/v1/conversations', {});
    const convId = (conv.json.conversation as { id: string }).id;
    const envoi = await appel(`/api/v1/conversations/${convId}/messages`, {
      contenu: 'How can I get a birth certificate at the city hall?',
      langue: 'fr', // interface française…
      stream: false,
    });
    assert.equal(envoi.statut, 200);

    const detail = await fetch(`${adresse}/api/v1/conversations/${convId}`, {
      headers: { Cookie: cookie },
    });
    const json = (await detail.json()) as { messages: Array<{ role: string; meta: Record<string, unknown> }> };
    const user = json.messages.find((m) => m.role === 'user')!;
    const langue = user.meta.langue as { retenue: string; detectee: string; incertain: boolean };
    assert.equal(langue.detectee, 'en');
    assert.equal(langue.retenue, 'en', '… mais la réponse suit la langue écrite');
    await new Promise<void>((res) => srv.close(() => res()));
  });
});
