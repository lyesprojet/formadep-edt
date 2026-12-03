import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Cours, Edt } from '../../shared/types.ts';
import { comparer, concerne, jourCourt } from '../src/diff.ts';
import { parserPage } from '../src/parse.ts';

const page49 = parserPage(readFileSync(new URL('./fixtures/semaine49.html', import.meta.url), 'utf8'));
const page50 = parserPage(readFileSync(new URL('./fixtures/semaine50.html', import.meta.url), 'utf8'));

const edt = (...semaines: Edt['semaines']): Edt => ({
  version: 1, promo: 'FI3', genereLe: '2026-12-03T17:00:00Z', semaines: structuredClone(semaines),
});
const base = () => edt(page49.semaine, page50.semaine);

/** Modifie un cours de la copie (le retrouve par id) et recalcule son id si besoin. */
function modifier(e: Edt, id: string, patch: Partial<Cours>) {
  for (const s of e.semaines) {
    const c = s.cours.find((x) => x.id === id);
    if (c) {
      Object.assign(c, patch);
      if (patch.debut || patch.date) c.id = `${c.date}_${c.debut}_${c.sousGroupe ?? c.groupe}_${c.code}`;
      return;
    }
  }
  throw new Error(`cours ${id} introuvable`);
}
function retirer(e: Edt, id: string) {
  for (const s of e.semaines) s.cours = s.cours.filter((c) => c.id !== id);
}

// Jeudi 3 décembre 2026, 8h00 : lundi à mercredi sont passés.
const MAINTENANT = '2026-12-03T08:00';

describe('comparer', () => {
  it('rien de changé', () => {
    expect(comparer(base(), base(), MAINTENANT).changements).toEqual([]);
  });

  it('premier lancement : pas de notification', () => {
    expect(comparer(null, base(), MAINTENANT).changements).toEqual([]);
  });

  it('changement de salle', () => {
    const apres = base();
    modifier(apres, '2026-12-04_14:00_FI3A_R5A10', { salle: 'INFO-002' });
    const [c, ...reste] = comparer(base(), apres, MAINTENANT).changements;
    expect(reste).toEqual([]);
    expect(c).toMatchObject({ type: 'salle', groupe: 'FI3A', sousGroupe: null, titre: 'Salle modifiée' });
    expect(c.message).toBe('Ven. 4 déc. 14h00, NouvBD : RT-AMPHI → INFO-002');
  });

  it('cours déplacé à un autre jour', () => {
    const apres = base();
    modifier(apres, '2026-12-04_14:00_FI3A_R5A10', { date: '2026-12-03', debut: '16:00', fin: '17:30' });
    const r = comparer(base(), apres, MAINTENANT).changements;
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ type: 'deplacement', titre: 'Cours déplacé' });
    expect(r[0].message).toBe('NouvBD : Ven. 4 déc. 14h00 → Jeu. 3 déc. 16h00');
  });

  it('cours supprimé et cours ajouté', () => {
    const apres = base();
    retirer(apres, '2026-12-04_14:00_FI3A_R5A10');
    apres.semaines[1].cours.push({
      ...page50.semaine.cours[0], id: '2026-12-11_16:00_FI3A_R5A03', date: '2026-12-11', debut: '16:00', fin: '17:30',
      groupe: 'FI3A', sousGroupe: null, code: 'R5A03', nom: 'COM', salle: 'INFO-013', profs: ['LORAUD'], autonomie: false,
    });
    const r = comparer(base(), apres, MAINTENANT).changements;
    expect(r.map((c) => [c.type, c.message])).toEqual([
      ['suppression', "Ven. 4 déc. 14h00 : NouvBD n'est plus à l'emploi du temps"],
      ['ajout', 'Ven. 11 déc. 16h00-17h30 : COM en INFO-013 (Loraud)'],
    ]);
  });

  it('changement d\'enseignant', () => {
    const apres = base();
    modifier(apres, '2026-12-04_14:00_FI3A_R5A10', { profs: ['ATTAL'] });
    const [c] = comparer(base(), apres, MAINTENANT).changements;
    expect(c.type).toBe('modification');
    expect(c.message).toBe('Ven. 4 déc. 14h00, NouvBD : Chibani → Attal');
  });

  it('ignore les cours déjà passés', () => {
    const apres = base();
    retirer(apres, '2026-11-30_11:15_FI3A_R5A09');
    expect(comparer(base(), apres, MAINTENANT).changements).toEqual([]);
  });

  it('une nouvelle semaine publiée ne déclenche rien', () => {
    expect(comparer(edt(page49.semaine), base(), MAINTENANT).changements).toEqual([]);
  });

  it('semaine vidée d\'un coup : suspecte, pas de notification', () => {
    const apres = base();
    apres.semaines[1].cours = [];
    const r = comparer(base(), apres, MAINTENANT);
    expect(r.changements).toEqual([]);
    expect(r.semainesSuspectes).toEqual(['2026-12-07']);
  });

  it('sous-groupe : changement FI3A2 non envoyé à FI3A1', () => {
    const apres = base();
    modifier(apres, '2026-12-10_09:35_FI3A1_R5A14', { salle: 'INFO-013' });
    modifier(apres, '2026-12-09_11:15_FI3A2_R5A14', { salle: 'INFO-013' });
    const r = comparer(base(), apres, MAINTENANT).changements;
    expect(r).toHaveLength(2);
    expect(r.filter((c) => concerne(c, 'FI3A', 'FI3A1')).map((c) => c.sousGroupe)).toEqual(['FI3A1']);
    expect(r.filter((c) => concerne(c, 'FI3A', 'FI3A2')).map((c) => c.sousGroupe)).toEqual(['FI3A2']);
    expect(r.filter((c) => concerne(c, 'FI3C', 'FI3C1'))).toEqual([]);
  });
});

describe('jourCourt', () => {
  it('formate en français', () => {
    expect(jourCourt('2027-01-04')).toBe('Lun. 4 janv.');
  });
});
