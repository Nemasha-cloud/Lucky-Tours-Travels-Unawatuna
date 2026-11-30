#!/usr/bin/env node
/**
 * Lucky Tours & Travels Unawatuna
 * Command-Line Synchronization Runner
 * 
 * Usage:
 *   node server/sync-cli.js              # Run one synchronization immediately
 *   node server/sync-cli.js --status     # Print current sync status and stats
 *   node server/sync-cli.js --watch      # Run continuous scheduled synchronization
 *   node server/sync-cli.js --categorize <photoId> <category>
 */

require('dotenv').config();
const GoogleAuth = require('./google-auth');
const GoogleMediaSync = require('./google-media-sync');

const args = process.argv.slice(2);
const auth = new GoogleAuth();
const sync = new GoogleMediaSync(auth);

async function main() {
  console.log('---------------------------------------------------------');
  console.log('Lucky Tours & Travels Unawatuna - Google Media Sync CLI');
  console.log('---------------------------------------------------------');

  if (args.includes('--status')) {
    const cache = sync.readCache();
    console.log('Business Name:        ', cache.businessName);
    console.log('Google Profile:       ', cache.businessProfileUrl);
    console.log('Last Sync Time:       ', cache.lastSyncTime || 'Never');
    console.log('Status:               ', cache.status);
    console.log('Status Message:       ', cache.statusMessage || 'None');
    console.log('Total Google Photos:  ', (cache.googlePhotos || []).length);
    console.log('Configured in .env:   ', auth.isConfigured() ? 'Yes' : 'No');
    console.log('Has Refresh Token:    ', auth.hasRefreshToken() ? 'Yes' : 'No');
    return;
  }

  if (args.includes('--categorize')) {
    const idx = args.indexOf('--categorize');
    const photoId = args[idx + 1];
    const category = args[idx + 2];
    if (!photoId || !category) {
      console.error('Error: Please provide both photoId and category.');
      console.log('Example: node server/sync-cli.js --categorize "media123" "safari-moments"');
      process.exit(1);
    }
    try {
      const updated = sync.categorizePhoto(photoId, category);
      console.log(`[SUCCESS] Photo "${photoId}" categorized as "${category}".`);
    } catch (err) {
      console.error('[ERROR]', err.message);
      process.exit(1);
    }
    return;
  }

  if (args.includes('--watch')) {
    const intervalMinutes = parseInt(process.env.SYNC_INTERVAL_MINUTES, 10) || 60;
    console.log(`[WATCH MODE] Starting continuous sync every ${intervalMinutes} minutes...`);
    
    // Run initial sync
    await sync.synchronize('cli_watch_startup');

    setInterval(async () => {
      console.log(`\n[WATCH MODE] ${new Date().toISOString()} Running scheduled sync...`);
      await sync.synchronize('cli_watch_interval');
    }, intervalMinutes * 60 * 1000);
    return;
  }

  // Default: One-off sync
  console.log('Running one-off synchronization with Google Business Profile...');
  const result = await sync.synchronize('cli_manual');
  console.log('\n--- Sync Result ---');
  console.log(JSON.stringify(result, null, 2));

  if (!result.success) {
    console.log('\nNote: To authenticate with your Google Business Profile:');
    console.log('1. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env');
    console.log('2. Start the local server: node server/index.js');
    console.log('3. Visit http://localhost:3000/api/auth/google in your browser to authorize.');
  }
}

main().catch(err => {
  console.error('[Fatal Error]', err.message);
  process.exit(1);
});
