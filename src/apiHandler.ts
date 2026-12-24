// Spotify accepts plain HTTP only for a loopback IP literal, and this value must
// match the redirect URI registered in the Spotify dashboard exactly.
const REDIRECT_URI = "http://127.0.0.1:3000";

export type Credentials = {
  clientID: string;
  clientSecret: string;
  refreshToken: string;
};

/** About 4 weeks, 6 months and 1 year. */
export type TimeRange = "short_term" | "medium_term" | "long_term";

export type Track = {
  name: string;
  external_urls: { spotify?: string };
  album: { name: string; images: { url: string }[] };
  artists: { name: string }[];
};

type Artist = {
  name: string;
  external_urls: { spotify?: string };
  images: { url: string }[];
};

type CurrentlyPlaying = {
  is_playing: boolean;
  currently_playing_type: string;
  item: Track | null;
};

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
        : `Spotify token request failed: ${response.status} ${error ?? ""}`.trim(),
      { cause: response }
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

const SECOND_MS = 1000;
const ERROR_TTL_MS = 10 * SECOND_MS;
const TOKEN_MARGIN_MS = 60 * SECOND_MS;

type Cached<T> = { value: Promise<T>; expires: number };

// Both maps live as long as the server process. The keys start with the refresh token.
const accessTokens = new Map<string, Cached<string>>();
const responses = new Map<string, Cached<unknown>>();

/** Shares one token request between all components, and reuses the token until it expires. */
function getCachedToken({
  clientID,
  clientSecret,
  refreshToken,
}: Credentials): Promise<string> {
  const cached = accessTokens.get(refreshToken);
  if (cached && cached.expires > Date.now()) return cached.value;

  const entry: Cached<string> = {
    expires: Date.now() + ERROR_TTL_MS,
    value: getAccessToken(clientID, clientSecret, refreshToken).then(
      ({ access_token, expires_in }) => {
        entry.expires = Date.now() + expires_in * SECOND_MS - TOKEN_MARGIN_MS;
        return access_token;
      }
    ),
  };
  accessTokens.set(refreshToken, entry);
  return entry.value;
}

async function request<T>(
  credentials: Credentials,
  path: string
): Promise<T | null> {
  const token = await getCachedToken(credentials);
  const response = await fetch(`https://api.spotify.com/v1/me/${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    if (response.status === 401) accessTokens.delete(credentials.refreshToken);
    const body = await response.text();
    throw new Error(
      response.status === 403 && body.includes("client scope")
        ? `The Spotify login has no permission for "${path}". Run "npx astro-spotify login", set the new values on your host, then build and deploy again.`
        : `Spotify answered ${response.status}: ${body.slice(0, 200)}`,
      { cause: response }
    );
  }
  return response.status === 204 ? null : await response.json();
}

/**
 * Reads a path of the current user and reuses the answer for `ttl` milliseconds.
 * An error is logged on the server and gives null. The next request then waits
 * 10 seconds, or the time in `Retry-After` when Spotify limits the requests.
 */
function getCached<T>(
  credentials: Credentials,
  path: string,
  ttl: number
): Promise<T | null> {
  const key = `${credentials.refreshToken} ${path}`;
  const cached = responses.get(key) as Cached<T | null> | undefined;
  if (cached && cached.expires > Date.now()) return cached.value;

  const entry: Cached<T | null> = {
    expires: Date.now() + ttl,
    value: request<T>(credentials, path).catch((error) => {
      console.error(
        "[astro-spotify]",
        error instanceof Error ? error.message : error
      );
      const retryAfter = Number(
        error?.cause instanceof Response &&
          error.cause.headers.get("Retry-After")
      );
      entry.expires =
        Date.now() + Math.max(ERROR_TTL_MS, (retryAfter || 0) * SECOND_MS);
      return null;
    }),
  };
  responses.set(key, entry);
  return entry.value;
}

/** Returns the state of the player, or null when no player is active. */
export function getCurrentlyPlayed(credentials: Credentials) {
  return getCached<CurrentlyPlaying>(
    credentials,
    "player/currently-playing",
    10 * SECOND_MS
  );
}

/** Returns the last track in the listening history of Spotify. */
export async function getLastPlayed(
  credentials: Credentials
): Promise<Track | null> {
  const history = await getCached<{ items: { track: Track }[] }>(
    credentials,
    "player/recently-played?limit=1",
    60 * SECOND_MS
  );
  return history?.items[0]?.track ?? null;
}

async function getTop<T>(
  credentials: Credentials,
  type: "tracks" | "artists",
  timeRange: TimeRange,
  limit: number
): Promise<T[]> {
  const top = await getCached<{ items: T[] }>(
    credentials,
    `top/${type}?time_range=${timeRange}&limit=${limit}`,
    60 * 60 * SECOND_MS
  );
  return top?.items ?? [];
}

export function getTopTracks(
  credentials: Credentials,
  timeRange: TimeRange,
  limit: number
) {
  return getTop<Track>(credentials, "tracks", timeRange, limit);
}

export function getTopArtists(
  credentials: Credentials,
  timeRange: TimeRange,
  limit: number
) {
  return getTop<Artist>(credentials, "artists", timeRange, limit);
}
