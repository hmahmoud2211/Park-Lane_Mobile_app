import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';

/**
 * LEGAL_HEALTH_SECTIONS=0: while no app anyone uses offers Health Passport or the clinic (the App Store and Google
 * Play builds leave them out), /privacy and /account/delete say nothing about them, and still describe the rest.
 * The default (shown) is tested with the other public pages in account-deletion.test.ts.
 */

Object.assign(process.env, {
  DATA_DIR: mkdtempSync(join(tmpdir(), 'ems-legal-')),
  LEGAL_OPERATOR_NAME: 'Test Operator',
  LEGAL_CONTACT_EMAIL: 'privacy@example.com',
  PRIVACY_POLICY_DATE: '2026-12-07',
  LEGAL_HEALTH_SECTIONS: '0',
});

const { servePublic } = await import('../src/public/serve.ts');

/** Serves one public page into a stand-in response and returns its body. */
function page(path: string): string {
  let body = '';
  const res = {
    writeHead: () => res,
    end: (chunk?: Buffer) => {
      body = chunk ? chunk.toString('utf8') : '';
      return res;
    },
  };
  assert.equal(servePublic(path, 'GET', res as unknown as ServerResponse), true, path);
  return body;
}

const HEALTH_WORDS = /health passport|clinic|medical|doctor|elevenlabs|gemini|anthropic/i;

describe('the public pages without Health Passport and the clinic', () => {
  test('the privacy policy leaves out every health part and keeps the rest', () => {
    const policy = page('/privacy');
    assert.doesNotMatch(policy, HEALTH_WORDS);
    assert.doesNotMatch(policy, /<!--\/?health-->|\{\{/);
    assert.doesNotMatch(policy, /Draft: the operator/);
    assert.match(policy, /Operated by Test Operator/);
    assert.match(policy, /<h3>Family Circle \(optional\)<\/h3>/);
    assert.match(policy, /OpenAI/);
    // The sentences that had a health part in the middle still read as whole sentences.
    assert.match(policy, /Some parts described here \(parking\) are not in every version/);
    assert.match(policy, /in the assistant\), we store/);
    assert.match(policy, /Upcoming visitor passes, amenity bookings and parking bookings you made are cancelled/);
    assert.match(policy, /not meant to be used by children on their own\.<\/p>/);
  });

  test('the account deletion page leaves out the health lines and names Family Circle', () => {
    const deletion = page('/account/delete');
    assert.doesNotMatch(deletion, HEALTH_WORDS);
    assert.doesNotMatch(deletion, /<!--\/?health-->/);
    assert.match(deletion, /Your place in your Family Circles, your saved location and your location history/);
  });
});
