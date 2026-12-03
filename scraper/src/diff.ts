import type { Changement, Cours, Edt, TypeChangement } from '../../shared/types.ts';

// ---------- formatage des messages ----------

const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const JOURS = ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'];

export function jourCourt(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return `${JOURS[d.getUTCDay()]} ${d.getUTCDate()} ${MOIS[d.getUTCMonth()]}`;
}

const heure = (hhmm: string) => hhmm.replace(':', 'h');
const capitaliser = (s: string) => s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
const profs = (c: Cours) => (c.autonomie ? 'autonomie' : c.profs.map(capitaliser).join(', ') || 'sans enseignant');
const quand = (c: Cours) => `${jourCourt(c.date)} ${heure(c.debut)}`;

function message(type: TypeChangement, avant: Cours | null, apres: Cours | null): { titre: string; message: string } {
  switch (type) {
    case 'ajout':
      return {
        titre: 'Cours ajouté',
        message: `${quand(apres!)}-${heure(apres!.fin)} : ${apres!.nom}${apres!.salle ? ` en ${apres!.salle}` : ''} (${profs(apres!)})`,
      };
    case 'suppression':
      return { titre: 'Cours supprimé', message: `${quand(avant!)} : ${avant!.nom} n'est plus à l'emploi du temps` };
    case 'deplacement': {
      const salle = avant!.salle !== apres!.salle && apres!.salle ? `, en ${apres!.salle}` : '';
      return { titre: 'Cours déplacé', message: `${apres!.nom} : ${quand(avant!)} → ${quand(apres!)}${salle}` };
    }
    case 'salle':
      return { titre: 'Salle modifiée', message: `${quand(apres!)}, ${apres!.nom} : ${avant!.salle ?? '?'} → ${apres!.salle ?? '?'}` };
    case 'modification': {
      const details: string[] = [];
      if (avant!.fin !== apres!.fin) details.push(`fin ${heure(avant!.fin)} → ${heure(apres!.fin)}`);
      if (avant!.salle !== apres!.salle) details.push(`salle ${avant!.salle ?? '?'} → ${apres!.salle ?? '?'}`);
      if (profs(avant!) !== profs(apres!)) details.push(`${profs(avant!)} → ${profs(apres!)}`);
      return { titre: 'Cours modifié', message: `${quand(apres!)}, ${apres!.nom} : ${details.join(', ')}` };
    }
  }
}

function changement(type: TypeChangement, avant: Cours | null, apres: Cours | null): Changement {
  const ref = (apres ?? avant)!;
  return { type, groupe: ref.groupe, sousGroupe: ref.sousGroupe, avant, apres, ...message(type, avant, apres) };
}

// ---------- comparaison ----------

export interface ResultatComparaison {
  changements: Changement[];
  /** Lundis des semaines ignorées parce que le résultat semble anormal. */
  semainesSuspectes: string[];
}

const aVenir = (c: Cours, maintenant: string) => `${c.date}T${c.fin}` > maintenant;
const minutes = (c: Cours) => {
  const [h, m] = c.debut.split(':').map(Number);
  return Date.parse(`${c.date}T00:00:00Z`) / 60000 + h * 60 + m;
};
const cleModule = (c: Cours) => [c.groupe, c.sousGroupe ?? '', c.code ?? c.nom, c.autonomie].join('|');

/**
 * Compare deux versions de l'EDT.
 * Seules les semaines présentes dans les deux versions sont comparées : une semaine qui apparaît
 * (nouvelle semaine publiée) ne génère pas de notifications. Les cours déjà terminés sont ignorés.
 * @param maintenant heure locale de Paris, format AAAA-MM-JJTHH:MM
 */
export function comparer(avant: Edt | null, apres: Edt, maintenant: string): ResultatComparaison {
  const res: ResultatComparaison = { changements: [], semainesSuspectes: [] };
  if (!avant) return res;

  const anciennes = new Map(avant.semaines.map((s) => [s.lundi, s]));
  for (const sem of apres.semaines) {
    const ancienne = anciennes.get(sem.lundi);
    if (!ancienne) continue;

    // Garde-fou : une semaine qui se vide d'un coup ressemble plus à une erreur qu'à une annulation générale.
    if (sem.cours.length === 0 && ancienne.cours.length >= 5) {
      res.semainesSuspectes.push(sem.lundi);
      continue;
    }

    const nouveauxParId = new Map(sem.cours.map((c) => [c.id, c]));
    const supprimes: Cours[] = [];
    const ajoutes = new Map(nouveauxParId);

    for (const a of ancienne.cours) {
      const b = nouveauxParId.get(a.id);
      if (!b) {
        supprimes.push(a);
        continue;
      }
      ajoutes.delete(a.id);
      if (!aVenir(b, maintenant)) continue;
      const salleChange = a.salle !== b.salle;
      const autreChange = a.fin !== b.fin || profs(a) !== profs(b);
      if (autreChange) res.changements.push(changement('modification', a, b));
      else if (salleChange) res.changements.push(changement('salle', a, b));
    }

    // Déplacements : un cours disparu et un cours apparu pour le même module dans la même semaine.
    const restants = [...ajoutes.values()];
    for (const a of supprimes) {
      const candidats = restants.filter((b) => cleModule(b) === cleModule(a));
      if (candidats.length) {
        const b = candidats.reduce((x, y) => (Math.abs(minutes(y) - minutes(a)) < Math.abs(minutes(x) - minutes(a)) ? y : x));
        restants.splice(restants.indexOf(b), 1);
        if (aVenir(a, maintenant) || aVenir(b, maintenant)) res.changements.push(changement('deplacement', a, b));
      } else if (aVenir(a, maintenant)) {
        res.changements.push(changement('suppression', a, null));
      }
    }
    for (const b of restants) if (aVenir(b, maintenant)) res.changements.push(changement('ajout', null, b));
  }

  const ordre = (c: Changement) => {
    const r = (c.apres ?? c.avant)!;
    return `${r.date}T${r.debut}`;
  };
  res.changements.sort((x, y) => ordre(x).localeCompare(ordre(y)));
  return res;
}

/** Le changement concerne-t-il un abonné de ce groupe / sous-groupe ? */
export function concerne(c: Changement, groupe: string, sousGroupe: string | null): boolean {
  if (c.groupe !== groupe) return false;
  return !c.sousGroupe || !sousGroupe || c.sousGroupe === sousGroupe;
}
