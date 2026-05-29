const AUTH_MODAL = document.getElementById("auth-modal");
const NICKNAME_INPUT = document.getElementById("nickname-input");
const START_BUTTON = document.getElementById("start-button");
const AUTH_ERROR = document.getElementById("auth-error");
const FEED_CONTAINER = document.getElementById("feed-container");
const FEED_MISSION = document.getElementById("feed-mission");
const STREAK_BANNER = document.getElementById("streak-banner");
const FEED_SCROLL_SPACER = document.getElementById("feed-scroll-spacer");
const FEED_MAX_METERS = 8000;
const FEED_PX_PER_METER = 1000;
const FEED_PAGE_SIZE = 6;
const FEED_SCROLL_STORAGE_KEY = "scroll_distance_m";
const FEED_SCROLL_TIME_KEY = "scroll_time_min";
const FEED_RECORD_ID_KEY = "live_record_id";
const FEED_DAILY_TIME_LIMIT_KEY = "daily_time_limit_min";
const FEED_DAILY_RESET_KEY = "daily_reset_kst";
const FEED_COMMENTS_LIMIT = 3;
const FEED_LIKES_STORAGE_PREFIX = "liked_records_";

let feedPage = 0;
let feedHasMore = true;
let feedLoading = false;
let feedObserver = null;
let feedSentinel = null;
let feedScrollMeters = 0;
let feedSessionStartedAt = Date.now();
let feedBaseTimeMin = 0;
let feedLiveSaveTimer = null;
let feedLiveRecordId = localStorage.getItem(FEED_RECORD_ID_KEY);
let feedScrollInitialized = false;
let feedLastSaveAt = 0;
let feedHasScrolled = false;
let feedScrollLoadReady = false;
let feedVerifiedUserId = null;
let feedTimeTicker = null;

function getKstDateKey() {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

function getClient() {
  return window.supabaseClient || window.db;
}

function getRecordsApi() {
  return window.recordsApi;
}

function getLikedStorageKey(userId) {
  return `${FEED_LIKES_STORAGE_PREFIX}${userId}`;
}

function getLikedRecords(userId) {
  if (!userId) return new Set();
  const raw = localStorage.getItem(getLikedStorageKey(userId));
  if (!raw) return new Set();
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed);
  } catch {
    return new Set();
  }
}

function setLikedRecords(userId, recordsSet) {
  if (!userId) return;
  const values = Array.from(recordsSet);
  localStorage.setItem(getLikedStorageKey(userId), JSON.stringify(values));
}

function isRecordLiked(recordId) {
  const userId = localStorage.getItem("user_id");
  if (!userId) return false;
  return getLikedRecords(userId).has(recordId);
}

async function ensureActiveUser() {
  const userId = localStorage.getItem("user_id");
  if (!userId) {
    showAuthModal();
    return null;
  }

  if (feedVerifiedUserId === userId) return userId;

  const client = getClient();
  if (!client) return null;

  const { data, error } = await client.from("users").select("id").eq("id", userId).single();
  if (error || !data) {
    showAuthModal();
    return null;
  }

  feedVerifiedUserId = userId;
  return userId;
}

function showAuthModal() {
  if (!AUTH_MODAL) return;
  AUTH_MODAL.classList.remove("hidden");
  document.body.classList.add("modal-open");
}

function hideAuthModal() {
  if (!AUTH_MODAL) return;
  AUTH_MODAL.classList.add("hidden");
  document.body.classList.remove("modal-open");
}

function setFeedScrollLength() {
  if (!FEED_SCROLL_SPACER) return;
  FEED_SCROLL_SPACER.style.height = `${FEED_MAX_METERS * FEED_PX_PER_METER}px`;
}

function getStoredNumber(key) {
  const value = Number(localStorage.getItem(key));
  return Number.isFinite(value) ? value : 0;
}

