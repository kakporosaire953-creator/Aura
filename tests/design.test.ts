/**
 * Discipline visuelle — ce qui doit rester vrai après chaque retouche.
 *
 * Trois garanties, mesurables :
 *  1. **Contraste** : les couples texte/fond réellement utilisés atteignent
 *     le seuil WCAG AA (4,5:1 pour le texte courant, 3:1 pour le grand
 *     texte et les éléments non textuels). Un joli gris trop clair est un
 *     défaut d'accessibilité, pas un choix.
 *  2. **Palette** : plus aucun vert acide, jaune vif ni orange fluo dans le
 *     code — ces teintes ne vivaient que dans le logo et les dégradés.
 *  3. **Matière** : le logo officiel n'est jamais retouché dans le fichier ;
 *     seule sa présentation est atténuée (filtre CSS).
 *
 * Ce test ne juge pas le goût. Il empêche le retour mécanique de ce qu'on
 * vient de retirer.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const RACINE = path.join(import.meta.dirname, '..');
const css = readFileSync(path.join(RACINE, 'src/index.css'), 'utf8');

function jeton(nom: string, bloc = ':root'): string {
  const debut = css.indexOf(bloc);
  assert.ok(debut >= 0, `bloc ${bloc} introuvable`);
  const fin = css.indexOf('}', debut);
  const contenu = css.slice(debut, fin);
  const m = new RegExp(`--${nom}:\\s*(#[0-9a-fA-F]{6})`).exec(contenu);
  assert.ok(m, `jeton --${nom} introuvable dans ${bloc}`);
  return m[1];
}

function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contraste(a: string, b: string): number {
  const [la, lb] = [luminance(a), luminance(b)];
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

describe('Contraste (WCAG AA)', () => {
  test('texte courant sur papier et sur encre', () => {
    const paires: [string, string, string][] = [
      ['encre', 'encre', 'ivoire'],
      ['encre-2', 'encre-2', 'ivoire'],
      ['encre-3', 'encre-3', 'ivoire'],
      ['vert-profond', 'vert-profond', 'ivoire'],
      ['papier sur encre', 'papier', 'encre'],
      ['laiton', 'or', 'ivoire'],
    ];
    for (const [nom, a, b] of paires) {
      const ratio = contraste(jeton(a), jeton(b));
      assert.ok(ratio >= 4.5, `${nom} : ${ratio.toFixed(2)}:1 < 4,5:1`);
    }
  });

  test('thème sombre : texte et accent restent lisibles', () => {
    const paires: [string, string, string][] = [
      ['encre', 'encre', 'ivoire'],
      ['encre-3', 'encre-3', 'ivoire'],
      ['vert', 'vert', 'papier'],
      ['or', 'or', 'papier'],
    ];
    for (const [nom, a, b] of paires) {
      const ratio = contraste(jeton(a, "[data-theme='dark']"), jeton(b, "[data-theme='dark']"));
      assert.ok(ratio >= 4.5, `sombre — ${nom} : ${ratio.toFixed(2)}:1 < 4,5:1`);
    }
  });

  test('l’accent sur les sections sombres dépasse 4,5:1', () => {
    const accent = /\.galerie-section\s*{[^}]*--accent-titre:\s*(#[0-9a-fA-F]{6})/.exec(css)?.[1];
    assert.ok(accent, 'accent de titre des sections sombres introuvable');
    const ratio = contraste(accent, jeton('encre'));
    assert.ok(ratio >= 4.5, `accent sombre : ${ratio.toFixed(2)}:1`);
  });
});

describe('Palette resserrée', () => {
  const FICHIERS = (dossier: string): string[] =>
    readdirSync(dossier).flatMap((nom) => {
      const complet = path.join(dossier, nom);
      if (statSync(complet).isDirectory()) return FICHIERS(complet);
      return /\.(css|tsx?|ts)$/.test(nom) ? [complet] : [];
    });

  test('aucun vert acide, jaune vif ni orange fluo ne subsiste', () => {
    const interdits = ['#a5e838', '#43bc2c', '#eacb37', '#f4e07a', '#ff790d', '#e85d00', '#ff9a3d'];
    const coupables: string[] = [];
    for (const fichier of [...FICHIERS(path.join(RACINE, 'src')), path.join(RACINE, 'public/sw.js')]) {
      const contenu = readFileSync(fichier, 'utf8').toLowerCase();
      for (const teinte of interdits) {
        if (contenu.includes(teinte)) coupables.push(`${path.relative(RACINE, fichier)} → ${teinte}`);
      }
    }
    assert.deepEqual(coupables, [], `teintes retirées réapparues :\n${coupables.join('\n')}`);
  });

  test('le dégradé « ruban » n’a plus que des teintes vertes', () => {
    const ruban = /--ruban:\s*([^;]+);/.exec(css)?.[1] ?? '';
    const teintes = ruban.match(/#[0-9a-fA-F]{6}/g) ?? [];
    assert.ok(teintes.length >= 2, 'dégradé introuvable');
    for (const hex of teintes) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      assert.ok(g > r && g > b, `${hex} n’est pas une teinte verte`);
    }
  });
});

describe('Logo et matière', () => {
  test('le fichier du logo n’est pas modifié : seule la présentation est atténuée', () => {
    const svg = readFileSync(path.join(RACINE, 'public/assets/aura-symbol.svg'), 'utf8');
    // Le logo officiel garde ses trois teintes d'origine.
    // Le fichier garde sa richesse d'origine : il n'a pas été recoloré avec
    // la palette de l'interface.
    assert.ok(svg.toUpperCase().includes('#A5E838'), 'vert d’origine absent du logo');
    assert.ok(!svg.toLowerCase().includes('#2f6b4b'), 'le fichier du logo a été recoloré');
    const distinctes = new Set(svg.match(/#[0-9a-fA-F]{6}/g) ?? []);
    assert.ok(distinctes.size >= 8, `le logo a perdu sa richesse chromatique (${distinctes.size} teintes)`);

    const composant = readFileSync(path.join(RACINE, 'src/components/brand/AuraLogo.tsx'), 'utf8');
    assert.match(composant, /filter:\s*'saturate\(0\.8\) brightness\(0\.92\)'/, 'le logo affiché doit être atténué');
    assert.ok(!/rgba\(234, 203, 55/.test(composant), 'plus de halo doré autour du logo');
  });

  test('les anciens bandeaux défilants ne sont plus rendus', () => {
    const page = readFileSync(path.join(RACINE, 'src/pages/LandingPage.tsx'), 'utf8');
    assert.ok(!page.includes('BandeauLogos'), 'le mur de logos fournisseurs doit disparaître');
    assert.ok(!page.includes('simple-icons'), 'aucune dépendance aux marques de fournisseurs');
    assert.ok(page.includes('index-editorial'), 'l’index éditorial remplace le défilé');
  });
});
