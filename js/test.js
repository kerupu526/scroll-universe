const DISTANCE_METER = document.getElementById("distance-meter");
const DISTANCE_CAPTION = document.getElementById("distance-caption");
const DISTANCE_PROGRESS = document.getElementById("distance-progress");
const MOOD_BOARD = document.getElementById("mood-board");
const MOOD_ARROW = document.getElementById("mood-arrow");
const SAVE_RESULT_BUTTON = document.getElementById("save-result-button");
const SAVE_ERROR = document.getElementById("save-error");

let scrollMeters = 0;
let scrollTimeMin = 0;
let moodBefore = null;
let moodAfter = null;
const FEED_SCROLL_KEY = "scroll_distance_m";
const FEED_SCROLL_TIME_KEY = "scroll_time_min";
const FEED_RECORD_ID_KEY = "live_record_id";
const DAILY_RESET_KEY = "daily_reset_kst";

function getClient() {
  return window.supabaseClient || window.db;
}

function getRecordsApi() {
  return window.recordsApi;
}

function setSaveError(message) {
  if (!message) {
    SAVE_ERROR.textContent = "";
    SAVE_ERROR.classList.add("hidden");
    return;
  }
  SAVE_ERROR.textContent = message;
  SAVE_ERROR.classList.remove("hidden");
}

function updateDistanceUI() {
  DISTANCE_METER.textContent = `${scrollMeters.toFixed(2)}m`;

  const progress = getEverestPercent(scrollMeters);
  DISTANCE_PROGRESS.style.width = `${progress}%`;
  DISTANCE_CAPTION.textContent = getEverestCaption(scrollMeters);
}

