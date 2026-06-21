# Production Readiness Plan

This plan turns Solana Debug MCP from a local MVP into a production-ready MCP server. The phases are ordered by risk and dependency: correctness first, then API design, tests, operational hardening, packaging, and release.

## Phase 1: Correctness Baseline

Goal: make the current advertised behavior accurate and reliable.

- Done: replace duplicate tool schemas in `src/index.ts` with imports from each `src/tools/*` module.
- Done: register the `decode_account` optional `idl` parameter through schema reuse.
- Done: add a shared transaction parser service.
- Done: support base64 and base58 inputs explicitly.
- Done: support both legacy `Transaction` and `VersionedTransaction` parsing.
- Done: return clear parser errors for invalid serialized transactions.
- Done: make explicit `rpc_url` override `HELIUS_API_KEY` and `SOLANA_RPC_URL`.
- Done: validate `decode_account.program_id` against the fetched account owner and report mismatches.
- Done: replace ambiguous PDA seed auto-detection with explicit typed seeds while preserving string seeds as UTF-8.
- Done: remove or reword README claims that are not implemented yet.

Acceptance criteria:

- Done: base64 legacy transaction parsing works.
- Done: base58 legacy transaction parsing works.
- Done: versioned transaction parsing works.
- Done: README matches current implementation behavior.
- Done: `pnpm run build` passes.

## Phase 2: Test Suite

Goal: protect tool behavior before expanding features.

- Done: add a test runner using Node's built-in `node:test`.
- Add or expand unit tests for:
  - Done: transaction parser base64 input
  - Done: transaction parser base58 input
  - Done: invalid transaction input
  - Anchor error lookup with decimal input
  - Done: Anchor error lookup with hex input
  - unknown Anchor error handling
  - Done: PDA derivation with UTF-8 seeds
  - Done: PDA derivation with public-key seeds
  - Done: account owner mismatch handling
  - Done: log analyzer pattern detection
- Done: add integration tests with mocked RPC.
- Done: add one optional live-RPC smoke test gated behind an environment variable.
- Done: add `pnpm test` and `pnpm run typecheck` scripts.

Acceptance criteria:

- Done: tests run without network by default.
- Done: live RPC tests are opt-in.
- Done: CI can run install, typecheck, test, and build.

## Phase 3: IDL and Semantic Decoding

Goal: implement the main debugging value promised by the project.

- Done: implement Anchor IDL fetching from the IDL account address.
- Done: decode primitive Anchor account format from caller-provided IDLs.
- Done: add inflate support for deployed IDL account data.
- Done: cache decoded IDLs by program ID.
- Done: accept caller-provided and fetchable IDLs for account decoding, instruction decoding, and custom error lookup.
- Done: decode account discriminators and match account types for primitive struct fields.
- Done: decode instruction discriminators and supported argument values.
- Done: add support for caller-provided Anchor IDL errors.
- Done: return raw fallback metadata when no IDL is available.

Acceptance criteria:

- Done: `decode_account` can decode at least one known Anchor account fixture.
- Done: `decode_instruction` can decode at least one known Anchor instruction fixture.
- Done: `anchor_error_lookup` can resolve custom IDL errors when a caller-provided IDL is available.
- Done: tools return useful raw metadata when IDL decoding is unavailable.

## Phase 4: API and UX Hardening

Goal: make MCP responses predictable, safe, and easy to consume.

- Define stable output schemas for each tool.
- Done: include `ok`, `error`, and `data` fields consistently inside serialized JSON.
- Done: avoid returning plain `"Error: ..."` strings for structured tool failures.
- Include RPC endpoint metadata without leaking API keys.
- Done: limit log output size and include truncation metadata.
- Done: add timeout handling for RPC calls.
- Done: add retry policy for transient RPC errors.
- Done: add input size limits for serialized transactions.
- Done: add input size limits for IDLs.
- Normalize public-key validation errors.

Acceptance criteria:

- Every tool has documented success and error response examples.
- API keys are never returned in output or logs.
- Done: large logs are truncated predictably.
- Done: invalid input failures are structured and actionable.

## Phase 5: Operational Readiness

Goal: prepare the server for real users and hosted deployments.

- Add structured logging.
- Add configurable log level.
- Add request IDs or correlation IDs where MCP context allows.
- Add metrics hooks for tool calls, latency, RPC failures, and decode failures.
- Add rate limiting for hosted or HTTP modes.
- Add HTTP transport if SaaS deployment is still desired.
- Add health checks for HTTP deployment.
- Document deployment modes: stdio local, Docker, and hosted HTTP.
- Add graceful shutdown handling.

Acceptance criteria:

- Local stdio usage remains simple.
- Hosted deployment has health checks, rate limiting, and safe logging.
- Operational docs explain required environment variables and failure modes.

## Phase 6: Packaging and Release

Goal: make the package installable and maintainable.

- Done: add `files` field to `package.json` so npm releases exclude source clutter and `node_modules`.
- Done: add or verify executable permissions for `dist/index.js`.
- Done: add `prepublishOnly` to run tests and build.
- Not needed: add `.npmignore` if not using `files`.
- Done: add `LICENSE` file to match the package license.
- Done: add changelog.
- Pin or review dependency ranges.
- Audit dependencies.
- Done: add GitHub Actions or equivalent CI.
- Done: add release instructions.

Acceptance criteria:

- Fresh clone can run `pnpm install`, `pnpm test`, and `pnpm run build`.
- Package can be installed globally and run as `solana-debug-mcp`.
- Done: published artifact includes only intended files.

## Phase 7: Security Review

Goal: reduce risk from untrusted inputs and external RPC dependencies.

- Validate all public keys before RPC calls.
- Done: cap serialized transaction input size.
- Cap IDL and account data processing sizes.
- Review all buffers and decoders for malformed input behavior.
- Avoid logging secrets and full transaction payloads by default.
- Add dependency audit checks.
- Document privacy implications of sending transactions to configured RPC providers.
- Add security policy and vulnerability reporting process.
- Done: add security policy and vulnerability reporting process.

Acceptance criteria:

- Malformed input cannot crash the server process.
- Secrets are not printed in normal logs or error responses.
- Security policy is documented.

## Phase 8: Documentation Completion

Goal: make user and contributor workflows clear.

- Keep README focused on installation, configuration, tool usage, and implementation notes.
- Add examples for each tool with realistic payloads.
- Add troubleshooting section for common RPC and parsing errors.
- Add contributor guide.
- Add architecture document if implementation grows beyond the current layout.
- Document production deployment separately from local MCP setup.

Acceptance criteria:

- A new user can install and use the MCP server from README alone.
- A contributor can add a new tool by following documented steps.
- Known limitations are explicit and up to date.

## Suggested Initial Milestone

The first production milestone should include:

- Shared transaction parser.
- Base64/base58 support.
- Versioned transaction support.
- Schema reuse from tool modules.
- Structured success/error responses.
- Owner validation for `decode_account`.
- Explicit PDA seed typing.
- README accuracy fixes.
- Unit tests for all existing tools.

This milestone changes behavior where the current implementation is misleading, while keeping the overall project shape intact.
