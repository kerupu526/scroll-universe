const GOAL_DISTANCE_INPUT = document.getElementById("goal-distance-input");
const GOAL_TIME_INPUT = document.getElementById("goal-time-input");
const GOAL_SAVE_BUTTON = document.getElementById("goal-save-button");
const RESET_TEST_BUTTON = document.getElementById("reset-test-button");
const MY_RECORDS_CONTAINER = document.getElementById("my-records-container");
const STREAK_DISPLAY = document.getElementById("streak-display");
const MYPAGE_TITLE = document.getElementById("mypage-title");

const CURRENT_USER_ID = localStorage.getItem("user_id");

function getClient() {
  return window.supabaseClient || window.db;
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
  const xLabel = Number(x) >= 50 ? "활기" : "피곤";
  const yLabel = Number(y) >= 50 ? "행복" : "우울";
  return `${xLabel} · ${yLabel}`;
}

function createRecordCard(record) {
  const created = getRelativeTimeLabel(record.created_at);
  const before = moodLabel(record.mood_before_x, record.mood_before_y);
  const after = moodLabel(record.mood_after_x, record.mood_after_y);
  const meters = getRecordMeters(record);
  const checked = record.is_shared ? "checked" : "";

  return `
    <article class="mypage-record-card" data-record-id="${record.id}">
      <div class="mypage-record-card__top">
        <div>
          <p class="mypage-record-card__distance">${meters.toFixed(2)}m</p>
          <p class="mypage-record-card__time">${escapeHtml(created)} · ${Number(record.scroll_time_min || 0).toFixed(0)}분</p>
        </div>
        <div class="mypage-record-card__share">
          <button class="share-button" type="button" data-action="share" data-record-id="${record.id}">
            공유
          </button>
          <span class="share-hint">준비 중이에요</span>
          <div class="share-toggle-row">
            <span class="share-toggle__label">피드 공개</span>
            <label class="share-toggle">
              <input
                class="share-toggle__input"
                type="checkbox"
                data-action="feed-toggle"
                data-record-id="${record.id}"
                ${checked}
              />
              <span class="share-toggle__slider"></span>
            </label>
          </div>
        </div>
      </div>
      <div class="mypage-record-card__everest">
        ${renderEverestVisual(meters, { compact: true })}
      </div>
      <p class="mypage-record-card__mood">${escapeHtml(before)} ➡️ ${escapeHtml(after)}</p>
    </article>
  `;
}

function renderMyRecords(records) {
  if (!Array.isArray(records) || records.length === 0) {
    MY_RECORDS_CONTAINER.innerHTML = `
      <article class="mypage-record-card">
        <p class="mypage-record-card__mood">아직 저장된 검사 기록이 없어요. 첫 검사를 진행해보세요.</p>
      </article>
    `;
    return;
  }

  MY_RECORDS_CONTAINER.innerHTML = records.map(createRecordCard).join("");
}

function setMyPageTitle(nickname) {
  if (!MYPAGE_TITLE) return;
  if (nickname) {
    MYPAGE_TITLE.textContent = `${nickname}님의 정보`;
    return;
  }
  MYPAGE_TITLE.textContent = "내 정보";
}

async function loadUserProfile() {
  if (!CURRENT_USER_ID) return;

  const cachedNickname = localStorage.getItem("nickname");
  if (cachedNickname) {
    setMyPageTitle(cachedNickname);
    return;
  }

  const client = getClient();
  const { data, error } = await client
    .from("users")
    .select("nickname")
    .eq("id", CURRENT_USER_ID)
    .single();

  if (error) {
    setMyPageTitle("");
    return;
  }

  if (data?.nickname) {
    localStorage.setItem("nickname", data.nickname);
  }
  setMyPageTitle(data?.nickname);
}

async function loadGoals() {
  const client = getClient();
  const { data, error } = await client
    .from("users")
    .select("daily_distance_limit_m, daily_time_limit_min, streak_count")
    .eq("id", CURRENT_USER_ID)
    .single();

  if (error) return;

  const distanceValue = Math.min(Number(data.daily_distance_limit_m ?? 500), 8000);
  const timeValue = Math.min(Number(data.daily_time_limit_min ?? 60), 1440);
  GOAL_DISTANCE_INPUT.value = distanceValue;
  GOAL_TIME_INPUT.value = timeValue;

  const streakInfo = await refreshUserStreak(CURRENT_USER_ID);
  if (STREAK_DISPLAY) {
    STREAK_DISPLAY.innerHTML = renderStreakBanner(
      streakInfo.streakCount,
      streakInfo.achievedToday
    );
  }
}

