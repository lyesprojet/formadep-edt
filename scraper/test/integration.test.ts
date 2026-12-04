import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Edt } from '../../shared/types.ts';
import { recupererSemaines, CONFIG_DEFAUT } from '../src/fetch.ts';
import { executer, maintenantParis } from '../src/main.ts';
import { parserPage } from '../src/parse.ts';

const fixture = (n: number) => readFileSync(new URL(`./fixtures/semaine${n}.html`, import.meta.url), 'utf8');

/** Faux serveur Formadep : session obligatoire, redirection vers l'URL sans .aspx, POST de changement de semaine. */
let serveur: Server;
let base = '';
const postsRecus: string[] = [];

beforeAll(async () => {
  serveur = createServer((req, res) => {
    const url = new URL(req.url!, 'http://x');
    const session = /ASP\.NET_SessionId=abc/.test(req.headers.cookie ?? '');
    if (url.pathname === '/Extra/extra_edt') {
      // dep=0 simule un département inconnu : pas de cookie de session.
      const entetes = url.searchParams.get('dep') === '0' ? {} : { 'Set-Cookie': 'ASP.NET_SessionId=abc; path=/; HttpOnly' };
      res.writeHead(200, entetes).end('<html>public</html>');
    } else if (!session) {
      res.writeHead(302, { Location: '/pageerreur.htm?aspxerrorpath=/multi/multi_edt' }).end();
    } else if (url.pathname === '/multi/multi_edt.aspx') {
      res.writeHead(301, { Location: `/multi/multi_edt${url.search}` }).end();
    } else if (url.pathname === '/multi/multi_edt' && req.method === 'GET') {
      res.writeHead(200).end(fixture(49));
    } else if (url.pathname === '/multi/multi_edt' && req.method === 'POST') {
      let corps = '';
      req.on('data', (c) => (corps += c));
      req.on('end', () => {
        postsRecus.push(corps);
        const p = new URLSearchParams(corps);
        if (p.get('rptsemaines$ctl14$ctl00') === '50' && p.get('__VIEWSTATE') === 'VIEWSTATE_49') res.writeHead(200).end(fixture(50));
        else res.writeHead(302, { Location: '/pageerreur.htm' }).end();
      });
    } else {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((r) => serveur.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
});
afterAll(() => serveur.close());

describe('recupererSemaines (faux serveur)', () => {
  it('ouvre la session, suit la redirection et poste le bouton de la semaine', async () => {
    const pages = await recupererSemaines({ ...CONFIG_DEFAUT, base, nbSemaines: 2, pauseMs: 0 });
    expect(pages.map((p) => p.semaine.lundi)).toEqual(['2026-11-30', '2026-12-07']);
    expect(postsRecus.at(-1)).toContain('__EVENTVALIDATION=EVENTVALIDATION_49');
  });

  it('échoue clairement si la session n\'est pas ouverte', async () => {
    await expect(recupererSemaines({ ...CONFIG_DEFAUT, base, departement: 0, nbSemaines: 1, pauseMs: 0 })).rejects.toThrow(/page d'erreur/);
  });
});

describe('executer (bout en bout)', () => {
  const pages = [parserPage(fixture(49)), parserPage(fixture(50))];

  it('premier lancement puis détection d\'un changement de salle', async () => {
    const dossier = mkdtempSync(join(tmpdir(), 'edt-'));
    const silence = () => {};
    const maintenant = new Date('2026-12-03T07:00:00Z'); // 8h à Paris

    const r1 = await executer({ dossierData: dossier, recuperer: async () => pages, maintenant, log: silence });
    expect(r1).toEqual({ modifie: true, changements: [] });

    const r2 = await executer({ dossierData: dossier, recuperer: async () => pages, maintenant, log: silence });
    expect(r2).toEqual({ modifie: false, changements: [] });

    const modifiees = structuredClone(pages);
    modifiees[0].semaine.cours.find((c) => c.id === '2026-12-04_14:00_FI3A_R5A10')!.salle = 'INFO-002';
    const sortie = join(dossier, 'sortie.json');
    const r3 = await executer({ dossierData: dossier, recuperer: async () => modifiees, maintenant, log: silence, sortieChangements: sortie });
    expect(r3.modifie).toBe(true);
    expect(r3.changements.map((c) => c.message)).toEqual(['Ven. 4 déc. 14h00, NouvBD : RT-AMPHI → INFO-002']);

    const edt = JSON.parse(readFileSync(join(dossier, 'edt.json'), 'utf8')) as Edt;
    expect(edt.semaines.map((s) => s.lundi)).toEqual(['2026-11-30', '2026-12-07']);
    expect(JSON.parse(readFileSync(join(dossier, 'changements.json'), 'utf8')).entrees).toHaveLength(1);
    expect(JSON.parse(readFileSync(sortie, 'utf8'))).toHaveLength(1);
  });

  it('changements massifs : données mises à jour, sans notification ni historique', async () => {
    const dossier = mkdtempSync(join(tmpdir(), 'edt-'));
    const log = () => {};
    const maintenant = new Date('2026-12-03T07:00:00Z');
    await executer({ dossierData: dossier, recuperer: async () => pages, maintenant, log });
    const casse = structuredClone(pages);
    for (const c of casse[1].semaine.cours) c.salle = 'B-000'; // 33 cours modifiés d'un coup
    const sortie = join(dossier, 'sortie.json');
    const r = await executer({ dossierData: dossier, recuperer: async () => casse, maintenant, log, sortieChangements: sortie });
    expect(r.modifie).toBe(true);
    expect(r.changements).toEqual([]);
    expect(JSON.parse(readFileSync(sortie, 'utf8'))).toEqual([]);
    expect(existsSync(join(dossier, 'changements.json'))).toBe(false);
  });

  it('garde les semaines passées', async () => {
    const dossier = mkdtempSync(join(tmpdir(), 'edt-'));
    const log = () => {};
    await executer({ dossierData: dossier, recuperer: async () => pages, log });
    await executer({ dossierData: dossier, recuperer: async () => [pages[1]], log });
    const edt = JSON.parse(readFileSync(join(dossier, 'edt.json'), 'utf8')) as Edt;
    expect(edt.semaines.map((s) => s.lundi)).toEqual(['2026-11-30', '2026-12-07']);
  });
});

describe('maintenantParis', () => {
  it('heure d\'hiver et d\'été', () => {
    expect(maintenantParis(new Date('2026-12-03T07:00:00Z'))).toBe('2026-12-03T08:00');
    expect(maintenantParis(new Date('2027-06-14T07:00:00Z'))).toBe('2027-06-14T09:00');
  });
});
