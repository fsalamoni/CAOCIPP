// Empacota o Conector de PC num arquivo só (public/laboratorio/conector-pc.mjs), com o extrator
// de texto do servidor dentro. Roda antes do `vite build` e do `vite` (prebuild/predev).
import { build } from 'esbuild';
import { fileURLToPath } from 'url';

const aqui = (p) => fileURLToPath(new URL(p, import.meta.url));

await build({
    entryPoints: [aqui('./conector.mjs')],
    outfile: aqui('../../public/laboratorio/conector-pc.mjs'),
    bundle: true, platform: 'node', format: 'esm', target: 'node18', minify: true, legalComments: 'none', logLevel: 'warning',
    // sharp é nativo e só serve a imagens dentro de documentos do Word; o texto não precisa dele.
    external: ['sharp'],
    banner: { js: "#!/usr/bin/env node\nimport { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" },
});
