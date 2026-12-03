import { describe, expect, it } from 'vitest';
import type { Changement, Cours } from '../../shared/types.ts';
import { envoyer, lireAbonnes, preparerNotifications, type Abonne, type Envoyeur } from '../src/notify.ts';

const cours = (sousGroupe: string | null, date = '2026-12-04'): Cours => ({
  id: `${date}_14:00_${sousGroupe ?? 'FI3A'}_R5A10`, date, debut: '14:00', fin: '15:30', groupe: 'FI3A', sousGroupe,
  code: 'R5A10', nom: 'NouvBD', salle: 'RT-AMPHI', profs: ['CHIBANI'], autonomie: false, brut: '',
});
const salle = (sousGroupe: string | null, date?: string): Changement => ({
  type: 'salle', groupe: 'FI3A', sousGroupe, avant: cours(sousGroupe, date), apres: cours(sousGroupe, date),
  titre: 'Salle modifiée', message: `NouvBD ${sousGroupe ?? 'groupe'}`,
});
const abonnement = { endpoint: 'https://push.example/1', keys: { p256dh: 'p', auth: 'a' } };
const abonne = (nom: string, sousGroupe: string | null): Abonne => ({ nom, groupe: 'FI3A', sousGroupe, abonnement });

describe('preparerNotifications', () => {
  it('une notification par changement, avec lien vers le jour', () => {
    const n = preparerNotifications([salle(null)], { groupe: 'FI3A', sousGroupe: 'FI3A1' });
    expect(n).toEqual([{ title: 'Salle modifiée', body: 'NouvBD groupe', url: './?date=2026-12-04', tag: 'salle-2026-12-04_14:00_FI3A_R5A10' }]);
  });

  it('filtre par sous-groupe', () => {
    const ch = [salle('FI3A1'), salle('FI3A2'), salle(null)];
    expect(preparerNotifications(ch, { groupe: 'FI3A', sousGroupe: 'FI3A1' }).map((n) => n.body)).toEqual(['NouvBD FI3A1', 'NouvBD groupe']);
    expect(preparerNotifications(ch, { groupe: 'FI3C', sousGroupe: 'FI3C1' })).toEqual([]);
  });

  it('regroupe au-delà de 3 changements', () => {
    const ch = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((d) => salle(null, d));
    const n = preparerNotifications(ch, { groupe: 'FI3A', sousGroupe: 'FI3A1' });
    expect(n).toHaveLength(1);
    expect(n[0].title).toBe('5 changements dans ton emploi du temps');
    expect(n[0].body.split('\n')).toHaveLength(4);
    expect(n[0].url).toBe('./?date=2026-12-07');
  });
});

describe('envoyer', () => {
  it('envoie aux bons abonnés et signale les abonnements expirés', async () => {
    const recus: string[] = [];
    const envoyeur: Envoyeur = async (_a, c) => {
      if (c.body.includes('FI3A2')) throw Object.assign(new Error('Gone'), { statusCode: 410 });
      recus.push(c.body);
    };
    const bilan = await envoyer([salle('FI3A1'), salle('FI3A2')], [abonne('lyes', 'FI3A1'), abonne('collegue', 'FI3A2')], envoyeur, () => {});
    expect(recus).toEqual(['NouvBD FI3A1']);
    expect(bilan).toEqual({ envoyees: 1, echecs: 0, expires: ['collegue'] });
  });
});

describe('lireAbonnes', () => {
  it('accepte une liste valide et une valeur vide', () => {
    expect(lireAbonnes(JSON.stringify([abonne('lyes', 'FI3A1')]))).toHaveLength(1);
    expect(lireAbonnes('')).toEqual([]);
  });
  it('refuse un abonné incomplet', () => {
    expect(() => lireAbonnes(JSON.stringify([{ nom: 'x', groupe: 'FI3A', abonnement: { endpoint: 'e' } }]))).toThrow(/invalide/);
  });
});
