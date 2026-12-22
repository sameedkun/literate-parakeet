const WORKER_TIMEOUT_MS = 20_000;

/** Resolves true once the worker reaches one of these states, false if it fails or takes too long. */
function workerReaches(worker: ServiceWorker, states: ServiceWorkerState[]): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (ok: boolean) => {
      clearTimeout(timer);
      worker.removeEventListener("statechange", check);
      resolve(ok);
    };
    const check = () => {
      if (states.includes(worker.state)) done(true);
      else if (worker.state === "redundant") done(false);
    };
    const timer = setTimeout(() => done(false), WORKER_TIMEOUT_MS);
    worker.addEventListener("statechange", check);
    check();
  });
}

/**
 * Downloads and switches to the newest version now, so the next load shows it: a plain reload
 * would be answered from the old version's cache. If the new worker can't be installed, the old
 * one is removed and the next load comes from the network. The caller reloads the page.
 */
export async function activateNewWorker(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
  if (!reg) return;
  try {
    await reg.update();
    const worker = reg.installing ?? reg.waiting;
    if (!worker) return; // the newest is already active (another tab switched to it)
    if (await workerReaches(worker, ["installed", "activating", "activated"])) {
      worker.postMessage({ type: "SKIP_WAITING" });
      if (await workerReaches(worker, ["activated"])) return;
    }
  } catch {
    // The update couldn't be fetched: fall through to the network.
  }
  await reg.unregister().catch(() => false);
}
