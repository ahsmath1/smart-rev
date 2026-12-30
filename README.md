# SMART REVISION

Application web progressive (**PWA**) **offline-first** permettant aux parents d'organiser les révisions quotidiennes de leurs enfants grâce au **rappel actif** et à la **répétition espacée**.

- 100 % locale (IndexedDB via Dexie.js) — aucune donnée ne quitte l'appareil.
- Aucun serveur, aucun abonnement, aucun compte, aucune API d'IA.
- Installable sur smartphone et ordinateur.
- Multilingue : **Français (LTR)**, **Arabe (RTL)** et **Anglais (LTR)**.
- Hébergeable gratuitement sur **GitHub Pages**.

---

## Architecture modulaire

```text
src/
├── app/                     # Shell, contexte réactif, routage hash, onboarding
├── modules/
│   ├── children/            # Gestion des profils enfants (CRUD + archivage)
│   ├── subjects/            # Gestion des matières (CRUD + archivage)
│   ├── lessons/             # Gestion manuelle des contenus étudiés
│   ├── revision-engine/     # Moteur pur de répétition espacée (indépendant de l'UI)
│   ├── daily-planner/       # Planificateur quotidien pur (budget strict, reports, priorités)
│   ├── revision-session/    # Enregistrement transactionnel des révisions
│   ├── revision-history/    # Lecture et filtrage de l'historique immuable
│   ├── statistics/          # Calculs transparents (sans confondre répétition et maîtrise)
│   ├── settings/            # Langue, RTL/LTR, espace actif, code parental local optionnel
│   ├── database/            # Schéma IndexedDB (Dexie.js), migrations, persistance
│   ├── backup/              # Export/import JSON, validation, anti-doublons, instantanés de sécurité
│   └── i18n/                # Dictionnaires typés FR / AR / EN
├── pages/                   # Écrans Parent, Enfant, Séance, Programme, Stats, Historique, Sauvegarde
└── shared/                  # Types stricts, utilitaires date/ID/validation, UI, icônes SVG, CSS RTL/LTR
tests/
├── unit/                    # Tests Vitest (moteur, planificateur, statistiques, i18n)
├── integration/             # Tests Vitest + fake-indexeddb (persistance, archivage, backup, migration)
└── e2e/                     # Tests Playwright (desktop + mobile Pixel 5, RTL, offline, PWA)
```

---

## Règles métier clés

- **Répétition espacée** (configurable par enfant) :
  - Cycle initial : `1 → 3 → 7 → 14 → 30 → 30 → 30...` jours.
  - Première révision planifiée à `date d'étude + 1 jour` (`J+1`).
  - **Facile** : passe à l'intervalle suivant (le dernier palier se répète indéfiniment).
  - **Difficile** : retour à `J+1` **sans progression** de l'indice d'intervalle.
  - **Oublié** : retour à `J+1` **avec réinitialisation** du cycle à l'indice `0`.
