import { McpClientRegistry, type McpServerConfig } from '@brexcode/mcp-client';
import type { ToolCallResult, ToolDefinition } from '@brexcode/shared-types';

export class ExtensionHostBridge {
  public readonly mcp = new McpClientRegistry();

  registerMcpServer(config: McpServerConfig): void {
    this.mcp.registerServer(config);
  }

  async discoverServerTools(serverId: string): Promise<ToolDefinition[]> {
    const entries = await this.mcp.discoverTools(serverId);
    return entries.map((e) => e.definition);
  }

  listAvailableExternalTools(): ToolDefinition[] {
    return this.mcp.listAllTools().map((t) => t.definition);
  }

  async executeExternalTool(
    toolName: string,
    args: Record<string, unknown>,
    approved = false
  ): Promise<ToolCallResult> {
    return this.mcp.callTool(toolName, args, { approved });
  }

  disconnectAll(): void {
    this.mcp.disconnectAll();
  }
}
