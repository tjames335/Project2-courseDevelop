/**
 * Automated Project & Database Backup Utility
 *
 * Usage:
 *   node scripts/backup.js
 *   npm run backup
 *
 * Creates a timestamped .zip archive in the `backups/` directory containing:
 *   1. Complete project source code and assets (excluding node_modules, dist, .git, etc.)
 *   2. Supabase schemas, migrations, and functions
 *   3. Configuration files and package definitions
 *   4. JSON database export from Supabase (if credentials configured in .env)
 *   5. Backup manifest metadata (git commit, file count, archive size, timestamp)
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const BACKUPS_DIR = path.join(ROOT_DIR, 'backups');

// Directories and file patterns to exclude from backup
const EXCLUDED_DIRS = new Set([
  'node_modules',
  'dist',
  'dist-ssr',
  'build',
  '.git',
  'backups',
  'coverage',
  '.nyc_output',
  'scratch',
  '.idea',
  '.vscode',
]);

const EXCLUDED_FILE_PATTERNS = [
  /^\.DS_Store$/i,
  /^Thumbs\.db$/i,
  /^ehthumbs\.db$/i,
  /^\.env\..*\.local$/i,
  /^test_.*\.js$/i,
  /^temp_.*$/i,
  /\.log$/i,
];

// Helper to format date into YYYYMMDD_HHmmss
function getTimestamp() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const yyyy = now.getFullYear();
  const mm = pad(now.getMonth() + 1);
  const dd = pad(now.getDate());
  const hh = pad(now.getHours());
  const min = pad(now.getMinutes());
  const ss = pad(now.getSeconds());
  return `${yyyy}${mm}${dd}_${hh}${min}${ss}`;
}

// Parse .env dynamically without external libraries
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

// Fetch database records from Supabase via REST API if configured
async function exportDatabaseTables(targetDir, envVars) {
  const supabaseUrl = envVars.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const apiKey =
    envVars.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    envVars.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !apiKey || !supabaseUrl.startsWith('http')) {
    return { status: 'skipped', reason: 'Supabase credentials not configured in .env' };
  }

  const tables = [
    'profiles',
    'courses',
    'course_invite_codes',
    'course_enrollments',
    'announcements',
    'comments',
    'assignments',
    'materials',
    'submissions',
  ];

  const dbExportDir = path.join(targetDir, 'database_export');
  fs.mkdirSync(dbExportDir, { recursive: true });

  const tableStats = {};
  for (const table of tables) {
    try {
      const endpoint = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/${table}?select=*`;
      const res = await fetch(endpoint, {
        headers: {
          apikey: apiKey,
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
      });

      if (res.ok) {
        const data = await res.json();
        const filePath = path.join(dbExportDir, `${table}.json`);
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
        tableStats[table] = Array.isArray(data) ? data.length : 0;
      } else {
        tableStats[table] = `HTTP ${res.status}`;
      }
    } catch (err) {
      tableStats[table] = `Error: ${err.message}`;
    }
  }

  return { status: 'exported', tables: tableStats };
}

// Recursively copy files to staging
function copyDirectory(source, target) {
  if (!fs.existsSync(target)) {
    fs.mkdirSync(target, { recursive: true });
  }

  let fileCount = 0;
  let totalBytes = 0;

  const entries = fs.readdirSync(source, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(source, entry.name);
    const destPath = path.join(target, entry.name);

    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name) || (source === ROOT_DIR && entry.name.startsWith('.'))) continue;
      const sub = copyDirectory(srcPath, destPath);
      fileCount += sub.fileCount;
      totalBytes += sub.totalBytes;
    } else if (entry.isFile()) {
      if (EXCLUDED_FILE_PATTERNS.some((pattern) => pattern.test(entry.name))) continue;
      fs.copyFileSync(srcPath, destPath);
      fileCount++;
      totalBytes += fs.statSync(srcPath).size;
    }
  }

  return { fileCount, totalBytes };
}

// Compress staging directory to .zip
function compressStaging(stagingDir, zipPath) {
  try {
    // Attempt standard tar on Windows/Linux/macOS
    execSync(`tar.exe -a -c -f "${zipPath}" -C "${stagingDir}" .`, { stdio: 'ignore' });
    return true;
  } catch {
    try {
      // Fallback to PowerShell Compress-Archive
      execSync(`powershell -Command "Compress-Archive -Path '${stagingDir}\\*' -DestinationPath '${zipPath}' -Force"`, {
        stdio: 'ignore',
      });
      return true;
    } catch (err) {
      throw new Error(`Failed to create archive: ${err.message}`);
    }
  }
}

// Get current git info if available
function getGitInfo() {
  try {
    const commit = execSync('git rev-parse HEAD', { cwd: ROOT_DIR, encoding: 'utf-8' }).trim();
    const branch = execSync('git branch --show-current', { cwd: ROOT_DIR, encoding: 'utf-8' }).trim();
    return { branch, commit };
  } catch {
    return { branch: 'unknown', commit: 'unknown' };
  }
}

async function runBackup() {
  const timestamp = getTimestamp();
  const stagingName = `staging_backup_${timestamp}`;
  const stagingDir = path.join(BACKUPS_DIR, stagingName);
  const zipName = `magnenta_backup_${timestamp}.zip`;
  const zipPath = path.join(BACKUPS_DIR, zipName);

  console.log('====================================================');
  console.log('         STARTING PROJECT & DATABASE BACKUP         ');
  console.log('====================================================');
  console.log(`Timestamp: ${timestamp}`);
  console.log(`Source:    ${ROOT_DIR}`);
  console.log(`Target:    ${zipPath}`);
  console.log('----------------------------------------------------');

  fs.mkdirSync(BACKUPS_DIR, { recursive: true });

  // 1. Copy project files to staging directory
  console.log('1. Collecting codebase and configuration files...');
  const { fileCount, totalBytes } = copyDirectory(ROOT_DIR, stagingDir);
  console.log(`   -> Copied ${fileCount} files (${(totalBytes / 1024 / 1024).toFixed(2)} MB)`);

  // 2. Export database tables
  console.log('2. Checking Supabase database export...');
  const envVars = loadEnvVariables();
  const dbResult = await exportDatabaseTables(stagingDir, envVars);
  if (dbResult.status === 'exported') {
    console.log('   -> Database tables exported to database_export/');
    for (const [table, count] of Object.entries(dbResult.tables)) {
      console.log(`      * ${table}: ${count} records`);
    }
  } else {
    console.log(`   -> Database export: ${dbResult.reason || 'skipped'}`);
  }

  // 3. Write manifest
  console.log('3. Writing backup manifest metadata...');
  const manifest = {
    projectName: 'magnenta-course',
    createdAt: new Date().toISOString(),
    timestamp,
    git: getGitInfo(),
    fileCount,
    totalSizeBytes: totalBytes,
    databaseExport: dbResult,
  };
  fs.writeFileSync(
    path.join(stagingDir, 'backup_manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf-8'
  );

  // 4. Compress to .zip
  console.log('4. Compressing archive into ZIP...');
  compressStaging(stagingDir, zipPath);
  const zipStats = fs.statSync(zipPath);
  console.log(`   -> Created ${zipName} (${(zipStats.size / 1024 / 1024).toFixed(2)} MB)`);

  // 5. Cleanup temporary staging directory
  console.log('5. Cleaning up staging files...');
  fs.rmSync(stagingDir, { recursive: true, force: true });

  console.log('====================================================');
  console.log('          BACKUP COMPLETED SUCCESSFULLY!            ');
  console.log('====================================================');
  console.log(`Location: ${zipPath}`);
  console.log(`Archive:  ${zipName} (${(zipStats.size / 1024 / 1024).toFixed(2)} MB)`);
  console.log('====================================================\n');
}

runBackup().catch((err) => {
  console.error('Backup failed:', err);
  process.exit(1);
});
