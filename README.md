# CinéScope

**Créateur : Abdy Mohameden**

Application web cinéma/séries (HTML, CSS, JavaScript) qui consomme l’API publique **TVmaze** pour afficher des titres en temps réel. Le formulaire de contact envoie les messages par email via **Node.js + Express + Nodemailer**.

## Stack
- **Front** : HTML5, CSS3 (dark/light), JavaScript vanilla (Fetch API) — **style conservé à 100%**
- **Back (contact)** : Node.js, Express, Nodemailer (Gmail)
- **API externe** : [TVmaze](https://www.tvmaze.com/api) (gratuite, sans clé)

## Fonctionnalités
- Hero avec mise en avant d’un titre tendance + backdrop dynamique
- Recherche en temps réel (debounce) via search/shows
- Catalogue “Tendances” paginé (/shows?page=n) avec **Charger plus**
- Filtres par genre + tri (mieux notés, plus récents, A–Z)
- Fiche détail en modal (affiche, note, résumé, métadonnées, lien officiel)
- Favoris et liste “À voir” sauvegardés en **localStorage**
- Bouton **Surprise** (titre aléatoire)
- **Mode clair / sombre** fonctionnel (préférence sauvegardée)
- **Formulaire de contact** : envoi d’email via Nodemailer (POST /api/contact)

## Structure
```text
.
├── index.html          # Page principale (front)
├── admin.html          # Vue admin locale des messages (protégée par token)
├── css/
│   └── styles.css      # Styles (thème sombre/clair)
├── js/
│   └── app.js          # Logique front + appels TVmaze + formulaire
├── api/
│   └── contact.js      # Fonction serverless Vercel (POST /api/contact)
├── server.js           # Serveur Express local + Nodemailer
├── vercel.json         # Configuration Vercel
├── .vercelignore       # Fichiers exclus du déploiement Vercel
├── package.json
├── .env.example        # Exemple de configuration
└── .gitignore
```

## Installation & lancement

### 1) Prérequis
- Node.js 18+ (npm)

### 2) Installer les dépendances
`ash
npm install
`

### 3) Configurer Nodemailer (Gmail)
Créez un fichier .env à la racine (à côté de server.js) :

`env
GMAIL_USER=votre-email@gmail.com
GMAIL_APP_PASSWORD=votre-mot-de-passe-application-16-caracteres
PORT=3000
`

> Pour Gmail, utilisez un **mot de passe d’application** (Google Account > Sécurité > Validation en 2 étapes > Mots de passe des applications). N’utilisez pas votre mot de passe Gmail normal.

### 4) Lancer le serveur
`ash
npm start
`
Puis ouvrez : http://localhost:3000

## API de contact
POST /api/contact

Body JSON :
`json
{ "name": "Votre nom", "email": "vous@exemple.com", "message": "Bonjour..." }
`

Réponse :
- succès : { "ok": true, "message": "..." }
- erreur : { "ok": false, "message": "..." }

## Notes
- Les données films/séries viennent de TVmaze (pas de clé API).
- Les favoris sont stockés côté navigateur (localStorage).
- Le formulaire de contact nécessite une configuration .env valide pour Nodemailer.
