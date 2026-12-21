// Loaded with `node --import ./register-gstatic.mjs`; see gstatic-loader.mjs.
import { register } from 'node:module';

register('./gstatic-loader.mjs', import.meta.url);
