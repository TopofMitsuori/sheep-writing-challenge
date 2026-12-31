/*
 * Client-side handwriting similarity scoring engine.
 * Uses aspect-ratio-preserving bounding-box normalization + two-pass Chamfer 3-4
 * distance transforms to compute fair Soft Precision, Soft Recall, F1, and
 * aspect-ratio harmony scores.
 */
(function () {
  "use strict";

  const EVAL_W = 200;
  const EVAL_H = 120;
  const EVAL_PAD = 10;

  /**
   * Renders the target word cleanly onto an offscreen canvas with generous
   * margin and auto-fitted font size so ascenders, descenders, and RTL scripts
   * are never clipped.
   */
  function renderReferenceToCanvas(langObj, width, height, color, weight) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    ctx.clearRect(0, 0, width, height);
    ctx.direction = langObj.dir || "ltr";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = color || "#1F2421";

    const fontWeight = weight || 400;
    const targetMaxW = width * 0.80;
    const targetMaxH = height * 0.64;

    // Start large and shrink iteratively based on actual inked bounding box
    let fontSize = Math.floor(height * 0.64);
    const minFont = 24;

    while (fontSize >= minFont) {
      ctx.font = fontWeight + " " + fontSize + "px " + langObj.fontFamily;
      const m = ctx.measureText(langObj.word);
      const estW = m.width;
      const asc = m.actualBoundingBoxAscent || fontSize * 0.72;
      const desc = m.actualBoundingBoxDescent || fontSize * 0.28;
      const estH = asc + desc;

      if (estW <= targetMaxW && estH <= targetMaxH) {
        break;
      }
      fontSize -= 4;
    }

    ctx.clearRect(0, 0, width, height);
    ctx.font = fontWeight + " " + fontSize + "px " + langObj.fontFamily;

    // Measure vertical center offset accurately
    const metrics = ctx.measureText(langObj.word);
    const asc = metrics.actualBoundingBoxAscent || fontSize * 0.65;
    const desc = metrics.actualBoundingBoxDescent || fontSize * 0.25;
    const verticalAdjust = (asc - desc) * 0.5;

    ctx.fillText(langObj.word, width * 0.5, height * 0.5 + verticalAdjust);

    // Check actual inked bounding box to guarantee zero clipping
    const bbox = getAlphaBounds(ctx, width, height, 20);
    if (!bbox) {
      return { canvas: canvas, fontSize: fontSize, bbox: null };
    }

    // Re-center tightly into requested dimensions if needed
    const bw = bbox.maxX - bbox.minX + 1;
    const bh = bbox.maxY - bbox.minY + 1;
    const fitScale = Math.min((width * 0.76) / bw, (height * 0.64) / bh, 1.15);

    const out = document.createElement("canvas");
    out.width = width;
    out.height = height;
    const octx = out.getContext("2d", { willReadFrequently: true });
    octx.clearRect(0, 0, width, height);

    const dw = bw * fitScale;
    const dh = bh * fitScale;
    const dx = (width - dw) * 0.5;
    const dy = (height - dh) * 0.5;
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = "high";
    octx.drawImage(canvas, bbox.minX, bbox.minY, bw, bh, dx, dy, dw, dh);

    return {
      canvas: out,
      fontSize: fontSize,
      bbox: { minX: dx, minY: dy, maxX: dx + dw - 1, maxY: dy + dh - 1 }
    };
  }

  /**
   * Computes tight bounding box of non-transparent pixels.
   */
  function getAlphaBounds(ctx, width, height, threshold) {
    const data = ctx.getImageData(0, 0, width, height).data;
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < height; y++) {
      const rowOffset = y * width * 4;
      for (let x = 0; x < width; x++) {
        if (data[rowOffset + x * 4 + 3] > threshold) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < minX || maxY < minY) return null;
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }

  /**
   * Projects a canvas's tight ink bounding box into a normalized EVAL_W x EVAL_H
   * canvas preserving aspect ratio. Returns Uint8Array binary mask + metadata.
   */
  function normalizeToMask(srcCanvas, bbox, targetW, targetH, pad, alphaThreshold) {
    const bw = Math.max(1, bbox.maxX - bbox.minX + 1);
    const bh = Math.max(1, bbox.maxY - bbox.minY + 1);
    const aspect = bw / bh;

    const availW = targetW - pad * 2;
    const availH = targetH - pad * 2;
    const scale = Math.min(availW / bw, availH / bh);

    const dw = Math.max(1, bw * scale);
    const dh = Math.max(1, bh * scale);
    const dx = (targetW - dw) * 0.5;
    const dy = (targetH - dh) * 0.5;

    const norm = document.createElement("canvas");
    norm.width = targetW;
    norm.height = targetH;
    const nctx = norm.getContext("2d", { willReadFrequently: true });
    nctx.clearRect(0, 0, targetW, targetH);
    nctx.imageSmoothingEnabled = true;
    nctx.imageSmoothingQuality = "high";
    nctx.drawImage(srcCanvas, bbox.minX, bbox.minY, bw, bh, dx, dy, dw, dh);

    const data = nctx.getImageData(0, 0, targetW, targetH).data;
    const mask = new Uint8Array(targetW * targetH);
    let inkCount = 0;

    for (let i = 0; i < mask.length; i++) {
      if (data[i * 4 + 3] > alphaThreshold) {
        mask[i] = 1;
        inkCount++;
      }
    }

    return {
      mask: mask,
      inkCount: inkCount,
      aspect: aspect,
      drawRect: { x: dx, y: dy, w: dw, h: dh }
    };
  }

  /**
   * Fast two-pass Chamfer 3-4 distance transform on a binary mask.
   * Returned distances are in approximate pixel units (divided by 3).
   */
  function chamferDistance(mask, w, h) {
    const INF = 1e6;
    const dist = new Float32Array(w * h);

    for (let i = 0; i < mask.length; i++) {
      dist[i] = mask[i] ? 0 : INF;
    }

    // Forward pass
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const idx = row + x;
        let d = dist[idx];
        if (d === 0) continue;

        if (x > 0) {
          const v = dist[idx - 1] + 3;
          if (v < d) d = v;
        }
        if (y > 0) {
          const v = dist[idx - w] + 3;
          if (v < d) d = v;
          if (x > 0) {
            const v2 = dist[idx - w - 1] + 4;
            if (v2 < d) d = v2;
          }
          if (x < w - 1) {
            const v3 = dist[idx - w + 1] + 4;
            if (v3 < d) d = v3;
          }
        }
        dist[idx] = d;
      }
    }

    // Backward pass
    for (let y = h - 1; y >= 0; y--) {
      const row = y * w;
      for (let x = w - 1; x >= 0; x--) {
        const idx = row + x;
        let d = dist[idx];
        if (d === 0) continue;

        if (x < w - 1) {
          const v = dist[idx + 1] + 3;
          if (v < d) d = v;
        }
        if (y < h - 1) {
          const v = dist[idx + w] + 3;
          if (v < d) d = v;
          if (x < w - 1) {
            const v2 = dist[idx + w + 1] + 4;
            if (v2 < d) d = v2;
          }
          if (x > 0) {
            const v3 = dist[idx + w - 1] + 4;
            if (v3 < d) d = v3;
          }
        }
        dist[idx] = d;
      }
    }

    for (let i = 0; i < dist.length; i++) {
      dist[i] /= 3;
    }
    return dist;
  }

  /**
   * For filled color emojis (e.g. 🐏), extracts a fair line-art contour mask
   * combining outer silhouette boundaries and strong internal color/luminance edges
   * (horn, face, legs, wool curls) so users are scored on drawing the outline
   * rather than filling the entire body solid black.
   */
  function extractEmojiContourMask(srcCanvas, bbox, targetW, targetH, pad) {
    const bw = Math.max(1, bbox.maxX - bbox.minX + 1);
    const bh = Math.max(1, bbox.maxY - bbox.minY + 1);
    const aspect = bw / bh;

    const availW = targetW - pad * 2;
    const availH = targetH - pad * 2;
    const scale = Math.min(availW / bw, availH / bh);

    const dw = Math.max(1, bw * scale);
    const dh = Math.max(1, bh * scale);
    const dx = (targetW - dw) * 0.5;
    const dy = (targetH - dh) * 0.5;

    const norm = document.createElement("canvas");
    norm.width = targetW;
    norm.height = targetH;
    const nctx = norm.getContext("2d", { willReadFrequently: true });
    nctx.clearRect(0, 0, targetW, targetH);
    nctx.imageSmoothingEnabled = true;
    nctx.imageSmoothingQuality = "high";
    nctx.drawImage(srcCanvas, bbox.minX, bbox.minY, bw, bh, dx, dy, dw, dh);

    const data = nctx.getImageData(0, 0, targetW, targetH).data;
    const alphaMask = new Uint8Array(targetW * targetH);
    const luma = new Float32Array(targetW * targetH);

    for (let i = 0; i < alphaMask.length; i++) {
      const o = i * 4;
      if (data[o + 3] > 60) {
        alphaMask[i] = 1;
      }
      luma[i] = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
    }

    const mask = new Uint8Array(targetW * targetH);
    let inkCount = 0;

    for (let y = 1; y < targetH - 1; y++) {
      for (let x = 1; x < targetW - 1; x++) {
        const idx = y * targetW + x;
        if (!alphaMask[idx]) continue;

        // Outer silhouette boundary (within 1px of transparency)
        const isOuterEdge =
          !alphaMask[idx - 1] ||
          !alphaMask[idx + 1] ||
          !alphaMask[idx - targetW] ||
          !alphaMask[idx + targetW] ||
          !alphaMask[idx - targetW - 1] ||
          !alphaMask[idx - targetW + 1] ||
          !alphaMask[idx + targetW - 1] ||
          !alphaMask[idx + targetW + 1];

        if (isOuterEdge) {
          mask[idx] = 1;
          inkCount++;
          continue;
        }

        // Internal detail edge via RGB difference against neighbors (horn/face/wool)
        const o = idx * 4;
        const oR = (idx + 1) * 4;
        const oD = (idx + targetW) * 4;
        const diffR = Math.abs(data[o] - data[oR]) + Math.abs(data[o + 1] - data[oR + 1]) + Math.abs(data[o + 2] - data[oR + 2]);
        const diffD = Math.abs(data[o] - data[oD]) + Math.abs(data[o + 1] - data[oD + 1]) + Math.abs(data[o + 2] - data[oD + 2]);
        const lumaGrad = Math.abs(luma[idx + 1] - luma[idx - 1]) + Math.abs(luma[idx + targetW] - luma[idx - targetW]);

        if (diffR > 95 || diffD > 95 || lumaGrad > 72) {
          mask[idx] = 1;
          inkCount++;
        }
      }
    }

    // Fallback: if emoji had very flat colors and yielded too few edge pixels,
    // use a slightly thicker silhouette border
    if (inkCount < 40) {
      for (let i = 0; i < alphaMask.length; i++) {
        if (alphaMask[i] && !mask[i]) {
          mask[i] = 1;
          inkCount++;
        }
      }
    }

    return {
      mask: mask,
      inkCount: inkCount,
      aspect: aspect,
      drawRect: { x: dx, y: dy, w: dw, h: dh }
    };
  }

  /**
   * Computes a color-coded visual diff canvas comparing normalized reference
   * and user masks.
   */
  function buildOverlayCanvas(refMask, userMask, refDist, outW, outH) {
    const tmp = document.createElement("canvas");
    tmp.width = EVAL_W;
    tmp.height = EVAL_H;
    const tctx = tmp.getContext("2d");
    const img = tctx.createImageData(EVAL_W, EVAL_H);
    const d = img.data;

    for (let i = 0; i < refMask.length; i++) {
      const r = refMask[i];
      const u = userMask[i];
      const o = i * 4;

      if (u && r) {
        // Exact overlap: deep sage green
        d[o] = 46;
        d[o + 1] = 125;
        d[o + 2] = 91;
        d[o + 3] = 240;
      } else if (u && !r) {
        const dist = refDist[i];
        if (dist <= 2.2) {
          // Very close stroke: warm meadow green
          d[o] = 72;
          d[o + 1] = 152;
          d[o + 2] = 112;
          d[o + 3] = 225;
        } else if (dist <= 4.5) {
          // Slightly drifted: wheat amber
          d[o] = 204;
          d[o + 1] = 148;
          d[o + 2] = 48;
          d[o + 3] = 215;
        } else {
          // Far stray ink: vermilion red
          d[o] = 196;
          d[o + 1] = 72;
          d[o + 2] = 56;
          d[o + 3] = 215;
        }
      } else if (r && !u) {
        // Missed reference: muted blue-slate
        d[o] = 88;
        d[o + 1] = 118;
        d[o + 2] = 156;
        d[o + 3] = 130;
      } else {
        d[o + 3] = 0;
      }
    }

    tctx.putImageData(img, 0, 0);

    const out = document.createElement("canvas");
    out.width = outW;
    out.height = outH;
    const octx = out.getContext("2d");
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = "high";
    octx.drawImage(tmp, 0, 0, outW, outH);
    return out;
  }

  function rankForScore(score) {
    if (score >= 90) return { rank: "S+", title: "国宝級の羊飼い", comment: "もはや芸術品レベルの再現度です。" };
    if (score >= 82) return { rank: "S", title: "熟練の羊書家", comment: "細部まで丁寧に捉えた見事な仕上がりです。" };
    if (score >= 72) return { rank: "A", title: "筋の良い旅人", comment: "しっかり羊として読める堂々とした一筆です。" };
    if (score >= 58) return { rank: "B", title: "健闘の見習い", comment: "雰囲気は良好。細かい輪郭を寄せるとA以上が見えます。" };
    if (score >= 42) return { rank: "C", title: "味のある牧場", comment: "少しラフですが、独特の愛嬌が出ました。" };
    if (score >= 26) return { rank: "D", title: "迷子の子羊", comment: "かなり自由なアレンジです。お手本をもう一度よく見よう。" };
    return {
      rank: "E",
      title: "謎の象形文字",
      comment: "解読班が緊急招集されました。気を取り直して再挑戦。"
    };
  }

  /**
   * Main scoring entry point.
   */
  function evaluateDrawing(refCanvas, userCanvas, options) {
    const opts = options || {};
    const isEmoji = Boolean(opts.isEmoji);

    const rctx = refCanvas.getContext("2d", { willReadFrequently: true });
    const uctx = userCanvas.getContext("2d", { willReadFrequently: true });

    const refBbox = getAlphaBounds(rctx, refCanvas.width, refCanvas.height, 25);
    const userBbox = getAlphaBounds(uctx, userCanvas.width, userCanvas.height, 25);

    if (!refBbox || !userBbox) {
      return {
        empty: true,
        score: 0,
        recall: 0,
        precision: 0,
        balance: 0,
        rank: "-",
        title: "白紙の牧場",
        comment: "まずはキャンバスに羊を描いてから採点してください。",
        overlayCanvas: null,
        refCropCanvas: refCanvas,
        userCropCanvas: userCanvas
      };
    }

    const refNorm = isEmoji
      ? extractEmojiContourMask(refCanvas, refBbox, EVAL_W, EVAL_H, EVAL_PAD)
      : normalizeToMask(refCanvas, refBbox, EVAL_W, EVAL_H, EVAL_PAD, 40);
    const userNorm = normalizeToMask(userCanvas, userBbox, EVAL_W, EVAL_H, EVAL_PAD, 40);

    // Compute cropped showcase canvases for side-by-side cards
    const refCropCanvas = makeSquareCenteredSnapshot(refCanvas, refBbox, 480, 220);
    const userCropCanvas = makeSquareCenteredSnapshot(userCanvas, userBbox, 480, 220);

    if (userNorm.inkCount < 18) {
      return {
        empty: true,
        score: 0,
        recall: 0,
        precision: 0,
        balance: 0,
        rank: "E",
        title: "ちいさな塵",
        comment: "線が少なすぎます。もう少し大きくはっきり描いてみよう。",
        overlayCanvas: null,
        refCropCanvas: refCropCanvas,
        userCropCanvas: userCropCanvas
      };
    }

    const refDist = chamferDistance(refNorm.mask, EVAL_W, EVAL_H);
    const userDist = chamferDistance(userNorm.mask, EVAL_W, EVAL_H);

    // Tighter Gaussian tolerance sigma: creates clear separation between
    // careful copies (A/S/S+) and rough doodles (C/D/E).
    const sigma = isEmoji ? 3.8 : 3.2;
    const invTwoSigmaSq = 1 / (2 * sigma * sigma);

    let recallSum = 0;
    for (let i = 0; i < refNorm.mask.length; i++) {
      if (refNorm.mask[i]) {
        const d = userDist[i];
        recallSum += Math.exp(-(d * d) * invTwoSigmaSq);
      }
    }
    const recallRaw = recallSum / Math.max(1, refNorm.inkCount);

    let precisionSum = 0;
    for (let i = 0; i < userNorm.mask.length; i++) {
      if (userNorm.mask[i]) {
        const d = refDist[i];
        precisionSum += Math.exp(-(d * d) * invTwoSigmaSq);
      }
    }
    const precisionRaw = precisionSum / Math.max(1, userNorm.inkCount);

    const softF1 = (recallRaw + precisionRaw) > 0
      ? (2 * recallRaw * precisionRaw) / (recallRaw + precisionRaw)
      : 0;

    // Aspect ratio harmony (reduced weight so matching box shape alone cannot inflate score)
    const logArDiff = Math.abs(Math.log(Math.max(0.05, userNorm.aspect) / Math.max(0.05, refNorm.aspect)));
    const balanceRaw = Math.exp(-Math.pow(logArDiff / 0.50, 2));

    // Density anti-cheat penalty (detects giant filled blob or tiny dot stroke)
    const densityRatio = userNorm.inkCount / Math.max(1, refNorm.inkCount);
    let densityFactor = 1.0;
    let blobWarning = false;
    if (densityRatio > 2.3) {
      densityFactor = Math.max(0.30, 1.0 - (densityRatio - 2.3) * 0.28);
      blobWarning = densityRatio > 3.2;
    } else if (densityRatio < 0.34) {
      densityFactor = Math.max(0.35, densityRatio / 0.34);
    }

    // Stricter calibration curve so rough drawings drop decisively into C/D/E
    let combined = (softF1 * 0.92 + balanceRaw * 0.08) * densityFactor;
    combined = Math.min(1, Math.max(0, combined));
    const curved = Math.pow(combined, 1.15) * 100;
    const score = Math.round(curved * 10) / 10;

    const recall = Math.round(Math.min(100, recallRaw * 100));
    const precision = Math.round(Math.min(100, precisionRaw * 100));
    const balance = Math.round(Math.min(100, balanceRaw * 100));

    const meta = rankForScore(score);
    if (blobWarning) {
      meta.title = "墨まみれの牧場";
      meta.comment = "塗りつぶし気味の判定です。輪郭に沿って線で描くと点数が上がります。";
    }

    const overlayCanvas = buildOverlayCanvas(refNorm.mask, userNorm.mask, refDist, 520, 312);

    return {
      empty: false,
      score: score,
      recall: recall,
      precision: precision,
      balance: balance,
      rank: meta.rank,
      title: meta.title,
      comment: meta.comment,
      usedGuide: false,
      overlayCanvas: overlayCanvas,
      refCropCanvas: refCropCanvas,
      userCropCanvas: userCropCanvas
    };
  }

  function makeSquareCenteredSnapshot(srcCanvas, bbox, outW, outH) {
    const out = document.createElement("canvas");
    out.width = outW;
    out.height = outH;
    const ctx = out.getContext("2d");
    ctx.clearRect(0, 0, outW, outH);

    const bw = Math.max(1, bbox.maxX - bbox.minX + 1);
    const bh = Math.max(1, bbox.maxY - bbox.minY + 1);
    const padX = outW * 0.10;
    const padY = outH * 0.14;
    const scale = Math.min((outW - padX * 2) / bw, (outH - padY * 2) / bh);
    const dw = bw * scale;
    const dh = bh * scale;
    const dx = (outW - dw) * 0.5;
    const dy = (outH - dh) * 0.5;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(srcCanvas, bbox.minX, bbox.minY, bw, bh, dx, dy, dw, dh);
    return out;
  }

  window.SheepScorer = {
    renderReferenceToCanvas: renderReferenceToCanvas,
    evaluateDrawing: evaluateDrawing
  };
})();
