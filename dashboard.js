const SUPABASE_URL = "https://igfbzkuvfeqjrmnyocoe.supabase.co";
const SUPABASE_KEY = "sb_publishable_DVsAAvZ5DQsjMJfTfI3WdQ_zWH8d5c5";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let currentUser = null;
let currentSurvey = null;
let userResponses = [];
let walletTransactions = [];

const $ = (id) => document.getElementById(id);

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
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
  if (element) element.classList.add("hidden");
}

function formatMoney(value) {
  return Number(value || 0).toLocaleString("ar-EG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }) + " جنيه";
}

function formatDate(value) {
  if (!value) return "غير محدد";

  return new Date(value).toLocaleDateString("ar-EG");
}

function showSection(sectionId) {
  const sectionIds = [
    "surveysSection",
    "answerSection",
    "profileSection",
    "walletSection",
    "withdrawSection"
  ];

  sectionIds.forEach((id) => {
    const section = $(id);
    if (section) {
      section.classList.toggle("hidden", id !== sectionId);
    }
  });

  document.querySelectorAll(".dashboard-nav button").forEach((button) => {
    const target = button.dataset.target || button.dataset.section;
    button.classList.toggle("active", target === sectionId);
  });
}

function setupNavigation() {
  const buttons = document.querySelectorAll(".dashboard-nav button");

  const fallbackSections = [
    "surveysSection",
    "profileSection",
    "walletSection",
    "withdrawSection"
  ];

  buttons.forEach((button, index) => {
    button.addEventListener("click", () => {
      const sectionId =
        button.dataset.target ||
        button.dataset.section ||
        fallbackSections[index];

      if (sectionId && $(sectionId)) {
        showSection(sectionId);
      }
    });
  });

  showSection("surveysSection");
}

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

    await Promise.all([
      loadProfile(),
      loadResponses(),
      loadWallet()
    ]);

    await loadSurveys();
    setupNavigation();
    setupForms();

    if (loading) loading.classList.add("hidden");

    const welcomeName = $("welcomeName");
    if (welcomeName) {
      welcomeName.textContent =
        currentUser.user_metadata?.full_name || "صديقنا العزيز";
    }

  } catch (error) {
    console.error("Dashboard error:", error);

    if (loading) {
      loading.textContent =
        "حدث خطأ أثناء تحميل الحساب. حدّث الصفحة وحاول مرة أخرى.";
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
    showMessage("profileMessage", "اكتب اسمك أولاً.", "error");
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
    showMessage("profileMessage", "تعذر حفظ البيانات: " + error.message, "error");
    return;
  }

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

  const available = (data || []).filter((survey) => {
    const completed = Number(survey.completed_participants || 0);
    const target = Number(survey.target_participants || 0);

    if (target > 0 && completed >= target) return false;
    if (survey.starts_at && new Date(survey.starts_at) > now) return false;
    if (survey.ends_at && new Date(survey.ends_at) < now) return false;

    return true;
  });

  const answeredIds = new Set(
    userResponses.map((response) => response.survey_id)
  );

  const unanswered = available.filter(
    (survey) => !answeredIds.has(survey.id)
  );

  if (!unanswered.length) {
    list.innerHTML = `
      <div class="empty-state">
        لا توجد استطلاعات متاحة لك حاليًا.<br>
        تابع المنصة باستمرار لمعرفة الاستطلاعات الجديدة.
      </div>`;
    return;
  }

  list.innerHTML = unanswered.map((survey) => `
    <div class="survey-card">
      <h3>${escapeHTML(survey.title)}</h3>
      <p>${escapeHTML(survey.description || "شاركنا رأيك وساهم في تطوير المنتجات والخدمات.")}</p>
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

  list.querySelectorAll("[data-survey-id]").forEach((button) => {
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

  const alreadyAnswered = userResponses.some(
    (response) => response.survey_id === surveyId
  );

  if (alreadyAnswered) {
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

  if (!questions || !questions.length) {
    alert("لا توجد أسئلة في هذا الاستطلاع حتى الآن.");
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
      return options.split(",").map((item) => item.trim()).filter(Boolean);
    }
  }

  return [];
}

function renderQuestions(questions) {
  const container = $("questionsContainer");
  if (!container) return;

  container.innerHTML = questions.map((question, index) => {
    const id = `question_${index}`;
    const title = escapeHTML(question.question_text);
    const required = question.is_required
      ? '<span style="color:#d84c61">*</span>'
      : "";

    let input = "";

    if (question.question_type === "text") {
      input = `
        <textarea
          name="${id}"
          ${question.is_required ? "required" : ""}
          placeholder="اكتب إجابتك هنا"
        ></textarea>`;
    }

    else if (
      question.question_type === "single_choice" ||
      question.question_type === "multiple_choice"
    ) {
      const options = normalizeOptions(question.options);
      const type = question.question_type === "single_choice"
        ? "radio"
        : "checkbox";

      input = options.map((option, optionIndex) => `
        <label>
          <input
            type="${type}"
            name="${id}"
            value="${escapeHTML(option)}"
            ${type === "radio" && question.is_required && optionIndex === 0
              ? "required"
              : ""}
          >
          ${escapeHTML(option)}
        </label>
      `).join("");
    }

    else if (question.question_type === "rating") {
      input = `
        <select name="${id}" ${question.is_required ? "required" : ""}>
          <option value="">اختر التقييم</option>
          ${[1, 2, 3, 4, 5].map((number) => `
            <option value="${number}">${number} من 5</option>
          `).join("")}
        </select>`;
    }

    else if (question.question_type === "yes_no") {
      input = `
        <label><input type="radio" name="${id}" value="نعم" required> نعم</label>
        <label><input type="radio" name="${id}" value="لا" required> لا</label>`;
    }

    return `
      <div class="question-item" data-question-id="${escapeHTML(question.id)}"
           data-question-type="${escapeHTML(question.question_type)}"
           data-required="${question.is_required ? "true" : "false"}">
        <h3>${index + 1}. ${title} ${required}</h3>
        ${input}
      </div>
    `;
  }).join("");
}

async function submitSurvey(event) {
  event.preventDefault();
  hideMessage("answerMessage");

  if (!currentSurvey) return;

  const questions = $("questionsContainer")?.querySelectorAll(".question-item");
  const answers = {};

  for (const question of questions || []) {
    const questionId = question.dataset.questionId;
    const type = question.dataset.questionType;
    const required = question.dataset.required === "true";
    const inputs = question.querySelectorAll(`[name="question_${Array.from(questions).indexOf(question)}"]`);

    let value = null;

    if (type === "multiple_choice") {
      value = Array.from(inputs)
        .filter((input) => input.checked)
        .map((input) => input.value);
    } else if (type === "single_choice" || type === "yes_no") {
      value = question.querySelector("input:checked")?.value || null;
    } else {
      value = inputs[0]?.value?.trim() || null;
    }

    const empty = value === null || value === "" ||
      (Array.isArray(value) && value.length === 0);

    if (required && empty) {
      showMessage("answerMessage", "من فضلك أجب عن كل الأسئلة المطلوبة.", "error");
      question.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    answers[questionId] = value;
  }

  const { error } = await db
    .from("survey_responses")
    .insert({
      survey_id: currentSurvey.id,
      user_id: currentUser.id,
      answers,
      status: "pending"
    });

  if (error) {
    if (error.code === "23505") {
      showMessage("answerMessage", "سبق لك إرسال إجابة لهذا الاستطلاع.", "error");
    } else {
      showMessage("answerMessage", "تعذر إرسال الإجابات: " + error.message, "error");
    }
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

/* سجل المشاركات */

async function loadResponses() {
  const { data, error } = await db
    .from("survey_responses")
    .select("id, survey_id, status, submitted_at")
    .eq("user_id", currentUser.id);

  if (error) throw error;

  userResponses = data || [];

  const count = $("responsesCount");
  if (count) count.textContent = userResponses.length;

  const rewards = userResponses.filter(
    (response) => response.status === "approved"
  ).length;

  const rewardsCount = $("rewardsCount");
  if (rewardsCount) rewardsCount.textContent = rewards;
}

/* المحفظة */

async function loadWallet() {
  const { data, error } = await db
    .from("wallet_transactions")
    .select("id, amount, transaction_type, description, created_at")
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: false });

  if (error) throw error;

  walletTransactions = data || [];

  const balance = walletTransactions.reduce(
    (total, transaction) => total + Number(transaction.amount || 0),
    0
  );

  if ($("walletBalance")) {
    $("walletBalance").textContent = formatMoney(balance);
  }

  if ($("walletPageBalance")) {
    $("walletPageBalance").textContent = formatMoney(balance);
  }

  const list = $("transactionsList") || $("transactionsList");

  if (list) {
    if (!walletTransactions.length) {
      list.innerHTML = '<div class="empty-state">لا توجد معاملات في محفظتك حتى الآن.</div>';
    } else {
      list.innerHTML = walletTransactions.map((transaction) => {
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
          </div>
        `;
      }).join("");
    }
  }

  const rewardsCount = $("rewardsCount");
  if (rewardsCount) {
    rewardsCount.textContent = walletTransactions.filter(
      (transaction) =>
        transaction.transaction_type === "survey_reward" ||
        transaction.transaction_type === "referral_reward"
    ).length;
  }
}

