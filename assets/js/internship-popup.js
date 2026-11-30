(() => {
  const popups = [
    {
      id: "results-sharing-popup",
      closesAt: Date.parse("2026-12-04T00:00:00+09:00"),
      storageKey: "jbnu-defense-ai-results-sharing-popup-hidden-date"
    },
    {
      id: "lecture-popup",
      closesAt: Date.parse("2026-11-25T15:00:00+09:00"),
      storageKey: "jbnu-defense-ai-lecture-popup-hidden-date"
    },
    {
      id: "internship-popup",
      closesAt: Date.parse("2026-11-25T00:00:00+09:00"),
      storageKey: "jbnu-defense-ai-internship-popup-hidden-date"
    }
  ].map((item) => ({
    ...item,
    element: document.getElementById(item.id),
    closeButton: document.getElementById(`${item.id}-close`),
    hideTodayButton: document.getElementById(`${item.id}-hide-today`)
  }));
  if (popups.some((item) => !item.element || !item.closeButton || !item.hideTodayButton)) return;

  let activeIndex = -1;
  let closeTimer = null;
  let previousFocus = null;

  function todayInKorea() {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(new Date());
    const value = (type) => parts.find((part) => part.type === type).value;
    return `${value("year")}-${value("month")}-${value("day")}`;
  }

  function isEligible(item) {
    if (Date.now() >= item.closesAt) return false;
    try {
      return window.localStorage.getItem(item.storageKey) !== todayInKorea();
    } catch (error) {
      return true;
    }
  }

  function showNext(afterIndex) {
    for (let index = afterIndex + 1; index < popups.length; index += 1) {
      const item = popups[index];
      if (!isEligible(item)) continue;
      activeIndex = index;
      item.element.classList.remove("hidden");
      item.element.classList.add("flex");
      document.body.style.overflow = "hidden";
      item.closeButton.focus();
      closeTimer = window.setTimeout(closeActive, item.closesAt - Date.now());
      return;
    }
    activeIndex = -1;
    document.body.style.overflow = "";
    if (previousFocus instanceof HTMLElement) previousFocus.focus();
  }

  function closeActive() {
    if (activeIndex < 0) return;
    const item = popups[activeIndex];
    const nextAfter = activeIndex;
    item.element.classList.add("hidden");
    item.element.classList.remove("flex");
    if (closeTimer !== null) window.clearTimeout(closeTimer);
    closeTimer = null;
    showNext(nextAfter);
  }

  popups.forEach((item, index) => {
    item.closeButton.addEventListener("click", () => {
      if (activeIndex === index) closeActive();
    });
    item.hideTodayButton.addEventListener("click", () => {
      if (activeIndex !== index) return;
      try {
        window.localStorage.setItem(item.storageKey, todayInKorea());
      } catch (error) {
        // 저장소 사용이 제한되면 현재 팝업만 닫습니다.
      }
      closeActive();
    });
    item.element.addEventListener("click", (event) => {
      if (activeIndex === index && event.target === item.element) closeActive();
    });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && activeIndex >= 0) closeActive();
  });

  function openFirst() {
    previousFocus = document.activeElement;
    showNext(-1);
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", openFirst, { once: true });
  } else {
    openFirst();
  }
})();
