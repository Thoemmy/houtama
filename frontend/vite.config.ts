import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import Components from "unplugin-vue-components/vite";
import viteCompression from "vite-plugin-compression";
import "vue";

const viteCompressionFilter = /\.(js|mjs|json|css|html|svg)$/i;

// https://vitejs.dev/config/
export default defineConfig({
    server: {
        port: 5000,
    },
    define: {
        "FRONTEND_VERSION": JSON.stringify(process.env.npm_package_version),
    },
    root: "./frontend",
    build: {
        outDir: "../frontend-dist",
    },
    css: {
        preprocessorOptions: {
            scss: {
                // Bootstrap 5 is built on @import and the old global
                // functions; these warnings go away with Bootstrap 6. Other
                // deprecations still show.
                silenceDeprecations: [ "import", "global-builtin", "color-functions", "if-function" ],
            },
        },
    },
    plugins: [
        vue(),
        Components(),
        viteCompression({
            algorithm: "gzip",
            filter: viteCompressionFilter,
        }),
        viteCompression({
            algorithm: "brotliCompress",
            filter: viteCompressionFilter,
        }),
    ],
});
