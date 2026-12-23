#!/usr/bin/env node
import util from "node:util";
import { login } from "./login.js";

const USAGE = `Usage: astro-spotify login [--env <file>] [--port <number>]

  login         Sign in to Spotify and save the refresh token
  --env <file>  File to save to (default: .env.local if it has SPOTIFY_ keys, else .env)
  --port <n>    Port of the redirect URI (default: 3000)`;

try {
  if (!util.parseEnv) throw new Error("This command needs Node 20.12 or newer.");
  const { values, positionals } = util.parseArgs({
    allowPositionals: true,
    options: {
      env: { type: "string" },
      port: { type: "string", default: "3000" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log(USAGE);
  } else if (positionals.length !== 1 || positionals[0] !== "login") {
    throw new Error(USAGE);
  } else {
    const port = Number(values.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`Invalid port: ${values.port}`);
    }
    const works = await login({ envFile: values.env, port });
    if (!works) process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
