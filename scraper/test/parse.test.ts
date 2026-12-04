import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { interpreterTexte, parserPage, ErreurParsing } from '../src/parse.ts';

const fixture = (n: number) => readFileSync(new URL(`./fixtures/semaine${n}.html`, import.meta.url), 'utf8');

describe('interpreterTexte', () => {
  it('module avec espace et salle composée', () => {
    expect(interpreterTexte(['FI3A-R5A10 NouvBD - RT-AMPHI', 'CHIBANI'])).toEqual({
      groupe: 'FI3A', sousGroupe: null, code: 'R5A10', nom: 'NouvBD', salle: 'RT-AMPHI', profs: ['CHIBANI'], autonomie: false, evenement: false,
    });
  });

  it('module avec tiret', () => {
    const t = interpreterTexte(['FI3A-R5A07-AutoProd - INFO-013', 'CHIBANI']);
    expect([t.code, t.nom, t.salle]).toEqual(['R5A07', 'AutoProd', 'INFO-013']);
  });

  it('autonomie sans salle', () => {
    const t = interpreterTexte(['FI3A-SAE5A01-DEV', 'Autonomie FI3A']);
    expect(t).toMatchObject({ code: 'SAE5A01', nom: 'DEV', salle: null, profs: [], autonomie: true });
  });

  it('sous-groupe sur une seule ligne, salle avec point final', () => {
    const t = interpreterTexte(['FI3A-FI3A2-R5A09-VirtAv - INFO-013. - GIZZINI']);
    expect(t).toMatchObject({ groupe: 'FI3A', sousGroupe: 'FI3A2', code: 'R5A09', nom: 'VirtAv', salle: 'INFO-013', profs: ['GIZZINI'] });
  });

  it('plusieurs profs et virgule après la salle', () => {
    const t = interpreterTexte(['FI3A-R5A08-QDev - INFO-013,', 'BELAICHE,CHIBANI']);
    expect(t).toMatchObject({ salle: 'INFO-013', profs: ['BELAICHE', 'CHIBANI'] });
  });

  it('format inconnu : garde le texte comme nom', () => {
    const t = interpreterTexte(['FI3A-Réunion de rentrée - AMPHI']);
    expect(t).toMatchObject({ groupe: 'FI3A', code: null, nom: 'Réunion de rentrée', salle: 'AMPHI' });
  });

  it('événements sans préfixe de groupe (textes relevés sur Formadep)', () => {
    const g = ['FI3A', 'FI3C'];
    expect(interpreterTexte(['Salon SAÉ - !', 'CHIBANI'], g)).toMatchObject({ evenement: true, groupe: '', nom: 'Salon SAÉ', salle: null, profs: ['CHIBANI'] });
    expect(interpreterTexte(['Déjeuner Info - !,', 'ALCOLEI,CASTRO'], g)).toMatchObject({ nom: 'Déjeuner Info', salle: null, profs: ['ALCOLEI', 'CASTRO'] });
    expect(interpreterTexte(['R5.03 Evaluation - AMPHI-CHIMIE.', 'LORAUD'], g)).toMatchObject({ nom: 'R5.03 Evaluation', salle: 'AMPHI-CHIMIE', profs: ['LORAUD'] });
    // Un cours normal reste un cours normal quand on donne les groupes.
    expect(interpreterTexte(['FI3A-R5A10 NouvBD - RT-AMPHI', 'CHIBANI'], g)).toMatchObject({ evenement: false, groupe: 'FI3A', code: 'R5A10' });
  });
});

