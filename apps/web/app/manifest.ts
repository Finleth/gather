import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Gather',
    short_name: 'Gather',
    description: 'Coordinate people, roles, and events across teams.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f8f9f6',
    theme_color: '#456750',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