function resetFeedProgressIfNeeded() {
  const todayKey = getKstDateKey();
  const storedKey = localStorage.getItem(FEED_DAILY_RESET_KEY);
  if (storedKey === todayKey) return;

  localStorage.setItem(FEED_DAILY_RESET_KEY, todayKey);
  localStorage.removeItem(FEED_SCROLL_STORAGE_KEY);
  localStorage.removeItem(FEED_SCROLL_TIME_KEY);
  localStorage.removeItem(FEED_RECORD_ID_KEY);
  feedLiveRecordId = null;
  feedScrollMeters = 0;
  feedBaseTimeMin = 0;
  feedSessionStartedAt = Date.now();
  feedHasScrolled = false;
  updateStoredFeedState();
}

function getDailyTimeLimit() {
  const value = Number(localStorage.getItem(FEED_DAILY_TIME_LIMIT_KEY));
  if (!Number.isFinite(value) || value <= 0) return null;
  return value;
}

function getFeedScrollTimeMin() {
  const elapsed = (Date.now() - feedSessionStartedAt) / 60000;
  let total = feedBaseTimeMin + elapsed;
  const limit = getDailyTimeLimit();
  if (limit) {
    total = Math.min(total, limit);
  }
  return Number(total.toFixed(2));
}

function updateStoredFeedState() {
  localStorage.setItem(FEED_SCROLL_STORAGE_KEY, feedScrollMeters.toFixed(2));
  localStorage.setItem(FEED_SCROLL_TIME_KEY, getFeedScrollTimeMin().toFixed(2));
}

function tickFeedTime() {
  updateStoredFeedState();
  if (localStorage.getItem("user_id")) {
    scheduleFeedSave();
  }
}

function startFeedTimeTicker() {
  if (feedTimeTicker) return;
  feedTimeTicker = setInterval(() => {
    tickFeedTime();
  }, 15000);
}

function stopFeedTimeTicker() {
  if (!feedTimeTicker) return;
  clearInterval(feedTimeTicker);
  feedTimeTicker = null;
}

function finalizeFeedTime() {
  tickFeedTime();
}

async function ensureFeedLiveRecord(userId) {
  if (feedLiveRecordId) return feedLiveRecordId;

  const storedId = localStorage.getItem(FEED_RECORD_ID_KEY);
  if (storedId) {
    feedLiveRecordId = storedId;
    return storedId;
  }

  const recordsApi = getRecordsApi();
  if (!recordsApi) return null;

  const { data, error } = await recordsApi.createRecord({
    user_id: userId,
    scroll_meters: feedScrollMeters,
    distance_m: feedScrollMeters,
    scroll_time_min: getFeedScrollTimeMin(),
    visualization_text: getEverestCaption(feedScrollMeters),
    is_shared: false,
  });

  if (error) {
    console.error("피드 스크롤 저장 시작 실패:", error);
    return null;
  }

  feedLiveRecordId = data.id;
  localStorage.setItem(FEED_RECORD_ID_KEY, data.id);
  return data.id;
}

async function saveFeedProgress() {
  const userId = localStorage.getItem("user_id");
  if (!userId) return;

  const recordsApi = getRecordsApi();
  if (!recordsApi) return;

  const recordId = await ensureFeedLiveRecord(userId);
  if (!recordId) {
    const created = await recordsApi.createRecord({
      user_id: userId,
      scroll_meters: feedScrollMeters,
      distance_m: feedScrollMeters,
      scroll_time_min: getFeedScrollTimeMin(),
      visualization_text: getEverestCaption(feedScrollMeters),
      is_shared: false,
    });
    if (created?.data?.id) {
      feedLiveRecordId = created.data.id;
      localStorage.setItem(FEED_RECORD_ID_KEY, created.data.id);
    }
    return;
  }

  const payload = {
    scroll_meters: feedScrollMeters,
    distance_m: feedScrollMeters,
    scroll_time_min: getFeedScrollTimeMin(),
    visualization_text: getEverestCaption(feedScrollMeters),
  };

  const { data, error } = await recordsApi.updateRecordById(recordId, payload, userId);
  if (!data || error) {
    console.error("피드 스크롤 저장 실패:", error);
    localStorage.removeItem(FEED_RECORD_ID_KEY);
    feedLiveRecordId = null;
    const created = await recordsApi.createRecord({
      user_id: userId,
      ...payload,
      is_shared: false,
    });
    if (created?.data?.id) {
      feedLiveRecordId = created.data.id;
      localStorage.setItem(FEED_RECORD_ID_KEY, created.data.id);
    }
  }
}

