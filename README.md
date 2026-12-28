# 🌍 Atelier de langues — Guide de démarrage

Application web statique (hébergée sur GitHub Pages) pour réviser ses **fiches de grammaire/conjugaison** et son **dictionnaire personnel**, séparés par langue (ex. Italien, Anglais).

---

## 1. À quoi servent les deux clés (Jeton GitHub vs Clé API IA) ?

| Clé / Jeton | Rôle | Ce que ça débloque |
| :--- | :--- | :--- |
| **Jeton GitHub (Gist Token)** | Clé d'accès à ton **Gist privé** sur GitHub. | • Sauvegarder ton **dictionnaire perso** dans le cloud.<br>• Sauvegarder tes **exercices supplémentaires** (`_perso_`).<br>• Synchroniser **PC ↔ Tablette ↔ Téléphone** via **`☁ Synchro`**. |
| **Clé API IA (Gemini)** | Permet d'interroger l'IA à la demande. | • **Compléter automatiquement** un mot (traduction, phrase d'exemple, accords, catégorie).<br>• **Générer de nouveaux exercices** dans une fiche.<br>• **Expliquer une erreur** (**`💡 Pourquoi ?`**). |

> **Confidentialité :** ces clés sont enregistrées uniquement dans ton navigateur (`localStorage`). Elles ne sont jamais publiées dans le dépôt GitHub.

---

## 2. Ajouter, synchroniser et renouveler des exercices

* **Ajouter des exercices** : sélectionne une fiche → clique sur **`+ Ajouter des exercices`** → remplis la grille (à la main ou avec l'IA) → clique sur **« Enregistrer dans la fiche »**. Les exercices (`_perso_`) sont sauvés en local et envoyés automatiquement dans ton Gist.
* **Synchroniser sur un autre appareil** : clique sur **`☁ Synchro`** pour récupérer les derniers mots du dictionnaire et les exercices `_perso_`.
* **Renouveler les suppléments** : clique sur **`↻ Renouveler`** (à côté de `+ Ajouter des exercices`) pour supprimer proprement les exercices ajoutés de cette fiche sur tous tes appareils et rouvrir la grille.

---

## 3. Astuces pour les séances d'entraînement

* **Réponse courte OU phrase entière** : dans les phrases à trous (`(...)`, `___`, `...`), tu peux répondre **uniquement par le mot ou groupe manquant** ou par la **phrase entière**. Les espaces, apostrophes et points finaux sont normalisés automatiquement.
* **Répondre à l'oral (`🎤`)** : clique sur le bouton micro juste à droite du champ de réponse. Il écoute dans la langue de la fiche (`it-IT`, `en-GB`, etc.) et remplit le champ automatiquement. *(Compatible Chrome PC/Android et Safari iPhone/iPad, sans clé API.)*
* **Dictionnaire personnel** : utilise la saisie rapide ou **« Compléter les mots sans phrase »** pour enrichir automatiquement tes fiches de vocabulaire.
* **Mise à jour** : après une modification sur GitHub, fais **`Ctrl + Shift + R`** sur PC pour charger la dernière version.

---

## 4. Sécurité des données et approche non intrusive

L'Atelier de langues est conçu pour être **simple, transparent et respectueux de ta vie privée** :

* **100 % statique et sans serveur central** : l'application tourne uniquement dans ton navigateur (GitHub Pages). Il n'y a **ni compte à créer**, **ni base de données centrale**, **ni cookie publicitaire**, **ni pistage (analytics)**.
* **Clés stockées uniquement sur ton appareil** : ton **jeton GitHub** et ta **clé API Gemini** sont enregistrés dans le `localStorage` de ton navigateur. Ils ne sont **jamais** inscrits dans le code source ni envoyés au dépôt public.
* **Synchronisation dans ton propre espace** : lorsque tu cliques sur **`☁ Synchro`**, tes données transitent **directement** entre ton navigateur et **ton Gist privé GitHub** (en HTTPS), sans passer par un serveur intermédiaire.
* **Totalement non intrusif** :
  * Sans aucune clé renseignée, tu peux tout de même consulter les fiches et faire tous les exercices officiels.
  * L'application n'utilise **aucune notification** et ne lit le micro (`🎤`) **que lorsque tu cliques explicitement** sur le bouton (via l'API native du navigateur, sans stockage audio).
* **Contrôle total** : tu peux à tout moment révoquer ton jeton GitHub ou ta clé Gemini depuis ton compte, ou effacer toutes les données locales en vidant le cache/stockage du site dans ton navigateur.