/*
 * Result Card PNG Generator & X (Twitter) Share Helpers.
 * Generates 1200x675 shareable images entirely client-side.
 */
(function () {
  "use strict";

  const HASHTAG = "世界の羊模写チャレンジ";
  // Set your original X post URL here to automatically quote it on every share.
  // Example: "https://x.com/your_account/status/1234567890123456789"
  const DEFAULT_QUOTE_TWEET_URL = "https://x.com/mi_tomo_11_8/status/2138651452814037149";
  const CARD_W = 1200;
  const CARD_H = 675;

  function validateTweetUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== "string") return "";
    const trimmed = rawUrl.trim();
    const m = trimmed.match(/^https:\/\/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status\/(\d{1,25})/);
    if (!m) return "";
    return "https://x.com/" + m[1] + "/status/" + m[2];
  }

  function getQuoteTweetUrl() {
    try {
      const qtParam = new URLSearchParams(window.location.search).get("qt");
      const validatedParam = validateTweetUrl(qtParam);
      if (validatedParam) return validatedParam;
    } catch (_err) {
      // Ignore invalid URL search
    }
    return validateTweetUrl(DEFAULT_QUOTE_TWEET_URL);
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawHankoStamp(ctx, cx, cy, radius, rank, angleRad) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad || -0.11);

    ctx.strokeStyle = "#B84331";
    ctx.fillStyle = "rgba(184, 67, 49, 0.08)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, radius - 8, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#B84331";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "700 " + Math.round(radius * 0.92) + "px 'Shippori Mincho', 'Noto Serif JP', serif";
    ctx.fillText(rank, 0, -4);

    ctx.font = "600 " + Math.round(radius * 0.25) + "px 'Zen Kaku Gothic New', 'Noto Sans JP', sans-serif";
    ctx.fillText("RANK", 0, radius * 0.50);

    ctx.restore();
  }

  function drawBreakdownBar(ctx, x, y, w, label, value) {
    ctx.fillStyle = "#5B574E";
    ctx.font = "600 18px 'Zen Kaku Gothic New', 'Noto Sans JP', sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(label, x, y);

    ctx.textAlign = "right";
    ctx.fillStyle = "#1F2421";
    ctx.font = "700 19px 'Zen Kaku Gothic New', 'Noto Sans JP', sans-serif";
    ctx.fillText(value + "%", x + w, y);

    const barY = y + 10;
    const barH = 10;
    drawRoundedRect(ctx, x, barY, w, barH, 5);
    ctx.fillStyle = "#E4DCCB";
    ctx.fill();

    const fillW = Math.max(barH, (w * Math.max(0, Math.min(100, value))) / 100);
    drawRoundedRect(ctx, x, barY, fillW, barH, 5);
    ctx.fillStyle = value >= 75 ? "#3F6A52" : value >= 48 ? "#C79A3B" : "#B84331";
    ctx.fill();
  }

  function drawFitImage(ctx, srcCanvas, boxX, boxY, boxW, boxH, pad) {
    if (!srcCanvas) return;
    const innerW = boxW - pad * 2;
    const innerH = boxH - pad * 2;
    const scale = Math.min(innerW / srcCanvas.width, innerH / srcCanvas.height);
    const dw = srcCanvas.width * scale;
    const dh = srcCanvas.height * scale;
    const dx = boxX + (boxW - dw) * 0.5;
    const dy = boxY + (boxH - dh) * 0.5;
    ctx.drawImage(srcCanvas, dx, dy, dw, dh);
  }

  function generateSingleCard(lang, result) {
    const canvas = document.createElement("canvas");
    canvas.width = CARD_W;
    canvas.height = CARD_H;
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#F5F0E3";
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    ctx.strokeStyle = "#CFC5B1";
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 24, 24, CARD_W - 48, CARD_H - 48, 18);
    ctx.stroke();

    ctx.fillStyle = "#FFFDF7";
    drawRoundedRect(ctx, 42, 42, CARD_W - 84, CARD_H - 84, 14);
    ctx.fill();
    ctx.strokeStyle = "#E1D8C7";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "#3F6A52";
    ctx.font = "700 22px 'Zen Kaku Gothic New', 'Noto Sans JP', sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("🐏 世界の羊 模写チャレンジ", 78, 86);

    ctx.strokeStyle = "#E6DEC9";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(78, 118);
    ctx.lineTo(CARD_W - 78, 118);
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#1F2421";
    ctx.font = "700 40px 'Shippori Mincho', 'Noto Serif JP', serif";
    ctx.fillText(lang.nameJa + "の「羊」", 78, 168);

    ctx.fillStyle = "#6C6A61";
    ctx.font = "500 20px 'Zen Kaku Gothic New', 'Noto Sans JP', sans-serif";
    ctx.fillText(lang.readingJa + " / " + lang.romanization + "  |  " + lang.scriptName + "  |  " + lang.region, 78, 208);

    drawHankoStamp(ctx, CARD_W - 148, 194, 58, result.rank, -0.1);

    ctx.textAlign = "right";
    ctx.fillStyle = "#1F2421";
    ctx.font = "700 68px 'Shippori Mincho', 'Noto Serif JP', serif";
    ctx.fillText(result.score.toFixed(1), CARD_W - 236, 174);
    ctx.font = "600 20px 'Zen Kaku Gothic New', 'Noto Sans JP', sans-serif";
    ctx.fillStyle = "#6C6A61";
    ctx.fillText("点 / 100", CARD_W - 236, 224);

    const boxY = 260;
    const boxH = 228;
    const gap = 22;
    const boxW = Math.floor((CARD_W - 156 - gap * 2) / 3);
    const boxes = [
      { label: "お手本", canvas: result.refCropCanvas, x: 78 },
      { label: "あなたの🐏", canvas: result.userCropCanvas, x: 78 + boxW + gap },
      { label: "重ね合わせ判定", canvas: result.overlayCanvas, x: 78 + (boxW + gap) * 2 }
    ];

    boxes.forEach(function (b) {
      drawRoundedRect(ctx, b.x, boxY, boxW, boxH, 12);
      ctx.fillStyle = "#FBF8F1";
      ctx.fill();
      ctx.strokeStyle = "#DDD4C1";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.save();
      ctx.strokeStyle = "#E6DEC9";
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(b.x + 18, boxY + boxH * 0.56);
      ctx.lineTo(b.x + boxW - 18, boxY + boxH * 0.56);
      ctx.stroke();
      ctx.restore();

      drawFitImage(ctx, b.canvas, b.x, boxY + 26, boxW, boxH - 34, 14);

      ctx.fillStyle = "#6C6A61";
      ctx.font = "700 15px 'Zen Kaku Gothic New', 'Noto Sans JP', sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(b.label, b.x + 16, boxY + 22);
    });

    const barRowY = 532;
    const barW = 220;
    drawBreakdownBar(ctx, 78, barRowY, barW, "再現度", result.recall);
    drawBreakdownBar(ctx, 78 + barW + 36, barRowY, barW, "正確さ", result.precision);
    drawBreakdownBar(ctx, 78 + (barW + 36) * 2, barRowY, barW, "バランス", result.balance);

    ctx.textAlign = "right";
    ctx.fillStyle = "#B84331";
    ctx.font = "700 26px 'Shippori Mincho', 'Noto Serif JP', serif";
    ctx.fillText("称号: " + result.title, CARD_W - 78, barRowY + 4);

    ctx.fillStyle = "#6C6A61";
    ctx.font = "500 16px 'Zen Kaku Gothic New', 'Noto Sans JP', sans-serif";
    ctx.fillText("#" + HASHTAG, CARD_W - 78, barRowY + 34);

    return canvas;
  }

  function generateTourCard(rounds) {
    const canvas = document.createElement("canvas");
    canvas.width = CARD_W;
    canvas.height = CARD_H;
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#F5F0E3";
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    ctx.strokeStyle = "#CFC5B1";
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 24, 24, CARD_W - 48, CARD_H - 48, 18);
    ctx.stroke();

    ctx.fillStyle = "#FFFDF7";
    drawRoundedRect(ctx, 42, 42, CARD_W - 84, CARD_H - 84, 14);
    ctx.fill();
    ctx.strokeStyle = "#E1D8C7";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const total = rounds.reduce(function (acc, r) { return acc + r.result.score; }, 0);
    const avg = rounds.length > 0 ? total / rounds.length : 0;
    const avgRank = avg >= 92 ? "S+" : avg >= 84 ? "S" : avg >= 74 ? "A" : avg >= 60 ? "B" : avg >= 45 ? "C" : avg >= 28 ? "D" : "E";

    ctx.fillStyle = "#3F6A52";
    ctx.font = "700 22px 'Zen Kaku Gothic New', 'Noto Sans JP', sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("🐏 世界の羊 模写チャレンジ  |  3問連続ツアー", 78, 86);

    ctx.fillStyle = "#1F2421";
    ctx.font = "700 42px 'Shippori Mincho', 'Noto Serif JP', serif";
    ctx.fillText("総合 " + total.toFixed(1) + " / 300 点", 78, 152);

    ctx.fillStyle = "#6C6A61";
    ctx.font = "500 20px 'Zen Kaku Gothic New', 'Noto Sans JP', sans-serif";
    ctx.fillText("平均 " + avg.toFixed(1) + "点", 78, 194);

    drawHankoStamp(ctx, CARD_W - 148, 152, 58, avgRank, -0.09);

    const cardY = 238;
    const cardH = 318;
    const gap = 24;
    const panelW = Math.floor((CARD_W - 156 - gap * 2) / 3);

    rounds.forEach(function (entry, idx) {
      const x = 78 + idx * (panelW + gap);
      drawRoundedRect(ctx, x, cardY, panelW, cardH, 12);
      ctx.fillStyle = "#FBF8F1";
      ctx.fill();
      ctx.strokeStyle = "#DDD4C1";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = "#3F6A52";
      ctx.font = "700 14px 'Zen Kaku Gothic New', 'Noto Sans JP', sans-serif";
      ctx.fillText("Q" + (idx + 1) + "  " + entry.lang.nameJa, x + 16, cardY + 26);

      ctx.textAlign = "right";
      ctx.fillStyle = "#B84331";
      ctx.font = "700 22px 'Shippori Mincho', 'Noto Serif JP', serif";
      ctx.fillText(entry.result.score.toFixed(1) + "点 [" + entry.result.rank + "]", x + panelW - 16, cardY + 26);

      ctx.fillStyle = "#F3EDE0";
      drawRoundedRect(ctx, x + 16, cardY + 50, panelW - 32, 92, 8);
      ctx.fill();
      drawFitImage(ctx, entry.result.refCropCanvas, x + 16, cardY + 50, panelW - 32, 92, 10);

      ctx.fillStyle = "#FFFFFF";
      drawRoundedRect(ctx, x + 16, cardY + 156, panelW - 32, 118, 8);
      ctx.fill();
      ctx.strokeStyle = "#E6DEC9";
      ctx.lineWidth = 1;
      ctx.stroke();
      drawFitImage(ctx, entry.result.userCropCanvas, x + 16, cardY + 156, panelW - 32, 118, 10);

      ctx.textAlign = "center";
      ctx.fillStyle = "#6C6A61";
      ctx.font = "500 14px 'Zen Kaku Gothic New', 'Noto Sans JP', sans-serif";
      ctx.fillText(entry.lang.readingJa + " (" + entry.lang.scriptName + ")", x + panelW * 0.5, cardY + 296);
    });

    ctx.textAlign = "right";
    ctx.fillStyle = "#6C6A61";
    ctx.font = "600 17px 'Zen Kaku Gothic New', 'Noto Sans JP', sans-serif";
    ctx.fillText("#" + HASHTAG, CARD_W - 78, 594);

    ctx.textAlign = "left";
    ctx.fillStyle = "#8C8577";
    ctx.font = "500 15px 'Zen Kaku Gothic New', 'Noto Sans JP', sans-serif";
    ctx.fillText("お手本とあなたの🐏を並べて記録", 78, 594);

    return canvas;
  }

  function buildShareUrl(langId) {
    const proto = window.location.protocol;
    if (proto !== "http:" && proto !== "https:") {
      return "";
    }
    const url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    if (langId) {
      url.searchParams.set("lang", langId);
    }
    return url.toString();
  }

  function buildSingleTweetText(lang, result) {
    const lines = [
      "🐏 " + lang.nameJa + "の「羊」(" + lang.word + " / " + lang.readingJa + ")を模写しました",
      "スコア: " + result.score.toFixed(1) + "点 [ランク " + result.rank + "]",
      "称号: " + result.title,
      result.comment
    ];
    return lines.join("\n");
  }

  function buildFullShareText(lang, result) {
    const parts = [buildSingleTweetText(lang, result), "#" + HASHTAG];
    const pageUrl = buildShareUrl(lang.id);
    if (pageUrl) parts.push(pageUrl);
    const quoteUrl = getQuoteTweetUrl();
    if (quoteUrl) parts.push(quoteUrl);
    return parts.join("\n");
  }

  function buildTourTweetText(rounds) {
    const total = rounds.reduce(function (acc, r) { return acc + r.result.score; }, 0);
    const avg = rounds.length > 0 ? total / rounds.length : 0;
    const summary = rounds.map(function (r, idx) {
      return "Q" + (idx + 1) + " " + r.lang.nameJa + "(" + r.lang.word + "): " + r.result.score.toFixed(1) + "点[" + r.result.rank + "]";
    }).join("\n");
    return "🐏 世界の羊 模写チャレンジ 3問ツアー\n総合 " + total.toFixed(1) + "/300点（平均 " + avg.toFixed(1) + "点）\n" + summary;
  }

  function buildIntentUrl(text, langId) {
    const quoteUrl = getQuoteTweetUrl();
    const pageUrl = buildShareUrl(langId);
    const params = new URLSearchParams();

    // When a quote tweet URL is configured, put the game link inside text
    // and set url=quoteUrl so X displays the original post as a Quote Post.
    if (quoteUrl) {
      const fullText = pageUrl ? text + "\n" + pageUrl : text;
      params.set("text", fullText);
      params.set("hashtags", HASHTAG);
      params.set("url", quoteUrl);
    } else {
      params.set("text", text);
      params.set("hashtags", HASHTAG);
      if (pageUrl) {
        params.set("url", pageUrl);
      }
    }
    return "https://x.com/intent/tweet?" + params.toString();
  }

  function canvasToBlob(canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("PNG generation failed"));
        }
      }, "image/png");
    });
  }

  async function copyCanvasImage(canvas) {
    if (!navigator.clipboard || typeof window.ClipboardItem === "undefined") {
      throw new Error("CLIPBOARD_IMAGE_UNSUPPORTED");
    }
    const blob = await canvasToBlob(canvas);
    await navigator.clipboard.write([new window.ClipboardItem({ "image/png": blob })]);
    return blob;
  }

  async function downloadCanvasImage(canvas, filename) {
    const blob = await canvasToBlob(canvas);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    return blob;
  }

  async function shareViaWebShareIfAvailable(canvas, filename, fullText) {
    if (!navigator.share || !navigator.canShare) {
      return false;
    }
    try {
      const blob = await canvasToBlob(canvas);
      const file = new File([blob], filename, { type: "image/png" });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: "🐏 世界の羊 模写チャレンジ",
          text: fullText,
          files: [file]
        });
        return true;
      }
    } catch (err) {
      if (err && err.name === "AbortError") {
        return true;
      }
      return false;
    }
    return false;
  }

  window.SheepShare = {
    HASHTAG: HASHTAG,
    DEFAULT_QUOTE_TWEET_URL: DEFAULT_QUOTE_TWEET_URL,
    getQuoteTweetUrl: getQuoteTweetUrl,
    generateSingleCard: generateSingleCard,
    buildSingleTweetText: buildSingleTweetText,
    buildFullShareText: buildFullShareText,
    buildIntentUrl: buildIntentUrl,
    copyCanvasImage: copyCanvasImage,
    downloadCanvasImage: downloadCanvasImage,
    shareViaWebShareIfAvailable: shareViaWebShareIfAvailable
  };
})();
