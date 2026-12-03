import { useCallback, useEffect, useRef, useState } from 'react';
import type { Edt, HistoriqueChangements } from '../../../shared/types.ts';
import { DATA_URL, RAFRAICHIR_APRES_MS } from './config.ts';

export type Etat = 'chargement' | 'ok' | 'hors-ligne' | 'erreur';

export interface Donnees {
  edt: Edt | null;
  historique: HistoriqueChangements | null;
  etat: Etat;
  /** Date (ms) de la dernière synchronisation réussie avec le dépôt. */
  synchroLe: number | null;
}

const CLE = 'edt.cache';

function lireCache(): Donnees {
  try {
    const brut = localStorage.getItem(CLE);
    if (brut) {
      const c = JSON.parse(brut) as Omit<Donnees, 'etat'>;
      return { ...c, etat: 'chargement' };
    }
  } catch {
    // cache illisible : on repart de zéro
  }
  return { edt: null, historique: null, etat: 'chargement', synchroLe: null };
}

async function telecharger<T>(fichier: string): Promise<T | null> {
  // Paramètre anti-cache : le CDN de GitHub garde les fichiers quelques minutes.
  const rep = await fetch(`${DATA_URL}${fichier}?t=${Math.floor(Date.now() / 60000)}`, { cache: 'no-store' });
  if (rep.status === 404) return null;
  if (!rep.ok) throw new Error(`HTTP ${rep.status}`);
  return (await rep.json()) as T;
}

/** Données de l'EDT : affichage immédiat depuis le cache, puis mise à jour depuis le dépôt. */
export function useDonnees() {
  const [donnees, setDonnees] = useState<Donnees>(lireCache);
  const enCours = useRef(false);
  const synchroLe = useRef<number | null>(donnees.synchroLe);

  const rafraichir = useCallback(async () => {
    if (enCours.current) return;
    enCours.current = true;
    try {
      const [edt, historique] = await Promise.all([
        telecharger<Edt>('edt.json'),
        // L'historique n'existe qu'après le premier changement détecté : son absence ne bloque pas l'EDT.
        telecharger<HistoriqueChangements>('changements.json').catch(() => null),
      ]);
      if (!edt) throw new Error('edt.json introuvable');
      const suivant: Donnees = { edt, historique, etat: 'ok', synchroLe: Date.now() };
      synchroLe.current = suivant.synchroLe;
      setDonnees(suivant);
      try {
        localStorage.setItem(CLE, JSON.stringify({ edt, historique, synchroLe: suivant.synchroLe }));
      } catch {
        // quota dépassé : tant pis pour le cache
      }
    } catch {
      setDonnees((d) => ({ ...d, etat: navigator.onLine ? 'erreur' : 'hors-ligne' }));
    } finally {
      enCours.current = false;
    }
  }, []);

  useEffect(() => {
    void rafraichir();
    const auRetour = () => {
      if (document.visibilityState !== 'visible') return;
      if (!synchroLe.current || Date.now() - synchroLe.current > RAFRAICHIR_APRES_MS) void rafraichir();
    };
    document.addEventListener('visibilitychange', auRetour);
    window.addEventListener('online', auRetour);
    return () => {
      document.removeEventListener('visibilitychange', auRetour);
      window.removeEventListener('online', auRetour);
    };
  }, [rafraichir]);

  return { ...donnees, rafraichir };
}
