const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const ts = require('../frontend/node_modules/typescript');

function load(path, dependencies, env = {}) {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(source, {
    exports, require: name => dependencies[name], process: { env }, URL, Buffer,
  });
  return exports;
}

const key = crypto.randomBytes(32);
const env = {
  BOOKING_MESSAGE_KEY: key.toString('base64'),
  NEXT_PUBLIC_SUPABASE_URL: 'https://example.test',
  SUPABASE_SERVICE_ROLE_KEY: 'test-only',
};
const encryption = load('frontend/lib/booking-message-crypto.ts', { 'node:crypto': crypto }, env);
const id = '8a27ed85-d1af-48fd-9fdd-a01d3a64c81a';
const context = { booking: 12, sender: 'driver', id };
const text = 'Can I arrive at 10?';
const sealed = encryption.sealBookingMessage(key, text, context);
assert.equal(encryption.openBookingMessage(key, sealed, context), text);
assert.notEqual(encryption.sealBookingMessage(key, text, context), sealed);
assert.throws(() => encryption.openBookingMessage(crypto.randomBytes(32), sealed, context));
assert.throws(() => encryption.openBookingMessage(key, sealed, { ...context, booking: 13 }));
const damaged = Buffer.from(sealed, 'base64');
damaged[damaged.length - 1] ^= 1;
assert.throws(() => encryption.openBookingMessage(key, damaged.toString('base64'), context));

let currentUser = 'driver';
const rows = new Map();
const route = load('frontend/app/api/booking-messages/route.ts', {
  '@/lib/booking-message-crypto': encryption,
  '@/lib/partner-server': {
    json: (body, status = 200) => Response.json(body, { status }),
    uuid: value => value === id,
  },
  '@/lib/platform-server': {
    platformSession: async () => {
      if (!currentUser) throw new Response(null, { status: 401 });
      return { user: { id: currentUser } };
    },
    platformFailure: error => error instanceof Response ? error : Response.json({}, { status: 503 }),
  },
  '@supabase/supabase-js': {
    createClient: () => ({
      async rpc(name, args) {
        assert.equal(name, 'booking_message_exchange');
        if (!['driver', 'owner'].includes(args.actor)) return { error: { code: '42501' } };
        assert.equal(args.reservation, 12);
        if (args.message_id && !rows.has(args.message_id)) {
          assert.equal(args.text, undefined);
          assert.ok(!args.ciphertext.includes(text));
          rows.set(args.message_id, {
            id: args.message_id, sender_id: args.actor, sealed_body: args.ciphertext,
            created_at: '2026-12-02T12:00:00.000Z',
          });
        }
        return { data: [...rows.values()] };
      },
    }),
  },
}, env);
const endpoint = 'https://example.test/api/booking-messages?booking=12';
const send = () => new Request(endpoint, { method: 'POST', body: JSON.stringify({ text, id }) });

(async () => {
  const sent = await route.POST(send());
  assert.equal(sent.status, 200);
  assert.equal((await sent.json()).messages[0].fromMe, true);
  assert.equal((await route.POST(send())).status, 200);
  assert.equal(rows.size, 1);
  currentUser = 'owner';
  const received = await (await route.GET(new Request(endpoint))).json();
  assert.equal(received.messages[0].text, text);
  assert.equal(received.messages[0].fromMe, false);
  currentUser = 'unrelated';
  assert.equal((await route.GET(new Request(endpoint))).status, 403);
  currentUser = null;
  assert.equal((await route.GET(new Request(endpoint))).status, 401);
  console.log('Booking message encryption and API checks passed.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
