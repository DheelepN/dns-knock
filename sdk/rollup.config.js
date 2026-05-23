import typescript from '@rollup/plugin-typescript';

const external = ['react'];

const tsPlugin = () => typescript({ tsconfig: './tsconfig.json', sourceMap: false });

export default [
  // Core — ESM
  {
    input: 'src/index.ts',
    external,
    plugins: [tsPlugin()],
    output: {
      file: 'dist/index.esm.js',
      format: 'es',
    },
  },
  // Core — CJS
  {
    input: 'src/index.ts',
    external,
    plugins: [tsPlugin()],
    output: {
      file: 'dist/index.cjs.js',
      format: 'cjs',
      exports: 'named',
    },
  },
  // React hook — ESM
  {
    input: 'src/react.ts',
    external: [...external, './index', '../index'],
    plugins: [tsPlugin()],
    output: {
      file: 'dist/react/index.esm.js',
      format: 'es',
    },
  },
  // React hook — CJS
  {
    input: 'src/react.ts',
    external: [...external, './index', '../index'],
    plugins: [tsPlugin()],
    output: {
      file: 'dist/react/index.cjs.js',
      format: 'cjs',
      exports: 'named',
    },
  },
  // Server — ESM
  {
    input: 'src/server.ts',
    plugins: [tsPlugin()],
    output: {
      file: 'dist/server/index.esm.js',
      format: 'es',
    },
  },
  // Server — CJS
  {
    input: 'src/server.ts',
    plugins: [tsPlugin()],
    output: {
      file: 'dist/server/index.cjs.js',
      format: 'cjs',
      exports: 'named',
    },
  },
];
