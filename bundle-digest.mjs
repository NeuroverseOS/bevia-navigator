// The Obsidian plugin's SOURCE DIGEST — one definition, used by the
// build that stamps it and by the check that verifies it.
//
// WHY THIS EXISTS. `packages/obsidian-plugin/main.js` is a BUILT
// ARTIFACT that is also COMMITTED — it is what a person actually
// installs. So the repository can hold a repaired `src/` and a stale
// executable at the same time, and every reader of the source will
// believe the repair shipped.
//
// That is not hypothetical. On 2026-09-23 the vault lane's
// `stat.mtime → occurred_at` defect was repaired in `src/api.ts` and
// `src/sync-vault-intake.ts`, reviewed, proven and merged to main —
// while `main.js` still carried `emitted_at:i.occurred_at`. The source
// said the law was fixed. The thing people run said otherwise.
//
// A digest of the source, stamped into the artifact at build time and
// recomputed by a check, makes that divergence impossible to merge
// quietly: the artifact carries a claim about which source it was built
// from, and the claim is verifiable without running a build.

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const DIGEST_MARKER = 'BEVIA_SRC_DIGEST';

/** Every source file the bundle is built from, sorted, so the digest is
 *  a function of the source tree and nothing else — not file order, not
 *  a timestamp, not the machine. */
function sourceFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir).sort()) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p));
    else if (/\.(ts|tsx)$/.test(entry)) out.push(p);
  }
  return out;
}

/** SHA-256 over (relative path + content) of every source file. Path is
 *  included so a rename is a change, which it is. */
export function sourceDigest(srcDir) {
  const h = createHash('sha256');
  for (const f of sourceFiles(srcDir)) {
    h.update(f.slice(srcDir.length));
    h.update('\0');
    h.update(readFileSync(f));
    h.update('\0');
  }
  return h.digest('hex').slice(0, 32);
}

/** The digest the built artifact claims it was built from, or null when
 *  it carries none (an artifact built before this check existed). */
export function stampedDigest(bundleText) {
  const m = new RegExp(`${DIGEST_MARKER}=([0-9a-f]{32})`).exec(bundleText);
  return m ? m[1] : null;
}
