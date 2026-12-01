import node from '@sveltejs/adapter-node';
import vercel from '@sveltejs/adapter-vercel';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwind from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    tailwind(),
    sveltekit({ adapter: process.env.VERCEL === '1' ? vercel({ runtime: 'nodejs24.x' }) : node() })
  ]
});
