(() => {
  const STORAGE_KEY = "maymunah_jobs_dashboard_v1";
  const STATUS_META = {
    submitted: { label: "تم التقديم", cls: "status-submitted" },
    ready: { label: "جاهز للإرسال", cls: "status-ready" },
    review: { label: "تحت المراجعة", cls: "status-review" },
    interview: { label: "مقابلة", cls: "status-interview" },
    offer: { label: "عرض وظيفي", cls: "status-offer" },
    rejected: { label: "مغلق / لم يُقبل", cls: "status-rejected" }
  };

  let state = loadState();
  let activeStatusFilter = "all";
  let activeTrackFilter = "all";
  let searchQuery = "";
  let currentPrepJobId = null;

  function loadState() {
    const base = structuredClone(window.JOBS_DASHBOARD_DATA.jobs);
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return base;
      const saved = JSON.parse(raw);
      if (!Array.isArray(saved) || saved.length === 0) return base;
      // Merge saved user edits & custom jobs onto latest base list
      const savedMap = new Map(saved.map((j) => [j.id, j]));
      const merged = base.map((item) => {
        const prev = savedMap.get(item.id);
        return prev ? { ...item, status: prev.status, notes: prev.notes ?? item.notes, appliedDate: prev.appliedDate || item.appliedDate } : item;
      });
      saved.forEach((item) => {
        if (!base.some((b) => b.id === item.id)) merged.unshift(item);
      });
      return merged;
    } catch {
      return base;
    }
  }

  function saveState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota restrictions
    }
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      el.hidden = true;
    }, 2600);
  }

  function daysSince(dateStr) {
    if (!dateStr) return 0;
    const parts = dateStr.split("-").map(Number);
    const applied = new Date(parts[0], parts[1] - 1, parts[2]);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.max(0, Math.round((today - applied) / 86400000));
  }

  function formatElapsed(days) {
    if (days === 0) return "مقدّمة اليوم";
    if (days === 1) return "منذ يوم واحد";
    if (days === 2) return "منذ يومين";
    if (days <= 10) return `منذ ${days} أيام`;
    return `منذ ${days} يوماً`;
  }

  function formatArabicDate(dateStr) {
    if (!dateStr) return "—";
    try {
      const parts = dateStr.split("-").map(Number);
      const d = new Date(parts[0], parts[1] - 1, parts[2]);
      return new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
        day: "numeric",
        month: "long",
        year: "numeric"
      }).format(d);
    } catch {
      return dateStr;
    }
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function updateTodayHeader() {
    const el = document.getElementById("todayDateLabel");
    if (!el) return;
    const formatted = new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric"
    }).format(new Date());
    el.textContent = `تحديث مباشر · ${formatted}`;
  }

  function updateStats() {
    const submittedCount = state.filter((j) => ["submitted", "review", "interview", "offer"].includes(j.status)).length;
    const readyCount = state.filter((j) => j.status === "ready").length;
    const interviewCount = state.filter((j) => ["interview", "offer"].includes(j.status)).length;

    document.getElementById("statSubmitted").textContent = submittedCount;
    document.getElementById("statReady").textContent = readyCount;
    document.getElementById("statInterviews").textContent = interviewCount;
    document.getElementById("statTotal").textContent = state.length;

    const maxDays = state.reduce((m, j) => Math.max(m, daysSince(j.appliedDate)), 0);
    document.getElementById("statOldest").textContent = `أقدم تقديم: ${formatElapsed(maxDays)}`;
  }

  function renderJobs() {
    const grid = document.getElementById("jobsGrid");
    const empty = document.getElementById("emptyJobsState");
    const q = searchQuery.trim().toLowerCase();

    const filtered = state.filter((job) => {
      if (activeStatusFilter === "interview") {
        if (!["interview", "offer"].includes(job.status)) return false;
      } else if (activeStatusFilter !== "all" && job.status !== activeStatusFilter) {
        return false;
      }
      if (!q) return true;
      const hay = `${job.title} ${job.company} ${job.sector} ${job.platform} ${job.actionNote || ""}`.toLowerCase();
      return hay.includes(q);
    });

    if (filtered.length === 0) {
      grid.innerHTML = "";
      empty.hidden = false;
      return;
    }
    empty.hidden = true;

    grid.innerHTML = filtered
      .map((job) => {
        const elapsed = daysSince(job.appliedDate);
        const st = STATUS_META[job.status] || STATUS_META.submitted;
        const optionsHtml = Object.entries(STATUS_META)
          .map(
            ([val, meta]) =>
              `<option value="${val}" ${job.status === val ? "selected" : ""}>${meta.label}</option>`
          )
          .join("");

        const noteClass = job.status === "ready" ? "job-action-note" : "job-action-note note-neutral";
        const linkBtn = job.url
          ? `<a class="btn btn-ghost btn-sm" href="${escapeHtml(job.url)}" target="_blank" rel="noopener noreferrer">رابط الوظيفة ↗</a>`
          : "";

        return `
          <article class="job-card" data-job-id="${escapeHtml(job.id)}">
            <div class="job-card-top">
              <div>
                <div class="job-org-row">
                  <span class="job-company">${escapeHtml(job.company)}</span>
                  <span class="job-sector">${escapeHtml(job.sector)}</span>
                </div>
                <h3 class="job-title">${escapeHtml(job.title)}</h3>
              </div>
              <select class="status-select ${st.cls}" data-status-for="${escapeHtml(job.id)}" aria-label="تحديث حالة ${escapeHtml(job.title)}">
                ${optionsHtml}
              </select>
            </div>

            <div class="job-meta-grid">
              <div class="meta-pill">
                <span class="meta-pill-label">تاريخ التقديم</span>
                <span class="meta-pill-val">${formatArabicDate(job.appliedDate)}</span>
              </div>
              <div class="meta-pill">
                <span class="meta-pill-label">مدة الانتظار</span>
                <span class="meta-pill-val meta-elapsed">${formatElapsed(elapsed)}</span>
              </div>
              <div class="meta-pill">
                <span class="meta-pill-label">الراتب المتوقع</span>
                <span class="meta-pill-val">${escapeHtml(job.expectedSalary || "—")}</span>
              </div>
            </div>

            ${job.actionNote ? `<p class="${noteClass}">${escapeHtml(job.actionNote)}</p>` : ""}

            <div class="job-card-footer">
              <span class="job-sector">${escapeHtml(job.platform)}</span>
              <div class="job-footer-btns">
                ${linkBtn}
                <button type="button" class="btn btn-ghost btn-sm" data-open-record="${escapeHtml(job.id)}">
                  البيانات المُرسلة
                </button>
                <button type="button" class="btn btn-soft btn-sm" data-open-prep="${escapeHtml(job.id)}">
                  تحضير المقابلة ←
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderUniversalPrep() {
    const grid = document.getElementById("universalPrepGrid");
    grid.innerHTML = window.JOBS_DASHBOARD_DATA.universalPrep
      .map(
        (item) => `
        <article class="prep-qa-card">
          <span class="prep-qa-tag">${escapeHtml(item.tag)}</span>
          <h3 class="prep-qa-q">${escapeHtml(item.q)}</h3>
          <p class="prep-qa-a">${escapeHtml(item.a)}</p>
        </article>
      `
      )
      .join("");
  }

  function renderBankPrep() {
    const grid = document.getElementById("bankPrepGrid");
    grid.innerHTML = window.JOBS_DASHBOARD_DATA.bankPrep
      .map(
        (bank) => `
        <article class="bank-card">
          <div class="bank-card-head">
            <h4 class="bank-card-title">${escapeHtml(bank.name)}</h4>
            <span class="bank-badge">${escapeHtml(bank.badge)}</span>
          </div>
          <p class="bank-card-desc">${escapeHtml(bank.summary)}</p>
          <button type="button" class="btn btn-primary btn-sm" data-open-bank-prep="${escapeHtml(bank.id)}">
            فتح أسئلة المقابلة والنبذة ←
          </button>
        </article>
      `
      )
      .join("");
  }

  function renderRoadmap() {
    const grid = document.getElementById("roadmapGrid");
    const items = window.JOBS_DASHBOARD_DATA.roadmap.filter(
      (r) => activeTrackFilter === "all" || r.track === activeTrackFilter
    );

    grid.innerHTML = items
      .map(
        (section) => `
        <article class="roadmap-card">
          <div class="roadmap-head">
            <h3 class="roadmap-title">${escapeHtml(section.title)}</h3>
            <span class="roadmap-badge ${section.badgeClass}">${escapeHtml(section.badgeText)}</span>
          </div>
          <ul class="course-list">
            ${section.courses
              .map(
                (c) => `
              <li class="course-item">
                <div class="course-top">
                  <span class="course-name">${escapeHtml(c.name)}</span>
                  <span class="course-priority ${c.priority === "high" ? "prio-high" : "prio-med"}">${escapeHtml(c.priorityLabel)}</span>
                </div>
                <span class="course-provider">${escapeHtml(c.provider)}</span>
                <p class="course-why">${escapeHtml(c.why)}</p>
              </li>
            `
              )
              .join("")}
          </ul>
        </article>
      `
      )
      .join("");
  }

  function renderWatchlist() {
    const grid = document.getElementById("watchlistGrid");
    grid.innerHTML = window.JOBS_DASHBOARD_DATA.watchlist
      .map(
        (w) => `
        <a class="watch-card" href="${escapeHtml(w.url)}" target="_blank" rel="noopener noreferrer">
          <span class="watch-cat">${escapeHtml(w.category)}</span>
          <strong class="watch-name">${escapeHtml(w.name)} ↗</strong>
          <span class="watch-note">${escapeHtml(w.note)}</span>
        </a>
      `
      )
      .join("");
  }

  function openModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.hidden = false;
    document.body.classList.add("modal-open");
    const sheet = modal.querySelector(".modal-sheet");
    if (sheet) sheet.focus();
  }

  function closeModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.hidden = true;
    document.body.classList.remove("modal-open");
  }

  function openJobPrepModal(jobId, focusRecord = false) {
    const job = state.find((j) => j.id === jobId);
    if (!job) return;
    currentPrepJobId = jobId;

    document.getElementById("prepModalOrg").textContent = `${job.company} · ${formatElapsed(daysSince(job.appliedDate))}`;
    document.getElementById("prepModalTitle").textContent = job.title;

    const submittedRows = (job.submittedDetails || [])
      .map(
        (row) => `
        <li class="submitted-kv-item ${row.wide ? "kv-wide" : ""}">
          <span class="submitted-kv-label">${escapeHtml(row.label)}</span>
          <span class="submitted-kv-val">${escapeHtml(row.value)}</span>
        </li>
      `
      )
      .join("");

    const submittedBlockHtml = `
      <div class="prep-block prep-block-record" id="submittedRecordBlock">
        <h3>سجل البيانات والإجابات المُرسلة في التقديم (للمراجعة)</h3>
        ${
          submittedRows
            ? `<ul class="submitted-kv-list">${submittedRows}</ul>`
            : `<p>تقديم سابق عبر ${escapeHtml(job.platform)} — لا توجد تفاصيل حقول مسجلة من هذه الجلسة.</p>`
        }
      </div>
    `;

    const qs = (job.expectedQuestions || [])
      .map(
        (item) => `
        <li class="prep-q-item">
          <strong>• ${escapeHtml(item.q)}</strong>
          <span>${escapeHtml(item.a)}</span>
        </li>
      `
      )
      .join("");

    const ask = (job.questionsToAsk || [])
      .map((q) => `<li>${escapeHtml(q)}</li>`)
      .join("");

    const skills = (job.boostSkills || [])
      .map((s) => `<span class="skill-tag">${escapeHtml(s)}</span>`)
      .join("");

    const prepBlocksHtml = `
      <div class="prep-block prep-block-highlight">
        <h3>وش تعرفين عن ${escapeHtml(job.company)}؟</h3>
        <p>${escapeHtml(job.aboutCompany || "ابحثي عن أحدث منتجات الجهة وربطها بخبرتك في تجربة المستخدم وتجربة العميل والوصولية.")}</p>
      </div>

      <div class="prep-block">
        <h3>الأسئلة المتوقعة في المقابلة وزوايا إجابتك</h3>
        <ul class="prep-q-list">
          ${qs || '<li class="prep-q-item"><strong>عرفيني عن نفسك وسبب تركك لآخر عمل؟</strong><span>انتهاء المشروع — مع ربط خبرتك في أمانة الرياض وUX وCX.</span></li>'}
        </ul>
      </div>

      ${
        ask
          ? `<div class="prep-block">
              <h3>أسئلة ذكية تسألينها للمحاور بنهاية المقابلة</h3>
              <ul class="ask-list">${ask}</ul>
            </div>`
          : ""
      }

      ${
        skills
          ? `<div class="prep-block">
              <h3>مهارات ودورات تعزّزك خصيصاً لهذا الدور</h3>
              <div class="skill-tags">${skills}</div>
            </div>`
          : ""
      }
    `;

    document.getElementById("prepModalBody").innerHTML = `
      ${focusRecord ? submittedBlockHtml + prepBlocksHtml : prepBlocksHtml + submittedBlockHtml}

      <div class="prep-block">
        <h3>ملاحظاتك الشخصية (تُحفظ تلقائياً في المتصفح)</h3>
        <textarea class="notes-area" id="jobPersonalNotes" placeholder="سجّلي هنا موعد المقابلة، اسم المحاور، أو أي ملاحظات بعد المكالمة...">${escapeHtml(job.notes || "")}</textarea>
      </div>
    `;

    const notesEl = document.getElementById("jobPersonalNotes");
    if (notesEl) {
      notesEl.addEventListener("input", () => {
        const target = state.find((j) => j.id === currentPrepJobId);
        if (target) {
          target.notes = notesEl.value;
          saveState();
        }
      });
    }

    openModal("prepModal");
  }

  function openBankPrepModal(bankId) {
    const bank = window.JOBS_DASHBOARD_DATA.bankPrep.find((b) => b.id === bankId);
    if (!bank) return;
    currentPrepJobId = null;

    document.getElementById("prepModalOrg").textContent = `تحضير استباقي · ${bank.badge}`;
    document.getElementById("prepModalTitle").textContent = bank.name;

    const qs = bank.questions
      .map(
        (item) => `
        <li class="prep-q-item">
          <strong>• ${escapeHtml(item.q)}</strong>
          <span>${escapeHtml(item.a)}</span>
        </li>
      `
      )
      .join("");

    const skills = bank.skills.map((s) => `<span class="skill-tag">${escapeHtml(s)}</span>`).join("");

    document.getElementById("prepModalBody").innerHTML = `
      <div class="prep-block prep-block-highlight">
        <h3>وش تعرفين عن ${escapeHtml(bank.name)}؟</h3>
        <p>${escapeHtml(bank.aboutAnswer)}</p>
      </div>
      <div class="prep-block">
        <h3>أهم الأسئلة المتوقعة في المقابلة</h3>
        <ul class="prep-q-list">${qs}</ul>
      </div>
      <div class="prep-block">
        <h3>مهارات ودورات تقوّي قبولك هنا</h3>
        <div class="skill-tags">${skills}</div>
      </div>
    `;

    openModal("prepModal");
  }

  function bindEvents() {
    document.getElementById("jobSearchInput").addEventListener("input", (e) => {
      searchQuery = e.target.value;
      renderJobs();
    });

    document.getElementById("statusFilters").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-filter]");
      if (!btn) return;
      activeStatusFilter = btn.dataset.filter;
      document.querySelectorAll("#statusFilters .filter-chip").forEach((b) => b.classList.toggle("is-active", b === btn));
      renderJobs();
    });

    document.getElementById("trackFilters").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-track]");
      if (!btn) return;
      activeTrackFilter = btn.dataset.track;
      document.querySelectorAll("#trackFilters .filter-chip").forEach((b) => b.classList.toggle("is-active", b === btn));
      renderRoadmap();
    });

    document.getElementById("jobsGrid").addEventListener("change", (e) => {
      const select = e.target.closest("[data-status-for]");
      if (!select) return;
      const job = state.find((j) => j.id === select.dataset.statusFor);
      if (!job) return;
      job.status = select.value;
      saveState();
      updateStats();
      renderJobs();
      showToast(`تم تحديث حالة «${job.title}» إلى ${STATUS_META[job.status].label}`);
    });

    document.getElementById("jobsGrid").addEventListener("click", (e) => {
      const recBtn = e.target.closest("[data-open-record]");
      if (recBtn) {
        openJobPrepModal(recBtn.dataset.openRecord, true);
        return;
      }
      const btn = e.target.closest("[data-open-prep]");
      if (btn) openJobPrepModal(btn.dataset.openPrep, false);
    });

    document.getElementById("bankPrepGrid").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-open-bank-prep]");
      if (btn) openBankPrepModal(btn.dataset.openBankPrep);
    });

    document.addEventListener("click", (e) => {
      const closeBtn = e.target.closest("[data-close-modal]");
      if (closeBtn) closeModal(closeBtn.dataset.closeModal);
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeModal("prepModal");
        closeModal("addJobModal");
      }
    });

    document.getElementById("openAddJobBtn").addEventListener("click", () => {
      const todayIso = new Date().toISOString().slice(0, 10);
      document.getElementById("newJobDate").value = todayIso;
      openModal("addJobModal");
    });

    document.getElementById("addJobForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const newJob = {
        id: `custom-${Date.now()}`,
        title: String(fd.get("title")).trim(),
        company: String(fd.get("company")).trim(),
        sector: "الرياض",
        track: String(fd.get("track")),
        platform: "تقديم مضاف يدوياً",
        appliedDate: String(fd.get("appliedDate")),
        status: String(fd.get("status")),
        expectedSalary: String(fd.get("salary")).trim() || "—",
        url: String(fd.get("url")).trim(),
        actionNote: "",
        aboutCompany: String(fd.get("notes")).trim() || "سجّلي هنا نبذة عن الجهة وأهم منتجاتها قبل المقابلة.",
        expectedQuestions: [
          {
            q: "عرفيني عن نفسك وسبب تركك لآخر عمل؟",
            a: "انتهاء المشروع — مع ربط خبرتك في أمانة منطقة الرياض، وتجربة العميل CX، والوصولية WCAG."
          }
        ],
        questionsToAsk: ["ما أهم أولويات الفريق في أول 90 يوم؟"],
        boostSkills: ["مراجعة خدمات الجهة ومنتجاتها الرقمية"],
        notes: String(fd.get("notes")).trim()
      };
      state.unshift(newJob);
      saveState();
      updateStats();
      renderJobs();
      e.target.reset();
      closeModal("addJobModal");
      showToast(`تمت إضافة «${newJob.title}» إلى سجل المتابعة`);
    });

    document.getElementById("exportDataBtn").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `maymunah-jobs-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("تم تنزيل نسخة احتياطية من بيانات التقديمات");
    });

    document.getElementById("resetDataBtn").addEventListener("click", () => {
      if (!window.confirm("هل تريدين استعادة القائمة الافتراضية؟ (سيتم مسح التعديلات المحلية فقط)")) return;
      window.localStorage.removeItem(STORAGE_KEY);
      state = loadState();
      updateStats();
      renderJobs();
      showToast("تمت استعادة البيانات الافتراضية");
    });
  }

  updateTodayHeader();
  updateStats();
  renderJobs();
  renderUniversalPrep();
  renderBankPrep();
  renderRoadmap();
  renderWatchlist();
  bindEvents();
})();
