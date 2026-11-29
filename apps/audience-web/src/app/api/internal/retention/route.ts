import { timingSafeEqual } from "node:crypto";

import { createAdminClient } from "@/lib/server/supabase-admin";

export const runtime = "nodejs";
export const maxDuration = 60;

const headers = { "Cache-Control": "no-store" };

function isAuthorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  if (!secret || !authorization) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(authorization);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

async function runRetention(request: Request) {
  if (!isAuthorized(request)) return new Response("Unauthorized", { status: 401, headers });

  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("run_event_data_retention").single();
    if (error || !data) throw new Error("database retention");

    const stampPaths = [...data.expired_stamp_paths, ...data.orphaned_stamp_paths];
    const results = await Promise.all([
      stampPaths.length ? admin.storage.from("room-stamps").remove(stampPaths) : null,
      data.orphaned_branding_paths.length
        ? admin.storage.from("room-branding").remove(data.orphaned_branding_paths)
        : null,
    ]);
    if (results.some((result) => result?.error)) throw new Error("storage cleanup");
    if (data.expired_stamp_ids.length) {
      const result = await admin.from("room_stamps").delete().in("id", data.expired_stamp_ids);
      if (result.error) throw new Error("stamp metadata cleanup");
    }

    let removedAnonymousUsers = 0;
    for (let i = 0; i < data.anonymous_user_ids.length; i += 10) {
      const batch = await Promise.all(data.anonymous_user_ids.slice(i, i + 10)
        .map((id) => admin.auth.admin.deleteUser(id)));
      if (batch.some((result) => result.error && result.error.code !== "user_not_found")) {
        throw new Error("anonymous user cleanup");
      }
      removedAnonymousUsers += batch.filter((result) => !result.error).length;
    }

    const summary = {
      deletedComments: data.deleted_comments,
      deletedStampEvents: data.deleted_stamp_events,
      deletedStampFiles: data.expired_stamp_paths.length,
      deletedOrphanedFiles: data.orphaned_stamp_paths.length + data.orphaned_branding_paths.length,
      removedAnonymousUsers,
    };
    console.info("[retention] completed", summary);
    return Response.json(summary, { headers });
  } catch (error) {
    console.error("[retention] failed", error instanceof Error ? error.message : "unknown error");
    return Response.json({ error: "Retention failed" }, { status: 500, headers });
  }
}

export const GET = runRetention;
export const POST = runRetention;
// Next.js normally derives HEAD from GET. Only GET and POST should run the job.
export function HEAD() {
  return new Response(null, { status: 405, headers });
}