async function saveGoals() {
  const client = getClient();
  const distanceLimit = Number(GOAL_DISTANCE_INPUT.value);
  const timeLimit = Number(GOAL_TIME_INPUT.value);

  if (!distanceLimit || !timeLimit) {
    alert("일일 거리와 시간 목표를 모두 입력해주세요.");
    return;
  }
  if (distanceLimit > 8000) {
    alert("일일 스크롤 거리 한도는 8000m를 넘을 수 없어요.");
    return;
  }
  if (timeLimit > 1440) {
    alert("일일 시간 한도는 24시간(1440분)을 넘을 수 없어요.");
    return;
  }

  GOAL_SAVE_BUTTON.disabled = true;

  const { error } = await client
    .from("users")
    .update({
      daily_distance_limit_m: distanceLimit,
      daily_time_limit_min: timeLimit,
    })
    .eq("id", CURRENT_USER_ID);

  GOAL_SAVE_BUTTON.disabled = false;

  if (error) {
    alert("목표 저장에 실패했어요.");
    return;
  }

  localStorage.setItem("daily_time_limit_min", String(timeLimit));

  const streakInfo = await refreshUserStreak(CURRENT_USER_ID);
  if (STREAK_DISPLAY) {
    STREAK_DISPLAY.innerHTML = renderStreakBanner(
      streakInfo.streakCount,
      streakInfo.achievedToday
    );
  }

  alert("일일 목표가 저장되었어요!");
}

async function loadMyRecords() {
  const client = getClient();
  const { data, error } = await client
    .from("records")
    .select(
      "id, scroll_meters, distance_m, scroll_time_min, mood_before_x, mood_before_y, mood_after_x, mood_after_y, created_at"
    )
    .eq("user_id", CURRENT_USER_ID)
    .order("created_at", { ascending: false });

  if (error) {
    MY_RECORDS_CONTAINER.innerHTML = `
      <article class="mypage-record-card">
        <p class="mypage-record-card__mood">기록을 불러오지 못했어요.</p>
      </article>
    `;
    return;
  }

  renderMyRecords(data || []);
}

async function resetAllRecords() {
  if (!confirm("정말로 모든 검사 기록을 초기화하시겠습니까? 이 작업은 되돌릴 수 없습니다.")) {
    return;
  }

  const recordsApi = window.recordsApi;
  if (!recordsApi) {
    alert("데이터베이스 API를 찾을 수 없습니다.");
    return;
  }

  RESET_TEST_BUTTON.disabled = true;
  const { error } = await recordsApi.deleteAllRecordsByUser(CURRENT_USER_ID);
  RESET_TEST_BUTTON.disabled = false;

  if (error) {
    alert("기록 초기화에 실패했습니다.");
    console.error(error);
    return;
  }

  // Clear live test state in local storage too, just in case
  localStorage.removeItem("scroll_distance_m");
  localStorage.removeItem("scroll_time_min");
  localStorage.removeItem("live_record_id");

  alert("모든 검사 기록이 초기화되었습니다.");
  await loadMyRecords();
  
  const streakInfo = await refreshUserStreak(CURRENT_USER_ID);
  if (STREAK_DISPLAY) {
    STREAK_DISPLAY.innerHTML = renderStreakBanner(
      streakInfo.streakCount,
      streakInfo.achievedToday
    );
  }
}

function bindEvents() {
  GOAL_SAVE_BUTTON?.addEventListener("click", saveGoals);
  RESET_TEST_BUTTON?.addEventListener("click", resetAllRecords);

  MY_RECORDS_CONTAINER?.addEventListener("click", async (event) => {
    const button = event.target.closest('button[data-action="share"]');
    if (button) {
      alert("준비 중이에요");
      return;
    }

    const toggle = event.target.closest('input[data-action="feed-toggle"]');
    if (toggle) {
      const recordId = toggle.getAttribute("data-record-id");
      const isShared = toggle.checked;
      
      toggle.disabled = true;
      const { error } = await window.recordsApi.updateRecordById(recordId, { is_shared: isShared }, CURRENT_USER_ID);
      toggle.disabled = false;

      if (error) {
        alert("공유 설정 변경에 실패했습니다.");
        toggle.checked = !isShared; // Revert on error
      }
    }
  });
}

async function initMyPage() {
  if (!CURRENT_USER_ID) {
    alert("로그인 정보가 없습니다. 피드 화면으로 이동합니다.");
    window.location.href = "index.html?auth=1";
    return;
  }

  if (!getClient()) {
    alert("Supabase 연결을 확인해주세요.");
    return;
  }

  bindEvents();
  await loadUserProfile();
  await loadGoals();
  await loadMyRecords();
}

initMyPage();
