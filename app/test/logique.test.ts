import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Changement, Cours, Edt, HistoriqueChangements } from '../../shared/types.ts';
import {
  badgeChangement, changementsParCours, coursDuJour, derniersChangements, elementsDuJour, groupesDisponibles, jourInitial,
  joursOuvres, resumeDuJour, semaineDe,
} from '../src/lib/edt.ts';
import { codeLisible, detailsCours, duree, heure, ilYa, lundiDe, nomJour, plageSemaine, titreCours } from '../src/lib/format.ts';
import { lireReglages, REGLAGES_DEFAUT } from '../src/lib/reglages.ts';

// Vraies données produites par le workflow le 3 décembre 2026.
const edt = JSON.parse(readFileSync(new URL('./fixtures/edt.json', import.meta.url), 'utf8')) as Edt;

describe('format', () => {
  it('dates et heures', () => {
    expect(nomJour('2026-12-04')).toBe('Vendredi');
    expect(lundiDe('2026-12-06')).toBe('2026-11-30');
    expect(plageSemaine('2026-11-30')).toBe('30 nov. au 4 déc.');
    expect(heure('08:45')).toBe('8:45');
    expect(heure('14:00')).toBe('14:00');
    expect([duree(120), duree(75), duree(45)]).toEqual(['2 h', '1 h 15', '45 min']);
  });

  it('codes et titres', () => {
    expect(codeLisible('R5A10')).toBe('R5.A.10');
    expect(codeLisible('SAE5A01')).toBe('SAE5.A.01');
    const sae = coursDuJour(edt, '2026-12-04', 'FI3A', 'FI3A1')[0];
    expect(titreCours(sae)).toBe('SAE Dev');
    expect(detailsCours(sae)).toBe('INFO-013 · Chibani');
  });

  it('il y a', () => {
    const t = Date.parse('2026-12-03T22:00:00Z');
    expect(ilYa('2026-12-03T21:57:00Z', t)).toBe('il y a 3 min');
    expect(ilYa('2026-12-03T19:00:00Z', t)).toBe('il y a 3 h');
    expect(ilYa('2026-11-30T10:00:00Z', t)).toBe('le 30 nov.');
  });
});

describe('journée', () => {
  it('vendredi 4 décembre en FI3A1 : cartes et pause', () => {
    const cours = coursDuJour(edt, '2026-12-04', 'FI3A', 'FI3A1');
    const el = elementsDuJour(cours).map((e) => (e.type === 'pause' ? e.libelle : `${e.cours.debut} ${titreCours(e.cours)}`));
    expect(el).toEqual(['08:45 SAE Dev', '10:30 SAE Dev', 'Pause de 2 h', '14:00 NouvBD', 'Pause de 30 min', '16:00 SAE Dev']);
    expect(resumeDuJour(cours)).toEqual({ nbCours: 3, debut: '08:45', fin: '17:30' });
  });

  it('jeudi 3 décembre : seul le cours du sous-groupe choisi apparaît', () => {
    const profs = (sg: string) => coursDuJour(edt, '2026-12-03', 'FI3A', sg).map((c) => `${c.debut} ${c.profs.join(',')}`);
    expect(profs('FI3A1')).toEqual(['09:45 ATTAL', '14:00 BELAICHE,CHIBANI']);
    expect(profs('FI3A2')).toEqual(['09:45 GIZZINI', '14:00 BELAICHE,CHIBANI']);
  });

  it('pas de pause pour un trou de 15 min', () => {
    const cours = coursDuJour(edt, '2026-12-01', 'FI3A', 'FI3A1');
    expect(elementsDuJour(cours).some((e) => e.type === 'pause' && e.minutes < 30)).toBe(false);
  });

  it('jour sans données', () => {
    expect(coursDuJour(edt, '2026-12-25', 'FI3A', 'FI3A1')).toEqual([]);
    expect(resumeDuJour([])).toBeNull();
    expect(semaineDe(edt, '2026-12-25')).toBeNull();
  });

  it('groupes disponibles', () => {
    expect(groupesDisponibles(edt)).toEqual([
      { groupe: 'FI3A', sousGroupes: ['FI3A1', 'FI3A2'] },
      { groupe: 'FI3C', sousGroupes: ['FI3C1', 'FI3C2'] },
    ]);
  });

  it('jour initial et jours ouvrés', () => {
    expect(jourInitial('2026-12-03')).toBe('2026-12-03');
    expect(jourInitial('2026-12-05')).toBe('2026-12-07');
    expect(jourInitial('2026-12-06')).toBe('2026-12-07');
    expect(joursOuvres('2026-11-30')).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
  });
});

describe('changements', () => {
  const cours = coursDuJour(edt, '2026-12-04', 'FI3A', 'FI3A1')[2];
  const salle: Changement = { type: 'salle', groupe: 'FI3A', sousGroupe: null, avant: { ...cours, salle: 'INFO-002' } as Cours, apres: cours, titre: 'Salle modifiée', message: 'm' };
  const histo: HistoriqueChangements = { version: 1, entrees: [{ detecteLe: '2026-12-03T20:00:00Z', changements: [salle] }] };

  it('repère les cours modifiés récemment', () => {
    const map = changementsParCours(histo, Date.parse('2026-12-04T08:00:00Z'));
    expect(map.get(cours.id)?.type).toBe('salle');
    expect(badgeChangement(map.get(cours.id)!)).toBe('Salle modifiée');
    expect(changementsParCours(histo, Date.parse('2026-12-20T08:00:00Z')).size).toBe(0);
  });

  it('liste filtrée par groupe', () => {
    expect(derniersChangements(histo, 'FI3A', 'FI3A2')).toHaveLength(1);
    expect(derniersChangements(histo, 'FI3C', 'FI3C1')).toHaveLength(0);
  });
});

describe('réglages', () => {
  it('valeurs par défaut et stockage abîmé', () => {
    expect(lireReglages({ getItem: () => null })).toEqual(REGLAGES_DEFAUT);
    expect(lireReglages({ getItem: () => '{pas du json' })).toEqual(REGLAGES_DEFAUT);
    expect(lireReglages({ getItem: () => '{"sousGroupe":"FI3A2"}' })).toEqual({ ...REGLAGES_DEFAUT, sousGroupe: 'FI3A2' });
  });
});
