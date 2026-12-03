import { useRef } from 'react';
import type { Changement, Cours } from '../../../shared/types.ts';
import { badgeChangement, coursDuJour, elementsDuJour, joursOuvres, resumeDuJour } from '../lib/edt.ts';
import { ajouterJours, codeLisible, detailsCours, heure, initialeJour, jourSemaine, nomJour, numeroJour, titreCours } from '../lib/format.ts';
import type { EcranProps } from './types.ts';

function Carte({ cours, changement }: { cours: Cours; changement?: Changement }) {
  const classe = ['carte', cours.autonomie && 'autonomie', changement && 'modifie'].filter(Boolean).join(' ');
  return (
    <article className={classe} aria-label={`${titreCours(cours)}, de ${heure(cours.debut)} à ${heure(cours.fin)}`}>
      <div className="heures">
        <span className="debut">{heure(cours.debut)}</span>
        <span className="fin">→ {heure(cours.fin)}</span>
      </div>
      <div className="infos">
        <span className="nom">{cours.autonomie ? 'Autonomie' : titreCours(cours)}</span>
        <span className="details">{detailsCours(cours)}</span>
        {changement ? (
          <span className="badge" title={changement.message}>{badgeChangement(changement)}</span>
        ) : (
          !cours.autonomie && cours.code && <span className="code">{codeLisible(cours.code)}</span>
        )}
      </div>
    </article>
  );
}

export function Jour({ date, setDate, reglages, donnees, changements, entete }: EcranProps) {
  const lundi = ajouterJours(date, -jourSemaine(date));
  const cours = coursDuJour(donnees.edt, date, reglages.groupe, reglages.sousGroupe);
  const resume = resumeDuJour(cours);
  const elements = elementsDuJour(cours);
  const semaineConnue = !!donnees.edt?.semaines.some((s) => s.lundi === lundi);

  // Balayage horizontal pour changer de jour (du vendredi on passe au lundi suivant).
  const depart = useRef<{ x: number; y: number } | null>(null);
  const jourVoisin = (sens: 1 | -1) => {
    let d = ajouterJours(date, sens);
    while (jourSemaine(d) > 4) d = ajouterJours(d, sens);
    setDate(d);
  };

  const marques = new Set([...changements.values()].map((c) => c.apres?.date));

  return (
    <>
      {entete(
        <>{nomJour(date)} <em>{numeroJour(date)}</em></>,
        <div className="pilules" role="group" aria-label="Jour">
          {joursOuvres(lundi).map((j) => (
            <button key={j} aria-pressed={j === date} aria-label={`${nomJour(j)} ${numeroJour(j)}`} onClick={() => setDate(j)}>
              {initialeJour(j)} {numeroJour(j)}
              {marques.has(j) && <span className="marque" aria-hidden="true" />}
            </button>
          ))}
        </div>,
      )}
      <main
        className="contenu"
        onTouchStart={(e) => { depart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
        onTouchEnd={(e) => {
          if (!depart.current) return;
          const dx = e.changedTouches[0].clientX - depart.current.x;
          const dy = e.changedTouches[0].clientY - depart.current.y;
          depart.current = null;
          if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) jourVoisin(dx < 0 ? 1 : -1);
        }}
      >
        {resume && (
          <div className="resume">
            <div><strong>{resume.nbCours}</strong><span>cours</span></div>
            <div><strong>{heure(resume.debut)}</strong><span>début</span></div>
            <div><strong>{heure(resume.fin)}</strong><span>fin</span></div>
          </div>
        )}

        {elements.map((e, i) =>
          e.type === 'pause' ? (
            <div className="pause" key={`p${i}`}><i /><i /><i />{e.libelle}</div>
          ) : (
            <Carte key={e.cours.id} cours={e.cours} changement={changements.get(e.cours.id)} />
          ),
        )}

        {!cours.length && donnees.edt && (
          <div className="vide">
            <strong>{semaineConnue ? 'Pas de cours' : 'Pas encore publié'}</strong>
            <span>{semaineConnue ? 'Rien de prévu ce jour-là.' : "Cette semaine n'est pas encore dans l'emploi du temps."}</span>
          </div>
        )}
        {!donnees.edt && donnees.etat === 'chargement' && <div className="vide"><span>Chargement…</span></div>}
      </main>
    </>
  );
}
