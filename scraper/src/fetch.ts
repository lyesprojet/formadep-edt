import { parserFormulaire, parserPage, type PageEdt } from './parse.ts';

export interface ConfigFormadep {
  base: string;
  /** Département (paramètre dep de la page publique). */
  departement: number;
  /** Identifiant de la promo (BUT Info FI3 = 61). */
  promo: number;
  /** Nombre de semaines à récupérer, semaine en cours comprise. */
  nbSemaines: number;
  /** Pause entre deux requêtes, pour ne pas surcharger le serveur. */
  pauseMs: number;
  /** Date du jour (AAAA-MM-JJ, heure de Paris). Par défaut : aujourd'hui. Utile pour les tests. */
  aujourdhui?: string;
}

export const CONFIG_DEFAUT: ConfigFormadep = {
  base: 'https://www.formadep360.fr',
  departement: 32,
  promo: 61,
  nbSemaines: 5,
  pauseMs: 1000,
};

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Petite session HTTP avec cookies. Formadep (ASP.NET) a besoin du cookie de session posé par la
 * page publique du département avant de servir l'emploi du temps d'une promo.
 */
class Session {
  private cookies = new Map<string, string>();

  async requete(url: string, init: RequestInit = {}): Promise<{ url: string; html: string }> {
    let courante = url;
    let options: RequestInit = init;
    for (let saut = 0; saut < 6; saut++) {
      const rep = await fetch(courante, {
        ...options,
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; formadep-edt/1.0; emploi du temps personnel)',
          'Accept-Language': 'fr-FR,fr;q=0.9',
          ...(this.cookies.size ? { Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
          ...(options.headers as Record<string, string> | undefined),
        },
      });
      for (const c of rep.headers.getSetCookie()) {
        const [paire] = c.split(';');
        const i = paire.indexOf('=');
        if (i > 0) this.cookies.set(paire.slice(0, i).trim(), paire.slice(i + 1).trim());
      }
      const destination = rep.headers.get('location');
      if (rep.status >= 300 && rep.status < 400 && destination) {
        courante = new URL(destination, courante).toString();
        if (/pageerreur/i.test(courante)) throw new Error(`Formadep a renvoyé sa page d'erreur (session expirée ou paramètre invalide) : ${courante}`);
        options = { method: 'GET' }; // un POST redirigé devient un GET
        continue;
      }
      if (!rep.ok) throw new Error(`HTTP ${rep.status} sur ${courante}`);
      if (/pageerreur/i.test(courante)) throw new Error(`Formadep a renvoyé sa page d'erreur (${courante})`);
      return { url: courante, html: await rep.text() };
    }
    throw new Error(`Trop de redirections depuis ${url}`);
  }
}

const aujourdhuiParis = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

function lundiDe(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/**
 * Récupère la semaine en cours et les suivantes.
 * Si la semaine en cours n'existe pas (vacances : Formadep renvoie la page sans grille),
 * on va directement aux semaines publiées à partir d'aujourd'hui. S'il n'y en a aucune,
 * le résultat est vide : rien n'est publié pour l'instant, ce n'est pas une erreur.
 */
export async function recupererSemaines(config: ConfigFormadep = CONFIG_DEFAUT): Promise<PageEdt[]> {
  const session = new Session();
  await session.requete(`${config.base}/Extra/extra_edt?dep=${config.departement}`);
  await pause(config.pauseMs);

  const premiere = await session.requete(`${config.base}/multi/multi_edt.aspx?type=2&promo=${config.promo}`);
  const formulaire = parserFormulaire(premiere.html);
  const avecSemaineEnCours = formulaire.aUneGrille && formulaire.semainesDisponibles.some((s) => s.active);

  // Sans grille ni bouton de semaine, la page n'est pas celle de l'emploi du temps : là, c'est une vraie erreur.
  if (!formulaire.aUneGrille && !formulaire.semainesDisponibles.length && !/rptsemaines|multi_edt/i.test(premiere.html)) {
    parserPage(premiere.html); // lève l'erreur explicite
  }

  const pages: PageEdt[] = [];
  let reference = lundiDe(config.aujourdhui ?? aujourdhuiParis());
  if (avecSemaineEnCours) {
    const page0 = parserPage(premiere.html);
    pages.push(page0);
    reference = page0.semaine.lundi;
  }

  const suivantes = formulaire.semainesDisponibles
    .filter((s) => (avecSemaineEnCours ? s.lundi > reference : s.lundi >= reference))
    .sort((a, b) => a.lundi.localeCompare(b.lundi))
    .slice(0, config.nbSemaines - pages.length);

  const cible = new URL(formulaire.actionFormulaire || premiere.url, premiere.url).toString();
  for (const s of suivantes) {
    await pause(config.pauseMs);
    // Chaque POST part de l'état de la première page (viewstate), comme un clic sur le bouton de la semaine.
    const corps = new URLSearchParams({ ...formulaire.champsCaches, [s.bouton]: String(s.numero) });
    const rep = await session.requete(cible, {
      method: 'POST',
      body: corps.toString(),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    const page = parserPage(rep.html);
    if (page.semaine.lundi !== s.lundi) {
      throw new Error(`Semaine ${s.numero} demandée, semaine du ${page.semaine.lundi} reçue`);
    }
    pages.push(page);
  }
  return pages;
}
