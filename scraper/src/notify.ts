// Envoie les notifications Web Push pour les changements détectés par main.ts.
// Usage (dans le workflow) : CHANGEMENTS_IN=changements.json npm run notify
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sendNotification, setVapidDetails, WebPushError, type PushSubscription } from 'web-push';
import type { Changement } from '../../shared/types.ts';
import { concerne } from './diff.ts';

/** Au-delà, les changements sont regroupés en une seule notification. */
export const MAX_NOTIFS_DETAILLEES = 3;

export interface Abonne {
  /** Pour les logs uniquement. */
  nom: string;
  groupe: string;
  sousGroupe: string | null;
  abonnement: PushSubscription;
}

export interface ContenuNotification {
  title: string;
  body: string;
  /** Page à ouvrir au clic (relative à l'app). */
  url: string;
  /** Une notification avec le même tag remplace la précédente. */
  tag: string;
}

const dateDe = (c: Changement) => (c.apres ?? c.avant)!.date;

/** Construit les notifications d'un abonné. Fonction pure, testée séparément de l'envoi. */
export function preparerNotifications(changements: Changement[], abonne: Pick<Abonne, 'groupe' | 'sousGroupe'>): ContenuNotification[] {
  const siens = changements.filter((c) => concerne(c, abonne.groupe, abonne.sousGroupe));
  if (siens.length <= MAX_NOTIFS_DETAILLEES) {
    return siens.map((c) => ({
      title: c.titre,
      body: c.message,
      url: `./?date=${dateDe(c)}`,
      tag: `${c.type}-${(c.apres ?? c.avant)!.id}`,
    }));
  }
  const lignes = siens.slice(0, MAX_NOTIFS_DETAILLEES).map((c) => `${c.titre} : ${c.message}`);
  return [
    {
      title: `${siens.length} changements dans ton emploi du temps`,
      body: [...lignes, `et ${siens.length - MAX_NOTIFS_DETAILLEES} autre(s)`].join('\n'),
      url: `./?date=${dateDe(siens[0])}`,
      tag: `resume-${Date.now()}`,
    },
  ];
}

export type Envoyeur = (abonnement: PushSubscription, contenu: ContenuNotification) => Promise<void>;

export interface BilanEnvoi {
  envoyees: number;
  echecs: number;
  /** Abonnements refusés par le service push (désinstallés ou expirés) : à retirer du secret. */
  expires: string[];
}

export async function envoyer(changements: Changement[], abonnes: Abonne[], envoyeur: Envoyeur, log = console.log): Promise<BilanEnvoi> {
  const bilan: BilanEnvoi = { envoyees: 0, echecs: 0, expires: [] };
  for (const a of abonnes) {
    const notifs = preparerNotifications(changements, a);
    if (!notifs.length) continue;
    for (const n of notifs) {
      try {
        await envoyeur(a.abonnement, n);
        bilan.envoyees++;
      } catch (e) {
        const code = e instanceof WebPushError ? e.statusCode : (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) {
          bilan.expires.push(a.nom);
          log(`abonnement expiré pour ${a.nom} : à retirer du secret ABONNEMENTS`);
          break;
        }
        bilan.echecs++;
        log(`échec d'envoi à ${a.nom} : ${(e as Error).message}`);
      }
    }
  }
  return bilan;
}

/** Lit la liste des abonnés depuis le secret (JSON). */
export function lireAbonnes(json: string | undefined): Abonne[] {
  if (!json?.trim()) return [];
  const liste = JSON.parse(json) as Abonne[];
  if (!Array.isArray(liste)) throw new Error('ABONNEMENTS doit être un tableau JSON');
  for (const a of liste) {
    if (!a.groupe || !a.abonnement?.endpoint || !a.abonnement.keys?.p256dh || !a.abonnement.keys?.auth) {
      throw new Error(`Abonné invalide : ${a.nom ?? '(sans nom)'}`);
    }
  }
  return liste;
}

// Exécution en ligne de commande
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const fichier = process.env.CHANGEMENTS_IN ?? '';
  const changements: Changement[] = fichier && existsSync(fichier) ? JSON.parse(readFileSync(fichier, 'utf8')) : [];
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;

  const test = process.env.NOTIF_TEST === 'true';

  if (!changements.length && !test) {
    console.log('aucun changement, rien à envoyer');
  } else if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    console.log('clés VAPID absentes : notifications désactivées');
  } else {
    setVapidDetails(VAPID_SUBJECT || 'mailto:formadep-edt@users.noreply.github.com', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    const abonnes = lireAbonnes(process.env.ABONNEMENTS);
    const envoyeur: Envoyeur = async (abonnement, contenu) => {
      await sendNotification(abonnement, JSON.stringify(contenu), { TTL: 24 * 3600, urgency: 'high', topic: contenu.tag.slice(0, 32).replace(/[^A-Za-z0-9_-]/g, '') });
    };
    if (test) {
      // Lancement manuel avec l'option "notification de test" : un message à chaque abonné.
      for (const a of abonnes) {
        await envoyeur(a.abonnement, { title: 'Notification de test', body: `Ça marche, ${a.nom} ! Tu seras prévenu si ton EDT change.`, url: './', tag: 'test' })
          .then(() => console.log(`test envoyé à ${a.nom}`))
          .catch((e) => console.log(`échec du test pour ${a.nom} : ${(e as Error).message}`));
      }
    }
    const bilan = await envoyer(changements, abonnes, envoyeur);
    console.log(`notifications : ${bilan.envoyees} envoyée(s), ${bilan.echecs} échec(s), ${bilan.expires.length} abonnement(s) expiré(s)`);
    if (bilan.echecs > 0 && bilan.envoyees === 0) process.exit(1);
  }
}
