import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import {
  getCurrentlyPlayed,
  getLastPlayed,
  getTopArtists,
  getTopTracks,
} from "../src/apiHandler.ts";

/** Answers the token request, then answers each player request with a copy of `player`. */
function stubSpotify(t: TestContext, player: Response) {
  const requests: { url: string; headers: Headers }[] = [];
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const fetch: typeof globalThis.fetch = async (url, options) => {
    requests.push({ url: String(url), headers: new Headers(options?.headers) });
    return String(url).includes("/api/token")
      ? Response.json({ access_token: "ACCESS", expires_in: 3600 })
      : player.clone();
  };
  t.mock.method(globalThis, "fetch", fetch);
  const errors = t.mock.method(console, "error", () => {});
  const count = (part: string) => requests.filter(({ url }) => url.includes(part)).length;
  return { requests, errors, count };
}

let logins = 0;

/** Every test needs its own login, because the cache belongs to one login. */
const newCredentials = () => ({
  clientID: "id",
  clientSecret: "secret",
  refreshToken: `refresh-${logins++}`,
});

function newLogin() {
  const credentials = newCredentials();
  return () => getCurrentlyPlayed(credentials);
}

const SONG = { currently_playing_type: "track", item: { name: "Song" } };

test("returns the current track", async (t) => {
  const { requests } = stubSpotify(t, Response.json(SONG));

  const playing = await newLogin()();

  assert.equal(playing?.item?.name, "Song");
  assert.equal(playing?.currently_playing_type, "track");
  assert.equal(
    requests[1].url,
    "https://api.spotify.com/v1/me/player/currently-playing"
  );
  assert.equal(requests[1].headers.get("Authorization"), "Bearer ACCESS");
});

test("returns null without an error when nothing is playing", async (t) => {
  const { errors } = stubSpotify(t, new Response(null, { status: 204 }));
  assert.equal(await newLogin()(), null);
  assert.equal(errors.mock.callCount(), 0);
});

test("logs Spotify's status and message when the player request fails", async (t) => {
  const { errors } = stubSpotify(
    t,
    new Response("Premium required", { status: 403 })
  );
  assert.equal(await newLogin()(), null);
  assert.deepEqual(errors.mock.calls[0].arguments, [
    "[astro-spotify]",
    "Spotify answered 403: Premium required",
  ]);
});

test("reuses the track for 10 seconds", async (t) => {
  const { count } = stubSpotify(t, Response.json(SONG));
  const play = newLogin();
  await play();
  t.mock.timers.tick(9_000);
  assert.equal((await play())?.item?.name, "Song");
  assert.equal(count("currently-playing"), 1);

  t.mock.timers.tick(1_001);
  await play();
  assert.equal(count("currently-playing"), 2);
});

test("sends one request for visitors who arrive at the same time", async (t) => {
  const { requests } = stubSpotify(t, Response.json(SONG));
  const play = newLogin();
  await Promise.all([play(), play(), play()]);
  assert.equal(requests.length, 2);
});

test("reuses the access token until one minute before its end", async (t) => {
  const { count } = stubSpotify(t, Response.json(SONG));
  const play = newLogin();
  await play();
  t.mock.timers.tick(3_539_000);
  await play();
  assert.equal(count("/api/token"), 1);

  t.mock.timers.tick(11_000);
  await play();
  assert.equal(count("/api/token"), 2);
});

test("keeps the tracks of two logins apart", async (t) => {
  const { count } = stubSpotify(t, Response.json(SONG));
  await newLogin()();
  await newLogin()();
  assert.equal(count("currently-playing"), 2);
});

test("asks for a new access token after Spotify rejects the old one", async (t) => {
  const { count } = stubSpotify(t, new Response("expired", { status: 401 }));
  const play = newLogin();
  await play();
  t.mock.timers.tick(10_001);
  await play();
  assert.equal(count("/api/token"), 2);
});

test("waits as long as Retry-After says after a 429 response", async (t) => {
  const { count, errors } = stubSpotify(
    t,
    new Response("Too many requests", {
      status: 429,
      headers: { "Retry-After": "120" },
    })
  );
  const play = newLogin();
  await play();
  t.mock.timers.tick(119_000);
  assert.equal(await play(), null);
  assert.equal(count("currently-playing"), 1);
  assert.equal(errors.mock.callCount(), 1);

  t.mock.timers.tick(1_001);
  await play();
  assert.equal(count("currently-playing"), 2);
});

test("returns the last finished track, and reuses it for 1 minute", async (t) => {
  const { requests, count } = stubSpotify(
    t,
    Response.json({ items: [{ track: { name: "Finished" } }] })
  );
  const credentials = newCredentials();
  assert.equal((await getLastPlayed(credentials))?.name, "Finished");
  assert.equal(
    requests[1].url,
    "https://api.spotify.com/v1/me/player/recently-played?limit=1"
  );
  t.mock.timers.tick(59_000);
  await getLastPlayed(credentials);
  assert.equal(count("recently-played"), 1);
});

test("returns null when the listening history is empty", async (t) => {
  stubSpotify(t, Response.json({ items: [] }));
  assert.equal(await getLastPlayed(newCredentials()), null);
});

test("returns the top tracks and artists, and reuses them for 1 hour", async (t) => {
  const { requests, count } = stubSpotify(
    t,
    Response.json({ items: [{ name: "First" }, { name: "Second" }] })
  );
  const credentials = newCredentials();
  const tracks = await getTopTracks(credentials, "short_term", 2);
  const artists = await getTopArtists(credentials, "long_term", 3);
  assert.deepEqual(tracks, [{ name: "First" }, { name: "Second" }]);
  assert.equal(artists.length, 2);
  assert.deepEqual(
    requests.map(({ url }) => url).filter((url) => url.includes("/me/top/")),
    [
      "https://api.spotify.com/v1/me/top/tracks?time_range=short_term&limit=2",
      "https://api.spotify.com/v1/me/top/artists?time_range=long_term&limit=3",
    ]
  );
  t.mock.timers.tick(3_599_000);
  await getTopTracks(credentials, "short_term", 2);
  assert.equal(count("/me/top/tracks"), 1);
});

test("returns an empty top list when Spotify fails", async (t) => {
  stubSpotify(t, new Response("down", { status: 500 }));
  assert.deepEqual(await getTopTracks(newCredentials(), "short_term", 5), []);
});

test("asks again after 10 seconds when a top list failed", async (t) => {
  const { count } = stubSpotify(t, new Response("down", { status: 500 }));
  const credentials = newCredentials();
  await getTopTracks(credentials, "short_term", 5);
  t.mock.timers.tick(10_001);
  await getTopTracks(credentials, "short_term", 5);
  assert.equal(count("/me/top/tracks"), 2);
});

test("shares one token request between components of one page", async (t) => {
  const { count } = stubSpotify(t, Response.json({ items: [] }));
  const credentials = newCredentials();
  await Promise.all([
    getLastPlayed(credentials),
    getTopTracks(credentials, "short_term", 5),
    getTopArtists(credentials, "short_term", 5),
  ]);
  assert.equal(count("/api/token"), 1);
});

test("tells the owner to log in again when a permission is missing", async (t) => {
  const { errors } = stubSpotify(
    t,
    Response.json(
      { error: { status: 403, message: "Insufficient client scope" } },
      { status: 403 }
    )
  );
  await getLastPlayed(newCredentials());
  assert.match(
    errors.mock.calls[0].arguments[1],
    /permission.*npx astro-spotify login/
  );
});
