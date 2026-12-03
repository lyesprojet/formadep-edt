import { useEffect, useState } from 'react';
import { DEPOT_URL, FORMADEP_URL, VAPID_PUBLIC_KEY } from '../lib/config.ts';
import { derniersChangements, groupesDisponibles } from '../lib/edt.ts';
import { ilYa } from '../lib/format.ts';
import { abonnementActuel, entreeAbonne, estInstallee, estIos, pushSupporte, sAbonner, seDesabonner } from '../lib/push.ts';
import type { EcranProps } from './types.ts';

function Notifications({ reglages, modifierReglages }: Pick<EcranProps, 'reglages' | 'modifierReglages'>) {
  const [abonnement, setAbonnement] = useState<PushSubscription | null>(null);
  const [erreur, setErreur] = useState('');
  const [copie, setCopie] = useState(false);
  const [occupe, setOccupe] = useState(false);

  useEffect(() => {
    abonnementActuel().then(setAbonnement).catch(() => setAbonnement(null));
  }, []);

  if (!pushSupporte() || (estIos() && !estInstallee())) {
    return (
      <p>
        Pour recevoir les notifications sur iPhone, ajoute d'abord l'app à l'écran d'accueil : dans Safari, bouton
        Partager, puis « Sur l'écran d'accueil ». Ouvre ensuite l'app depuis son icône et reviens ici.
      </p>
    );
  }

  const activer = async () => {
    setErreur('');
    setOccupe(true);
    try {
      setAbonnement(await sAbonner(VAPID_PUBLIC_KEY));
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setOccupe(false);
    }
  };

  const desactiver = async () => {
    setOccupe(true);
    await seDesabonner().catch(() => undefined);
    setAbonnement(null);
    setOccupe(false);
  };

  const json = abonnement ? entreeAbonne(abonnement, reglages.nom, reglages.groupe, reglages.sousGroupe) : '';
  const copier = async () => {
    await navigator.clipboard.writeText(json);
    setCopie(true);
    setTimeout(() => setCopie(false), 2000);
  };

  return (
    <>
      <p>Tu reçois une notification quand un de tes cours est ajouté, supprimé, déplacé ou change de salle.</p>
      <label className="champ">
        Ton prénom (pour t'y retrouver dans la liste des abonnés)
        <input value={reglages.nom} onChange={(e) => modifierReglages({ nom: e.target.value })} placeholder="Elias" autoComplete="given-name" />
      </label>
      {!abonnement ? (
        <button className="bouton" onClick={activer} disabled={occupe}>Activer les notifications</button>
      ) : (
        <>
          <p>
            Dernière étape : copie ce bloc et ajoute-le au secret <b>ABONNEMENTS</b> du dépôt GitHub (c'est un tableau JSON,
            entre crochets). Recopie-le si tu changes de sous-groupe.
          </p>
          <pre className="json">{json}</pre>
          <button className="bouton" onClick={copier}>{copie ? 'Copié' : 'Copier'}</button>
          <button className="bouton secondaire" onClick={desactiver} disabled={occupe}>Désactiver sur ce téléphone</button>
        </>
      )}
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
    </>
  );
}

export function Reglages({ reglages, modifierReglages, donnees }: EcranProps) {
  const groupes = donnees.edt ? groupesDisponibles(donnees.edt) : [];
  const groupe = groupes.find((g) => g.groupe === reglages.groupe);
  const changements = derniersChangements(donnees.historique, reglages.groupe, reglages.sousGroupe);

  return (
    <>
      <header className="entete">
        <h1 className="titre">Réglages</h1>
      </header>
      <main className="contenu">
        <section className="section">
          <h2>Mon groupe</h2>
          <div className="segments" role="group" aria-label="Groupe">
            {groupes.map((g) => (
              <button key={g.groupe} aria-pressed={g.groupe === reglages.groupe}
                onClick={() => modifierReglages({ groupe: g.groupe, sousGroupe: g.sousGroupes[0] ?? null })}>
                {g.groupe}
              </button>
            ))}
          </div>
          {groupe && groupe.sousGroupes.length > 0 && (
            <div className="segments" role="group" aria-label="Sous-groupe">
              {groupe.sousGroupes.map((sg) => (
                <button key={sg} aria-pressed={sg === reglages.sousGroupe} onClick={() => modifierReglages({ sousGroupe: sg })}>{sg}</button>
              ))}
            </div>
          )}
        </section>

        <section className="section">
          <h2>Notifications</h2>
          <Notifications reglages={reglages} modifierReglages={modifierReglages} />
        </section>

        <section className="section liste-changements">
          <h2>Derniers changements</h2>
          {changements.length ? (
            <ul>
              {changements.map(({ detecteLe, changement }, i) => (
                <li key={i}>
                  <b>{changement.titre}</b>
                  <span>{changement.message}</span>
                  <small>Détecté {ilYa(detecteLe)}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p>Aucun changement détecté pour ton groupe ces derniers temps.</p>
          )}
        </section>

        <section className="section">
          <h2>Données</h2>
          <p>
            L'emploi du temps est relevé sur Formadep toutes les 30 minutes, de 6h à 22h30.
            {donnees.edt && <> Dernière modification de l'EDT : {ilYa(donnees.edt.genereLe)}.</>}
            {donnees.synchroLe && <> Synchronisé {ilYa(new Date(donnees.synchroLe).toISOString())}.</>}
          </p>
          <button className="bouton secondaire" onClick={() => void donnees.rafraichir()}>Actualiser maintenant</button>
          <div className="liens">
            <a href={FORMADEP_URL} target="_blank" rel="noreferrer">Ouvrir Formadep</a>
            <a href={DEPOT_URL} target="_blank" rel="noreferrer">Code source sur GitHub</a>
          </div>
        </section>
      </main>
    </>
  );
}