/* طلبات السحب */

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
    return;
  }

  if (!data || !data.length) {
    list.innerHTML = '<div class="empty-state">لا توجد طلبات سحب حتى الآن.</div>';
    return;
  }

  const statuses = {
    pending: "قيد المراجعة",
    approved: "تمت الموافقة",
    rejected: "مرفوض",
    paid: "تم الدفع"
  };

  list.innerHTML = data.map((item) => `
    <div class="withdrawal-item">
      <div>
        <strong>${formatMoney(item.amount)}</strong>
        <small>${formatDate(item.created_at)}</small>
      </div>
      <span>${statuses[item.status] || escapeHTML(item.status)}</span>
    </div>
  `).join("");
}

/*
  السحب غير مفعل حتى يتم تجهيز إجراء آمن
  يحجز الرصيد ويمنع تكرار طلبات السحب.
*/

async function requestWithdrawal(event) {
  event.preventDefault();

  showMessage(
    "withdrawMessage",
    "طلبات السحب قيد التجهيز، ولن نطلب منك أي رسوم أو إحالات لسحب أرباحك.",
    "error"
  );
}

/* ربط النماذج */

function setupForms() {
  if ($("profileForm")) {
    $("profileForm").addEventListener("submit", saveProfile);
  }

  if ($("answerSurveyForm")) {
    $("answerSurveyForm").addEventListener("submit", submitSurvey);
  }

  if ($("withdrawForm")) {
    $("withdrawForm").addEventListener("submit", requestWithdrawal);
  }

  if ($("refreshSurveys")) {
    $("refreshSurveys").addEventListener("click", loadSurveys);
  }

  if ($("logoutButton")) {
    $("logoutButton").addEventListener("click", logout);
  }

  if ($("logoutBtn")) {
    $("logoutBtn").addEventListener("click", logout);
  }

  loadWithdrawals();
}

async function logout() {
  await db.auth.signOut();
  window.location.href = "index.html";
}

document.addEventListener("DOMContentLoaded", initializeDashboard);
