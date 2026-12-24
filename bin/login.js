import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import util from "node:util";

const SCOPE =
  "user-read-currently-playing user-read-recently-played user-top-read";
const LOGIN_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Signs in to Spotify in the browser and saves the refresh token to an env file.
 *
 * @returns {Promise<boolean>} Whether a test request with the new token worked.
 */
export async function login({
  cwd = process.cwd(),
  env = process.env,
  envFile,
  port = 3000,
  open = openBrowser,
  prompt = promptInTerminal,
  fetch = globalThis.fetch,
  log = console.log,
  timeout = LOGIN_TIMEOUT_MS,
} = {}) {
  const redirectUri = `http://127.0.0.1:${port}`;
  const local = readEnv(path.join(cwd, ".env.local"));
  const target = path.resolve(
    cwd,
    envFile ?? (hasSpotifyKey(local) ? ".env.local" : ".env")
  );
  // The shell wins over the target file, then .env.local, then .env.
  const known = {
    ...readEnv(path.join(cwd, ".env")),
    ...local,
    ...readEnv(target),
    ...env,
  };

  const updates = {};
  let clientID = known.SPOTIFY_CLIENT_ID;
  let clientSecret = known.SPOTIFY_CLIENT_SECRET;
  if (!clientID || !clientSecret) {
    log(
      `Create an app at https://developer.spotify.com/dashboard with the redirect URI ${redirectUri}`
    );
  }
  if (!clientID) {
    clientID = updates.SPOTIFY_CLIENT_ID = await prompt("Client ID: ");
  }
  if (!clientSecret) {
    clientSecret = updates.SPOTIFY_CLIENT_SECRET = await prompt(
      "Client secret (hidden): ",
      { hidden: true }
    );
  }

  const code = await waitForCode({
    clientID,
    redirectUri,
    port,
    open,
    log,
    timeout,
  });
  const token = await exchangeCode({
    clientID,
    clientSecret,
    redirectUri,
    code,
    fetch,
  });

  updates.SPOTIFY_REFRESH_TOKEN = token.refresh_token;
  updates.SPOTIFY_AUTHORIZED_AT = new Date().toISOString().slice(0, 10);
  writeEnv(target, updates);

  const name = path.relative(cwd, target);
  log(`Saved ${Object.keys(updates).join(", ")} to ${name}`);
  const gitProblem = checkGit(target, name);
  if (gitProblem) log(`Warning: ${gitProblem}`);

  const problem = await testToken(token.access_token, fetch, log);
  if (problem) {
    log(`Warning: the test request failed. ${problem}`);
    return false;
  }
  log(
    "If your site is deployed, set the same values on your host and deploy again. The token lasts 6 months."
  );
  return true;
}

function readEnv(file) {
  return existsSync(file) ? util.parseEnv(readFileSync(file, "utf8")) : {};
}

function hasSpotifyKey(values) {
  return Object.keys(values).some((key) => key.startsWith("SPOTIFY_"));
}

function writeEnv(file, updates) {
  let text = existsSync(file) ? readFileSync(file, "utf8") : "";
  for (const [key, value] of Object.entries(updates)) {
    const line = `${key}=${value}`;
    const existing = new RegExp(`^[ \\t]*(?:export[ \\t]+)?${key}[ \\t]*=.*$`, "gm");
    if (existing.test(text)) {
      text = text.replace(existing, () => line);
    } else {
      text += `${text && !text.endsWith("\n") ? "\n" : ""}${line}\n`;
    }
  }
  writeFileSync(file, text, { mode: 0o600 });
}

function checkGit(file, name) {
  if (gitExitCode(file, "ls-files", "--error-unmatch") === 0) {
    return `git tracks ${name}. Run "git rm --cached ${name}" and add it to .gitignore. If you pushed it, rotate the client secret in the Spotify dashboard.`;
  }
  // Exit code 1 means "not ignored". Any other failure means no git or no repo.
  if (gitExitCode(file, "check-ignore", "-q") === 1) {
    return `git does not ignore ${name}. Add it to .gitignore.`;
  }
}

function gitExitCode(file, ...args) {
  try {
    execFileSync("git", [...args, file], {
      cwd: path.dirname(file),
      stdio: "ignore",
    });
    return 0;
  } catch (error) {
    return error.status;
  }
}

