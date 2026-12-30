import type {
  AgentRunStatus,
  AutoApproveConfig,
  PermissionPolicy,
  ProposedPatch,
  ToolCallRequest,
  ToolCallResult,
} from '@brexcode/shared-types';

export type TaskStatus =
  | 'idle'
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface TimelineUserItem {
  kind: 'user';
  id: string;
  text: string;
  attachedFiles?: string[];
  createdAt?: string;
}

export interface TimelineAssistantItem {
  kind: 'assistant';
  id: string;
  text: string;
  streaming?: boolean;
}

export interface TimelineStatusItem {
  kind: 'status';
  id: string;
  agentStatus: AgentRunStatus;
  detail: string;
}

export interface TimelineToolItem {
  kind: 'tool';
  id: string;
  toolCall: ToolCallRequest;
  result?: ToolCallResult;
  startedAt: number;
}

export interface TimelinePatchItem {
  kind: 'patch';
  id: string;
  patch: ProposedPatch;
}

export interface TimelineApprovalItem {
  kind: 'approval';
  id: string;
  requestId: string;
  summary: string;
  toolCall?: ToolCallRequest;
  resolved?: 'approved' | 'denied';
}

export interface TimelineErrorItem {
  kind: 'error';
  id: string;
  message: string;
}

export type TimelineItem =
  | TimelineUserItem
  | TimelineAssistantItem
  | TimelineStatusItem
  | TimelineToolItem
  | TimelinePatchItem
  | TimelineApprovalItem
  | TimelineErrorItem;

export const DEFAULT_AUTO_APPROVE: AutoApproveConfig = {
  enabled: false,
  readFiles: true,
  editFiles: false,
  executeSafeCommands: false,
  useMcp: false,
};

/**
 * Translates UI auto-approve toggles into explicit backend tool policies.
 * When disabled, returns undefined so ToolRegistry enforces conservative defaults
 * (`review` for writes, `ask` for commands). Even when safe commands are enabled,
 * ToolRegistry's command classifier still blocks destructive or network commands.
 */
export function autoApproveToToolPolicies(
  config: AutoApproveConfig
): Partial<Record<string, PermissionPolicy>> | undefined {
  if (!config.enabled) return undefined;
  return {
    read_file: config.readFiles ? 'allow' : 'ask',
    list_files: config.readFiles ? 'allow' : 'ask',
    search_code: config.readFiles ? 'allow' : 'ask',
    find_symbol: config.readFiles ? 'allow' : 'ask',
    git_diff: config.readFiles ? 'allow' : 'ask',
    get_diagnostics: config.readFiles ? 'allow' : 'ask',
    write_file: config.editFiles ? 'allow' : 'review',
    apply_patch: config.editFiles ? 'allow' : 'review',
    run_tests: config.executeSafeCommands ? 'allow' : 'ask',
    run_command: config.executeSafeCommands ? 'allow' : 'ask',
  };
}
