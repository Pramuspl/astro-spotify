# astro-spotify

[![npm version](https://img.shields.io/npm/v/astro-spotify)](https://www.npmjs.com/package/astro-spotify)
[![npm downloads per month](https://img.shields.io/npm/dm/astro-spotify)](https://www.npmjs.com/package/astro-spotify)
[![Works with these Astro versions](https://img.shields.io/badge/dynamic/regex?url=https%3A%2F%2Fraw.githubusercontent.com%2FPramuspl%2Fastro-spotify%2FHEAD%2Fpackage.json&search=%22astro%22%3A%20%22%5C%5E%28%5Cd%2B%29%5B%5E%22%5D%2A%5C%7C%5C%7C%20%5C%5E%28%5Cd%2B%29%5B%5E%22%5D%2A%22&replace=%241%20%E2%80%93%20%242&label=astro&color=bc52ee)](https://astro.build)
[![Type definitions](https://img.shields.io/npm/types/astro-spotify)](https://www.npmjs.com/package/astro-spotify)
[![License](https://img.shields.io/npm/l/astro-spotify)](https://github.com/Pramuspl/astro-spotify/blob/HEAD/LICENSE)

Components for Spotify, made for Astro. They show your current track, your top tracks and your top artists.

This package is not made or endorsed by Spotify.

## Showcase

<table>
  <tr>
    <th><code>&lt;CurrentlyPlaying /&gt;</code></th>
    <th><code>&lt;CurrentlyPlaying /&gt;</code> when paused</th>
  </tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Pramuspl/astro-spotify/HEAD/docs/showcase/playing-dark.webp">
        <img src="docs/showcase/playing-light.webp" width="380" alt="The current track with its cover, a scrolling title, the artist and a moving equalizer">
      </picture>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Pramuspl/astro-spotify/HEAD/docs/showcase/paused-dark.png">
        <img src="docs/showcase/paused-light.png" width="380" alt="The last played track with its cover, title and artist">
      </picture>
    </td>
  </tr>
  <tr>
    <th><code>&lt;TopTracks /&gt;</code></th>
    <th><code>&lt;TopArtists /&gt;</code></th>
  </tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Pramuspl/astro-spotify/HEAD/docs/showcase/tracks-dark.png">
        <img src="docs/showcase/tracks-light.png" width="380" alt="A list of five top tracks, each with its cover, title and artist">
      </picture>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Pramuspl/astro-spotify/HEAD/docs/showcase/artists-dark.png">
        <img src="docs/showcase/artists-light.png" width="380" alt="A list of five top artists, each with a picture and a name">
      </picture>
    </td>
  </tr>
</table>

Your page sets the font, the text colour and the link style.

## Installation

```bash
npm install astro-spotify
pnpm add astro-spotify
yarn add astro-spotify
```

## Setup

The Spotify account that owns the app needs an active Premium subscription.

1. Create an app in the [Spotify dashboard](https://developer.spotify.com/dashboard). Select `Web API` and add the redirect URI `http://127.0.0.1:3000`. Spotify does not accept `localhost`.
2. In your Astro project, run:

   ```bash
   npx astro-spotify login
   ```

3. Enter the `Client ID` and `Client secret` of your app. Then approve access in the browser.

The command needs Node 20.12 or newer. It saves these values to your `.env` file, or to `.env.local` if your Spotify values are already there:

```
SPOTIFY_CLIENT_ID=
SPOTIFY_CLIENT_SECRET=
SPOTIFY_REFRESH_TOKEN=
SPOTIFY_AUTHORIZED_AT=
```

Keep this file out of git. If your site is deployed, set the same values on your host, then build and deploy again.

If port 3000 is in use, pass another one, such as `--port 3001`. Register that redirect URI in the dashboard too.

### Sign in again every 6 months

A Spotify refresh token expires [6 months after you authorize the app](https://developer.spotify.com/documentation/web-api/tutorials/refreshing-tokens). Run `npx astro-spotify login` again. Update `SPOTIFY_REFRESH_TOKEN` and `SPOTIFY_AUTHORIZED_AT` on your host, then build and deploy again.

With the `authorizedAt` prop, each component logs a warning on the server 14 days before that date. After that date, `<CurrentlyPlaying />` shows its "silent" state, the top lists show nothing, and the server logs an error.

### Sign in again after an update from 0.2.0 or older

"Last played" and the top lists need permissions that an older login does not have. Run `npx astro-spotify login` again and update the values on your host. Until then, only the current track works, and the server logs an error.

## Usage

Every component takes the same login props. Each one shows its own heading with the Spotify icon in front of it, so your page needs no heading of its own.

```astro
---
import { CurrentlyPlaying, TopArtists, TopTracks } from "astro-spotify";

const login = {
  clientID: import.meta.env.SPOTIFY_CLIENT_ID,
  clientSecret: import.meta.env.SPOTIFY_CLIENT_SECRET,
  refreshToken: import.meta.env.SPOTIFY_REFRESH_TOKEN,
  authorizedAt: import.meta.env.SPOTIFY_AUTHORIZED_AT,
};
---

<CurrentlyPlaying {...login} />
<TopTracks {...login} />
<TopArtists {...login} timeRange="long_term" limit={10} />
```

### `<CurrentlyPlaying />`

Shows the song that is playing now. When the player is paused or silent, it shows the last track in your Spotify history with the heading "Last played". Without any track, it shows a "silent" state.

### `<TopTracks />` and `<TopArtists />`

Show the songs or artists that you play most, in Spotify's own order. An empty list shows nothing.

| Prop | Values | Default |
| --- | --- | --- |
| `timeRange` | `"short_term"` (about 4 weeks), `"medium_term"` (about 6 months), `"long_term"` (about 1 year) | `"medium_term"` |
| `limit` | 1 to 50 | 5 |

### Load the component after the page

Without extra setup, the rest of your page waits for Spotify. In Astro 5 or newer, a [server island](https://docs.astro.build/en/guides/server-islands/) removes this wait. The page loads first, and the component follows. This also gives a static page a fresh track on every visit. You need an [adapter](https://docs.astro.build/en/guides/on-demand-rendering/) for your host.

1. Put the component in a file of your own, so that your login values do not become part of the page:

   ```astro
   ---
   // src/components/NowPlaying.astro
   import { CurrentlyPlaying } from "astro-spotify";
   ---

   <CurrentlyPlaying
     clientID={import.meta.env.SPOTIFY_CLIENT_ID}
     clientSecret={import.meta.env.SPOTIFY_CLIENT_SECRET}
     refreshToken={import.meta.env.SPOTIFY_REFRESH_TOKEN}
     authorizedAt={import.meta.env.SPOTIFY_AUTHORIZED_AT}
   />
   ```

2. Use it with `server:defer`. The fallback is optional, and shows until the component is ready:

   ```astro
   ---
   import NowPlaying from "../components/NowPlaying.astro";
   ---

   <NowPlaying server:defer>
     <p slot="fallback">Loading…</p>
   </NowPlaying>
   ```

Visitors without JavaScript see only the fallback.

### Long titles

Long titles scroll. They wrap if scripts are off or if the visitor prefers reduced motion.

### Cache

The server keeps answers for a short time, so that many visitors cause few requests to Spotify: 10 seconds for the current track, 1 minute for the last track and 1 hour for the top lists. If Spotify limits the requests, the components wait for as long as Spotify asks.

## Spotify's rules for your site

You own the Spotify app, so you must follow the [Developer Terms](https://developer.spotify.com/terms), the [Developer Policy](https://developer.spotify.com/policy) and the [Design Guidelines](https://developer.spotify.com/documentation/design). This list is a summary and not legal advice:

- **Attribution:** Keep the Spotify icon and the link to Spotify visible. The icon is black or white, based on the text colour around it. Make sure that it is easy to see on your background.
- **Artwork:** Do not crop, blur, animate or cover the images from Spotify.
- **Storage:** Spotify allows only temporary caching. A page that is built once keeps old track data, so [load the track on each visit](#on-my-deployed-website-the-spotify-component-is-frozen-and-not-updating-on-page-refresh-why).
- **Statistics:** Do not make your own listening statistics from Spotify data, such as play counts.
- **Other services:** Do not mix Spotify content with content from another music service.
- **Use:** Personal access is for non-commercial projects.
- **Security:** Keep the client secret and the refresh token on the server. Spotify requires multi-factor authentication on your developer account.

## FAQ

### On my deployed website, the Spotify component is "frozen" and not updating on page refresh. Why?

Your website was probably rendered using SSG (Static Site Generation). This means that it was rendered once at build time and shows the state at that time.

To keep the page static, [load the component after the page](#load-the-component-after-the-page). You can also render the whole page on demand. Add an [adapter](https://docs.astro.build/en/guides/on-demand-rendering/) for your host, then add `export const prerender = false` to the page with the component. On Astro 4, this also needs `output: "hybrid"` in the Astro config. To render the entire website on demand, set `output: "server"`.

You can read more about it in [Astro Docs](https://docs.astro.build/en/guides/on-demand-rendering/).
