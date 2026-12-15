import { strict as assert } from 'node:assert';
import { it } from 'node:test';
import { isFeatureEnabled, type FeatureFlagSettings } from './feature-flags.js';

const flag = 'synthetic.unsafe-feature';
const knownFlags = new Set([flag]);

it('disables a known unsafe flag when the organization has no setting for it', () => {
  const settings: FeatureFlagSettings = {
    knownFlags,
    overridesByOrganization: new Map([['company-a', new Map<string, boolean>()]]),
  };

  assert.equal(isFeatureEnabled(settings, 'company-a', flag), false);
});

it('enables an opted-in company without enabling the flag for another company', () => {
  const settings: FeatureFlagSettings = {
    knownFlags,
    overridesByOrganization: new Map([['company-a', new Map([[flag, true]])]]),
  };

  assert.equal(isFeatureEnabled(settings, 'company-a', flag), true);
  assert.equal(isFeatureEnabled(settings, 'company-b', flag), false);
});

it('disables an unknown flag even when the organization has an enabled override for it', () => {
  const unknown = 'synthetic.unregistered-feature';
  const settings: FeatureFlagSettings = {
    knownFlags,
    overridesByOrganization: new Map([['company-a', new Map([[unknown, true]])]]),
  };

  assert.equal(isFeatureEnabled(settings, 'company-a', unknown), false);
});