function scheduleFeedSave() {
  const now = Date.now();
  const elapsed = now - feedLastSaveAt;
  const remaining = 1200 - elapsed;

  if (elapsed >= 1200) {
    if (feedLiveSaveTimer) {
      clearTimeout(feedLiveSaveTimer);
      feedLiveSaveTimer = null;
    }
    feedLastSaveAt = now;
    saveFeedProgress();
    return;
  }

  if (feedLiveSaveTimer) return;
  feedLiveSaveTimer = setTimeout(() => {
    feedLiveSaveTimer = null;
    feedLastSaveAt = Date.now();
    saveFeedProgress();
  }, Math.max(remaining, 0));
}

function shouldLoadMore() {
  if (feedLoading || !feedHasMore) return false;
  const scrollBottom = window.scrollY + window.innerHeight;
  const docHeight = document.documentElement.scrollHeight;
  return docHeight - scrollBottom < 240;
}

function onFeedScroll() {
  const meters = Number((window.scrollY / 1000).toFixed(2));
  feedScrollMeters = Math.min(meters, FEED_MAX_METERS);
  if (feedScrollMeters > 0) feedHasScrolled = true;
  updateStoredFeedState();
  if (localStorage.getItem("user_id") && feedHasScrolled) {
    scheduleFeedSave();
  }
}

function initFeedScrollTracking() {
  if (feedScrollInitialized) return;
  feedScrollInitialized = true;
  feedSessionStartedAt = Date.now();
  feedBaseTimeMin = getStoredNumber(FEED_SCROLL_TIME_KEY);
  const storedMeters = getStoredNumber(FEED_SCROLL_STORAGE_KEY);
  if (storedMeters) feedScrollMeters = storedMeters;
  window.addEventListener("scroll", onFeedScroll, { passive: true });
  window.addEventListener("beforeunload", () => {
    finalizeFeedTime();
    stopFeedTimeTicker();
  });
  startFeedTimeTicker();
  onFeedScroll();
}

function resetFeedState() {
  feedPage = 0;
  feedHasMore = true;
  feedLoading = false;
  feedScrollLoadReady = false;
  if (FEED_CONTAINER) FEED_CONTAINER.innerHTML = "";
}

function ensureFeedSentinel() {
  if (!FEED_CONTAINER || feedSentinel) return;
  const sentinel = document.createElement("div");
  sentinel.id = "feed-sentinel";
  sentinel.setAttribute("aria-hidden", "true");
  sentinel.style.height = "1px";
  FEED_CONTAINER.after(sentinel);
  feedSentinel = sentinel;
}

function setupFeedObserver() {
  ensureFeedSentinel();
  if (!feedSentinel) return;

  if (feedObserver) feedObserver.disconnect();
  if (!("IntersectionObserver" in window)) return;

  feedObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) loadSharedFeedPage();
      });
    },
    { rootMargin: "200px" }
  );

  feedObserver.observe(feedSentinel);
}

function clearAuthQuery() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("auth")) return;
  url.searchParams.delete("auth");
  window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
}

async function syncStoredUser() {
  const userId = localStorage.getItem("user_id");
  if (!userId) return null;

  const client = getClient();
  if (!client) return null;

  const { data, error } = await client
    .from("users")
    .select("id, nickname")
    .eq("id", userId)
    .single();

  if (error || !data) {
    localStorage.removeItem("user_id");
    localStorage.removeItem("nickname");
    localStorage.removeItem(FEED_SCROLL_STORAGE_KEY);
    localStorage.removeItem(FEED_SCROLL_TIME_KEY);
    localStorage.removeItem(FEED_RECORD_ID_KEY);
    return null;
  }

  localStorage.setItem("user_id", data.id);
  if (data.nickname) localStorage.setItem("nickname", data.nickname);
  return data;
}

function setAuthError(message) {
  if (!AUTH_ERROR) return;
  if (!message) {
    AUTH_ERROR.classList.add("hidden");
    AUTH_ERROR.textContent = "";
    return;
  }
  AUTH_ERROR.textContent = message;
  AUTH_ERROR.classList.remove("hidden");
}

