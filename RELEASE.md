# Release Checklist

Use this checklist before publishing a package.

1. Confirm the version in `package.json`.
2. Update `CHANGELOG.md`.
3. Run local checks:

   ```bash
   pnpm run typecheck
   pnpm test
   pnpm run build
   ```

4. Optionally run the live RPC smoke test with a configured `.env`:

   ```bash
   pnpm run test:live
   ```

5. Verify package contents:

   ```bash
   pnpm pack --dry-run
   ```

   If package-manager cache permissions fail locally, use a clean pnpm store or cache.

6. Confirm `dist/index.js` is executable:

   ```bash
   ls -l dist/index.js
   ```

7. Publish:

   ```bash
   pnpm publish
   ```

Do not publish `.env`, private RPC keys, test fixtures containing secrets, or local debug artifacts.
