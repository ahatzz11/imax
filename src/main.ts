const header = document.querySelector<HTMLElement>("[data-header]");
const shareButton = document.querySelector<HTMLButtonElement>("[data-share]");
const shareStatus = document.querySelector<HTMLElement>("[data-share-status]");
const signatureCount = document.querySelector<HTMLElement>("[data-signature-count]");
const signatureTotal = document.querySelector<HTMLElement>("[data-signature-total]");
const signatureGoal = document.querySelector<HTMLElement>("[data-signature-goal]");

document.documentElement.classList.add("motion-ready");

const updateHeader = (): void => {
  header?.toggleAttribute("data-scrolled", window.scrollY > 24);
};

updateHeader();
window.addEventListener("scroll", updateHeader, { passive: true });

const hydrateSignatureCount = async (): Promise<void> => {
  if (
    !signatureCount ||
    signatureCount.hasAttribute("data-visible") ||
    !signatureTotal ||
    !signatureGoal
  ) {
    return;
  }

  try {
    const response = await fetch("/api/signatures", {
      headers: { Accept: "application/json" },
      credentials: "same-origin",
    });
    if (!response.ok) {
      return;
    }

    const result: unknown = await response.json();
    if (
      typeof result !== "object" ||
      result === null ||
      !("count" in result) ||
      !("goal" in result) ||
      typeof result.count !== "number" ||
      typeof result.goal !== "number" ||
      !Number.isSafeInteger(result.count) ||
      !Number.isSafeInteger(result.goal)
    ) {
      return;
    }

    signatureTotal.textContent = result.count.toLocaleString("en-US");
    signatureGoal.textContent = result.goal.toLocaleString("en-US");
    signatureCount.setAttribute("data-visible", "true");
  } catch {
    // The server-rendered count remains optional when the petition is unavailable.
  }
};

void hydrateSignatureCount();

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const reveals = document.querySelectorAll<HTMLElement>(".reveal");

if (reduceMotion || !("IntersectionObserver" in window)) {
  reveals.forEach((element) => element.classList.add("is-visible"));
} else {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) {
          return;
        }
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    },
    { rootMargin: "0px 0px -10%", threshold: 0.12 },
  );

  reveals.forEach((element) => observer.observe(element));
}

const setShareStatus = (message: string): void => {
  if (!shareStatus) {
    return;
  }
  shareStatus.textContent = message;
  window.setTimeout(() => {
    shareStatus.textContent = "";
  }, 4000);
};

const share = async (): Promise<void> => {
  const shareData = {
    title: "Bring 70mm IMAX Back to Minnesota",
    text: "Help bring true 15/70 IMAX film back to the Minnesota Zoo.",
    url: window.location.href,
  };

  if (navigator.share) {
    try {
      await navigator.share(shareData);
      setShareStatus("Thanks for sharing the campaign.");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      setShareStatus("Sharing didn’t open. Copy the page address from your browser.");
    }
    return;
  }

  try {
    await navigator.clipboard.writeText(window.location.href);
    setShareStatus("Campaign link copied.");
  } catch {
    setShareStatus("Copy the page address from your browser to share it.");
  }
};

shareButton?.addEventListener("click", () => {
  void share();
});

document.querySelectorAll<HTMLElement>("[data-year]").forEach((element) => {
  element.textContent = String(new Date().getFullYear());
});
