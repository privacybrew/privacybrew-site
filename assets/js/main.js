// PrivacyBrew site: small, dependency-free interaction layer.
// Two jobs only: fade/slide sections into view on scroll, and toggle the
// mobile nav. No frameworks, no analytics, nothing phoning home. Same
// spirit as the app itself.

// Smooth wheel scrolling, desktop only. A mouse wheel or laptop trackpad
// moves the page in steps; this turns them into one continuous glide. Each
// frame the page moves a fixed share of the distance that is left, based on
// the real time between frames (the way the Lenis library does it, without
// adding a library). A stream of small trackpad events therefore gives one
// smooth motion, and a single wheel step settles in about 1.1 s.
// Touch screens, keyboards, scrollbars and links keep the browser's own
// scrolling. Off when the user asks for reduced motion.
(() => {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  if (!finePointer.matches || !("requestAnimationFrame" in window)) return;

  // 0.1 of the remaining distance per 60 Hz frame, at any frame rate.
  const TAU = 158;
  const root = document.scrollingElement || document.documentElement;
  let target = window.scrollY;
  let current = target;
  let last = 0;
  let frame = 0;
  let selfScroll = false;

  const maxScroll = () => root.scrollHeight - window.innerHeight;
  const stop = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    target = current = window.scrollY;
  };

  // True if the wheel is over something that scrolls by itself in that
  // direction (a code box, a list, a text area): leave that to the browser.
  // The cheap size check comes first, so most elements cost nothing.
  const innerScroller = (el, dy) => {
    for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      if (el.matches && el.matches("textarea, select, input, iframe, [data-native-scroll]")) return true;
      if (el.scrollHeight > el.clientHeight + 1) {
        const oy = getComputedStyle(el).overflowY;
        if (oy === "auto" || oy === "scroll") {
          const atTop = el.scrollTop <= 0;
          const atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
          if ((dy < 0 && !atTop) || (dy > 0 && !atEnd)) return true;
        }
      }
    }
    return false;
  };

  const step = (now) => {
    const dt = last ? Math.min(64, now - last) : 16.7;
    last = now;
    current += (target - current) * (1 - Math.exp(-dt / TAU));
    if (Math.abs(target - current) < 0.5) current = target;
    selfScroll = true;
    window.scrollTo({ top: current, behavior: "instant" });
    frame = current === target ? 0 : requestAnimationFrame(step);
  };

  window.addEventListener("wheel", (e) => {
    if (reduce.matches || e.defaultPrevented || e.ctrlKey || e.metaKey) return;
    let dy = e.deltaY;
    if (Math.abs(e.deltaX) > Math.abs(dy) || dy === 0) return;
    if (e.deltaMode === 1) dy *= 16;
    else if (e.deltaMode === 2) dy *= window.innerHeight;
    if (innerScroller(e.target, dy)) return;
    if (document.querySelector(".nav-links.open")) return;
    e.preventDefault();
    if (!frame) {
      target = current = window.scrollY;
      last = 0;
      frame = requestAnimationFrame(step);
    }
    target = Math.max(0, Math.min(maxScroll(), target + dy));
  }, { passive: false });

  // Any other way of scrolling takes over at once.
  window.addEventListener("scroll", () => {
    if (selfScroll) { selfScroll = false; return; }
    if (!frame) target = current = window.scrollY;
  }, { passive: true });
  ["mousedown", "keydown", "touchstart"].forEach((type) =>
    window.addEventListener(type, () => { if (frame) stop(); }, { passive: true }));
  document.addEventListener("click", (e) => { if (frame && e.target.closest && e.target.closest("a[href^='#']")) stop(); });
  window.addEventListener("resize", () => { target = Math.min(target, maxScroll()); });
})();

// Lets the CSS hide diagram parts until they rise into view. Without JS
// they simply stay visible.
document.documentElement.classList.add("js-dg");

