import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ajouterJours, plageSemaine } from '../lib/format.ts';
import type { Semaine } from '../../../shared/types.ts';

export const Chevron = ({ sens }: { sens: 'gauche' | 'droite' | 'bas' }) => (
  <svg width={sens === 'bas' ? 12 : 18} height={sens === 'bas' ? 12 : 18} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={sens === 'bas' ? 3 : 2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={sens === 'gauche' ? 'M15 18l-6-6 6-6' : sens === 'droite' ? 'M9 18l6-6-6-6' : 'M6 9l6 6 6-6'} />
  </svg>
);

interface PropsMenu {
  sousGroupe: string | null;
  choix: string[];
  onChoisir: (sg: string) => void;
}

/** Puce "FI3A1" en haut à droite, qui ouvre le choix du sous-groupe. */
function MenuSousGroupe({ sousGroupe, choix, onChoisir }: PropsMenu) {
  const [ouvert, setOuvert] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ouvert) return;
    const fermer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOuvert(false);
    };
    document.addEventListener('pointerdown', fermer);
    return () => document.removeEventListener('pointerdown', fermer);
  }, [ouvert]);

  return (
    <div className="puce-groupe" ref={ref}>
      <button aria-haspopup="menu" aria-expanded={ouvert} aria-label={`Sous-groupe ${sousGroupe ?? ''}, changer`} onClick={() => setOuvert((o) => !o)}>
        <span className="point" />
        {sousGroupe ?? 'Groupe'}
        <Chevron sens="bas" />
      </button>
      {ouvert && (
        <div className="menu" role="menu">
          {choix.map((sg) => (
            <button key={sg} role="menuitemradio" aria-checked={sg === sousGroupe} onClick={() => { onChoisir(sg); setOuvert(false); }}>
              {sg}
              {sg === sousGroupe && <span className="point" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface PropsEntete {
  lundi: string;
  semaine: Semaine | null;
  onSemaine: (lundi: string) => void;
  sousGroupe: string | null;
  choixSousGroupes: string[];
  onSousGroupe: (sg: string) => void;
  titre: ReactNode;
  children?: ReactNode;
}

export function Entete({ lundi, semaine, onSemaine, sousGroupe, choixSousGroupes, onSousGroupe, titre, children }: PropsEntete) {
  return (
    <header className="entete">
      <div className="entete-haut">
        <div className="nav-semaine">
          <button className="fleche" aria-label="Semaine précédente" onClick={() => onSemaine(ajouterJours(lundi, -7))}><Chevron sens="gauche" /></button>
          <span>{semaine ? `Sem. ${semaine.numero} · ` : ''}{plageSemaine(lundi)}</span>
          <button className="fleche" aria-label="Semaine suivante" onClick={() => onSemaine(ajouterJours(lundi, 7))}><Chevron sens="droite" /></button>
        </div>
        {choixSousGroupes.length > 0 && <MenuSousGroupe sousGroupe={sousGroupe} choix={choixSousGroupes} onChoisir={onSousGroupe} />}
      </div>
      <h1 className="titre">{titre}</h1>
      {children}
    </header>
  );
}
