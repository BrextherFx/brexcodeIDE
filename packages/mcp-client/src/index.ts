import type { PermissionPolicy, ToolDefinition } from '@brexcode/shared-types';

export interface McpServerConfig {
  id: string;
  name: string;
  transport: 'stdio' | 'http';
  command?: string;
  args?: string[];
  url?: string;
  enabled: boolean;
  toolPolicies?: Record<string, PermissionPolicy>;
}

export interface McpDiscoveredTool {
  serverId: string;
  definition: ToolDefinition;
}

/**
 * Manages registered MCP servers and enforces per-tool permission defaults
 * (`ask` unless explicitly approved by user settings).
 */
export class McpClientRegistry {
  private readonly servers = new Map<string, McpServerConfig>();
  private readonly tools = new Map<string, McpDiscoveredTool[]>();

  registerServer(config: McpServerConfig): void {
    this.servers.set(config.id, config);
  }

  listServers(): McpServerConfig[] {
    return Array.from(this.servers.values());
  }

  registerDiscoveredTools(serverId: string, definitions: Omit<ToolDefinition, 'defaultPolicy'>[]): void {
    const server = this.servers.get(serverId);
    if (!server) {
      throw new Error(`Unknown MCP server "${serverId}".`);
    }
    const entries: McpDiscoveredTool[] = definitions.map((def) => ({
      serverId,
      definition: {
        ...def,
        name: `mcp_${serverId}_${def.name}`,
        defaultPolicy: server.toolPolicies?.[def.name] ?? 'ask',
      },
    }));
    this.tools.set(serverId, entries);
  }

  listAllTools(): McpDiscoveredTool[] {
    return Array.from(this.tools.values()).flat();
  }
}
