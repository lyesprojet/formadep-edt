import type { ReactNode } from 'react';
import type { Changement } from '../../../shared/types.ts';
import type { useDonnees } from '../lib/donnees.ts';
import type { Reglages } from '../lib/reglages.ts';

export interface EcranProps {
  /** Jour affiché (AAAA-MM-JJ). */
  date: string;
  setDate: (d: string) => void;
  /** Ouvre l'onglet Jour sur cette date. */
  allerAuJour: (d: string) => void;
  /** Aujourd'hui, heure de Paris. */
  aujourdhui: string;
  reglages: Reglages;
  modifierReglages: (patch: Partial<Reglages>) => void;
  donnees: ReturnType<typeof useDonnees>;
  /** Changements récents par id de cours. */
  changements: Map<string, Changement>;
  /** En-tête commun : titre et contenu propre à l'écran (pilules...). */
  entete: (titre: ReactNode, enfants?: ReactNode) => ReactNode;
}