function getKstDateKey() {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

function getKstDateKeyFromDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

function clearMoodMarkers() {
  MOOD_BOARD?.querySelectorAll(".mood-dot").forEach((dot) => dot.remove());
  MOOD_ARROW?.classList.add("hidden");
  moodBefore = null;
  moodAfter = null;
}

function resetStoredProgress() {
  localStorage.removeItem(FEED_SCROLL_KEY);
  localStorage.removeItem(FEED_SCROLL_TIME_KEY);
  localStorage.removeItem(FEED_RECORD_ID_KEY);
  setScrollState(0, 0);
  clearMoodMarkers();
}

function resetDailyTestProgressIfNeeded() {
  const todayKey = getKstDateKey();
  const storedKey = localStorage.getItem(DAILY_RESET_KEY);
  if (storedKey === todayKey) return;
  localStorage.setItem(DAILY_RESET_KEY, todayKey);
  resetStoredProgress();
}

function setScrollState(meters, timeMin) {
  scrollMeters = Number(meters) || 0;
  scrollTimeMin = Number(timeMin) || 0;
  updateDistanceUI();
}

function loadStoredProgress() {
  const storedMeters = Number(localStorage.getItem(FEED_SCROLL_KEY));
  const storedTime = Number(localStorage.getItem(FEED_SCROLL_TIME_KEY));
  setScrollState(storedMeters, storedTime);
}

async function loadLatestRecord() {
  const userId = localStorage.getItem("user_id");
  if (!userId) return;

  const recordsApi = getRecordsApi();
  if (!recordsApi) return;

  const storedRecordId = localStorage.getItem(FEED_RECORD_ID_KEY);
  let data = null;
  let error = null;

  if (storedRecordId) {
    ({ data, error } = await recordsApi.readRecordById(storedRecordId, userId));
  }

  if (!data || error) {
    ({ data, error } = await recordsApi.readLatestRecordByUser(userId));
  }

  if (error) {
    setSaveError("스크롤 기록을 불러오지 못했어요.");
    return;
  }

  if (!data) {
    return;
  }

  const todayKey = getKstDateKey();
  const recordKey = getKstDateKeyFromDate(data.created_at);
  if (recordKey && recordKey !== todayKey) {
    localStorage.removeItem(FEED_RECORD_ID_KEY);
    return;
  }

  const meters = getRecordMeters(data);
  const timeMin = Number(data.scroll_time_min || 0);
  localStorage.setItem(FEED_SCROLL_KEY, meters.toFixed(2));
  localStorage.setItem(FEED_SCROLL_TIME_KEY, timeMin.toFixed(2));
  localStorage.setItem(FEED_RECORD_ID_KEY, data.id);
  setScrollState(meters, timeMin);
  setSaveError("");
}

function createDot(x, y, className) {
  const dot = document.createElement("div");
  dot.className = `mood-dot ${className}`;
  dot.style.left = `${x}px`;
  dot.style.top = `${y}px`;
  MOOD_BOARD.appendChild(dot);
}

function drawArrow(from, to) {
  MOOD_ARROW.setAttribute("x1", String(from.offsetX));
  MOOD_ARROW.setAttribute("y1", String(from.offsetY));
  MOOD_ARROW.setAttribute("x2", String(to.offsetX));
  MOOD_ARROW.setAttribute("y2", String(to.offsetY));
  MOOD_ARROW.classList.remove("hidden");
}

function normalizeMood(offsetX, offsetY, width, height) {
  return {
    offsetX,
    offsetY,
    x: Number(((offsetX / width) * 100).toFixed(2)),
    y: Number((((height - offsetY) / height) * 100).toFixed(2)),
  };
}

function handleMoodPick(event) {
  if (moodBefore && moodAfter) return;

  const rect = MOOD_BOARD.getBoundingClientRect();
  const offsetX = event.clientX - rect.left;
  const offsetY = event.clientY - rect.top;
  const width = rect.width;
  const height = rect.height;

  const point = normalizeMood(offsetX, offsetY, width, height);

  if (!moodBefore) {
    moodBefore = point;
    createDot(offsetX, offsetY, "mood-dot--before");
    return;
  }

  moodAfter = point;
  createDot(offsetX, offsetY, "mood-dot--after");
  drawArrow(moodBefore, moodAfter);
}

async function saveResult() {
  const userId = localStorage.getItem("user_id");

  if (!userId) {
    setSaveError("로그인 정보가 없습니다. 피드 화면에서 먼저 가입해주세요.");
    return;
  }

  if (!moodBefore || !moodAfter) {
    setSaveError("기분 점을 두 번 찍어주세요.");
    return;
  }

  setSaveError("");
  SAVE_RESULT_BUTTON.disabled = true;

  const resolvedTimeMin = Number(scrollTimeMin || 0);

  const payload = {
    user_id: userId,
    scroll_meters: scrollMeters,
    distance_m: scrollMeters,
    scroll_time_min: resolvedTimeMin,
    visualization_text: getEverestCaption(scrollMeters),
    mood_before_x: moodBefore.x,
    mood_before_y: moodBefore.y,
    mood_after_x: moodAfter.x,
    mood_after_y: moodAfter.y,
  };

  const recordsApi = getRecordsApi();
  if (!recordsApi) {
    setSaveError("Supabase 연결을 확인해주세요.");
    SAVE_RESULT_BUTTON.disabled = false;
    return;
  }

  const recordId = localStorage.getItem(FEED_RECORD_ID_KEY);
  let error = null;
  let data = null;
  if (recordId) {
    ({ data, error } = await recordsApi.updateRecordById(recordId, payload, userId));
  }
  if (!data || error) {
    ({ data, error } = await recordsApi.createRecord({ ...payload, is_shared: false }));
  }
  SAVE_RESULT_BUTTON.disabled = false;

  if (error) {
    setSaveError("저장에 실패했어요. 잠시 후 다시 시도해주세요.");
    return;
  }

  if (data?.id) {
    localStorage.setItem(FEED_RECORD_ID_KEY, data.id);
  }

  await refreshUserStreak(userId);
  window.location.href = "mypage.html";
}

async function initTestScreen() {
  resetDailyTestProgressIfNeeded();
  loadStoredProgress();
  await loadLatestRecord();
  MOOD_BOARD.addEventListener("click", handleMoodPick);
  SAVE_RESULT_BUTTON.addEventListener("click", saveResult);
}

initTestScreen();
