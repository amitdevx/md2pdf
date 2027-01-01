# md2pdf Release Checklist

Copy this into a GitHub Issue or your notes for every release.
Every item must be checked before `npm publish`.

---

## Phase 1 - Before You Write Code

- [ ] **Open an Issue** titled `vX.Y.Z - <what changes>` and list what will change
- [ ] **Identify the bugs being fixed** and record their issue IDs in the release plan
- [ ] **Check if you are adding a new error path** → if yes, it needs exit code + JSON test
- [ ] **Check if you are touching `convert.ts` cache logic** → if yes, run Gate 7 manually
- [ ] **Check if you are adding new files to `dist/` or `assets/`** → if yes, update `package.json` files array

---

## Phase 2 - During Development

- [ ] No scratch/test/debug files in the repo root (`.gitignore` pattern: `test_*.js`)
- [ ] Every new `Md2PdfError` throw has a named `Md2PdfErrorCode` entry
- [ ] Every new error path sets `process.exitCode` (not just `process.exit()`) to avoid async race
- [ ] Every new error path is tested in `--json-errors` mode with valid JSON output
- [ ] Any validation that should block conversion is placed **before** `checkCache()` calls
- [ ] If touching `playwright-core` version, verify `md2pdf init` installs the matching Chromium revision

---

## Phase 3 - Pre-Push (Run the Script)

```bash
bash scripts/pre-publish.sh
```

This runs 8 automated gates. All must pass.

| Gate | What it checks | Bug history it prevents |
|------|---------------|------------------------|
| 1: Repo Hygiene | Debug files, version match, conflicts | B23, RP01 |
| 2: Static Analysis | Lint errors, TypeScript errors | all lint regressions |
| 3: Build Integrity | mermaid.min.js, theme CSS, files array | B07, RP02 |
| 4: Unit Tests | Complete current Vitest suite and concurrency benchmark | general regressions |
| 5: Exit Code Contract | Documented exit behavior | B01, B12, B14, B15, B20, B21, B26 |
| 6: JSON-errors Contract | All paths valid JSON on stdout | B02, B11, B16 |
| 7: Cache Ordering | Traversal/browser blocked on warm cache | B20, B21 |
| 8: Package Integrity | npm pack contents, audit, version unique | B07, B24, RP02 |

If any gate fails: **fix it first, do not publish**.

---

## Phase 4 - Actual PDF and Consumer Verification

Run these against the packed candidate with a real browser. CI automates the CLI/API checks and retains PDFs, extracted text, metadata and 150-DPI page renders. Open the images for visual approval; a successful command or a nonempty PDF is not enough.

- [ ] Install the exact tarball in a clean consumer and run `npm audit --omit=dev --audit-level=low`
- [ ] Run `node scripts/verify-packed-consumer.mjs <consumer-directory>` to verify public API exports, lifecycle timing, relative images, embedded/plugin math and plugin transformations
- [ ] Review `pdf-test-artifacts/`: theme/diagram contrast, table wrapping, headers, pagination and image scaling
- [ ] Confirm the complete OS/Node matrix passes on the exact release commit; record platform-specific skips
- [ ] Check `doctor --json` reports fresh, cached and not-tested states accurately

- [ ] `md2pdf init` completes without error on a clean environment
- [ ] `md2pdf doctor` shows the correct browser path
- [ ] `md2pdf basic.md` produces a real PDF (open it and check it renders)
- [ ] `md2pdf mermaid.md` produces a PDF with a visible diagram
- [ ] `md2pdf list-themes` lists all 7 themes
- [ ] `md2pdf --version` shows the new version number

For the larger performance gate, use `scripts/benchmark-release.py` with separate baseline and candidate CLI entries, a fixed Chromium executable, 100 documents, at least 10 actual pages, and three repetitions. It runs six cohorts (text, Mermaid, math, Obsidian, Markdown and mixed), cold and warm caches, records wall time and peak process-tree memory, validates every PDF and renders every page. Failed PDFs are excluded from successful throughput. Inspect the saved sample page renders before approving results. The Python runner needs PyMuPDF and psutil as non-project audit utilities.

```bash
python3 scripts/benchmark-release.py --baseline /path/to/baseline/dist/cli/index.js \
  --candidate /path/to/candidate/dist/cli/index.js --browser /path/to/chromium \
  --output /path/to/benchmark-evidence --documents 100 --pages 10 --repetitions 3
```

---

## Phase 5 - CHANGELOG and Version Bump

- [ ] `CHANGELOG.md` top entry version matches `package.json`
- [ ] CHANGELOG entry lists every fixed bug by symptom (not just "fixed exit code")
- [ ] CHANGELOG entry notes any **breaking changes** (new required flags, removed flags, changed JSON schema)
- [ ] Version bump follows semver:
  - Patch (`X.Y.Z`, increment Z) → bug fixes and compatible security updates
  - Minor (`X.Y.0`, increment Y) → new flags or features, backward compatible
  - Major (`X.0.0`) → breaking changes to CLI or API

---

## Phase 6 - Tag and Publish

```bash
# Final check
npm run build
bash scripts/pre-publish.sh

# Commit the release candidate on dev, then push it for CI
git push origin dev

# Open the dev-to-main pull request and wait for review and CI.
# After merge, verify CI on main and tag the approved main commit.
git switch main
git pull --ff-only origin main
git tag -a v$(node -p "require('./package.json').version") -m "md2pdf release"
git push origin v$(node -p "require('./package.json').version")

# Publish the GitHub Release for that tag using the matching changelog entry.
# Publishing the GitHub Release triggers npm and GitHub Packages publication.
```

The optional CI `[release-tag]` commit marker creates an immutable tag on a verified dev commit. If using that workflow, verify that the tag already points to the intended release source before publishing. Never move an existing release tag.

---

## Phase 7 - Post-Publish Verification (2 minutes)

- [ ] `npm view @amitdevx/md2pdf version` shows the new version
- [ ] `npm install -g @amitdevx/md2pdf@<new-version>` works in a clean environment
- [ ] `md2pdf --version` shows the new version after global install
- [ ] The npm page at `npmjs.com/package/@amitdevx/md2pdf` shows the updated README

---

## Recurring Bug Checklist (check these on every release that touches convert.ts)

These bugs have appeared more than once. Actively verify they are not reintroduced:

| ID | What to verify | Where to check |
|----|---------------|----------------|
| RP01 | No debug files in repo root | `find . -maxdepth 1 -name "test*.js"` |
| RP02 | `assets/mermaid.min.js` exists after build | `ls assets/mermaid.min.js` |
| RP03 | chmod 000 exits non-zero (as non-root) | Gate 5 |
| RP04 | Path traversal blocked cold AND warm | Gate 7 |
| RP04 | Invalid --browser blocked on cache hit | Gate 7 |
| RP05 | New error paths have `code` field in JSON | Gate 6 |
| RP06 | `playwright-core` version matches what `init` installs | Gate 3 warning |
| RP07 | Batch failures exit 1 | Gate 5 | 
