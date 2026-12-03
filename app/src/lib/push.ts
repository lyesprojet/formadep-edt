// Abonnement aux notifications Web Push.
// Le JSON produit est à coller dans le secret ABONNEMENTS du dépôt (lu par scraper/src/notify.ts).

export const pushSupporte = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** Sur iPhone, les notifications ne marchent que depuis l'app ajoutée à l'écran d'accueil. */
export const estInstallee = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const estIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

function cleVersOctets(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const brut = atob(base64);
  const out = new Uint8Array(new ArrayBuffer(brut.length));
  for (let i = 0; i < brut.length; i++) out[i] = brut.charCodeAt(i);
  return out;
}

export async function abonnementActuel(): Promise<PushSubscription | null> {
  if (!pushSupporte()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

/** Doit être appelé depuis un clic (exigence d'iOS). */
export async function sAbonner(clePublique: string): Promise<PushSubscription> {
  if (!clePublique) throw new Error('Clé VAPID absente : ajoute la variable VAPID_PUBLIC_KEY au dépôt puis redéploie.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications refusées. Tu peux les réactiver dans les réglages du téléphone.');
  const reg = await navigator.serviceWorker.ready;
  const existant = await reg.pushManager.getSubscription();
  if (existant) return existant;
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cleVersOctets(clePublique) });
}

export async function seDesabonner(): Promise<void> {
  const sub = await abonnementActuel();
  await sub?.unsubscribe();
}

/** Entrée à ajouter dans le secret ABONNEMENTS (tableau JSON). */
export function entreeAbonne(abonnement: PushSubscription, nom: string, groupe: string, sousGroupe: string | null): string {
  const json = abonnement.toJSON();
  return JSON.stringify({ nom: nom || 'moi', groupe, sousGroupe, abonnement: { endpoint: json.endpoint, keys: json.keys } }, null, 2);
}