function getRelativeTimeLabel(value) {
  if (!value) return "방금 전";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "방금 전";

  const diffMs = Date.now() - date.getTime();
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diffMs < minute) return "방금 전";
  if (diffMs < hour) return `${Math.floor(diffMs / minute)}분 전`;
  if (diffMs < day) return `${Math.floor(diffMs / hour)}시간 전`;
  return `${Math.floor(diffMs / day)}일 전`;
}

function escapeHtml(text) {
  return String(text ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function moodLabel(x, y) {
  if (x === null || x === undefined || y === null || y === undefined) return "";
  const xLabel = Number(x) >= 50 ? "활기" : "피곤";
  const yLabel = Number(y) >= 50 ? "행복" : "우울";
  return `${xLabel} · ${yLabel}`;
}

function renderCommentItems(comments) {
  if (!Array.isArray(comments) || comments.length === 0) return "";
  return comments
    .slice(0, FEED_COMMENTS_LIMIT)
    .map((comment) => {
      const nickname = comment.users?.nickname || "익명";
      const timeLabel = getRelativeTimeLabel(comment.created_at);
      return `
        <div class="feed-card__comment">
          <span class="feed-card__comment-name">${escapeHtml(nickname)}</span>
          <span class="feed-card__comment-content">${escapeHtml(comment.content)}</span>
          <span class="feed-card__comment-time">${escapeHtml(timeLabel)}</span>
        </div>
      `;
    })
    .join("");
}

function renderComments(comments) {
  const items = renderCommentItems(comments);
  return `
    <div class="feed-card__comments" data-role="comments">
      ${items}
    </div>
  `;
}

function renderFeedCard(record) {
  const nickname = record.users?.nickname || "익명 사용자";
  const createdAt = getRelativeTimeLabel(record.created_at);
  const meters = getRecordMeters(record);
  const caption = record.visualization_text || getEverestCaption(meters);
  const moodBefore =
    record.mood_before ||
    moodLabel(record.mood_before_x, record.mood_before_y) ||
    "기분 시작";
  const moodAfter =
    record.mood_after ||
    moodLabel(record.mood_after_x, record.mood_after_y) ||
    "기분 종료";
  const likesCount = Number(record.likes_count || 0);
  const liked = isRecordLiked(record.id);
  const likeClass = liked ? " is-active" : "";

  return `
    <article class="feed-card" data-record-id="${record.id}">
      <div class="feed-card__head">
        <strong class="feed-card__nickname">${escapeHtml(nickname)}</strong>
        <span class="feed-card__time">${escapeHtml(createdAt)}</span>
      </div>
      <div class="feed-card__everest">
        ${renderEverestVisual(meters, { compact: true })}
        <p class="feed-card__text">${escapeHtml(caption)}</p>
      </div>
      <p class="feed-card__mood">${escapeHtml(moodBefore)} ➡️ ${escapeHtml(moodAfter)}</p>
      <div class="feed-card__actions">
        <button
          class="action-btn${likeClass}"
          type="button"
          data-action="like"
          data-record-id="${record.id}"
          aria-pressed="${liked ? "true" : "false"}"
        >
          ❤️ <span data-role="likes-count">${likesCount}</span>
        </button>
        <button class="action-btn" type="button" data-action="comment" data-record-id="${record.id}">
          💬 <span>댓글</span>
        </button>
      </div>
      ${renderComments(record.comments)}
    </article>
  `;
}

function renderFeedCards(records) {
  if (!FEED_CONTAINER) return;

  if (!Array.isArray(records) || records.length === 0) {
    FEED_CONTAINER.innerHTML =
      FEED_CONTAINER.innerHTML ||
      `
        <article class="feed-card">
          <p class="feed-card__text">아직 공유된 기록이 없어요. 첫 기록의 주인공이 되어보세요!</p>
        </article>
      `;
    return;
  }

  FEED_CONTAINER.insertAdjacentHTML("beforeend", records.map(renderFeedCard).join(""));
}

function renderFeedError(message, replace = false) {
  if (!FEED_CONTAINER) return;
  const markup = `
    <article class="feed-card">
      <p class="feed-card__text">피드를 불러오지 못했어요. (${escapeHtml(message)})</p>
    </article>
  `;
  if (replace) {
    FEED_CONTAINER.innerHTML = markup;
    return;
  }
  FEED_CONTAINER.insertAdjacentHTML("beforeend", markup);
}

function autoLoadIfShort() {
  if (!FEED_CONTAINER || !feedHasMore || feedLoading) return;
  const bottom = FEED_CONTAINER.getBoundingClientRect().bottom;
  if (bottom < window.innerHeight + 120 || shouldLoadMore()) {
    loadSharedFeedPage();
  }
}

async function fetchCommentsForRecords(recordIds) {
  if (!recordIds || recordIds.length === 0) return {};
  const client = getClient();
  if (!client) return {};

  const { data, error } = await client
    .from("comments")
    .select(
      `
      id,
      record_id,
      content,
      created_at,
      users (
        nickname
      )
    `
    )
    .in("record_id", recordIds)
    .order("created_at", { ascending: false });

  if (error || !data) {
    console.error("댓글을 불러오지 못했어요.", error);
    return {};
  }

  return data.reduce((acc, comment) => {
    if (!acc[comment.record_id]) acc[comment.record_id] = [];
    if (acc[comment.record_id].length < FEED_COMMENTS_LIMIT) {
      acc[comment.record_id].push(comment);
    }
    return acc;
  }, {});
}

async function refreshCommentsForRecord(recordId) {
  if (!FEED_CONTAINER || !recordId) return;
  const commentsMap = await fetchCommentsForRecords([recordId]);
  const card = FEED_CONTAINER.querySelector(`[data-record-id="${recordId}"]`);
  if (!card) return;
  const container = card.querySelector('[data-role="comments"]');
  if (!container) return;
  container.innerHTML = renderCommentItems(commentsMap[recordId] || []);
}

async function renderMyMissionAndStreak() {
  const userId = localStorage.getItem("user_id");
  if (!userId || !FEED_MISSION || !STREAK_BANNER) return;

  const streakInfo = await refreshUserStreak(userId);
  const meters = streakInfo.totals?.meters ?? 0;
  if (Number.isFinite(streakInfo.timeLimit)) {
    localStorage.setItem(FEED_DAILY_TIME_LIMIT_KEY, String(streakInfo.timeLimit));
  }

  FEED_MISSION.innerHTML = `
    <article class="feed-mission-card">
      <span class="chip">TODAY MISSION</span>
      <h3 class="feed-mission-card__title">오늘의 스크롤 거리</h3>
      ${renderEverestVisual(meters)}
      <p class="feed-mission-card__caption">${escapeHtml(getEverestCaption(meters))}</p>
      <p class="feed-mission-card__goal">
        일일 목표: 거리 ${streakInfo.distanceLimit}m 이하 · 시간 ${streakInfo.timeLimit}분 이하
      </p>
    </article>
  `;

  STREAK_BANNER.innerHTML = renderStreakBanner(
    streakInfo.streakCount,
    streakInfo.achievedToday
  );
  STREAK_BANNER.classList.remove("hidden");
}

async function loadSharedFeedPage(options = {}) {
  const { reset = false } = options;
  const client = getClient();
  if (!client || !FEED_CONTAINER || feedLoading) return;
  if (reset) resetFeedState();

  feedLoading = true;

  const { data, error } = await client
    .from("records")
    .select(
      `
      id,
      user_id,
      distance_m,
      scroll_meters,
      visualization_text,
      mood_before,
      mood_after,
      mood_before_x,
      mood_before_y,
      mood_after_x,
      mood_after_y,
      likes_count,
      created_at,
      users (
        nickname
      )
    `
    )
    .eq("is_shared", true)
    .order("created_at", { ascending: false });

  feedLoading = false;

  if (error) {
    renderFeedError(error.message, reset);
    return;
  }

  const normalized = (data || []).map((row) => ({
    ...row,
    distance_m: getRecordMeters(row),
    visualization_text: row.visualization_text || getEverestCaption(getRecordMeters(row)),
  }));

  const commentsMap = await fetchCommentsForRecords(normalized.map((row) => row.id));
  const withComments = normalized.map((row) => ({
    ...row,
    comments: commentsMap[row.id] || [],
  }));

  renderFeedCards(withComments);
  feedHasMore = false;
}

async function createUserAndStart(event) {
  event?.preventDefault();

  const client = getClient();
  if (!client) {
    setAuthError("Supabase 연결이 준비되지 않았습니다. 새로고침 후 다시 시도해주세요.");
    return;
  }

  const nickname = NICKNAME_INPUT?.value.trim();
  if (!nickname) {
    setAuthError("닉네임을 입력해주세요.");
    NICKNAME_INPUT?.focus();
    return;
  }

  if (START_BUTTON) START_BUTTON.disabled = true;
  setAuthError("");

  const { data, error } = await client
    .from("users")
    .insert({ nickname })
    .select("id, nickname")
    .single();

  if (START_BUTTON) START_BUTTON.disabled = false;

  if (error) {
    setAuthError(`가입 처리 중 오류: ${error.message}`);
    return;
  }

  localStorage.setItem("user_id", data.id);
  localStorage.setItem("nickname", data.nickname);

  clearAuthQuery();
  hideAuthModal();
  initFeedScrollTracking();
  await renderMyMissionAndStreak();
  await loadSharedFeedPage({ reset: true });
}

async function handleLikeClick(button) {
  const client = getClient();
  if (!client) return;

  const userId = await ensureActiveUser();
  if (!userId) return;

  const recordId = button.dataset.recordId;
  const likesSpan = button.querySelector('[data-role="likes-count"]');
  const prevLikes = Number(likesSpan.textContent || 0);
  const likedSet = getLikedRecords(userId);
  const hasLiked = likedSet.has(recordId);
  const nextLikes = Math.max(prevLikes + (hasLiked ? -1 : 1), 0);

  likesSpan.textContent = String(nextLikes);
  button.classList.toggle("is-active", !hasLiked);
  button.setAttribute("aria-pressed", (!hasLiked).toString());
  button.disabled = true;

  const { error } = await client
    .from("records")
    .update({ likes_count: nextLikes })
    .eq("id", recordId);

  button.disabled = false;

  if (error) {
    likesSpan.textContent = String(prevLikes);
    button.classList.toggle("is-active", hasLiked);
    button.setAttribute("aria-pressed", hasLiked.toString());
    alert("좋아요 반영에 실패했어요. 다시 시도해주세요.");
    return;
  }

  if (hasLiked) {
    likedSet.delete(recordId);
  } else {
    likedSet.add(recordId);
  }
  setLikedRecords(userId, likedSet);
}

async function handleCommentClick(button) {
  const client = getClient();
  const recordId = button.dataset.recordId;
  const content = prompt("댓글을 입력해주세요.");

  if (!content || !content.trim()) return;
  const userId = await ensureActiveUser();
  if (!userId) return;

  const { error } = await client.from("comments").insert({
    record_id: recordId,
    user_id: userId,
    content: content.trim(),
  });

  if (error) {
    alert("댓글 등록에 실패했어요.");
    return;
  }

  await refreshCommentsForRecord(recordId);
}

function bindFeedActions() {
  FEED_CONTAINER?.addEventListener("click", async (event) => {
    const target = event.target.closest("button[data-action]");
    if (!target) return;

    const action = target.dataset.action;
    if (action === "like") await handleLikeClick(target);
    if (action === "comment") await handleCommentClick(target);
  });
}

function initAuthModal() {
  START_BUTTON?.addEventListener("click", createUserAndStart);
  NICKNAME_INPUT?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      createUserAndStart(event);
    }
  });

  AUTH_MODAL?.querySelector(".auth-modal__backdrop")?.addEventListener("click", hideAuthModal);
}

async function initFeedScreen() {
  if (!getClient()) {
    console.error("supabaseClient가 초기화되지 않았습니다.");
    return;
  }

  resetFeedProgressIfNeeded();
  setFeedScrollLength();
  initFeedScrollTracking();
  const storedUser = await syncStoredUser();

  if (!storedUser) {
    showAuthModal();
  } else {
    hideAuthModal();
    clearAuthQuery();
    initFeedScrollTracking();
    await renderMyMissionAndStreak();
  }

  bindFeedActions();
  initAuthModal();
  await loadSharedFeedPage({ reset: true });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initFeedScreen);
} else {
  initFeedScreen();
}
