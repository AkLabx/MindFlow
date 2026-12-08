import { waitUntil } from 'cloudflare:workers';
import { createLiveProxyHandler } from './workerCore.js';

export * from './workerCore.js';

export default createLiveProxyHandler({ waitUntil });
