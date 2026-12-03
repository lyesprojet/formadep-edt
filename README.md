# formadep-edt

[![Tests](https://github.com/lyesprojet/formadep-edt/actions/workflows/tests.yml/badge.svg)](https://github.com/lyesprojet/formadep-edt/actions/workflows/tests.yml)
[![Mise à jour de l'EDT](https://github.com/lyesprojet/formadep-edt/actions/workflows/edt.yml/badge.svg)](https://github.com/lyesprojet/formadep-edt/actions/workflows/edt.yml)

[![Déploiement de l'app](https://github.com/lyesprojet/formadep-edt/actions/workflows/pages.yml/badge.svg)](https://github.com/lyesprojet/formadep-edt/actions/workflows/pages.yml)

PWA d'emploi du temps pour les IUT sous Formadep : récupération automatique via GitHub Actions et notifications quand un cours change. Configurée pour le BUT Info FI3.

**[Ouvrir l'app](https://lyesprojet.github.io/formadep-edt/)** (sur iPhone : Safari, Partager, « Sur l'écran d'accueil »)

| Jour | Semaine | Réglages |
| --- | --- | --- |
| <img src="docs/captures/jour.png" width="240" alt="Vue jour : résumé, cartes de cours, salle modifiée en citron vert"> | <img src="docs/captures/semaine.png" width="240" alt="Vue semaine en grille"> | <img src="docs/captures/reglages.png" width="240" alt="Réglages : groupe, notifications, derniers changements"> |

## Fonctionnement

```
            toutes les 30 min
GitHub Actions ───────────────► Formadep (HTML ASP.NET)
      │  scraper : parse, compare avec la version précédente
      │
      ├──► data/edt.json            (commit si l'EDT a changé)
      ├──► data/changements.json    (historique)
      └──► Web Push ──────────────► téléphones abonnés (filtrés par groupe / sous-groupe)

PWA (GitHub Pages) ◄── lit data/edt.json, cache hors ligne
```

Pas de serveur : GitHub Actions fait le travail planifié, le dépôt sert de stockage, GitHub Pages héberge l'app.

## Organisation

```
shared/types.ts     types communs (Cours, Semaine, Edt, Changement)
scraper/            script lancé par GitHub Actions
  src/fetch.ts      session Formadep + navigation entre semaines (POST ASP.NET)
  src/parse.ts      HTML Formadep -> cours structurés
  src/diff.ts       comparaison de deux versions -> changements + messages
  src/main.ts       point d'entrée : récupère, compare, écrit data/
  src/notify.ts     envoi des notifications Web Push
  src/capture.ts    enregistre une page réelle pour les tests
  test/             tests (vitest) + fixtures
data/               edt.json et changements.json, générés par le workflow
app/                PWA (React, Vite, TypeScript)
  src/ecrans/       Jour, Semaine, Réglages
  src/lib/          données (cache), calculs de la journée, format, notifications
  src/sw.ts         service worker : hors ligne, réception des notifications
  scripts/icons.mjs génère les icônes depuis le logo (texte converti en tracés)
docs/captures/      captures d'écran du README
.github/workflows/  edt.yml (planifié), tests.yml (CI), pages.yml (déploiement de l'app)
```

## Scraper

```bash
cd scraper
npm install
npm test          # tests unitaires et d'intégration (faux serveur Formadep)
npm start         # récupère le vrai EDT et écrit data/edt.json
npm run capture   # enregistre la page brute dans test/fixtures/reel/
npm run vapid     # génère une paire de clés VAPID pour les notifications
```

Variables d'environnement facultatives : `FORMADEP_DEP` (32), `FORMADEP_PROMO` (61, BUT Info FI3),
`NB_SEMAINES` (5), `DATA_DIR`, `CHANGEMENTS_OUT` (fichier JSON des changements détectés, pour l'étape de notification).

### Comment Formadep est lu

1. `GET /Extra/extra_edt?dep=32` ouvre la session (cookie ASP.NET). Sans elle, la page de l'EDT renvoie une erreur.
2. `GET /multi/multi_edt.aspx?type=2&promo=61` donne la semaine en cours.
3. Les autres semaines s'obtiennent par un POST du formulaire (`__VIEWSTATE`, `__EVENTVALIDATION`)
   avec le bouton `rptsemaines$ctlNN$ctl00` de la semaine voulue.

Chaque cours est une `div.dd` positionnée en absolu :
- `left` / `width` : heures. L'échelle est déduite des lignes `LayerQuadHour` (une par demi-heure, la première à 8h30),
  puis arrondie à 5 minutes.
- `top` : le jour (bloc de 72 px par jour, repéré par les tables `LayerDay`).
- texte : `GROUPE[-SOUSGROUPE]-CODE[-| ]NOM - SALLE` puis les enseignants ou `Autonomie ...`.

Les blocs répétés à l'identique sont dédoublonnés.

### Changements détectés

`ajout`, `suppression`, `deplacement` (même module disparu d'un créneau et apparu sur un autre de la même semaine),
`salle`, `modification` (heure de fin ou enseignant). Les cours passés et les semaines nouvellement publiées
sont ignorés ; une semaine qui se vide d'un coup est considérée comme suspecte et l'ancienne version est gardée.

## App (PWA)

```bash
cd app
npm install
npm run dev       # http://localhost:5173/formadep-edt/
npm test
npm run build
```

- Lit `data/edt.json` et `data/changements.json` directement sur le dépôt (raw.githubusercontent.com),
  les garde en cache et reste utilisable hors ligne.
- Filtre par groupe et sous-groupe (choix mémorisé), met en avant les cours modifiés dans les 7 derniers jours.
- Déployée sur GitHub Pages par `pages.yml` à chaque modification de `app/`.

## Notifications

Envoyées par Web Push (protocole standard, clés VAPID), donc reçues par la PWA installée sur l'écran d'accueil,
y compris sur iPhone (iOS 16.4 et plus). Chaque abonné ne reçoit que les changements de son groupe et sous-groupe ;
au-delà de 3 changements d'un coup, ils sont regroupés en une seule notification.

### Configuration (secrets du dépôt)

`Settings > Secrets and variables > Actions > New repository secret` :

| Secret | Contenu |
| --- | --- |
| `VAPID_PUBLIC_KEY` | clé publique donnée par `npm run vapid` |
| `VAPID_PRIVATE_KEY` | clé privée donnée par `npm run vapid` |
| `VAPID_SUBJECT` | `mailto:` suivi de ton adresse |
| `ABONNEMENTS` | liste JSON des abonnés, copiée depuis les réglages de l'app (voir ci-dessous) |

```json
[
  { "nom": "lyes", "groupe": "FI3A", "sousGroupe": "FI3A1",
    "abonnement": { "endpoint": "https://...", "keys": { "p256dh": "...", "auth": "..." } } }
]
```

Il faut aussi la clé publique côté app : onglet **Variables** de la même page, variable `VAPID_PUBLIC_KEY`
(même valeur que le secret). Le bloc à ajouter dans `ABONNEMENTS` est généré par l'app, dans Réglages > Notifications.

Sans clés VAPID, le workflow tourne normalement et n'envoie simplement pas de notification.

### GitHub Pages

`Settings > Pages > Build and deployment > Source` : **GitHub Actions**.
