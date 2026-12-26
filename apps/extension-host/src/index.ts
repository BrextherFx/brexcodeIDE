import { McpClientRegistry, type McpServerConfig } from '@brexcode/mcp-client';
import type { ToolDefinition } from '@brexcode/shared-types';

export class ExtensionHostBridge {
  public readonly mcp = new McpClientRegistry();

  registerMcpServer(config: McpServerConfig): void {
    this.mcp.registerServer(config);
  }

  listAvailableExternalTools(): ToolDefinition[] {
    return this.mcp.listAllTools().map((t) => t.definition);
  }
}
