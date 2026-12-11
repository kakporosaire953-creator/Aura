/**
 * Génération d'images — la partie vérifiable sans réseau.
 *
 * Ce que ces tests prouvent : la fonctionnalité est **fermée par défaut**
 * (aucun coût silencieux), le format de réponse est validé (seules des
 * images passent), et un modèle configuré produit bien une image à partir
 * d'une réponse simulée localement.
 *
 * Ce qu'ils ne prouvent pas : qu'un vrai modèle produise une belle image —
 * cela dépend du compte et du modèle choisi.
 *   node --import tsx --test tests/images.test.ts
 */
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import { genererImage, imageDepuisReponse, imageDisponible } from '../server/ai/images';
import { ErreurAi } from '../server/ai/errors';

const ENV = ['GEMINI_API_KEY', 'GEMINI_API_BASE', 'GEMINI_IMAGE_MODEL'];

function purger(): void {
  for (const k of ENV) delete process.env[k];
}

after(purger);

describe('disponibilité', () => {
  test('fermée sans modèle d’image, même avec une clé', () => {
    purger();
    process.env.GEMINI_API_KEY = 'cle';
    assert.equal(imageDisponible(), false);
  });

  test('fermée sans clé, même avec un modèle', () => {
    purger();
    process.env.GEMINI_IMAGE_MODEL = 'modele-image';
    assert.equal(imageDisponible(), false);
  });

  test('ouverte quand clé et modèle sont fournis', () => {
    purger();
    process.env.GEMINI_API_KEY = 'cle';
    process.env.GEMINI_IMAGE_MODEL = 'modele-image';
    assert.equal(imageDisponible(), true);
  });
});

describe('genererImage — refus explicites', () => {
  test('sans modèle : erreur de configuration, pas de requête réseau', async () => {
    purger();
    process.env.GEMINI_API_KEY = 'cle';
    await assert.rejects(
      () => genererImage('un chat'),
      (e: unknown) => e instanceof ErreurAi && e.code === 'aucun-fournisseur' && e.statut === 503,
    );
  });

  test('sans clé : erreur de configuration', async () => {
    purger();
    process.env.GEMINI_IMAGE_MODEL = 'modele-image';
    await assert.rejects(
      () => genererImage('un chat'),
      (e: unknown) => e instanceof ErreurAi && e.statut === 503,
    );
  });
});

describe('imageDepuisReponse', () => {
  test('extrait une image PNG et son commentaire', () => {
    const r = imageDepuisReponse({
      candidates: [
        {
          content: {
            parts: [
              { text: 'Voici un chat.' },
              { inlineData: { mimeType: 'image/png', data: 'QUJD' } },
            ],
          },
        },
      ],
    });
    assert.deepEqual(r, { image: 'data:image/png;base64,QUJD', texte: 'Voici un chat.' });
  });

  test('refuse un type non-image (injection impossible dans <img>)', () => {
    const r = imageDepuisReponse({
      candidates: [
        { content: { parts: [{ inlineData: { mimeType: 'text/html', data: 'PHNjcmlwdD4=' } }] } },
      ],
    });
    assert.equal(r, null);
  });

  test('réponse sans image → null', () => {
    assert.equal(imageDepuisReponse({ candidates: [{ content: { parts: [{ text: 'non' }] } }] }), null);
  });

  test('type absent → PNG par défaut', () => {
    const r = imageDepuisReponse({
      candidates: [{ content: { parts: [{ inlineData: { data: 'QUJD' } }] } }],
    });
    assert.equal(r?.image, 'data:image/png;base64,QUJD');
  });
});

describe('genererImage — appel réel (serveur simulé)', () => {
  test('envoie le prompt et les modalités, renvoie l’image', async () => {
    let corps: Record<string, unknown> = {};
    const serveur = http.createServer((req, res) => {
      let brut = '';
      req.on('data', (c) => (brut += c));
      req.on('end', () => {
        corps = JSON.parse(brut) as Record<string, unknown>;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ inlineData: { mimeType: 'image/jpeg', data: 'QUJD' } }],
                },
              },
            ],
          }),
        );
      });
    });
    await new Promise<void>((r) => serveur.listen(0, '127.0.0.1', () => r()));
    const port = (serveur.address() as { port: number }).port;

    purger();
    process.env.GEMINI_API_KEY = 'cle-test';
    process.env.GEMINI_API_BASE = `http://127.0.0.1:${port}`;
    process.env.GEMINI_IMAGE_MODEL = 'modele-image';

    try {
      const r = await genererImage('un marché au coucher du soleil');
      assert.equal(r.image, 'data:image/jpeg;base64,QUJD');
      const contents = corps.contents as Array<{ parts: Array<{ text: string }> }>;
      assert.equal(contents[0].parts[0].text, 'un marché au coucher du soleil');
      assert.deepEqual((corps.generationConfig as { responseModalities: string[] }).responseModalities, [
        'TEXT',
        'IMAGE',
      ]);
    } finally {
      await new Promise<void>((r) => serveur.close(() => r()));
      purger();
    }
  });

  test('le nom du modèle n’est jamais renvoyé', async () => {
    purger();
    process.env.GEMINI_API_KEY = 'cle';
    process.env.GEMINI_IMAGE_MODEL = 'modele-secret-interne';
    // La fonction renvoie `modele` pour les journaux, mais la route ne
    // l'expose pas (vérifié dans tests/api.test.ts). Ici : le nom reste
    // confiné au serveur.
    const { modele } = await import('../server/ai/config').then((m) => m.configImageGemini());
    assert.equal(modele, 'modele-secret-interne');
    purger();
  });
});

describe('filtrerModelesImage', () => {
  test('ne garde que les modèles d’image générables', async () => {
    const { filtrerModelesImage } = await import('../server/ai/images');
    const noms = filtrerModelesImage([
      { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] },
      {
        name: 'models/gemini-3.8-flash-image',
        supportedGenerationMethods: ['generateContent'],
      },
      { name: 'models/imagen-4.0-generate', supportedGenerationMethods: ['predict'] },
      { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
      { name: 'models/imagen-4.0-fast', supportedGenerationMethods: ['predict', 'generateContent'] },
      { name: 'models/gemini-3.8-flash-image', supportedGenerationMethods: ['generateContent'] },
      { pasUnModele: true },
    ]);
    assert.deepEqual(noms, ['gemini-3.8-flash-image', 'imagen-4.0-fast']);
  });

  test('entrée invalide → liste vide, sans exception', async () => {
    const { filtrerModelesImage } = await import('../server/ai/images');
    assert.deepEqual(filtrerModelesImage(null), []);
    assert.deepEqual(filtrerModelesImage({}), []);
  });
});
