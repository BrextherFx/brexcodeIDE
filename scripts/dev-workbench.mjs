import { createAiEngineServer } from '../apps/ai-engine/dist/index.js';

const engine = await createAiEngineServer();
console.log(`[BrexCode] AI Engine running on http://127.0.0.1:${engine.port}`);
console.log('[BrexCode] Start Code OSS or preview apps/ai-sidebar-ui against this endpoint.');
