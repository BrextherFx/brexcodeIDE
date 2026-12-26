# Codebase Indexing & Hybrid Retrieval

## Indexing Pipeline

1. **Workspace Discovery**: Walks project folders honoring `.gitignore`, `.brexcodeignore`, and default exclusions (`node_modules`, `dist`, `target`, `.git`, lockfiles, binaries).
2. **Secret & Sensitive File Exclusion**: Automatically skips `.env*`, PEM/key files, SSH keys, and credential configs so secrets never enter the SQLite index or prompt context.
3. **Incremental Change Detection**: Computes SHA-256 hashes per file; unchanged files are skipped, modified files are re-chunked, and deleted files are pruned cleanly inside SQLite transactions.
4. **Structural Parsing & Chunking**: Uses Tree-sitter AST queries (with deterministic structural fallback) to split files on functions, classes, methods, and declarations while recording `startLine`, `endLine`, `symbolName`, and imports.
5. **Dual Storage (`@brexcode/database`)**:
   - Lexical FTS5 virtual table (`code_chunks_fts`) synced with `code_chunks`.
   - Local vector storage (`embeddings`) with model-version tracking (`embedding_metadata`) to trigger safe re-indexing when embedding models change.

## Hybrid Retrieval (`@brexcode/code-retrieval`)

Queries combine four weighted signals under the configured token budget:

- **Lexical match**: SQLite FTS5 BM25 + fast substring/ripgrep hits for exact symbol names and identifiers.
- **Symbol match**: Direct symbol-name boosting against parsed declarations.
- **Semantic similarity**: Cosine similarity over stored chunk vectors (when embeddings exist).
- **Active context boost**: Prioritizes currently open tabs and nearby files in the active directory.
