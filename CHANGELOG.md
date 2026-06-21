# Changelog

## 0.1.0

- Added MCP stdio server with Solana debugging tools.
- Added transaction simulation with pattern-based log analysis.
- Added account inspection and owner mismatch reporting.
- Added instruction inspection for legacy and versioned transactions.
- Added base64 and base58 serialized transaction parsing.
- Added PDA derivation with typed seeds.
- Added built-in Anchor framework error lookup.
- Added caller-provided IDL custom error lookup.
- Added primitive Anchor account decoding for caller-provided IDLs.
- Added primitive Anchor instruction argument decoding for caller-provided IDLs.
- Added on-chain Anchor IDL fetching and inflate/parse support.
- Added complex IDL decoding for strings, bytes, options, vectors, fixed arrays, and nested defined structs.
- Added automatic on-chain IDL lookup for account decoding, instruction decoding, and custom error lookup when `program_id` is supplied.
- Added structured JSON tool responses.
- Added RPC timeout and retry handling.
- Added deterministic test suite and opt-in live RPC smoke test.
- Removed unused `@coral-xyz/anchor` runtime dependency.
