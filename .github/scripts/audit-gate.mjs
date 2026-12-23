// Fails CI when a production dependency has a high or critical advisory, except
// for the advisories listed in ALLOWED with a reason. Run from a package folder:
//   node ../.github/scripts/audit-gate.mjs
import { execFileSync } from "node:child_process";

/** GHSA id -> why it is accepted for now. Remove an entry once a fixed version ships. */
const ALLOWED = {
  // effect (via prisma -> @prisma/config): ReDoS in Schema.TemplateLiteral. Only the
  // Prisma CLI's config loader uses it, at build/migrate time on trusted input.
  "GHSA-7589-6fvf-x4pw": "prisma CLI config loader only",
  // mysql2 (via prisma, pinned to 3.24.4): SQL injection under MySQL's NO_BACKSLASH_ESCAPES
  // mode. Pasopkan uses PostgreSQL only; the MySQL driver is never loaded.
  "GHSA-f763-mv98-7rv9": "prisma CLI MySQL driver; app uses PostgreSQL",
};

const SEVERE = new Set(["high", "critical"]);

let output;
try {
  output = execFileSync("npm", ["audit", "--omit=dev", "--json"], { encoding: "utf8" });
} catch (error) {
  // npm audit exits non-zero when it finds anything; the JSON is still on stdout.
  output = error.stdout;
  if (!output) throw error;
}

const report = JSON.parse(output);
const blocking = new Map();
for (const vulnerability of Object.values(report.vulnerabilities ?? {})) {
  for (const via of vulnerability.via) {
    if (typeof via === "string" || !SEVERE.has(via.severity)) continue;
    const id = via.url?.split("/").pop() ?? String(via.source);
    if (!(id in ALLOWED)) blocking.set(id, `${via.name}: ${via.title} (${via.severity}) ${via.url}`);
  }
}

for (const [id, reason] of Object.entries(ALLOWED)) console.log(`allowed ${id}: ${reason}`);
if (blocking.size > 0) {
  console.error("High or critical advisories in production dependencies:");
  for (const line of blocking.values()) console.error(`  - ${line}`);
  process.exit(1);
}
console.log("No unaccepted high or critical advisories in production dependencies.");
