/**
 * Refus d'accès au micro et à la caméra : nommer la vraie cause.
 *
 * Ces tests vérifient la *logique de diagnostic*, pas un vrai périphérique :
 * aucun navigateur n'est ici capable d'ouvrir un micro. Ce qu'ils prouvent :
 * chaque situation connue (application intégrée, iframe, http, blocage réel)
 * produit le bon message au lieu du « refusé » générique.
 *   node --import tsx --test tests/acces.test.ts
 */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { installerNavigateur, fermerNavigateur } from './support/dom';

let acces: typeof import('../src/app/acces');

before(async () => {
  installerNavigateur('https://aura.test/chat');
  acces = await import('../src/app/acces');
});

after(() => {
  fermerNavigateur();
});

/** Change l'agent utilisateur du faux navigateur. */
function avecAgent(ua: string): void {
  Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true });
}

function avecPermissions(
  reponse: { state: string } | 'erreur' | null,
): void {
  Object.defineProperty(navigator, 'permissions', {
    value:
      reponse === null
        ? undefined
        : {
            query: async () => {
              if (reponse === 'erreur') throw new Error('non géré');
              return reponse;
            },
          },
    configurable: true,
  });
}

function avecSecurite(securise: boolean | undefined): void {
  Object.defineProperty(window, 'isSecureContext', { value: securise, configurable: true });
}

const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

describe('navigateurIntegre', () => {
  test('reconnaît une WebView Android', () => {
    assert.equal(
      acces.navigateurIntegre(
        'Mozilla/5.0 (Linux; Android 13; SM-A125F; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36',
      ),
      true,
    );
  });

  test('reconnaît les navigateurs intégrés des applications', () => {
    for (const jeton of ['FBAN/FBIOS', 'FBAV/400.0', 'Instagram 320.0', 'WhatsApp/2.24', 'GSA/300.0']) {
      assert.equal(acces.navigateurIntegre(`Mozilla/5.0 ${jeton}`), true, jeton);
    }
  });

  test('laisse passer un vrai Chrome', () => {
    assert.equal(acces.navigateurIntegre(CHROME_ANDROID), false);
  });

  test('tolère un agent vide', () => {
    assert.equal(acces.navigateurIntegre(''), false);
  });
});

describe('causeRefusMedia', () => {
  test('adresse non sécurisée → contexte', async () => {
    avecSecurite(false);
    avecAgent(CHROME_ANDROID);
    assert.equal(await acces.causeRefusMedia('microphone'), 'contexte');
  });

  test('navigateur intégré → application', async () => {
    avecSecurite(true);
    avecAgent('Mozilla/5.0 (Linux; Android 14) FBAN/123');
    assert.equal(await acces.causeRefusMedia('microphone'), 'application');
  });

  test('permission refusée pour ce site → reglages', async () => {
    avecSecurite(true);
    avecAgent(CHROME_ANDROID);
    avecPermissions({ state: 'denied' });
    assert.equal(await acces.causeRefusMedia('camera'), 'reglages');
  });

  test('permission accordée mais refus quand même → inconnue', async () => {
    avecSecurite(true);
    avecAgent(CHROME_ANDROID);
    avecPermissions({ state: 'granted' });
    assert.equal(await acces.causeRefusMedia('microphone'), 'inconnue');
  });

  test('API Permissions absente ou en erreur → inconnue, sans planter', async () => {
    avecSecurite(true);
    avecAgent(CHROME_ANDROID);
    avecPermissions(null);
    assert.equal(await acces.causeRefusMedia('microphone'), 'inconnue');
    avecPermissions('erreur');
    assert.equal(await acces.causeRefusMedia('camera'), 'inconnue');
  });
});

describe('microAccessible', () => {
  test('micro ouvert puis refermé aussitôt', async () => {
    let arrets = 0;
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: async () => ({
          getTracks: () => [{ stop: () => void (arrets += 1) }],
        }),
      },
      configurable: true,
    });
    assert.equal(await acces.microAccessible(), true);
    assert.equal(arrets, 1, 'la piste doit être coupée immédiatement');
  });

  test('micro refusé par le moteur → false', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: async () => {
          throw new Error('NotAllowedError');
        },
      },
      configurable: true,
    });
    assert.equal(await acces.microAccessible(), false);
  });

  test('API absente → false, sans exception', async () => {
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
    assert.equal(await acces.microAccessible(), false);
  });
});

describe('messageRefus', () => {
  const textes = {
    refusApplication: 'A',
    refusCadre: 'B',
    refusContexte: 'C',
    refusReglages: 'D',
    refusInconnu: 'E',
  };

  test('chaque cause a son texte', () => {
    assert.equal(acces.messageRefus('application', textes), 'A');
    assert.equal(acces.messageRefus('cadre', textes), 'B');
    assert.equal(acces.messageRefus('contexte', textes), 'C');
    assert.equal(acces.messageRefus('reglages', textes), 'D');
    assert.equal(acces.messageRefus('inconnue', textes), 'E');
  });
});
