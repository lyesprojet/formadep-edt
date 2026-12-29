import { parse, type HTMLElement } from 'node-html-parser';
import type { Cours, Semaine } from '../../shared/types.ts';

/** Heure correspondant au bord gauche de la grille Formadep. */
const DEBUT_GRILLE_MIN = 8 * 60;
/** Hauteur d'une ligne "jour" dans la grille, en pixels. */
const HAUTEUR_JOUR_DEFAUT = 72;

export interface SemaineDisponible {
  numero: number;
  /** Nom du bouton ASP.NET à envoyer pour afficher cette semaine. */
  bouton: string;
  lundi: string;
  vendredi: string;
  active: boolean;
}

export interface PageEdt {
  semaine: Semaine;
  semainesDisponibles: SemaineDisponible[];
  /** Champs cachés du formulaire (viewstate...) pour naviguer vers une autre semaine. */
  champsCaches: Record<string, string>;
  actionFormulaire: string;
  /** Avertissements non bloquants (blocs non reconnus...). */
  avertissements: string[];
}

export class ErreurParsing extends Error {}

// ---------- utilitaires ----------

function lireStyle(el: HTMLElement): Record<string, string> {
  const out: Record<string, string> = {};
  for (const decl of (el.getAttribute('style') ?? '').split(';')) {
    const i = decl.indexOf(':');
    if (i > 0) out[decl.slice(0, i).trim().toLowerCase()] = decl.slice(i + 1).trim();
  }
  return out;
}

function px(style: Record<string, string>, prop: string): number {
  const v = parseFloat(style[prop] ?? '');
  return Number.isFinite(v) ? v : NaN;
}

function decoder(s: string): string {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
}