document.addEventListener("DOMContentLoaded", () => {
  const revealEls = document.querySelectorAll(".reveal");
  const reveal = (el) => el.classList.add("in");

  // Anything already in (or near) the viewport on load should just be
  // visible immediately: no fade delay, and no dependency on the
  // IntersectionObserver callback ever firing for it.
  revealEls.forEach((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight && rect.bottom > 0) reveal(el);
  });

  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            reveal(entry.target);
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    revealEls.forEach((el) => {
      if (!el.classList.contains("in")) io.observe(el);
    });
  } else {
    // No IntersectionObserver support: just show everything.
    revealEls.forEach(reveal);
  }

  // Safety net: never let content stay invisible because of a browser
  // quirk or an observer that doesn't fire. Force everything visible
  // shortly after load no matter what.
  window.setTimeout(() => revealEls.forEach(reveal), 2000);

  const toggle = document.querySelector(".nav-toggle");
  const links = document.querySelector(".nav-links");
  if (toggle && links) {
    const setOpen = (open) => {
      links.classList.toggle("open", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    };
    toggle.addEventListener("click", (e) => {
      e.stopPropagation();
      setOpen(!links.classList.contains("open"));
    });
    links.addEventListener("click", (e) => {
      if (e.target.closest("a")) setOpen(false);
    });
    document.addEventListener("click", (e) => {
      if (links.classList.contains("open") && !links.contains(e.target)) setOpen(false);
    });
    // Close the menu when the phone rotates or the window gets wide.
    const narrow = window.matchMedia("(max-width: 900px)");
    const closeOnChange = () => setOpen(false);
    if (narrow.addEventListener) narrow.addEventListener("change", closeOnChange);
    window.addEventListener("orientationchange", closeOnChange);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && links.classList.contains("open")) {
        setOpen(false);
        toggle.focus();
      }
    });
  }

  // Mobile floating section tracker: highlights which of the main
  // content sections is currently in view, and shows/hides itself so it
  // only appears once you've scrolled past the hero and disappears again
  // once you reach the final CTA/footer (nothing left to "track" there).
  const tracker = document.getElementById("section-tracker");
  if (tracker) {
    const trackerLinks = tracker.querySelectorAll("a[data-section]");
    const setActive = (id) => {
      trackerLinks.forEach((a) => a.classList.toggle("active", a.dataset.section === id));
    };

    const sectionIds = ["features", "tools", "why-it-matters", "how-it-works", "compare"];
    const sections = sectionIds
      .map((id) => document.getElementById(id))
      .filter(Boolean);
    const hero = document.querySelector(".hero");
    const cta = document.getElementById("cta");

    // A plain scroll-position check rather than IntersectionObserver:
    // with several tall sections back to back, two separate observers
    // (one per section) can fire in a batch in DOM-unrelated order, so
    // the *previous* section's callback can "win" and stay highlighted
    // after you've already scrolled into the next one. Walking the
    // sections in document order and taking the last one whose top has
    // crossed the reference line is unambiguous by construction.
    const REF_LINE_RATIO = 0.35;
    let ticking = false;
    const update = () => {
      ticking = false;
      const refLine = window.innerHeight * REF_LINE_RATIO;

      let current = null;
      sections.forEach((el) => {
        if (el.getBoundingClientRect().top <= refLine) current = el;
      });
      if (current) setActive(current.id);

      const heroVisible = hero ? hero.getBoundingClientRect().bottom > 80 : false;
      const ctaVisible = cta ? cta.getBoundingClientRect().top <= refLine : false;
      tracker.classList.toggle("visible", !heroVisible && !ctaVisible);

      // Hide while scrolling down so the bar does not cover what you read.
      // Show again when you scroll up or stop near a section start.
      const y = window.scrollY;
      if (Math.abs(y - lastY) > 6) {
        tracker.classList.toggle("tucked", y > lastY);
        lastY = y;
      }
    };
    let lastY = window.scrollY;

    window.addEventListener(
      "scroll",
      () => {
        if (!ticking) {
          ticking = true;
          window.requestAnimationFrame(update);
        }
      },
      { passive: true }
    );
    window.addEventListener("resize", update);
    update();
  }
  // ---------- Diagrams and motion ----------
  // CSS does the animation. JS only sets state classes, and stops the
  // loops when a diagram is off screen or the tab is hidden.
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const still = () => motionQuery.matches;
  const hasIO = "IntersectionObserver" in window;

  // Calls show/hide when el enters/leaves the screen (and on tab hide).
  const watch = (el, show, hide, threshold) => {
    let onScreen = false;
    const sync = () => (onScreen && !document.hidden ? show() : hide());
    document.addEventListener("visibilitychange", sync);
    if (!hasIO) { onScreen = true; sync(); return; }
    new IntersectionObserver(
      (entries) => entries.forEach((e) => { onScreen = e.isIntersecting; sync(); }),
      { threshold: threshold || 0 }
    ).observe(el);
  };

  // .in = parts rise (once). .live = loops run (only while on screen).
  document.querySelectorAll(".dg, [data-live]").forEach((el) => {
    watch(
      el,
      () => el.classList.add("in", "live"),
      () => el.classList.remove("live"),
      0.15
    );
  });

  const stepCards = (el) => (el.closest("section") || document).querySelectorAll("[data-step-card]");

  // Home "How it works": select a step; the diagram and step card follow.
  // It moves to the next step by itself only while on screen, and stops
  // for good when you select a step.
  document.querySelectorAll("[data-stepper]").forEach((box) => {
    const btns = box.querySelectorAll("[data-step-btn]");
    const cards = stepCards(box);
    let cur = 1;
    let timer = 0;
    let user = false;
    const set = (i) => {
      cur = i;
      box.dataset.step = String(i);
      btns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.stepBtn === String(i))));
      cards.forEach((c) => c.classList.toggle("is-active", c.dataset.stepCard === String(i)));
    };
    const stop = () => { window.clearInterval(timer); timer = 0; };
    const start = () => {
      if (!timer && !user && !still()) timer = window.setInterval(() => set((cur % btns.length) + 1), 3800);
    };
    btns.forEach((b) =>
      b.addEventListener("click", () => { user = true; stop(); set(Number(b.dataset.stepBtn)); })
    );
    watch(box, start, stop, 0.4);
  });

  // Extension "How it works": without/with toggle, and boxes you can
  // select to read what each part does.
  document.querySelectorAll("[data-ba]").forEach((ba) => {
    const btns = ba.querySelectorAll("[data-ba-set]");
    const nodes = ba.querySelectorAll(".dg-node");
    const title = ba.querySelector("[data-detail-title]");
    const text = ba.querySelector("[data-detail-text]");
    const cards = stepCards(ba);
    let selected = ba.querySelector('.dg-node[aria-pressed="true"]') || nodes[0];
    let touched = false;
    const show = (t, x) => { title.textContent = t; text.textContent = x; };
    const pick = (node) => {
      selected = node;
      nodes.forEach((n) => n.setAttribute("aria-pressed", String(n === node)));
      show(node.dataset.title, node.dataset.text);
      cards.forEach((c) => c.classList.toggle("is-active", c.dataset.stepCard === node.dataset.step));
    };
    const setState = (s) => {
      ba.dataset.state = s;
      btns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.baSet === s)));
      if (s === "before") {
        show(ba.dataset.beforeTitle, ba.dataset.beforeText);
        cards.forEach((c) => c.classList.remove("is-active"));
      } else if (selected) {
        pick(selected);
      }
    };
    btns.forEach((b) => b.addEventListener("click", () => { touched = true; setState(b.dataset.baSet); }));
    nodes.forEach((n) => {
      n.addEventListener("click", () => { touched = true; pick(n); });
      n.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); touched = true; pick(n); }
      });
    });
    // Tell the story once: start at "without", then change to "with"
    // a moment after it comes into view. Not with reduced motion.
    if (!still()) {
      setState("before");
      let pending = 0;
      watch(
        ba,
        () => {
          if (!touched && !pending && ba.dataset.state === "before") {
            pending = window.setTimeout(() => { if (!touched) setState("after"); }, 2400);
          }
        },
        () => { window.clearTimeout(pending); pending = 0; },
        0.5
      );
    }
  });

  // Check page: a result number counts up once when you first see it.
  // The final number is in the page from the start (for screen readers).
  const countUp = (el) => {
    const end = Number(el.textContent);
    if (el.dataset.counted || !(end > 1) || end > 9999) return;
    el.dataset.counted = "1";
    if (still()) return;
    const run = () => {
      const t0 = performance.now();
      const tick = (now) => {
        const k = Math.min(1, (now - t0) / 900);
        el.textContent = String(Math.round(end * (1 - Math.pow(1 - k, 3))));
        if (k < 1) window.requestAnimationFrame(tick);
      };
      window.requestAnimationFrame(tick);
    };
    if (!hasIO) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); run(); }
    }, { threshold: 0.6 });
    io.observe(el);
  };
  document.querySelectorAll(".check-body").forEach((body) => {
    const scan = () => body.querySelectorAll(".check-hero-value:not(.check-mono)").forEach(countUp);
    new MutationObserver(scan).observe(body, { childList: true, subtree: true });
    scan();
  });
});

