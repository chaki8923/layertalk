"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LayerTalkClient } from "./client";
import { INITIAL_COMMENT_LIMIT, commentChannelName } from "./constants";
import type { Comment, ConnectionStatus, SortMode } from "./types";
import { onPageVisible } from "./visibility";

const newestFirst = (a: Comment, b: Comment) => b.created_at.localeCompare(a.created_at);

/** id をキーに 2 つのリストを畳む。overlay 側が勝つ。 */
function mergeById(base: Comment[], overlay: Comment[]): Comment[] {
  const map = new Map(base.map((c) => [c.id, c]));
  for (const c of overlay) map.set(c.id, c);
  return [...map.values()].sort(newestFirst);
}

export function sortComments(comments: Comment[], mode: SortMode): Comment[] {
  const copy = [...comments];
  if (mode === "latest") return copy.sort(newestFirst);
  return copy.sort((a, b) => b.likes_count - a.likes_count || newestFirst(a, b));
}

/**
 * 承認済みコメントを演出済みとして登録し、今回だけ演出すべきなら true を返す。
 *
 * status_before_hidden が approved の行は「新規承認」ではなく、承認済み行の
 * 表示復元。接続中の UPDATE でも再接続後の再取得でも、再度は流さない。
 */
export function registerApprovedComment(
  comment: Comment,
  approvedIds: Set<string>,
): boolean {
  if (comment.status !== "approved") return false;
  const shouldAnnounce = !approvedIds.has(comment.id)
    && comment.status_before_hidden !== "approved";
  approvedIds.add(comment.id);
  return shouldAnnounce;
}

/**
 * SUBSCRIBED が返ってから、実際にレプリケーションのフィルタが効き始めるまでの猶予(ms)。
 *
 * 実測: SUBSCRIBED 直後に INSERT すると postgres_changes が届かず、
 * 2秒待ってから INSERT すると届く。この穴を塞ぐため、購読確立の直後と
 * この時間の経過後の2回、取得し直して取りこぼしを回収する。
 */
const RECONCILE_DELAY_MS = 2500;

export type UseCommentsOptions = {
  client: LayerTalkClient | null;
  roomId: string | null;
  /** 新着1件ごとに呼ばれる。presenter 側の演出トリガに使う。 */
  onInsert?: (comment: Comment) => void;
  limit?: number;
  /** Periodically reconcile rows that disappear from the audience’s RLS scope. */
  refreshIntervalMs?: number;
  /** 発表者の承認キュー用にpending/hiddenも保持する。観客はfalse。 */
  includeModerated?: boolean;
  /**
   * 承認待ちの新着1件ごとに呼ばれる（`includeModerated` のときだけ）。演出には使わない。
   * 発表者側が「届いた時点」を知るためのもの（質問スライドの取り置き）。承認されると
   * あらためて `onInsert` が呼ばれる。
   */
  onPending?: (comment: Comment) => void;
};

export type UseCommentsResult = {
  comments: Comment[];
  status: ConnectionStatus;
  loading: boolean;
  error: string | null;
  /** 楽観的追加・ロールバック用。id を指定して upsert する。 */
  upsertLocal: (comment: Comment) => void;
  removeLocal: (id: string) => void;
  /** likes_count をローカルだけ書き換える（RPC の応答を即座に反映する用） */
  patchLikes: (id: string, likesCount: number) => void;
};

/**
 * comments の初期取得 + postgres_changes 購読。
 *
 * 購読を張ってから取得する。逆順にすると、取得〜購読開始の隙間に入ったコメントを
 * どちらの経路でも拾えず、恒久的に取りこぼす。
 */
