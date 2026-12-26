import { contextBridge, ipcRenderer } from 'electron';

export interface BrexCodeDesktopApi {
  getEngineUrl(): Promise<string>;
  getEngineToken(): Promise<string>;
  getInitialWorkspace(): Promise<string>;
  openFolderDialog(): Promise<string | null>;
  listFiles(workspaceRoot: string): Promise<string[]>;
  readFile(workspaceRoot: string, relativePath: string): Promise<string>;
  writeFile(workspaceRoot: string, relativePath: string, content: string): Promise<{ ok: boolean; relativePath: string }>;
  runCommand(
    workspaceRoot: string,
    command: string,
    approved: boolean
  ): Promise<{ ok: boolean; requiresApproval?: boolean; reasons?: string[]; output: string }>;
}

const api: BrexCodeDesktopApi = {
  getEngineUrl: () => ipcRenderer.invoke('brexcode:get-engine-url'),
  getEngineToken: () => ipcRenderer.invoke('brexcode:get-engine-token'),
  getInitialWorkspace: () => ipcRenderer.invoke('brexcode:get-initial-workspace'),
  openFolderDialog: () => ipcRenderer.invoke('brexcode:open-folder-dialog'),
  listFiles: (workspaceRoot) => ipcRenderer.invoke('brexcode:list-files', workspaceRoot),
  readFile: (workspaceRoot, relativePath) => ipcRenderer.invoke('brexcode:read-file', workspaceRoot, relativePath),
  writeFile: (workspaceRoot, relativePath, content) =>
    ipcRenderer.invoke('brexcode:write-file', workspaceRoot, relativePath, content),
  runCommand: (workspaceRoot, command, approved) =>
    ipcRenderer.invoke('brexcode:run-command', workspaceRoot, command, approved),
};

contextBridge.exposeInMainWorld('brexcodeDesktop', api);
