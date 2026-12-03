import type { Changement, Cours, Edt, HistoriqueChangements, Semaine } from '../../../shared/types.ts';
import { CHANGEMENT_RECENT_MS } from './config.ts';
import { ajouterJours, duree, jourSemaine, lundiDe, minutes } from './format.ts';

export interface Groupe {
  groupe: string;
  /** Sous-groupes connus d'après les données (ex. FI3A1, FI3A2). */
  sousGroupes: string[];
}

/** Groupes et sous-groupes présents dans l'EDT. */
export function groupesDisponibles(edt: Edt): Groupe[] {
  const map = new Map<string, Set<string>>();
  for (const s of edt.semaines) {
    for (const c of s.cours) {
      if (!map.has(c.groupe)) map.set(c.groupe, new Set());
      if (c.sousGroupe) map.get(c.groupe)!.add(c.sousGroupe);
    }
  }
  return [...map].sort(([a], [b]) => a.localeCompare(b)).map(([groupe, s]) => ({ groupe, sousGroupes: [...s].sort() }));
}

/** Le cours concerne-t-il ce groupe / sous-groupe ? Les cours sans sous-groupe concernent tout le groupe. */
export const concerne = (c: Cours, groupe: string, sousGroupe: string | null) =>
  c.groupe === groupe && (!c.sousGroupe || !sousGroupe || c.sousGroupe === sousGroupe);

export function semaineDe(edt: Edt | null, date: string): Semaine | null {
  const lundi = lundiDe(date);
  return edt?.semaines.find((s) => s.lundi === lundi) ?? null;
}

export function coursDuJour(edt: Edt | null, date: string, groupe: string, sousGroupe: string | null): Cours[] {
  const s = semaineDe(edt, date);
  if (!s) return [];
  return s.cours
    .filter((c) => c.date === date && concerne(c, groupe, sousGroupe))
    .sort((a, b) => a.debut.localeCompare(b.debut) || a.fin.localeCompare(b.fin));
}

export type Element = { type: 'cours'; cours: Cours } | { type: 'pause'; libelle: string; minutes: number };

/** Cours de la journée, avec une pause intercalée quand il y a au moins 30 min de trou. */
export function elementsDuJour(cours: Cours[]): Element[] {
  const res: Element[] = [];
  let finMax = -1;
  for (const c of cours) {
    const debut = minutes(c.debut);
    if (finMax >= 0 && debut - finMax >= 30) {
      res.push({ type: 'pause', libelle: `Pause de ${duree(debut - finMax)}`, minutes: debut - finMax });
    }
    res.push({ type: 'cours', cours: c });
    finMax = Math.max(finMax, minutes(c.fin));
  }
  return res;
}

export interface Resume {
  /** Nombre de cours avec enseignant (l'autonomie n'est pas comptée). */
  nbCours: number;
  debut: string;
  fin: string;
}

export function resumeDuJour(cours: Cours[]): Resume | null {
  if (!cours.length) return null;
  return {
    nbCours: cours.filter((c) => !c.autonomie).length,
    debut: cours.reduce((m, c) => (c.debut < m ? c.debut : m), cours[0].debut),
    fin: cours.reduce((m, c) => (c.fin > m ? c.fin : m), cours[0].fin),
  };
}

export const joursOuvres = (lundi: string) => [0, 1, 2, 3, 4].map((i) => ajouterJours(lundi, i));

/** Jour affiché à l'ouverture : aujourd'hui en semaine, sinon le lundi suivant. */
export function jourInitial(aujourdhui: string): string {
  const j = jourSemaine(aujourdhui);
  return j <= 4 ? aujourdhui : ajouterJours(aujourdhui, 7 - j);
}

/** Changements récents, indexés par l'id du cours tel qu'il est maintenant. */
export function changementsParCours(histo: HistoriqueChangements | null, maintenant = Date.now()): Map<string, Changement> {
  const res = new Map<string, Changement>();
  if (!histo) return res;
  // Les entrées sont de la plus récente à la plus ancienne : on garde le changement le plus récent.
  for (const e of histo.entrees) {
    if (maintenant - Date.parse(e.detecteLe) > CHANGEMENT_RECENT_MS) continue;
    for (const c of e.changements) {
      if (c.apres && !res.has(c.apres.id)) res.set(c.apres.id, c);
    }
  }
  return res;
}

/** Libellé court du badge affiché sur une carte modifiée. */
export function badgeChangement(c: Changement): string {
  switch (c.type) {
    case 'salle':
      return 'Salle modifiée';
    case 'deplacement':
      return 'Cours déplacé';
    case 'ajout':
      return 'Nouveau';
    case 'modification':
      return 'Modifié';
    default:
      return 'Modifié';
  }
}

/** Liste à plat des changements récents qui concernent l'utilisateur (pour les réglages). */
export function derniersChangements(histo: HistoriqueChangements | null, groupe: string, sousGroupe: string | null, max = 10) {
  if (!histo) return [];
  const res: { detecteLe: string; changement: Changement }[] = [];
  for (const e of histo.entrees) {
    for (const c of e.changements) {
      if (c.groupe === groupe && (!c.sousGroupe || !sousGroupe || c.sousGroupe === sousGroupe)) {
        res.push({ detecteLe: e.detecteLe, changement: c });
      }
    }
  }
  return res.slice(0, max);
}
