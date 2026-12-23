# astro-spotify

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
