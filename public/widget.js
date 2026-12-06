/**
 * Floating Cadence launcher for Persic Heating & Air.
 * Opens an iframe chat. Local embed only until Kevin says otherwise.
 */
(function () {
  if (window.__persicCadenceWidgetLoaded) return;
  window.__persicCadenceWidgetLoaded = true;

  var BRAND = "#00bfff";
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
  btn.setAttribute("aria-label", LABEL);
  btn.setAttribute("title", LABEL);
  btn.textContent = "Chat";
  Object.assign(btn.style, {
    position: "fixed",
    right: "20px",
    bottom: "20px",
    zIndex: "2147483000",
    background: BRAND,
    color: "#fff",
    border: "0",
    borderRadius: "999px",
    padding: "14px 18px",
    font: '600 15px "Trebuchet MS", "Segoe UI", sans-serif',
    cursor: "pointer",
    boxShadow: "0 6px 18px rgba(0,0,0,.18)",
  });

  var panel = document.createElement("div");
  Object.assign(panel.style, {
    position: "fixed",
    right: "20px",
    bottom: "76px",
    width: "min(380px, calc(100vw - 24px))",
    height: "min(560px, calc(100vh - 100px))",
    zIndex: "2147483000",
    display: "none",
    borderRadius: "12px",
    overflow: "hidden",
    boxShadow: "0 12px 40px rgba(0,0,0,.22)",
    border: "1px solid #cfe8f5",
    background: "#fff",
  });

  var frame = document.createElement("iframe");
  frame.title = LABEL;
  frame.setAttribute("title", LABEL);
  frame.src = origin + "/embed";
  Object.assign(frame.style, {
    width: "100%",
    height: "100%",
    border: "0",
  });
  panel.appendChild(frame);

  btn.addEventListener("click", function () {
    open = !open;
    panel.style.display = open ? "block" : "none";
    btn.setAttribute("aria-expanded", open ? "true" : "false");
  });
  btn.setAttribute("aria-expanded", "false");
  btn.setAttribute("aria-controls", "persic-cadence-panel");
  panel.id = "persic-cadence-panel";

  document.body.appendChild(panel);
  document.body.appendChild(btn);
})();
