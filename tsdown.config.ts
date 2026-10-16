/** Build the host plugin artifact (self-contained ESM bundle). */
import { defineConfig, type UserConfig } from 'tsdown'

const ID = '@huanlin/dsh-plugin-export-session'

// Every `@deepseek-ai/*` import in the source is type-only (erased at build),
// and schemastery bundles in like the reference host half, so the artifact
// resolves nothing from the profile's node_modules at runtime.
const host: UserConfig = {
  name: ID,
  entry: { index: 'src/index.ts' },
  outDir: 'lib',
  format: ['esm'],
  platform: 'node',
  target: 'es2024',
  fixedExtension: false,
  dts: false,
  clean: true,
}

export default defineConfig([host])
