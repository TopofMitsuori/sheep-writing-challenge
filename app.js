/*
 * Mobile-first controller for "🐏 世界の羊 模写チャレンジ".
 * Fixed ink (#1F2421), fixed pen thickness (12), tracing guide always OFF.
 */
(function () {
  "use strict";

  const CANVAS_W = 960;
  const CANVAS_H = 480;
  const PEN_SIZE = 12;
  const PEN_COLOR = "#1F2421";
  const STORAGE_KEY = "sheep_writing_challenge_best_v1";

  const languages = window.SHEEP_LANGUAGES || [];

  const state = {
    currentLang: null,
    strokes: [],
    activeStroke: null,
    drawingStartMs: null,
    timerId: null,
    elapsedSec: 0,
    refCanvas: null,
    lastResult: null,
    lastCardCanvas: null,
    loadedFonts: new Set(),
    toastTimer: null,
    records: loadRecords()
  };

  function $(id) {
    return document.getElementById(id);
  }

  const dom = {
    btnOpenAtlas: $("btn-open-atlas"),
    btnShuffle: $("btn-shuffle"),
    badgeRegion: $("badge-region"),
    badgeScript: $("badge-script"),
    badgeDir: $("badge-dir"),
    bestRecordPill: $("best-record-pill"),
    langNameJa: $("lang-name-ja"),
    langReadingLine: $("lang-reading-line"),
    fontLoading: $("font-loading-indicator"),
    specimenDisplay: $("specimen-display"),
    specimenText: $("specimen-text"),
    sweepOverlay: $("sweep-overlay"),
    btnSpeak: $("btn-speak"),
    btnSweep: $("btn-sweep"),
    btnSweepLabel: $("btn-sweep-label"),
    btnZoom: $("btn-zoom"),
    strokeHint: $("stroke-hint"),
    btnUndo: $("btn-undo"),
    btnClear: $("btn-clear"),
    guideCanvas: $("guide-canvas"),
    drawCanvas: $("draw-canvas"),
    canvasPlaceholder: $("canvas-placeholder"),
    statStrokes: $("stat-strokes"),
    statTime: $("stat-time"),
    btnGrade: $("btn-grade"),
    gameStage: $("game-stage"),
    resultPanel: $("result-panel"),
    resNewbestBadge: $("res-newbest-badge"),
    resLangTitle: $("res-lang-title"),
    resScore: $("res-score"),
    resVerdictTitle: $("res-verdict-title"),
    resComment: $("res-comment"),
    hankoStamp: $("hanko-stamp"),
    hankoRank: $("hanko-rank"),
    overlayPreview: $("overlay-preview"),
    sideRef: $("side-ref"),
    sideUser: $("side-user"),
    shareCardPreviewImg: $("share-card-preview-img"),
    mRecall: $("m-recall"),
    mPrecision: $("m-precision"),
    mBalance: $("m-balance"),
    barRecall: $("bar-recall"),
    barPrecision: $("bar-precision"),
    barBalance: $("bar-balance"),
    resTrivia: $("res-trivia"),
    btnShareX: $("btn-share-x"),
    btnCopyImage: $("btn-copy-image"),
    btnDownloadImage: $("btn-download-image"),
    btnNativeShare: $("btn-native-share"),
    btnRetry: $("btn-retry"),
    btnNext: $("btn-next"),
    atlasModal: $("atlas-modal"),
    atlasGrid: $("atlas-grid"),
    atlasProgress: $("atlas-progress"),
    zoomModal: $("zoom-modal"),
    zoomWord: $("zoom-word"),
    zoomCaption: $("zoom-caption"),
    toast: $("toast")
  };

  const drawCtx = dom.drawCanvas.getContext("2d");
  const guideCtx = dom.guideCanvas.getContext("2d");

  function loadRecords() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      const clean = {};
      languages.forEach(function (lang) {
        const entry = parsed[lang.id];
        if (entry && typeof entry.score === "number" && isFinite(entry.score)) {
          clean[lang.id] = {
            score: Math.max(0, Math.min(100, entry.score)),
            rank: typeof entry.rank === "string" ? entry.rank.slice(0, 3) : "-"
          };
        }
      });
      return clean;
    } catch (_err) {
      return {};
    }
  }

  function saveRecord(langId, score, rank) {
    const prev = state.records[langId];
    const isNewBest = !prev || score > prev.score;
    if (isNewBest) {
      state.records[langId] = { score: score, rank: rank };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.records));
      } catch (_err) {
        // Ignore storage restrictions
      }
    }
    return isNewBest;
  }

  function showToast(message) {
    if (state.toastTimer) clearTimeout(state.toastTimer);
    dom.toast.textContent = message;
    dom.toast.classList.remove("is-hidden");
    state.toastTimer = setTimeout(function () {
      dom.toast.classList.add("is-hidden");
    }, 3000);
  }

  function injectGoogleFont(param) {
    if (!param || state.loadedFonts.has(param)) return Promise.resolve();
    const id = "gf-" + param.replace(/[^a-zA-Z0-9]/g, "_");
    if (document.getElementById(id)) {
      state.loadedFonts.add(param);
      return Promise.resolve();
    }
    return new Promise(function (resolve) {
      const link = document.createElement("link");
      link.id = id;
      link.rel = "stylesheet";
      link.href = "https://fonts.googleapis.com/css2?family=" + param + "&display=swap";
      const timer = setTimeout(resolve, 2800);
      link.addEventListener("load", function () {
        clearTimeout(timer);
        state.loadedFonts.add(param);
        resolve();
      });
      link.addEventListener("error", function () {
        clearTimeout(timer);
        resolve();
      });
      document.head.appendChild(link);
    });
  }

  async function ensureLanguageFont(lang) {
    await injectGoogleFont(lang.googleFontParam);
    if (document.fonts && document.fonts.load) {
      try {
        const primary = lang.fontFamily.split(",")[0].trim();
        await Promise.race([
          document.fonts.load("400 72px " + primary, lang.word),
          new Promise(function (r) { setTimeout(r, 2400); })
        ]);
      } catch (_err) {
        // Fallback silently
      }
    }
  }

  function pickRandomLang(excludeId) {
    const candidates = languages.length > 1
      ? languages.filter(function (l) { return l.id !== excludeId; })
      : languages;
    return candidates[Math.floor(Math.random() * candidates.length)] || languages[0];
  }

  function drawSubtleFrame() {
    guideCtx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    guideCtx.save();

    // Subtle ruled paper grid always ON
    guideCtx.strokeStyle = "rgba(182, 168, 140, 0.22)";
    guideCtx.lineWidth = 1;
    const step = 60;
    for (let x = step; x < CANVAS_W; x += step) {
      guideCtx.beginPath();
      guideCtx.moveTo(x, 0);
      guideCtx.lineTo(x, CANVAS_H);
      guideCtx.stroke();
    }
    for (let y = step; y < CANVAS_H; y += step) {
      guideCtx.beginPath();
      guideCtx.moveTo(0, y);
      guideCtx.lineTo(CANVAS_W, y);
      guideCtx.stroke();
    }

    // Writing frame border
    guideCtx.strokeStyle = "rgba(162, 148, 122, 0.40)";
    guideCtx.lineWidth = 1.6;
    guideCtx.strokeRect(44, 34, CANVAS_W - 88, CANVAS_H - 68);

    // Center crosshair dashed lines
    guideCtx.strokeStyle = "rgba(150, 136, 110, 0.42)";
    guideCtx.lineWidth = 1.5;
    guideCtx.setLineDash([8, 8]);
    guideCtx.beginPath();
    guideCtx.moveTo(44, CANVAS_H * 0.5);
    guideCtx.lineTo(CANVAS_W - 44, CANVAS_H * 0.5);
    guideCtx.moveTo(CANVAS_W * 0.5, 34);
    guideCtx.lineTo(CANVAS_W * 0.5, CANVAS_H - 34);
    guideCtx.stroke();

    // Baseline guide rule
    guideCtx.strokeStyle = "rgba(116, 138, 120, 0.36)";
    guideCtx.lineWidth = 1.4;
    guideCtx.setLineDash([5, 6]);
    guideCtx.beginPath();
    guideCtx.moveTo(44, CANVAS_H * 0.68);
    guideCtx.lineTo(CANVAS_W - 44, CANVAS_H * 0.68);
    guideCtx.stroke();

    guideCtx.restore();
  }

  async function loadLanguage(lang) {
    state.currentLang = lang;
    state.lastResult = null;
    state.lastCardCanvas = null;

    dom.langNameJa.textContent = lang.nameJa;
    dom.langReadingLine.textContent = lang.readingJa + " / " + lang.romanization;
    dom.badgeRegion.textContent = lang.region;
    dom.badgeScript.textContent = lang.scriptName;

    dom.badgeDir.classList.toggle("is-hidden", lang.dir !== "rtl");
    dom.btnSweepLabel.textContent = lang.dir === "rtl" ? "右→左" : "向き";
    dom.btnSweep.classList.toggle("is-rtl", lang.dir === "rtl");
    dom.strokeHint.textContent = "ヒント: " + lang.strokeHint;

    const rec = state.records[lang.id];
    if (rec) {
      dom.bestRecordPill.textContent = rec.score.toFixed(0) + "点[" + rec.rank + "]";
      dom.bestRecordPill.classList.remove("is-hidden");
    } else {
      dom.bestRecordPill.classList.add("is-hidden");
    }

    dom.specimenDisplay.dir = lang.dir || "ltr";
    dom.specimenText.style.fontFamily = lang.fontFamily;
    dom.specimenText.textContent = lang.word;
    fitSpecimenFont(dom.specimenText, dom.specimenDisplay, 70, 26);

    dom.resultPanel.classList.add("is-hidden");
    dom.gameStage.classList.remove("is-hidden");

    resetDrawing();
    drawSubtleFrame();

    dom.fontLoading.classList.remove("is-hidden");
    await ensureLanguageFont(lang);
    if (state.currentLang.id !== lang.id) return;

    fitSpecimenFont(dom.specimenText, dom.specimenDisplay, 70, 26);
    const refResult = window.SheepScorer.renderReferenceToCanvas(lang, CANVAS_W, CANVAS_H, PEN_COLOR, 400);
    state.refCanvas = refResult ? refResult.canvas : null;
    dom.fontLoading.classList.add("is-hidden");

    if (lang.dir === "rtl") {
      triggerSweep();
    }
  }

  function fitSpecimenFont(el, container, maxPx, minPx) {
    const availW = Math.max(150, container.clientWidth - 16);
    let size = maxPx;
    el.style.fontSize = size + "px";
    while (size > minPx && el.scrollWidth > availW) {
      size -= 3;
      el.style.fontSize = size + "px";
    }
  }

  // --- Drawing Engine (fixed ink & pen size, touch-optimized) ---
  function resetDrawing() {
    state.strokes = [];
    state.activeStroke = null;
    state.drawingStartMs = null;
    state.elapsedSec = 0;
    stopTimer();
    drawCtx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    dom.statStrokes.textContent = "0";
    dom.statTime.textContent = "0.0s";
    dom.btnUndo.disabled = true;
    dom.btnClear.disabled = true;
    dom.btnGrade.disabled = true;
    dom.canvasPlaceholder.classList.remove("is-hidden");
  }

  function startTimer() {
    if (state.timerId) return;
    state.drawingStartMs = Date.now();
    state.timerId = setInterval(function () {
      state.elapsedSec = (Date.now() - state.drawingStartMs) / 1000;
      dom.statTime.textContent = state.elapsedSec.toFixed(1) + "s";
    }, 100);
  }

  function stopTimer() {
    if (state.timerId) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function getCanvasCoords(ev) {
    const rect = dom.drawCanvas.getBoundingClientRect();
    return {
      x: (ev.clientX - rect.left) * (CANVAS_W / rect.width),
      y: (ev.clientY - rect.top) * (CANVAS_H / rect.height)
    };
  }

  function drawSegment(fromPt, toPt) {
    drawCtx.strokeStyle = PEN_COLOR;
    drawCtx.lineCap = "round";
    drawCtx.lineJoin = "round";
    drawCtx.lineWidth = PEN_SIZE;
    drawCtx.beginPath();
    drawCtx.moveTo(fromPt.x, fromPt.y);
    drawCtx.lineTo(toPt.x, toPt.y);
    drawCtx.stroke();
  }

  function redrawAllStrokes() {
    drawCtx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    drawCtx.strokeStyle = PEN_COLOR;
    drawCtx.fillStyle = PEN_COLOR;
    drawCtx.lineCap = "round";
    drawCtx.lineJoin = "round";
    drawCtx.lineWidth = PEN_SIZE;

    state.strokes.forEach(function (pts) {
      if (!pts.length) return;
      if (pts.length === 1) {
        drawCtx.beginPath();
        drawCtx.arc(pts[0].x, pts[0].y, PEN_SIZE * 0.5, 0, Math.PI * 2);
        drawCtx.fill();
        return;
      }
      drawCtx.beginPath();
      drawCtx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const midX = (pts[i].x + pts[i + 1].x) * 0.5;
        const midY = (pts[i].y + pts[i + 1].y) * 0.5;
        drawCtx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
      }
      const last = pts[pts.length - 1];
      drawCtx.lineTo(last.x, last.y);
      drawCtx.stroke();
    });
  }

  function syncStrokeUI() {
    const count = state.strokes.length;
    dom.statStrokes.textContent = String(count);
    dom.btnUndo.disabled = count === 0;
    dom.btnClear.disabled = count === 0;
    dom.btnGrade.disabled = count === 0;
    dom.canvasPlaceholder.classList.toggle("is-hidden", count > 0 || Boolean(state.activeStroke));
  }

  function handlePointerDown(ev) {
    if (ev.button !== 0 && ev.pointerType === "mouse") return;
    ev.preventDefault();
    dom.drawCanvas.setPointerCapture(ev.pointerId);
    const pt = getCanvasCoords(ev);
    state.activeStroke = [pt];
    dom.canvasPlaceholder.classList.add("is-hidden");
    startTimer();

    drawCtx.fillStyle = PEN_COLOR;
    drawCtx.beginPath();
    drawCtx.arc(pt.x, pt.y, PEN_SIZE * 0.5, 0, Math.PI * 2);
    drawCtx.fill();
  }

  function handlePointerMove(ev) {
    if (!state.activeStroke) return;
    ev.preventDefault();
    const events = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev];
    for (let i = 0; i < events.length; i++) {
      const pt = getCanvasCoords(events[i]);
      const prev = state.activeStroke[state.activeStroke.length - 1];
      const dx = pt.x - prev.x;
      const dy = pt.y - prev.y;
      if (dx * dx + dy * dy < 2.2) continue;
      state.activeStroke.push(pt);
      drawSegment(prev, pt);
    }
  }

  function handlePointerUp(ev) {
    if (!state.activeStroke) return;
    try {
      dom.drawCanvas.releasePointerCapture(ev.pointerId);
    } catch (_err) {
      // Ignore if already released
    }
    state.strokes.push(state.activeStroke);
    state.activeStroke = null;
    redrawAllStrokes();
    syncStrokeUI();
  }

  // --- Grading ---
  function gradeCurrentDrawing() {
    if (!state.currentLang || !state.refCanvas || state.strokes.length === 0) return;
    stopTimer();

    const result = window.SheepScorer.evaluateDrawing(state.refCanvas, dom.drawCanvas, {
      usedGuide: false,
      isEmoji: Boolean(state.currentLang.isEmoji)
    });

    if (result.empty) {
      showToast(result.comment);
      return;
    }

    state.lastResult = result;
    const isNewBest = saveRecord(state.currentLang.id, result.score, result.rank);

    const rec = state.records[state.currentLang.id];
    if (rec) {
      dom.bestRecordPill.textContent = rec.score.toFixed(0) + "点[" + rec.rank + "]";
      dom.bestRecordPill.classList.remove("is-hidden");
    }

    const cardCanvas = window.SheepShare.generateSingleCard(state.currentLang, result);
    state.lastCardCanvas = cardCanvas;
    dom.shareCardPreviewImg.src = cardCanvas.toDataURL("image/png");

    dom.resNewbestBadge.classList.toggle("is-hidden", !isNewBest);
    dom.resLangTitle.textContent = state.currentLang.nameJa + "「" + state.currentLang.word + "」";
    dom.resScore.textContent = result.score.toFixed(1);
    dom.resVerdictTitle.textContent = result.title;
    dom.resComment.textContent = result.comment;
    dom.resTrivia.textContent = state.currentLang.trivia;

    dom.hankoRank.textContent = result.rank;
    dom.hankoStamp.classList.remove("is-stamped");
    void dom.hankoStamp.offsetWidth;
    dom.hankoStamp.classList.add("is-stamped");

    const ovCtx = dom.overlayPreview.getContext("2d");
    ovCtx.clearRect(0, 0, dom.overlayPreview.width, dom.overlayPreview.height);
    if (result.overlayCanvas) {
      ovCtx.drawImage(result.overlayCanvas, 0, 0, dom.overlayPreview.width, dom.overlayPreview.height);
    }

    const sRefCtx = dom.sideRef.getContext("2d");
    sRefCtx.clearRect(0, 0, dom.sideRef.width, dom.sideRef.height);
    sRefCtx.drawImage(result.refCropCanvas, 0, 0, dom.sideRef.width, dom.sideRef.height);

    const sUserCtx = dom.sideUser.getContext("2d");
    sUserCtx.clearRect(0, 0, dom.sideUser.width, dom.sideUser.height);
    sUserCtx.drawImage(result.userCropCanvas, 0, 0, dom.sideUser.width, dom.sideUser.height);

    dom.mRecall.textContent = result.recall + "%";
    dom.mPrecision.textContent = result.precision + "%";
    dom.mBalance.textContent = result.balance + "%";
    dom.barRecall.style.width = result.recall + "%";
    dom.barPrecision.style.width = result.precision + "%";
    dom.barBalance.style.width = result.balance + "%";
    colorBar(dom.barRecall, result.recall);
    colorBar(dom.barPrecision, result.precision);
    colorBar(dom.barBalance, result.balance);

    const tweetText = window.SheepShare.buildSingleTweetText(state.currentLang, result);
    dom.btnShareX.href = window.SheepShare.buildIntentUrl(tweetText, state.currentLang.id);

    if (navigator.share && navigator.canShare) {
      dom.btnNativeShare.classList.remove("is-hidden");
    }

    dom.btnNext.textContent = "次の羊へ";

    switchResultTab("overlay");
    dom.resultPanel.classList.remove("is-hidden");
    dom.resultPanel.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function colorBar(el, val) {
    el.style.background = val >= 75 ? "#3F6A52" : val >= 48 ? "#C79A3B" : "#B84331";
  }

  function switchResultTab(tabName) {
    document.querySelectorAll(".tab-btn").forEach(function (btn) {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    $("tab-overlay").classList.toggle("is-hidden", tabName !== "overlay");
    $("tab-side").classList.toggle("is-hidden", tabName !== "side");
    $("tab-card").classList.toggle("is-hidden", tabName !== "card");
  }

  function triggerSweep() {
    if (!state.currentLang) return;
    dom.sweepOverlay.classList.remove("is-ltr", "is-rtl");
    void dom.sweepOverlay.offsetWidth;
    dom.sweepOverlay.classList.add(state.currentLang.dir === "rtl" ? "is-rtl" : "is-ltr");
  }

  function speakCurrentWord() {
    if (!state.currentLang) return;
    if (!("speechSynthesis" in window)) {
      showToast("音声読み上げに非対応のブラウザです。");
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(state.currentLang.speechText || state.currentLang.word);
      utter.lang = state.currentLang.speechLang || "en-US";
      utter.rate = 0.85;
      window.speechSynthesis.speak(utter);
    } catch (_err) {
      showToast("音声を再生できませんでした。");
    }
  }

  function renderAtlas() {
    dom.atlasProgress.textContent = Object.keys(state.records).length + " / " + languages.length + " 挑戦済み";
    dom.atlasGrid.textContent = "";

    languages.forEach(function (lang) {
      injectGoogleFont(lang.googleFontParam);
      const card = document.createElement("button");
      card.type = "button";
      card.className = "atlas-card" + (state.currentLang && state.currentLang.id === lang.id ? " is-current" : "");

      const top = document.createElement("div");
      top.className = "atlas-card-top";

      const name = document.createElement("span");
      name.className = "atlas-lang";
      name.textContent = lang.nameJa;

      top.appendChild(name);

      const word = document.createElement("div");
      word.className = "atlas-word" + (lang.word.length >= 8 ? " atlas-word-compact" : "");
      word.dir = lang.dir || "ltr";
      word.style.fontFamily = lang.fontFamily;
      word.textContent = lang.word;

      const meta = document.createElement("div");
      meta.className = "atlas-meta";

      const reading = document.createElement("span");
      reading.textContent = lang.readingJa;

      const best = document.createElement("span");
      const rec = state.records[lang.id];
      if (rec) {
        best.className = "atlas-best";
        best.textContent = rec.score.toFixed(0) + "点[" + rec.rank + "]";
      } else {
        best.textContent = "未挑戦";
      }

      meta.appendChild(reading);
      meta.appendChild(best);
      card.appendChild(top);
      card.appendChild(word);
      card.appendChild(meta);

      card.addEventListener("click", function () {
        closeModal("atlas-modal");
        loadLanguage(lang);
      });

      dom.atlasGrid.appendChild(card);
    });
  }

  function openModal(id) {
    $(id).classList.remove("is-hidden");
  }

  function closeModal(id) {
    $(id).classList.add("is-hidden");
  }

  function bindEvents() {
    dom.drawCanvas.addEventListener("pointerdown", handlePointerDown);
    dom.drawCanvas.addEventListener("pointermove", handlePointerMove);
    dom.drawCanvas.addEventListener("pointerup", handlePointerUp);
    dom.drawCanvas.addEventListener("pointercancel", handlePointerUp);

    dom.btnUndo.addEventListener("click", function () {
      if (state.strokes.length === 0) return;
      state.strokes.pop();
      redrawAllStrokes();
      syncStrokeUI();
    });

    dom.btnClear.addEventListener("click", resetDrawing);
    dom.btnGrade.addEventListener("click", gradeCurrentDrawing);

    dom.btnShuffle.addEventListener("click", function () {
      loadLanguage(pickRandomLang(state.currentLang ? state.currentLang.id : null));
    });

    dom.btnOpenAtlas.addEventListener("click", function () {
      renderAtlas();
      openModal("atlas-modal");
    });

    dom.btnSpeak.addEventListener("click", speakCurrentWord);
    dom.btnSweep.addEventListener("click", triggerSweep);

    dom.btnZoom.addEventListener("click", function () {
      if (!state.currentLang) return;
      dom.zoomWord.textContent = state.currentLang.word;
      dom.zoomWord.dir = state.currentLang.dir || "ltr";
      dom.zoomWord.style.fontFamily = state.currentLang.fontFamily;
      dom.zoomCaption.textContent = state.currentLang.nameJa + " / " + state.currentLang.readingJa + " (" + state.currentLang.romanization + ")";
      openModal("zoom-modal");
      fitSpecimenFont(dom.zoomWord, dom.zoomWord.parentElement, 100, 28);
    });

    document.querySelectorAll(".tab-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        switchResultTab(btn.dataset.tab);
      });
    });

    dom.btnShareX.addEventListener("click", async function (ev) {
      if (!state.lastCardCanvas || !state.currentLang || !state.lastResult) return;

      const isMobile = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
      const fullText = window.SheepShare.buildFullShareText(state.currentLang, state.lastResult);

      // On smartphones supporting Web Share API Level 2 with files, open the
      // native share sheet with the 1200x675 result PNG directly attached.
      if (isMobile && navigator.share && navigator.canShare) {
        ev.preventDefault();
        const shared = await window.SheepShare.shareViaWebShareIfAvailable(
          state.lastCardCanvas,
          "sheep-" + state.currentLang.id + ".png",
          fullText
        );
        if (shared) return;
        // Fallback to standard X intent if Web Share failed
        window.open(dom.btnShareX.href, "_blank", "noopener,noreferrer");
        return;
      }

      // On desktop / browsers without file-share, copy image automatically so
      // the user can paste it straight into the X compose window (Ctrl+V).
      try {
        await window.SheepShare.copyCanvasImage(state.lastCardCanvas);
        showToast("画像をコピーしました。Xの投稿画面で貼り付け（Ctrl+V）してください。");
      } catch (_err) {
        showToast("「画像を保存」からX投稿画面に添付してください。");
      }
    });

    dom.btnCopyImage.addEventListener("click", async function () {
      if (!state.lastCardCanvas) return;
      try {
        await window.SheepShare.copyCanvasImage(state.lastCardCanvas);
        showToast("比較画像をコピーしました。Xに貼り付けられます。");
      } catch (_err) {
        showToast("非対応のため「画像を保存」を使ってください。");
      }
    });

    dom.btnDownloadImage.addEventListener("click", async function () {
      if (!state.lastCardCanvas || !state.currentLang) return;
      try {
        await window.SheepShare.downloadCanvasImage(state.lastCardCanvas, "sheep-" + state.currentLang.id + ".png");
        showToast("画像を保存しました。");
      } catch (_err) {
        showToast("保存に失敗しました。");
      }
    });

    dom.btnNativeShare.addEventListener("click", async function () {
      if (!state.lastCardCanvas || !state.currentLang || !state.lastResult) return;
      const fullText = window.SheepShare.buildFullShareText(state.currentLang, state.lastResult);
      const ok = await window.SheepShare.shareViaWebShareIfAvailable(
        state.lastCardCanvas,
        "sheep-" + state.currentLang.id + ".png",
        fullText
      );
      if (!ok) {
        showToast("Xでシェアボタンまたは画像保存をご利用ください。");
      }
    });

    dom.btnRetry.addEventListener("click", function () {
      dom.resultPanel.classList.add("is-hidden");
      resetDrawing();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    dom.btnNext.addEventListener("click", function () {
      loadLanguage(pickRandomLang(state.currentLang ? state.currentLang.id : null));
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    document.querySelectorAll("[data-close]").forEach(function (el) {
      el.addEventListener("click", function () {
        closeModal(el.dataset.close);
      });
    });

    window.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") {
        closeModal("atlas-modal");
        closeModal("zoom-modal");
      } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z") {
        if (!dom.btnUndo.disabled && dom.atlasModal.classList.contains("is-hidden")) {
          ev.preventDefault();
          state.strokes.pop();
          redrawAllStrokes();
          syncStrokeUI();
        }
      }
    });

    window.addEventListener("resize", function () {
      if (state.currentLang) {
        fitSpecimenFont(dom.specimenText, dom.specimenDisplay, 70, 26);
      }
    });
  }

  function init() {
    bindEvents();

    let initialLang = null;
    try {
      const requestedId = new URLSearchParams(window.location.search).get("lang");
      if (requestedId) {
        initialLang = languages.find(function (l) { return l.id === requestedId; }) || null;
      }
    } catch (_err) {
      initialLang = null;
    }

    if (!initialLang) {
      const nonJa = languages.filter(function (l) { return l.id !== "ja"; });
      initialLang = nonJa[Math.floor(Math.random() * nonJa.length)] || languages[0];
    }

    loadLanguage(initialLang);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