export function useComments({
  client,
  roomId,
  onInsert,
  onPending,
  limit = INITIAL_COMMENT_LIMIT,
  refreshIntervalMs,
  includeModerated = false,
}: UseCommentsOptions): UseCommentsResult {
  const [comments, setComments] = useState<Comment[]>([]);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // コールバックの同一性でチャンネルを張り直したくないので ref に逃がす。
  const onInsertRef = useRef(onInsert);
  useEffect(() => {
    onInsertRef.current = onInsert;
  }, [onInsert]);
  const onPendingRef = useRef(onPending);
  useEffect(() => {
    onPendingRef.current = onPending;
  }, [onPending]);

  /**
   * 演出を発火済みのコメント id。
   *
   * ⚠️ ここを setComments の更新関数の中で判定してはいけない。
   * React は更新関数を呼び出し時点では実行せず、次のレンダーまで遅延させる。
   * 以前クロージャ変数で「新規かどうか」を受け取ろうとして、
   * onInsert が一度も呼ばれない（＝コメントがオーバーレイに流れない）バグを作った。
   * ref なら React のレンダリング周期に依存せず、その場で同期的に判定できる。
   */
  const seenIdsRef = useRef<Set<string>>(new Set());
  const approvedIdsRef = useRef<Set<string>>(new Set());

  /** 未処理なら記録して true を返す */
  const markSeen = useCallback((id: string) => {
    if (seenIdsRef.current.has(id)) return false;
    seenIdsRef.current.add(id);
    return true;
  }, []);

  const upsertLocal = useCallback(
    (comment: Comment) => {
      // 自分の楽観的追加。Realtime のエコーで演出を二重に走らせないため記録しておく。
      markSeen(comment.id);
      // visibility の復元結果が RPC 応答より後に Realtime で届いても再演出しない。
      // 明示的な approve はここでは登録せず、Realtime UPDATE 側で一度だけ流す。
      if (comment.status === "approved" && comment.status_before_hidden === "approved") {
        approvedIdsRef.current.add(comment.id);
      }
      setComments((prev) => mergeById(prev, [comment]));
    },
    [markSeen],
  );

  const removeLocal = useCallback((id: string) => {
    seenIdsRef.current.delete(id);
    setComments((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const patchLikes = useCallback((id: string, likesCount: number) => {
    setComments((prev) => prev.map((c) => (c.id === id ? { ...c, likes_count: likesCount } : c)));
  }, []);

  useEffect(() => {
    if (!client || !roomId) return;

    let cancelled = false;
    let reconcileTimer: ReturnType<typeof setTimeout> | undefined;
    let firstSubscribe = true;
    let hydrateVersion = 0;
    // 初回の取得が終わったか。終わる前に「見えた」で取り直すと過去ログを流してしまう。
    let hydrated = false;

    // ルームが変わったら演出済みの記録もリセットする
    seenIdsRef.current = new Set();
    approvedIdsRef.current = new Set();
    setComments([]);
    setLoading(true);
    setStatus("connecting");
    setError(null);

    const filter = `room_id=eq.${roomId}`;

    /**
     * @param announce 取得した中の未処理コメントを onInsert に流すか。
     *   初回は false（開始前の投稿を画面に洪水させない）。
     *   再取得は true（購読ギャップで取りこぼした＝本当の新着だけが未処理で残る）。
     */
    const hydrate = async (announce: boolean) => {
      const version = ++hydrateVersion;
      const seenAtStart = refreshIntervalMs ? new Set(seenIdsRef.current) : null;
      const { data, error: fetchError } = await client
        .from("comments")
        .select("*")
        .eq("room_id", roomId)
        .order("created_at", { ascending: false })
        .limit(limit);

      if (cancelled || (refreshIntervalMs && version !== hydrateVersion)) return;

      if (fetchError) {
        setError(fetchError.message);
        setLoading(false);
        return;
      }

      setError(null);
      const rows = data ?? [];

      // markSeen は立てると同時に「初めて見たか」を返すので、ここで控えておく。
      const fresh = rows.filter((row) => markSeen(row.id));
      if (announce) {
        // id は既知でも、切断中に pending -> approved へ変わった可能性がある。
        // approvedIds で状態遷移を判定し、古い順に新規承認だけを流す。
        for (const row of [...rows].reverse()) {
          if (registerApprovedComment(row, approvedIdsRef.current)) {
            onInsertRef.current?.(row);
          }
        }
        // 購読の隙間や凍結中に届いていた承認待ち。INSERT のイベントで拾えなかった分だけが fresh に残る。
        if (includeModerated) {
          for (const row of [...fresh].reverse()) {
            if (row.status === "pending") onPendingRef.current?.(row);
          }
        }
      } else {
        // 初回取得は既存行を演出せず、以後の復元でも再演出しないよう記録する。
        for (const row of rows) {
          if (row.status === "approved") approvedIdsRef.current.add(row.id);
        }
      }

      // Realtime 経由で持っている行の方が新しいので、そちらを上書き側にする。
      const returnedIds = seenAtStart && new Set(rows.map((row) => row.id));
      setComments((live) => mergeById(rows, seenAtStart && returnedIds
        ? live.filter((row) => returnedIds.has(row.id) || !seenAtStart.has(row.id))
        : live));
      setLoading(false);
      hydrated = true;
    };

    const channel = client
      .channel(commentChannelName(roomId))
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "comments", filter },
        ({ new: row }) => {
          const comment = row as Comment;
          if (!includeModerated && comment.status !== "approved") return;
          // 自分の楽観的追加や、hydrate で既に拾った行はここで弾く
          if (!markSeen(comment.id)) return;

          setComments((prev) => [comment, ...prev]);
          if (registerApprovedComment(comment, approvedIdsRef.current)) {
            onInsertRef.current?.(comment);
          } else if (comment.status === "pending") {
            onPendingRef.current?.(comment);
          }
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "comments", filter },
        ({ new: row }) => {
          const comment = row as Comment;
          if (registerApprovedComment(comment, approvedIdsRef.current)) {
            onInsertRef.current?.(comment);
          }
          if (!includeModerated && comment.status !== "approved") {
            setComments((prev) => prev.filter((c) => c.id !== comment.id));
            return;
          }
          setComments((prev) => prev.map((c) => (c.id === comment.id ? { ...c, ...comment } : c)));
        },
      )
      .subscribe((state) => {
        if (cancelled) return;

        if (state === "SUBSCRIBED") {
          setStatus("connected");

          // 初回は既存の投稿を流さない（開始した瞬間に過去ログが洪水しない）。
          // 再接続時は切断中に増えた分だけが未処理で残るので、それは新着として流す。
          const isInitial = firstSubscribe;
          firstSubscribe = false;

          void hydrate(!isInitial);
          clearTimeout(reconcileTimer);
          reconcileTimer = setTimeout(() => void hydrate(true), RECONCILE_DELAY_MS);
        } else if (state === "CHANNEL_ERROR" || state === "TIMED_OUT" || state === "CLOSED") {
          setStatus("disconnected");
        }
      });

    /**
     * 窓（タブ）が見えるようになったら取り直す。
     *
     * **閉じた窓の webview はページごと凍る**（発表者アプリで実測。約 6 秒で止まり、
     * 外から届いたソケットのデータでは起きない）。約 1 分の凍結では、そのあいだの受信は
     * 失われず起きた瞬間にまとめて届いた。長く凍ってソケットが切れれば再接続の `SUBSCRIBED` で
     * 上の取り直しが走るはず（未計測）。**どちらの経路にも頼らない保険**として、見えた瞬間にも
     * 取り直す。スマホのブラウザがバックグラウンドのタブを止めるのも同じ形。
     * 重複は `markSeen` / `registerApprovedComment` / `mergeById` が吸収する。
     */
    const stopWatchingVisibility = onPageVisible(() => {
      if (!hydrated) return;
      void hydrate(true);
    });

    const refreshTimer = refreshIntervalMs
      ? setInterval(() => {
        if (document.visibilityState === "visible") void hydrate(true);
      }, refreshIntervalMs)
      : undefined;

    return () => {
      cancelled = true;
      clearTimeout(reconcileTimer);
      clearInterval(refreshTimer);
      stopWatchingVisibility();
      void client.removeChannel(channel);
    };
  }, [client, roomId, limit, markSeen, includeModerated, refreshIntervalMs]);

  return { comments, status, loading, error, upsertLocal, removeLocal, patchLikes };
}
