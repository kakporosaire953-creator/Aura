/**
 * Capture caméra et écran — ce qui se teste sans matériel.
 *
 * jsdom n'a ni caméra ni écran : ces tests ne prouvent pas qu'une photo est
 * belle. Ils vérifient les décisions qui comptent : ne pas ouvrir un flux
 * quand l'API manque, classer un refus sans casser la page, couper réellement
 * les pistes (sinon la caméra reste allumée), et ne jamais produire une image
 * de taille nulle.
 */
import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installerNavigateur, fermerNavigateur } from './support/dom';

installerNavigateur('https://aura.test/chat');

const {
  dimensionsCapture,
  captureDisponible,
  ecranDisponible,
  capturePossible,
  ouvrirCamera,
  ouvrirEcran,
  arreterFlux,
  imageDepuisVideo,
} = await import('../src/app/capture');

type Piste = { stopped: number; stop: () => void; kind: string };
function fluxFactice(): { flux: MediaStream; pistes: Piste[] } {
  const pistes: Piste[] = [
    { stopped: 0, kind: 'video', stop() { this.stopped++; } },
    { stopped: 0, kind: 'video', stop() { this.stopped++; } },
  ];
  const flux = {
    getTracks: () => pistes,
    getVideoTracks: () => pistes,
  } as unknown as MediaStream;
  return { flux, pistes };
}

function poserMediaDevices(valeur: unknown): void {
  Object.defineProperty(navigator, 'mediaDevices', { value: valeur, configurable: true });
}

afterEach(() => {
  Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
});

/* ───────────────────────── Géométrie ───────────────────────── */

describe('Dimensions de l’image', () => {
  test('une grande photo est ramenée à 1280 px sans déformation', () => {
    assert.deepEqual(dimensionsCapture(1920, 1080), { largeur: 1280, hauteur: 720 });
    assert.deepEqual(dimensionsCapture(1080, 1920), { largeur: 720, hauteur: 1280 });
  });

  test('une petite image n’est jamais agrandie', () => {
    assert.deepEqual(dimensionsCapture(800, 600), { largeur: 800, hauteur: 600 });
    assert.deepEqual(dimensionsCapture(300, 200, 1280), { largeur: 300, hauteur: 200 });
  });

  test('une mesure absurde ne produit pas une image vide', () => {
    assert.deepEqual(dimensionsCapture(0, 0), { largeur: 1, hauteur: 1 });
    assert.deepEqual(dimensionsCapture(Number.NaN, Number.NaN), { largeur: 1, hauteur: 1 });
  });
});

/* ───────────────────────── API absente ───────────────────────── */

describe('API absente', () => {
  test('sans mediaDevices, rien n’est proposé et rien ne plante', async () => {
    poserMediaDevices(undefined);
    assert.equal(captureDisponible(), false);
    assert.equal(ecranDisponible(), false);
    assert.equal(capturePossible(), false);
    const r = await ouvrirCamera();
    assert.equal(r.flux, null);
    assert.equal(r.erreur, 'indisponible');
    const e = await ouvrirEcran();
    assert.equal(e.erreur, 'indisponible');
  });

  test('un navigateur qui n’a que la caméra ne promet pas l’écran', () => {
    poserMediaDevices({ getUserMedia: async () => fluxFactice().flux });
    assert.equal(captureDisponible(), true);
    assert.equal(ecranDisponible(), false);
    assert.equal(capturePossible(), true);
  });
});

/* ───────────────────────── Obtention du flux ───────────────────────── */

describe('Obtention du flux', () => {
  test('la caméra est demandée sans son, et le flux obtenu est utilisable', async () => {
    const { flux } = fluxFactice();
    let contraintes: unknown = null;
    poserMediaDevices({
      getUserMedia: async (c: unknown) => {
        contraintes = c;
        return flux;
      },
    });
    const r = await ouvrirCamera();
    assert.equal(r.erreur, null);
    assert.equal(r.flux, flux);
    assert.deepEqual(contraintes, {
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
  });

  test('un refus est classé « refus », pas « inconnu »', async () => {
    poserMediaDevices({
      getUserMedia: async () => {
        const e = new Error('denied');
        e.name = 'NotAllowedError';
        throw e;
      },
    });
    assert.equal((await ouvrirCamera()).erreur, 'refus');
  });

  test('une caméra absente est classée « indisponible »', async () => {
    poserMediaDevices({
      getUserMedia: async () => {
        const e = new Error('none');
        e.name = 'NotFoundError';
        throw e;
      },
    });
    assert.equal((await ouvrirCamera()).erreur, 'indisponible');
  });
});

/* ───────────────────────── Extinction ───────────────────────── */

describe('Extinction', () => {
  test('toutes les pistes sont arrêtées — pas seulement la première', () => {
    const { flux, pistes } = fluxFactice();
    arreterFlux(flux);
    assert.deepEqual(pistes.map((p) => p.stopped), [1, 1]);
  });

  test('un flux nul ne provoque rien', () => {
    assert.doesNotThrow(() => arreterFlux(null));
    assert.doesNotThrow(() => arreterFlux(undefined));
  });
});

/* ───────────────────────── Image ───────────────────────── */

describe('Image', () => {
  test('aucune image n’est produite si la vidéo n’a pas de dimensions', () => {
    const video = { videoWidth: 0, videoHeight: 0 } as HTMLVideoElement;
    assert.equal(imageDepuisVideo(video), null);
  });
});

fermerNavigateur();
