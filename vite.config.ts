import {defineConfig} from 'vitest/config';

export default defineConfig({
    // Relative paths: the build runs inside the Android app.
    base: './',
    build: {outDir: 'dist', sourcemap: false},
    // Only scan index.html for dependencies. Without this, a cold Vite cache also scans the
    // web copy that `cap sync` puts in android/.
    optimizeDeps: {entries: ['index.html']},
    test: {
        include: ['tests/unit/**/*.test.ts'],
        environment: 'node',
        coverage: {
            provider: 'v8',
            // The pure logic must be fully tested. The screens are covered by the browser tests.
            include: ['src/lib/**/*.ts'],
            thresholds: {lines: 90, functions: 90, branches: 85, statements: 90},
            reporter: ['text-summary', 'html'],
        },
    },
});
