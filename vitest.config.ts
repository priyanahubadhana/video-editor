import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'e2e/**/*.test.ts'],
    // at most two test files at once: the e2e files render real video with ffmpeg (which already uses every core), and four renders at once
    // on a 4-core machine pushed a 1080p zoom render past its limit (CLAUDE.md: one heavy render at a time)
    maxWorkers: 2,
    // a CLI run by a test keeps learn's measures here, never in the owner's own cache folder
    env: { VE_CACHE_DIR: join(tmpdir(), 've-test-measure-cache') },
  },
})
