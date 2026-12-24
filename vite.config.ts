/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src',
  base: './', // 레포 이름이 정해지기 전이라 상대 경로로 둔다
  server: { host: true, port: 5190, strictPort: true },
  build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 6000 },
  test: {
    environment: 'node',
    include: ['**/*.test.ts'],
    maxWorkers: 10, // 로컬 PC 코어의 절반까지만 쓴다
  },
});
