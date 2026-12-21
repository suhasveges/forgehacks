// Lets Node run the browser code in public/js. The browser loads Firebase from gstatic URLs;
// this hook swaps those URLs for the same Firebase version installed in tests/rules/node_modules.
const MAP = {
  'firebase-app.js': 'firebase/app',
  'firebase-auth.js': 'firebase/auth',
  'firebase-firestore.js': 'firebase/firestore',
};
const GSTATIC = /^https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/(firebase-[a-z]+\.js)$/;

export async function resolve(specifier, context, nextResolve) {
  const match = specifier.match(GSTATIC);
  if (match && MAP[match[1]]) return nextResolve(MAP[match[1]], { ...context, parentURL: import.meta.url });
  return nextResolve(specifier, context);
}
