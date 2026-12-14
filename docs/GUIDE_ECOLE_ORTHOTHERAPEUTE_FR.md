# Fluovox — Guide pour les écoles, orthopédagogues, orthothérapeutes et orthophonistes

## 1. Présentation générale

**Fluovox** est une extension Google Chrome d'aide technologique **100 % gratuite, libre (open source, licence GNU GPL v3.0)** et **bilingue (français québécois / anglais)** conçue pour soutenir les élèves présentant un trouble du langage oral, un trouble de la lecture (dyslexie), de l'écriture (dysorthographie) ou des difficultés de compréhension.

Pensée comme une solution d'aide technologique moderne, fluide et sans distraction, Fluovox tire pleinement parti des **avancées récentes de l'intelligence artificielle vocale** (voix neuronales fluides, prosodie naturelle et synchronisation mot à mot à la milliseconde) **tout en protégeant strictement la vie privée de l'élève** (aucun compte requis, aucune collecte de données, aucune conservation de textes, et un mode **100 % hors-ligne** intégré).

**Aucun frais de licence, aucun abonnement par élève et aucun verrouillage fournisseur :** l'extension, le lecteur PDF intégré, le prédicteur phonétique hors-ligne, l'IA vocale locale (Piper) et les voix système sont **entièrement gratuits** pour les familles, les intervenants et les écoles. L'extension est disponible en 1 clic sur le **[Chrome Web Store](https://chromewebstore.google.com/detail/ckdnehlghpfiiebppplbifodfcbihbaa)**, et le code source complet est public et vérifiable sur [github.com/alainmic/fluovox](https://github.com/alainmic/fluovox).

Elle fonctionne **sans aucune installation logicielle externe** sur **Mac, Windows, Chromebook et GoogleBook**, directement dans les outils scolaires quotidiens (**Google Docs, fichiers PDF, Google Classroom et portails web**).

### Encadrement pédagogique — Ce que Fluovox fait et ne fait PAS

