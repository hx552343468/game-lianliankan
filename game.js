const ASSETS = {
  cards: Array.from({ length: 48 }, (_, index) =>
    `./assets/cards/card-${String(index + 1).padStart(2, "0")}.png`,
  ),
};

const LEVELS = [
  { rows: 3, cols: 4, visualCols: 8, time: 60, hints: 2, shuffles: 2, timeAdds: 2 },
  { rows: 8, cols: 8, visualCols: 8, time: 120, hints: 2, shuffles: 2, timeAdds: 2 },
  { rows: 10, cols: 8, visualCols: 8, time: 150, hints: 2, shuffles: 2, timeAdds: 2 },
];

const els = {
  startScreen: document.getElementById("startScreen"),
  startBtn: document.getElementById("startBtn"),
  gameScreen: document.getElementById("gameScreen"),
  board: document.getElementById("board"),
  pathLayer: document.getElementById("pathLayer"),
  levelName: document.getElementById("levelName"),
  levelTimer: document.getElementById("levelTimer"),
  pairsLeft: document.getElementById("pairsLeft"),
  toast: document.getElementById("toast"),
  modal: document.getElementById("modal"),
  modalBadge: document.getElementById("modalBadge"),
  modalTitle: document.getElementById("modalTitle"),
  modalDesc: document.getElementById("modalDesc"),
  modalPrimary: document.getElementById("modalPrimary"),
  modalSecondary: document.getElementById("modalSecondary"),
  hintBtn: document.getElementById("hintBtn"),
  shuffleBtn: document.getElementById("shuffleBtn"),
  timeBtn: document.getElementById("timeBtn"),
  restartBtn: document.getElementById("restartBtn"),
};

const state = {
  levelIndex: 0,
  rows: 0,
  cols: 0,
  visualCols: 0,
  board: [],
  selected: null,
  hintPair: null,
  locked: false,
  timeLeft: 0,
  timeMax: 0,
  score: 0,
  hintsLeft: 0,
  shufflesLeft: 0,
  timeAddsLeft: 0,
  relaxed: false,
  timerId: null,
  outcome: null,
  toastId: null,
  path: null,
  started: false,
};

init();

function init() {
  bindEvents();
  renderHud();
}

function bindEvents() {
  els.startBtn.addEventListener("click", startGame);
  els.board.addEventListener("click", onBoardClick);
  els.hintBtn.addEventListener("click", useHint);
  els.shuffleBtn.addEventListener("click", useShuffle);
  els.timeBtn.addEventListener("click", useTimeBoost);
  els.restartBtn.addEventListener("click", () => loadLevel(state.levelIndex, { resetScore: true }));
  els.modalPrimary.addEventListener("click", onModalPrimary);
  els.modalSecondary.addEventListener("click", onModalSecondary);
  window.addEventListener("resize", () => {
    syncBoardMetrics();
    if (state.path) drawPath(state.path);
  });
}

function startGame() {
  if (state.started) return;
  state.started = true;
  els.startScreen.classList.add("hidden");
  els.gameScreen.classList.remove("hidden");
  els.gameScreen.setAttribute("aria-hidden", "false");
  loadLevel(0, { resetScore: true });
}

function loadLevel(index, { resetScore = false } = {}) {
  const level = LEVELS[index];
  state.levelIndex = index;
  state.rows = level.rows;
  state.cols = level.cols;
  state.visualCols = level.visualCols ?? level.cols;
  state.timeMax = level.time;
  state.timeLeft = level.time;
  state.selected = null;
  state.hintPair = null;
  state.locked = false;
  state.outcome = null;
  state.path = null;
  state.hintsLeft = level.hints;
  state.shufflesLeft = level.shuffles;
  state.timeAddsLeft = level.timeAdds;

  if (resetScore) {
    state.score = 0;
  }

  state.board = buildBoard(level.rows, level.cols);
  ensurePlayable();
  hideModal();
  clearPath();
  renderBoard();
  renderHud();
  startTimer();
  showToast(`进入第 ${index + 1} 关`);
}

function buildBoard(rows, cols) {
  const total = rows * cols;
  const pairCount = total / 2;
  const tiles = shuffleArray(
    ASSETS.cards.slice(0, pairCount).flatMap((asset, index) => [
      { id: index, asset },
      { id: index, asset },
    ]),
  );

  const board = [];
  let cursor = 0;
  for (let r = 0; r < rows; r += 1) {
    const row = [];
    for (let c = 0; c < cols; c += 1) {
      row.push(tiles[cursor] ?? null);
      cursor += 1;
    }
    board.push(row);
  }
  return board;
}

