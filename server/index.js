/**
 * Lucky Tours & Travels Unawatuna
 * Local Backend Server & Google Business Profile Photo Sync Daemon
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const GoogleAuth = require('./google-auth');
const GoogleMediaSync = require('./google-media-sync');

const app = express();
const PORT = process.env.PORT || 3000;
const SYNC_INTERVAL_MINUTES = parseInt(process.env.SYNC_INTERVAL_MINUTES, 10) || 60;
const SYNC_INTERVAL_MS = SYNC_INTERVAL_MINUTES * 60 * 1000;

// Enable CORS so localhost:8000 (or any origin) can communicate with this API
app.use(cors({
  origin: true,
  credentials: true
}));

app.use(express.json());

// Initialize Google Services
const googleAuth = new GoogleAuth();
const mediaSync = new GoogleMediaSync(googleAuth);

// Track next sync time
let nextSyncTimestamp = Date.now() + SYNC_INTERVAL_MS;

// ============================================================================
// 1. PUBLIC API ROUTES
// ============================================================================

/**
 * GET /api/photos
 * Returns the latest synchronized photos and placeholders for gallery.html
 */
app.get('/api/photos', (req, res) => {
  const cache = mediaSync.readCache();
  const category = req.query.category;

  let photos = cache.googlePhotos || [];
  let placeholders = cache.placeholders || [];

  if (category && category !== 'all') {
    photos = photos.filter(p => p.category === category || p.customCategory === category);
    placeholders = placeholders.filter(p => p.category === category);
  }

  res.json({
    businessName: cache.businessName || 'Lucky Tours & Travels Unawatuna',
    businessProfileUrl: cache.businessProfileUrl || 'https://share.google/VjjrMDfKJWBDMspp6',
    lastSyncTime: cache.lastSyncTime,
    status: cache.status,
    statusMessage: cache.statusMessage,
    syncIntervalMinutes: SYNC_INTERVAL_MINUTES,
    nextSyncTime: new Date(nextSyncTimestamp).toISOString(),
    totalGooglePhotos: (cache.googlePhotos || []).length,
    photos: photos,
    placeholders: placeholders
  });
});

/**
 * GET /api/sync/status
 * Returns current sync status and schedule details
 */
app.get('/api/sync/status', (req, res) => {
  const cache = mediaSync.readCache();
  res.json({
    isConfigured: googleAuth.isConfigured(),
    hasRefreshToken: googleAuth.hasRefreshToken(),
    isSyncing: mediaSync.isSyncing,
    lastSyncTime: cache.lastSyncTime,
    status: cache.status,
    statusMessage: cache.statusMessage,
    syncIntervalMinutes: SYNC_INTERVAL_MINUTES,
    nextSyncTime: new Date(nextSyncTimestamp).toISOString(),
    totalPhotos: (cache.googlePhotos || []).length,
    stats: cache.stats || null
  });
});

/**
 * POST /api/sync
 * Manually trigger synchronization (for administrator)
 */
app.post('/api/sync', async (req, res) => {
  console.log('[API] Manual sync triggered');
  try {
    const result = await mediaSync.synchronize('manual_api');
    nextSyncTimestamp = Date.now() + SYNC_INTERVAL_MS;
    res.json(result);
  } catch (err) {
    res.status(500).json({
      success: false,
      error: err.message
    });
  }
});

/**
 * POST /api/photos/categorize
 * Assign a specific category to a photo (for administrator)
 */
app.post('/api/photos/categorize', (req, res) => {
  const { photoId, category } = req.body;
  if (!photoId || !category) {
    return res.status(400).json({ error: 'Both photoId and category are required' });
  }

  try {
    const updated = mediaSync.categorizePhoto(photoId, category);
    res.json({
      success: true,
      photo: updated
    });
  } catch (err) {
    res.status(400).json({
      success: false,
      error: err.message
    });
  }
});

// ============================================================================
// 2. OAUTH 2.0 FLOW ROUTES
// ============================================================================

/**
 * GET /api/auth/google
 * Redirects admin to Google OAuth consent screen
 */
app.get('/api/auth/google', (req, res) => {
  try {
    const authUrl = googleAuth.getAuthorizationUrl();
    res.redirect(authUrl);
  } catch (err) {
    res.status(500).send(`
      <html>
        <body style="font-family: sans-serif; padding: 40px; text-align: center;">
          <h2>Google OAuth Configuration Error</h2>
          <p style="color: red;">${err.message}</p>
          <p>Please ensure <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> are set in your <code>.env</code> file.</p>
          <a href="/gallery.html">Return to Gallery</a>
        </body>
      </html>
    `);
  }
});

