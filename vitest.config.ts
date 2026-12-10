import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'e2e/**/*.test.ts'],
    // a CLI run by a test keeps learn's measures here, never in the owner's own cache folder
    env: { VE_CACHE_DIR: join(tmpdir(), 've-test-measure-cache') },
  },
})
