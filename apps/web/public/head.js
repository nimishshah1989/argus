/* global document, location, matchMedia */
// Runs before first paint, from a file and not inline, so the Content-Security-Policy in index.html can keep
// script-src to 'self' with no 'unsafe-inline' and no hashes to keep in step.

// Two apps from one site: the address you install from decides which one (floor or desk).
document.head.insertAdjacentHTML(
  'beforeend',
  '<link rel="manifest" href="/manifest-' +
    (location.pathname.indexOf('/desk') === 0 ? 'desk' : 'floor') +
    '.webmanifest" />',
);

// Set the phone's dark setting before first paint on the floor and desk, so a dark phone never flashes light.
if (/^\/(floor|desk)/.test(location.pathname) && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = 'dark';
