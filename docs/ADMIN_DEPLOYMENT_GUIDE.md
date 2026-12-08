# Fluovox — School IT & Chrome Enterprise Deployment Guide (English)

> **Version française :** Pour le guide complet en français, consultez [GUIDE_DEPLOIEMENT_ADMIN_FR.md](GUIDE_DEPLOIEMENT_ADMIN_FR.md).

This guide explains how IT administrators can deploy and manage **Fluovox**—a **100% free, open-source (GNU GPL v3.0)** assistive technology extension with zero per-seat licensing fees or vendor lock-in—across **Chromebooks, GoogleBooks, Macs, and Windows PCs**, with hidden school Azure keys and a **100% offline exam mode** via Chrome Enterprise policies (`chrome.storage.managed`).

> **Auditable Open Source:** Fluovox's complete source code is public at [github.com/alainmic/fluovox](https://github.com/alainmic/fluovox) under **GNU GPL v3.0**. Districts can inspect every line of code and deploy at **\$0 total cost** using the built-in offline engines (**Local AI Piper** & **System Voices**), or optionally connect their own Azure Speech subscription.

---

## 1. Supported Enterprise Policies (`managed_schema.json`)

Fluovox ships a native Chrome Enterprise policy schema ([extension/managed_schema.json](../extension/managed_schema.json)), supported automatically by **Google Admin Console**, **macOS MDM** (Jamf, Kandji, Intune), and **Windows Group Policy / Intune**.

| Policy Key | Type | Description |
| :--- | :--- | :--- |
| `azureKey` | `string` | School's primary Microsoft Azure Speech API key (deployed silently — never typed by students) |
| `azureKeyBackup` | `string` | Secondary Azure Speech key for zero-downtime key rotation |
| `azureRegion` | `string` | Azure Speech region (recommended in Quebec/Canada: `"canadacentral"`) |
| `lockAzureConfig` | `boolean` | When `true`, masks the key (`••••••`) and locks Azure fields so students cannot view or alter school credentials |
| `engine` | `"azure" \| "local" \| "webspeech"` | Default (or locked) voice engine |
| `allowedEngines` | `string[]` | Restricts usable engines (e.g. `["local", "webspeech"]` enforces **100% Offline Exam Mode**) |
| `lockEngine` | `boolean` | Prevents students from changing the active voice engine |
| `forceDisableWritingAssist` | `boolean` | Disables phonetic word prediction & the Writing Pad during spelling exams while keeping read-aloud enabled |
| `defaultUiLanguage` | `"fr" \| "en"` | Initial interface language |
| `defaultAzureVoiceFr` / `defaultAzureVoiceEn` | `string` | Default voices (e.g. `"fr-CA-SylvieNeural"`, `"en-CA-ClaraNeural"`) |
| `defaultSpeedFr` / `defaultSpeedEn` | `number` | Default reading speeds (`0.6` to `1.8`, e.g. `1.0` FR / `0.85` ESL EN) |

---

## 2. Google Admin Console Setup (Chromebooks, GoogleBooks & Managed Chrome)

1. Open **Google Admin Console** → **Devices** → **Chrome** → **Apps & extensions** → **Users & browsers**.
2. Select the target Organizational Unit (OU) — e.g., *Students* or *Exam-Accommodation*.
3. Click **+** → **Add from Chrome Web Store** → search for **Fluovox** (or enter its Chrome Web Store ID) → set Installation policy to **Force install + pin to browser toolbar**.
4. Click **Fluovox** in the list and paste one of the JSON templates below into **Policy for extensions**.

### Template A: Standard School / Classroom Deployment (Hidden School Azure Key)

```json
{
  "engine": { "Value": "azure" },
  "azureKey": { "Value": "YOUR_SCHOOL_AZURE_SPEECH_KEY_1" },
  "azureKeyBackup": { "Value": "YOUR_SCHOOL_AZURE_SPEECH_KEY_2" },
  "azureRegion": { "Value": "canadacentral" },
  "lockAzureConfig": { "Value": true },
  "defaultUiLanguage": { "Value": "fr" },
  "defaultAzureVoiceFr": { "Value": "fr-CA-SylvieNeural" },
  "defaultAzureVoiceEn": { "Value": "en-CA-ClaraNeural" },
  "defaultSpeedFr": { "Value": 1.0 },
  "defaultSpeedEn": { "Value": 0.85 }
}
```

### Template B: Exam / Evaluation Mode (100% Offline, Read-Aloud Only)

Ideal for provincial/ministry exams (*épreuves ministérielles*) where cloud access and phonetic word prediction must be disabled while keeping read-aloud active:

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

---

## 3. macOS MDM & Windows Group Policy

### macOS (Jamf / Kandji / Intune `.plist`)
Deploy under domain `com.google.Chrome.extensions.<FLUOVOX_EXTENSION_ID>`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>engine</key><string>azure</string>
  <key>azureKey</key><string>YOUR_SCHOOL_AZURE_SPEECH_KEY_1</string>
  <key>azureRegion</key><string>canadacentral</string>
  <key>lockAzureConfig</key><true/>
  <key>defaultUiLanguage</key><string>fr</string>
</dict>
</plist>
```

### Windows (Registry / GPO)
Path: `HKLM\SOFTWARE\Policies\Google\Chrome\3rdparty\extensions\<FLUOVOX_EXTENSION_ID>\policy`
- `engine` (`REG_SZ`) = `"azure"`
- `azureKey` (`REG_SZ`) = `"YOUR_SCHOOL_AZURE_SPEECH_KEY_1"`
- `azureRegion` (`REG_SZ`) = `"canadacentral"`
- `lockAzureConfig` (`REG_DWORD`) = `1`

---

## 4. Zero-MDM Sharing (Therapists & Small Schools)

Without a central console, an *orthopédagogue* or SLP can open **Fluovox → Paramètres → Section 5 (Partage de profil)** and click **📤 Exporter le profil (JSON)** to save a reusable student preset (voices, FR/ESL speeds, highlight sync, writing-assist toggles — with personal API keys safely stripped by default), then click **📥 Importer un profil (JSON)** on any other device.

---

## 5. School Azure Speech Budget & Key Rotation

- **Small group / pilot (1–5 students):** Azure Speech **Free `F0`** tier (500,000 neural characters/month free, hard-capped at \$0).
- **School-wide deployment:** Azure Speech **Standard `S0`** tier in **Canada Central** (~US\$16 per 1,000,000 neural characters). Because Fluovox caches repeated sentences locally in memory, typical daily school use averages roughly **\$0.20–\$0.60 per student per month**.
- **Zero-downtime key rotation:** Populate both `azureKey` and `azureKeyBackup` in your policy; regenerate Key 1 in Azure, push the updated policy, then regenerate Key 2 without ever interrupting a classroom.
