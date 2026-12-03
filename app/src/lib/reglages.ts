import { useCallback, useState } from 'react';

export interface Reglages {
  groupe: string;
  sousGroupe: string | null;
  /** Prénom utilisé dans le JSON d'abonnement (pour s'y retrouver dans le secret). */
  nom: string;
}

const CLE = 'edt.reglages';
export const REGLAGES_DEFAUT: Reglages = { groupe: 'FI3A', sousGroupe: 'FI3A1', nom: '' };

export function lireReglages(stockage: Pick<Storage, 'getItem'> = localStorage): Reglages {
  try {
    const brut = stockage.getItem(CLE);
    return brut ? { ...REGLAGES_DEFAUT, ...JSON.parse(brut) } : REGLAGES_DEFAUT;
  } catch {
    return REGLAGES_DEFAUT;
  }
}

export function useReglages() {
  const [reglages, setReglages] = useState<Reglages>(() => lireReglages());
  const modifier = useCallback((patch: Partial<Reglages>) => {
    setReglages((r) => {
      const suivant = { ...r, ...patch };
      try {
        localStorage.setItem(CLE, JSON.stringify(suivant));
      } catch {
        // stockage indisponible (navigation privée) : le réglage vaut pour la session
      }
      return suivant;
    });
  }, []);
  return [reglages, modifier] as const;
}
