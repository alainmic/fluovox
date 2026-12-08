# Fluovox — Guide de déploiement TI scolaire et Chrome Enterprise (Français)

> **English version:** For the English IT deployment guide, see [ADMIN_DEPLOYMENT_GUIDE.md](ADMIN_DEPLOYMENT_GUIDE.md).

Ce guide explique aux administrateurs TI scolaires, centres de services scolaires (CSS) et responsables numériques comment déployer et gérer **Fluovox** — une solution **100 % gratuite et libre (open source, GNU GPL v3.0)** sans aucun frais de licence par élève ni abonnement fournisseur — à grande échelle sur **Chromebook, GoogleBook, Mac et Windows**, avec déploiement silencieux des clés Azure scolaires et **mode examen 100 % hors-ligne** grâce aux stratégies natives Chrome Enterprise (`chrome.storage.managed`).

> **Code source ouvert et vérifiable :** L'ensemble du code de Fluovox est public sur [github.com/alainmic/fluovox](https://github.com/alainmic/fluovox) (licence **GNU GPL v3.0**). Les équipes TI peuvent auditer l'extension librement et la déployer à coût nul (0 $) avec les moteurs hors-ligne intégrés (**IA Locale Piper** et **Voix système**), ou y raccorder leur propre compte Azure Speech.

---

## 1. Stratégies d'entreprise prises en charge (`managed_schema.json`)

Fluovox intègre nativement un schéma de stratégies Chrome Enterprise ([extension/managed_schema.json](../extension/managed_schema.json)), reconnu automatiquement par la **Google Admin Console**, les solutions **MDM macOS** (Jamf, Kandji, Intune) et les **stratégies de groupe Windows (GPO / Intune)**.

| Clé de stratégie | Type | Description |
| :--- | :--- | :--- |
| `azureKey` | `string` | Clé API principale Microsoft Azure Speech de l'établissement (déployée en arrière-plan — jamais saisie par les élèves) |
| `azureKeyBackup` | `string` | Clé Azure Speech secondaire pour effectuer la rotation des clés sans aucune interruption |
| `azureRegion` | `string` | Région Azure Speech (recommandée au Québec et au Canada : `"canadacentral"`) |
| `lockAzureConfig` | `boolean` | Lorsque défini à `true`, masque la clé (`••••••`) et verrouille les champs Azure dans *Paramètres* afin que les élèves ne puissent ni consulter ni modifier les identifiants de l'école |
| `engine` | `"azure" \| "local" \| "webspeech"` | Moteur vocal par défaut (ou imposé si `lockEngine` est activé) |
| `allowedEngines` | `string[]` | Restreint les moteurs utilisables (ex. `["local", "webspeech"]` impose un **mode examen 100 % hors-ligne**) |
| `lockEngine` | `boolean` | Empêche les élèves de modifier le moteur vocal actif |
| `forceDisableWritingAssist` | `boolean` | Désactive le prédicteur phonétique et le panneau **✍️ Écriture** durant les évaluations d'orthographe tout en maintenant la lecture vocale active |
| `defaultUiLanguage` | `"fr" \| "en"` | Langue initiale de l'interface (`"fr"` recommandé pour les écoles francophones) |
| `defaultAzureVoiceFr` / `defaultAzureVoiceEn` | `string` | Voix neuronales par défaut (ex. `"fr-CA-SylvieNeural"`, `"en-CA-ClaraNeural"`) |
| `defaultSpeedFr` / `defaultSpeedEn` | `number` | Vitesses de lecture initiales (`0.6` à `1.8`, ex. `1.0` en français / `0.85` en anglais langue seconde) |

> **Comportement dans l'interface élève :** Dès qu'une stratégie scolaire verrouillée est détectée, Fluovox affiche automatiquement un bandeau *« 🏫 Géré par votre établissement scolaire »* dans *Paramètres* et protège les réglages imposés contre toute modification locale.

---

## 2. Configuration dans la Google Admin Console (Chromebook, GoogleBook et Chrome géré)

1. Ouvrez la **Google Admin Console** → **Appareils** → **Chrome** → **Applications et extensions** → **Utilisateurs et navigateurs**.
2. Sélectionnez l'unité organisationnelle (UO) cible — par exemple *Élèves* ou *Évaluations-Examens*.
3. Cliquez sur **+** → **Ajouter depuis le Chrome Web Store** → recherchez **Fluovox** (ou saisissez son identifiant Chrome Web Store) → réglez la stratégie d'installation sur **Forcer l'installation + épingler à la barre d'outils du navigateur**.
4. Cliquez sur **Fluovox** dans la liste, puis collez l'un des modèles JSON ci-dessous dans **Stratégie pour les extensions**.

### Modèle A : Déploiement scolaire standard (clé Azure de l'école masquée)

Idéal pour l'utilisation quotidienne en classe (voix neuronales québécoises et anglaises haute fidélité, clé Azure entièrement cachée et verrouillée) :