function waitForCode({ clientID, redirectUri, port, open, log, timeout }) {
  const state = randomBytes(16).toString("hex");
  const authorizeUrl = `https://accounts.spotify.com/authorize?${new URLSearchParams(
    {
      client_id: clientID,
      response_type: "code",
      redirect_uri: redirectUri,
      scope: SCOPE,
      state,
    }
  )}`;

  return new Promise((resolve, reject) => {
    const finish = (settle, value) => {
      clearTimeout(timer);
      server.close();
      settle(value);
    };

    const server = createServer((request, response) => {
      const { pathname, searchParams } = new URL(request.url, redirectUri);
      const reply = (status, message) =>
        response
          .writeHead(status, {
            "Content-Type": "text/plain; charset=utf-8",
            Connection: "close",
          })
          .end(message);

      if (pathname !== "/") return reply(404, "Not found");
      if (searchParams.get("state") !== state) {
        return reply(400, "This request does not belong to the current login.");
      }

      const code = searchParams.get("code");
      if (code) {
        reply(200, "Signed in. You can close this tab and go back to the terminal.");
        finish(resolve, code);
      } else {
        const reason = searchParams.get("error") ?? "no code";
        reply(400, "Spotify did not give access. Go back to the terminal.");
        finish(reject, new Error(`Spotify did not give access: ${reason}`));
      }
    });

    const timer = setTimeout(
      () =>
        finish(
          reject,
          new Error(
            `No answer from Spotify. Check that your app has the redirect URI ${redirectUri}`
          )
        ),
      timeout
    );

    server.on("error", (error) =>
      finish(
        reject,
        error.code === "EADDRINUSE"
          ? new Error(
              `Port ${port} is in use. Stop the program that uses it, or pass --port and register that redirect URI too.`
            )
          : error
      )
    );

    server.listen(port, "127.0.0.1", () => {
      log(
        `Opening Spotify in your browser. If it does not open, use this link:\n\n${authorizeUrl}\n`
      );
      log(`Your Spotify app must have the redirect URI ${redirectUri}`);
      open(authorizeUrl);
    });
  });
}

async function exchangeCode({
  clientID,
  clientSecret,
  redirectUri,
  code,
  fetch,
}) {
  const basic = Buffer.from(`${clientID}:${clientSecret}`).toString("base64");
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { Authorization: `Basic ${basic}` },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
      code,
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.refresh_token) {
    throw new Error(
      data.error === "invalid_client"
        ? "Spotify rejected the client ID or the client secret. Check both values."
        : `Spotify gave no token: ${data.error_description ?? data.error ?? response.status}`
    );
  }
  return data;
}

/** Returns a description of the problem, or undefined when the token works. */
async function testToken(accessToken, fetch, log) {
  try {
    const response = await fetch(
      "https://api.spotify.com/v1/me/player/currently-playing",
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!response.ok) {
      const body = await response.text();
      return `Spotify answered ${response.status}: ${body.slice(0, 200)}`;
    }
    const track = response.status === 204 ? null : (await response.json()).item;
    log(
      track
        ? `It works. Now playing: ${track.name}`
        : "It works. Nothing is playing now."
    );
  } catch (error) {
    return error.message;
  }
}

function openBrowser(url) {
  const [command, ...args] =
    {
      darwin: ["open"],
      win32: ["rundll32", "url.dll,FileProtocolHandler"],
    }[process.platform] ?? ["xdg-open"];
  // The terminal already shows the link, so a missing browser is not an error.
  spawn(command, [...args, url], { stdio: "ignore", detached: true })
    .on("error", () => {})
    .unref();
}

async function promptInTerminal(question, { hidden = false } = {}) {
  if (!process.stdin.isTTY) {
    throw new Error(
      "Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET, or run this command in a terminal."
    );
  }
  let muted = false;
  const output = new Writable({
    write(chunk, encoding, done) {
      if (!muted) process.stdout.write(chunk, encoding);
      done();
    },
  });
  const terminal = createInterface({
    input: process.stdin,
    output,
    terminal: true,
  });
  terminal.on("SIGINT", () => process.exit(130));
  try {
    const answer = terminal.question(question);
    muted = hidden;
    const value = (await answer).trim();
    if (!value) throw new Error("This value is required.");
    return value;
  } finally {
    terminal.close();
    if (hidden) process.stdout.write("\n");
  }
}
