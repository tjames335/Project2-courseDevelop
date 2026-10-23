/**
 * Supabase Storage Asset Purge Utility
 *
 * Usage:
 *   node scripts/purge_storage.js
 *   npm run purge-storage
 *
 * DESCRIPTION:
 *   Uses the official Supabase Storage API to safely delete uploaded objects
 *   from the 'course-assets' bucket without hitting Postgres direct deletion restrictions.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function loadEnvVariables() {
  const envPath = path.join(ROOT_DIR, '.env');
  const envVars = {};
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx !== -1) {
        const key = trimmed.slice(0, eqIdx).trim();
        let val = trimmed.slice(eqIdx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        envVars[key] = val;
      }
    }
  }
  return envVars;
}

async function purgeStorage() {
  const envVars = loadEnvVariables();
  const supabaseUrl = envVars.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const apiKey =
    envVars.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    envVars.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !apiKey || !supabaseUrl.startsWith('http')) {
    console.error('Error: Supabase URL and API Key must be set in .env');
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, apiKey);
  const bucketName = 'course-assets';

  console.log(`Scanning storage bucket "${bucketName}" for objects...`);

  // Recursively list all files in bucket
  async function listAllFiles(folder = '') {
    const { data, error } = await supabase.storage.from(bucketName).list(folder, {
      limit: 100,
      offset: 0,
    });

    if (error) {
      throw error;
    }

    let files = [];
    for (const item of data || []) {
      const itemPath = folder ? `${folder}/${item.name}` : item.name;
      if (item.id === null) {
        // It is a subfolder
        const subFiles = await listAllFiles(itemPath);
        files = files.concat(subFiles);
      } else {
        files.push(itemPath);
      }
    }
    return files;
  }

  try {
    const filesToDelete = await listAllFiles();

    if (filesToDelete.length === 0) {
      console.log(`Bucket "${bucketName}" is already empty. No files to delete.`);
      return;
    }

    console.log(`Found ${filesToDelete.length} file(s) to delete:`);
    filesToDelete.forEach((f) => console.log(` - ${f}`));

    const { error: removeError } = await supabase.storage.from(bucketName).remove(filesToDelete);

    if (removeError) {
      throw removeError;
    }

    console.log(`Successfully deleted ${filesToDelete.length} file(s) from "${bucketName}".`);
  } catch (err) {
    console.error(`Storage purge note: ${err.message}`);
  }
}

purgeStorage();
