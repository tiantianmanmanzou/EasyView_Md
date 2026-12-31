(() => {
  const canvas = document.getElementById("stage");
  const ctx = canvas.getContext("2d");
  const hud = document.getElementById("hud");
  const titleScreen = document.getElementById("title-screen");
  const cardScreen = document.getElementById("card-screen");
  const endScreen = document.getElementById("end-screen");
  const startBtn = document.getElementById("start-btn");
  const cardBtn = document.getElementById("card-btn");
  const replayBtn = document.getElementById("replay-btn");
  const chapterKicker = document.getElementById("chapter-kicker");
  const chapterName = document.getElementById("chapter-name");
  const dewCount = document.getElementById("dew-count");
  const percentEl = document.getElementById("percent");
  const storyLine = document.getElementById("story-line");
  const hintEl = document.getElementById("hint");
  const biteBtn = document.getElementById("bite-btn");
  const cardKicker = document.getElementById("card-kicker");
  const cardTitle = document.getElementById("card-title");
  const cardBody = document.getElementById("card-body");
  const endBody = document.getElementById("end-body");
  const endStats = document.getElementById("end-stats");

  const BITE = 14;
  const STUCK_AT = 99;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const chapters = [
    {
      kicker: "第一片叶子",
      name: "醒来",
      sky: ["#f7f0e4", "#ead7b4"],
      hill: "#d7c49a",
      intro: "团子在叶柄上醒来。奶奶说过，吃完一片叶子，就会离会飞的那天近一点。先往右拖，让它吃出第一条路。",
      idle: "叶子还很长。团子舔了舔嘴唇，等你决定下一口。",
      dews: [
        { at: 28, text: "第一口是甜的，像刚晒过的早晨。" },
        { at: 58, text: "叶脉里有一点阳光的味道。" },
      ],
      event: null,
      stuck: "肚子圆了。最后一口，团子怎么也张不开嘴。按住右边那一点叶尖。",
      clear: "叶子只剩叶柄。团子打了个嗝，彩色的小圆点散开，翅膀第一次张开。",
    },
    {
      kicker: "第二片叶子",
      name: "露水",
      sky: ["#eef3df", "#d5e0b8"],
      hill: "#c5d0a2",
      intro: "新的叶子上停着露水。吃过露水，夏天就会被记住。往回拖的话，叶子会重新长出来，露水也会再停上去。",
      idle: "露水在前面晃。慢一点吃，别错过它们。",
      dews: [
        { at: 22, text: "露水里有一座小花园。" },
        { at: 46, text: "奶奶在浇最后一盆薄荷。" },
        { at: 74, text: "风把一片旧叶子吹得很远。" },
      ],
      event: null,
      stuck: "三颗露水都记住了吗？最后一口还是太撑。按住叶尖，帮它鼓起勇气。",
      clear: "这一片也吃完了。蝴蝶停在叶柄上，轻轻碰了碰下一颗还没醒的小脑袋。",
    },
    {
      kicker: "第三片叶子",
      name: "雨",
      sky: ["#d9e2ea", "#b7c6d2"],
      hill: "#9aafb8",
      intro: "夜里下雨了。雨水会把吃过的地方重新泡开，叶子一点点长回去。要一直往前拖，路才不会被雨收回去。",
      idle: "雨还在下。松开手，叶子就会慢慢长回来。",
      dews: [
        { at: 34, text: "雨滴落在叶面上，像有人在敲门。" },
        { at: 70, text: "团子决定，雨停之前也要把路走完。" },
      ],
      event: "rain",
      stuck: "雨停在叶尖上。最后一口沾着水，更难下咽。按住那一点绿。",
      clear: "雨后的叶子被吃完了。翅膀上还挂着一滴水，亮得像一颗小月亮。",
    },
    {
      kicker: "第四片叶子",
      name: "鸟影",
      sky: ["#f3e0c4", "#e2b888"],
      hill: "#c99562",
      intro: "傍晚有影子从叶子上掠过。影子还在的时候，团子会缩成一团。等影子走了，再继续往前吃。",
      idle: "天边很安静。留意那道会突然盖下来的影子。",
      dews: [
        { at: 30, text: "影子过去以后，叶子比刚才更香。" },
        { at: 64, text: "远处有鸟叫，可它没有停下来。" },
      ],
      event: "shadow",
      stuck: "影子走了，叶子只剩尖尖。团子闭着眼。按住叶尖，告诉它现在安全。",
      clear: "最后一道影子离开了。团子变成的蝴蝶，比影子飞得更轻。",
    },
    {
      kicker: "最后一片叶子",
      name: "最后一口",
      sky: ["#2c3148", "#6a4d62"],
      hill: "#3d3450",
      night: true,
      intro: "夏天只剩这一片叶子。风会轻轻把路往回推。吃到百分之九十九的时候，整个夏天都会停在那一口上。",
      idle: "叶尖在夜色里发亮。别急，最后一口本来就该慢慢来。",
      dews: [
        { at: 26, text: "它想起自己还是一颗小圆脑袋的早晨。" },
        { at: 52, text: "每一片被吃掉的叶子，都变成了身后的路。" },
        { at: 80, text: "会飞，不是为了离开夏天，是为了把夏天带走。" },
      ],
      event: "wind",
      stuck: "百分之九十九。团子太满了，也太舍不得。按住叶尖，陪它吃完最后一口。",
      clear: "最后一口下去了。叶子只剩叶柄，蝴蝶朝着有灯的地方飞去。",
    },
  ];

  const state = {
    mode: "title",
    chapter: 0,
    progress: 0,
    target: 0,
    dragging: false,
    pointerX: 0,
    hold: 0,
    finale: 0,
    kiss: 0,
    time: 0,
    idleFor: 0,
    dewGot: 0,
    dewTotal: 0,
    collectedDews: new Set(),
    stuckTimes: 0,
    line: "",
    shadowT: 0,
    shadowOn: false,
    particles: [],
    balls: [],
    butterfly: null,
    chomp: 0,
    blink: 0,
    nextBlink: 1.6,
    startedAt: 0,
  };

  let audio = null;
  let dpr = 1;
  let view = { w: 800, h: 600 };
  let last = performance.now();

  function chapter() {
    return chapters[state.chapter];
  }

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function ensureAudio() {
    if (audio) return audio;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audio = new Ctx();
    return audio;
  }

  function tone(freq, dur, type, gain, slide) {
    const ac = ensureAudio();
    if (!ac) return;
    if (ac.state === "suspended") ac.resume();
    const osc = ac.createOscillator();
    const amp = ac.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (slide) osc.frequency.exponentialRampToValueAtTime(slide, ac.currentTime + dur);
    amp.gain.setValueAtTime(0.0001, ac.currentTime);
    amp.gain.exponentialRampToValueAtTime(gain || 0.05, ac.currentTime + 0.02);
    amp.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    osc.connect(amp);
    amp.connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + dur + 0.02);
  }

  function sfx(kind) {
    if (kind === "bite") tone(180, 0.09, "triangle", 0.04, 90);
    else if (kind === "dew") {
      tone(660, 0.16, "sine", 0.045, 880);
      tone(990, 0.22, "sine", 0.03, 1320);
    } else if (kind === "stuck") tone(140, 0.28, "sine", 0.04, 110);
    else if (kind === "pop") {
      tone(420, 0.18, "triangle", 0.05, 180);
      tone(720, 0.3, "sine", 0.04, 240);
    } else if (kind === "wing") tone(520, 0.2, "sine", 0.03, 760);
    else if (kind === "kiss") tone(880, 0.18, "sine", 0.035, 1174);
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.w = window.innerWidth;
    view.h = window.innerHeight;
    canvas.width = Math.floor(view.w * dpr);
    canvas.height = Math.floor(view.h * dpr);
    canvas.style.width = view.w + "px";
    canvas.style.height = view.h + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function leafBox() {
    const w = Math.min(view.w * 0.78, 940);
    const h = clamp(view.h * 0.16, 78, 136);
    return {
      x: (view.w - w) / 2,
      y: view.h * 0.62,
      w,
      h,
    };
  }

  function progressFromX(x) {
    const leaf = leafBox();
    return clamp(((x - leaf.x) / leaf.w) * 100, 0, 100);
  }

  function shownPercent() {
    if (state.mode === "finale" || state.mode === "card" || state.mode === "ending") {
      if (state.mode === "finale" && state.finale < 0.55) return 99;
      if (state.progress >= 99.5 || state.mode !== "finale") return 100;
    }
    return Math.floor(clamp(state.progress, 0, STUCK_AT));
  }

  function setHud() {
    const ch = chapter();
    const night = !!ch.night && state.mode !== "title";
    hud.classList.toggle("night", night);
    chapterKicker.textContent = ch.kicker;
    chapterName.textContent = ch.name;
    dewCount.textContent = "露水 " + state.dewGot;
    const shown = state.mode === "title" ? 0 : shownPercent();
    percentEl.textContent = shown + "%";
    percentEl.setAttribute("aria-valuenow", String(shown));
    storyLine.textContent = state.line;
    if (state.mode === "stuck") hintEl.textContent = "按住叶尖，或按住空格";
    else if (state.mode === "play" && ch.event === "rain") hintEl.textContent = "雨会让叶子长回来，别松手太久";
    else if (state.mode === "play" && ch.event === "shadow") hintEl.textContent = state.shadowOn ? "影子还在，先停住嘴" : "影子走了，可以继续吃";
    else if (state.mode === "play" && ch.event === "wind") hintEl.textContent = "夜风会把进度轻轻推回去";
    else if (state.mode === "play") hintEl.textContent = "左右拖动叶子。往回拖，叶子会重新长出来";
    else hintEl.textContent = "";
    biteBtn.classList.toggle("hidden", state.mode !== "stuck");
  }

  function show(el, on) {
    el.classList.toggle("hidden", !on);
  }

  function openCard(kicker, title, body, button) {
    state.mode = "card";
    cardKicker.textContent = kicker;
    cardTitle.textContent = title;
    cardBody.textContent = body;
    cardBtn.textContent = button;
    show(cardScreen, true);
    show(hud, false);
    show(titleScreen, false);
    show(endScreen, false);
    setHud();
  }

  function beginChapter(index, withKiss) {
    state.chapter = index;
    state.progress = 0;
    state.target = 0;
    state.hold = 0;
    state.finale = 0;
    state.kiss = withKiss ? 2.6 : 0;
    state.idleFor = 0;
    state.line = chapter().intro;
    state.shadowT = 0;
    state.shadowOn = false;
    state.particles = [];
    state.balls = [];
    state.butterfly = withKiss ? { x: 0.18, y: -1.4, kiss: true } : null;
    state.mode = withKiss ? "kiss" : "play";
    show(cardScreen, false);
    show(titleScreen, false);
    show(endScreen, false);
    show(hud, true);
    if (withKiss) sfx("kiss");
    setHud();
  }

  function startGame() {
    ensureAudio();
    state.dewGot = 0;
    state.collectedDews = new Set();
    state.dewTotal = chapters.reduce((n, ch) => n + ch.dews.length, 0);
    state.stuckTimes = 0;
    state.startedAt = performance.now();
    state.chapter = 0;
    openCard(chapters[0].kicker, chapters[0].name, chapters[0].intro, "开始吃第一片叶子");
    cardBtn.dataset.next = "0";
  }

  function collectDews(prev, next) {
    const ch = chapter();
    ch.dews.forEach((dew) => {
      const key = state.chapter + ":" + dew.at;
      const was = prev + 0.001 >= dew.at;
      const now = next + 0.001 >= dew.at;
      if (!was && now && !state.collectedDews.has(key)) {
        state.collectedDews.add(key);
        state.dewGot += 1;
        state.line = dew.text;
        sfx("dew");
        burst(dew.at, "#d7f3ff", 10);
      }
    });
  }

  function burst(at, color, count) {
    const leaf = leafBox();
    const x = leaf.x + leaf.w * (at / 100);
    const y = leaf.y;
    for (let i = 0; i < count; i++) {
      state.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 80,
        vy: -30 - Math.random() * 70,
        life: 0.7 + Math.random() * 0.4,
        color,
        r: 2 + Math.random() * 3,
      });
    }
  }

  function enterStuck() {
    state.mode = "stuck";
    state.target = STUCK_AT;
    state.progress = Math.min(state.progress, STUCK_AT);
    state.hold = 0;
    state.stuckTimes += 1;
    state.line = chapter().stuck;
    sfx("stuck");
    setHud();
  }

  function startFinale() {
    state.mode = "finale";
    state.finale = 0;
    state.progress = 100;
    state.target = 100;
    state.line = "最后一口……下去了。";
    sfx("bite");
    setHud();
  }

  function finishChapter() {
    const ch = chapter();
    if (state.chapter >= chapters.length - 1) {
      const seconds = Math.max(1, Math.round((performance.now() - state.startedAt) / 1000));
      state.mode = "ending";
      show(hud, false);
      show(endScreen, true);
      endBody.textContent = "团子把五个夏天都吃进了翅膀里。叶柄还在，下一次醒来的小脑袋，也会被轻轻碰一下。";
      endStats.innerHTML = "";
      [
        "记住的露水 " + state.dewGot + " / " + state.dewTotal,
        "在百分之九十九停住 " + state.stuckTimes + " 次",
        "这一趟用了 " + seconds + " 秒",
      ].forEach((text) => {
        const li = document.createElement("li");
        li.textContent = text;
        endStats.appendChild(li);
      });
      return;
    }
    openCard("变成蝴蝶", ch.name, ch.clear, "去下一片叶子");
    cardBtn.dataset.next = "1";
  }

  function pointerDown(ev) {
    if (state.mode !== "play" && state.mode !== "stuck") return;
    canvas.setPointerCapture(ev.pointerId);
    state.dragging = true;
    canvas.classList.add("dragging");
    state.pointerX = ev.clientX;
    applyPointer(ev.clientX);
  }

  function pointerMove(ev) {
    if (!state.dragging) return;
    state.pointerX = ev.clientX;
    applyPointer(ev.clientX);
  }

  function pointerUp() {
    state.dragging = false;
    canvas.classList.remove("dragging");
  }

  function applyPointer(x) {
    const next = progressFromX(x);
    if (state.mode === "stuck") {
      if (next < 92) {
        state.mode = "play";
        state.target = next;
        state.line = "叶子又长回来一点。最后一口，可以晚一点再吃。";
      } else {
        state.target = STUCK_AT;
      }
      return;
    }
    state.target = Math.min(next, STUCK_AT);
    state.idleFor = 0;
  }

  function update(dt) {
    state.time += dt;
    state.blink += dt;
    if (state.blink > state.nextBlink) {
      state.blink = 0;
      state.nextBlink = 1.4 + Math.random() * 2.2;
    }
    state.chomp = Math.max(0, state.chomp - dt);

    state.particles.forEach((p) => {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 90 * dt;
    });
    state.particles = state.particles.filter((p) => p.life > 0);

    if (state.mode === "kiss") {
      state.kiss -= dt;
      if (state.butterfly) {
        state.butterfly.y = lerp(state.butterfly.y, -0.15, 1 - Math.pow(0.001, dt));
      }
      if (state.kiss <= 0) {
        state.mode = "play";
        state.butterfly = null;
        state.line = chapter().idle;
      }
      setHud();
      return;
    }

    if (state.mode === "play" || state.mode === "stuck") {
      const ch = chapter();
      if (state.mode === "play") {
        if (ch.event === "rain" && !state.dragging) {
          state.target = Math.max(0, state.target - 11 * dt);
        }
        if (ch.event === "wind" && !state.dragging) {
          state.target = Math.max(0, state.target - 6 * dt);
        }
        if (ch.event === "shadow") {
          state.shadowT += dt;
          const cycle = state.shadowT % 5.2;
          state.shadowOn = cycle > 3.3 && cycle < 4.7;
          if (state.shadowOn && state.target > state.progress) state.target = state.progress;
        } else {
          state.shadowOn = false;
        }
      }

      const prev = state.progress;
      const follow = state.dragging ? 7.5 : 3.2;
      state.progress = lerp(state.progress, state.target, 1 - Math.pow(0.0008, dt * follow));
      if (Math.abs(state.progress - state.target) < 0.05) state.progress = state.target;

      if (state.progress > prev + 0.35 && state.chomp <= 0) {
        state.chomp = 0.16;
        if (Math.floor(state.progress / BITE) > Math.floor(prev / BITE)) sfx("bite");
      }

      collectDews(prev, state.progress);

      if (state.mode === "play") {
        if (!state.dragging) state.idleFor += dt;
        if (state.idleFor > 2.4 && state.progress < 98) state.line = ch.idle;
        if (state.progress >= STUCK_AT - 0.15 && state.target >= STUCK_AT - 0.4) enterStuck();
      }

      if (state.mode === "stuck") {
        const leaf = leafBox();
        const tipX = leaf.x + leaf.w;
        const holdingTip = state.dragging && state.pointerX > tipX - leaf.w * 0.16;
        const holdingKey = keys.space;
        if (holdingTip || holdingKey || biteHeld) state.hold += dt;
        else state.hold = Math.max(0, state.hold - dt * 1.6);
        if (state.hold >= (reduceMotion ? 0.35 : 1.15)) startFinale();
      }
    }

    if (state.mode === "finale") {
      state.finale += dt;
      const t = state.finale;
      if (t > 0.45 && t - dt <= 0.45) {
        sfx("pop");
        spawnBalls();
      }
      if (t > 1.15 && !state.butterfly) {
        state.butterfly = { x: 0.92, y: -0.2, kiss: false };
        sfx("wing");
        state.line = chapter().clear;
      }
      if (state.butterfly) {
        state.butterfly.y = -0.2 - Math.min(1.3, (t - 1.15) * 0.7);
        state.butterfly.x = 0.92 + Math.sin(t * 2.2) * 0.03;
      }
      state.balls.forEach((b) => {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.vy += 40 * dt;
        b.life -= dt;
      });
      if (t >= (reduceMotion ? 1.6 : 3.4)) finishChapter();
    }

    setHud();
  }

  function spawnBalls() {
    const colors = ["#f2a0c0", "#f0c14a", "#7ec8f0", "#c9a0f0", "#f08a62", "#8ed18a", "#f4e27a"];
    state.balls = [];
    for (let i = 0; i < 28; i++) {
      state.balls.push({
        x: 0.15 + Math.random() * 0.7,
        y: 0,
        vx: (Math.random() - 0.5) * 0.55,
        vy: -0.35 - Math.random() * 0.45,
        r: 6 + Math.random() * 10,
        color: colors[i % colors.length],
        life: 2.2,
      });
    }
  }

  function drawBackground(ch) {
    const g = ctx.createLinearGradient(0, 0, 0, view.h);
    g.addColorStop(0, ch.sky[0]);
    g.addColorStop(1, ch.sky[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, view.w, view.h);

    ctx.fillStyle = ch.night ? "rgba(255, 236, 190, 0.9)" : "rgba(255, 248, 230, 0.7)";
    ctx.beginPath();
    ctx.arc(view.w * 0.82, view.h * 0.16, ch.night ? 28 : 46, 0, Math.PI * 2);
    ctx.fill();
    if (!ch.night) {
      ctx.fillStyle = "rgba(255, 214, 120, 0.18)";
      ctx.beginPath();
      ctx.arc(view.w * 0.82, view.h * 0.16, 78, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = ch.night ? "rgba(255,255,255,0.05)" : "rgba(255,255,255,0.18)";
    for (let i = 0; i < 70; i++) {
      const x = (i * 97) % view.w;
      const y = (i * 53) % view.h;
      ctx.fillRect(x, y, 1.4, 1.4);
    }

    ctx.fillStyle = ch.hill;
    ctx.beginPath();
    ctx.moveTo(0, view.h * 0.78);
    ctx.quadraticCurveTo(view.w * 0.25, view.h * 0.68, view.w * 0.5, view.h * 0.8);
    ctx.quadraticCurveTo(view.w * 0.78, view.h * 0.9, view.w, view.h * 0.76);
    ctx.lineTo(view.w, view.h);
    ctx.lineTo(0, view.h);
    ctx.fill();

    ctx.fillStyle = ch.night ? "rgba(70, 90, 60, 0.55)" : "rgba(90, 130, 70, 0.28)";
    for (let i = 0; i < 9; i++) {
      const x = 30 + i * (view.w / 8);
      const base = view.h * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, base);
      ctx.quadraticCurveTo(x + 8, base - 28 - (i % 3) * 8, x + 18, base);
      ctx.fill();
    }

    if (ch.event === "rain" && (state.mode === "play" || state.mode === "stuck")) {
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 46; i++) {
        const x = (i * 97 + state.time * 140) % (view.w + 40) - 20;
        const y = (i * 53 + state.time * 260) % (view.h + 40) - 20;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 4, y + 14);
        ctx.stroke();
      }
    }

    if (ch.night) {
      ctx.fillStyle = "rgba(255, 244, 210, 0.8)";
      for (let i = 0; i < 18; i++) {
        const x = (i * 73) % view.w;
        const y = 40 + ((i * 37) % Math.floor(view.h * 0.35));
        ctx.globalAlpha = 0.35 + 0.4 * Math.sin(state.time * 2 + i);
        ctx.beginPath();
        ctx.arc(x, y, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawLeaf(leaf, progress) {
    const raw = clamp(progress, 0, 100) / 100;
    const eaten = state.mode === "stuck" ? Math.min(raw, 0.92) : raw;
    const bite = leaf.x + leaf.w * eaten;

    ctx.save();
    ctx.fillStyle = "rgba(60, 40, 20, 0.18)";
    ctx.beginPath();
    ctx.ellipse(bite + (leaf.x + leaf.w - bite) * 0.5, leaf.y + leaf.h * 0.42, Math.max(18, (leaf.x + leaf.w - bite) * 0.48), leaf.h * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = "#6fbf55";
    ctx.lineWidth = Math.max(5, leaf.h * 0.08);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(leaf.x - leaf.w * 0.06, leaf.y + 2);
    ctx.lineTo(leaf.x + leaf.w * 0.02, leaf.y);
    ctx.stroke();

    if (eaten > 0.01) {
      ctx.strokeStyle = "rgba(90, 70, 40, 0.18)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(leaf.x, leaf.y + leaf.h * 0.08);
      ctx.lineTo(bite, leaf.y + leaf.h * 0.08);
      ctx.stroke();
    }

    if (eaten < 0.995) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(bite - 2, leaf.y - leaf.h, leaf.w, leaf.h * 2);
      ctx.clip();

      const body = ctx.createLinearGradient(leaf.x, leaf.y - leaf.h * 0.7, leaf.x, leaf.y + leaf.h * 0.55);
      body.addColorStop(0, "#b6e36a");
      body.addColorStop(0.42, "#6fbf45");
      body.addColorStop(1, "#3d8a30");
      ctx.fillStyle = body;
      leafShape(leaf);
      ctx.fill();

      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(leaf.x + leaf.w * 0.06, leaf.y - leaf.h * 0.04);
      ctx.quadraticCurveTo(leaf.x + leaf.w * 0.48, leaf.y - leaf.h * 0.55, leaf.x + leaf.w * 0.94, leaf.y - leaf.h * 0.02);
      ctx.stroke();

      ctx.strokeStyle = "rgba(36, 90, 32, 0.38)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(leaf.x + leaf.w * 0.04, leaf.y);
      ctx.quadraticCurveTo(leaf.x + leaf.w * 0.5, leaf.y + leaf.h * 0.02, leaf.x + leaf.w * 0.98, leaf.y);
      ctx.stroke();
      for (let i = 1; i <= 7; i++) {
        const x = leaf.x + leaf.w * (0.1 + i * 0.11);
        ctx.beginPath();
        ctx.moveTo(x, leaf.y);
        ctx.quadraticCurveTo(x + leaf.w * 0.03, leaf.y - leaf.h * 0.18, x + leaf.w * 0.06, leaf.y - leaf.h * 0.38);
        ctx.moveTo(x, leaf.y);
        ctx.quadraticCurveTo(x + leaf.w * 0.025, leaf.y + leaf.h * 0.16, x + leaf.w * 0.05, leaf.y + leaf.h * 0.32);
        ctx.stroke();
      }
      ctx.restore();

      ctx.fillStyle = "#5eae3c";
      ctx.beginPath();
      const wobble = Math.sin(state.time * 9) * (state.chomp > 0 ? 4 : 1.5);
      ctx.moveTo(bite + 2, leaf.y - leaf.h * 0.42);
      ctx.quadraticCurveTo(bite - 16 - wobble, leaf.y - leaf.h * 0.12, bite - 4, leaf.y);
      ctx.quadraticCurveTo(bite - 18 + wobble, leaf.y + leaf.h * 0.16, bite + 2, leaf.y + leaf.h * 0.4);
      ctx.quadraticCurveTo(bite + 10, leaf.y, bite + 2, leaf.y - leaf.h * 0.42);
      ctx.fill();
    }

    chapter().dews.forEach((dew) => {
      if (state.collectedDews.has(state.chapter + ":" + dew.at)) return;
      const x = leaf.x + leaf.w * (dew.at / 100);
      const y = leaf.y - leaf.h * 0.18;
      const grd = ctx.createRadialGradient(x - 2, y - 2, 1, x, y, 8);
      grd.addColorStop(0, "rgba(255,255,255,0.95)");
      grd.addColorStop(1, "rgba(150, 210, 230, 0.55)");
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
    });

    if (state.mode === "stuck") {
      const pulse = 0.55 + Math.sin(state.time * 6) * 0.25;
      ctx.strokeStyle = "rgba(255, 236, 170," + pulse + ")";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(leaf.x + leaf.w * 0.985, leaf.y, 16 + state.hold * 8, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function leafShape(leaf) {
    ctx.beginPath();
    ctx.moveTo(leaf.x, leaf.y);
    ctx.bezierCurveTo(
      leaf.x + leaf.w * 0.16,
      leaf.y - leaf.h * 0.78,
      leaf.x + leaf.w * 0.62,
      leaf.y - leaf.h * 0.7,
      leaf.x + leaf.w,
      leaf.y
    );
    ctx.bezierCurveTo(
      leaf.x + leaf.w * 0.66,
      leaf.y + leaf.h * 0.62,
      leaf.x + leaf.w * 0.18,
      leaf.y + leaf.h * 0.58,
      leaf.x,
      leaf.y
    );
    ctx.closePath();
  }

  function segmentCount(progress) {
    if (progress < 3) return 0;
    return clamp(Math.floor(progress / BITE), 1, 7);
  }

  function drawCaterpillar(leaf, progress, mood) {
    const eaten = clamp(progress, 0, 100) / 100;
    const tipRoom = state.mode === "stuck" ? leaf.w * 0.08 : leaf.h * 0.02;
    const headX = Math.min(leaf.x + leaf.w * eaten + leaf.h * 0.02, leaf.x + leaf.w - tipRoom);
    const headY = leaf.y - leaf.h * 0.16;
    const r = leaf.h * 0.3;
    const n = segmentCount(progress);
    const gap = r * 0.78;

    ctx.fillStyle = "rgba(70, 46, 18, 0.16)";
    ctx.beginPath();
    ctx.ellipse(headX - gap * n * 0.45, headY + r * 1.05, r * (n + 1.3), r * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();

    for (let i = n; i >= 1; i--) {
      const x = headX - gap * i;
      const y = headY + Math.sin(state.time * 4.2 + i * 0.7) * 2.2;
      ball(x, y, r * 0.98, "#f6d36a", "#e0a433");
    }

    const chew = state.chomp > 0 ? 1.5 : 0;
    ball(headX, headY + chew, r * 1.12, "#f8d56e", "#e2a83a");

    ctx.fillStyle = "rgba(239, 138, 160, 0.9)";
    ctx.beginPath();
    ctx.ellipse(headX - r * 0.42, headY + r * 0.22, r * 0.22, r * 0.14, 0, 0, Math.PI * 2);
    ctx.ellipse(headX + r * 0.42, headY + r * 0.22, r * 0.22, r * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();

    const blink = state.blink < 0.12;
    const eyeY = headY - r * 0.08;
    if (mood === "stuck" || blink) {
      ctx.strokeStyle = "#2a2118";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(headX - r * 0.38, eyeY);
      ctx.quadraticCurveTo(headX - r * 0.22, eyeY + (mood === "stuck" ? 5 : 2), headX - r * 0.08, eyeY);
      ctx.moveTo(headX + r * 0.08, eyeY);
      ctx.quadraticCurveTo(headX + r * 0.22, eyeY + (mood === "stuck" ? 5 : 2), headX + r * 0.38, eyeY);
      ctx.stroke();
    } else {
      eye(headX - r * 0.24, eyeY, r * 0.16, mood === "look");
      eye(headX + r * 0.26, eyeY, r * 0.16, mood === "look");
    }

    ctx.strokeStyle = "#2a2118";
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (mood === "stuck") {
      ctx.moveTo(headX - r * 0.16, headY + r * 0.38);
      ctx.quadraticCurveTo(headX, headY + r * 0.28, headX + r * 0.18, headY + r * 0.4);
    } else if (state.chomp > 0) {
      ctx.arc(headX + r * 0.04, headY + r * 0.28, r * 0.16, 0.15, Math.PI - 0.15);
    } else {
      ctx.moveTo(headX - r * 0.12, headY + r * 0.34);
      ctx.quadraticCurveTo(headX + r * 0.04, headY + r * 0.46, headX + r * 0.2, headY + r * 0.32);
    }
    ctx.stroke();

    antenna(headX - r * 0.18, headY - r * 0.85, -1);
    antenna(headX + r * 0.22, headY - r * 0.88, 1);

    if (mood === "stuck") {
      ctx.fillStyle = "#8fd0ea";
      ctx.beginPath();
      ctx.ellipse(headX + r * 0.55, headY - r * 0.15, 3.2, 5, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function ball(x, y, r, light, dark) {
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.2, x, y, r);
    g.addColorStop(0, light);
    g.addColorStop(1, dark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.02, r * 0.92, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function eye(x, y, r, look) {
    ctx.fillStyle = "#fffaf2";
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 1.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#241c14";
    ctx.beginPath();
    ctx.arc(x + (look ? r * 0.25 : r * 0.08), y + r * 0.08, r * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(x + r * 0.12, y - r * 0.2, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }

  function antenna(x, y, dir) {
    ctx.strokeStyle = "#2a2118";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y + 10);
    ctx.quadraticCurveTo(x + dir * 6, y - 2, x + dir * 10, y - 8);
    ctx.stroke();
    ctx.fillStyle = "#ef8aa0";
    ctx.beginPath();
    ctx.arc(x + dir * 11, y - 10, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawButterfly(leaf, fly) {
    const x = leaf.x + leaf.w * fly.x;
    const y = leaf.y + leaf.h * fly.y;
    const flap = Math.sin(state.time * 10) * 0.35;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(2.15, 2.15);
    wing(-1, flap);
    wing(1, flap);
    ball(0, 4, 8, "#f3c85a", "#e2a83a");
    ctx.fillStyle = "#241c14";
    ctx.beginPath();
    ctx.arc(-3, 2, 1.3, 0, Math.PI * 2);
    ctx.arc(3, 2, 1.3, 0, Math.PI * 2);
    ctx.fill();
    antenna(-2, -8, -1);
    antenna(3, -8, 1);
    ctx.restore();

    if (fly.kiss) {
      ctx.fillStyle = "#ef6f8d";
      ctx.beginPath();
      const hx = leaf.x + leaf.w * 0.08;
      const hy = leaf.y - leaf.h * 0.7 - Math.abs(Math.sin(state.time * 4)) * 6;
      ctx.moveTo(hx, hy + 4);
      ctx.bezierCurveTo(hx - 8, hy - 4, hx - 8, hy - 12, hx, hy - 6);
      ctx.bezierCurveTo(hx + 8, hy - 12, hx + 8, hy - 4, hx, hy + 4);
      ctx.fill();
    }
  }

  function wing(side, flap) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.rotate(-0.3 + flap * side);
    ctx.fillStyle = "#ff8fbe";
    ctx.beginPath();
    ctx.ellipse(16, -8, 18, 24, 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffb15a";
    ctx.beginPath();
    ctx.ellipse(15, 12, 13, 15, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#7eb6ff";
    ctx.beginPath();
    ctx.ellipse(8, 17, 9, 11, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c9a0ff";
    ctx.beginPath();
    ctx.ellipse(4, 8, 6, 8, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.beginPath();
    ctx.arc(16, -10, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBalls(leaf) {
    state.balls.forEach((b) => {
      if (b.life <= 0) return;
      ctx.globalAlpha = clamp(b.life, 0, 1);
      ball(leaf.x + leaf.w * b.x, leaf.y + leaf.h * b.y, b.r, b.color, b.color);
    });
    ctx.globalAlpha = 1;
  }

  function drawShadow(leaf) {
    if (!state.shadowOn) return;
    ctx.fillStyle = "rgba(40, 28, 18, 0.28)";
    ctx.beginPath();
    ctx.ellipse(leaf.x + leaf.w * 0.55, leaf.y - leaf.h * 0.1, leaf.w * 0.28, leaf.h * 0.7, -0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  function draw() {
    const ch = state.mode === "title" ? chapters[0] : chapter();
    drawBackground(state.mode === "title" ? chapters[0] : ch);
    const leaf = leafBox();
    const progress = state.mode === "title" ? 0 : state.mode === "finale" || state.mode === "card" || state.mode === "ending" ? 100 : state.progress;

    if (state.mode === "title" || state.mode === "kiss" || state.mode === "play" || state.mode === "stuck") {
      drawLeaf(leaf, state.mode === "title" ? 0 : state.progress);
      if (state.mode !== "title") drawShadow(leaf);
      const mood = state.mode === "stuck" ? "stuck" : state.idleFor > 1.2 ? "look" : "eat";
      if (state.mode === "title" || state.kiss > 0.7 || state.mode === "play" || state.mode === "stuck") {
        drawCaterpillar(leaf, state.mode === "title" ? 0 : state.progress, mood);
      }
      if (state.butterfly) drawButterfly(leaf, state.butterfly);
    } else {
      drawLeaf(leaf, 100);
      if (state.mode === "finale" && state.finale < 0.45) {
        drawCaterpillar(leaf, 100, "eat");
      } else {
        drawBalls(leaf);
      }
      if (state.butterfly) drawButterfly(leaf, state.butterfly);
      else if (state.mode === "ending") drawButterfly(leaf, { x: 0.7, y: -1.5 - Math.sin(state.time) * 0.1, kiss: false });
    }

    state.particles.forEach((p) => {
      ctx.globalAlpha = clamp(p.life * 1.4, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    if (state.mode === "play" || state.mode === "stuck" || state.mode === "finale") {
      ctx.fillStyle = ch.night ? "rgba(246, 239, 228, 0.92)" : "rgba(42, 33, 24, 0.82)";
      ctx.font = "600 18px 'Segoe UI', 'PingFang SC', sans-serif";
      ctx.fillText(ch.name, leaf.x, leaf.y + leaf.h * 0.95);
      ctx.textAlign = "right";
      ctx.font = "700 28px 'Segoe UI', 'PingFang SC', sans-serif";
      const label = state.mode === "finale" && state.finale > 0.55 ? "吃完了" : shownPercent() + "%";
      ctx.fillText(label, leaf.x + leaf.w, leaf.y + leaf.h * 0.98);
      ctx.textAlign = "left";
    }
  }

  const keys = { space: false };
  let biteHeld = false;
  biteBtn.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    biteHeld = true;
  });
  biteBtn.addEventListener("pointerup", () => { biteHeld = false; });
  biteBtn.addEventListener("pointerleave", () => { biteHeld = false; });
  biteBtn.addEventListener("pointercancel", () => { biteHeld = false; });

  function frame(now) {
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  startBtn.addEventListener("click", startGame);
  replayBtn.addEventListener("click", startGame);
  cardBtn.addEventListener("click", () => {
    if (state.mode !== "card") return;
    if (cardBtn.dataset.next === "1") beginChapter(state.chapter + 1, true);
    else beginChapter(0, false);
  });

  canvas.addEventListener("pointerdown", pointerDown);
  canvas.addEventListener("pointermove", pointerMove);
  canvas.addEventListener("pointerup", pointerUp);
  canvas.addEventListener("pointercancel", pointerUp);
  window.addEventListener("keydown", (ev) => {
    if (ev.code === "Space") {
      ev.preventDefault();
      keys.space = true;
    }
    if (state.mode !== "play") return;
    if (ev.code === "ArrowRight") {
      state.target = Math.min(STUCK_AT, state.target + 4);
      state.idleFor = 0;
    }
    if (ev.code === "ArrowLeft") {
      state.target = Math.max(0, state.target - 4);
      state.idleFor = 0;
    }
  });
  window.addEventListener("keyup", (ev) => {
    if (ev.code === "Space") keys.space = false;
  });
  window.addEventListener("resize", resize);

  resize();
  setHud();
  requestAnimationFrame(frame);
})();