/** Découpe le contenu HTML d'une cellule en lignes de texte (séparées par <br>). */
function lignes(el: HTMLElement): string[] {
  return el.innerHTML
    .split(/<br\s*\/?>/i)
    .map((p) => decoder(p.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

const hhmm = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** "30/11/26" -> "2026-11-30" */
function dateCourte(s: string): string {
  const m = s.match(/(\d{2})\/(\d{2})\/(\d{2,4})/);
  if (!m) throw new ErreurParsing(`Date illisible : "${s}"`);
  const annee = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${annee}-${m[2]}-${m[1]}`;
}

function ajouterJours(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// ---------- texte d'un bloc ----------

export interface TexteCours {
  groupe: string;
  sousGroupe: string | null;
  code: string | null;
  nom: string;
  salle: string | null;
  profs: string[];
  autonomie: boolean;
  /** Bloc sans préfixe de groupe (ex. "Salon SAÉ") : le groupe se déduit de la position. */
  evenement: boolean;
}

/**
 * Interprète le texte d'un bloc. Formats rencontrés :
 *   "FI3A-R5A10 NouvBD - RT-AMPHI" / "CHIBANI"
 *   "FI3A-R5A07-AutoProd - INFO-013" / "CHIBANI"
 *   "FI3A-SAE5A01-DEV - INFO-013" / "Autonomie FI3A"
 *   "FI3A-SAE5A01-DEV" / "Autonomie FI3A"                 (pas de salle)
 *   "FI3A-FI3A1-R5A09-VirtAv - INFO-013 - ATTAL"          (sous-groupe, une seule ligne)
 *   "FI3A-R5A08-QDev - INFO-013," / "BELAICHE,CHIBANI"     (plusieurs profs)
 *   "Salon SAÉ - !" / "CHIBANI"                            (événement sans groupe)
 * @param groupesConnus groupes de la promo (ex. ["FI3A", "FI3C"]) : un texte qui ne commence
 *   par aucun d'eux est un événement, dont le groupe sera déduit de la position du bloc.
 */
export function interpreterTexte(lignesTexte: string[], groupesConnus?: string[]): TexteCours {
  const [ligne1 = '', ...reste] = lignesTexte;
  const parties = ligne1.split(/\s+-\s+/).map((p) => p.trim());
  const tete = parties[0] ?? '';
  const nettoyerSalle = (s: string | undefined) => {
    const v = s ? s.replace(/[.,;\s]+$/, '').trim() : '';
    return /[A-Za-z0-9]{2,}/.test(v) ? v : null; // "!" ou vide : pas une salle
  };

  if (groupesConnus?.length && !groupesConnus.includes(tete.split('-')[0].trim())) {
    const autres = [...parties.slice(2), ...reste].filter(Boolean).join(',');
    return {
      groupe: '', sousGroupe: null, code: null, nom: tete, salle: nettoyerSalle(parties[1]),
      profs: autres.split(',').map((p) => p.trim()).filter(Boolean), autonomie: false, evenement: true,
    };
  }

  const tokens = tete.split('-');
  const groupe = tokens.shift() ?? '';
  let sousGroupe: string | null = null;
  if (tokens.length && tokens[0].startsWith(groupe) && tokens[0].length > groupe.length && /^[A-Z0-9]+$/.test(tokens[0])) {
    sousGroupe = tokens.shift()!;
  }
  const module = tokens.join('-').trim();
  const mCode = module.match(/^((?:SAE|R)\d+[A-Z]\d+)[\s-]*(.*)$/i);
  const code = mCode ? mCode[1].toUpperCase() : null;
  const nom = (mCode ? mCode[2] : module).trim() || code || module;

  const salle = nettoyerSalle(parties[1]);

  // Profs : 3e partie de la ligne 1 (format sous-groupe) ou lignes suivantes.
  const brutProfs = [parties.slice(2).join(' - '), ...reste].filter(Boolean).join(',');
  const autonomie = /^autonomie\b/i.test(brutProfs.trim());
  const profs = autonomie
    ? []
    : brutProfs.split(',').map((p) => p.trim()).filter(Boolean);

  return { groupe, sousGroupe, code, nom, salle, profs, autonomie, evenement: false };
}

// ---------- page complète ----------

export interface Formulaire {
  semainesDisponibles: SemaineDisponible[];
  champsCaches: Record<string, string>;
  actionFormulaire: string;
  /** La page contient-elle la grille de l'emploi du temps ? */
  aUneGrille: boolean;
}

/**
 * Lit le formulaire de navigation (boutons des semaines, champs cachés) sans exiger la grille.
 * Pendant les vacances, Formadep peut renvoyer la page sans grille : on s'en sert pour aller
 * directement aux semaines publiées.
 */
export function parserFormulaire(html: string): Formulaire {
  const root = parse(html);
  const semainesDisponibles: SemaineDisponible[] = root
    .querySelectorAll('input[type=submit]')
    .filter((b) => (b.getAttribute('name') ?? '').startsWith('rptsemaines'))
    .map((b) => {
      const titre = b.getAttribute('title') ?? '';
      const dates = titre.match(/\d{2}\/\d{2}\/\d{2,4}/g) ?? [];
      return {
        numero: Number(b.getAttribute('value')),
        bouton: b.getAttribute('name')!,
        lundi: dates[0] ? dateCourte(dates[0]) : '',
        vendredi: dates[1] ? dateCourte(dates[1]) : '',
        active: /\bbtn-primary\b/.test(b.getAttribute('class') ?? ''),
      };
    })
    .filter((s) => s.lundi);
  const champsCaches: Record<string, string> = {};
  for (const i of root.querySelectorAll('input[type=hidden]')) {
    const n = i.getAttribute('name');
    if (n) champsCaches[n] = decoder(i.getAttribute('value') ?? '');
  }
  const actionFormulaire = decoder(root.querySelector('form')?.getAttribute('action') ?? '');
  return { semainesDisponibles, champsCaches, actionFormulaire, aUneGrille: !!root.querySelector('#paneledt') };
}

export function parserPage(html: string): PageEdt {
  const root = parse(html);
  const avertissements: string[] = [];

  const panneau = root.querySelector('#paneledt');
  if (!panneau) throw new ErreurParsing('Panneau #paneledt introuvable (page d\'erreur ou session expirée ?)');

  const { semainesDisponibles, champsCaches, actionFormulaire } = parserFormulaire(html);
  const active = semainesDisponibles.find((s) => s.active);
  if (!active) throw new ErreurParsing('Semaine active introuvable');

  // Jours : tables .LayerDay, position verticale dans le div parent.
  const jours = root.querySelectorAll('table.LayerDay').map((t) => {
    const conteneur = t.parentNode as HTMLElement;
    const style = lireStyle(conteneur);
    const [, jj, mm] = (lignes(t.querySelector('td') ?? t).join(' ').match(/(\d{2})\/(\d{2})/) ?? []);
    return { top: px(style, 'top'), hauteur: px(style, 'height') || HAUTEUR_JOUR_DEFAUT, jj, mm };
  });
  if (!jours.length) throw new ErreurParsing('Aucun jour trouvé dans la grille');

  // Date complète de chaque jour à partir du lundi de la semaine active.
  const datesJours = jours.map((j) => {
    for (let k = 0; k < 7; k++) {
      const iso = ajouterJours(active.lundi, k);
      if (iso.slice(5) === `${j.mm}-${j.jj}`) return iso;
    }
    throw new ErreurParsing(`Jour ${j.jj}/${j.mm} hors de la semaine du ${active.lundi}`);
  });

  // Échelle horizontale : lignes LayerQuadHour (une par demi-heure, la 1re à 8h30).
  const lignesHeures = [
    ...new Set(
      panneau
        .querySelectorAll('div')
        .filter((d) => (d.getAttribute('id') ?? '').startsWith('LayerQuadHour'))
        .map((d) => px(lireStyle(d), 'left'))
        .filter(Number.isFinite),
    ),
  ].sort((a, b) => a - b);
  let pxParHeure = 104;
  let origine = 106;
  if (lignesHeures.length >= 3) {
    const ecarts = lignesHeures.slice(1).map((v, i) => v - lignesHeures[i]).sort((a, b) => a - b);
    const pas = ecarts[Math.floor(ecarts.length / 2)];
    pxParHeure = pas * 2;
    origine = lignesHeures[0] - pas;
  } else {
    avertissements.push('Lignes horaires introuvables, échelle par défaut utilisée');
  }
  const versMinutes = (x: number) => Math.round((DEBUT_GRILLE_MIN + ((x - origine) / pxParHeure) * 60) / 5) * 5;

  // Groupes de la promo : étiquettes à droite de la grille (" FI3A<br>FI3C").
  const bordDroit = (() => {
    const g = panneau.querySelectorAll('div').find((d) => (d.getAttribute('id') ?? '').startsWith('LayerQuadGroup'));
    const st = g ? lireStyle(g) : {};
    const v = px(st, 'left') + px(st, 'width');
    return Number.isFinite(v) ? v : 1300;
  })();
  const enfants = panneau.childNodes.filter((n): n is HTMLElement => (n as HTMLElement).tagName === 'DIV');

  // Groupes de la promo : préfixes des cours ("FI3A-...", "FI3C-..."), rangés de haut en bas
  // d'après leur position dans la ligne du jour. On ne se fie pas aux étiquettes à droite de la
  // grille, dont la mise en page (tableaux imbriqués) est fragile.
  const positions = new Map<string, number[]>();
  for (const d of enfants.filter((e) => e.classList.contains('dd'))) {
    const st = lireStyle(d);
    const top = px(st, 'top');
    const jour = jours.find((j) => top >= j.top - 1 && top < j.top + j.hauteur);
    const prefixe = (lignes(d.querySelector('span.tpetit') ?? d)[0] ?? '').split('-')[0].trim();
    if (!jour || !/^[A-Z][A-Z0-9]+$/.test(prefixe)) continue;
    if (!positions.has(prefixe)) positions.set(prefixe, []);
    positions.get(prefixe)!.push((top - jour.top) / jour.hauteur);
  }
  const moyenne = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const groupesConnus = [...positions].sort(([, a], [, b]) => moyenne(a) - moyenne(b)).map(([g]) => g);

  // Blocs de cours : div.dd, mais aussi les autres blocs placés dans la grille (événements comme "Salon SAÉ").
  const blocs = enfants.filter((d) => {
    if (d.classList.contains('dd')) return true;
    const id = d.getAttribute('id') ?? '';
    if (id.startsWith('LayerQuad') || d.querySelector('table.LayerDay')) return false;
    const st = lireStyle(d);
    const [l, t, w, h] = [px(st, 'left'), px(st, 'top'), px(st, 'width'), px(st, 'height')];
    return [l, t, w, h].every(Number.isFinite) && w >= 8 && h >= 8 && l >= origine - 10 && l < bordDroit - 5 && lignes(d).length > 0;
  });

  const vus = new Set<string>();
  const ids = new Map<string, number>();
  const cours: Cours[] = [];
  for (const bloc of blocs) {
    const style = lireStyle(bloc);
    const left = px(style, 'left');
    const top = px(style, 'top');
    const width = px(style, 'width');
    const height = px(style, 'height');
    const cellule = bloc.querySelector('span.tpetit') ?? bloc.querySelector('td') ?? bloc;
    const texte = lignes(cellule);
    const brut = texte.join(' | ');
    if (![left, top, width].every(Number.isFinite) || !texte.length) {
      avertissements.push(`Bloc ignoré (position ou texte manquant) : ${brut}`);
      continue;
    }
    const iJour = jours.findIndex((j) => top >= j.top - 1 && top < j.top + j.hauteur);
    if (iJour < 0) {
      avertissements.push(`Bloc hors des jours (top=${top}) : ${brut}`);
      continue;
    }
    const jour = jours[iJour];
    const debut = versMinutes(left);
    const fin = versMinutes(left + width);
    const t = interpreterTexte(texte, groupesConnus);
    if (!t.code && !t.evenement) avertissements.push(`Module non reconnu : ${brut}`);

    // Groupe(s) : d'après le texte, sinon d'après la position (moitié haute = 1er groupe ;
    // un bloc sur toute la hauteur du jour concerne toute la promo).
    let groupes = [t.groupe];
    if (t.evenement) {
      const rel = top - jour.top;
      if (!groupesConnus.length) groupes = [''];
      else if (Number.isFinite(height) && height >= jour.hauteur * 0.6) groupes = groupesConnus;
      else groupes = [groupesConnus[Math.min(groupesConnus.length - 1, Math.floor((rel / jour.hauteur) * groupesConnus.length))]];
    }

    const date = datesJours[iJour];
    for (const groupe of groupes) {
      const cle = [date, debut, fin, groupe, brut].join('|');
      if (vus.has(cle)) continue; // Formadep répète souvent le même bloc
      vus.add(cle);

      const etiquette = t.code ?? (t.nom.normalize('NFD').replace(/[^A-Za-z0-9]+/g, '') || 'bloc');
      let id = `${date}_${hhmm(debut)}_${t.sousGroupe ?? groupe}_${etiquette}`;
      const n = ids.get(id) ?? 0;
      ids.set(id, n + 1);
      if (n > 0) id += `_${n + 1}`;

      cours.push({
        id,
        date,
        debut: hhmm(debut),
        fin: hhmm(fin),
        groupe,
        sousGroupe: t.sousGroupe,
        code: t.code,
        nom: t.nom,
        salle: t.salle,
        profs: t.profs,
        autonomie: t.autonomie,
        brut,
      });
    }
  }

  cours.sort((a, b) => (a.date + a.debut + a.groupe).localeCompare(b.date + b.debut + b.groupe));

  return {
    semaine: { numero: active.numero, lundi: active.lundi, cours },
    semainesDisponibles,
    champsCaches,
    actionFormulaire,
    avertissements,
  };
}
