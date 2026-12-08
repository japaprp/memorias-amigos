import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const script = html.match(/<script\b[^>]*>([\s\S]*?)<\/script>/i)?.[1];
assert.ok(script, 'script de compartilhamento');
const page = 'https://example.invalid/memorias?origem=teste';
function setup(clipboard) {
  const handlers = new Map();
  function element(name, href = '') {
    return { href, addEventListener(event, listener) { handlers.set(name + ':' + event, listener); } };
  }
  const links = {
    '.share .whatsapp': element('whatsapp', 'https://share.example.invalid/?text='),
    '.share .facebook': element('facebook', 'https://share.example.invalid/?u='),
    '.share .instagram': element('instagram')
  };
  const status = { textContent: '' };
  const document = {
    querySelector: (selector) => links[selector],
    getElementById: (id) => { assert.equal(id, 'share-status'); return status; }
  };
  runInNewContext(script, { document, URL, window: { location: { href: page } }, navigator: { clipboard } }, { timeout: 250 });
  return { links, handlers, status };
}

test('compartilhar duas vezes mantém exatamente um endereço', () => {
  const { links, handlers } = setup(undefined);
  for (const [name, parameter] of [['whatsapp','text'], ['facebook','u']]) {
    const click = handlers.get(name + ':click');
    click();
    click();
    assert.equal(new URL(links['.share .' + name].href).searchParams.get(parameter), page);
  }
});

test('cópia aguarda o navegador e tem retorno acessível', async () => {
  assert.match(html, /<button\b[^>]*type="button"[^>]*class="instagram"/i);
  assert.match(html, /id="share-status"[^>]*role="status"/i);
  let finish;
  const copied = [];
  const { handlers, status } = setup({ writeText: (value) => {
    copied.push(value);
    return new Promise((resolve) => { finish = resolve; });
  } });
  const result = handlers.get('instagram:click')();
  assert.equal(status.textContent, '');
  finish();
  await result;
  assert.deepEqual(copied, [page]);
  assert.match(status.textContent, /^Link copiado/);
});

test('cópia indisponível ou recusada orienta a cópia manual', async () => {
  const clipboardOptions = [undefined, { writeText: async () => { throw new Error('sem permissão'); } }];
  for (const clipboard of clipboardOptions) {
    const { handlers, status } = setup(clipboard);
    await handlers.get('instagram:click')();
    assert.match(status.textContent, /Copie o endereço da página na barra do navegador/);
    assert.doesNotMatch(status.textContent, /^Link copiado/);
  }
});
