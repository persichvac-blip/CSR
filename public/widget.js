/**
 * Floating Cadence launcher for Persic Heating & Air.
 * Opens an iframe chat. Local embed only until Kevin says otherwise.
 */
(function () {
  if (window.__persicCadenceWidgetLoaded) return;
  window.__persicCadenceWidgetLoaded = true;

  var BRAND = "#00bfff";
  var BRAND_INK = "#17324d";
  var LABEL = "Chat with Cadence at Persic Heating & Air";

  function scriptOrigin() {
    var scripts = document.getElementsByTagName("script");
    for (var i = scripts.length - 1; i >= 0; i--) {
      var src = scripts[i].src || "";
      if (src.indexOf("widget.js") !== -1) {
        try {
          return new URL(src).origin;
        } catch (e) {
          /* fall through */
        }
      }
    }
    return "http://127.0.0.1:8795";
  }

  var origin = scriptOrigin();
  var open = false;

  var btn = document.createElement("button");
  btn.type = "button";
  btn.id = "persic-cadence-launcher";
  btn.setAttribute("aria-label", LABEL);
  btn.setAttribute("title", LABEL);
  btn.innerHTML =
    '<span aria-hidden="true" style="display:inline-grid;place-items:center;width:28px;height:28px;border-radius:8px;background:#fff;color:#00344d;font:700 16px Trebuchet MS,Segoe UI,sans-serif;margin-right:8px">C</span><span>Chat</span>';
  Object.assign(btn.style, {
    position: "fixed",
    right: "16px",
    bottom: "16px",
    zIndex: "2147483000",
    background: BRAND,
    color: BRAND_INK,
    border: "0",
    borderRadius: "999px",
    padding: "12px 16px 12px 12px",
    font: '700 15px "Trebuchet MS", "Segoe UI", sans-serif',
    cursor: "pointer",
    boxShadow: "0 6px 18px rgba(23,50,77,.22)",
    display: "inline-flex",
    alignItems: "center",
    minHeight: "58px",
  });

  var panel = document.createElement("div");
  Object.assign(panel.style, {
    position: "fixed",
    right: "12px",
    bottom: "84px",
    width: "min(380px, calc(100vw - 24px))",
    height: "min(560px, calc(100vh - 110px))",
    zIndex: "2147483000",
    display: "none",
    borderRadius: "12px",
    overflow: "hidden",
    boxShadow: "0 12px 40px rgba(23,50,77,.28)",
    border: "1px solid #cfe8f5",
    background: "#fff",
  });

  var frame = document.createElement("iframe");
  frame.title = LABEL;
  frame.setAttribute("title", LABEL);
  frame.setAttribute(
    "sandbox",
    "allow-scripts allow-popups allow-popups-to-escape-sandbox allow-top-navigation allow-forms allow-same-origin",
  );
  frame.src = origin + "/embed";
  Object.assign(frame.style, {
    width: "100%",
    height: "100%",
    border: "0",
  });
  panel.appendChild(frame);

  function setOpen(next) {
    open = next;
    panel.style.display = open ? "block" : "none";
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      try {
        frame.contentWindow &&
          frame.contentWindow.postMessage({ type: "cadence-focus" }, "*");
        setTimeout(function () {
          try {
            var doc = frame.contentDocument;
            if (doc) {
              var input = doc.getElementById("msg");
              if (input) input.focus();
            }
          } catch (e) {
            /* cross-origin focus best-effort */
          }
        }, 50);
      } catch (e) {
        /* ignore */
      }
    }
  }

  btn.addEventListener("click", function () {
    setOpen(!open);
  });
  btn.setAttribute("aria-expanded", "false");
  btn.setAttribute("aria-controls", "persic-cadence-panel");
  panel.id = "persic-cadence-panel";

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && open) {
      setOpen(false);
      btn.focus();
    }
  });

  document.body.appendChild(panel);
  document.body.appendChild(btn);
})();
