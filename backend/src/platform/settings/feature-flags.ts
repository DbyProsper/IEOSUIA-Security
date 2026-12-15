export interface FeatureFlagSettings {
  /** Flag keys recognized by the application, independent of organization settings. */
  readonly knownFlags: ReadonlySet<string>;
  readonly overridesByOrganization: ReadonlyMap<string, ReadonlyMap<string, boolean>>;
}

/** Flags are opt-in. The caller supplies the organization from its resolved scope. */
export function isFeatureEnabled(
  settings: FeatureFlagSettings,
  organizationId: string,
  flag: string,
): boolean {
  return settings.knownFlags.has(flag)
    && settings.overridesByOrganization.get(organizationId)?.get(flag) === true;
}
