/**
 * Lucky Tours & Travels Unawatuna
 * Google Business Profile Media Synchronization Engine
 * 
 * Fetches all business-uploaded photos via official Google Business Profile Media API,
 * handles pagination, deduplication, deletion detection, chronological ordering,
 * and atomic cache updates.
 */

const fs = require('fs');
const path = require('path');

const DATA_FILE_PATH = path.resolve(__dirname, '../data/google-photos.json');
const GOOGLE_MYBUSINESS_API_BASE = 'https://mybusiness.googleapis.com/v4';

class GoogleMediaSync {
  constructor(authService) {
    this.auth = authService;
    this.isSyncing = false;
    this.lastSyncError = null;
    this.retryLimit = 3;
    this.retryDelayMs = 1500;
  }

  /**
   * Read the current local gallery cache
   */
  readCache() {
    try {
      if (!fs.existsSync(DATA_FILE_PATH)) {
        return {
          businessName: 'Lucky Tours & Travels Unawatuna',
          businessProfileUrl: 'https://share.google/VjjrMDfKJWBDMspp6',
          lastSyncTime: null,
          status: 'uninitialized',
          syncIntervalMinutes: 60,
          googlePhotos: [],
          placeholders: []
        };
      }
      const raw = fs.readFileSync(DATA_FILE_PATH, 'utf8');
      return JSON.parse(raw);
    } catch (err) {
      console.error('[GoogleMediaSync] Error reading cache file:', err.message);
      return { googlePhotos: [], placeholders: [] };
    }
  }

  /**
   * Write updated data atomically to prevent corrupt JSON reads
   */
  writeCache(data) {
    const tempPath = `${DATA_FILE_PATH}.tmp`;
    const dir = path.dirname(DATA_FILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tempPath, DATA_FILE_PATH);
  }

  /**
   * Sleep helper with jitter for retry backoff
   */
  async sleep(ms) {
    const jitter = Math.floor(Math.random() * 200);
    return new Promise(resolve => setTimeout(resolve, ms + jitter));
  }

