import { SpotifyApi, type PlaybackState } from "@spotify/web-api-ts-sdk";

// Spotify accepts plain HTTP only for a loopback IP literal, and this value must
// match the redirect URI registered in the Spotify dashboard exactly.
const REDIRECT_URI = "http://127.0.0.1:3000";

type AccessToken = {
  access_token: string;
  token_type: string;
  scope: string;
  expires_in: number;
};

/**
 * Retrieves an access token from the Spotify API.
 *
 * @param {string} clientID - Retrieved from Spotify for Developers dashboard.
 * @param {string} clientSecret - Retrieved from Spotify for Developers dashboard.
 * @param {string} refreshToken - The SPOTIFY_REFRESH_TOKEN value that `npx astro-spotify login` saves.
 * @returns {Promise<AccessToken>} - A promise that resolves to an object containing the access token.
 */
async function getAccessToken(
  clientID: string,
  clientSecret: string,
  refreshToken: string
): Promise<AccessToken> {
  const basic = Buffer.from(`${clientID}:${clientSecret}`).toString("base64");

  const response = await fetch(`https://accounts.spotify.com/api/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  });

  if (!response.ok) {
    const { error } = await response.json().catch(() => ({}));
    throw new Error(
      error === "invalid_grant"
        ? "The Spotify refresh token has expired or was revoked. Run \"npx astro-spotify login\", set the new values on your host, then build and deploy again."
        : `Spotify token request failed: ${response.status} ${error ?? ""}`.trim()
    );
  }

  return response.json();
}

/**
 * Retrieves a refresh token from Spotify API.
 *
 * @param clientID - Retrieved from Spotify for Developers dashboard.
 * @param clientSecret - Retrieved from Spotify for Developers dashboard.
 * @param code - The `code` query parameter that Spotify adds when it redirects to http://127.0.0.1:3000.
 * @returns A promise that resolves to the refresh token.
 */
export async function getRefreshToken(
  clientID: string,
  clientSecret: string,
  code: string
) {
  const basic = Buffer.from(`${clientID}:${clientSecret}`).toString("base64");

  return fetch(`https://accounts.spotify.com/api/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      redirect_uri: REDIRECT_URI,
      code,
    }),
  })
    .then((response) => {
      return response.json();
    })
    .then((data) => {
      if (data.error) {
        return data;
      }
      return {
        "Spotify refresh token (❕❗❕ SAVE IT TO YOUR .env file AS 'SPOTIFY_REFRESH_TOKEN' ❕❗❕":
          data.refresh_token,
      };
    });
}

/**
 * Retrieves the Spotify API instance with the provided access token and refresh token.
 *
 * @param {string} clientID - Retrieved from Spotify for Developers dashboard.
 * @param {string} clientSecret - Retrieved from Spotify for Developers dashboard.
 * @param {string} refreshToken - The SPOTIFY_REFRESH_TOKEN value that `npx astro-spotify login` saves.
 * @returns {Promise<SpotifyApi>} A promise that resolves to the Spotify API instance.
 */
async function getAPI(
  clientID: string,
  clientSecret: string,
  refreshToken: string
): Promise<SpotifyApi> {
  const accessToken = await getAccessToken(
    clientID,
    clientSecret,
    refreshToken
  );
  return SpotifyApi.withAccessToken(clientID, {
    ...accessToken,
    refresh_token: refreshToken,
  });
}

const TOKEN_LIFETIME_DAYS = 180;
const WARN_DAYS_BEFORE = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

let expiryWarned = false;

/**
 * Logs one warning per server process when the refresh token is close to its end,
 * or when the date is not valid.
 *
 * @param {string} authorizedAt - The date of the login, as YYYY-MM-DD.
 */
export function warnBeforeExpiry(authorizedAt?: string) {
  if (!authorizedAt || expiryWarned) return;
  const expires = Date.parse(authorizedAt) + TOKEN_LIFETIME_DAYS * DAY_MS;
  if (Number.isNaN(expires)) {
    expiryWarned = true;
    console.warn(
      `[astro-spotify] authorizedAt must be a date as YYYY-MM-DD, but it is "${authorizedAt}". The expiry warning is off.`
    );
    return;
  }
  if (expires - Date.now() < WARN_DAYS_BEFORE * DAY_MS) {
    expiryWarned = true;
    const date = new Date(expires).toISOString().slice(0, 10);
    console.warn(
      `[astro-spotify] The Spotify refresh token ends on ${date}. Run "npx astro-spotify login", set the new values on your host, then build and deploy again.`
    );
  }
}

type PartialPlaybackState = Omit<PlaybackState, "actions" | "context">;

/**
 * Retrieves the currently playing track from Spotify API.
 *
 * @param {string} clientID - Retrieved from Spotify for Developers dashboard.
 * @param {string} clientSecret - Retrieved from Spotify for Developers dashboard.
 * @param {string} refreshToken - The SPOTIFY_REFRESH_TOKEN value that `npx astro-spotify login` saves.
 * @returns {Promise<PartialPlaybackState|null>} - A promise that resolves to the currently playing track object, or null if no track is currently playing or Spotify cannot be reached. Errors are logged on the server.
 */
export async function getCurrentlyPlayed(
  clientID: string,
  clientSecret: string,
  refreshToken: string
): Promise<PartialPlaybackState | null> {
  try {
    const api = await getAPI(clientID, clientSecret, refreshToken);
    const currentlyPlayingResponse =
      await api.player.getCurrentlyPlayingTrack();
    const { actions, context, ...currentlyPlaying } =
      currentlyPlayingResponse ?? {};
    return Object.keys(currentlyPlaying).length ? currentlyPlaying : null;
  } catch (error) {
    console.error(
      "[astro-spotify]",
      error instanceof Error ? error.message : error
    );
    return null;
  }
}
