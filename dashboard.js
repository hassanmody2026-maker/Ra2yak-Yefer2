"use strict";

const SUPABASE_URL = "https://igfbzkuvfeqjrmnyocoe.supabase.co";
const SUPABASE_KEY = "sb_publishable_DVsAAvZ5DQsjMJfTfI3WdQ_zWH8d5c5";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let currentUser = null;
let currentSurvey = null;
let userResponses = [];
let walletTransactions = [];
let availableBalance = 0;
let currentSupportTicket = null;
let supportTickets = [];

const $ = id => document.getElementById(id);

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function formatMoney(value) {
  return Number(value || 0).toLocaleString("ar-EG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }) + " جنيه";
}

function formatDate(value) {
  if (!value) return "غير محدد";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "غير محدد"
    : date.toLocaleString("ar-EG");
}

function showMessage(id, message, type = "success") {
  const element = $(id);
  if (!element) return;

  element.textContent = message;
  element.className = `message ${type}`;
  element.classList.remove("hidden");
}

function hideMessage(id) {
  const element = $(id);
  if (element) {
    element.textContent = "";
    element.classList.add("hidden");
  }
}

/* التنقل */

function showSection(sectionId) {
  document.querySelectorAll(".content-section").forEach(section => {
    section.classList.toggle("active", section.id === sectionId);
  });

  document.querySelectorAll(".dashboard-nav button").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.section === sectionId ||
      button.dataset.target === sectionId
    );
  });

  if (sectionId === "supportSection" && currentUser) {
    loadSupportTickets();
  }
}

function setupNavigation() {
  document.querySelectorAll(".dashboard-nav button").forEach(button => {
    button.addEventListener("click", () => {
      const target = button.dataset.section || button.dataset.target;
      if (target && $(target)) showSection(target);
    });
  });

  $("backToSurveys")?.addEventListener("click", () => {
    showSection("surveysSection");
  });

  showSection("surveysSection");
}

/* التشغيل */

async function initializeDashboard() {
  const loading = $("loadingScreen");

  try {
    const { data, error } = await db.auth.getSession();
    if (error) throw error;

    currentUser = data.session?.user;

    if (!currentUser) {
      window.location.href = "index.html";
      return;
    }

    await loadProfile();

    await Promise.all([
      loadResponses(),
      loadWallet(),
      loadWithdrawals()
    ]);

    await loadSurveys();

    setupNavigation();
    setupForms();

    const app = $("dashboardApp");
    if (app) app.hidden = false;

    if (loading) loading.classList.add("hidden");

    if ($("userName")) {
      $("userName").textContent =
        currentUser.user_metadata?.full_name || "مستخدمنا العزيز";
    }

  } catch (error) {
    console.error("Dashboard error:", error);

    if (loading) {
      loading.textContent =
        "حدث خطأ أثناء تحميل الحساب: " + (error.message || "");
    }
  }
}

/* الملف الشخصي */

async function loadProfile() {
  const { data, error } = await db
    .from("profiles")
    .select("full_name, phone, governorate, gender, birth_year")
    .eq("id", currentUser.id)
    .maybeSingle();

  if (error) throw error;
  if (!data) return;

  if ($("profileName")) $("profileName").value = data.full_name || "";
  if ($("profilePhone")) $("profilePhone").value = data.phone || "";

  if ($("profileGovernorate")) {
    $("profileGovernorate").value = data.governorate || "";
  }

  if ($("profileGender")) $("profileGender").value = data.gender || "";

  if ($("profileBirthYear")) {
    $("profileBirthYear").value = data.birth_year || "";
  }

  if ($("userName") && data.full_name) {
    $("userName").textContent = data.full_name;
  }
}

async function saveProfile(event) {
  event.preventDefault();
  hideMessage("profileMessage");

  const full_name = $("profileName")?.value.trim() || "";
  const phone = $("profilePhone")?.value.trim() || "";
  const governorate = $("profileGovernorate")?.value || "";
  const gender = $("profileGender")?.value || "";

  const birth_year = $("profileBirthYear")?.value
    ? Number($("profileBirthYear").value)
    : null;

  if (!full_name) {
    showMessage("profileMessage", "اكتب اسمك بالكامل.", "error");
    return;
  }

  const { error } = await db
    .from("profiles")
    .update({
      full_name,
      phone,
      governorate,
      gender,
      birth_year
    })
    .eq("id", currentUser.id);

  if (error) {
    showMessage("profileMessage", error.message, "error");
    return;
  }

  if ($("userName")) $("userName").textContent = full_name;

  showMessage("profileMessage", "تم حفظ بياناتك بنجاح.");
}

