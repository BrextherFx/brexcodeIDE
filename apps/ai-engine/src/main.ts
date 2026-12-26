import { createAiEngineServer } from './index.js';

async function main(): Promise<void> {
  const engine = await createAiEngineServer();
  console.log(`[brexcode-ai-engine] listening on http://127.0.0.1:${engine.port}`);

  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, async () => {
      await engine.close();
      process.exit(0);
    });
  }
}

void main();
