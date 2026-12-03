import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Entete } from './composants/Entete.tsx';
import { Jour } from './ecrans/Jour.tsx';
import { Reglages } from './ecrans/Reglages.tsx';
import { Semaine } from './ecrans/Semaine.tsx';
import type { EcranProps } from './ecrans/types.ts';
import { useDonnees } from './lib/donnees.ts';
import { changementsParCours, concerne, groupesDisponibles, jourInitial, semaineDe } from './lib/edt.ts';
import { ajouterJours, ilYa, jourSemaine } from './lib/format.ts';
import { useReglages } from './lib/reglages.ts';

type Onglet = 'jour' | 'semaine' | 'reglages';

/** Date du jour à Paris (AAAA-MM-JJ), quel que soit le fuseau du téléphone. */
const aujourdhuiParis = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

/** Date demandée par une notification (?date=AAAA-MM-JJ). */
function dateDemandee(): string | null {
  const d = new URLSearchParams(location.search).get('date');
  return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
}

export default function App() {
  const [onglet, setOnglet] = useState<Onglet>('jour');
  const aujourdhui = aujourdhuiParis();
  const [date, setDate] = useState(() => {
    const d = dateDemandee();
    return d && jourSemaine(d) <= 4 ? d : jourInitial(aujourdhui);
  });
  const [reglages, modifierReglages] = useReglages();
  const donnees = useDonnees();

  // Le service worker transmet la date quand on touche une notification et que l'app est déjà ouverte.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const recevoir = (e: MessageEvent) => {
      if (e.data?.type === 'ouvrir-date' && typeof e.data.date === 'string') {
        setDate(e.data.date);
        setOnglet('jour');
        void donnees.rafraichir();
      }
    };
    navigator.serviceWorker.addEventListener('message', recevoir);
    return () => navigator.serviceWorker.removeEventListener('message', recevoir);
  }, [donnees.rafraichir]);

  const changements = useMemo(() => {
    const tous = changementsParCours(donnees.historique);
    for (const [id, c] of tous) if (!c.apres || !concerne(c.apres, reglages.groupe, reglages.sousGroupe)) tous.delete(id);
    return tous;
  }, [donnees.historique, reglages.groupe, reglages.sousGroupe]);

  const lundi = ajouterJours(date, -jourSemaine(date));
  const sousGroupes = donnees.edt ? (groupesDisponibles(donnees.edt).find((g) => g.groupe === reglages.groupe)?.sousGroupes ?? []) : [];

  const entete = (titre: ReactNode, enfants?: ReactNode) => (
    <Entete
      lundi={lundi}
      semaine={semaineDe(donnees.edt, lundi)}
      onSemaine={(l) => setDate(ajouterJours(l, jourSemaine(date)))}
      sousGroupe={reglages.sousGroupe}
      choixSousGroupes={sousGroupes}
      onSousGroupe={(sg) => modifierReglages({ sousGroupe: sg })}
      titre={titre}
    >
      {enfants}
    </Entete>
  );

  const props: EcranProps = {
    date, setDate, aujourdhui, reglages, modifierReglages, donnees, changements, entete,
    allerAuJour: (d) => { setDate(d); setOnglet('jour'); },
  };

  return (
    <div className="app">
      {onglet === 'jour' && <Jour {...props} />}
      {onglet === 'semaine' && <Semaine {...props} />}
      {onglet === 'reglages' && <Reglages {...props} />}

      {onglet !== 'reglages' && donnees.etat !== 'ok' && donnees.etat !== 'chargement' && (
        <div className="etat" role="status">
          {donnees.etat === 'hors-ligne' ? 'Hors ligne' : 'Mise à jour impossible'}
          {donnees.synchroLe ? ` · dernière synchro ${ilYa(new Date(donnees.synchroLe).toISOString())}` : ''}
          <button onClick={() => void donnees.rafraichir()}>Réessayer</button>
        </div>
      )}

      <nav className="onglets" aria-label="Navigation">
        {([['jour', 'Jour'], ['semaine', 'Semaine'], ['reglages', 'Réglages']] as const).map(([id, libelle]) => (
          <button key={id} aria-current={onglet === id ? 'page' : undefined} onClick={() => setOnglet(id)}>{libelle}</button>
        ))}
      </nav>
    </div>
  );
}
