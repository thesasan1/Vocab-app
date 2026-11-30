import type { MetadataRoute } from 'next';

/** Web app manifest (AGENTS.md §2.14, §16): installable, standalone, opens on the dashboard. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Vocab: learn English vocabulary for good',
    short_name: 'Vocab',
    description: 'A notebook, spaced review and practice that turn words into usable language.',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f9f9fc',
    theme_color: '#3a56c8',
    categories: ['education', 'productivity'],
    lang: 'en',
    dir: 'auto',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Daily Review', short_name: 'Review', url: '/review', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Quick Add', short_name: 'Add', url: '/notebook/new', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
