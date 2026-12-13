/**
 * Qualité du référentiel — mesurée, pas supposée.
 *
 * Trois questions auxquelles ce fichier répond par des chiffres :
 *  1. sur un corpus de 13 fiches, la bonne fiche arrive-t-elle en tête ?
 *  2. la séparation documentaire / culturel tient-elle sans casser la recherche ?
 *  3. une source périmée est-elle signalée sans être silencieusement écartée ?
 *
 * Le corpus est un corpus **de test** (organisme « Test ») : il ne sert
 * jamais de connaissance réelle à l'application.
 */
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const dossier = mkdtempSync(path.join(tmpdir(), 'aura-savoir-qualite-'));
process.env.AURA_DATA_DIR = dossier;
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;

const { ingerer, changerStatut } = await import('../server/savoir/indexer');
const { rechercher, viderCacheRecherche } = await import('../server/savoir/recherche');
const { construireBloc } = await import('../server/savoir/rag');
const { mots, singulier } = await import('../server/savoir/texte');
const { ecrireRessource, lireRessource } = await import('../server/savoir/stockage');

after(() => rmSync(dossier, { recursive: true, force: true }));

const COMPLEMENT =
  ' Ce document de référence décrit la procédure, les pièces à fournir et les délais observés par les services concernés.';

type Fiche = {
  cle: string;
  domaine: 'administration' | 'entrepreneuriat' | 'culture' | 'geographie' | 'education' | 'statistiques' | 'institutions' | 'numerique';
  titre: string;
  texte: string;
  niveau?: 'A' | 'B' | 'C';
  referentiel?: 'documentaire' | 'culturel';
};

const FICHES: Fiche[] = [
  { cle: 'acte', domaine: 'administration', titre: 'Acte de naissance',
    texte: "L’acte de naissance est délivré par la mairie du lieu de naissance. Il faut présenter une pièce d’identité et le registre de déclaration. La copie intégrale et l’extrait avec filiation sont les deux formes disponibles. Le délai de délivrance varie selon la commune." },
  { cle: 'rccm', domaine: 'entrepreneuriat', titre: 'Immatriculation RCCM',
    texte: "La création d’une entreprise passe par le guichet unique de formalisation des entreprises. Le RCCM est délivré après dépôt du dossier. L’IFU est obtenu auprès de la direction des impôts. Une SARL exige un capital social et un gérant désigné." },
  { cle: 'fiscal', domaine: 'entrepreneuriat', niveau: 'B', titre: 'Régime fiscal des PME',
    texte: "Les petites et moyennes entreprises relèvent d’un régime fiscal simplifié. La taxe professionnelle synthétique remplace plusieurs impôts pour les petits chiffres d’affaires. Les déclarations se font mensuellement ou trimestriellement." },
  { cle: 'palais', domaine: 'culture', titre: 'Palais royaux d’Abomey',
    texte: "Les palais royaux d’Abomey sont inscrits au patrimoine mondial de l’UNESCO. Le royaume du Danxomè a marqué l’histoire de l’actuel Bénin. Les bas-reliefs racontent les règnes successifs." },
  { cle: 'vodun', domaine: 'culture', titre: 'Fête du vodun',
    texte: "La fête du vodun se tient chaque année à Ouidah et rassemble des pratiquants de toute la région. Les temples et la route de l’esclavage sont liés à cette tradition." },
  { cle: 'departements', domaine: 'geographie', titre: 'Départements du Bénin',
    texte: "Le Bénin compte douze départements, dont l’Atlantique, le Zou, le Borgou, l’Alibori, l’Atacora, le Couffo et l’Ouémé. Chaque département est divisé en communes et arrondissements." },
  { cle: 'cotonou', domaine: 'geographie', titre: 'Population de Cotonou',
    texte: "Cotonou est la capitale économique et la ville la plus peuplée du pays. Sa population dépasse le million d’habitants selon les projections. La ville abrite le port autonome." },
  { cle: 'universite', domaine: 'education', titre: 'Inscriptions universitaires',
    texte: "L’inscription à l’université se fait en ligne après la publication des résultats du baccalauréat. Les frais de scolarité varient selon le parcours. Les établissements délivrent les diplômes selon le système licence-master-doctorat." },
  { cle: 'bourse', domaine: 'education', titre: 'Bourses d’études',
    texte: "Les bourses sont attribuées sur critères sociaux et académiques. Le dossier comprend les relevés de notes et une attestation de ressources. Les montants sont versés par tranches." },
  { cle: 'passeport', domaine: 'administration', titre: 'Passeport biométrique',
    texte: "La demande de passeport se fait au centre d’enrôlement muni d’un acte de naissance et d’une pièce d’identité. Le retrait se fait après convocation. La durée de validité est de cinq ans." },
  { cle: 'chomage', domaine: 'statistiques', titre: 'Taux de chômage',
    texte: "Le taux de chômage est mesuré par l’institut national de la statistique. L’enquête emploi distingue le sous-emploi visible. Les chiffres sont publiés annuellement." },
  { cle: 'numerique', domaine: 'institutions', titre: 'Ministère du numérique',
    texte: "Le ministère chargé du numérique pilote la stratégie digitale et les infrastructures de connectivité. Il supervise l’autorité de régulation des communications électroniques." },
  { cle: 'fibre', domaine: 'numerique', niveau: 'B', titre: 'Déploiement de la fibre optique',
    texte: "Le déploiement de la fibre optique progresse dans les chefs-lieux. Les opérateurs partagent les infrastructures de transport. La couverture reste inégale en zone rurale." },
];

