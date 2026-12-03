// Types partagés entre le scraper (GitHub Actions) et l'app (PWA).

/** Un créneau de l'emploi du temps. */
export interface Cours {
  /** Identifiant stable : date, heure de début, groupe/sous-groupe, module. */
  id: string;
  /** Date au format AAAA-MM-JJ. */
  date: string;
  /** Heure de début HH:MM. */
  debut: string;
  /** Heure de fin HH:MM. */
  fin: string;
  /** Groupe (ex. "FI3A"). */
  groupe: string;
  /** Sous-groupe (ex. "FI3A1"), null si le cours concerne tout le groupe. */
  sousGroupe: string | null;
  /** Code du module tel qu'écrit dans Formadep (ex. "R5A10", "SAE5A01"), null si non reconnu. */
  code: string | null;
  /** Libellé court (ex. "NouvBD", "DEV"). */
  nom: string;
  /** Salle (ex. "INFO-013"), null si absente. */
  salle: string | null;
  /** Enseignants, en majuscules comme dans Formadep. */
  profs: string[];
  /** Créneau d'autonomie (pas d'enseignant). */
  autonomie: boolean;
  /** Texte brut du bloc, pour le débogage et les formats non reconnus. */
  brut: string;
}

export interface Semaine {
  /** Numéro de semaine affiché par Formadep. */
  numero: number;
  /** Date du lundi (AAAA-MM-JJ). */
  lundi: string;
  cours: Cours[];
}

/** Contenu de data/edt.json. */
export interface Edt {
  version: 1;
  promo: string;
  /** Date ISO de la dernière modification du contenu (le fichier n'est réécrit que s'il change). */
  genereLe: string;
  /** Semaines triées par date. */
  semaines: Semaine[];
}

export type TypeChangement = 'ajout' | 'suppression' | 'deplacement' | 'salle' | 'modification';

export interface Changement {
  type: TypeChangement;
  /** Groupe et sous-groupe concernés (pour filtrer les notifications). */
  groupe: string;
  sousGroupe: string | null;
  avant: Cours | null;
  apres: Cours | null;
  /** Texte prêt pour une notification. */
  titre: string;
  message: string;
}

/** Contenu de data/changements.json (historique récent). */
export interface HistoriqueChangements {
  version: 1;
  entrees: { detecteLe: string; changements: Changement[] }[];
}