| Ce que Fluovox FAIT (mesure d'aide compensatoire) | Ce que Fluovox NE FAIT PAS |
| :--- | :--- |
| Lit à haute voix le texte sélectionné avec une voix fluide québécoise (`fr-CA`) ou anglaise (`en-CA` / `en-US`) | Ne génère jamais de textes, de résumés ou de réponses aux questions |
| Surligne la phrase et le mot prononcé en temps réel (double entrée auditive + visuelle) | Ne reformule pas les idées de l'élève à sa place |
| Permet d'ajuster instantanément la vitesse de lecture et de réécouter une phrase précise | Ne contient aucune IA générative conversationnelle (aucun chatbot) |
| Offre un **prédicteur de mots phonétique 100 % hors-ligne** avec écoute au survol (`🔊`) et indices visuels pour les homophones | Ne transmet ni ne conserve les travaux de l'élève dans un compte infonuagique |

> **Pertinence pour le plan d'intervention (PI) et les évaluations :** Fluovox agit strictement comme outil d'aide technologique à la lecture et à l'orthographe phonétique, dans la même catégorie fonctionnelle que les synthèses vocales et prédicteurs de mots reconnus en milieu scolaire québécois. Un **mode 100 % hors-ligne** est intégré pour les contextes d'évaluation sans accès réseau.

---

## 2. Apports cliniques et pédagogiques

### A. Soutien à la compréhension en lecture

![Démo animée : lecture web avec surlignage synchronisé mot à mot et contrôle de vitesse](gifs/fr/01-lecture-web-fr.gif)

> 🔊 **[Écouter cette démo en vidéo avec la voix neuronale québécoise (Azure fr-CA-SylvieNeural) →](https://alainmic.github.io/fluovox/demos.html#fr-web)**

- **Voix neuronales fluides (accent québécois authentique) :** Contrairement aux voix robotiques qui augmentent la charge cognitive, les voix `fr-CA` (*Sylvie*, *Thierry*, *Antoine*, *Jean*) respectent l'intonation naturelle, la ponctuation et les pauses entre titres et paragraphes. L'élève consacre son énergie au *sens* plutôt qu'au décodage.
- **Double surlignage synchronisé (phrase + mot à la milliseconde) :** Renforce la correspondance graphème-phonème et soutient le maintien attentionnel.
- **Contrôle rapide de la vitesse + mémoire par langue :** Curseur fluide (`0,60x` à `1,80x`) et préréglages en un clic (`0,75x`, `0,90x`, `1,00x`, `1,20x`). Fluovox mémorise séparément la vitesse préférée en **français** (ex. `1,00x`) et en **anglais langue seconde** (ex. `0,85x`).
- **Navigation phrase par phrase (`⏮` / `⏭`) :** Permet de réécouter instantanément une phrase sans perdre son repère ni devoir resélectionner le texte.
- **Lecteur PDF apaisant intégré :** Répare automatiquement les césures et retours à la ligne brisés des PDF scolaires, offre des thèmes visuels doux (*Crème / Clair / Sombre*), un agrandissement du texte (`A+`) et un mode d'espacement confortable.

### B. Soutien à l'écriture et à l'orthographe phonétique

![Démo animée : prédicteur phonétique et indices visuels d'homophones à côté de Google Docs](gifs/fr/02-ecriture-phonetique-fr.gif)

> 🔊 **[Écouter cette démo en vidéo (écoute au survol 🔊 et écho de phrase automatique) →](https://alainmic.github.io/fluovox/demos.html#fr-write)**

- **Prédicteur phonétique 100 % hors-ligne (FR + EN) :** Permet à l'élève d'écrire « comme il l'entend » et de retrouver l'orthographe exacte en moins de 5 millisecondes :
  - *Français :* `farmasi` → **pharmacie**, `wazo` / `oizo` → **oiseau**, `bato` → **bateau**, `kestion` → **question**, `boku` → **beaucoup**, `ojordui` → **aujourd'hui**.
  - *Anglais langue seconde :* `bikoz` → **because**, `frend` → **friend**, `nolij` → **knowledge**, `thot` → **thought**.
- **Indices visuels pour les homophones :** Affiche un pictogramme et un indice de 3 mots pour aider à discriminer les homophones fréquents (ex. *verre* 🥛 un verre d'eau / *vert* 🟩 la couleur verte / *ver* 🪱 un ver de terre / *vers* ➡️ aller vers l'école; en anglais *their* 👥 leur / *there* 📍 là-bas / *they're* 💬 ils sont).
- **Écoute avant sélection (`🔊` et survol) :** L'élève entend le mot suggéré avant de l'insérer, ce qui sécurise le choix lexical.
- **Écho de phrase à la ponctuation (`. ! ?`) :** Option permettant de relire automatiquement chaque phrase dès qu'elle est terminée afin de repérer à l'oreille les mots oubliés ou les erreurs de structure.
- **Compatibilité Google Docs :** Le panneau latéral **✍️ Écriture** se place directement à côté de Google Docs pour rédiger ou chercher un mot phonétiquement, puis copier le texte en un clic.

---

## 3. Profils de réglages recommandés (pour l'intervenant)

![Démo animée : lecteur PDF calme avec surlignage mot à mot et changement de thèmes](gifs/fr/03-lecteur-pdf-fr.gif)

> 🔊 **[Écouter cette démo PDF en vidéo avec la voix IA québécoise →](https://alainmic.github.io/fluovox/demos.html#fr-pdf)**

*(Pour le déploiement centralisé des clés Azure scolaires ou du mode examen hors-ligne sur Chromebook, Mac et Windows, voir [GUIDE_DEPLOIEMENT_ADMIN_FR.md](GUIDE_DEPLOIEMENT_ADMIN_FR.md).)*

| Profil de l'élève | Moteur vocal recommandé | Réglages clés dans *Paramètres* |
| :--- | :--- | :--- |
| **Compréhension de lecture (général)** | Azure Neural TTS (`Sylvie` QC + `Clara` EN) | Vitesse FR `0,95x–1,00x`, surlignage mot à mot activé, thème PDF *Crème* |
| **Dysorthographie / soutien à l'écriture** | Azure Neural TTS | Activer **Prédicteur phonétique**, **Écoute au survol (`🔊`)** et **Écho de phrase (`. ! ?`)** |
| **Anglais langue seconde (ESL)** | Azure Neural TTS (`Auto`) | Interface en **Français**, vitesse EN `0,80x–0,85x`, vitesse FR `1,00x` |
| **Examen / Évaluation (sans Internet)** | **IA Locale (Chrome)** *(Piper)* ou **Voix système** *(Amélie Premium sur Mac)* | Pré-télécharger les voix locales une fois; désactiver le prédicteur si non autorisé à l'examen |

---

## 4. Confidentialité, sécurité, transparence open source et Loi 25

- **100 % gratuit et open source (GNU GPL v3.0) :** L'intégralité du code source est publiée ouvertement sur [GitHub](https://github.com/alainmic/fluovox). Les équipes TI scolaires et les responsables de la protection des renseignements personnels peuvent auditer exactement son fonctionnement — sans boîte noire ni coût de licence annuel par poste.
- **Aucun compte élève, aucune publicité, aucune télémétrie :** Fluovox ne collecte aucune donnée personnelle et n'enregistre aucun historique de lecture ou d'écriture sur un serveur tiers.
- **Prédicteur phonétique 100 % local :** Le dictionnaire (~18 500 mots scolaires FR/EN) et l'algorithme phonétique s'exécutent entièrement dans le navigateur, sans aucun appel réseau.
- **Flux réseau selon le moteur vocal choisi :**
  - **Mode Hors-ligne (IA Locale Chrome / Voix système) :** **0 octet envoyé sur Internet** une fois la voix téléchargée.
  - **Mode Azure Neural TTS (défaut) :** Seule la phrase en cours de lecture est transmise de façon chiffrée (TLS) au point de terminaison **Microsoft Azure Canada Central (Toronto)** pour générer l'audio immédiatement. Les données restent hébergées au Canada.
- **Déploiement multiplateforme sans droits administrateur :** Fonctionne dans Google Chrome sur **macOS, Windows, Chromebook et GoogleBook**.

> **Note sur l'installation via Chrome Web Store (Navigation sécurisée renforcée) :** Si la *Navigation sécurisée renforcée* (*Enhanced Safe Browsing*) est activée dans Chrome, un message standard *« Cette extension n'est pas approuvée par la navigation sécurisée renforcée »* peut apparaître lors d'une installation personnelle. Il s'agit d'un avis automatique appliqué par Google à tous les nouveaux éditeurs du Chrome Web Store pendant leurs premiers mois — cela n'indique aucun problème de sécurité. Il suffit de cliquer sur **Poursuivre l'installation**. Sur les appareils scolaires gérés via la **Google Admin Console**, cet avis n'apparaît pas.

---

## 5. Administration scolaire et déploiement centralisé (Google Admin Console & MDM)

![Paramètres Fluovox et réglages gérés par l'établissement](screenshots/fr/04-parametres-fr.png)

Fluovox intègre nativement un schéma de stratégies d'entreprise Chrome (`chrome.storage.managed`), directement reconnu par la **Google Admin Console** (Chromebook, GoogleBook et Chrome géré), les solutions **MDM macOS** (Jamf, Kandji, Intune) et les **stratégies de groupe Windows (GPO / Intune)**. Les directions et équipes TI peuvent ainsi piloter l'extension par unité organisationnelle (UO) — par exemple *Élèves* ou *Évaluations / Examens* — sans aucune manipulation sur les postes des élèves.

### Fonctionnalités disponibles dans le portail d'administration

| Capacité d'administration | Contrôles / Stratégies | Bénéfice pour l'école |
| :--- | :--- | :--- |
| **Installation silencieuse et épinglage** | Déploiement forcé (*Force install + pin*) via Chrome Web Store dans la Google Admin Console | Fluovox apparaît automatiquement épinglé dans Chrome sur tous les appareils de l'UO, prêt à l'emploi dès la connexion de l'élève |
| **Clés Azure scolaires masquées et verrouillées** | `azureKey`, `azureKeyBackup`, `azureRegion` (`canadacentral`), `lockAzureConfig: true` | L'école déploie son propre compte Azure Speech en arrière-plan; la clé est masquée (`••••••`) et verrouillée dans *Paramètres* (bandeau *« 🏫 Géré par votre établissement scolaire »*) afin qu'aucun élève ne puisse la consulter ou la modifier, avec bascule automatique sur clé de secours pour la rotation sans interruption |
| **Mode Examen 100 % hors-ligne** | `engine: "local"`, `allowedEngines: ["local", "webspeech"]`, `lockEngine: true` | Bloque tout accès infonuagique pendant les épreuves ministérielles ou évaluations surveillées tout en conservant la lecture vocale |
| **Encadrement des évaluations d'orthographe** | `forceDisableWritingAssist: true` | Désactive le prédicteur phonétique et le panneau **✍️ Écriture** dans une UO d'examen tout en laissant la synthèse vocale active pour la compréhension de lecture |
| **Réglages pédagogiques par défaut** | `defaultUiLanguage`, `defaultAzureVoiceFr`, `defaultAzureVoiceEn`, `defaultSpeedFr`, `defaultSpeedEn` | Préconfigure la langue d'interface, les voix québécoises/anglaises et les vitesses initiales (ex. `1,00x` FR et `0,85x` anglais langue seconde) tout en laissant l'élève ajuster sa vitesse de confort |
| **Partage de profil sans console MDM** | *Paramètres → 5. Partage de profil* (**Exporter / Importer JSON**) | Permet aux orthopédagogues et petites écoles sans console centrale de copier un profil élève complet (voix, vitesses, options de surlignage — clé API exclue automatiquement par sécurité) d'un appareil à l'autre en quelques secondes |

> **Repère budgétaire Azure scolaire :** Un projet pilote (1 à 5 élèves) fonctionne gratuitement avec le palier **Azure Speech Free `F0`** (500 000 caractères neuronaux/mois, plafonné à 0 $). À l'échelle d'une école, le palier **Standard `S0`** dans **Canada Central** revient en moyenne à **~0,20 $ à 0,60 $ US par élève et par mois** grâce à la mise en cache locale des phrases relues.

➡️ **Guide technique complet (modèles JSON prêts à copier pour Google Admin Console, `.plist` macOS et registre Windows) :** [GUIDE_DEPLOIEMENT_ADMIN_FR.md](GUIDE_DEPLOIEMENT_ADMIN_FR.md).

---

## 6. Aide-mémoire imprimable pour l'élève

### 📖 Pour écouter un texte
1. **Pages web :** Surligne le texte puis clique **▶ Lire** (ou appuie sur **`⌥ Option + Espace`** sur Mac / **`Alt + R`** ou **`Ctrl + Shift + Y`** sur Windows, Chromebook & GoogleBook).
2. **Google Docs :** Sélectionne ton texte puis clique **▶ Lire** dans la barre flottante en bas à droite.
3. **PDF :** Clique sur l'icône **Fluovox** → **📄 Ouvrir ce PDF dans Fluovox**, puis clique sur n'importe quelle phrase pour l'écouter.
4. **Trop vite ou trop lent?** Glisse la tortue 🐢 / le lièvre 🐇 ou clique sur le chiffre de vitesse (`0,75x`, `0,90x`, `1,00x`, `1,20x`).
5. **Tu veux réécouter une phrase?** Clique sur **⏮**.

### ✍️ Pour t'aider à écrire
1. Ouvre **Fluovox → Panneau Lecture & Écriture → ✍️ Écriture** (ou tape directement dans un formulaire Google Classroom).
2. Écris le mot **comme tu l'entends** (ex. `farmasi`, `wazo`, `bikoz`).
3. Passe la souris sur un mot ou clique **🔊** pour l'entendre, regarde le petit dessin pour choisir le bon mot, puis clique dessus (ou fais **`Alt + 1` à `6`**) pour l'insérer.
4. Clique **▶ Tout relire** pour vérifier si tes phrases sonnent bien!