/**
 * GET /api/auth/google/callback
 * Handles OAuth redirect from Google, exchanges code for refresh token, and runs first sync
 */
app.get('/api/auth/google/callback', async (req, res) => {
  const { code, error } = req.query;

  if (error) {
    return res.status(400).send(`
      <html>
        <body style="font-family: sans-serif; padding: 40px; text-align: center;">
          <h2>Google Authorization Denied</h2>
          <p style="color: red;">Google returned error: ${error}</p>
          <a href="/gallery.html">Return to Gallery</a>
        </body>
      </html>
    `);
  }

  if (!code) {
    return res.status(400).send('Missing authorization code from Google redirect.');
  }

  try {
    console.log('[OAuth] Exchanging authorization code for tokens...');
    await googleAuth.exchangeCodeForTokens(code);

    console.log('[OAuth] Authorization successful! Starting initial photo synchronization...');
    const syncResult = await mediaSync.synchronize('initial_oauth');

    // Redirect user back to gallery page with success toast
    const redirectTarget = req.headers.referer?.includes('localhost:8000') 
      ? 'http://localhost:8000/gallery.html#images?sync=connected'
      : '/gallery.html#images?sync=connected';

    res.send(`
      <html>
        <head>
          <meta http-equiv="refresh" content="2;url=${redirectTarget}">
          <title>Google Business Profile Connected</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f0fdf4; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
            .card { background: white; padding: 40px; border-radius: 16px; box-shadow: 0 10px 30px rgba(0,0,0,0.08); text-align: center; max-width: 500px; }
            h2 { color: #064e3b; margin-top: 0; }
            p { color: #4b5563; }
            .btn { display: inline-block; background: #064e3b; color: white; padding: 12px 24px; border-radius: 50px; text-decoration: none; font-weight: bold; margin-top: 20px; }
          </style>
        </head>
        <body>
          <div class="card">
            <h2>Google Business Profile Connected!</h2>
            <p>Your Google account has been authorized. Initial synchronization completed (${syncResult.totalPhotos || 0} photos found).</p>
            <p>Redirecting you back to the gallery...</p>
            <a href="${redirectTarget}" class="btn">Go to Gallery Now</a>
          </div>
        </body>
      </html>
    `);
  } catch (err) {
    console.error('[OAuth] Callback failed:', err.message);
    res.status(500).send(`
      <html>
        <body style="font-family: sans-serif; padding: 40px; text-align: center;">
          <h2>Connection Error</h2>
          <p style="color: red;">${err.message}</p>
          <a href="/gallery.html">Return to Gallery</a>
        </body>
      </html>
    `);
  }
});

// ============================================================================
// 3. STATIC SITE SERVING (Serve the Lucky Tours website)
// ============================================================================
app.use(express.static(path.resolve(__dirname, '..')));

// ============================================================================
// 4. AUTOMATIC SCHEDULER
// ============================================================================
function startScheduledSync() {
  console.log(`[Scheduler] Automatic sync scheduled every ${SYNC_INTERVAL_MINUTES} minutes (${SYNC_INTERVAL_MS}ms)`);

  setInterval(async () => {
    console.log('[Scheduler] Executing scheduled photo synchronization...');
    try {
      await mediaSync.synchronize('scheduled_timer');
      nextSyncTimestamp = Date.now() + SYNC_INTERVAL_MS;
    } catch (err) {
      console.error('[Scheduler] Scheduled sync encountered an error:', err.message);
    }
  }, SYNC_INTERVAL_MS);
}

// Start Server
app.listen(PORT, () => {
  console.log(`=================================================================`);
  console.log(`Lucky Tours & Travels Unawatuna - Google Sync Backend`);
  console.log(`=================================================================`);
  console.log(`Server running at:       http://localhost:${PORT}`);
  console.log(`Gallery URL:             http://localhost:${PORT}/gallery.html#images`);
  console.log(`Photos API:              http://localhost:${PORT}/api/photos`);
  console.log(`Sync Status API:         http://localhost:${PORT}/api/sync/status`);
  console.log(`Google OAuth URL:        http://localhost:${PORT}/api/auth/google`);
  console.log(`Sync Interval:           Every ${SYNC_INTERVAL_MINUTES} minutes`);
  console.log(`=================================================================`);

  // Start background periodic sync
  startScheduledSync();
});
