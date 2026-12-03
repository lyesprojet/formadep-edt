/** Dossier data/ du dépôt, mis à jour par le workflow GitHub Actions. */
export const DATA_URL: string =
  import.meta.env.VITE_DATA_URL ?? 'https://raw.githubusercontent.com/lyesprojet/formadep-edt/main/data/';

/** Clé publique VAPID (variable du dépôt VAPID_PUBLIC_KEY, injectée au build). */
export const VAPID_PUBLIC_KEY: string = import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '';

export const FORMADEP_URL = 'https://www.formadep360.fr/Extra/extra_edt?dep=32';
export const DEPOT_URL = 'https://github.com/lyesprojet/formadep-edt';

/** Au-delà, les données sont rechargées quand l'app revient au premier plan. */
export const RAFRAICHIR_APRES_MS = 5 * 60 * 1000;
/** Un cours modifié reste mis en avant pendant cette durée. */
export const CHANGEMENT_RECENT_MS = 7 * 24 * 3600 * 1000;