/* الاستطلاعات */

async function loadSurveys() {
  const list = $("surveysList");
  if (!list) return;

  list.innerHTML = '<div class="empty-state">جاري تحميل الاستطلاعات...</div>';

  const { data, error } = await db
    .from("surveys")
    .select("id, title, description, reward, target_participants, completed_participants, starts_at, ends_at")
    .eq("status", "published")
    .order("created_at", { ascending: false });

  if (error) {
    list.innerHTML = '<div class="empty-state">تعذر تحميل الاستطلاعات.</div>';
    console.error(error);
    return;
  }

  const now = new Date();

  const available = (data || []).filter(survey => {
    if (
      Number(survey.target_participants) > 0 &&
      Number(survey.completed_participants) >= Number(survey.target_participants)
    ) return false;

    if (survey.starts_at && new Date(survey.starts_at) > now) return false;
    if (survey.ends_at && new Date(survey.ends_at) < now) return false;

    return true;
  });

  const answered = new Set(
    userResponses.map(response => response.survey_id)
  );

  const unanswered = available.filter(
    survey => !answered.has(survey.id)
  );

  if (!unanswered.length) {
    list.innerHTML = `
      <div class="empty-state">
        لا توجد استطلاعات متاحة لك حاليًا.
        تابع المنصة لمعرفة الاستطلاعات الجديدة.
      </div>`;
    return;
  }

  list.innerHTML = unanswered.map(survey => `
    <div class="survey-card">
      <h3>${escapeHTML(survey.title)}</h3>
      <p>${escapeHTML(survey.description || "شاركنا رأيك وساهم في تطوير الخدمات.")}</p>
      <p><strong>المكافأة:</strong> ${formatMoney(survey.reward)}</p>
      <p><strong>المشاركون:</strong>
        ${Number(survey.completed_participants || 0)}
        من ${Number(survey.target_participants || 0) || "غير محدد"}
      </p>
      <button type="button" data-survey-id="${escapeHTML(survey.id)}">
        ابدأ الاستطلاع
      </button>
    </div>
  `).join("");

  list.querySelectorAll("[data-survey-id]").forEach(button => {
    button.addEventListener("click", () => {
      openSurvey(button.dataset.surveyId);
    });
  });
}
async function openSurvey(surveyId) {
  const { data: survey, error } = await db
    .from("surveys")
    .select("id, title, description, reward")
    .eq("id", surveyId)
    .eq("status", "published")
    .single();

  if (error || !survey) {
    alert("هذا الاستطلاع غير متاح حاليًا.");
    return;
  }

  if (userResponses.some(response => response.survey_id === surveyId)) {
    alert("سبق لك المشاركة في هذا الاستطلاع.");
    return;
  }

  const { data: questions, error: questionsError } = await db
    .from("survey_questions")
    .select("id, question_text, question_type, options, is_required, question_order")
    .eq("survey_id", surveyId)
    .order("question_order", { ascending: true });

  if (questionsError) {
    alert("تعذر تحميل أسئلة الاستطلاع.");
    return;
  }

  if (!questions?.length) {
    alert("لا توجد أسئلة في هذا الاستطلاع.");
    return;
  }

  currentSurvey = survey;

  $("answerSurveyTitle").textContent = survey.title;
  $("answerSurveyDescription").textContent = survey.description || "";
  $("answerSurveyReward").textContent = formatMoney(survey.reward);

  renderQuestions(questions);
  hideMessage("answerMessage");
  showSection("answerSection");
}

function normalizeOptions(options) {
  if (Array.isArray(options)) return options;

  if (typeof options === "string") {
    try {
      const parsed = JSON.parse(options);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return options.split(",").map(item => item.trim()).filter(Boolean);
    }
  }

  return [];
}

