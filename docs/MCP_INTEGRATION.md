# MCP (Model Context Protocol) Integration

## Architecture (`@brexcode/mcp-client` & `apps/extension-host`)

BrexCode connects external tools cleanly through MCP JSON-RPC 2.0 servers configured per workspace or user profile without bypassing BrexCode's permission boundary.

## Supported Transports

- **Stdio (`command` + `args`)**: Spawns configured MCP subprocesses with filtered environment variables, line-delimited JSON-RPC framing, and strict per-request timeouts.
- **HTTP / Streamable JSON-RPC (`url`)**: Communicates over configured HTTP endpoints with explicit timeout and cancellation handling.

## Trust & Permission Model

- External MCP servers are **never trusted implicitly**.
- Discovered tools (`tools/list`) have their JSON input schemas validated before registration in the unified tool surface.
- Default execution policy for MCP tools is `ask` unless explicitly allowed by user settings, and every invocation records an audit entry in `tool_calls`.
- Tool output size is bounded and wrapped in untrusted markers before re-entering model context.
