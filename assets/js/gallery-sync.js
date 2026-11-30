/**
 * Lucky Tours & Travels Unawatuna - Dynamic Gallery & Google Photos Controller
 * Integrates synchronized Google Business Profile photos with existing categories,
 * GLightbox lightbox, lazy loading, pagination, and admin sync controls.
 */

(function () {
  'use strict';

  // Configuration
  const API_ENDPOINTS = [
    '/api/photos',                     // If served from same origin (e.g. localhost:3000)
    'http://localhost:3000/api/photos', // If frontend is served on localhost:8000
    'data/google-photos.json'          // Direct static fallback (works on any static hosting / Firebase)
  ];

  const SYNC_API_BASE = (window.location.port === '3000' || window.location.port === '')
    ? ''
    : 'http://localhost:3000';

  const PAGE_SIZE = 9;
  let currentFilter = 'all';
  let visibleLimit = PAGE_SIZE;
  let allGalleryItems = [];
  let lightboxInstance = null;

  // Category labels map
  const CATEGORY_NAMES = {
    'all': 'All',
    'guest-memories': 'Guest Memories',
    'travel-experiences': 'Travel Experiences',
    'safari-moments': 'Safari Moments',
    'adventure-trips': 'Adventure Trips',
    'special-tours': 'Special Tours',
    'cultural-historical': 'Cultural & Historical'
  };

  /**
   * Fetch gallery data from best available source with fallback
   */
  async function fetchGalleryData() {
    for (const url of API_ENDPOINTS) {
      try {
        const res = await fetch(url, { cache: 'no-cache' });
        if (res.ok) {
          const data = await res.json();
          console.log(`[GallerySync] Loaded gallery data from: ${url}`);
          return data;
        }
      } catch (e) {
        // Continue to next endpoint fallback
      }
    }
    console.warn('[GallerySync] Could not reach API or JSON data; using existing DOM elements.');
    return null;
  }

  /**
   * Build HTML for a single gallery card
   */
  function createGalleryCardHtml(item) {
    const isGoogle = item.source === 'google_business_profile' || Boolean(item.googleUrl);
    const category = item.customCategory || item.category || 'all';
    const categoryLabel = CATEGORY_NAMES[category] || 'Travel Experience';
    
    const title = escapeHtml(item.title || item.description || 'Sri Lanka Travel Moment');
    const subtitle = escapeHtml(item.subtitle || (isGoogle ? 'Verified Google Business Photo' : 'Lucky Tours Excursion'));
    const imgSrc = item.thumbnailUrl || item.url || item.googleUrl;
    const fullImgSrc = item.fullUrl || item.googleUrl || item.url;
    const altText = escapeHtml(item.alt || item.description || title);

    const googleBadge = isGoogle
      ? `<span class="google-photo-badge position-absolute top-0 start-0 m-3 px-2 py-1 rounded-pill bg-white text-dark shadow-sm small fw-bold d-inline-flex align-items-center gap-1" style="z-index: 2; font-size: 0.75rem;">
           <i class="bi bi-google text-primary"></i> Google Photo
         </span>`
      : '';

    const attribution = isGoogle && item.attribution
      ? `<small class="text-white-50 d-block mt-1" style="font-size: 0.72rem;">Photo by: ${escapeHtml(item.attribution)}</small>`
      : '';

    return `
      <div class="col-lg-4 col-md-6 gallery-photo" data-category="${category}" data-id="${item.id}">
        <div class="gallery-item position-relative">
          ${googleBadge}
          <a href="${fullImgSrc}" class="glightbox" data-gallery="lucky-travelers-gallery" data-title="${title}" data-description="${subtitle}">
            <div class="gallery-img-container" style="height: 280px;">
              <img src="${imgSrc}" alt="${altText}" loading="lazy" decoding="async" width="700" height="280">
            </div>
            <div class="gallery-overlay">
              <div class="gallery-content">
                <span class="badge bg-warning text-dark mb-2 px-2 py-1 rounded-pill small">${categoryLabel}</span>
                <h5 class="text-white text-uppercase fw-bold mb-1">${title}</h5>
                <p class="text-white-50 mb-0 small">${subtitle}</p>
                ${attribution}
                <div class="mt-2 text-white small opacity-75">
                  <i class="bi bi-arrows-fullscreen me-1"></i> Click to Zoom
                </div>
              </div>
            </div>
          </a>
        </div>
      </div>
    `;
  }

  /**
   * Render the complete gallery grid
   */
  function renderGallery() {
    const grid = document.getElementById('galleryGrid');
    if (!grid) return;

    // Filter items based on active category
    const matchingItems = allGalleryItems.filter(item => {
      const cat = item.customCategory || item.category || 'all';
      if (currentFilter === 'all') return true;
      return cat === currentFilter;
    });

    if (matchingItems.length === 0) {
      grid.innerHTML = `
        <div class="col-12 text-center py-5">
          <div class="p-4 bg-light rounded-4">
            <i class="bi bi-camera text-muted fs-1 mb-2 d-block"></i>
            <h5 class="text-secondary">No photos in this category yet</h5>
            <p class="text-muted small mb-0">Photos synchronized from Google Business Profile will appear here when categorized.</p>
          </div>
        </div>
      `;
      updateLoadMoreButton(0, 0);
      return;
    }

    // Slice for visible pagination limit
    const visibleItems = matchingItems.slice(0, visibleLimit);
    grid.innerHTML = visibleItems.map(createGalleryCardHtml).join('');

    updateLoadMoreButton(visibleItems.length, matchingItems.length);
    refreshLightbox();
  }

  /**
   * Update or toggle Load More button
   */
  function updateLoadMoreButton(currentlyVisible, totalMatching) {
    let btn = document.getElementById('loadMoreBtn');
    if (!btn) return;

    if (currentlyVisible < totalMatching) {
      btn.style.display = 'inline-flex';
      btn.innerHTML = `<i class="bi bi-plus-circle me-2"></i>Load More Photos (${totalMatching - currentlyVisible} remaining)`;
    } else {
      btn.style.display = 'none';
    }
  }

  /**
   * Refresh GLightbox instances
   */
  function refreshLightbox() {
    if (typeof GLightbox !== 'undefined') {
      if (lightboxInstance) {
        lightboxInstance.destroy();
      }
      lightboxInstance = GLightbox({
        selector: '.glightbox',
        touchNavigation: true,
        loop: true,
        zoomable: true
      });
    }
  }

  /**
   * Update sync status indicator pill in header
   */
  function updateSyncStatusUI(data) {
    const textEl = document.getElementById('syncStatusText');
    const badgeEl = document.getElementById('syncStatusBadge');
    if (!textEl || !badgeEl) return;

    const count = (data?.googlePhotos || []).length;
    if (count > 0 && data.lastSyncTime) {
      const formattedDate = new Date(data.lastSyncTime).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
      textEl.innerHTML = `<strong>${count} Google Photos</strong> Synced (${formattedDate})`;
      badgeEl.className = 'badge rounded-pill bg-success-subtle text-success border border-success-subtle px-3 py-2 small d-inline-flex align-items-center gap-2';
    } else if (data?.status === 'pending_credentials') {
      textEl.innerHTML = `Google Business Sync: <strong>Setup Required</strong>`;
      badgeEl.className = 'badge rounded-pill bg-warning-subtle text-warning-emphasis border border-warning-subtle px-3 py-2 small d-inline-flex align-items-center gap-2';
    } else {
      textEl.innerHTML = `Google Business Profile Gallery`;
    }
  }

  /**
   * Initialize gallery and bind events
   */
  async function init() {
    const data = await fetchGalleryData();

    if (data) {
      const googlePhotos = data.googlePhotos || [];
      const placeholders = data.placeholders || [];

      // Combine Google Photos first (newest first), followed by existing placeholders
      allGalleryItems = [...googlePhotos, ...placeholders];
      updateSyncStatusUI(data);
      renderGallery();
    } else {
      // In case no JSON is found, turn existing DOM images into lightbox elements
      refreshLightbox();
    }

    // Category filter button listeners
    const filterButtons = document.querySelectorAll('.gallery-filter');
    filterButtons.forEach(btn => {
      btn.addEventListener('click', function () {
        filterButtons.forEach(b => {
          b.classList.remove('active');
          b.setAttribute('aria-pressed', 'false');
        });
        this.classList.add('active');
        this.setAttribute('aria-pressed', 'true');

        currentFilter = this.dataset.filter || 'all';
        visibleLimit = PAGE_SIZE; // Reset page limit when changing filter
        renderGallery();
      });
    });

    // Load More button listener
    const loadMoreBtn = document.getElementById('loadMoreBtn');
    if (loadMoreBtn) {
      loadMoreBtn.addEventListener('click', function () {
        visibleLimit += PAGE_SIZE;
        renderGallery();
      });
    }

    // Check URL parameters for admin notifications (e.g. ?sync=connected)
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('sync') === 'connected') {
      showToast('Google Business Profile successfully connected! Photos will sync automatically every 60 minutes.');
    }
  }

  /**
   * Toast notification helper
   */
  function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `alert alert-${type} shadow-lg position-fixed bottom-0 end-0 m-4 py-3 px-4 rounded-4`;
    toast.style.zIndex = '9999';
    toast.innerHTML = `<i class="bi bi-check-circle-fill me-2"></i>${escapeHtml(message)}`;
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.5s ease';
      setTimeout(() => toast.remove(), 500);
    }, 4500);
  }

  /**
   * Helper to escape HTML characters
   */
  function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ==========================================================================
  // ADMIN SYNC & CATEGORIZATION MODAL FUNCTIONS
  // ==========================================================================

  window.openGalleryAdminModal = async function () {
    let modal = document.getElementById('galleryAdminModal');
    if (!modal) {
      createAdminModalHtml();
      modal = document.getElementById('galleryAdminModal');
    }

    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    await refreshAdminModalState();
  };

  window.closeGalleryAdminModal = function () {
    const modal = document.getElementById('galleryAdminModal');
    if (modal) {
      modal.style.display = 'none';
      document.body.style.overflow = '';
    }
  };

  async function refreshAdminModalState() {
    const content = document.getElementById('adminModalContent');
    if (!content) return;

    content.innerHTML = `<div class="text-center py-4"><span class="spinner-border spinner-border-sm me-2"></span>Loading Google synchronization status...</div>`;

    try {
      const res = await fetch(`${SYNC_API_BASE}/api/sync/status`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const status = await res.json();
      renderAdminModalBody(status);
    } catch (err) {
      content.innerHTML = `
        <div class="alert alert-warning">
          <h6><i class="bi bi-exclamation-triangle-fill me-2"></i>Backend Server Offline</h6>
          <p class="small mb-2">The synchronization backend is not currently running on <code>http://localhost:3000</code>.</p>
          <p class="small mb-0">To start the sync server, run: <code>npm start</code> or <code>node server/index.js</code>.</p>
        </div>
        <div class="d-flex justify-content-end">
          <button type="button" class="btn btn-secondary rounded-pill px-4" onclick="closeGalleryAdminModal()">Close</button>
        </div>
      `;
    }
  }

  function renderAdminModalBody(status) {
    const content = document.getElementById('adminModalContent');
    const isConfigured = status.isConfigured;
    const hasToken = status.hasRefreshToken;

    let authSection = '';
    if (!isConfigured) {
      authSection = `
        <div class="p-3 bg-light rounded-3 mb-3 border">
          <h6 class="fw-bold mb-1"><i class="bi bi-key-fill text-warning me-2"></i>1. Google Cloud Credentials</h6>
          <p class="small text-muted mb-2">OAuth Client ID & Secret must be added to your <code>.env</code> file.</p>
          <a href="https://console.cloud.google.com/apis/credentials" target="_blank" class="btn btn-sm btn-outline-primary rounded-pill">Open Google Cloud Console</a>
        </div>
      `;
    } else if (!hasToken) {
      authSection = `
        <div class="p-3 bg-primary-subtle rounded-3 mb-3 border border-primary-subtle">
          <h6 class="fw-bold text-primary mb-1"><i class="bi bi-shield-lock-fill me-2"></i>2. Authorization Required</h6>
          <p class="small mb-2">Credentials configured. Click below to authorize Lucky Tours with Google Business Profile.</p>
          <a href="${SYNC_API_BASE}/api/auth/google" class="btn btn-sm btn-primary rounded-pill">
            <i class="bi bi-google me-1"></i> Connect Google Account
          </a>
        </div>
      `;
    } else {
      authSection = `
        <div class="p-3 bg-success-subtle rounded-3 mb-3 border border-success-subtle d-flex align-items-center justify-content-between">
          <div>
            <h6 class="fw-bold text-success mb-0"><i class="bi bi-check-circle-fill me-2"></i>Google Business Profile Connected</h6>
            <small class="text-success-emphasis">Automatic sync active every ${status.syncIntervalMinutes} minutes</small>
          </div>
          <button type="button" class="btn btn-sm btn-success rounded-pill" id="triggerSyncBtn" onclick="triggerManualSync()">
            <i class="bi bi-arrow-repeat me-1"></i> Sync Now
          </button>
        </div>
      `;
    }

    // Categorization list
    const googlePhotos = allGalleryItems.filter(p => p.source === 'google_business_profile' || p.googleUrl);
    let photosListHtml = '';

    if (googlePhotos.length === 0) {
      photosListHtml = `
        <p class="text-muted small text-center py-3">No Google Business Profile photos synced yet. Connect your account and click "Sync Now".</p>
      `;
    } else {
      photosListHtml = `
        <div class="mt-3">
          <h6 class="fw-bold mb-2">Categorize Google Photos (${googlePhotos.length})</h6>
          <div class="table-responsive" style="max-height: 250px; overflow-y: auto;">
            <table class="table table-sm align-middle mb-0">
              <thead>
                <tr class="small text-muted">
                  <th style="width: 60px;">Photo</th>
                  <th>Date</th>
                  <th>Category</th>
                </tr>
              </thead>
              <tbody>
                ${googlePhotos.map(p => `
                  <tr>
                    <td>
                      <img src="${p.thumbnailUrl || p.googleUrl}" width="50" height="40" class="rounded object-fit-cover" alt="thumb">
                    </td>
                    <td class="small text-muted">
                      ${p.createTime ? new Date(p.createTime).toLocaleDateString() : 'N/A'}
                    </td>
                    <td>
                      <select class="form-select form-select-sm" onchange="changePhotoCategory('${p.id}', this.value)">
                        <option value="all" ${(p.customCategory || p.category) === 'all' ? 'selected' : ''}>All (Uncategorized)</option>
                        <option value="guest-memories" ${(p.customCategory || p.category) === 'guest-memories' ? 'selected' : ''}>Guest Memories</option>
                        <option value="travel-experiences" ${(p.customCategory || p.category) === 'travel-experiences' ? 'selected' : ''}>Travel Experiences</option>
                        <option value="safari-moments" ${(p.customCategory || p.category) === 'safari-moments' ? 'selected' : ''}>Safari Moments</option>
                        <option value="adventure-trips" ${(p.customCategory || p.category) === 'adventure-trips' ? 'selected' : ''}>Adventure Trips</option>
                        <option value="special-tours" ${(p.customCategory || p.category) === 'special-tours' ? 'selected' : ''}>Special Tours</option>
                        <option value="cultural-historical" ${(p.customCategory || p.category) === 'cultural-historical' ? 'selected' : ''}>Cultural & Historical</option>
                      </select>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    content.innerHTML = `
      ${authSection}
      <div class="small text-muted mb-2">
        <strong>Last Synced:</strong> ${status.lastSyncTime ? new Date(status.lastSyncTime).toLocaleString() : 'Never'}<br>
        <strong>Total Photos:</strong> ${status.totalPhotos || 0}<br>
        <strong>Status:</strong> ${status.statusMessage || status.status}
      </div>
      ${photosListHtml}
      <div class="d-flex justify-content-between align-items-center mt-3 pt-3 border-top">
        <a href="https://share.google/VjjrMDfKJWBDMspp6" target="_blank" rel="noopener" class="small text-decoration-none">
          <i class="bi bi-box-arrow-up-right me-1"></i>View Profile on Google
        </a>
        <button type="button" class="btn btn-secondary rounded-pill px-4" onclick="closeGalleryAdminModal()">Close</button>
      </div>
    `;
  }

  window.triggerManualSync = async function () {
    const btn = document.getElementById('triggerSyncBtn');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner-border spinner-border-sm me-1"></span> Syncing...`;
    }

    try {
      const res = await fetch(`${SYNC_API_BASE}/api/sync`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        showToast(`Sync complete! ${data.totalPhotos} photos retrieved (${data.newlyAddedCount || 0} new).`);
        await init(); // Reload gallery
        await refreshAdminModalState();
      } else {
        alert('Sync error: ' + (data.message || data.error));
        await refreshAdminModalState();
      }
    } catch (err) {
      alert('Could not contact sync server: ' + err.message);
    }
  };

  window.changePhotoCategory = async function (photoId, newCategory) {
    try {
      const res = await fetch(`${SYNC_API_BASE}/api/photos/categorize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photoId, category: newCategory })
      });
      const data = await res.json();
      if (data.success) {
        // Update local item
        const item = allGalleryItems.find(p => p.id === photoId);
        if (item) {
          item.customCategory = newCategory;
          item.category = newCategory;
        }
        renderGallery();
        showToast('Photo category updated successfully.');
      } else {
        alert('Failed to update category: ' + data.error);
      }
    } catch (err) {
      alert('Server error: ' + err.message);
    }
  };

  function createAdminModalHtml() {
    const modalHtml = `
      <div id="galleryAdminModal" style="display: none; position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.6); z-index: 99999; align-items: center; justify-content: center; padding: 20px;">
        <div class="modal-card bg-white rounded-4 shadow-lg p-4 position-relative" style="max-width: 650px; width: 100%; max-height: 90vh; overflow-y: auto;">
          <div class="d-flex justify-content-between align-items-center mb-3 pb-2 border-bottom">
            <h5 class="fw-bold mb-0 text-primary d-flex align-items-center gap-2">
              <i class="bi bi-google text-primary"></i> Google Photo Sync &amp; Admin
            </h5>
            <button type="button" class="btn-close" onclick="closeGalleryAdminModal()"></button>
          </div>
          <div id="adminModalContent"></div>
        </div>
      </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHtml);
  }

  // Initialize when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