  /**
   * Execute an HTTP fetch with retry logic
   */
  async fetchWithRetry(url, options, retries = this.retryLimit, delay = this.retryDelayMs) {
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        const res = await fetch(url, options);

        // If rate limited or server error, back off and retry
        if (res.status === 429 || (res.status >= 500 && res.status < 600)) {
          if (attempt === retries) return res;
          console.warn(`[GoogleMediaSync] Received HTTP ${res.status}. Retrying attempt ${attempt + 1}/${retries} in ${delay}ms...`);
          await this.sleep(delay);
          delay *= 2;
          continue;
        }

        return res;
      } catch (err) {
        if (attempt === retries) throw err;
        console.warn(`[GoogleMediaSync] Network error: ${err.message}. Retrying attempt ${attempt + 1}/${retries}...`);
        await this.sleep(delay);
        delay *= 2;
      }
    }
  }

  /**
   * Fetch all photos using pagination from Google Business Profile Media API
   * Endpoint: accounts/{accountId}/locations/{locationId}/media
   */
  async fetchAllPhotosFromGoogle(accountId, locationId, accessToken) {
    const allItems = [];
    let pageToken = null;
    let pageCount = 0;

    // Format location resource path properly: e.g. accounts/123/locations/456
    const cleanAccount = accountId.startsWith('accounts/') ? accountId : `accounts/${accountId}`;
    const cleanLocation = locationId.startsWith('locations/') ? locationId : `locations/${locationId}`;
    const mediaBasePath = `${cleanAccount}/${cleanLocation}/media`;

    console.log(`[GoogleMediaSync] Requesting Google Business Media from: ${mediaBasePath}`);

    do {
      pageCount++;
      const url = new URL(`${GOOGLE_MYBUSINESS_API_BASE}/${mediaBasePath}`);
      url.searchParams.set('pageSize', '100'); // Maximum allowed page size
      if (pageToken) {
        url.searchParams.set('pageToken', pageToken);
      }

      const res = await this.fetchWithRetry(url.toString(), {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json'
        }
      });

      const body = await res.json();

      if (!res.ok) {
        const errorMsg = body.error?.message || body.message || `HTTP ${res.status}`;
        throw new Error(`Google Business Media API error (${res.status}): ${errorMsg}`);
      }

      if (body.mediaItems && Array.isArray(body.mediaItems)) {
        // Filter to valid photos only (excluding non-photo media)
        const photos = body.mediaItems.filter(item => item.mediaFormat === 'PHOTO' || !item.mediaFormat);
        allItems.push(...photos);
      }

      pageToken = body.nextPageToken || null;
      console.log(`[GoogleMediaSync] Page ${pageCount} fetched: ${body.mediaItems?.length || 0} items. (Has next page: ${Boolean(pageToken)})`);
    } while (pageToken);

    return allItems;
  }

  /**
   * Main synchronization execution
   */
  async synchronize(trigger = 'scheduled') {
    if (this.isSyncing) {
      console.log('[GoogleMediaSync] Sync already in progress, skipping duplicate call.');
      return { status: 'in_progress', message: 'Synchronization currently in progress.' };
    }

    this.isSyncing = true;
    const startTime = Date.now();
    const cache = this.readCache();

    console.log(`[GoogleMediaSync] === Starting Synchronization (${trigger}) at ${new Date().toISOString()} ===`);

    try {
      // 1. Verify authorization
      if (!this.auth.hasRefreshToken()) {
        const msg = 'OAuth refresh token is missing. Please authenticate via the admin OAuth flow first.';
        cache.status = 'pending_credentials';
        cache.statusMessage = msg;
        this.writeCache(cache);
        this.isSyncing = false;
        return { success: false, status: 'pending_credentials', message: msg };
      }

      // 2. Get valid access token
      const accessToken = await this.auth.getValidAccessToken();

      // 3. Resolve Account and Location IDs if not configured
      let accountId = process.env.GOOGLE_BUSINESS_ACCOUNT_ID;
      let locationId = process.env.GOOGLE_BUSINESS_LOCATION_ID;

      if (!accountId || !locationId) {
        console.log('[GoogleMediaSync] Discovering Business Account and Location IDs...');
        const discovered = await this.auth.discoverBusinessLocation();
        accountId = discovered.accountId;
        locationId = discovered.locationId;
        console.log(`[GoogleMediaSync] Discovered: Account=${accountId}, Location=${locationId}`);
      }

      // 4. Retrieve all media items with pagination
      const rawMediaItems = await this.fetchAllPhotosFromGoogle(accountId, locationId, accessToken);
      console.log(`[GoogleMediaSync] Total remote photos retrieved from Google: ${rawMediaItems.length}`);

      // 5. Existing cached photos map (preserves custom user categories and metadata)
      const existingMap = new Map();
      (cache.googlePhotos || []).forEach(photo => {
        existingMap.set(photo.id, photo);
      });

      const updatedPhotos = [];
      const remoteIds = new Set();
      let newlyAddedCount = 0;

      // 6. Process retrieved media items
      for (const item of rawMediaItems) {
        const id = item.name; // Unique resource name, e.g. "accounts/.../locations/.../media/..."
        const mediaKey = id.split('/').pop();
        remoteIds.add(id);

        const existing = existingMap.get(id);

        // Derive optimal image URLs with Google's dynamic image service
        // Google googleUrl supports width/height sizing flags: e.g. =w700-h467-n-k-no
        const rawGoogleUrl = item.googleUrl || item.thumbnailUrl;
        const thumbnailUrl = rawGoogleUrl ? `${rawGoogleUrl}=w700-h467-n-k-no` : '';
        const fullUrl = rawGoogleUrl ? `${rawGoogleUrl}=s0` : rawGoogleUrl;

        if (!existing) {
          newlyAddedCount++;
          updatedPhotos.push({
            id: id,
            mediaKey: mediaKey,
            googleUrl: rawGoogleUrl,
            thumbnailUrl: thumbnailUrl,
            fullUrl: fullUrl,
            createTime: item.createTime || new Date().toISOString(),
            description: item.description || '',
            category: 'all', // Displayed under "All" by default per requirement
            customCategory: null, // Available for manual admin categorization
            attribution: item.attribution?.profileName || 'Lucky Tours & Travels Unawatuna',
            dimensions: item.dimensions || null,
            locationAssociation: item.locationAssociation?.category || 'ADDITIONAL',
            source: 'google_business_profile'
          });
        } else {
          // Update URLs and metadata while preserving admin's category assignments
          updatedPhotos.push({
            ...existing,
            googleUrl: rawGoogleUrl,
            thumbnailUrl: thumbnailUrl,
            fullUrl: fullUrl,
            dimensions: item.dimensions || existing.dimensions,
            locationAssociation: item.locationAssociation?.category || existing.locationAssociation
          });
        }
      }

      // 7. Detect deletions: photos that were previously in cache but removed from Google
      const deletedCount = (cache.googlePhotos || []).filter(p => !remoteIds.has(p.id)).length;

      // 8. Sort newest first (chronological descending order)
      updatedPhotos.sort((a, b) => new Date(b.createTime).getTime() - new Date(a.createTime).getTime());

      // 9. Update cache metadata
      cache.lastSyncTime = new Date().toISOString();
      cache.status = 'success';
      cache.statusMessage = `Successfully synchronized ${updatedPhotos.length} photos (${newlyAddedCount} new, ${deletedCount} deleted removed).`;
      cache.googlePhotos = updatedPhotos;
      cache.stats = {
        totalGooglePhotos: updatedPhotos.length,
        newlyAddedInLastSync: newlyAddedCount,
        deletedInLastSync: deletedCount,
        syncDurationMs: Date.now() - startTime
      };

      this.writeCache(cache);
      this.lastSyncError = null;

      console.log(`[GoogleMediaSync] === Synchronization Successful in ${Date.now() - startTime}ms ===`);
      console.log(`[GoogleMediaSync] Total Photos: ${updatedPhotos.length} | New: ${newlyAddedCount} | Removed: ${deletedCount}`);

      return {
        success: true,
        status: 'success',
        totalPhotos: updatedPhotos.length,
        newlyAddedCount,
        deletedCount,
        syncTime: cache.lastSyncTime
      };
    } catch (err) {
      console.error('[GoogleMediaSync] Synchronization failed:', err.message);
      this.lastSyncError = err.message;

      // Preserve existing cached photos on failure
      cache.status = 'error';
      cache.statusMessage = `Synchronization failed at ${new Date().toISOString()}: ${err.message}. Previous cache preserved.`;
      this.writeCache(cache);

      return {
        success: false,
        status: 'error',
        message: err.message,
        preservedPhotosCount: cache.googlePhotos?.length || 0
      };
    } finally {
      this.isSyncing = false;
    }
  }

  /**
   * Categorize a photo manually (for administrator)
   */
  categorizePhoto(photoId, newCategory) {
    const validCategories = [
      'all',
      'guest-memories',
      'travel-experiences',
      'safari-moments',
      'adventure-trips',
      'special-tours',
      'cultural-historical'
    ];

    if (!validCategories.includes(newCategory)) {
      throw new Error(`Invalid category "${newCategory}". Must be one of: ${validCategories.join(', ')}`);
    }

    const cache = this.readCache();
    const photo = (cache.googlePhotos || []).find(p => p.id === photoId || p.mediaKey === photoId);
    if (!photo) {
      throw new Error(`Photo with ID "${photoId}" not found in gallery cache.`);
    }

    photo.customCategory = newCategory;
    photo.category = newCategory;
    this.writeCache(cache);

    return photo;
  }
}

module.exports = GoogleMediaSync;
