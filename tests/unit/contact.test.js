// The Terms and Privacy pages must give both team emails for questions and support.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

for (const page of ['terms.html', 'privacy.html']) {
  test(`${page} lists both team emails as mailto links`, () => {
    const html = readFileSync(new URL(`../../public/${page}`, import.meta.url), 'utf8');
    for (const email of ['suhasveges@gmail.com', 'shlokckansara@gmail.com']) {
      assert.ok(html.includes(`href="mailto:${email}"`), `${page} is missing ${email}`);
    }
  });
}
