import type { Cours } from '../../../shared/types.ts';

const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** Les dates sont des chaînes AAAA-MM-JJ, manipulées en UTC pour éviter les surprises de fuseau. */
export const versDate = (iso: string) => new Date(`${iso}T12:00:00Z`);
export const versIso = (d: Date) => d.toISOString().slice(0, 10);

export function ajouterJours(iso: string, n: number): string {
  const d = versDate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return versIso(d);
}

/** 0 = lundi ... 6 = dimanche */
export const jourSemaine = (iso: string) => (versDate(iso).getUTCDay() + 6) % 7;
export const lundiDe = (iso: string) => ajouterJours(iso, -jourSemaine(iso));

export const nomJour = (iso: string) => JOURS[versDate(iso).getUTCDay()];
export const initialeJour = (iso: string) => nomJour(iso)[0];
export const numeroJour = (iso: string) => String(versDate(iso).getUTCDate());
export const jourCourt = (iso: string) => `${versDate(iso).getUTCDate()} ${MOIS[versDate(iso).getUTCMonth()]}`;
export const plageSemaine = (lundi: string) => `${jourCourt(lundi)} au ${jourCourt(ajouterJours(lundi, 4))}`;

/** "08:45" -> "8:45" */
export const heure = (hhmm: string) => hhmm.replace(/^0(\d)/, '$1');

export const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** 120 -> "2 h", 75 -> "1 h 15", 45 -> "45 min" */
export function duree(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** "R5A10" -> "R5.A.10", "SAE5A01" -> "SAE5.A.01" */
export function codeLisible(code: string | null): string {
  if (!code) return '';
  const m = code.match(/^(SAE|R)(\d+)([A-Z])(\d+)$/i);
  return m ? `${m[1].toUpperCase()}${m[2]}.${m[3].toUpperCase()}.${m[4]}` : code;
}

const capitaliser = (s: string) => s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

export const profsLisibles = (c: Cours) => c.profs.map(capitaliser).join(', ');

/** Titre affiché : "SAE Dev" pour les SAE (nom en majuscules dans Formadep), sinon le nom tel quel. */
export function titreCours(c: Cours): string {
  if (c.code?.toUpperCase().startsWith('SAE')) {
    const nom = /^[A-Z]+$/.test(c.nom) ? capitaliser(c.nom) : c.nom;
    return `SAE ${nom}`;
  }
  return c.nom;
}

/** Ligne secondaire d'une carte. */
export function detailsCours(c: Cours): string {
  if (c.autonomie) return [titreCours(c), c.salle].filter(Boolean).join(' · ');
  return [c.salle, profsLisibles(c)].filter(Boolean).join(' · ');
}

/** "il y a 3 min", "il y a 2 h", "le 4 déc." */
export function ilYa(dateIso: string, maintenant = Date.now()): string {
  const ecart = Math.max(0, maintenant - Date.parse(dateIso));
  const min = Math.round(ecart / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `il y a ${h} h`;
  return `le ${jourCourt(dateIso.slice(0, 10))}`;
}