function renderQuestions(questions) {
  const container = $("questionsContainer");
  if (!container) return;

  container.innerHTML = questions.map((question, index) => {
    const name = `question_${index}`;
    const title = escapeHTML(question.question_text);
    const required = question.is_required
      ? '<span style="color:#d84c61">*</span>'
      : "";

    let input = "";

    if (question.question_type === "text") {
      input = `
        <textarea name="${name}"
          ${question.is_required ? "required" : ""}
          placeholder="اكتب إجابتك هنا"></textarea>`;
    } else if (
      question.question_type === "single_choice" ||
      question.question_type === "multiple_choice"
    ) {
      const options = normalizeOptions(question.options);
      const type = question.question_type === "single_choice"
        ? "radio"
        : "checkbox";

      input = options.map(option => `
        <label>
          <input type="${type}" name="${name}"
            value="${escapeHTML(option)}">
          ${escapeHTML(option)}
        </label>
      `).join("");
    } else if (question.question_type === "rating") {
      input = `
        <select name="${name}" ${question.is_required ? "required" : ""}>
          <option value="">اختر التقييم</option>
          ${[1, 2, 3, 4, 5].map(number =>
            `<option value="${number}">${number} من 5</option>`
          ).join("")}
        </select>`;
    } else if (question.question_type === "yes_no") {
      input = `
        <label><input type="radio" name="${name}" value="نعم"> نعم</label>
        <label><input type="radio" name="${name}" value="لا"> لا</label>`;
    }

    return `
      <div class="question-item"
        data-question-id="${escapeHTML(question.id)}"
        data-question-type="${escapeHTML(question.question_type)}"
        data-question-name="${name}"
        data-required="${question.is_required ? "true" : "false"}">
        <h3>${index + 1}. ${title} ${required}</h3>
        ${input}
      </div>`;
  }).join("");
}

async function submitSurvey(event) {
  event.preventDefault();
  hideMessage("answerMessage");

  if (!currentSurvey) return;

  const questions = Array.from(
    $("questionsContainer").querySelectorAll(".question-item")
  );

  const answers = {};

  for (const question of questions) {
    const questionId = question.dataset.questionId;
    const type = question.dataset.questionType;
    const name = question.dataset.questionName;
    const required = question.dataset.required === "true";
    const inputs = question.querySelectorAll(`[name="${name}"]`);

    let value = null;

    if (type === "multiple_choice") {
      value = Array.from(inputs)
        .filter(input => input.checked)
        .map(input => input.value);
    } else if (type === "single_choice" || type === "yes_no") {
      value = question.querySelector("input:checked")?.value || null;
    } else {
      value = inputs[0]?.value?.trim() || null;
    }

    const empty = value === null || value === "" ||
      (Array.isArray(value) && value.length === 0);

    if (required && empty) {
      showMessage("answerMessage", "أجب عن كل الأسئلة المطلوبة.", "error");
      question.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    answers[questionId] = value;
  }

  const { error } = await db.from("survey_responses").insert({
    survey_id: currentSurvey.id,
    user_id: currentUser.id,
    answers,
    status: "pending"
  });

  if (error) {
    showMessage(
      "answerMessage",
      error.code === "23505"
        ? "سبق لك إرسال إجابة لهذا الاستطلاع."
        : "تعذر إرسال الإجابات: " + error.message,
      "error"
    );
    return;
  }

  showMessage(
    "answerMessage",
    "تم إرسال إجاباتك بنجاح. ستتم مراجعتها قبل إضافة المكافأة."
  );

  await loadResponses();
  await loadWallet();
  await loadSurveys();

  setTimeout(() => showSection("surveysSection"), 1800);
}

/* المشاركات */

async function loadResponses() {
  const { data, error } = await db
    .from("survey_responses")
    .select("id, survey_id, status, submitted_at")
    .eq("user_id", currentUser.id);

  if (error) throw error;

  userResponses = data || [];

  if ($("responsesCount")) {
    $("responsesCount").textContent = userResponses.length;
  }
}

/* المحفظة والرصيد المتاح */

async function loadWallet() {
  const { data, error } = await db
    .from("wallet_transactions")
    .select("id, amount, transaction_type, description, created_at")
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: false });

  if (error) throw error;

  walletTransactions = data || [];

  const ledgerBalance = walletTransactions.reduce(
    (total, transaction) => total + Number(transaction.amount || 0),
    0
  );

  const { data: withdrawals, error: withdrawalError } = await db
    .from("withdrawal_requests")
    .select("amount, status")
    .eq("user_id", currentUser.id)
    .in("status", ["pending", "approved"]);

  if (withdrawalError) throw withdrawalError;

  const reserved = (withdrawals || []).reduce(
    (total, item) => total + Number(item.amount || 0),
    0
  );

  availableBalance = Math.max(0, ledgerBalance - reserved);

  if ($("walletBalance")) {
    $("walletBalance").textContent = formatMoney(availableBalance);
  }

  if ($("walletPageBalance")) {
    $("walletPageBalance").textContent = formatMoney(availableBalance);
  }

  const list = $("transactionsList");

  if (list) {
    if (!walletTransactions.length) {
      list.innerHTML = '<div class="empty-state">لا توجد معاملات في محفظتك حتى الآن.</div>';
    } else {
      list.innerHTML = walletTransactions.map(transaction => {
        const amount = Number(transaction.amount || 0);
        const positive = amount >= 0;

        return `
          <div class="transaction-item">
            <div>
              <strong>${escapeHTML(transaction.description || transaction.transaction_type)}</strong>
              <small>${formatDate(transaction.created_at)}</small>
            </div>
            <span class="${positive ? "amount-positive" : "amount-negative"}">
              ${positive ? "+" : ""}${formatMoney(amount)}
            </span>
          </div>`;
      }).join("");
    }
  }

  if ($("rewardsCount")) {
    $("rewardsCount").textContent = walletTransactions.filter(
      transaction =>
        transaction.transaction_type === "survey_reward" ||
        transaction.transaction_type === "referral_reward"
    ).length;
  }
}
/* السحب */

