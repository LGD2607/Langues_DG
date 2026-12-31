# Langues_DG — Atelier de langues personnel

Application web statique (HTML / CSS / JS, hébergée sur **GitHub Pages**) permettant de réviser et d'enrichir ses dictionnaires personnels et fiches de grammaire sur PC, tablette et téléphone.

## Architecture actuelle

* **Moteur unique partagé (`moteur.js`)** : gère le dictionnaire personnel, les quiz, le mode Écoute, la répétition espacée (SRS), la génération IA et la synchronisation multi-appareils pour toutes les langues de manière identique.
* **Configuration par langue (`<langue>/config.js`)** : chaque langue est isolée par son propre préfixe (`CFG.prefixeLangue`), son propre dictionnaire local (`localStorage`) et son propre Gist GitHub.
* **Langues configurées (`langues.json`)** : Italien, Anglais, Espagnol, Japonais, Français (FLE) + dossier `modele/`.
* **Catégories partagées (`categories.json`)** : classement commun sur 3 niveaux (`cat` / `sousCat` / `sousSousCat`).
* **Style centralisé (`style.css`)**.

## Configuration (page d'accueil `index.html`)

Cliquez sur **⚙ Mes clés** sur la page d'accueil pour renseigner une seule fois (partagé entre toutes les langues via `localStorage`) :

1. **Clé API Gemini** (`gemini_api_key`) : utilisée pour compléter les fiches, régénérer un mot (`✨`), ajouter du vocabulaire par thème, créer une fiche de grammaire et afficher les explications courtes (*« 💡 Pourquoi ? »*).
   * Modèle par défaut : **`gemini-3.5-flash-lite`** (gestion intégrée des erreurs `429`, `503` et repli sur `404`).
   * *Note : OpenRouter, Hugging Face et Bionic local ont été retirés.*
2. **Jeton GitHub Gist** (`atelier_langues_gh_token`) : utilisé pour synchroniser automatiquement le dictionnaire personnel entre tous les appareils via un **Gist privé unique par langue** (`dictionnaire.json`).

> **Sécurité & confidentialité** : vos clés restent stockées uniquement dans le `localStorage` de votre navigateur et ne sont jamais écrites dans le dépôt GitHub.

## Synchronisation multi-appareils (GitHub Gist)

* **Automatique** : déclenchée à l'ouverture de la page, au retour sur l'onglet (`visibilitychange`), à la reprise de focus (`focus`) et lors d'une reconnexion réseau (`online`, avec anti-rebond de 15 s).
* **Manuelle** : via le bouton **☁ Synchro** (ou rechargement de la page).
* **Anti-doublon** : avant de créer un nouveau Gist, `moteur.js` recherche un Gist existant portant la même description (insensible à la casse et aux espaces).
* **Statut `#statutSync`** : injecté automatiquement sous la `.seance-bar` pour toutes les langues (`Synchronisé ✓ HH:MM`).

## Ajouter une nouvelle langue

Utilisez les scripts locaux à la racine du dépôt :
* **`ajouter_langue.bat`** (double-clic sous Windows) ou **`ajouter_langue.ps1`**.
* Le script crée l'arborescence complète (`index.html`, `config.js`, `catalogue.json`, `fiches/dictionnaire.json`, `sw.js`, `manifest.webmanifest`) et ajoute la langue dans le catalogue.