import { defineConfig } from 'vitest/config';
import { viteSingleFile } from 'vite-plugin-singlefile';

// "artifact" 모드: 디렉터가 클릭 한 번으로 열 수 있도록 HTML 파일 하나로 묶는다.
export default defineConfig(({ mode }) => ({
  base: './',
  // 견본 파일 빌드용: vite build --mode artifact-dusk → 주소에 ?look= 가 없을 때 해 질 녘 견본으로 시작 (작업 2-7)
  define: { __DEFAULT_LOOK__: JSON.stringify(mode.endsWith('-dusk') ? 'dusk' : '') },
  plugins: mode.startsWith('artifact') ? [viteSingleFile()] : [],
  build: {
    outDir: mode.startsWith('artifact') ? 'dist-artifact' : 'dist',
    emptyOutDir: true,
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
  },
}));
