import { parserPage, type PageEdt } from './parse.ts';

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

/** Récupère la semaine en cours et les suivantes. */
export async function recupererSemaines(config: ConfigFormadep = CONFIG_DEFAUT): Promise<PageEdt[]> {
  const session = new Session();
  await session.requete(`${config.base}/Extra/extra_edt?dep=${config.departement}`);
  await pause(config.pauseMs);

  const premiere = await session.requete(`${config.base}/multi/multi_edt.aspx?type=2&promo=${config.promo}`);
  const page0 = parserPage(premiere.html);
  const pages = [page0];

  const suivantes = page0.semainesDisponibles
    .filter((s) => s.lundi > page0.semaine.lundi)
    .sort((a, b) => a.lundi.localeCompare(b.lundi))
    .slice(0, config.nbSemaines - 1);

  const cible = new URL(page0.actionFormulaire || premiere.url, premiere.url).toString();
  for (const s of suivantes) {
    await pause(config.pauseMs);
    // Chaque POST part de l'état de la première page (viewstate), comme un clic sur le bouton de la semaine.
    const corps = new URLSearchParams({ ...page0.champsCaches, [s.bouton]: String(s.numero) });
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
