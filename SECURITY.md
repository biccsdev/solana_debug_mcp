# Security Policy

## Supported Versions

This project is pre-1.0. Security fixes target the latest `main` branch and the latest published package version, when published.

## Reporting a Vulnerability

Do not open a public issue for a suspected vulnerability. Contact the maintainer privately with:

- A description of the issue.
- Steps to reproduce.
- Impact and affected versions, if known.
- Any suggested fix or mitigation.

## Secrets and RPC Providers

Do not commit `.env` files or private RPC keys. Transactions and account addresses sent to this MCP server may be forwarded to the configured Solana RPC provider. Use a trusted RPC provider and avoid sending sensitive unsigned transaction payloads to providers you do not trust.

## Input Handling

The server accepts serialized transactions, public keys, IDLs, and seed values from MCP clients. Malformed input should return structured errors instead of crashing the process. Please report any input that causes an unhandled exception or process exit.
