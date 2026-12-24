"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/lib/admin/guard";
import { cleanupOrphans } from "@/lib/admin/services/images";
import { setSetting } from "@/lib/admin/services/settings";
import { expirePublicData, STOREFRONT_TAG } from "@/lib/cache/public-data";
import { getMediaStorage } from "@/lib/media/storage";
import { purgeHelperRows } from "@/lib/usage/cleanup";
import { updateUsage, USAGE_SETTINGS_KEY } from "@/lib/usage/watch";

function refresh() {
  expirePublicData(STOREFRONT_TAG); // the homepage and the 3D store follow the saving mode
  revalidatePath("/admin/usage");
}

const plan = z.enum(["free", "pro"]);

export const usageSettingsAction = adminAction("settings.manage", z.object({ supabase: plan, vercel: plan, saver: z.enum(["auto", "on", "off"]) }), async (i, { sql, actor }) => {
  await setSetting(sql, actor, USAGE_SETTINGS_KEY, i);
  const { saver } = await updateUsage(sql);
  refresh();
  return { ok: true, message: `Saved. The saving mode is ${saver ? "on" : "off"} now.` };
});

export const cleanUpNowAction = adminAction("settings.manage", z.object({}), async (_i, { sql, actor }) => {
  const rows = Object.values(await purgeHelperRows(sql)).reduce((a, b) => a + b, 0);
  let files = 0;
  for (const kind of ["images", "models"] as const) {
    const storage = getMediaStorage(process.env, kind);
    if (storage) files += (await cleanupOrphans(sql, storage, actor)).deleted.length;
  }
  await updateUsage(sql);
  refresh();
  return { ok: true, message: `Removed ${files} unused file${files === 1 ? "" : "s"} and ${rows} old log line${rows === 1 ? "" : "s"}.` };
});
