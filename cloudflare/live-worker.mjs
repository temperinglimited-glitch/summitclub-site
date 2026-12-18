import { DurableObject } from 'cloudflare:workers';
import { createBookingStore } from './store.mjs';
import { createLiveGateway } from './gateway.mjs';
import { liveRuntime } from './runtime.mjs';
import pricing from '../config/pricing.json' with { type: 'json' };
import launch from '../config/live-booking.json' with { type: 'json' };

const settings = { ...pricing, openingDate: launch.openingDate, pricesApproved: launch.pricesApproved };

export class LiveBookingStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.store = createBookingStore(ctx, env, {}, { runtime: liveRuntime(env), settings });
  }
  fetch(request) { return this.store.fetch(request); }
  alarm() { return this.store.alarm(); }
}

export default { fetch: createLiveGateway({ origin: launch.origin }) };