// Learn index: the Start here deck and the themed rows. No libraries.
(() => {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

  // ---------- A: circular deck ----------
  document.querySelectorAll(".deck").forEach((deck) => {
    const stage = deck.querySelector(".deck-stage");
    const cards = [...stage.querySelectorAll(".pc")];
    const count = deck.querySelector(".deck-count");
    const n = cards.length;
    if (n < 2) return;
    deck.classList.add("on");
    cards.forEach((c) => c.setAttribute("draggable", "false"));

    const STEP = n > 10 ? 22 : 27;           // degrees between cards on the ring
    const RAD = Math.PI / 180;
    const TAU = 110;                          // glide time constant, ms
    let R = 0, PX = 1, pos = 0, target = 0, frame = 0, last = 0, front = -1;

    const measure = () => {
      const w = cards[0].offsetWidth || 280;
      R = (w * 1.04) / Math.sin(STEP * RAD);   // side cards sit just clear of the front card
      PX = R * Math.sin(STEP * RAD);          // pixels of drag per card
    };
    const wrap = (d) => { d = ((d % n) + n) % n; return d > n / 2 ? d - n : d; };

    const render = () => {
      for (let i = 0; i < n; i++) {
        const d = wrap(i - pos), a = Math.abs(d), th = d * STEP;
        const x = R * Math.sin(th * RAD), z = R * (Math.cos(Math.min(90, Math.abs(th)) * RAD) - 1);
        const c = cards[i];
        c.style.transform = `translate3d(${x.toFixed(1)}px,0,${z.toFixed(1)}px) rotateY(${th.toFixed(2)}deg)`;
        c.style.zIndex = String(1000 - Math.round(a * 10));
        const op = Math.max(0, Math.min(1, 3.3 - a));
        c.style.opacity = op.toFixed(3);
        c.style.pointerEvents = op < 0.5 ? "none" : "";
        c.style.setProperty("--dim", Math.min(0.8, a * 0.42).toFixed(3));
      }
      const f = ((Math.round(pos) % n) + n) % n;
      if (f !== front) {
        if (front >= 0) cards[front].classList.remove("is-front");
        cards[f].classList.add("is-front");
        front = f;
        count.textContent = `${f + 1} of ${n}`;
      }
    };
    const tick = (now) => {
      const dt = last ? Math.min(64, now - last) : 16.7; last = now;
      pos += (target - pos) * (1 - Math.exp(-dt / TAU));
      if (Math.abs(target - pos) < 0.0015) pos = target;
      render();
      frame = pos === target ? 0 : requestAnimationFrame(tick);
    };
    const kick = () => {
      if (reduce.matches) { pos = target; render(); return; }
      if (!frame) { last = 0; frame = requestAnimationFrame(tick); }
    };
    const go = (step) => { target = Math.round(target) + step; kick(); };
    const goTo = (i) => { target = Math.round(target + wrap(i - target)); kick(); };

    deck.querySelector(".deck-prev").addEventListener("click", () => go(-1));
    deck.querySelector(".deck-next").addEventListener("click", () => go(1));
    deck.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      go(e.key === "ArrowRight" ? 1 : -1);
      if (stage.contains(document.activeElement)) cards[((Math.round(target) % n) + n) % n].focus({ preventScroll: true });
    });
    // Tab to a card: bring it to the front.
    stage.addEventListener("focusin", (e) => {
      const i = cards.indexOf(e.target.closest(".pc"));
      if (i >= 0 && i !== ((Math.round(target) % n) + n) % n) goTo(i);
    });

    // Drag with mouse, pen or finger. Up and down still scroll the page.
    let down = null, dragging = false, moved = false, samples = [];
    stage.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      down = { x: e.clientX, y: e.clientY, pos0: pos, id: e.pointerId };
      dragging = false; moved = false; samples = [];
    });
    stage.addEventListener("pointermove", (e) => {
      if (!down || e.pointerId !== down.id) return;
      // Mouse button already up (released outside the deck): this is a hover, not a drag.
      if (e.pointerType === "mouse" && e.buttons === 0) { release(); return; }
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (!dragging) {
        if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy)) return;
        dragging = moved = true;
        stage.setPointerCapture(e.pointerId);
        stage.classList.add("dragging");
        if (frame) { cancelAnimationFrame(frame); frame = 0; }
      }
      pos = target = down.pos0 - dx / PX;
      samples.push([e.timeStamp, pos]); if (samples.length > 6) samples.shift();
      render();
    });
    const release = (e) => {
      if (!down || (e && e.pointerId !== undefined && e.pointerId !== down.id)) return;
      const from = Math.round(down.pos0);
      down = null;
      if (!dragging) return;
      dragging = false;
      stage.classList.remove("dragging");
      let v = 0;
      if (samples.length > 1) {
        const [t0, p0] = samples[0], [t1, p1] = samples[samples.length - 1];
        if (t1 > t0) v = (p1 - p0) / (t1 - t0);          // cards per ms
      }
      target = Math.round(pos + Math.max(-3, Math.min(3, v * 220)));
      // A flick turns one card. A longer drag can turn more, as far as the finger went.
      const reach = Math.max(1, Math.round(Math.abs(pos - from)));
      target = Math.max(from - reach, Math.min(from + reach, target));
      kick();
    };
    // Chrome-based browsers on phones (Chrome, Brave, Samsung Internet) can cancel a fast side
    // swipe that starts on a card. Once the swipe is ours, tell the browser so. Up and down still scroll.
    stage.addEventListener("touchmove", (e) => { if (dragging && e.cancelable) e.preventDefault(); }, { passive: false });
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("blur", () => release());
    // A drag is not a tap. A tap on a side card brings it to the front.
    stage.addEventListener("click", (e) => {
      const c = e.target.closest(".pc");
      if (!c) return;
      if (moved) { e.preventDefault(); moved = false; return; }
      const i = cards.indexOf(c);
      if (i !== front) { e.preventDefault(); goTo(i); }
    });

    // Sideways trackpad swipe or Shift + wheel turns the deck.
    let snap = 0;
    stage.addEventListener("wheel", (e) => {
      const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : (e.shiftKey ? e.deltaY : 0);
      if (!dx) return;
      e.preventDefault();
      target += (e.deltaMode === 1 ? dx * 16 : dx) / (PX * 1.4);
      kick();
      clearTimeout(snap);
      snap = setTimeout(() => { target = Math.round(target); kick(); }, 140);
    }, { passive: false });

    window.addEventListener("resize", () => { measure(); render(); });
    measure(); render();
  });

  // ---------- B: themed rows ----------
  document.querySelectorAll(".shelf").forEach((shelf) => {
    const row = shelf.querySelector(".shelf-row");
    const prev = shelf.querySelector(".shelf-prev"), next = shelf.querySelector(".shelf-next");
    const sync = () => {
      prev.disabled = row.scrollLeft < 4;
      next.disabled = row.scrollLeft + row.clientWidth > row.scrollWidth - 4;
    };
    const by = (dir) => {
      const card = row.querySelector(".pc");
      const stepPx = card ? card.offsetWidth + 16 : row.clientWidth * 0.8;
      const k = Math.max(1, Math.floor(row.clientWidth / stepPx));
      row.scrollBy({ left: dir * k * stepPx, behavior: reduce.matches ? "auto" : "smooth" });
    };
    prev.addEventListener("click", () => by(-1));
    next.addEventListener("click", () => by(1));
    row.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    sync();
  });
})();

