// Enregistre les pages HTML brutes de Formadep dans test/fixtures/reel/ pour les comparer
// aux fixtures reconstruites ou ajouter des cas de test. Usage : npm run capture
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG_DEFAUT } from './fetch.ts';

const dossier = resolve(dirname(fileURLToPath(import.meta.url)), '../test/fixtures/reel');
mkdirSync(dossier, { recursive: true });

// On refait les deux premières requêtes à la main pour garder le HTML tel quel.
const jar: string[] = [];
const get = async (url: string) => {
  const r = await fetch(url, { headers: { Cookie: jar.join('; ') } });
  for (const c of r.headers.getSetCookie()) jar.push(c.split(';')[0]);
  return r.text();
};
await get(`${CONFIG_DEFAUT.base}/Extra/extra_edt?dep=${CONFIG_DEFAUT.departement}`);
const html = await get(`${CONFIG_DEFAUT.base}/multi/multi_edt.aspx?type=2&promo=${CONFIG_DEFAUT.promo}`);
const fichier = resolve(dossier, `page-${new Date().toISOString().slice(0, 10)}.html`);
writeFileSync(fichier, html);
console.log(`Page enregistrée : ${fichier} (${html.length} caractères)`);
