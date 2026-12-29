import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { login } from "../bin/login.js";

const PORT = 38917;
type LoginOptions = Partial<NonNullable<Parameters<typeof login>[0]>>;

const CREDENTIALS = "SPOTIFY_CLIENT_ID=id\nSPOTIFY_CLIENT_SECRET=secret\n";

function setup(files: Record<string, string> = { ".env": CREDENTIALS }) {
  const cwd = mkdtempSync(path.join(tmpdir(), "astro-spotify-"));
  for (const [name, text] of Object.entries(files)) {
    writeFileSync(path.join(cwd, name), text);
  }
  const read = (name: string) => readFileSync(path.join(cwd, name), "utf8");
  return { cwd, read };
}

/** Creates a git repo that ignores only what its own .gitignore lists. */
function initRepo(cwd: string) {
  const git = (...args: string[]) => execFileSync("git", args, { cwd });
  git("init", "-q", "--template=");
  git("config", "core.excludesFile", "/dev/null");
  return git;
}

/** Acts as the browser after the user answers on Spotify's page. */
function browser(answer: Record<string, string>) {
  return (url: string) => {
    const { redirect_uri, state } = Object.fromEntries(
      new URL(url).searchParams
    );
    return globalThis.fetch(
      `${redirect_uri}/?${new URLSearchParams({ state, ...answer })}`
    );
  };
}

function spotify({ token, player }: { token?: Response; player?: Response } = {}) {
  const requests: RequestInit[] = [];
  const fetch: typeof globalThis.fetch = async (url, options = {}) => {
    requests.push(options);
    return String(url).includes("/api/token")
      ? (token ?? Response.json({ access_token: "a", refresh_token: "new$&token" }))
      : (player ?? new Response(null, { status: 204 }));
  };
  return { fetch, requests };
}

function run(options: LoginOptions) {
  const logs: string[] = [];
  const result = login({
    env: {},
    port: PORT,
    open: browser({ code: "CODE" }),
    fetch: spotify().fetch,
    log: (line: string) => logs.push(line),
    ...options,
  });
  return { result, logs };
}

test("saves the token and the date, and keeps the other lines", async () => {
  const { cwd, read } = setup({
    ".env": `# mine\nOTHER=1\n${CREDENTIALS}SPOTIFY_REFRESH_TOKEN=old\nLAST=2`,
  });
  const { fetch, requests } = spotify();
  const { result, logs } = run({ cwd, fetch });

  assert.equal(await result, true);
  assert.equal(
    read(".env"),
    `# mine\nOTHER=1\n${CREDENTIALS}SPOTIFY_REFRESH_TOKEN=new$&token\nLAST=2\nSPOTIFY_AUTHORIZED_AT=${new Date().toISOString().slice(0, 10)}\n`
  );
  assert.equal(
    String(requests[0].body),
    `grant_type=authorization_code&redirect_uri=http%3A%2F%2F127.0.0.1%3A${PORT}&code=CODE`
  );
  assert.equal(
    new Headers(requests[0].headers).get("Authorization"),
    `Basic ${btoa("id:secret")}`
  );
  assert.ok(!logs.join().includes("new$&token"));
});

test("asks for the permissions of all components", async () => {
  const { cwd } = setup();
  let scope: string | null | undefined;
  const open = (url: string) => {
    scope = new URL(url).searchParams.get("scope");
    return browser({ code: "CODE" })(url);
  };
  await run({ cwd, open }).result;
  assert.equal(
    scope,
    "user-read-currently-playing user-read-recently-played user-top-read"
  );
});

test("saves to .env.local when it holds the Spotify keys", async () => {
  const { cwd, read } = setup({ ".env": "OTHER=1\n", ".env.local": CREDENTIALS });
  await run({ cwd }).result;
  assert.match(read(".env.local"), /^SPOTIFY_REFRESH_TOKEN=/m);
  assert.equal(read(".env"), "OTHER=1\n");
});

test("asks for missing credentials and saves them", async () => {
  const { cwd, read } = setup({});
  const prompt = async (question: string) => (question.includes("ID") ? "id" : "secret");
  await run({ cwd, prompt }).result;
  assert.ok(read(".env").startsWith(CREDENTIALS));
});

test("rejects when the user refuses access, and saves nothing", async () => {
  const { cwd, read } = setup();
  const { result } = run({ cwd, open: browser({ error: "access_denied" }) });
  await assert.rejects(result, /access_denied/);
  assert.equal(read(".env"), CREDENTIALS);
});

test("ignores a request with a wrong state and keeps waiting", async () => {
  const { cwd } = setup();
  let status: number | undefined;
  const open = async (url: string) => {
    status = (await browser({ code: "BAD", state: "wrong" })(url)).status;
    await browser({ code: "CODE" })(url);
  };
  const { fetch, requests } = spotify();
  await run({ cwd, open, fetch }).result;
  assert.equal(status, 400);
  assert.match(String(requests[0].body), /code=CODE$/);
});

test("rejects with a clear message when the credentials are wrong", async () => {
  const { cwd, read } = setup();
  const token = Response.json({ error: "invalid_client" }, { status: 400 });
  const { result } = run({ cwd, fetch: spotify({ token }).fetch });
  await assert.rejects(result, /client ID or the client secret/);
  assert.equal(read(".env"), CREDENTIALS);
});

test("saves the token and returns false when the test request fails", async () => {
  const { cwd, read } = setup();
  const player = new Response("Premium required", { status: 403 });
  const { result, logs } = run({ cwd, fetch: spotify({ player }).fetch });
  assert.equal(await result, false);
  assert.match(read(".env"), /^SPOTIFY_REFRESH_TOKEN=/m);
  assert.match(logs.join("\n"), /403: Premium required/);
});

test("rejects when the port is in use", async () => {
  const { cwd } = setup();
  const other = createServer();
  await new Promise<void>((resolve) => other.listen(PORT, "127.0.0.1", resolve));
  try {
    await assert.rejects(run({ cwd }).result, /Port \d+ is in use/);
  } finally {
    await new Promise((resolve) => other.close(resolve));
  }
});

test("rejects when no answer arrives in time", async () => {
  const { cwd } = setup();
  const { result } = run({ cwd, open: () => {}, timeout: 50 });
  await assert.rejects(result, /redirect URI/);
});

test("warns only when git does not ignore the env file", async () => {
  const { cwd } = setup();
  initRepo(cwd);
  const before = run({ cwd });
  await before.result;
  assert.match(before.logs.join("\n"), /does not ignore \.env/);

  writeFileSync(path.join(cwd, ".gitignore"), ".env\n");
  const after = run({ cwd });
  await after.result;
  assert.doesNotMatch(after.logs.join("\n"), /does not ignore/);
  assert.ok(existsSync(path.join(cwd, ".env")));
});

test("warns when git tracks the env file, even if .gitignore lists it", async () => {
  const { cwd } = setup();
  const git = initRepo(cwd);
  git("add", ".env");
  writeFileSync(path.join(cwd, ".gitignore"), ".env\n");

  const { result, logs } = run({ cwd });
  await result;
  assert.match(logs.join("\n"), /git tracks \.env.*git rm --cached \.env/);
  assert.doesNotMatch(logs.join("\n"), /does not ignore/);
});
