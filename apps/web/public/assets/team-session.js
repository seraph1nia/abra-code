// Runs before the workspace bundle or its first request.
(() => {
  const marker = document.querySelector('meta[name="abra-session"]');
  const tag = marker.content;
  const key = "abra-browser-session";
  const scope = new AbortController();
  const reset = () => {
    scope.abort();
    document.documentElement.hidden = true;
    location.replace("/");
  };
  const invalidate = () => {
    if (localStorage.getItem(key) === tag) localStorage.clear();
    if (sessionStorage.getItem(key) === tag) sessionStorage.clear();
    reset();
  };
  const browserTag = localStorage.getItem(key);
  const tabTag = sessionStorage.getItem(key);
  const stale = (browserTag !== null && browserTag !== tag) || (tabTag !== null && tabTag !== tag);
  if (browserTag !== tag) {
    localStorage.clear();
    localStorage.setItem(key, tag);
  }
  if (tabTag !== tag || stale) {
    sessionStorage.clear();
    sessionStorage.setItem(key, tag);
  }
  if (stale && (location.pathname !== "/" || location.search || location.hash)) reset();
  const currentFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith("/api/"))
      return currentFetch(input, init);
    const request = new Request(input, init);
    request.headers.set("x-abra-document", tag);
    const response = await currentFetch(request, {
      signal: AbortSignal.any([request.signal, scope.signal]),
    });
    if (response.status === 401) {
      invalidate();
      scope.signal.throwIfAborted();
    }
    return response;
  };
  const verify = async () => {
    if (Date.now() >= Number(marker.dataset.expires)) return invalidate();
    try {
      const session = await currentFetch("/auth/session", { cache: "no-store" }).then((response) =>
        response.json(),
      );
      if (session?.tag !== tag) invalidate();
    } catch {
      /* Retry after the browser reconnects. */
    }
  };
  addEventListener("focus", verify);
  addEventListener("online", verify);
  addEventListener("visibilitychange", () => {
    if (!document.hidden) void verify();
  });
  addEventListener("storage", (event) => {
    if ((event.key === key || event.key === null) && localStorage.getItem(key) !== tag)
      invalidate();
  });
  addEventListener("pagehide", () => {
    scope.abort();
    document.documentElement.hidden = true;
  });
  addEventListener("pageshow", (event) => {
    if (event.persisted) reset();
  });
  addEventListener("submit", (event) => {
    if (
      event.target instanceof HTMLFormElement &&
      new URL(event.target.action).pathname === "/auth/logout"
    ) {
      event.preventDefault();
      void currentFetch("/auth/logout", {
        method: "POST",
        headers: { "x-abra-document": tag },
        redirect: "manual",
      })
        .then((response) => {
          if (response.type === "opaqueredirect" || response.ok || response.status === 401)
            invalidate();
          else window.alert("Sign-out failed. Try again.");
        })
        .catch(() => window.alert("Sign-out failed. Try again."));
    }
  });
  setTimeout(invalidate, Math.max(0, Number(marker.dataset.expires) - Date.now()));
})();
