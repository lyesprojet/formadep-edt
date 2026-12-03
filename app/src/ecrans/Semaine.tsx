import { coursDuJour, joursOuvres, semaineDe } from '../lib/edt.ts';
import { ajouterJours, heure, initialeJour, jourSemaine, minutes, nomJour, numeroJour, titreCours } from '../lib/format.ts';
import type { EcranProps } from './types.ts';

const PX_PAR_HEURE = 56;

export function Semaine({ date, aujourdhui, reglages, donnees, changements, entete, allerAuJour }: EcranProps) {
  const lundi = ajouterJours(date, -jourSemaine(date));
  const jours = joursOuvres(lundi);
  const parJour = jours.map((j) => coursDuJour(donnees.edt, j, reglages.groupe, reglages.sousGroupe));
  const tous = parJour.flat();
  const semaine = semaineDe(donnees.edt, lundi);

  // Plage horaire affichée : 8h-18h par défaut, élargie si besoin.
  const debutH = Math.min(8, ...tous.map((c) => Math.floor(minutes(c.debut) / 60)));
  const finH = Math.max(18, ...tous.map((c) => Math.ceil(minutes(c.fin) / 60)));
  const hauteur = (finH - debutH) * PX_PAR_HEURE;
  const y = (hhmm: string) => ((minutes(hhmm) - debutH * 60) / 60) * PX_PAR_HEURE;
  const heures = Array.from({ length: finH - debutH + 1 }, (_, i) => debutH + i);

  return (
    <>
      {entete(<>Semaine <em>{semaine?.numero ?? ''}</em></>)}
      <main className="contenu">
        <div className="grille-entete">
          <div className="gouttiere" />
          <div className="jours">
            {jours.map((j) => (
              <button key={j} className={j === aujourdhui ? 'aujourdhui' : ''} aria-label={`Voir ${nomJour(j)} ${numeroJour(j)}`} onClick={() => allerAuJour(j)}>
                {initialeJour(j)}
                <strong>{numeroJour(j)}</strong>
              </button>
            ))}
          </div>
        </div>

        {tous.length > 0 ? (
          <div className="grille" style={{ height: hauteur + 8, paddingTop: 8 }}>
            <div className="gouttiere">
              {heures.slice(0, -1).map((h) => (
                <span key={h} className="lbl-heure" style={{ top: (h - debutH) * PX_PAR_HEURE }}>{h}h</span>
              ))}
            </div>
            <div className="colonnes">
              {heures.slice(1, -1).map((h) => (
                <div key={h} className="ligne-heure" style={{ top: (h - debutH) * PX_PAR_HEURE }} />
              ))}
              {parJour.map((cours, i) => (
                <div className="colonne" key={jours[i]}>
                  {cours.map((c) => {
                    const classe = ['bloc', c.autonomie && 'autonomie', changements.has(c.id) && 'modifie'].filter(Boolean).join(' ');
                    return (
                      <button
                        key={c.id}
                        className={classe}
                        style={{ top: y(c.debut), height: y(c.fin) - y(c.debut) - 3 }}
                        aria-label={`${nomJour(c.date)} ${heure(c.debut)} à ${heure(c.fin)}, ${titreCours(c)}, ${c.salle ?? 'salle inconnue'}`}
                        onClick={() => allerAuJour(c.date)}
                      >
                        <b>{c.autonomie ? 'Autonomie' : titreCours(c)}</b>
                        <span>{c.salle}</span>
                        <span>{heure(c.debut)}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        ) : (
          donnees.edt && (
            <div className="vide">
              <strong>{semaine ? 'Semaine sans cours' : 'Pas encore publiée'}</strong>
              <span>{semaine ? 'Profites-en.' : "Cette semaine n'est pas encore dans l'emploi du temps."}</span>
            </div>
          )
        )}
      </main>
    </>
  );
}