describe('parserPage, semaine 49', () => {
  const page = parserPage(fixture(49));
  const fi3a = page.semaine.cours.filter((c) => c.groupe === 'FI3A');
  const resume = (date: string) =>
    fi3a.filter((c) => c.date === date).map((c) => `${c.debut}-${c.fin} ${c.sousGroupe ?? ''}${c.nom} ${c.salle ?? '-'} ${c.autonomie ? 'auto' : c.profs.join(',')}`);

  it('semaine active et lundi', () => {
    expect(page.semaine.numero).toBe(49);
    expect(page.semaine.lundi).toBe('2026-11-30');
    expect(page.avertissements).toEqual([]);
  });

  it('dédoublonne les blocs répétés (54 blocs, 33 cours)', () => {
    expect(page.semaine.cours).toHaveLength(33);
    expect(fi3a).toHaveLength(18);
  });

  it('lundi 30/11', () => {
    expect(resume('2026-11-30')).toEqual([
      '11:15-12:45 VirtAv INFO-013 ATTAL',
      '14:00-15:30 VirtAv INFO-013 ATTAL',
      '15:45-17:15 DEV - auto',
    ]);
  });

  it('mercredi 02/12', () => {
    expect(resume('2026-12-02')).toEqual([
      '09:30-11:00 AutoProd INFO-013 CHIBANI',
      '11:15-12:45 COM INFO-013 LORAUD',
      '14:00-15:30 QDev INFO-013 BELAICHE',
      '15:45-17:15 QDev INFO-013 BELAICHE',
    ]);
  });

  it('jeudi 03/12 : sous-groupes FI3A1 et FI3A2', () => {
    expect(resume('2026-12-03')).toEqual([
      '09:45-12:45 FI3A1VirtAv INFO-013 ATTAL',
      '09:45-12:45 FI3A2VirtAv INFO-013 GIZZINI',
      '14:00-17:00 QDev INFO-013 BELAICHE,CHIBANI',
    ]);
  });

  it('vendredi 04/12', () => {
    expect(resume('2026-12-04')).toEqual([
      '08:45-10:15 DEV INFO-013 CHIBANI',
      '10:30-12:00 DEV INFO-013 CHIBANI',
      '14:00-15:30 NouvBD RT-AMPHI CHIBANI',
      '16:00-17:30 DEV INFO-013 auto',
    ]);
  });

  it('FI3C sur la ligne du bas', () => {
    const lundiC = page.semaine.cours.filter((c) => c.groupe === 'FI3C' && c.date === '2026-11-30');
    expect(lundiC.map((c) => `${c.debut} ${c.nom}`)).toEqual(['09:30 IA', '11:15 DATA', '14:00 COM', '15:45 DATA']);
  });

  it('identifiants uniques et stables', () => {
    const ids = page.semaine.cours.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('2026-12-04_14:00_FI3A_R5A10');
    expect(ids).toContain('2026-12-03_09:45_FI3A2_R5A09');
  });

  it('liste des semaines et champs du formulaire', () => {
    expect(page.semainesDisponibles).toHaveLength(20);
    expect(page.semainesDisponibles.find((s) => s.numero === 50)).toMatchObject({
      bouton: 'rptsemaines$ctl14$ctl00', lundi: '2026-12-07', vendredi: '2026-12-11', active: false,
    });
    expect(page.semainesDisponibles.find((s) => s.numero === 1)?.lundi).toBe('2027-01-04');
    expect(page.champsCaches.__VIEWSTATE).toBe('VIEWSTATE_49');
    expect(page.actionFormulaire).toBe('./multi_edt?type=2&promo=61');
  });
});

describe('parserPage, semaine 50', () => {
  const page = parserPage(fixture(50));
  const c = page.semaine.cours;

  it('semaine et nombre de cours (30 cours + Salon SAÉ pour 2 groupes + 1 évaluation)', () => {
    expect(page.semaine.lundi).toBe('2026-12-07');
    expect(page.avertissements).toEqual([]);
    expect(c).toHaveLength(33);
  });

  it('régression : les cours FI3C restent en FI3C (étiquettes de groupe dans un tableau imbriqué)', () => {
    const parGroupe = (g: string) => c.filter((x) => x.groupe === g);
    expect(parGroupe('FI3A').length + parGroupe('FI3C').length).toBe(c.length);
    expect(c.filter((x) => x.brut.startsWith('FI3C-') && x.groupe !== 'FI3C')).toEqual([]);
    expect(c.filter((x) => x.brut.startsWith('FI3') && !x.code)).toEqual([]);
  });

  it('événement sur toute la hauteur du jour : pour toute la promo', () => {
    const salon = c.filter((x) => x.nom === 'Salon SAÉ').map((x) => `${x.id} ${x.debut}-${x.fin} ${x.groupe} ${x.profs}`);
    expect(salon).toEqual([
      '2026-12-08_09:00_FI3A_SalonSAE 09:00-13:00 FI3A CHIBANI',
      '2026-12-08_09:00_FI3C_SalonSAE 09:00-13:00 FI3C CHIBANI',
    ]);
  });

  it('événement sur une demi-hauteur : groupe déduit de la position', () => {
    const ev = c.filter((x) => x.nom === 'R5.03 Evaluation');
    expect(ev.map((x) => `${x.date} ${x.debut}-${x.fin} ${x.groupe} ${x.salle}`)).toEqual(['2026-12-07 15:45-17:15 FI3C AMPHI-CHIMIE']);
  });

  it('anglais par sous-groupe, y compris en FI3C', () => {
    const anglais = c.filter((x) => x.nom === 'Anglais').map((x) => `${x.date} ${x.debut}-${x.fin} ${x.sousGroupe} ${x.salle}`);
    expect(anglais).toEqual([
      '2026-12-09 11:15-12:45 FI3A2 INFO-002',
      '2026-12-10 09:35-11:05 FI3A1 INFO-002',
      '2026-12-10 11:15-12:45 FI3C1 INFO-013',
      '2026-12-10 15:45-17:15 FI3C2 INFO-013',
    ]);
  });
});

describe('erreurs', () => {
  it('page d\'erreur Formadep', () => {
    expect(() => parserPage('<html><head><title>Formadep 360 - Erreur</title></head><body></body></html>')).toThrow(ErreurParsing);
  });
});
