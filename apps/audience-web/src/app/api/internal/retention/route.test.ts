import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { admin, createAdminClient } = vi.hoisted(() => {
  const admin = {
    rpc: vi.fn(),
    from: vi.fn(),
    storage: { from: vi.fn() },
    auth: { admin: { deleteUser: vi.fn() } },
  };
  return { admin, createAdminClient: vi.fn(() => admin) };
});
vi.mock("@/lib/server/supabase-admin", () => ({ createAdminClient }));

import { GET, HEAD, POST } from "./route";

const secret = "test-retention-secret";
const request = (method: string, token?: string) => new Request("http://localhost/api/internal/retention", {
  method,
  headers: token ? { Authorization: `Bearer ${token}` } : {},
});

describe("scheduled retention", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("CRON_SECRET", secret);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("rejects requests without a valid secret before accessing Supabase", async () => {
    expect((await GET(request("GET"))).status).toBe(401);
    expect((await POST(request("POST", "wrong-retention-key"))).status).toBe(401);
    expect(HEAD().status).toBe(405);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("keeps a stamp row for retry if its file could not be removed", async () => {
    const batch = {
      deleted_comments: 1,
      deleted_stamp_events: 2,
      expired_stamp_ids: ["stamp"],
      expired_stamp_paths: ["room/stamp.png"],
      orphaned_stamp_paths: [],
      orphaned_branding_paths: [],
      anonymous_user_ids: [],
    };
    admin.rpc.mockReturnValue({ single: async () => ({ data: batch, error: null }) });
    const remove = vi.fn()
      .mockResolvedValueOnce({ error: { message: "Storage unavailable" } })
      .mockResolvedValueOnce({ error: null });
    admin.storage.from.mockReturnValue({ remove });
    const deleteRows = vi.fn().mockReturnValue({ in: async () => ({ error: null }) });
    admin.from.mockReturnValue({ delete: deleteRows });

    expect((await GET(request("GET", secret))).status).toBe(500);
    expect(deleteRows).not.toHaveBeenCalled();
    const retry = await POST(request("POST", secret));
    expect(retry.status).toBe(200);
    expect(retry.headers.get("Cache-Control")).toBe("no-store");
    expect(await retry.json()).toMatchObject({ deletedComments: 1, deletedStampFiles: 1 });
    expect(deleteRows).toHaveBeenCalledOnce();
  });
});
