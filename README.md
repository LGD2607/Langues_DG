# Langues_DG

Application web progressive (PWA) légère et 100 % client-side pour l'apprentissage des langues (niveaux A1 à C2).

**Accès direct :** https://lgd2607.github.io/Langues_DG/

## Fonctionnalités
* Fiches de grammaire et exercices interactifs classés par niveau CECRL.
* Dictionnaire personnel avec complétion IA (modèle local via LM Studio / Bionic ou API distantes OpenRouter).
* Synthèse vocale native du navigateur (`speechSynthesis`), sans fichiers audio stockés dans le dépôt.
* Synchronisation et sauvegarde locales / GitHub Gist.
* **Langues paramétrables** : chaque utilisateur peut afficher/masquer les langues depuis « Gérer mes langues » (mémorisé localement).

## Structure
* `index.html`, `langues.json`, `moteur.js`, `categories.json` : cœur de la PWA.
* `italien/`, `anglais/`, `espagnol/` : `catalogue.json`, `config.js`, Service Worker et dossier `fiches/`.

## Ajouter ou supprimer une langue (sur un fork)
1. Ajouter ou supprimer le dossier de la langue (ex. `allemand/` contenant `index.html`, `config.js`, `catalogue.json`, `sw.js` et `fiches/`).
2. Mettre à jour `langues.json` à la racine : l'accueil s'adapte automatiquement.
