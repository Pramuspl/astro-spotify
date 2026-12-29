import assert from "node:assert/strict";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { after, type TestContext, test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { build } from "astro";

const REPO = fileURLToPath(new URL("..", import.meta.url));
// Inside node_modules, so that the page can resolve astro and git ignores it.
const ROOT = path.join(REPO, "node_modules", ".component-test");

const track = (name: string, id: number) => ({
  name,
  external_urls: { spotify: `https://open.spotify.com/track/${id}` },
  album: { name: "Album", images: [{ url: "https://i.scdn.co/image/1" }] },
  artists: [{ name: "One" }, { name: "Two" }],
});

const artist = (name: string, id: number) => ({
  name,
  external_urls: { spotify: `https://open.spotify.com/artist/${id}` },
  images: [{ url: `https://i.scdn.co/image/${id}` }],
});

const player = (item: ReturnType<typeof track>, is_playing = true) => ({
  is_playing,
  currently_playing_type: "track",
  item,
});

const history = (item: ReturnType<typeof track>) => ({ items: [{ track: item }] });

after(() => rmSync(ROOT, { recursive: true, force: true }));

let builds = 0;

/** Builds a page with one component and returns its HTML. `answers` maps a part of the URL to the JSON of Spotify. */
async function render(
  t: TestContext,
  answers: Record<string, unknown>,
  name = "CurrentlyPlaying",
  props = ""
) {
  const fetch: typeof globalThis.fetch = async (url) => {
    if (String(url).includes("/api/token")) {
      return Response.json({ access_token: "a", expires_in: 3600 });
    }
    const key = Object.keys(answers).find((part) => String(url).includes(part));
    return key
      ? Response.json(answers[key])
      : new Response(null, { status: 204 });
  };
  t.mock.method(globalThis, "fetch", fetch);
  rmSync(ROOT, { recursive: true, force: true });
  mkdirSync(path.join(ROOT, "src/pages"), { recursive: true });
  cpSync(path.join(REPO, "src"), path.join(ROOT, "src/lib"), {
    recursive: true,
  });
  writeFileSync(
    path.join(ROOT, "src/pages/index.astro"),
    `---
import Component from "../lib/${name}.astro";
---
<Component clientID="id" clientSecret="secret" refreshToken="refresh-${builds++}" ${props} />`
  );
  await build({ root: ROOT, configFile: false, logLevel: "error" });
  return readFileSync(path.join(ROOT, "dist/index.html"), "utf8");
}

const ICON = /<svg[^>]*aria-label="Spotify"/g;
const EQUALIZER = /class="eq-bar/;

test("shows the current track with the heading, the Spotify icon and a link", async (t) => {
  const html = await render(t, {
    "currently-playing": player(track("Song", 1)),
    "recently-played": history(track("Finished", 2)),
  });
  assert.match(
    html,
    /aria-label="Spotify"[\s\S]*Currently playing[\s\S]*Song[\s\S]*One, Two/
  );
  assert.equal(html.match(ICON)?.length, 1);
  assert.match(
    html,
    /<a[^>]*href="https:\/\/open\.spotify\.com\/track\/1"[^>]*title="OPEN SPOTIFY"/
  );
  assert.match(html, EQUALIZER);
  assert.doesNotMatch(html, /Finished/);
});

test("shows the last finished track when nothing is playing", async (t) => {
  const html = await render(t, {
    "recently-played": history(track("Finished", 2)),
  });
  assert.match(html, /aria-label="Spotify"[\s\S]*Last played[\s\S]*Finished/);
  assert.doesNotMatch(html, /Currently playing/);
  assert.doesNotMatch(html, EQUALIZER);
});

test("shows the last finished track when the player is paused", async (t) => {
  const html = await render(t, {
    "currently-playing": player(track("Paused", 1), false),
    "recently-played": history(track("Finished", 2)),
  });
  assert.match(html, /Last played[\s\S]*Finished/);
  assert.doesNotMatch(html, /Paused/);
});

test("shows the silent state without the Spotify icon when there is no track at all", async (t) => {
  const html = await render(t, {});
  assert.match(html, /Currently playing[\s\S]*silent/);
  assert.doesNotMatch(html, ICON);
});

test("shows no image when Spotify sends no artwork", async (t) => {
  const song = { ...track("Song", 1), album: { name: "Album", images: [] } };
  const html = await render(t, { "currently-playing": player(song) });
  assert.match(html, /Song/);
  assert.doesNotMatch(html, /<img/);
});

test("lists the top tracks in order, with one Spotify icon", async (t) => {
  const html = await render(
    t,
    { "top/tracks": { items: [track("First", 1), track("Second", 2)] } },
    "TopTracks"
  );
  assert.match(html, /Top tracks[\s\S]*<ol[\s\S]*First[\s\S]*Second/);
  assert.equal(html.match(ICON)?.length, 1);
  assert.equal(html.match(/title="OPEN SPOTIFY"/g)?.length, 2);
});

test("lists the top artists with a link to each artist", async (t) => {
  const html = await render(
    t,
    { "top/artists": { items: [artist("Band", 7)] } },
    "TopArtists"
  );
  assert.match(html, /Top artists[\s\S]*<ol[\s\S]*Band/);
  assert.match(html, /href="https:\/\/open\.spotify\.com\/artist\/7"/);
});

test("sends the time range and the limit to Spotify", async (t) => {
  const html = await render(
    t,
    {
      "time_range=long_term&limit=3": { items: [track("Chosen", 1)] },
      "time_range=medium_term&limit=5": { items: [track("Default", 1)] },
    },
    "TopTracks",
    'timeRange="long_term" limit={3}'
  );
  assert.match(html, /Chosen/);
});

test("shows nothing when a top list is empty", async (t) => {
  const html = await render(t, { "top/tracks": { items: [] } }, "TopTracks");
  assert.doesNotMatch(html, /Top tracks/);
  assert.doesNotMatch(html, ICON);
});

// A server island runs the script again after client-side navigation.
test("the scroll script can run twice on one page", async (t) => {
  const html = await render(t, { "currently-playing": player(track("S", 1)) });
  const assets = path.join(ROOT, "dist/_astro");
  const files = existsSync(assets) ? readdirSync(assets) : [];
  const script = [
    ...[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]),
    ...files.map((file) => readFileSync(path.join(assets, file), "utf8")),
  ].find((code) => code.includes("customElements"));

  const names = new Map<string, unknown>();
  const customElements = {
    get: (name: string) => names.get(name),
    define(name: string, element: unknown) {
      if (names.has(name)) throw new Error(`${name} is already defined`);
      names.set(name, element);
    },
  };
  const page = vm.createContext({ customElements, HTMLElement: class {} });
  vm.runInContext(`{${script}}`, page);
  vm.runInContext(`{${script}}`, page);
  assert.deepEqual([...names.keys()], ["now-playing-text"]);
});
