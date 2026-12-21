# Langues_DG

Application web progressive (PWA) légère et 100 % client-side pour l'apprentissage des langues (niveaux A1 à C2).

**Accès direct :** https://lgd2607.github.io/Langues_DG/

## Fonctionnalités
* Fiches de grammaire et exercices interactifs classés par niveau CECRL.
* Dictionnaire personnel avec complétion IA (modèle local via LM Studio / Bionic ou API distantes OpenRouter).
* Synthèse vocale native du navigateur (`speechSynthesis`), sans fichiers audio stockés dans le dépôt.
* Synchronisation et sauvegarde locales / GitHub Gist.

## Choisir les langues à afficher (pour chaque utilisateur)
Sur la page d'accueil, cliquez sur **« ⚙️ Gérer mes langues »** pour cocher uniquement les langues que vous souhaitez conserver (ex. masquer l'espagnol). Le choix est mémorisé localement dans votre navigateur (`localStorage`) sans affecter les autres utilisateurs.

## Ajouter ou supprimer une langue (sur un fork)
* **Supprimer une langue** : supprimez son dossier (ex. `espagnol/`) et retirez l'entrée correspondante dans `langues.json`.
* **Ajouter une langue** :
  1. Dupliquez un dossier de langue existant (ex. `italien/`) vers un nouveau dossier (ex. `allemand/`).
  2. Adaptez `config.js` (nom, code vocal BCP-47 comme `de-DE`, clé `localStorage`), `manifest.webmanifest`, `catalogue.json` et le contenu de `fiches/`.
  3. Ajoutez l'entrée dans `langues.json` à la racine : l'accueil se met à jour automatiquement.

## Structure
* `index.html`, `langues.json`, `moteur.js`, `categories.json` : cœur de la PWA.
* `italien/`, `anglais/`, `espagnol/` : `catalogue.json`, `config.js`, Service Worker et dossier `fiches/`.