async function loadWithdrawals() {
  const list = $("withdrawalsList");
  if (!list) return;

  const { data, error } = await db
    .from("withdrawal_requests")
    .select("id, amount, payment_method, status, created_at")
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: false });

  if (error) {
    list.innerHTML = '<div class="empty-state">تعذر تحميل طلبات السحب.</div>';
    console.error(error);
    return;
  }

  if (!data?.length) {
    list.innerHTML = '<div class="empty-state">لا توجد طلبات سحب حتى الآن.</div>';
    return;
  }

  const statuses = {
    pending: "قيد المراجعة",
    approved: "تمت الموافقة المبدئية",
    rejected: "مرفوض",
    paid: "تم الدفع"
  };

  list.innerHTML = data.map(item => `
    <div class="withdrawal-item">
      <div>
        <strong>${formatMoney(item.amount)}</strong>
        <small>${formatDate(item.created_at)}</small>
      </div>
      <span>${statuses[item.status] || escapeHTML(item.status)}</span>
    </div>
  `).join("");
}

async function requestWithdrawal(event) {
  event.preventDefault();
  hideMessage("withdrawMessage");

  const amount = Number($("withdrawAmount")?.value);
  const method = $("withdrawMethod")?.value;
  const walletNumber = $("withdrawNumber")?.value.trim();

  if (!Number.isFinite(amount) || amount <= 0) {
    showMessage("withdrawMessage", "أدخل مبلغًا صحيحًا.", "error");
    return;
  }

  if (!["vodafone_cash", "etisalat_cash"].includes(method)) {
    showMessage("withdrawMessage", "اختر وسيلة السحب.", "error");
    return;
  }

  if (!/^01[0125][0-9]{8}$/.test(walletNumber)) {
    showMessage("withdrawMessage", "رقم المحفظة يجب أن يكون رقمًا مصريًا صحيحًا من 11 رقمًا.", "error");
    return;
  }

  if (amount > availableBalance) {
    showMessage(
      "withdrawMessage",
      "المبلغ أكبر من رصيدك المتاح: " + formatMoney(availableBalance),
      "error"
    );
    return;
  }

  const button = $("withdrawForm")?.querySelector('button[type="submit"]');

  if (button) {
    button.disabled = true;
    button.textContent = "جارٍ إرسال الطلب...";
  }

  try {
    const { data, error } = await db.rpc("request_withdrawal", {
      p_amount: amount,
      p_payment_method: method,
      p_wallet_number: walletNumber
    });

    if (error) throw error;

    if (!data || data.success !== true) {
      throw new Error(data?.message || "لم يتم إنشاء طلب السحب.");
    }

    $("withdrawForm").reset();

    showMessage(
      "withdrawMessage",
      data.message || "تم إرسال طلب السحب بنجاح، وهو الآن قيد المراجعة."
    );

    await Promise.all([loadWithdrawals(), loadWallet()]);

  } catch (error) {
    console.error("Withdrawal request error:", error);
    showMessage("withdrawMessage", error.message || "تعذر إرسال طلب السحب.", "error");

  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "إرسال طلب السحب";
    }
  }
}