```json
{
  "engine": { "Value": "azure" },
  "azureKey": { "Value": "VOTRE_CLE_AZURE_SPEECH_SCOLAIRE_1" },
  "azureKeyBackup": { "Value": "VOTRE_CLE_AZURE_SPEECH_SCOLAIRE_2" },
  "azureRegion": { "Value": "canadacentral" },
  "lockAzureConfig": { "Value": true },
  "defaultUiLanguage": { "Value": "fr" },
  "defaultAzureVoiceFr": { "Value": "fr-CA-SylvieNeural" },
  "defaultAzureVoiceEn": { "Value": "en-CA-ClaraNeural" },
  "defaultSpeedFr": { "Value": 1.0 },
  "defaultSpeedEn": { "Value": 0.85 }
}
```

### Modèle B : Mode Examen / Évaluation (100 % hors-ligne, lecture vocale seule)

Idéal pour les **épreuves ministérielles** ou évaluations surveillées où tout accès infonuagique et toute aide à l'écriture phonétique doivent être désactivés tout en conservant la synthèse vocale :

```json
{
  "engine": { "Value": "local" },
  "allowedEngines": { "Value": ["local", "webspeech"] },
  "lockEngine": { "Value": true },
  "forceDisableWritingAssist": { "Value": true },
  "lockAzureConfig": { "Value": true },
  "defaultUiLanguage": { "Value": "fr" }
}
```

> **Conseil pour les évaluations hors-ligne :** Avant la passation d'un examen avec le moteur **IA Locale (`local`)**, ouvrez une fois *Fluovox → Paramètres* sur le poste (ou dans l'image de référence) pour pré-télécharger les voix locales Piper en cache navigateur. Une fois en cache, aucun octet ne quitte l'appareil. Sur macOS, le moteur `webspeech` offre également la voix locale Apple *Amélie (Premium)* (`fr-CA`) sans téléchargement supplémentaire dans Chrome.

---

## 3. MDM macOS et stratégies de groupe Windows (GPO / Intune)

### macOS (Jamf / Kandji / Intune — fichier `.plist`)

Déployez le profil de configuration sous le domaine `com.google.Chrome.extensions.<ID_EXTENSION_FLUOVOX>` :

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>engine</key><string>azure</string>
  <key>azureKey</key><string>VOTRE_CLE_AZURE_SPEECH_SCOLAIRE_1</string>
  <key>azureKeyBackup</key><string>VOTRE_CLE_AZURE_SPEECH_SCOLAIRE_2</string>
  <key>azureRegion</key><string>canadacentral</string>
  <key>lockAzureConfig</key><true/>
  <key>defaultUiLanguage</key><string>fr</string>
</dict>
</plist>
```

### Windows (Registre / GPO / Intune)

Chemin de registre : `HKLM\SOFTWARE\Policies\Google\Chrome\3rdparty\extensions\<ID_EXTENSION_FLUOVOX>\policy`

- `engine` (`REG_SZ`) = `"azure"`
- `azureKey` (`REG_SZ`) = `"VOTRE_CLE_AZURE_SPEECH_SCOLAIRE_1"`
- `azureKeyBackup` (`REG_SZ`) = `"VOTRE_CLE_AZURE_SPEECH_SCOLAIRE_2"`
- `azureRegion` (`REG_SZ`) = `"canadacentral"`
- `lockAzureConfig` (`REG_DWORD`) = `1`
- `defaultUiLanguage` (`REG_SZ`) = `"fr"`

---

## 4. Partage sans console MDM (orthopédagogues, orthothérapeutes et petites écoles)

En l'absence de console de gestion centralisée, un intervenant ou un enseignant peut ouvrir **Fluovox → Paramètres → Section 5 (Partage de profil)** et cliquer sur **📤 Exporter le profil (JSON)** afin d'enregistrer un profil élève réutilisable (voix, vitesses FR / anglais langue seconde, synchronisation du surlignage, options d'aide à l'écriture — les clés API personnelles sont automatiquement retirées par sécurité), puis cliquer sur **📥 Importer un profil (JSON)** sur n'importe quel autre poste.

---

## 5. Confidentialité (Loi 25), budget Azure scolaire et rotation des clés

- **Hébergement des données au Canada (Loi 25) :** Réglez toujours `azureRegion` à `"canadacentral"` (Toronto). En mode Azure, seule la phrase en cours de lecture est transmise de façon chiffrée (TLS) pour produire l'audio immédiat; Fluovox ne requiert aucun compte élève, n'enregistre aucun document et ne collecte aucune télémétrie. En mode hors-ligne (`local` / `webspeech`), **0 octet** n'est transmis sur Internet.
- **Projet pilote / petit groupe (1 à 5 élèves) :** Le palier **Azure Speech Free `F0`** inclut gratuitement **500 000 caractères neuronaux par mois** (plafonné strictement à 0 $, aucune facturation imprévue possible).
- **Déploiement à l'échelle d'une école ou d'un CSS :** Le palier **Azure Speech Standard `S0`** dans **Canada Central** est facturé environ **16 $ US par million de caractères neuronaux**. Comme Fluovox met automatiquement en cache mémoire les phrases relues, l'utilisation scolaire quotidienne moyenne revient à environ **0,20 $ à 0,60 $ US par élève et par mois**.
- **Rotation des clés sans interruption de service :** Renseignez à la fois `azureKey` et `azureKeyBackup` dans votre stratégie. Lors d'une rotation périodique, régénérez d'abord la Clé 1 dans le portail Azure (Fluovox bascule automatiquement et silencieusement sur la Clé 2), poussez la stratégie mise à jour, puis régénérez la Clé 2 sans jamais interrompre la lecture en classe.