const QUESTIONS: { question: string; cible: string }[] = [
  { question: 'Comment obtenir un acte de naissance à la mairie ?', cible: 'acte' },
  { question: 'Quelles démarches pour immatriculer une SARL au RCCM ?', cible: 'rccm' },
  { question: 'Quel régime fiscal pour une petite entreprise ?', cible: 'fiscal' },
  { question: 'Quelle est l’histoire du royaume d’Abomey ?', cible: 'palais' },
  { question: 'Quand se tient la fête du vodun à Ouidah ?', cible: 'vodun' },
  { question: 'Combien de départements compte le Bénin ?', cible: 'departements' },
  { question: 'Quelle est la population de Cotonou ?', cible: 'cotonou' },
  { question: 'Comment s’inscrire à l’université après le baccalauréat ?', cible: 'universite' },
  { question: 'Comment obtenir une bourse d’études ?', cible: 'bourse' },
  { question: 'Quels documents faut-il pour un passeport biométrique ?', cible: 'passeport' },
  { question: 'Quel est le taux de chômage au Bénin ?', cible: 'chomage' },
  { question: 'Quel ministère gère le numérique ?', cible: 'numerique' },
  { question: 'Où en est la fibre optique au Bénin ?', cible: 'fibre' },
];

const ids = new Map<string, string>();

describe('Classement mesuré sur 13 fiches', () => {
  before(async () => {
    for (const fiche of FICHES) {
      const r = await ingerer({
        texte: `${fiche.texte}${COMPLEMENT}`,
        titre: fiche.titre,
        domaine: fiche.domaine,
        pays: 'BJ',
        organisme: 'Test',
        niveau: fiche.niveau ?? 'A',
        par: 'qualite',
        ...(fiche.referentiel ? { referentiel: fiche.referentiel } : {}),
      });
      assert.equal(r.ok, true, r.erreur ?? '');
      await changerStatut(r.ressource!.id, 'actif', 'qualite');
      ids.set(fiche.cle, r.ressource!.id);
    }
    viderCacheRecherche();
  });

  test('top-1 ≥ 12/13, rappel@3 = 13/13, MRR ≥ 0,90', async () => {
    let top1 = 0;
    let rappel3 = 0;
    let mrr = 0;
    const rangs: string[] = [];
    for (const q of QUESTIONS) {
      const r = await rechercher({ question: q.question, limite: 3 });
      const rang = r.passages.findIndex((p) => p.ressourceId === ids.get(q.cible));
      const titres = r.passages.map((p) => p.titre).join(' / ') || '(aucun)';
      rangs.push(`${q.cible}=${rang} [${titres}]`);
      if (rang === 0) top1++;
      if (rang >= 0) {
        rappel3++;
        mrr += 1 / (rang + 1);
      }
    }
    const mrrMoyen = mrr / QUESTIONS.length;
    assert.ok(top1 >= 12, `top-1 insuffisant (${top1}/13) : ${rangs.join(' | ')}`);
    assert.equal(rappel3, QUESTIONS.length, `rappel@3 incomplet : ${rangs.join(' | ')}`);
    assert.ok(mrrMoyen >= 0.9, `MRR trop bas : ${mrrMoyen.toFixed(3)}`);
  });
});

