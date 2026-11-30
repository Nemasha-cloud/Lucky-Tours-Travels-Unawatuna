/**
 * Lucky Tours & Travels Unawatuna
 * Google Business Profile OAuth 2.0 Authentication & Discovery Helper
 */

const fs = require('fs');
const path = require('path');

const OAUTH_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE_BUSINESS_MANAGE = 'https://www.googleapis.com/auth/business.manage';

class GoogleAuth {
  constructor(config = {}) {
    this.clientId = config.clientId || process.env.GOOGLE_CLIENT_ID;
    this.clientSecret = config.clientSecret || process.env.GOOGLE_CLIENT_SECRET;
    this.redirectUri = config.redirectUri || process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/api/auth/google/callback';
    this.refreshToken = config.refreshToken || process.env.GOOGLE_REFRESH_TOKEN;
    this.accessToken = null;
    this.tokenExpiry = null;
  }

  /**
   * Check if client credentials are configured
   */
  isConfigured() {
    return Boolean(this.clientId && this.clientSecret);
  }

  /**
   * Check if we have an active refresh token
   */
  hasRefreshToken() {
    return Boolean(this.refreshToken);
  }

  /**
   * Generate OAuth 2.0 Authorization URL
   */
  getAuthorizationUrl(state = 'lucky_tours_oauth') {
    if (!this.isConfigured()) {
      throw new Error('Google OAuth Client ID and Secret are not configured. Please configure .env first.');
    }

    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: SCOPE_BUSINESS_MANAGE,
      access_type: 'offline', // Mandatory for scheduled sync without user presence
      prompt: 'consent', // Mandatory to ensure refresh_token is returned
      include_granted_scopes: 'true',
      state: state
    });

    return `${OAUTH_AUTH_URL}?${params.toString()}`;
  }

  /**
   * Exchange authorization code for tokens
   */
  async exchangeCodeForTokens(code) {
    if (!code) throw new Error('Authorization code is required');

    const body = new URLSearchParams({
      code,
      client_id: this.clientId,
      client_secret: this.clientSecret,
      redirect_uri: this.redirectUri,
      grant_type: 'authorization_code'
    });

    const response = await fetch(OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    });

    const data = await response.json();
    if (!response.ok || data.error) {
      throw new Error(`OAuth token exchange failed: ${data.error_description || data.error || response.statusText}`);
    }

    this.accessToken = data.access_token;
    this.tokenExpiry = Date.now() + ((data.expires_in || 3600) - 60) * 1000;

    if (data.refresh_token) {
      this.refreshToken = data.refresh_token;
      this.persistRefreshToken(data.refresh_token);
    }

    return {
      accessToken: this.accessToken,
      refreshToken: this.refreshToken,
      expiresIn: data.expires_in
    };
  }

  /**
   * Get valid access token, refreshing if necessary
   */
  async getValidAccessToken() {
    if (this.accessToken && this.tokenExpiry && Date.now() < this.tokenExpiry) {
      return this.accessToken;
    }

    if (!this.refreshToken) {
      throw new Error('No refresh token available. User must authorize via OAuth first.');
    }

    const body = new URLSearchParams({
      client_id: this.clientId,
      client_secret: this.clientSecret,
      refresh_token: this.refreshToken,
      grant_type: 'refresh_token'
    });

    const response = await fetch(OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    });

    const data = await response.json();
    if (!response.ok || data.error) {
      throw new Error(`Failed to refresh Google access token: ${data.error_description || data.error}`);
    }

    this.accessToken = data.access_token;
    this.tokenExpiry = Date.now() + ((data.expires_in || 3600) - 60) * 1000;
    return this.accessToken;
  }

  /**
   * Discover Account ID and Location ID for Lucky Tours
   */
  async discoverBusinessLocation() {
    const token = await this.getValidAccessToken();

    // 1. Fetch Accounts
    const accountsRes = await fetch('https://mybusinessaccountmanagement.googleapis.com/v1/accounts', {
      headers: { Authorization: `Bearer ${token}` }
    });

    const accountsData = await accountsRes.json();
    if (!accountsRes.ok || !accountsData.accounts || accountsData.accounts.length === 0) {
      throw new Error(`Failed to find any Google Business accounts: ${JSON.stringify(accountsData)}`);
    }

    // Pick primary account or first available
    const account = accountsData.accounts[0];
    const accountId = account.name; // e.g. "accounts/1122334455"

    // 2. Fetch Locations under account
    const locationsRes = await fetch(
      `https://mybusinessbusinessinformation.googleapis.com/v1/${accountId}/locations?readMask=name,title,storefrontAddress`,
      {
        headers: { Authorization: `Bearer ${token}` }
      }
    );

    const locationsData = await locationsRes.json();
    if (!locationsRes.ok || !locationsData.locations || locationsData.locations.length === 0) {
      throw new Error(`Failed to find locations under account ${accountId}: ${JSON.stringify(locationsData)}`);
    }

    // Find location matching "Lucky Tours"
    const matched = locationsData.locations.find(l => 
      (l.title && l.title.toLowerCase().includes('lucky tours'))
    ) || locationsData.locations[0];

    const locationId = matched.name; // e.g. "locations/99887766"

    return {
      accountName: account.accountName || account.name,
      accountId: accountId,
      locationTitle: matched.title,
      locationId: locationId
    };
  }

  /**
   * Persist refresh token to .env or data file
   */
  persistRefreshToken(token) {
    try {
      const envPath = path.resolve(__dirname, '../.env');
      if (fs.existsSync(envPath)) {
        let envContent = fs.readFileSync(envPath, 'utf8');
        if (envContent.includes('GOOGLE_REFRESH_TOKEN=')) {
          envContent = envContent.replace(/GOOGLE_REFRESH_TOKEN=.*(\r?\n|$)/, `GOOGLE_REFRESH_TOKEN=${token}$1`);
        } else {
          envContent += `\nGOOGLE_REFRESH_TOKEN=${token}\n`;
        }
        fs.writeFileSync(envPath, envContent, 'utf8');
      }
    } catch (err) {
      console.warn('[GoogleAuth] Could not write to .env:', err.message);
    }
  }
}

module.exports = GoogleAuth;
