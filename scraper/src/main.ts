import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Changement, Edt, HistoriqueChangements, Semaine } from '../../shared/types.ts';
import { comparer } from './diff.ts';
import { CONFIG_DEFAUT, recupererSemaines } from './fetch.ts';
import type { PageEdt } from './parse.ts';

/** Nombre de semaines passées gardées dans edt.json. */
const SEMAINES_PASSEES_GARDEES = 4;
/** Nombre d'entrées gardées dans l'historique des changements. */
const HISTORIQUE_MAX = 50;
/**
 * Au-delà, les changements d'un même passage sont considérés comme un artefact (correction du
 * parser, page Formadep anormale) : les données sont mises à jour, mais sans notification ni historique.
 */
export const SEUIL_CHANGEMENTS_MASSIFS = 15;

export function maintenantParis(d = new Date()): string {
  const f = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  });
  return f.format(d).replace(' ', 'T');
}

const lireJson = <T>(chemin: string): T | null => (existsSync(chemin) ? (JSON.parse(readFileSync(chemin, 'utf8')) as T) : null);
const ecrireJson = (chemin: string, v: unknown) => {
  mkdirSync(dirname(chemin), { recursive: true });
  writeFileSync(chemin, JSON.stringify(v, null, 2) + '\n');
};

export interface OptionsExecution {
  dossierData: string;
  recuperer: () => Promise<PageEdt[]>;
  maintenant?: Date;
  /** Fichier où écrire les changements détectés (lu par l'étape de notification). */
  sortieChangements?: string;
  log?: (msg: string) => void;
}

export interface ResultatExecution {
  modifie: boolean;
  changements: Changement[];
}

export async function executer(o: OptionsExecution): Promise<ResultatExecution> {
  const log = o.log ?? console.log;
  const maintenant = o.maintenant ?? new Date();
  const cheminEdt = resolve(o.dossierData, 'edt.json');
  const cheminHisto = resolve(o.dossierData, 'changements.json');

  const ancien = lireJson<Edt>(cheminEdt);
  const pages = await o.recuperer();
  for (const p of pages) for (const a of p.avertissements) log(`avertissement semaine ${p.semaine.numero} : ${a}`);

  if (!pages.length) {
    log('Aucune semaine publiée sur Formadep pour le moment (vacances ?) : données conservées.');
    if (o.sortieChangements) ecrireJson(o.sortieChangements, []);
    return { modifie: false, changements: [] };
  }

  const recuperees = pages.map((p) => p.semaine);
  const premierLundi = recuperees.map((s) => s.lundi).sort()[0];

  // Semaines passées gardées depuis l'ancienne version, semaines récupérées remplacées.
  const passees = (ancien?.semaines ?? [])
    .filter((s) => s.lundi < premierLundi)
    .slice(-SEMAINES_PASSEES_GARDEES);
  const candidat: Edt = {
    version: 1,
    promo: 'FI3',
    genereLe: maintenant.toISOString(),
    semaines: [...passees, ...recuperees].sort((a, b) => a.lundi.localeCompare(b.lundi)),
  };

  const comparaison = comparer(ancien, candidat, maintenantParis(maintenant));
  const { semainesSuspectes } = comparaison;
  let changements = comparaison.changements;
  if (changements.length > SEUIL_CHANGEMENTS_MASSIFS) {
    log(`${changements.length} changements d'un coup : probablement une évolution du scraper ou une anomalie de Formadep. Données mises à jour, aucune notification envoyée.`);
    changements = [];
  }
  if (semainesSuspectes.length) {
    log(`semaines suspectes, ancienne version conservée : ${semainesSuspectes.join(', ')}`);
    const anciennes = new Map((ancien?.semaines ?? []).map((s) => [s.lundi, s]));
    candidat.semaines = candidat.semaines.map((s): Semaine => (semainesSuspectes.includes(s.lundi) ? anciennes.get(s.lundi)! : s));
  }

  const modifie = !ancien || JSON.stringify(ancien.semaines) !== JSON.stringify(candidat.semaines);
  if (modifie) {
    ecrireJson(cheminEdt, candidat);
    log(`edt.json mis à jour (${candidat.semaines.length} semaines)`);
  } else {
    log('aucun changement dans l\'emploi du temps');
  }

  if (changements.length) {
    const histo = lireJson<HistoriqueChangements>(cheminHisto) ?? { version: 1, entrees: [] };
    histo.entrees.unshift({ detecteLe: maintenant.toISOString(), changements });
    histo.entrees = histo.entrees.slice(0, HISTORIQUE_MAX);
    ecrireJson(cheminHisto, histo);
    for (const c of changements) log(`[${c.type}] ${c.groupe}${c.sousGroupe ? `/${c.sousGroupe}` : ''} ${c.titre} : ${c.message}`);
  }
  if (o.sortieChangements) ecrireJson(o.sortieChangements, changements);

  return { modifie, changements };
}

// Exécution en ligne de commande : `npm start`
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const racine = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  executer({
    dossierData: process.env.DATA_DIR ?? resolve(racine, 'data'),
    sortieChangements: process.env.CHANGEMENTS_OUT,
    recuperer: () =>
      recupererSemaines({
        ...CONFIG_DEFAUT,
        departement: Number(process.env.FORMADEP_DEP ?? CONFIG_DEFAUT.departement),
        promo: Number(process.env.FORMADEP_PROMO ?? CONFIG_DEFAUT.promo),
        nbSemaines: Number(process.env.NB_SEMAINES ?? CONFIG_DEFAUT.nbSemaines),
      }),
  }).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
