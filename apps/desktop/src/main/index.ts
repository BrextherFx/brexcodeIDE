import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createAiEngineServer, type AiEngineInstance } from '@brexcode/ai-engine';
import { loadWorkspaceIgnoreMatcher } from '@brexcode/config';
import {
  classifyShellCommand,
  isSecretRelativePath,
  resolveWorkspacePath,
} from '@brexcode/tool-registry';
import { app, BrowserWindow, dialog, ipcMain } from 'electron';

let mainWindow: BrowserWindow | null = null;
let aiEngine: AiEngineInstance | null = null;
let engineUrl = 'http://127.0.0.1:4389';
const engineAuthToken = randomUUID();

async function startEngine(): Promise<void> {
  try {
    aiEngine = await createAiEngineServer({ port: 4389, authToken: engineAuthToken });
    engineUrl = `http://127.0.0.1:${aiEngine.port}`;
  } catch {
    // Port 4389 may already be running externally or occupied; bind ephemeral port.
    aiEngine = await createAiEngineServer({ port: 0, authToken: engineAuthToken });
    engineUrl = `http://127.0.0.1:${aiEngine.port}`;
  }
}

function createWindow(): void {
  const iconCandidate = path.join(__dirname, 'brexcode.ico');
  mainWindow = new BrowserWindow({
    width: 1420,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'BrexCode AI',
    backgroundColor: '#0b0f17',
    ...(fs.existsSync(iconCandidate) ? { icon: iconCandidate } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  const devServerUrl = process.env.BREXCODE_RENDERER_URL;
  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist-renderer/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('brexcode:get-engine-url', () => engineUrl);
  ipcMain.handle('brexcode:get-engine-token', () => engineAuthToken);

  ipcMain.handle('brexcode:get-initial-workspace', () => {
    const argDir = process.argv
      .slice(1)
      .find((arg) => !arg.startsWith('-') && fs.existsSync(arg) && fs.statSync(arg).isDirectory());
    if (argDir) return path.resolve(argDir);
    const cwd = process.cwd();
    if (fs.existsSync(cwd) && !fs.existsSync(path.join(cwd, 'BrexCode.exe'))) {
      return cwd;
    }
    return app.getPath('home');
  });

  ipcMain.handle('brexcode:open-folder-dialog', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory'],
      title: 'Open Workspace Folder in BrexCode AI',
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0] ?? null;
  });

  ipcMain.handle('brexcode:list-files', (_event, workspaceRoot: string) => {
    const root = path.resolve(workspaceRoot);
    const ignore = loadWorkspaceIgnoreMatcher(root);
    const files: string[] = [];
    const stack = [root];

    while (stack.length > 0 && files.length < 1500) {
      const dir = stack.pop()!;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        const rel = path.relative(root, full).replace(/\\/g, '/');
        if (ignore.isIgnored(rel) || isSecretRelativePath(rel)) continue;
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (entry.isFile()) {
          files.push(rel);
        }
      }
    }
    files.sort((a, b) => a.localeCompare(b));
    return files;
  });

  ipcMain.handle('brexcode:read-file', (_event, workspaceRoot: string, relativePath: string) => {
    const resolved = resolveWorkspacePath(workspaceRoot, relativePath);
    if (isSecretRelativePath(resolved.relativePath)) {
      throw new Error(`Access denied for secret file: ${resolved.relativePath}`);
    }
    return fs.readFileSync(resolved.absolutePath, 'utf8');
  });

  ipcMain.handle(
    'brexcode:write-file',
    (_event, workspaceRoot: string, relativePath: string, content: string) => {
      const resolved = resolveWorkspacePath(workspaceRoot, relativePath);
      if (isSecretRelativePath(resolved.relativePath)) {
        throw new Error(`Access denied for secret file: ${resolved.relativePath}`);
      }
      fs.mkdirSync(path.dirname(resolved.absolutePath), { recursive: true });
      fs.writeFileSync(resolved.absolutePath, content, 'utf8');
      return { ok: true, relativePath: resolved.relativePath };
    }
  );

  ipcMain.handle(
    'brexcode:run-command',
    async (_event, workspaceRoot: string, command: string, approved: boolean) => {
      const check = classifyShellCommand(command);
      if (check.requiresApproval && !approved) {
        return {
          ok: false,
          requiresApproval: true,
          reasons: check.reasons,
          output: `Approval required (${check.reasons.join(', ')})`,
        };
      }

      const root = path.resolve(workspaceRoot);
      const isWin = process.platform === 'win32';
      const exe = isWin ? 'cmd.exe' : 'sh';
      const args = isWin ? ['/d', '/s', '/c', command] : ['-c', command];

      return new Promise((resolve) => {
        const child = spawn(exe, args, {
          cwd: root,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        let out = '';
        let err = '';
        const timer = setTimeout(() => {
          child.kill();
          resolve({ ok: false, output: `${out}\n${err}\nCommand timed out after 30s`.trim() });
        }, 30000);

        child.stdout.on('data', (d) => {
          out += d.toString();
        });
        child.stderr.on('data', (d) => {
          err += d.toString();
        });
        child.on('close', (code) => {
          clearTimeout(timer);
          resolve({
            ok: code === 0,
            exitCode: code,
            output: [out.trim(), err.trim()].filter(Boolean).join('\n') || `(exit ${code})`,
          });
        });
      });
    }
  );
}

app.whenReady().then(async () => {
  await startEngine();
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', async () => {
  if (aiEngine) {
    await aiEngine.close().catch(() => undefined);
    aiEngine = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
