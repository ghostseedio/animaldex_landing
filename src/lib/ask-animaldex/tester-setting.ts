// Ported from the apps' supabase/functions/_shared/tester-setting.ts: keep the two in step.

/** What the lookup needs of a Supabase client. */
type ProfileReader = {
  from(table: "profiles"): {
    select(columns: string): {
      eq(column: string, value: string): { maybeSingle(): PromiseLike<{ data: { is_dev_tester?: boolean | null } | null }> };
    };
  };
};

/**
 * Whether a server setting is on for this person: "true" for everybody, "testers" for accounts with
 * profiles.is_dev_tester, anything else for nobody. Only "testers" costs a read; one that fails means not on.
 */
export async function settingIncludes(admin: unknown, userId: string | null | undefined, setting: string | undefined): Promise<boolean> {
  const said = setting?.trim().toLowerCase();
  if (said === "true") return true;
  if (said !== "testers" || !admin || !userId) return false;
  try {
    const { data } = await (admin as ProfileReader).from("profiles").select("is_dev_tester").eq("id", userId).maybeSingle();
    return data?.is_dev_tester === true;
  } catch {
    console.warn("is_dev_tester lookup failed");
    return false;
  }
}
