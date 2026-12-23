# Astro Spotify API Components

This package contains components interacting with the Spotify API.

## Installation

```bash
npm install astro-spotify
pnpm add astro-spotify
yarn add astro-spotify
```

## Setup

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

With the `authorizedAt` prop, the component logs a warning on the server 14 days before that date. After that date, the component shows its "silent" state and logs an error.

## Usage

### Currently Playing

> ⚠️ This component requires the `user-read-currently-playing` scope.

The component allows you to display the currently playing song.

```TypeScript
import { CurrentlyPlaying } from "astro-spotify";

<CurrentlyPlaying
  clientID={import.meta.env.SPOTIFY_CLIENT_ID}
  clientSecret={import.meta.env.SPOTIFY_CLIENT_SECRET}
  refreshToken={import.meta.env.SPOTIFY_REFRESH_TOKEN}
  authorizedAt={import.meta.env.SPOTIFY_AUTHORIZED_AT}
/>
```

## FAQ

### On my deployed website, the Spotify component is "frozen" and not updating on page refresh. Why?

Your website was probably rendered using SSG (Static Site Generation). This means that it was rendered once at build time and shows the state at that time.

To fix this, render the page on demand. Add an [adapter](https://docs.astro.build/en/guides/on-demand-rendering/) for your host, then add `export const prerender = false` to the page with the component. On Astro 4, this also needs `output: "hybrid"` in the Astro config. To render the entire website on demand, set `output: "server"`.

You can read more about it in [Astro Docs](https://docs.astro.build/en/guides/on-demand-rendering/).
