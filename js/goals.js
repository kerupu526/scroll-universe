const EVEREST_PEAK_M = 8000;
const EVEREST_IMAGE = "./assets/images/everest-illustration-83fa30.svg";

function getRecordMeters(record) {
  return Number(record?.scroll_meters ?? record?.distance_m ?? 0);
}

function getEverestPercent(meters) {
  const value = Number(meters) || 0;
  return Math.min((value / EVEREST_PEAK_M) * 100, 100);
}

function getEverestCaption(meters) {
  if (Number(meters) > EVEREST_PEAK_M) {
    return "최대치 돌파";
  }
  const percent = getEverestPercent(meters).toFixed(1);
  return `에베레스트산(${EVEREST_PEAK_M.toLocaleString("ko-KR")}m)의 ${percent}% 높이만큼 스크롤했어요!`;
}

function renderEverestVisual(meters, options = {}) {
  const { compact = false } = options;
  const percent = getEverestPercent(meters);
  const barMax = compact ? 120 : 180;
  const fillHeight = Math.max((percent / 100) * barMax, percent > 0 ? 6 : 0);
  const displayMeters = Number(meters || 0).toLocaleString("ko-KR", {
    maximumFractionDigits: 1,
  });
  const meterLabel =
    Number(meters) > EVEREST_PEAK_M ? "최대치 돌파" : `${displayMeters}<span>m</span>`;

  return `
    <div class="everest-visual ${compact ? "everest-visual--compact" : ""}">
      <div class="everest-visual__image-wrap">
        <img src="${EVEREST_IMAGE}" alt="에베레스트 산 일러스트" class="everest-visual__image" />
        <span class="everest-visual__peak-label">정상 ${EVEREST_PEAK_M.toLocaleString("ko-KR")}m</span>
      </div>
      <div class="everest-visual__bar-wrap">
        <div class="everest-visual__bar" style="height:${barMax}px">
          <div class="everest-visual__bar-fill" style="height:${fillHeight}px"></div>
        </div>
        <p class="everest-visual__meter">${meterLabel}</p>
        <p class="everest-visual__percent">${percent.toFixed(1)}%</p>
      </div>
    </div>
  `;
}

function getTodayKey() {
  return new Date().toISOString().slice(0, 10);
}

function isGoalAchieved(todayMeters, todayMinutes, distanceLimit, timeLimit) {
  return todayMeters <= distanceLimit && todayMinutes <= timeLimit;
}

function renderStreakBanner(streakCount, achievedToday) {
  if (!streakCount && !achievedToday) return "";

  const flame = "🔥".repeat(Math.min(streakCount, 5));
  const status = achievedToday
    ? "오늘 일일 목표 달성!"
    : "오늘 목표를 향해 가고 있어요";
  const countLabel = achievedToday
    ? `${streakCount}일 연속 목표 달성`
    : `${streakCount}일 연속 목표 기록 중`;

  return `
    <div class="streak-banner ${achievedToday ? "streak-banner--success" : ""}">
      <div class="streak-banner__flames">${flame || "🔥"}</div>
      <div>
        <p class="streak-banner__count">${countLabel}</p>
        <p class="streak-banner__status">${status}</p>
      </div>
    </div>
  `;
}

async function fetchTodayTotals(userId) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);

  const { data, error } = await supabaseClient
    .from("records")
    .select("scroll_meters, distance_m, scroll_time_min, created_at")
    .eq("user_id", userId)
    .gte("created_at", start.toISOString());

  if (error) {
    return { meters: 0, minutes: 0, error };
  }

  const meters = (data || []).reduce((sum, row) => sum + getRecordMeters(row), 0);
  const minutes = (data || []).reduce(
    (sum, row) => sum + Number(row.scroll_time_min || 0),
    0
  );

  return { meters, minutes, error: null };
}

async function refreshUserStreak(userId) {
  const { data: user, error: userError } = await supabaseClient
    .from("users")
    .select(
      "daily_distance_limit_m, daily_time_limit_min, streak_count, last_streak_date"
    )
    .eq("id", userId)
    .single();

  if (userError || !user) {
    return { streakCount: 0, achievedToday: false };
  }

  const distanceLimit = Number(user.daily_distance_limit_m ?? 500);
  const timeLimit = Number(user.daily_time_limit_min ?? 60);
  const today = getTodayKey();

  const totals = await fetchTodayTotals(userId);
  const achievedToday = isGoalAchieved(
    totals.meters,
    totals.minutes,
    distanceLimit,
    timeLimit
  );

  let streakCount = Number(user.streak_count || 0);
  const lastDate = user.last_streak_date;

  if (achievedToday && lastDate !== today) {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = yesterday.toISOString().slice(0, 10);

    streakCount = lastDate === yesterdayKey ? streakCount + 1 : 1;

    await supabaseClient
      .from("users")
      .update({ streak_count: streakCount, last_streak_date: today })
      .eq("id", userId);
  }

  return { streakCount, achievedToday, totals, distanceLimit, timeLimit };
}
