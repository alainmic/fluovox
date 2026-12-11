#!/usr/bin/env node
/**
 * Fluovox — Chrome Web Store Publish API v2 CLI (zero dependencies, Node 22+)
 *
 * Commands:
 *   node scripts/cws-publish.mjs status
 *   node scripts/cws-publish.mjs upload [path/to/extension.zip]
 *   node scripts/cws-publish.mjs publish [--staged]
 *   node scripts/cws-publish.mjs release [path/to/extension.zip] [--upload-only] [--staged] [--dry-run]
 *
 * Required environment variables:
 *   CWS_PUBLISHER_ID   Publisher UUID from CWS Developer Dashboard -> Account
 *   CWS_ITEM_ID        32-character Chrome Web Store extension ID
 *   CWS_CLIENT_ID      Google Cloud OAuth 2.0 Client ID
 *   CWS_CLIENT_SECRET  Google Cloud OAuth 2.0 Client Secret
 *   CWS_REFRESH_TOKEN  OAuth 2.0 Refresh Token (scope: https://www.googleapis.com/auth/chromewebstore)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API_BASE = 'https://chromewebstore.googleapis.com';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

export function readRequiredEnv(env = process.env) {
  const keys = [
    'CWS_PUBLISHER_ID',
    'CWS_ITEM_ID',
    'CWS_CLIENT_ID',
    'CWS_CLIENT_SECRET',
    'CWS_REFRESH_TOKEN'
  ];
  const missing = keys.filter((k) => !String(env[k] || '').trim());
  if (missing.length) {
    throw new Error(`Missing required environment variable(s): ${missing.join(', ')}`);
  }
  return {
    publisherId: env.CWS_PUBLISHER_ID.trim(),
    itemId: env.CWS_ITEM_ID.trim(),
    clientId: env.CWS_CLIENT_ID.trim(),
    clientSecret: env.CWS_CLIENT_SECRET.trim(),
    refreshToken: env.CWS_REFRESH_TOKEN.trim()
  };
}

export function resolveDefaultZipPath(rootDir = ROOT) {
  const manifestPath = path.join(rootDir, 'extension', 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  return path.join(rootDir, 'dist', `fluovox-cws-v${manifest.version}.zip`);
}

export async function exchangeRefreshToken(
  { clientId, clientSecret, refreshToken },
  fetchImpl = globalThis.fetch
) {
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token'
  });

  const resp = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.access_token) {
    const detail = data.error_description || data.error || `HTTP ${resp.status}`;
    throw new Error(`OAuth token exchange failed: ${detail}`);
  }
  return data.access_token;
}

export async function fetchItemStatus(
  { publisherId, itemId, accessToken },
  fetchImpl = globalThis.fetch
) {
  const url = `${API_BASE}/v2/publishers/${encodeURIComponent(publisherId)}/items/${encodeURIComponent(itemId)}:fetchStatus`;
  const resp = await fetchImpl(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const msg = data?.error?.message || JSON.stringify(data) || `HTTP ${resp.status}`;
    throw new Error(`CWS fetchStatus failed (${resp.status}): ${msg}`);
  }
  return data;
}

export async function uploadPackage(
  { publisherId, itemId, accessToken, zipBuffer },
  fetchImpl = globalThis.fetch
) {
  const url = `${API_BASE}/upload/v2/publishers/${encodeURIComponent(publisherId)}/items/${encodeURIComponent(itemId)}:upload`;
  const resp = await fetchImpl(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/zip'
    },
    body: zipBuffer
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const msg = data?.error?.message || JSON.stringify(data) || `HTTP ${resp.status}`;
    throw new Error(`CWS upload failed (${resp.status}): ${msg}`);
  }
  return data;
}

export async function waitForUploadCompletion(
  { publisherId, itemId, accessToken, initialUploadState, maxAttempts = 30, intervalMs = 3000 },
  fetchImpl = globalThis.fetch,
  sleepImpl = (ms) => new Promise((r) => setTimeout(r, ms))
) {
  if (initialUploadState === 'SUCCEEDED') {
    return { uploadState: 'SUCCEEDED' };
  }
  if (initialUploadState && initialUploadState !== 'IN_PROGRESS') {
    throw new Error(`CWS upload ended in unexpected state: ${initialUploadState}`);
  }

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await sleepImpl(intervalMs);
    const status = await fetchItemStatus({ publisherId, itemId, accessToken }, fetchImpl);
    const state = status.lastAsyncUploadState || status.uploadState;
    if (state === 'SUCCEEDED') {
      return { uploadState: 'SUCCEEDED', status };
    }
    if (state && state !== 'IN_PROGRESS') {
      throw new Error(`CWS async upload failed with state: ${state} (${JSON.stringify(status)})`);
    }
  }
  throw new Error(`Timed out waiting for Chrome Web Store upload processing after ${maxAttempts} polls.`);
}

export async function publishItem(
  { publisherId, itemId, accessToken, publishType = 'DEFAULT_PUBLISH' },
  fetchImpl = globalThis.fetch
) {
  const url = `${API_BASE}/v2/publishers/${encodeURIComponent(publisherId)}/items/${encodeURIComponent(itemId)}:publish`;
  const resp = await fetchImpl(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ publishType })
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const msg = data?.error?.message || JSON.stringify(data) || `HTTP ${resp.status}`;
    throw new Error(`CWS publish failed (${resp.status}): ${msg}`);
  }
  return data;
}

function appendGitHubSummary(markdown) {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    fs.appendFileSync(summaryPath, `${markdown}\n`, 'utf8');
  }
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0] || 'status';
  const flags = new Set(args.filter((a) => a.startsWith('--')));
  const positional = args.slice(1).filter((a) => !a.startsWith('--'));
  const publishType = flags.has('--staged') ? 'STAGED_PUBLISH' : 'DEFAULT_PUBLISH';
  const dryRun = flags.has('--dry-run');
  const uploadOnly = flags.has('--upload-only');

  if (!['status', 'upload', 'publish', 'release'].includes(cmd)) {
    console.error(`Unknown command: ${cmd}\nUsage: node scripts/cws-publish.mjs <status|upload|publish|release> [zipPath] [--upload-only] [--staged] [--dry-run]`);
    process.exit(1);
  }

  const zipPath = positional[0] ? path.resolve(positional[0]) : resolveDefaultZipPath();

  if (dryRun) {
    const exists = fs.existsSync(zipPath);
    const sizeMb = exists ? (fs.statSync(zipPath).size / (1024 * 1024)).toFixed(2) : 'missing';
    console.log(`[dry-run] Command=${cmd} zip=${zipPath} (${sizeMb} MB) publishType=${publishType} uploadOnly=${uploadOnly}`);
    if (!exists && (cmd === 'upload' || cmd === 'release')) {
      throw new Error(`Zip not found: ${zipPath}`);
    }
    return;
  }

  const cfg = readRequiredEnv();
  const accessToken = await exchangeRefreshToken(cfg);

  if (cmd === 'status') {
    const status = await fetchItemStatus({ ...cfg, accessToken });
    console.log('Chrome Web Store Item Status:');
    console.log(JSON.stringify(status, null, 2));
    appendGitHubSummary(`### Chrome Web Store Status\n\`\`\`json\n${JSON.stringify(status, null, 2)}\n\`\`\``);
    return;
  }

  if (cmd === 'upload' || cmd === 'release') {
    if (!fs.existsSync(zipPath)) {
      throw new Error(`Package zip not found: ${zipPath}. Run 'bash ./scripts/pack-cws.sh' first.`);
    }
    const zipBuffer = fs.readFileSync(zipPath);
    const sizeMb = (zipBuffer.length / (1024 * 1024)).toFixed(2);
    console.log(`Uploading ${path.basename(zipPath)} (${sizeMb} MB) to Chrome Web Store (item ${cfg.itemId})...`);
    const uploadRes = await uploadPackage({ ...cfg, accessToken, zipBuffer });
    console.log('Upload response:', JSON.stringify(uploadRes, null, 2));

    if (uploadRes.uploadState === 'IN_PROGRESS') {
      console.log('Upload processing asynchronously — polling fetchStatus...');
    }
    await waitForUploadCompletion({
      ...cfg,
      accessToken,
      initialUploadState: uploadRes.uploadState
    });
    console.log('✓ Package upload succeeded and validated by Chrome Web Store!');

    if (cmd === 'upload' || uploadOnly) {
      appendGitHubSummary(`### Chrome Web Store Upload Complete\n- **Package:** \`${path.basename(zipPath)}\` (${sizeMb} MB)\n- **Version:** \`${uploadRes.crxVersion || 'uploaded'}\`\n- **Mode:** Draft uploaded only (not submitted for review)`);
      return;
    }
  }

  if (cmd === 'publish' || cmd === 'release') {
    console.log(`Submitting item ${cfg.itemId} for review (${publishType})...`);
    const pubRes = await publishItem({ ...cfg, accessToken, publishType });
    console.log('✓ Chrome Web Store submission response:', JSON.stringify(pubRes, null, 2));
    appendGitHubSummary(
      `### Chrome Web Store Submission\n- **Item ID:** \`${cfg.itemId}\`\n- **Publish type:** \`${publishType}\`\n- **State:** \`${pubRes.state || 'submitted'}\`\n- **Store URL:** https://chromewebstore.google.com/detail/${cfg.itemId}`
    );
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`✗ ${err.message}`);
    process.exit(1);
  });
}
