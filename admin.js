"use strict";

(() => {
  const SUPABASE_URL = "https://igfbzkuvfeqjrmnyocoe.supabase.co";
  const SUPABASE_KEY = "sb_publishable_DVsAAvZ5DQsjMJfTfI3WdQ_zWH8d5c5";

  let db = null;
  let currentUser = null;

  const $ = id => document.getElementById(id);

  const sections = {
    companies: "companiesSection",
    surveys: "surveysSection",
    responses: "responsesSection",
    payments: "paymentsSection",
    withdrawals: "withdrawalsSection",
    wallet: "walletSection",
    users: "usersSection",
    referrals: "referralsSection"
  };

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function money(value) {
    return Number(value || 0).toLocaleString("ar-EG", {
      maximumFractionDigits: 2
    }) + " ج.م";
  }

  function date(value) {
    if (!value) return "—";

    const parsed = new Date(value);

    if (Number.isNaN(parsed.getTime())) return "—";

    return parsed.toLocaleString("ar-EG");
  }

  function statusLabel(value) {
    const labels = {
      pending: "قيد المراجعة",
      approved: "مقبول",
      rejected: "مرفوض",
      published: "منشور",
      draft: "مسودة",
      paused: "متوقف",
      completed: "مكتمل",
      cancelled: "ملغي",
      confirmed: "تم تأكيد التحصيل",
      funded: "ممول",
      paid: "تم الدفع",
      qualified: "مؤهل",
      rewarded: "تمت المكافأة",
      verified: "موثقة"
    };

    return labels[value] || value || "—";
  }

  function showMessage(id, text, type = "info") {
    const element = $(id);
    if (!element) return;

    element.textContent = text;
    element.className = "message show " + type;

    clearTimeout(element._timer);

    element._timer = setTimeout(() => {
      element.className = "message";
    }, 7000);
  }

  function showError(error) {
    console.error(error);

    const text = error?.message || "حدث خطأ غير متوقع.";

    if (text.includes("غير مصرح")) {
      return "هذا الحساب غير مصرح له بتنفيذ العملية.";
    }

    if (text.includes("row-level security")) {
      return "صلاحيات قاعدة البيانات منعت العملية. راجع سياسات Supabase.";
    }

    if (text.includes("Invalid login credentials")) {
      return "البريد الإلكتروني أو كلمة المرور غير صحيحة.";
    }

    return text;
  }

  function setLoading(containerId, text = "جارٍ تحميل البيانات...") {
    const container = $(containerId);
    if (container) {
      container.innerHTML =
        `<div class="loading">${escapeHTML(text)}</div>`;
    }
  }

  function setEmpty(containerId, text = "لا توجد بيانات لعرضها.") {
    const container = $(containerId);
    if (container) {
      container.innerHTML =
        `<div class="empty-state">${escapeHTML(text)}</div>`;
    }
  }

  function card(title, details, actions = "") {
    return `
      <article class="data-card">
        <h3>${escapeHTML(title)}</h3>
        ${details}
        ${actions ? `<div class="card-actions">${actions}</div>` : ""}
      </article>
    `;
  }

  function actionButton(label, action, id, style = "") {
    return `
      <button
        type="button"
        class="action-button ${style}"
        data-action="${escapeHTML(action)}"
        data-id="${escapeHTML(id)}">
        ${escapeHTML(label)}
      </button>
    `;
  }

  function badge(status) {
    return `
      <span class="status ${escapeHTML(status)}">
        ${escapeHTML(statusLabel(status))}
      </span>
    `;
  }

  async function initialize() {
    if (!window.supabase) {
      showMessage(
        "loginMessage",
        "تعذر تحميل Supabase. أعد تحميل الصفحة.",
        "error"
      );
      return;
    }

    db = window.supabase.createClient(
      SUPABASE_URL,
      SUPABASE_KEY
    );

    bindEvents();

    $("currentYear").textContent = new Date().getFullYear();

    const { data, error } = await db.auth.getSession();

    if (error) {
      showMessage("loginMessage", error.message, "error");
      return;
    }

    if (data.session) {
      await checkAdmin(data.session.user);
    }

    db.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        currentUser = null;
        showLogin();
      }

      if (event === "SIGNED_IN" && session) {
        setTimeout(() => checkAdmin(session.user), 0);
      }
    });
  }

  function bindEvents() {
    $("loginForm").addEventListener("submit", login);

    $("logoutButton").addEventListener("click", logout);

    $("adminTabs").addEventListener("click", event => {
      const button = event.target.closest("[data-section]");
      if (!button) return;

      openSection(button.dataset.section);

    });

    document.querySelectorAll("[data-refresh]").forEach(button => {
      button.addEventListener("click", () => {
        loadSection(button.dataset.refresh);
      });
    });

    document.addEventListener("click", handleAction);
  }

  async function login(event) {
    event.preventDefault();

    const email = $("adminEmail").value.trim().toLowerCase();
    const password = $("adminPassword").value;

    const button = $("loginButton");

    button.disabled = true;
    button.textContent = "جارٍ الدخول...";

    try {
      const { data, error } = await db.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      await checkAdmin(data.user);

    } catch (error) {
      showMessage("loginMessage", showError(error), "error");
    } finally {
      button.disabled = false;
      button.textContent = "دخول المدير";
    }
  }

  async function checkAdmin(user) {
    if (!user) {
      showLogin();
      return;
    }

    try {
      const { data, error } = await db.rpc("is_platform_admin");

      if (error) throw error;

      if (data !== true) {
        await db.auth.signOut();

        showLogin();

        showMessage(
          "loginMessage",
          "هذا الحساب ليس لديه صلاحية إدارة المنصة.",
          "error"
        );

        return;
      }

      currentUser = user;

      $("loginScreen").classList.add("hidden");
      $("adminApp").classList.remove("hidden");

      await loadDashboard();
      await loadSection("companies");

    } catch (error) {
      showLogin();

      showMessage(
        "loginMessage",
        "تعذر التحقق من صلاحيات المدير: " + showError(error),
        "error"
      );
    }
  }

  function showLogin() {
    $("adminApp").classList.add("hidden");
    $("loginScreen").classList.remove("hidden");
  }

  async function logout() {
    const { error } = await db.auth.signOut();

    if (error) {
      showMessage("globalMessage", error.message, "error");
    }
  }

  function openSection(sectionId) {
    document.querySelectorAll(".admin-section").forEach(section => {
      section.classList.toggle("active", section.id === sectionId);
    });

    document.querySelectorAll(".tab").forEach(tab => {
      tab.classList.toggle(
        "active",
        tab.dataset.section === sectionId
      );
    });
  }

  async function loadSection(name) {
    const loaders = {
      companies: loadCompanies,
      surveys: loadSurveys,
      responses: loadResponses,
      payments: loadPayments,
      withdrawals: loadWithdrawals,
      wallet: loadWallet,
      users: loadUsers,
      referrals: loadReferrals
    };

    if (!loaders[name]) return;

    try {
      await loaders[name]();
    } catch (error) {
      console.error(error);

      showMessage(
        "globalMessage",
        "تعذر تحميل البيانات: " + showError(error),
        "error"
      );
    }
  }

  async function countRows(table, filters = []) {
    let query = db
      .from(table)
      .select("*", { count: "exact", head: true });

    filters.forEach(([column, value]) => {
      query = query.eq(column, value);
    });

    const { count, error } = await query;

    if (error) throw error;

    return count || 0;
  }

  async function loadDashboard() {
    try {
      const [
        companies,
        surveys,
        responses,
        withdrawals,
        users,
        earnings
      ] = await Promise.all([
        countRows("companies"),
        countRows("surveys"),
        countRows("survey_responses", [["status", "pending"]]),
        countRows("withdrawal_requests", [["status", "pending"]]),
        countRows("profiles"),
        db.from("platform_earnings").select("amount")
      ]);

      if (earnings.error) throw earnings.error;

      const totalEarnings = (earnings.data || []).reduce(
        (sum, item) => sum + Number(item.amount || 0),
        0
      );

      $("statCompanies").textContent = companies;
      $("statSurveys").textContent = surveys;
      $("statResponses").textContent = responses;
      $("statWithdrawals").textContent = withdrawals;
      $("statUsers").textContent = users;
      $("statEarnings").textContent = money(totalEarnings);

    } catch (error) {
      showMessage(
        "globalMessage",
        "تعذر تحميل الإحصائيات: " + showError(error),
        "error"
      );
    }
  }

  async function loadCompanies() {
    setLoading("companiesList");

    const { data, error } = await db
      .from("companies")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    if (!data?.length) {
      setEmpty("companiesList", "لا توجد شركات مسجلة حتى الآن.");
      return;
    }

    $("companiesList").innerHTML = data.map(company => {
      const action = company.is_verified
        ? actionButton("إلغاء التوثيق", "verifyCompany", company.id, "warning")
        : actionButton("توثيق الشركة", "verifyCompany", company.id, "success");

      return card(
        company.company_name,
        `
          <p>البريد: ${escapeHTML(company.contact_email || "—")}</p>
          <p>الهاتف: ${escapeHTML(company.contact_phone || "—")}</p>
          <p>النشاط: ${escapeHTML(company.business_type || "—")}</p>
          <p>معرف الشركة: ${escapeHTML(company.id)}</p>
          <p>تاريخ التسجيل: ${date(company.created_at)}</p>
          ${badge(company.is_verified ? "verified" : "pending")}
        `,
        action
      );
    }).join("");
  }

  async function loadSurveys() {
    setLoading("surveysList");

    const { data, error } = await db
      .from("surveys")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    if (!data?.length) {
      setEmpty("surveysList");
      return;
    }

    const companyIds = [...new Set(data.map(item => item.company_id))];

    const { data: companies, error: companyError } = await db
      .from("companies")
      .select("id, company_name")
      .in("id", companyIds);

    if (companyError) throw companyError;

    const companyMap = Object.fromEntries(
      (companies || []).map(item => [item.id, item.company_name])
    );

    $("surveysList").innerHTML = data.map(survey => {
      const actions = [];

      if (["pending", "draft", "paused"].includes(survey.status)) {
        actions.push(
          actionButton(
            "تمويل ومراجعة ثم نشر",
            "fundSurvey",
            survey.id,
            "success"
          )
        );
      }

      if (survey.status === "published") {
        actions.push(
          actionButton("إيقاف الاستطلاع", "pauseSurvey", survey.id, "warning")
        );
      }

      if (survey.status === "paused") {
        actions.push(
          actionButton("إلغاء الإيقاف", "resumeSurvey", survey.id, "success")
        );
      }

      return card(
        survey.title,
        `
          <p>الشركة: ${escapeHTML(companyMap[survey.company_id] || "—")}</p>
          <p>المكافأة للفرد: ${money(survey.reward)}</p>
          <p>عدد المشاركين المستهدف: ${survey.target_participants}</p>
          <p>الإجابات المعتمدة: ${survey.completed_participants}</p>
          <p>الوصف: ${escapeHTML(survey.description || "—")}</p>
          <p>تاريخ الإنشاء: ${date(survey.created_at)}</p>
          ${badge(survey.status)}
        `,
        actions.join("")
      );
    }).join("");
  }

  async function fundSurvey(id) {
    const { data: survey, error } = await db
      .from("surveys")
      .select("*")
      .eq("id", id)
      .single();

    if (error) throw error;

    const minimum = Number(survey.reward) *
      Number(survey.target_participants);

    const rewardInput = prompt(
      "أدخل ميزانية المكافآت بالجنيه.\nالحد الأدنى المطلوب: " + minimum,
      String(minimum)
    );

    if (rewardInput === null) return;

    const rewardBudget = Number(rewardInput);

    if (!Number.isFinite(rewardBudget) || rewardBudget < minimum) {
      alert("ميزانية المكافآت أقل من المطلوب أو غير صحيحة.");
      return;
    }

    const feeInput = prompt(
      "أدخل عمولة المنصة بالجنيه:",
      "0"
    );

    if (feeInput === null) return;

    const platformFee = Number(feeInput);

    if (!Number.isFinite(platformFee) || platformFee < 0) {
      alert("قيمة العمولة غير صحيحة.");
      return;
    }

    const paymentMethod = prompt(
      "اكتب طريقة التحصيل الفعلية، مثل تحويل بنكي أو تحويل يدوي:"
    );

    if (!paymentMethod?.trim()) return;

    const reference = prompt(
      "أدخل رقم التحويل أو مرجع إثبات استلام المبلغ:"
    );

    if (!reference?.trim()) return;

    const total = rewardBudget + platformFee;

    if (!confirm(
      "تأكيد أنك استلمت بالفعل مبلغ " + money(total) +
      " من الشركة، وتريد تمويل الاستطلاع ونشره؟"
    )) return;

    const { data, error: rpcError } = await db.rpc(
      "admin_fund_and_publish_survey",
      {
        p_survey_id: id,
        p_payment_method: paymentMethod.trim(),
        p_transaction_reference: reference.trim(),
        p_reward_budget: rewardBudget,
        p_platform_fee: platformFee
      }
    );

    if (rpcError) throw rpcError;

    alert("تم التمويل والنشر بنجاح.");

    await Promise.all([
      loadSurveys(),
      loadDashboard(),
      loadPayments()
    ]);
  }

  async function loadResponses() {
    setLoading("responsesList");

    const { data, error } = await db
      .from("survey_responses")
      .select("*")
      .order("submitted_at", { ascending: false });

    if (error) throw error;

    if (!data?.length) {
      setEmpty("responsesList");
      return;
    }

    const surveyIds = [...new Set(data.map(item => item.survey_id))];
    const userIds = [...new Set(data.map(item => item.user_id))];

    const [surveysResult, usersResult] = await Promise.all([
      db.from("surveys").select("id, title, reward").in("id", surveyIds),
      db.from("profiles").select("id, full_name, phone").in("id", userIds)
    ]);

    if (surveysResult.error) throw surveysResult.error;
    if (usersResult.error) throw usersResult.error;

    const surveys = Object.fromEntries(
      (surveysResult.data || []).map(item => [item.id, item])
    );

    const users = Object.fromEntries(
      (usersResult.data || []).map(item => [item.id, item])
    );

    $("responsesList").innerHTML = data.map(response => {
      const survey = surveys[response.survey_id] || {};
      const user = users[response.user_id] || {};

      const answers = escapeHTML(
        JSON.stringify(response.answers, null, 2)
      );

      const actions = response.status === "pending"
        ? `
          ${actionButton("قبول وصرف المكافأة", "approveResponse", response.id, "success")}
          ${actionButton("رفض الإجابة", "rejectResponse", response.id, "danger")}
        `
        : "";

      return card(
        survey.title || "استطلاع",
        `
          <p>المشارك: ${escapeHTML(user.full_name || "مستخدم")}</p>
          <p>الهاتف: ${escapeHTML(user.phone || "—")}</p>
          <p>المكافأة: ${money(survey.reward)}</p>
          <p>تاريخ الإرسال: ${date(response.submitted_at)}</p>
          <p>الإجابات:</p>
          <pre style="white-space:pre-wrap;overflow-wrap:anywhere;background:#f7f5f9;padding:10px;border-radius:8px;font-size:12px;direction:ltr;text-align:left">${answers}</pre>
          ${badge(response.status)}
        `,
        actions
      );
    }).join("");
  }

  async function reviewResponse(id, decision) {
    const text = decision === "approved"
      ? "قبول الإجابة وصرف المكافأة إلى محفظة المستخدم؟"
      : "رفض الإجابة؟ لن تُصرف مكافأة.";

    if (!confirm(text)) return;

    const { data, error } = await db.rpc(
      "admin_review_survey_response",
      {
        p_response_id: id,
        p_decision: decision
      }
    );

    if (error) throw error;

    alert(
      decision === "approved"
        ? "تم اعتماد الإجابة وإضافة المكافأة: " + money(data.reward)
        : "تم رفض الإجابة."
    );

    await Promise.all([
      loadResponses(),
      loadDashboard(),
      loadWallet()
    ]);
  }

  async function loadPayments() {
    setLoading("paymentsList");

    const [paymentsResult, budgetsResult, earningsResult] =
      await Promise.all([
        db.from("company_payments")
          .select("*")
          .order("created_at", { ascending: false }),
        db.from("survey_budgets")
          .select("*")
          .order("created_at", { ascending: false }),
        db.from("platform_earnings")
          .select("*")
          .order("created_at", { ascending: false })
      ]);

    if (paymentsResult.error) throw paymentsResult.error;
    if (budgetsResult.error) throw budgetsResult.error;
    if (earningsResult.error) throw earningsResult.error;

    const payments = paymentsResult.data || [];
    const budgets = budgetsResult.data || [];
    const earnings = earningsResult.data || [];

    if (!payments.length && !budgets.length && !earnings.length) {
      setEmpty("paymentsList", "لا توجد عمليات تحصيل أو ميزانيات حتى الآن.");
      return;
    }

    const companyIds = [...new Set(payments.map(item => item.company_id))];

    let companyMap = {};

    if (companyIds.length) {
      const result = await db.from("companies")
        .select("id, company_name")
        .in("id", companyIds);

      if (result.error) throw result.error;

      companyMap = Object.fromEntries(
        (result.data || []).map(item => [item.id, item.company_name])
      );
    }

    const paymentCards = payments.map(payment => card(
      "تحصيل " + money(payment.amount),
      `
        <p>الشركة: ${escapeHTML(companyMap[payment.company_id] || "—")}</p>
        <p>طريقة التحصيل: ${escapeHTML(payment.payment_method)}</p>
        <p>مرجع العملية: ${escapeHTML(payment.transaction_reference || "—")}</p>
        <p>تاريخ التحصيل: ${date(payment.confirmed_at || payment.created_at)}</p>
        ${badge(payment.status)}
      `
    ));

    const budgetCards = budgets.map(budget => card(
      "ميزانية استطلاع",
      `
        <p>معرف الاستطلاع: ${escapeHTML(budget.survey_id)}</p>
        <p>ميزانية المكافآت: ${money(budget.reward_budget)}</p>
        <p>عمولة المنصة: ${money(budget.platform_fee)}</p>
        <p>إجمالي الميزانية: ${money(budget.total_budget)}</p>
        <p>المصروف: ${money(budget.spent_amount)}</p>
        <p>المتبقي: ${money(Number(budget.reward_budget) - Number(budget.spent_amount))}</p>
        ${badge(budget.status)}
      `
    ));

    const earningCards = earnings.map(item => card(
      "ربح المنصة: " + money(item.amount),
      `
        <p>الوصف: ${escapeHTML(item.description || "—")}</p>
        <p>معرف الاستطلاع: ${escapeHTML(item.survey_id || "—")}</p>
        <p>تاريخ التسجيل: ${date(item.created_at)}</p>
      `
    ));

    $("paymentsList").innerHTML = `
      <h3>عمليات التحصيل</h3>
      ${paymentCards.join("") || '<div class="empty-state">لا توجد عمليات تحصيل.</div>'}
      <h3 style="margin-top:20px">ميزانيات الاستطلاعات</h3>
      ${budgetCards.join("") || '<div class="empty-state">لا توجد ميزانيات.</div>'}
      <h3 style="margin-top:20px">أرباح المنصة</h3>
      ${earningCards.join("") || '<div class="empty-state">لا توجد أرباح مسجلة.</div>'}
    `;
  }

  async function loadWithdrawals() {
    setLoading("withdrawalsList");

    const { data, error } = await db
      .from("withdrawal_requests")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    if (!data?.length) {
      setEmpty("withdrawalsList", "لا توجد طلبات سحب.");
      return;
    }

    const userIds = [...new Set(data.map(item => item.user_id))];

    const result = await db.from("profiles")
      .select("id, full_name, phone")
      .in("id", userIds);

    if (result.error) throw result.error;

    const users = Object.fromEntries(
      (result.data || []).map(item => [item.id, item])
    );

    $("withdrawalsList").innerHTML = data.map(item => {
      const user = users[item.user_id] || {};

      let actions = "";

      if (item.status === "pending") {
        actions = `
          ${actionButton("موافقة مبدئية", "approveWithdrawal", item.id, "success")}
          ${actionButton("رفض الطلب", "rejectWithdrawal", item.id, "danger")}
        `;
      }

      if (item.status === "approved") {
        actions = actionButton(
          "تأكيد تنفيذ الدفع يدويًا",
          "paidWithdrawal",
          item.id,
          "success"
        );
      }

      return card(
        "طلب سحب " + money(item.amount),
        `
          <p>المستخدم: ${escapeHTML(user.full_name || "—")}</p>
          <p>رقم الهاتف المسجل: ${escapeHTML(user.phone || "—")}</p>
          <p>طريقة السحب: ${escapeHTML(item.payment_method)}</p>
          <p>رقم المحفظة: ${escapeHTML(item.wallet_number)}</p>
          <p>تاريخ الطلب: ${date(item.created_at)}</p>
          <p>ملاحظة الإدارة: ${escapeHTML(item.admin_note || "—")}</p>
          ${badge(item.status)}
        `,
        actions
      );
    }).join("");
  }

  async function updateWithdrawal(id, status) {
    let note = "";

    if (status === "rejected") {
      note = prompt("اكتب سبب رفض الطلب:") || "";

      if (!note.trim()) {
        alert("يجب كتابة سبب الرفض.");
        return;
      }
    }

    if (status === "paid") {
      const confirmed = confirm(
        "هل نفذت التحويل بالفعل إلى محفظة المستخدم؟"
      );

      if (!confirmed) return;

      note = "تم تأكيد تنفيذ الدفع يدويًا بواسطة الإدارة.";
    }

    if (status === "approved") {
      if (!confirm("هل توافق مبدئيًا على طلب السحب؟")) return;

      note = "تمت الموافقة المبدئية. لم يتم الدفع بعد.";
    }

    const { error } = await db
      .from("withdrawal_requests")
      .update({
        status,
        admin_note: note,
        processed_at: status === "paid" || status === "rejected"
          ? new Date().toISOString()
          : null
      })
      .eq("id", id);

    if (error) throw error;

    showMessage(
      "globalMessage",
      "تم تحديث حالة طلب السحب.",
      "success"
    );

    await Promise.all([
      loadWithdrawals(),
      loadDashboard()
    ]);
  }

  async function loadWallet() {
    setLoading("walletList");

    const { data, error } = await db
      .from("wallet_transactions")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    if (!data?.length) {
      setEmpty("walletList", "لا توجد حركات مالية حتى الآن.");
      return;
    }

    const userIds = [...new Set(data.map(item => item.user_id))];

    const result = await db.from("profiles")
      .select("id, full_name, phone")
      .in("id", userIds);

    if (result.error) throw result.error;

    const users = Object.fromEntries(
      (result.data || []).map(item => [item.id, item])
    );

    $("walletList").innerHTML = data.map(item => {
      const user = users[item.user_id] || {};

      return card(
        money(item.amount),
        `
          <p>المستخدم: ${escapeHTML(user.full_name || "—")}</p>
          <p>الهاتف: ${escapeHTML(user.phone || "—")}</p>
          <p>نوع الحركة: ${escapeHTML(item.transaction_type)}</p>
          <p>الوصف: ${escapeHTML(item.description || "—")}</p>
          <p>مرجع الحركة: ${escapeHTML(item.reference_id || "—")}</p>
          <p>التاريخ: ${date(item.created_at)}</p>
        `
      );
    }).join("");
  }

  async function loadUsers() {
    setLoading("usersList");

    const { data, error } = await db
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    if (!data?.length) {
      setEmpty("usersList");
      return;
    }

    $("usersList").innerHTML = data.map(user => card(
      user.full_name || "مستخدم بدون اسم",
      `
        <p>الهاتف: ${escapeHTML(user.phone || "—")}</p>
        <p>المحافظة: ${escapeHTML(user.governorate || "—")}</p>
        <p>النوع: ${escapeHTML(user.gender || "—")}</p>
        <p>سنة الميلاد: ${escapeHTML(user.birth_year || "—")}</p>
        <p>نوع الحساب: ${escapeHTML(user.role)}</p>
        <p>تاريخ التسجيل: ${date(user.created_at)}</p>
        ${badge(user.is_active ? "approved" : "rejected")}
      `
    )).join("");
  }

  async function loadReferrals() {
    setLoading("referralsList");

    const { data, error } = await db
      .from("referrals")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    if (!data?.length) {
      setEmpty("referralsList", "لا توجد إحالات مسجلة.");
      return;
    }

    const ids = [...new Set([
      ...data.map(item => item.inviter_id),
      ...data.map(item => item.invited_id)
    ])];

    const result = await db.from("profiles")
      .select("id, full_name")
      .in("id", ids);

    if (result.error) throw result.error;

    const users = Object.fromEntries(
      (result.data || []).map(item => [item.id, item.full_name])
    );

    $("referralsList").innerHTML = data.map(item => card(
      "إحالة",
      `
        <p>صاحب الدعوة: ${escapeHTML(users[item.inviter_id] || "—")}</p>
        <p>المستخدم المدعو: ${escapeHTML(users[item.invited_id] || "—")}</p>
        <p>كود الدعوة: ${escapeHTML(item.referral_code)}</p>
        <p>التاريخ: ${date(item.created_at)}</p>
        ${badge(item.status)}
      `
    )).join("");
  }

  async function handleAction(event) {
    const button = event.target.closest("[data-action]");

    if (!button) return;

    const action = button.dataset.action;
    const id = button.dataset.id;

    button.disabled = true;

    try {
      switch (action) {
        case "verifyCompany":
          await toggleCompany(id);
          break;

        case "fundSurvey":
          await fundSurvey(id);
          break;

        case "pauseSurvey":
          await updateSurveyStatus(id, "paused");
          break;

        case "resumeSurvey":
          await updateSurveyStatus(id, "published");
          break;

        case "approveResponse":
          await reviewResponse(id, "approved");
          break;

        case "rejectResponse":
          await reviewResponse(id, "rejected");
          break;

        case "approveWithdrawal":
          await updateWithdrawal(id, "approved");
          break;

        case "rejectWithdrawal":
          await updateWithdrawal(id, "rejected");
          break;

        case "paidWithdrawal":
          await updateWithdrawal(id, "paid");
          break;
      }

    } catch (error) {
      showMessage(
        "globalMessage",
        showError(error),
        "error"
      );
    } finally {
      button.disabled = false;
    }
  }

  async function toggleCompany(id) {
    const { data, error } = await db
      .from("companies")
      .select("is_verified")
      .eq("id", id)
      .single();

    if (error) throw error;

    const next = !data.is_verified;

    const { error: updateError } = await db
      .from("companies")
      .update({ is_verified: next })
      .eq("id", id);

    if (updateError) throw updateError;

    await loadCompanies();

    showMessage(
      "globalMessage",
      next ? "تم توثيق الشركة." : "تم إلغاء توثيق الشركة.",
      "success"
    );
  }

  async function updateSurveyStatus(id, status) {
    if (status === "published") {
      const { data: budgets, error } = await db
        .from("survey_budgets")
        .select("id, status, reward_budget, spent_amount")
        .eq("survey_id", id)
        .eq("status", "funded");

      if (error) throw error;

      if (!budgets?.length) {
        alert("لا يمكن إعادة نشر الاستطلاع دون ميزانية ممولة.");
        return;
      }

      if (!confirm("إعادة نشر الاستطلاع الممول؟")) return;

    } else {
      if (!confirm("إيقاف الاستطلاع مؤقتًا؟")) return;
    }

    const { error } = await db
      .from("surveys")
      .update({ status })
      .eq("id", id);

    if (error) throw error;

    await loadSurveys();

    showMessage(
      "globalMessage",
      "تم تحديث حالة الاستطلاع.",
      "success"
    );
  }

  document.addEventListener("DOMContentLoaded", initialize);

})();
