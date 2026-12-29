# astro-spotify

## 0.3.2

### Patch Changes

- b801582: Add the MIT license file to the package, and a license badge to the README

## 0.3.1

### Patch Changes

- 69d1015: README: add a showcase with images of every component

## 0.3.0

### Minor Changes

- Add top tracks, top artists and "Last played", and follow Spotify's display rules

  **Run `npx astro-spotify login` again after this update.** The new features need more permissions. Until then, only the current track works.

  - Add `<TopTracks />` and `<TopArtists />`, with the optional props `timeRange` and `limit`
  - `<CurrentlyPlaying />` shows the last finished track with the heading "Last played" when the player is paused or silent
  - Every component shows its own heading with the Spotify icon in front of it. Remove your own heading if your page has one
  - The Spotify icon is black or white, based on the text colour of the page. The tooltip of each link is "OPEN SPOTIFY"
  - Scroll long titles to their end, in every component on a page and after client-side navigation
  - Wrap long titles when scripts are off or the visitor prefers reduced motion
  - Round the artwork corners, and show no image when Spotify sends no artwork
  - Call the Spotify API with `fetch`, so the package has no runtime dependencies
  - Cache the access token and the answers of Spotify on the server, and wait for the time in `Retry-After` after a 429 response
  - README: explain how to load a component after the page with `server:defer`
  - README: explain Spotify's rules for site owners and the Premium requirement
  - Add the `media`, `audio`, `music` and `now-playing` keywords

## 0.2.0

### Minor Changes

- Add a login command, and support Astro 5, 6 and 7

  - Add `npx astro-spotify login`, which signs in through the browser and saves the refresh token
  - Add the optional `authorizedAt` prop, which logs a warning 14 days before the token expires
  - An expired token or a Spotify error shows the "silent" state and logs the error on the server
  - The redirect URI is `http://127.0.0.1:3000`; add it to your app in the Spotify dashboard before you authorize again
  - Support Astro 5, 6 and 7
  - Move development tools out of the runtime dependencies
  - README: explain the 6-month token limit and on-demand rendering

## 0.1.6

### Patch Changes

- fixed issue with authentication

## 0.1.5

### Patch Changes

- tidied up authentication
- README update

## 0.1.4

### Patch Changes

- add 'alt' property to album cover

## 0.1.3

### Patch Changes

- fix SSR

## 0.1.2

### Patch Changes

- adjusted for SSR and fixed CSS

## 0.1.1

### Patch Changes

- added Cache-Control to allow more frequent playback updates

## 0.1.0

### Minor Changes

- first version, added <CurrentlyPlaying /> component
