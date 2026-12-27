(() => {
  "use strict";

  const STORAGE_KEYS = {
    THEME: "focusflow_theme",
    TASKS: "focusflow_tasks",
    STATS: "focusflow_stats",
  };

  const TIMER_MODES = {
    focus: { label: "Sesi Fokus", minutes: 25, color: "var(--accent)" },
    short: { label: "Istirahat Singkat", minutes: 5, color: "var(--success)" },
    long: { label: "Istirahat Panjang", minutes: 15, color: "var(--warning)" },
  };

  const PRIORITY_LABELS = {
    high: "Tinggi",
    medium: "Sedang",
    low: "Rendah",
  };

  const RING_RADIUS = 96;
  const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

  // DOM Elements
  const themeToggle = document.getElementById("themeToggle");
  const currentDateEl = document.getElementById("currentDate");

  const statCompletedEl = document.getElementById("statCompleted");
  const taskProgressBar = document.getElementById("taskProgressBar");
  const statSessionsEl = document.getElementById("statSessions");
  const statMinutesEl = document.getElementById("statMinutes");

  const timerDisplay = document.getElementById("timerDisplay");
  const timerModeLabel = document.getElementById("timerModeLabel");
  const timerStatusBadge = document.getElementById("timerStatusBadge");
  const timerProgress = document.getElementById("timerProgress");
  const timerStartPauseBtn = document.getElementById("timerStartPause");
  const timerResetBtn = document.getElementById("timerReset");
  const modeTabButtons = document.querySelectorAll(".mode-tab");

  const taskForm = document.getElementById("taskForm");
  const taskInput = document.getElementById("taskInput");
  const taskPriority = document.getElementById("taskPriority");
  const taskList = document.getElementById("taskList");
  const emptyState = document.getElementById("emptyState");
  const clearCompletedBtn = document.getElementById("clearCompletedBtn");
  const filterTabButtons = document.querySelectorAll(".filter-tab");
  const taskSearch = document.getElementById("taskSearch");

  const confirmModal = document.getElementById("confirmModal");
  const confirmYesBtn = document.getElementById("confirmYesBtn");
  const confirmNoBtn = document.getElementById("confirmNoBtn");

  // State
  let tasks = loadJSON(STORAGE_KEYS.TASKS, []);
  let stats = loadJSON(STORAGE_KEYS.STATS, { sessions: 0, minutes: 0 });
  let currentFilter = "all";
  let searchQuery = "";
  let pendingConfirmTaskId = null;

  let currentMode = "focus";
  let totalSeconds = TIMER_MODES.focus.minutes * 60;
  let remainingSeconds = totalSeconds;
  let timerInterval = null;
  let isRunning = false;

  // Helpers
  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota errors
    }
  }

  function formatDateIndonesian(date) {
    return new Intl.DateTimeFormat("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(date);
  }

  function playNotificationChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      [523.25, 659.25, 783.99].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.14);
        gain.gain.setValueAtTime(0.001, now + idx * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.15, now + idx * 0.14 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.14);
        osc.stop(now + idx * 0.14 + 0.36);
      });
    } catch {
      // Audio playback blocked or unsupported
    }
  }

  // Theme
  function initTheme() {
    const savedTheme = localStorage.getItem(STORAGE_KEYS.THEME);
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = savedTheme || (prefersDark ? "dark" : "light");
    document.documentElement.setAttribute("data-theme", theme);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme");
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem(STORAGE_KEYS.THEME, next);
  }

  // Timer
  function initTimerRing() {
    timerProgress.style.strokeDasharray = `${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`;
    updateTimerUI();
  }

  function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function updateTimerUI() {
    const formatted = formatTime(remainingSeconds);
    timerDisplay.textContent = formatted;
    document.title = isRunning ? `${formatted} — FocusFlow` : "FocusFlow — Pengatur Tugas & Timer Fokus Harian";

    const progress = totalSeconds > 0 ? remainingSeconds / totalSeconds : 0;
    const offset = RING_CIRCUMFERENCE * (1 - progress);
    timerProgress.style.strokeDashoffset = offset;
    timerProgress.style.stroke = TIMER_MODES[currentMode].color;
    timerModeLabel.textContent = TIMER_MODES[currentMode].label;
  }

  function setTimerMode(mode) {
    pauseTimer();
    currentMode = mode;
    totalSeconds = TIMER_MODES[mode].minutes * 60;
    remainingSeconds = totalSeconds;
    timerStatusBadge.textContent = "Siap";

    modeTabButtons.forEach((btn) => {
      const active = btn.dataset.mode === mode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    updateTimerUI();
  }

  function startTimer() {
    if (isRunning) return;
    isRunning = true;
    timerStartPauseBtn.textContent = "Jeda";
    timerStatusBadge.textContent = "Berjalan";

    timerInterval = setInterval(() => {
      if (remainingSeconds > 0) {
        remainingSeconds -= 1;
        updateTimerUI();
      } else {
        completeTimerSession();
      }
    }, 1000);
  }

  function pauseTimer() {
    isRunning = false;
    clearInterval(timerInterval);
    timerInterval = null;
    timerStartPauseBtn.textContent = "Mulai";
    if (remainingSeconds < totalSeconds && remainingSeconds > 0) {
      timerStatusBadge.textContent = "Dijeda";
    }
    updateTimerUI();
  }

  function resetTimer() {
    pauseTimer();
    remainingSeconds = totalSeconds;
    timerStatusBadge.textContent = "Siap";
    updateTimerUI();
  }

  function completeTimerSession() {
    pauseTimer();
    playNotificationChime();
    timerStatusBadge.textContent = "Selesai!";

    if (currentMode === "focus") {
      stats.sessions += 1;
      stats.minutes += TIMER_MODES.focus.minutes;
      saveJSON(STORAGE_KEYS.STATS, stats);
      renderStats();
    }
  }

  // Tasks & Stats
  function renderStats() {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.completed).length;
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

    statCompletedEl.textContent = `${completed} / ${total}`;
    taskProgressBar.style.width = `${percent}%`;
    statSessionsEl.textContent = String(stats.sessions);
    statMinutesEl.textContent = `${stats.minutes} mnt`;
  }

  function getFilteredTasks() {
    return tasks.filter((task) => {
      const matchesFilter =
        currentFilter === "all" ||
        (currentFilter === "active" && !task.completed) ||
        (currentFilter === "completed" && task.completed);

      const matchesSearch = task.title.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesFilter && matchesSearch;
    });
  }

  function createTaskElement(task) {
    const li = document.createElement("li");
    li.className = `task-item${task.completed ? " completed" : ""}`;
    li.dataset.id = task.id;

    const checkbox = document.createElement("button");
    checkbox.type = "button";
    checkbox.className = "task-checkbox";
    checkbox.setAttribute("aria-label", task.completed ? "Tandai belum selesai" : "Tandai selesai");
    checkbox.innerHTML = task.completed
      ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>'
      : "";
    checkbox.addEventListener("click", () => toggleTask(task.id));

    const content = document.createElement("div");
    content.className = "task-content";

    const title = document.createElement("span");
    title.className = "task-title";
    title.textContent = task.title;
    content.appendChild(title);

    const priorityTag = document.createElement("span");
    priorityTag.className = `priority-tag priority-${task.priority}`;
    priorityTag.textContent = PRIORITY_LABELS[task.priority] || "Sedang";

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "task-delete";
    deleteBtn.setAttribute("aria-label", "Hapus tugas");
    deleteBtn.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path></svg>';
    deleteBtn.addEventListener("click", () => deleteTask(task.id));

    li.append(checkbox, content, priorityTag, deleteBtn);
    return li;
  }

  function renderTasks() {
    const filtered = getFilteredTasks();
    taskList.innerHTML = "";

    if (filtered.length === 0) {
      emptyState.hidden = false;
    } else {
      emptyState.hidden = true;
      filtered.forEach((task) => {
        taskList.appendChild(createTaskElement(task));
      });
    }

    renderStats();
  }

  function addTask(title, priority) {
    const trimmed = title.trim();
    if (!trimmed) return;

    const newTask = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: trimmed,
      priority,
      completed: false,
      createdAt: Date.now(),
    };

    tasks.unshift(newTask);
    saveJSON(STORAGE_KEYS.TASKS, tasks);
    renderTasks();
  }

  function openConfirmModal(taskId) {
    pendingConfirmTaskId = taskId;
    confirmModal.hidden = false;
    confirmYesBtn.focus();
  }

  function closeConfirmModal() {
    pendingConfirmTaskId = null;
    confirmModal.hidden = true;
  }

  function commitToggleTask(id) {
    tasks = tasks.map((task) =>
      task.id === id ? { ...task, completed: !task.completed } : task
    );
    saveJSON(STORAGE_KEYS.TASKS, tasks);
    renderTasks();
  }

  function toggleTask(id) {
    const target = tasks.find((task) => task.id === id);
    if (!target) return;

    if (!target.completed && remainingSeconds > 0) {
      openConfirmModal(id);
      return;
    }

    commitToggleTask(id);
  }

  function deleteTask(id) {
    tasks = tasks.filter((task) => task.id !== id);
    saveJSON(STORAGE_KEYS.TASKS, tasks);
    renderTasks();
  }

  function clearCompletedTasks() {
    tasks = tasks.filter((task) => !task.completed);
    saveJSON(STORAGE_KEYS.TASKS, tasks);
    renderTasks();
  }

  // Event Listeners
  themeToggle.addEventListener("click", toggleTheme);

  modeTabButtons.forEach((btn) => {
    btn.addEventListener("click", () => setTimerMode(btn.dataset.mode));
  });

  timerStartPauseBtn.addEventListener("click", () => {
    if (isRunning) {
      pauseTimer();
    } else {
      startTimer();
    }
  });

  timerResetBtn.addEventListener("click", resetTimer);

  taskForm.addEventListener("submit", (e) => {
    e.preventDefault();
    addTask(taskInput.value, taskPriority.value);
    taskInput.value = "";
    taskInput.focus();
  });

  clearCompletedBtn.addEventListener("click", clearCompletedTasks);

  filterTabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      currentFilter = btn.dataset.filter;
      filterTabButtons.forEach((b) => {
        const active = b.dataset.filter === currentFilter;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      renderTasks();
    });
  });

  taskSearch.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderTasks();
  });

  confirmYesBtn.addEventListener("click", () => {
    if (pendingConfirmTaskId) {
      commitToggleTask(pendingConfirmTaskId);
    }
    closeConfirmModal();
  });

  confirmNoBtn.addEventListener("click", closeConfirmModal);

  confirmModal.addEventListener("click", (e) => {
    if (e.target === confirmModal) {
      closeConfirmModal();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !confirmModal.hidden) {
      closeConfirmModal();
    }
  });

  // Init
  initTheme();
  currentDateEl.textContent = formatDateIndonesian(new Date());
  initTimerRing();
  renderTasks();
})();