function ensurePlayable() {
  let attempts = 0;
  while (!hasAnyMove() && attempts < 40) {
    shuffleBoardState();
    attempts += 1;
  }
}

function onBoardClick(event) {
  if (state.locked || state.outcome) return;
  const tileEl = event.target.closest(".tile");
  if (!tileEl || tileEl.classList.contains("tile--empty")) return;

  const r = Number(tileEl.dataset.r);
  const c = Number(tileEl.dataset.c);
  const tile = state.board[r]?.[c];
  if (!tile) return;

  if (state.selected && state.selected.r === r && state.selected.c === c) {
    state.selected = null;
    renderBoard();
    return;
  }

  if (!state.selected) {
    state.selected = { r, c };
    renderBoard();
    return;
  }

  const first = state.board[state.selected.r][state.selected.c];
  const second = tile;

  if (first && second && first.id === second.id) {
    const path = findPath(state.selected, { r, c });
    if (path) {
      connectPair(path, { r1: state.selected.r, c1: state.selected.c, r2: r, c2: c });
      return;
    }
  }

  state.selected = null;
  renderBoard();
  showToast("这两个图案暂时无法连线");
}

function connectPair(path, pair) {
  state.locked = true;
  state.path = path;
  state.selected = null;
  renderBoard();
  drawPath(path);

  setTimeout(() => {
    state.board[pair.r1][pair.c1] = null;
    state.board[pair.r2][pair.c2] = null;
    state.path = null;
    state.locked = false;
    clearPath();
    state.score += 100;
    renderBoard();
    renderHud();

    if (isBoardCleared()) {
      finishLevel();
      return;
    }

    if (!hasAnyMove()) {
      showToast("暂无可消除组合，已自动洗牌");
      shuffleBoardState();
      ensurePlayable();
      renderBoard();
    }
  }, 220);
}

function finishLevel() {
  stopTimer();
  state.outcome = "win";
  const bonus = state.relaxed ? 0 : Math.max(0, state.timeLeft) * 10;
  state.score += bonus;
  renderHud();
  showModal({
    badge: "通关成功",
    title: "这一关清空了",
    desc: "准备好后继续挑战下一关。",
    primary: state.levelIndex < LEVELS.length - 1 ? "下一关" : "重新开始",
    secondary: "再来一局",
  });
}

function onModalPrimary() {
  if (state.outcome === "win") {
    if (state.levelIndex < LEVELS.length - 1) {
      loadLevel(state.levelIndex + 1);
    } else {
      loadLevel(0, { resetScore: true });
    }
  } else {
    loadLevel(state.levelIndex, { resetScore: true });
  }
}

function onModalSecondary() {
  loadLevel(state.levelIndex, { resetScore: true });
}

function useHint() {
  if (state.locked || state.outcome) return;
  if (state.hintsLeft <= 0) {
    showToast("提示道具已用完");
    return;
  }

  const pair = findAnyPair();
  if (!pair) {
    showToast("当前没有可提示的连线");
    return;
  }

  state.hintsLeft -= 1;
  state.hintPair = pair;
  renderBoard();
  renderHud();
  showToast("已高亮一组可消除图案");

  setTimeout(() => {
    if (state.hintPair === pair) {
      state.hintPair = null;
      renderBoard();
    }
  }, 1200);
}

function useShuffle() {
  if (state.locked || state.outcome) return;
  if (state.shufflesLeft <= 0) {
    showToast("洗牌道具已用完");
    return;
  }

  state.shufflesLeft -= 1;
  shuffleBoardState();
  ensurePlayable();
  state.selected = null;
  state.hintPair = null;
  clearPath();
  renderBoard();
  renderHud();
  showToast("棋盘已重新洗牌");
}

function useTimeBoost() {
  if (state.locked || state.outcome) return;
  if (state.relaxed) {
    showToast("无计时模式下无需加时");
    return;
  }
  if (state.timeAddsLeft <= 0) {
    showToast("加时道具已用完");
    return;
  }

  state.timeAddsLeft -= 1;
  state.timeLeft = Math.min(state.timeMax, state.timeLeft + 10);
  renderHud();
  showToast("剩余时间 +10 秒");
}

function shuffleBoardState() {
  const tiles = [];
  for (let r = 0; r < state.rows; r += 1) {
    for (let c = 0; c < state.cols; c += 1) {
      if (state.board[r][c]) {
        tiles.push(state.board[r][c]);
      }
    }
  }

  shuffleArray(tiles);

  let cursor = 0;
  for (let r = 0; r < state.rows; r += 1) {
    for (let c = 0; c < state.cols; c += 1) {
      if (state.board[r][c]) {
        state.board[r][c] = tiles[cursor] ?? null;
        cursor += 1;
      }
    }
  }
}

