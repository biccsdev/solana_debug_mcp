# Testing Guide

This guide is for getting real experience using Solana Debug MCP after cloning it.

## 1. Install and Verify

```bash
pnpm install
pnpm run typecheck
pnpm test
pnpm run test:live
```

`pnpm test` is deterministic and does not require live RPC. `pnpm run test:live` uses your configured RPC and confirms the server can fetch the system program account.

## 2. Configure Local RPC

Create `.env`:

```bash
cp .env.example .env
```

Set at least one of:

```env
HELIUS_API_KEY=your-helius-api-key
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
```

## 3. Connect It to an MCP Client

Build first:

```bash
pnpm run build
```

Then point your MCP client at:

```text
/absolute/path/to/solanaDebug/dist/index.js
```

For Claude Desktop, use the config example in `README.md`.

## 4. Suggested Hands-On Flow

Start with low-risk read-only tools:

1. Run `anchor_error_lookup` with:

   ```json
   { "error_code": "0x7d0" }
   ```

   Expected result: Anchor `ConstraintMut`.

2. Run `pda_verify` with a known program ID and simple seed:

   ```json
   {
     "program_id": "11111111111111111111111111111111",
     "seeds": [{ "type": "utf8", "value": "example" }]
   }
   ```

   Expected result: a derived PDA and bump.

3. Run `decode_account` against a known account and expected program ID.

4. Use `decode_instruction` with a serialized transaction from your app or tests.

5. Use `simulate_transaction` when you have a serialized transaction that fails before sending.

## 5. What to Try With Your Own Solana Project

- Copy a failing transaction from your client test suite and pass it to `simulate_transaction`.
- Use `pda_verify` for each PDA in a failing Anchor instruction.
- Use `decode_account` on accounts involved in a failing transaction.
- Use `decode_instruction` to confirm the instruction discriminator and args are what your client thinks it sent.

## 6. Expected Current Limits

- Local stdio MCP is supported; hosted HTTP transport is not implemented.
- IDL enum decoding is not implemented yet.
- Unsupported IDL shapes return explicit unsupported markers instead of crashing.
- Error analysis is deterministic pattern matching, not AI-generated reasoning.
