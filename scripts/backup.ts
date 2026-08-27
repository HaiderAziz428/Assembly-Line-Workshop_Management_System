import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

import { config } from "dotenv";

config({ path: ".env.local" });

const run = promisify(execFile);

/**
 * npm run backup
 *
 * A timestamped pg_dump of the whole database, written to ./backups.
 *
 * The workshop's entire history will live in this database — every car it
 * has ever touched, every invoice, every rupee owed. Losing it ends the
 * business's memory, and the host's own backups are a second copy, not a
 * copy anyone here has ever checked.
 *
 * A backup that has never been restored is not a backup. The restore drill
 * is in the README and takes about two minutes.
 */

const OUT_DIR = path.join(process.cwd(), "backups");
const DOCKER_IMAGE = "postgres:17";

/** yyyy-MM-dd_HHmm in Pakistan time, so the filename matches the workshop's day. */
function stamp(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}_${get("hour")}${get("minute")}`;
}

/**
 * How the dump is going to be taken.
 *
 * A local pg_dump is preferred. Failing that, a Postgres container — most
 * Windows machines have Docker and no Postgres client, and telling the
 * owner to install a database server so they can back one up is how a
 * backup routine ends up never being run.
 */
type Runner = { kind: "local" | "docker"; version: string };

async function findRunner(): Promise<Runner | null> {
  try {
    const { stdout } = await run("pg_dump", ["--version"]);
    return { kind: "local", version: stdout.trim() };
  } catch {
    // No local client; try Docker.
  }

  try {
    const { stdout } = await run("docker", [
      "run",
      "--rm",
      DOCKER_IMAGE,
      "pg_dump",
      "--version",
    ]);
    return { kind: "docker", version: `${stdout.trim()} (via Docker)` };
  } catch {
    return null;
  }
}

/**
 * Supabase's transaction pooler (6543) cannot serve pg_dump — it
 * multiplexes statements across connections and a dump needs one session
 * holding a snapshot. Rewrite to the session pooler on 5432.
 */
function dumpUrl(raw: string, viaDocker: boolean): string {
  const url = new URL(raw);

  if (
    viaDocker &&
    (url.hostname === "localhost" || url.hostname === "127.0.0.1")
  ) {
    // Inside a container, "localhost" is the container itself.
    url.hostname = "host.docker.internal";
  }

  if (url.port === "6543") {
    url.port = "5432";
    console.log("Using the session pooler (5432): pg_dump cannot run over 6543.");
  }

  return url.toString();
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL is not set. Copy .env.example to .env.local.");
    process.exit(1);
  }

  const runner = await findRunner();
  if (!runner) {
    console.error(
      [
        "Neither pg_dump nor Docker was found.",
        "",
        "Install one of them:",
        "  Windows : Docker Desktop, or PostgreSQL 17 with its bin on PATH",
        "  macOS   : brew install libpq && brew link --force libpq",
        "  Linux   : apt install postgresql-client-17",
        "",
        "The server is PostgreSQL 17, so pg_dump must be 17 or newer — an",
        "older one refuses to dump a newer server outright.",
      ].join("\n"),
    );
    process.exit(1);
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const name = `assembly-line_${stamp()}.dump`;
  const file = path.join(OUT_DIR, name);

  console.log(runner.version);
  console.log(`Dumping to ${path.relative(process.cwd(), file)} …`);

  const viaDocker = runner.kind === "docker";

  // Custom format: compressed, and pg_restore can rebuild it into a
  // differently-named database — which is exactly what the drill needs.
  const dumpArgs = [
    "--format=custom",
    "--no-owner",
    "--no-privileges",
    `--file=${viaDocker ? `/out/${name}` : file}`,
    dumpUrl(databaseUrl, viaDocker),
  ];

  try {
    if (viaDocker) {
      await run(
        "docker",
        [
          "run",
          "--rm",
          // The container writes straight into ./backups on the host.
          "-v",
          `${OUT_DIR}:/out`,
          // Makes a database on the host reachable from inside; harmless
          // when the database is hosted elsewhere.
          "--add-host=host.docker.internal:host-gateway",
          DOCKER_IMAGE,
          "pg_dump",
          ...dumpArgs,
        ],
        { maxBuffer: 64 * 1024 * 1024 },
      );
    } else {
      await run("pg_dump", dumpArgs, { maxBuffer: 64 * 1024 * 1024 });
    }
  } catch (error) {
    console.error("\npg_dump failed:");
    console.error(error instanceof Error ? error.message : String(error));
    // A half-written file that looks like a backup is worse than none.
    fs.rmSync(file, { force: true });
    process.exit(1);
  }

  if (!fs.existsSync(file)) {
    console.error("pg_dump reported success but wrote nothing.");
    process.exit(1);
  }

  const bytes = fs.statSync(file).size;
  if (bytes < 1024) {
    console.error("The dump is suspiciously small. Treating it as a failure.");
    fs.rmSync(file, { force: true });
    process.exit(1);
  }

  console.log(`Done — ${(bytes / 1024 / 1024).toFixed(2)} MB`);
  console.log("");
  console.log("This is not a backup until you have restored it. To check:");
  console.log("  npm run backup:verify");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