function hasAnyMove() {
  const groups = new Map();
  for (let r = 0; r < state.rows; r += 1) {
    for (let c = 0; c < state.cols; c += 1) {
      const tile = state.board[r][c];
      if (!tile) continue;
      const list = groups.get(tile.id) ?? [];
      list.push({ r, c });
      groups.set(tile.id, list);
    }
  }

  for (const list of groups.values()) {
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        if (findPath(list[i], list[j])) {
          return true;
        }
      }
    }
  }
  return false;
}

function findAnyPair() {
  const groups = new Map();
  for (let r = 0; r < state.rows; r += 1) {
    for (let c = 0; c < state.cols; c += 1) {
      const tile = state.board[r][c];
      if (!tile) continue;
      const list = groups.get(tile.id) ?? [];
      list.push({ r, c });
      groups.set(tile.id, list);
    }
  }

  for (const list of groups.values()) {
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const path = findPath(list[i], list[j]);
        if (path) {
          return [list[i], list[j]];
        }
      }
    }
  }
  return null;
}

function findPath(start, end) {
  const sr = start.r + 1;
  const sc = start.c + 1;
  const tr = end.r + 1;
  const tc = end.c + 1;

  const rows = state.rows + 2;
  const cols = state.cols + 2;
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  const visited = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => Array(4).fill(Infinity)),
  );
  const parent = new Map();
  const queue = [];

  const passable = (r, c) => {
    if (r === sr && c === sc) return false;
    if (r === tr && c === tc) return true;
    if (r < 0 || c < 0 || r >= rows || c >= cols) return false;
    if (r === 0 || c === 0 || r === rows - 1 || c === cols - 1) return true;
    return !state.board[r - 1][c - 1];
  };

  for (let dir = 0; dir < dirs.length; dir += 1) {
    const nr = sr + dirs[dir][0];
    const nc = sc + dirs[dir][1];
    if (!passable(nr, nc)) continue;
    visited[nr][nc][dir] = 0;
    parent.set(key(nr, nc, dir), key(sr, sc, -1));
    queue.push({ r: nr, c: nc, dir, turns: 0 });
  }

  while (queue.length) {
    const current = queue.shift();
    if (current.turns > 2) continue;

    if (current.r === tr && current.c === tc) {
      return buildPath(current, parent);
    }

    for (let dir = 0; dir < dirs.length; dir += 1) {
      const nr = current.r + dirs[dir][0];
      const nc = current.c + dirs[dir][1];
      if (!passable(nr, nc)) continue;
      const nextTurns = current.turns + (dir === current.dir ? 0 : 1);
      if (nextTurns > 2) continue;
      if (visited[nr][nc][dir] <= nextTurns) continue;
      visited[nr][nc][dir] = nextTurns;
      parent.set(key(nr, nc, dir), key(current.r, current.c, current.dir));
      queue.push({ r: nr, c: nc, dir, turns: nextTurns });
    }
  }

  return null;
}

function buildPath(node, parent) {
  const path = [];
  let cursor = key(node.r, node.c, node.dir);
  while (cursor) {
    const [r, c] = cursor.split(",").map(Number);
    path.push({ r: r - 1, c: c - 1 });
    cursor = parent.get(cursor);
  }
  path.reverse();
  return path;
}