describe('Pluriels — la correction qui a fait passer le rappel à 13/13', () => {
  test('un pluriel simple rejoint son singulier', () => {
    assert.equal(singulier('bourses'), 'bourse');
    assert.equal(singulier('documents'), 'document');
    assert.equal(singulier('demarches'), 'demarche');
    assert.equal(mots('les bourses d’études').includes('bourse'), true);
  });

  test('les invariants ne sont pas mutilés', () => {
    for (const mot of ['cours', 'pays', 'temps', 'corps', 'francais', 'acces', 'processus']) {
      assert.equal(singulier(mot), mot, `« ${mot} » ne doit pas être réduit`);
    }
    // Un mot déjà court n'est jamais touché.
    assert.equal(singulier('cas'), 'cas');
    assert.equal(singulier('os'), 'os');
  });

  test('une question au singulier trouve une fiche au pluriel', async () => {
    const r = await rechercher({ question: 'Comment obtenir une bourse d’études ?', limite: 3 });
    assert.equal(r.passages[0]?.ressourceId, ids.get('bourse'));
  });
});

describe('Référentiels séparés', () => {
  test('le domaine culture devient « culturel » par défaut, le reste « documentaire »', async () => {
    const culture = await lireRessource(ids.get('palais')!);
    const administratif = await lireRessource(ids.get('acte')!);
    assert.equal(culture?.referentiel, 'culturel');
    assert.equal(administratif?.referentiel, 'documentaire');
  });

  test('un filtre explicite restreint réellement la recherche', async () => {
    const culturel = await rechercher({
      question: 'Quelle est l’histoire du royaume d’Abomey ?',
      referentiels: ['culturel'],
      limite: 3,
    });
    assert.ok(culturel.passages.length > 0);
    assert.ok(culturel.passages.every((p) => p.referentiel === 'culturel'));

    const documentaire = await rechercher({
      question: 'Quelle est l’histoire du royaume d’Abomey ?',
      referentiels: ['documentaire'],
      limite: 3,
    });
    assert.ok(documentaire.passages.every((p) => p.referentiel === 'documentaire'));
  });

  test('sans filtre, rien n’est caché (comportement historique conservé)', async () => {
    const r = await rechercher({ question: 'Quelle est l’histoire du royaume d’Abomey ?', limite: 3 });
    assert.ok(r.passages.length > 0);
    assert.equal(r.passages[0].referentiel, 'culturel');
  });
});

describe('Fraîcheur et citations', () => {
  test('une ressource périmée est signalée, pas écartée', async () => {
    const id = ids.get('acte')!;
    const ressource = (await lireRessource(id))!;
    // On force une vérification ancienne, au-delà de la fenêtre du domaine.
    await ecrireRessource({
      ...ressource,
      verification: '2019-01-01T00:00:00.000Z',
      prochaineRevision: '2019-06-01T00:00:00.000Z',
    });
    viderCacheRecherche();

    const r = await rechercher({ question: 'Comment obtenir un acte de naissance ?', limite: 3 });
    const passage = r.passages.find((p) => p.ressourceId === id);
    assert.ok(passage, 'une source ancienne reste consultable');
    assert.ok(
      passage!.alertes.some((a) => a.includes('revérifier')),
      `alerte de fraîcheur absente : ${passage!.alertes.join(' ; ')}`,
    );
    assert.ok(r.avertissements.length > 0, 'la recherche doit avertir');
  });

  test('le bloc cité porte la date de vérification, jamais une date inventée', async () => {
    const r = await rechercher({ question: 'Comment obtenir un acte de naissance ?', limite: 2 });
    const { bloc, references } = construireBloc(r.passages);
    assert.ok(bloc.length > 0);
    assert.ok(references.length > 0);
    assert.match(bloc, /vérifié 2019-01-01/);
    // Une fiche sans date de publication doit être annoncée comme telle.
    assert.match(bloc, /date de publication inconnue/);
    // Une référence par ressource, jamais deux fois la même.
    const idsRefs = references.map((x) => x.ressourceId);
    assert.equal(new Set(idsRefs).size, idsRefs.length);
  });
});
