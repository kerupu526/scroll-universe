const NAV_ROUTES = {
  login: "index.html?auth=1",
  feed: "index.html",
  test: "test.html",
  mypage: "mypage.html",
};

function getCurrentNavKey() {
  const page = document.body.dataset.page;
  if (page) return page;

  const file = window.location.pathname.split("/").pop() || "index.html";
  if (file === "test.html") return "test";
  if (file === "mypage.html") return "mypage";
  return "feed";
}

function setActiveNav(target) {
  document.querySelectorAll("#app-nav .nav-item").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.nav === target);
  });
}

function openAuthModal() {
  const authModal = document.getElementById("auth-modal");
  if (authModal) {
    authModal.classList.remove("hidden");
    return true;
  }
  return false;
}

function handleNavClick(button) {
  const nav = button.dataset.nav;
  if (!nav) return;

  const current = getCurrentNavKey();

  if (nav === "login") {
    if (current === "feed" && openAuthModal()) return;
    window.location.href = NAV_ROUTES.login;
    return;
  }

  if (nav === current) return;

  window.location.href = NAV_ROUTES[nav];
}

function initNavigation() {
  const nav = document.getElementById("app-nav");
  if (!nav) return;

  setActiveNav(getCurrentNavKey());

  nav.querySelectorAll(".nav-item").forEach((button) => {
    button.addEventListener("click", () => handleNavClick(button));
  });
}

initNavigation();