- **Programme quotidien** :
  - Budget commun à toutes les matières d'un enfant (30 minutes par défaut).
  - Sélection déterministe par priorité aux échéances les plus anciennes.
  - Respect strict du budget restant (après soustraction du temps déjà effectué aujourd'hui).
  - Les contenus trop longs pour le budget total sont signalés et reportés **sans bloquer** les leçons plus courtes.
  - Les contenus reportés conservent **strictement** leur date d'échéance initiale.
  - Les contenus et matières archivés sont exclus du planificateur tout en conservant leur historique.
- **Protection des données** :
  - Aucune suppression automatique des historiques (archivage uniquement).
  - Snapshots (`lessonTitleSnapshot`, `subjectNameSnapshot`) enregistrés dans chaque révision.
  - Aucune révision fictive ni création automatique à partir d'anciens titres.
  - Fusion anti-doublons par défaut lors de l'importation.
  - **Sauvegarde de sécurité automatique** stockée dans IndexedDB avant toute restauration complète.
  - Toutes les opérations multi-tables sont transactionnelles.

---

## Système Smart Quiz Generator (v1.1 / Schéma IndexedDB v2)

Ajouté sans modifier ni supprimer les fonctionnalités existantes, avec migration non destructive (`v1 → v2`).

- **Source unique** : génère les questions uniquement depuis le champ **« Texte / notes du cours »** (aucune invention hors source ; moins de questions si le texte est court ; aucun quiz fictif si le texte est vide).
- **Modules ajoutés** (`src/modules/quiz/`) :
  - `concept-analyzer.ts` : découpage du cours en concepts indépendants (`définition`, `propriété`, `règle`, `formule`, `exemple`, `application`, etc.) et détection de la nature de la matière (`math`, `language`, `science`, `general`).
  - `question-generator.ts` : générateur local **100 % hors ligne**, répartition équilibrée sur tous les concepts, 8 types de questions (QCM, Vrai/Faux, réponse courte, texte à trous, calcul/exercice, explication, application, lien entre concepts) et génération ciblée de nouvelles variantes sur les concepts faibles.
  - `grader.ts` : correction intelligente (normalisation arabe/français, fautes d’orthographe mineures via distance de Levenshtein, évaluateur mathématique sûr sans `eval()` acceptant `1/2 = 0.5 = 50% = 2/4 = 0,5`, et routage vers la **révision manuelle parentale** pour les réponses ouvertes ou ambiguës).
  - `mastery-engine.ts` : maîtrise par concept avec seuils configurables (**≥ 85 % Maîtrisé**, **60–84 % À consolider**, **< 60 % À revoir**, et **Données insuffisantes** tant qu’un concept n’a pas assez de réponses), et passerelle non destructive vers le moteur de répétition espacée existant (un score global élevé avec un concept faible bloque l’avancement ; un quiz incomplet ou non corrigé ne modifie jamais l’échéance).
  - `ai-provider.ts` : interface pluggable pour **OpenRouter** ou tout fournisseur **compatible OpenAI** (clé saisie localement par le parent, jamais présente dans le code ni dans les exports JSON ; seul le texte du cours est envoyé, jamais les données personnelles de l’enfant ; repli automatique vers le générateur local hors ligne en cas d’absence d’Internet ou de clé).
  - `quiz-service.ts` : versioning automatique des contenus (`lessonContentVersions` — modifier un cours crée une `v2` sans jamais effacer les résultats de la `v1`), gestion transactionnelle des banques, tentatives, corrections manuelles et statistiques pédagogiques.
- **Nouvelles tables IndexedDB (v2)** : `lessonContentVersions`, `lessonConcepts`, `quizQuestionBanks`, `quizQuestions`, `quizAttempts`, `quizAnswers`, `conceptMastery`, `aiProviderSettings`.
- **Nouvelles interfaces** : [QuizPage.tsx](src/pages/QuizPage.tsx), [QuizBankModal.tsx](src/pages/QuizBankModal.tsx), intégration transparente dans `LessonsPage`, `RevisionSessionPage`, `StatsPage`, `SettingsPage` et `backup`.

---

## Installation et commandes sous Windows (PowerShell ou CMD)

### Prérequis
- **Node.js 20+** (recommandé LTS) avec `npm`.

### 1. Installer les dépendances
```powershell
npm install
```

### 2. Lancer l'application en mode développement
```powershell
npm run dev
```
Ouvrez ensuite l'URL affichée (généralement `http://localhost:5173`).

### 3. Vérifier les types TypeScript
```powershell
npm run typecheck
```

### 4. Exécuter les tests unitaires et d'intégration (Vitest)
```powershell
npm run test
```
Mode interactif :
```powershell
npm run test:watch
```

### 5. Compiler la version de production (PWA)
```powershell
npm run build
```
Prévisualiser localement le build de production (avec Service Worker actif) :
```powershell
npm run preview
```

### 6. Exécuter les tests E2E (Playwright)
Première exécution uniquement (installation du navigateur Chromium) :
```powershell
npx playwright install chromium
```
Lancer les tests E2E (desktop + mobile Pixel 5) :
```powershell
npm run test:e2e
```

### 7. Script tout-en-un sous Windows (install + typecheck + test + build + ZIP)
Double-cliquez sur `scripts\build-and-zip.bat` ou lancez dans PowerShell :
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-and-zip.ps1
```
Ce script génère l'archive complète **`smart-revision.zip`** à la racine du projet (hors `node_modules/` et `dist/`).

### 8. Optionnel : générer les icônes PNG supplémentaires
Des icônes vectorielles SVG (`public/favicon.svg`, `public/icon-192.svg`, `public/icon-512.svg`, `public/icon-maskable.svg`) sont déjà incluses. Pour générer des variantes PNG sans dépendance externe :
```powershell
npm run icons
```

---

## Déploiement gratuit sur GitHub Pages

La configuration Vite utilise `base: './'` et un routage par hash (`#/route`), ce qui garantit un fonctionnement natif sur n'importe quel sous-chemin GitHub Pages sans erreur 404.

1. Créez un dépôt GitHub (ex. `smart-revision`) et poussez le projet sur la branche `main`.
2. Dans GitHub : **Settings → Pages → Build and deployment → Source**, sélectionnez **GitHub Actions**.
3. Le workflow fourni [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) exécute automatiquement :
   - `npm ci`
   - `npm run typecheck`
   - `npm run test`
   - `npm run build`
   - le déploiement de `./dist` sur GitHub Pages.

---

## État de vérification dans cet environnement et limitations connues

- **Important — Exécution shell indisponible lors de la génération** : dans l'environnement où les fichiers ont été créés, l'outil de terminal a échoué au lancement (`powershell: executable file not found in %PATH%`). En conséquence :
  - `npm install`, `npm run typecheck`, `npm run test`, `npm run build`, `npm run test:e2e` **n'ont pas été exécutés** ici et aucun résultat de test n'est revendiqué comme réussi.
  - L'archive `smart-revision.zip` **n'a pas pu être générée** dans cet environnement. Exécutez `scripts\build-and-zip.bat` (ou `.ps1`) sur votre poste Windows pour installer, tester, compiler et produire l'archive ZIP vérifiée.
- **Code parental local** : le code parental optionnel est un verrou familial local stocké dans IndexedDB (hachage léger non cryptographique), désactivé par défaut. Il ne remplace pas un contrôle d'accès système.
- **Icônes PWA** : le manifeste référence des icônes SVG vectorielles (`any` et `maskable`). Pour certains anciens appareils iOS nécessitant strictement un PNG pour l'écran d'accueil, lancez `npm run icons` et ajoutez les PNG au manifeste si souhaité.
- **Stockage navigateur** : la suppression manuelle des données du site dans les réglages du navigateur efface IndexedDB. Utilisez régulièrement la page **Sauvegarde** pour exporter un fichier `.json`.
