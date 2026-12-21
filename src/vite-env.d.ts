/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_MODE?: 'http' | 'mock';
  /** Set to '0' to disable automatic daily FX fetch (deterministic tests). */
  readonly VITE_FX_AUTO?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