function drawPath(path) {
  const wrap = els.pathLayer.parentElement;
  const rect = wrap.getBoundingClientRect();
  els.pathLayer.innerHTML = "";
  els.pathLayer.setAttribute("viewBox", `0 0 ${rect.width} ${rect.height}`);

  if (path.length < 2) return;

  const points = path
    .map((cell) => {
      const tileEl = getTileEl(cell.r, cell.c);
      if (!tileEl) return null;
      const tileRect = tileEl.getBoundingClientRect();
      const x = tileRect.left - rect.left + tileRect.width / 2;
      const y = tileRect.top - rect.top + tileRect.height / 2;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .filter(Boolean)
    .join(" ");

  const polyline = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
  polyline.setAttribute("points", points);
  polyline.setAttribute("fill", "none");
  polyline.setAttribute("stroke", "rgba(255,255,255,0.96)");
  polyline.setAttribute("stroke-width", "3.5");
  polyline.setAttribute("stroke-linecap", "round");
  polyline.setAttribute("stroke-linejoin", "round");
  polyline.setAttribute("vector-effect", "non-scaling-stroke");
  polyline.style.filter = "drop-shadow(0 0 6px rgba(255, 236, 147, 0.7))";
  els.pathLayer.appendChild(polyline);
}

function clearPath() {
  els.pathLayer.innerHTML = "";
}

function renderBoard() {
  els.board.style.setProperty("--cols", String(state.cols));
  syncBoardMetrics();
  els.board.innerHTML = "";

  for (let r = 0; r < state.rows; r += 1) {
    for (let c = 0; c < state.cols; c += 1) {
      const tile = state.board[r][c];
      const isSelected = state.selected?.r === r && state.selected?.c === c;
      const isHint = state.hintPair?.some((item) => item.r === r && item.c === c);

      if (!tile) {
        const empty = document.createElement("div");
        empty.className = "tile tile--empty";
        empty.dataset.r = String(r);
        empty.dataset.c = String(c);
        els.board.appendChild(empty);
        continue;
      }

      const tileEl = document.createElement("button");
      tileEl.type = "button";
      tileEl.className = "tile";
      if (isSelected) tileEl.classList.add("tile--selected");
      if (isHint) tileEl.classList.add("tile--hint");
      tileEl.dataset.r = String(r);
      tileEl.dataset.c = String(c);
      tileEl.setAttribute("aria-label", `图案 ${tile.id + 1}，第 ${r + 1} 行第 ${c + 1} 列`);

      const frame = document.createElement("span");
      frame.className = "tile__frame";

      const art = document.createElement("span");
      art.className = "tile__art";
      art.style.backgroundImage = `url("${tile.asset}")`;

      frame.appendChild(art);
      tileEl.appendChild(frame);
      els.board.appendChild(tileEl);
    }
  }
}

function syncBoardMetrics() {
  if (!state.cols || !state.visualCols) return;

  const wrapWidth = els.board.parentElement.clientWidth;
  const gap = Number.parseFloat(getComputedStyle(els.board).gap) || 0;
  const baseCols = Math.max(state.visualCols, state.cols);
  const tileSize = (wrapWidth - gap * (baseCols - 1)) / baseCols;
  const boardWidth = tileSize * state.cols + gap * (state.cols - 1);

  els.board.style.setProperty("--tile-size", `${Math.max(0, tileSize)}px`);
  els.board.style.width = `${Math.max(0, boardWidth)}px`;
}

function renderHud() {
  els.levelName.textContent = `第 ${state.levelIndex + 1} 关`;
  els.levelTimer.textContent = formatTime(state.timeLeft);
  els.pairsLeft.textContent = `剩余 ${countPairsLeft()} 对`;
}

function formatTime(seconds) {
  const safeSeconds = Math.max(0, seconds);
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = safeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

function countTilesLeft() {
  let count = 0;
  for (let r = 0; r < state.rows; r += 1) {
    for (let c = 0; c < state.cols; c += 1) {
      if (state.board[r][c]) count += 1;
    }
  }
  return count;
}

function countPairsLeft() {
  return countTilesLeft() / 2;
}

function startTimer() {
  stopTimer();
  if (state.relaxed || state.outcome) return;

  state.timerId = window.setInterval(() => {
    if (state.relaxed || state.outcome) return;
    state.timeLeft -= 1;
    renderHud();
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      renderHud();
      failLevel();
      return;
    }
  }, 1000);
}

function stopTimer() {
  if (state.timerId) {
    window.clearInterval(state.timerId);
    state.timerId = null;
  }
}

function failLevel() {
  stopTimer();
  state.outcome = "lose";
  showModal({
    badge: "时间到",
    title: "闯关失败",
    desc: "棋盘上还有未消除的图案，重新挑战这一关吧。",
    primary: "重新开始",
    secondary: "再来一局",
  });
}

function showModal({ badge, title, desc, primary, secondary }) {
  els.modalBadge.textContent = badge;
  els.modalTitle.textContent = title;
  els.modalDesc.textContent = desc;
  els.modalPrimary.textContent = primary;
  els.modalSecondary.textContent = secondary;
  els.modalSecondary.hidden = !secondary;
  els.modal.classList.remove("hidden");
}

function hideModal() {
  els.modal.classList.add("hidden");
}

function isBoardCleared() {
  return countTilesLeft() === 0;
}

function getTileEl(r, c) {
  return els.board.querySelector(`.tile[data-r="${r}"][data-c="${c}"]`);
}

function key(r, c, dir) {
  return `${r},${c},${dir}`;
}

function shuffleArray(array) {
  for (let i = array.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function showToast(text) {
  if (state.toastId) {
    window.clearTimeout(state.toastId);
  }
  els.toast.textContent = text;
  els.toast.classList.add("visible");
  state.toastId = window.setTimeout(() => {
    els.toast.classList.remove("visible");
  }, 1500);
}
