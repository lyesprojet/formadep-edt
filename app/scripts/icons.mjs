// Génère les icônes de l'app à partir du logo final (FI3, le 3 en citron vert).
// Le texte est converti en tracés avec la police Space Grotesk : le rendu ne dépend
// d'aucune police installée. Usage : npm run icons
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import opentype from 'opentype.js';
import sharp from 'sharp';

const ici = dirname(fileURLToPath(import.meta.url));
const pub = resolve(ici, '../public');
mkdirSync(pub, { recursive: true });

const ENCRE = '#111215';
const BLANC = '#F2F3F5';
const CITRON = '#D4FF3F';

const fichierPolice = resolve(ici, '../node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-700-normal.woff');
const buf = readFileSync(fichierPolice);
const police = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));

/**
 * Logo dans un carré de 100 x 100.
 * @param echelle taille du dessin (1 = icône normale, plus petit pour la version "maskable")
 * @param arrondi rayon des coins du fond (0 pour un carré plein)
 */
function svgLogo({ echelle = 1, arrondi = 22.5 } = {}) {
  const taille = 32 * echelle;
  const approche = -1.5 * echelle;
  const lFI = police.getAdvanceWidth('FI', taille) + approche;
  const l3 = police.getAdvanceWidth('3', taille);
  const x0 = 50 - (lFI + l3) / 2;
  const base = 50 + 9 * echelle;
  const fi = police.getPath('F', x0, base, taille).toPathData(2)
    + police.getPath('I', x0 + police.getAdvanceWidth('F', taille) + approche, base, taille).toPathData(2);
  const trois = police.getPath('3', x0 + lFI, base, taille).toPathData(2);
  const tw = 14 * echelle;
  const th = 4.5 * echelle;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
<rect width="100" height="100" rx="${arrondi}" fill="${ENCRE}"/>
<path d="${fi}" fill="${BLANC}"/>
<path d="${trois}" fill="${CITRON}"/>
<rect x="${50 - tw / 2}" y="${50 + 19 * echelle}" width="${tw}" height="${th}" rx="${th / 2}" fill="${CITRON}"/>
</svg>
`;
}

const png = (svg, taille, nom) => sharp(Buffer.from(svg), { density: 72 * (taille / 100) * 4 })
  .resize(taille, taille)
  .png()
  .toFile(resolve(pub, nom));

// Favicon (coins arrondis) et icônes. iOS arrondit lui-même : apple-touch-icon carrée et pleine.
writeFileSync(resolve(pub, 'favicon.svg'), svgLogo());
await png(svgLogo({ arrondi: 0 }), 180, 'apple-touch-icon.png');
await png(svgLogo({ arrondi: 0 }), 192, 'pwa-192.png');
await png(svgLogo({ arrondi: 0 }), 512, 'pwa-512.png');
// "maskable" : le dessin doit tenir dans le cercle central (80 %), d'où l'échelle réduite.
await png(svgLogo({ arrondi: 0, echelle: 0.8 }), 512, 'maskable-512.png');
console.log('icônes générées dans', pub);