/* الدعم الفني */

const supportStatusLabels = {
  new: "جديدة",
  in_progress: "جاري العمل عليها",
  answered: "تم الرد",
  closed: "مغلقة"
};

const supportCategoryLabels = {
  withdrawal: "مشكلة في السحب",
  wallet: "الرصيد والمحفظة",
  survey: "الاستطلاعات والمشاركات",
  account: "الحساب وتسجيل الدخول",
  technical: "مشكلة تقنية",
  other: "استفسار أو شكوى أخرى"
};

async function loadSupportTickets() {
  const list = $("supportTicketsList");
  if (!list) return;

  list.innerHTML = '<div class="empty-state">جارٍ تحميل تذاكر الدعم...</div>';

  const { data, error } = await db
    .from("support_tickets")
    .select("id, category, subject, status, created_at, updated_at")
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Support tickets error:", error);
    list.innerHTML = '<div class="empty-state">تعذر تحميل تذاكر الدعم.</div>';
    return;
  }

  supportTickets = data || [];

  if (!supportTickets.length) {
    list.innerHTML = '<div class="empty-state">لا توجد تذاكر دعم حتى الآن. يمكنك إرسال تذكرة جديدة من النموذج أعلاه.</div>';
    return;
  }

  list.innerHTML = supportTickets.map(ticket => `
    <div class="transaction-item support-ticket-item">
      <div>
        <strong>${escapeHTML(ticket.subject)}</strong>
        <small>
          ${escapeHTML(supportCategoryLabels[ticket.category] || ticket.category)}
          — ${formatDate(ticket.created_at)}
        </small>
        <small>الحالة: ${escapeHTML(supportStatusLabels[ticket.status] || ticket.status)}</small>
      </div>
      <button type="button" class="small-btn"
        data-open-ticket="${escapeHTML(ticket.id)}">
        فتح المحادثة
      </button>
    </div>
  `).join("");

  list.querySelectorAll("[data-open-ticket]").forEach(button => {
    button.addEventListener("click", () => {
      openSupportConversation(button.dataset.openTicket);
    });
  });
}

async function createSupportTicket(event) {
  event.preventDefault();
  hideMessage("supportTicketMessage");

  const category = $("supportCategory")?.value;
  const subject = $("supportSubject")?.value.trim();
  const message = $("supportFirstMessage")?.value.trim();

  if (!category || !subject || !message) {
    showMessage("supportTicketMessage", "أكمل جميع البيانات المطلوبة.", "error");
    return;
  }

  const button = $("createSupportTicketBtn");
  if (button) {
    button.disabled = true;
    button.textContent = "جارٍ إرسال التذكرة...";
  }

  try {
    const { data: ticket, error: ticketError } = await db
      .from("support_tickets")
      .insert({
        user_id: currentUser.id,
        category,
        subject,
        status: "new"
      })
      .select("id")
      .single();

    if (ticketError) throw ticketError;

    const { error: messageError } = await db
      .from("support_messages")
      .insert({
        ticket_id: ticket.id,
        sender_id: currentUser.id,
        message
      });

    if (messageError) {
      console.error("Support message error:", messageError);
      showMessage(
        "supportTicketMessage",
        "تم إنشاء التذكرة، لكن تعذر إرسال الرسالة الأولى. افتح التذكرة وحاول الرد.",
        "error"
      );
      await loadSupportTickets();
      return;
    }

    $("supportTicketForm").reset();

    showMessage(
      "supportTicketMessage",
      "تم إرسال شكواك بنجاح. يمكنك متابعة رد فريق الدعم من قائمة التذاكر."
    );

    await loadSupportTickets();

  } catch (error) {
    console.error("Create support ticket error:", error);
    showMessage(
      "supportTicketMessage",
      "تعذر إرسال التذكرة: " + (error.message || ""),
      "error"
    );

  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "إرسال إلى الدعم الفني";
    }
  }
}