// Learn pages: "Words to know" as a row of word buttons, like the app.
// Tap a word to see its meaning under the row; tap it again to close it.
// One meaning shows at a time. Without JavaScript the full list of words
// and meanings shows instead. Text is copied with textContent only.
(() => {
  document.querySelectorAll(".learn-words").forEach((box, n) => {
    const list = box.querySelector("dl");
    const items = list ? [...list.querySelectorAll(":scope > div")] : [];
    const heading = box.querySelector("h2");
    if (!items.length || !heading) return;
    const row = document.createElement("div");
    row.className = "lw-chips";
    const panel = document.createElement("p");
    panel.className = "lw-meaning";
    panel.id = `lw-meaning-${n}`;
    panel.hidden = true;
    let open = null;
    items.forEach((item) => {
      const word = item.querySelector("dt").textContent;
      const meaning = item.querySelector("dd").textContent;
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "lw-chip";
      chip.textContent = word;
      chip.setAttribute("aria-expanded", "false");
      chip.setAttribute("aria-controls", panel.id);
      chip.addEventListener("click", () => {
        if (open) open.setAttribute("aria-expanded", "false");
        if (open === chip) { open = null; panel.hidden = true; return; }
        open = chip;
        chip.setAttribute("aria-expanded", "true");
        const strong = document.createElement("strong");
        strong.textContent = word;
        panel.replaceChildren(strong, `: ${meaning}`);
        panel.hidden = false;
      });
      row.append(chip);
    });
    const hint = document.createElement("span");
    hint.className = "lw-hint";
    hint.textContent = ": tap a word to see what it means";
    heading.append(hint);
    list.replaceWith(row, panel);
    box.classList.add("is-chips");
  });
})();
