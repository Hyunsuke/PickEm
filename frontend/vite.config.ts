import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    sveltekit({
      compilerOptions: {
        // Force runes mode for the project, except for libraries. Can be removed in svelte 6.
        runes: ({ filename }) =>
          filename.split(/[/\\]/).includes('node_modules') ? undefined : true,
      },

      // Site 100 % navigateur (ssr = false) : construit en fichiers statiques dans build/,
      // servis par l'API en production (voir backend/src/index.ts et Dockerfile).
      // fallback : toute adresse inconnue renvoie index.html, le routeur du site prend le relais.
      adapter: adapter({ fallback: 'index.html' }),
    }),
  ],
});
