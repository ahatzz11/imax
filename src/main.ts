import "./style.css";

const header = document.querySelector<HTMLElement>("[data-header]");
const shareButton = document.querySelector<HTMLButtonElement>("[data-share]");
const shareStatus = document.querySelector<HTMLElement>("[data-share-status]");

document.documentElement.classList.add("motion-ready");

const updateHeader = (): void => {
  header?.toggleAttribute("data-scrolled", window.scrollY > 24);
};

updateHeader();
window.addEventListener("scroll", updateHeader, { passive: true });

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const reveals = document.querySelectorAll<HTMLElement>(".reveal");

if (reduceMotion || !("IntersectionObserver" in window)) {
  reveals.forEach((element) => element.classList.add("is-visible"));
} else {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    },
    { rootMargin: "0px 0px -10%", threshold: 0.12 },
  );

  reveals.forEach((element) => observer.observe(element));
}

const setShareStatus = (message: string): void => {
  if (!shareStatus) return;
  shareStatus.textContent = message;
  window.setTimeout(() => {
    shareStatus.textContent = "";
  }, 4000);
};

shareButton?.addEventListener("click", async () => {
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
      if (error instanceof DOMException && error.name === "AbortError") return;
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
});

document.querySelectorAll<HTMLElement>("[data-year]").forEach((element) => {
  element.textContent = String(new Date().getFullYear());
});
