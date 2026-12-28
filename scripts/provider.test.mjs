import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inventoryAI } from '../server/providers.mjs';
import { productSchema } from '../server/vision-schema.mjs';

const image = { data: Buffer.from('product-reference'), mime: 'image/webp' };
const sample = { name: 'Hand saw' };
const encoded = image.data.toString('base64');

test('OpenAI sends structured image content and the exact reference file to edits', async t => {
  const adapter = inventoryAI({ OPENAI_API_KEY: 'fixture' });
  const calls = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/chat/completions')) {
      const body = JSON.parse(options.body);
      assert.equal(body.response_format.json_schema.strict, true);
      assert.deepEqual(body.response_format.json_schema.schema, productSchema);
      assert(body.messages[0].content[1].image_url.url.endsWith(encoded));
      return Response.json({ choices: [{ message: { content: JSON.stringify(sample) } }] });
    }
    assert(url.endsWith('/images/edits'));
    const ref = options.body.get('image[]');
    assert.deepEqual(Buffer.from(await ref.arrayBuffer()), image.data);
    assert.match(options.body.get('prompt'), /#F4F6F8/);
    return Response.json({ data: [{ b64_json: encoded }] });
  });
  assert.deepEqual(await adapter.analyze([image], 'test', productSchema), sample);
  assert.deepEqual(await adapter.clean(image), image.data);
  assert.equal(calls.mock.callCount(), 2);
});

test('Gemini sends structured content, edits a reference, and never sends a receipt as a product image', async t => {
  const adapter = inventoryAI({ GEMINI_API_KEY: 'fixture' });
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert(url.endsWith(':generateContent'));
    const body = JSON.parse(options.body);
    requests.push(body.contents[0].parts);
    const json = body.generationConfig.responseJsonSchema;
    const parts = json ? [{ text: JSON.stringify(sample) }] : [{ inlineData: { mimeType: image.mime, data: encoded } }];
    return Response.json({ candidates: [{ content: { parts } }] });
  });
  assert.deepEqual(await adapter.analyze([image], 'test', productSchema), sample);
  assert.deepEqual(await adapter.clean(image), image.data);
  assert.deepEqual(await adapter.preview('Folding saw'), image.data);
  assert.equal(requests[1][1].inlineData.data, encoded);
  assert.equal(requests[2].length, 1);
  assert.match(requests[2][0].text, /illustrative/);
});
