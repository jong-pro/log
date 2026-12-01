/**
 * On-page toast for tenhou.net. Lives in a closed shadow root on one host element appended to
 * <html> (not <body>), so other Tenhou extensions' DOM observers (ApplySci score pane / English UI)
 * can't restyle or translate it and our CSS can't leak into the page. Top-center, clear of the
 * score pane on the right; removed after it fades.
 */
export interface Toast {
  title: string;
  body: string;
  tone: "ok" | "warn" | "error";
  href?: string;
}

const accent = { ok: "#0F6E66", warn: "#E8A400", error: "#9A3412" };

export function showToast(toast: Toast, ms = 4000): void {
  const host = document.createElement("anyriichi-toast");
  host.style.cssText = "all: initial; position: fixed; top: 14px; left: 50%; transform: translateX(-50%); z-index: 2147483000; pointer-events: none;";
  const root = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = `
    .t{pointer-events:auto;display:flex;align-items:center;gap:10px;width:360px;max-width:calc(100vw - 32px);box-sizing:border-box;
       padding:10px 12px;border-radius:10px;background:#fff;color:#15171C;box-shadow:0 8px 24px rgba(0,0,0,.35);
       border-left:4px solid var(--a);font:13px/1.35 Inter,"Noto Sans JP",system-ui,sans-serif;cursor:pointer;
       animation:in .25s ease-out;transition:opacity .3s}
    .t.out{opacity:0}
    .tile{flex:none;width:22px;height:26px;border:2px solid #15171C;border-radius:5px;display:flex;align-items:center;
       justify-content:center;font-weight:700;font-size:14px;color:#C2410C;background:#fff;font-family:"Noto Sans JP",sans-serif}
    .txt{flex:1;display:flex;flex-direction:column;gap:1px;min-width:0}
    b{font-weight:700}
    span.s{font-size:12px;color:#5B616E}
    button{all:unset;cursor:pointer;color:#5B616E;font-size:16px;padding:0 4px}
    @keyframes in{from{transform:translateY(-12px);opacity:0}to{transform:none;opacity:1}}
    @media (prefers-reduced-motion: reduce){.t{animation:none}}`;
  const el = document.createElement("div");
  el.className = "t";
  el.setAttribute("role", "status");
  el.style.setProperty("--a", accent[toast.tone]);
  const tile = document.createElement("span");
  tile.className = "tile";
  tile.textContent = "中";
  const txt = document.createElement("span");
  txt.className = "txt";
  const title = document.createElement("b");
  title.textContent = toast.title;
  const body = document.createElement("span");
  body.className = "s";
  body.textContent = toast.body;
  txt.append(title, body);
  const close = document.createElement("button");
  close.setAttribute("aria-label", "Close");
  close.textContent = "×";
  el.append(tile, txt, close);
  root.append(style, el);

  let timer = 0;
  const remove = () => {
    clearTimeout(timer);
    el.classList.add("out");
    setTimeout(() => host.remove(), 300);
  };
  close.addEventListener("click", (e) => { e.stopPropagation(); remove(); });
  el.addEventListener("click", () => {
    if (toast.href) window.open(toast.href, "_blank", "noopener");
    remove();
  });
  el.addEventListener("mouseenter", () => clearTimeout(timer));
  el.addEventListener("mouseleave", () => { timer = window.setTimeout(remove, 1500); });
  document.documentElement.append(host);
  timer = window.setTimeout(remove, ms);
}
