import test from 'node:test';
import assert from 'node:assert/strict';
import { renderSafeMarkdown } from './markdown.js';

test('keeps ordinary markdown formatting', () => {
  const html = renderSafeMarkdown('**Win**\n- shipped [notes](https://example.com)');
  assert.match(html, /<strong>Win<\/strong>/);
  assert.match(html, /<li>shipped <a href="https:\/\/example\.com">notes<\/a><\/li>/);
});

test('shows raw HTML as text instead of running it', () => {
  for (const input of ['<img src=x onerror=alert(1)>', 'text <script>alert(1)</script>', '<div onclick="x()">hi</div>']) {
    const html = renderSafeMarkdown(input);
    assert.doesNotMatch(html, /<(img|script|div)\b/i, input);
    assert.match(html, /&lt;/, input);
  }
});

test('drops script links and images but keeps their text', () => {
  const html = renderSafeMarkdown('[click](javascript:alert(1)) [x](JaVaScRiPt:alert(1)) ![pic](data:text/html,hi)');
  assert.doesNotMatch(html, /javascript:|data:|<a |<img /i);
  assert.match(html, /click/);
  assert.match(html, /pic/);
});