async function openSupportConversation(ticketId) {
  const ticket = supportTickets.find(item => item.id === ticketId);
  if (!ticket) return;

  currentSupportTicket = ticket;

  $("supportConversation").hidden = false;
  $("supportConversationTitle").textContent = ticket.subject;
  $("supportConversationStatus").textContent =
    "الحالة: " + (supportStatusLabels[ticket.status] || ticket.status);

  hideMessage("supportReplyMessage");

  const replyForm = $("supportReplyForm");
  const replyInput = $("supportReplyText");
  const replyButton = replyForm?.querySelector('button[type="submit"]');

  const isClosed = ticket.status === "closed";

  if (replyInput) {
    replyInput.disabled = isClosed;
    replyInput.placeholder = isClosed
      ? "هذه التذكرة مغلقة."
      : "اكتب رسالتك هنا...";
  }

  if (replyButton) {
    replyButton.disabled = isClosed;
  }

  await loadSupportMessages(ticketId);

  $("supportConversation").scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

async function loadSupportMessages(ticketId) {
  const list = $("supportMessagesList");
  if (!list) return;

  list.innerHTML = '<div class="empty-state">جارٍ تحميل المحادثة...</div>';

  const { data, error } = await db
    .from("support_messages")
    .select("id, sender_id, message, created_at")
    .eq("ticket_id", ticketId)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Support messages error:", error);
    list.innerHTML = '<div class="empty-state">تعذر تحميل الرسائل.</div>';
    return;
  }

  if (!data?.length) {
    list.innerHTML = '<div class="empty-state">لا توجد رسائل في هذه المحادثة.</div>';
    return;
  }

  list.innerHTML = data.map(item => {
    const isUser = item.sender_id === currentUser.id;

    return `
      <div class="transaction-item">
        <div>
          <strong>${isUser ? "أنت" : "فريق الدعم"}</strong>
          <p>${escapeHTML(item.message).replace(/\n/g, "<br>")}</p>
          <small>${formatDate(item.created_at)}</small>
        </div>
      </div>
    `;
  }).join("");
}

async function sendSupportReply(event) {
  event.preventDefault();
  hideMessage("supportReplyMessage");

  if (!currentSupportTicket) return;

  if (currentSupportTicket.status === "closed") {
    showMessage("supportReplyMessage", "هذه التذكرة مغلقة.", "error");
    return;
  }

  const message = $("supportReplyText")?.value.trim();

  if (!message) {
    showMessage("supportReplyMessage", "اكتب رسالتك أولاً.", "error");
    return;
  }

  const button = $("supportReplyForm")?.querySelector('button[type="submit"]');

  if (button) {
    button.disabled = true;
    button.textContent = "جارٍ الإرسال...";
  }

  try {
    const { error } = await db
      .from("support_messages")
      .insert({
        ticket_id: currentSupportTicket.id,
        sender_id: currentUser.id,
        message
      });

    if (error) throw error;

    $("supportReplyText").value = "";

    showMessage("supportReplyMessage", "تم إرسال ردك بنجاح.");

    await loadSupportMessages(currentSupportTicket.id);

  } catch (error) {
    console.error("Support reply error:", error);
    showMessage(
      "supportReplyMessage",
      "تعذر إرسال الرد: " + (error.message || ""),
      "error"
    );

  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "إرسال الرد";
    }
  }
}

/* ربط النماذج والأزرار */

function setupForms() {
  $("profileForm")?.addEventListener("submit", saveProfile);
  $("surveyAnswerForm")?.addEventListener("submit", submitSurvey);
  $("withdrawForm")?.addEventListener("submit", requestWithdrawal);

  $("supportTicketForm")?.addEventListener("submit", createSupportTicket);
  $("supportReplyForm")?.addEventListener("submit", sendSupportReply);

  $("closeSupportConversation")?.addEventListener("click", () => {
    $("supportConversation").hidden = true;
    currentSupportTicket = null;
  });

  $("refreshSurveys")?.addEventListener("click", loadSurveys);

  $("logoutBtn")?.addEventListener("click", logout);
}

async function logout() {
  const { error } = await db.auth.signOut();

  if (error) {
    alert("تعذر تسجيل الخروج: " + error.message);
    return;
  }

  window.location.href = "index.html";
}

document.addEventListener("DOMContentLoaded", initializeDashboard);
