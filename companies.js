"use strict";

(() => {
  const SUPABASE_URL = "https://igfbzkuvfeqjrmnyocoe.supabase.co";
  const SUPABASE_KEY = "sb_publishable_DVsAAvZ5DQsjMJfTfI3WdQ_zWH8d5c5";

  const COMPANY_STORAGE_KEY = "ra2yak-company-auth-v1";
  const PLATFORM_FEE_RATE = 0.20;

  let db = null;
  let currentUser = null;
  let currentCompany = null;
  let authMode = "login";
  let questionCounter = 0;
  let isAdminPreview = false;

  const $ = id => document.getElementById(id);

  function message(id, text, error = false) {
    const el = $(id);
    if (!el) return;

    el.textContent = text;
    el.style.color = error ? "#c0395a" : "#16836f";
  }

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
      minimumFractionDigits: 0,
      maximumFractionDigits: 2
    }) + " جنيه";
  }

  async function isCompanyOrAdmin(user) {
    const PLATFORM_ADMIN_ID = "e2f8dc92-6b96-41a0-9f39-deffe7cc31a3";

    if (user?.id === PLATFORM_ADMIN_ID) {
      isAdminPreview = true;
      return true;
    }

    const { data, error } = await db.rpc("is_platform_admin");

    if (!error && data === true) {
      isAdminPreview = true;
      return true;
    }

    isAdminPreview = false;
    return user?.user_metadata?.account_type === "company";
  }

  async function initialize() {
    if (!window.supabase) {
      message("authMsg", "تعذر تحميل خدمة الحسابات. أعد تحميل الصفحة.", true);
      return;
    }

    db = window.supabase.createClient(
      SUPABASE_URL,
      SUPABASE_KEY,
      {
        auth: {
          storageKey: COMPANY_STORAGE_KEY,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      }
    );

    bindEvents();
    setAuthMode("login");

    const { data, error } = await db.auth.getSession();

    if (error) {
      message("authMsg", error.message, true);
      return;
    }

    if (data.session) {
      await loadAccount(data.session.user);
    } else {
      showAuth();
    }

    db.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        currentUser = null;
        currentCompany = null;
        isAdminPreview = false;
        showAuth();
      }

      if (event === "SIGNED_IN" && session) {
        setTimeout(() => loadAccount(session.user), 0);
      }
    });

    addQuestion();
    updateBudget();
  }

  function bindEvents() {
    $("loginTab").addEventListener("click", () => {
      setAuthMode("login");
    });

    $("signupTab").addEventListener("click", () => {
      setAuthMode("signup");
    });

    $("authForm").addEventListener("submit", handleAuth);
    $("companyForm").addEventListener("submit", saveCompany);
    $("surveyForm").addEventListener("submit", createSurvey);

    $("addQuestion").addEventListener("click", addQuestion);

    $("logoutBtn").addEventListener("click", async () => {
      const { error } = await db.auth.signOut();

      if (error) alert(error.message);
    });

    $("participants").addEventListener("input", updateBudget);
    $("reward").addEventListener("input", updateBudget);
  }

  function setAuthMode(mode) {
    authMode = mode;

    $("loginTab").classList.toggle("active", mode === "login");
    $("signupTab").classList.toggle("active", mode === "signup");

    $("nameWrap").hidden = mode !== "signup";
    $("fullName").required = mode === "signup";

    $("authSubmit").textContent =
      mode === "login" ? "تسجيل الدخول" : "إنشاء حساب الشركة";

    $("password").autocomplete =
      mode === "login" ? "current-password" : "new-password";

    message("authMsg", "");
  }

  async function handleAuth(event) {
    event.preventDefault();

    if (!db) return;

    const email = $("email").value.trim().toLowerCase();
    const password = $("password").value;

    $("authSubmit").disabled = true;
    message("authMsg", "جارٍ تنفيذ الطلب...");

    try {
      if (authMode === "signup") {
        const fullName = $("fullName").value.trim();

        if (!fullName) {
          throw new Error("اكتب اسم المسؤول.");
        }

        const { data, error } = await db.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin + "/companies.html",
            data: {
              full_name: fullName,
              account_type: "company"
            }
          }
        });

        if (error) throw error;

        if (data.session && data.user) {
          await loadAccount(data.user);
        } else {
          message(
            "authMsg",
            "تم إنشاء حساب الشركة. راجع بريدك الإلكتروني لتأكيد التسجيل، ثم ارجع وسجل الدخول."
          );
        }

      } else {
        const { data, error } = await db.auth.signInWithPassword({
          email,
          password
        });

        if (error) throw error;

        if (!data.user || !(await isCompanyOrAdmin(data.user))) {
          await db.auth.signOut();
          throw new Error("هذا الحساب ليس حساب شركة أو مديرًا معتمدًا.");
        }

        await loadAccount(data.user);
      }

    } catch (error) {
      message("authMsg", translateError(error), true);

    } finally {
      $("authSubmit").disabled = false;
    }
  }

  async function loadAccount(user) {
    currentUser = user;

    let allowedAccount = false;

    try {
      allowedAccount = await isCompanyOrAdmin(user);
    } catch (error) {
      showAuth();
      message("authMsg", translateError(error), true);
      return;
    }

    if (!allowedAccount) {
      await db.auth.signOut();
      showAuth();

      message(
        "authMsg",
        "هذا الحساب غير مخصص للشركات. استخدم حساب شركة مستقلًا.",
        true
      );

      return;
    }

    $("authBox").hidden = true;
    $("companySetup").hidden = true;
    $("dashboard").hidden = true;

    const { data: profile, error: profileError } = await db
      .from("profiles")
      .select("id, full_name, is_active")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      showAuth();
      message(
        "authMsg",
        "تعذر قراءة بيانات الحساب: " + profileError.message,
        true
      );
      return;
    }

    if (!profile) {
      showAuth();
      message(
        "authMsg",
        "لم يتم إنشاء ملف الحساب بعد. أعد تسجيل الدخول.",
        true
      );
      return;
    }

    if (profile.is_active === false) {
      await db.auth.signOut();
      showAuth();

      message(
        "authMsg",
        "هذا الحساب غير نشط حاليًا. تواصل مع إدارة المنصة.",
        true
      );

      return;
    }

    const { data: company, error } = await db
      .from("companies")
      .select("*")
      .eq("owner_id", user.id)
      .maybeSingle();

    if (error) {
      showAuth();
      message(
        "authMsg",
        "تعذر قراءة بيانات الشركة: " + error.message,
        true
      );
      return;
    }

    if (!company) {
      $("companySetup").hidden = false;
      $("companyEmail").value = user.email || "";

      if (isAdminPreview) {
        message(
          "companyMsg",
          "وضع اختبار المدير: يمكنك إنشاء شركة تجريبية لاختبار البوابة."
        );
      }

      return;
    }

    currentCompany = company;
    $("dashboard").hidden = false;

    $("welcomeCompany").textContent =
      "مرحبًا، " + company.company_name;

    if (isAdminPreview) {
      let notice = document.getElementById("adminPreviewNotice");

      if (!notice) {
        notice = document.createElement("div");
        notice.id = "adminPreviewNotice";

        notice.style.cssText =
          "margin:15px 0;padding:12px 16px;border:1px solid #e7c77b;border-radius:10px;background:#fff8e7;color:#76551a;font-weight:700";

        notice.textContent =
          "وضع اختبار المدير: بيانات تجريبية. لا تنشر استطلاعًا قبل مراجعة الإدارة وتأكيد الميزانية.";

        $("dashboard").prepend(notice);
      }
    }

    await loadSurveys();
  }

  function showAuth() {
    $("authBox").hidden = false;
    $("companySetup").hidden = true;
    $("dashboard").hidden = true;
  }

  async function saveCompany(event) {
    event.preventDefault();

    if (!currentUser) return;

    let allowedAccount = false;

    try {
      allowedAccount = await isCompanyOrAdmin(currentUser);
    } catch (error) {
      message("companyMsg", translateError(error), true);
      return;
    }

    if (!allowedAccount) {
      message(
        "companyMsg",
        "يجب استخدام حساب شركة أو حساب مدير المنصة.",
        true
      );
      return;
    }

    const payload = {
      owner_id: currentUser.id,
      company_name: $("companyName").value.trim(),
      contact_email: $("companyEmail").value.trim(),
      contact_phone: $("companyPhone").value.trim(),
      business_type: $("businessType").value.trim()
    };

    if (
      !payload.company_name ||
      !payload.contact_email ||
      !payload.contact_phone ||
      !payload.business_type
    ) {
      message("companyMsg", "أكمل جميع بيانات الشركة.", true);
      return;
    }

    const button = $("companyForm").querySelector("button");
    button.disabled = true;

    message("companyMsg", "جارٍ حفظ بيانات الشركة...");

    try {
      const { data, error } = await db
        .from("companies")
        .insert(payload)
        .select()
        .single();

      if (error) throw error;

      currentCompany = data;

      $("companySetup").hidden = true;
      $("dashboard").hidden = false;

      $("welcomeCompany").textContent =
        "مرحبًا، " + data.company_name;

      if (isAdminPreview) {
        let notice = document.getElementById("adminPreviewNotice");

        if (!notice) {
          notice = document.createElement("div");
          notice.id = "adminPreviewNotice";

          notice.style.cssText =
            "margin:15px 0;padding:12px 16px;border:1px solid #e7c77b;border-radius:10px;background:#fff8e7;color:#76551a;font-weight:700";

          notice.textContent =
            "وضع اختبار المدير: هذه بيانات تجريبية.";

          $("dashboard").prepend(notice);
        }
      }

      await loadSurveys();

    } catch (error) {
      message("companyMsg", translateError(error), true);

    } finally {
      button.disabled = false;
    }
  }

  function addQuestion() {
    questionCounter++;

    const id = questionCounter;
    const item = document.createElement("div");

    item.className = "question-item";
    item.dataset.questionId = id;

    item.innerHTML = `
      <label>نص السؤال ${id}</label>

      <input class="q-text"
        maxlength="500"
        required
        placeholder="اكتب السؤال هنا">

      <label>نوع الإجابة</label>

      <select class="q-type">
        <option value="single_choice">اختيار واحد</option>
        <option value="multiple_choice">اختيارات متعددة</option>
        <option value="text">إجابة نصية</option>
        <option value="rating">تقييم</option>
        <option value="yes_no">نعم أو لا</option>
      </select>

      <div class="options-wrap">
        <label>الاختيارات (كل اختيار في سطر)</label>

        <textarea class="q-options"
          rows="3"
          placeholder="الاختيار الأول&#10;الاختيار الثاني&#10;الاختيار الثالث"></textarea>
      </div>

      <label>
        <input class="q-required"
          type="checkbox"
          checked
          style="display:inline;width:auto">
        سؤال إجباري
      </label>

      <button type="button" class="remove-question">
        حذف السؤال
      </button>
    `;

    const type = item.querySelector(".q-type");
    const options = item.querySelector(".options-wrap");

    type.addEventListener("change", () => {
      options.hidden = ![
        "single_choice",
        "multiple_choice"
      ].includes(type.value);
    });

    item.querySelector(".remove-question").addEventListener(
      "click",
      () => item.remove()
    );

    $("questions").appendChild(item);
  }

  function collectQuestions() {
    const items = [
      ...document.querySelectorAll(".question-item")
    ];

    if (!items.length) {
      throw new Error("أضف سؤالًا واحدًا على الأقل.");
    }

    return items.map((item, index) => {
      const questionText =
        item.querySelector(".q-text").value.trim();

      const questionType =
        item.querySelector(".q-type").value;

      const required =
        item.querySelector(".q-required").checked;

      if (!questionText) {
        throw new Error(
          "اكتب نص السؤال رقم " + (index + 1)
        );
      }

      let options = null;

      if (
        ["single_choice", "multiple_choice"].includes(questionType)
      ) {
        options = item.querySelector(".q-options").value
          .split("\n")
          .map(value => value.trim())
          .filter(Boolean);

        if (options.length < 2) {
          throw new Error(
            "السؤال رقم " + (index + 1) +
            " يحتاج اختيارين على الأقل."
          );
        }
      }

      return {
        question_text: questionText,
        question_type: questionType,
        options,
        is_required: required,
        question_order: index + 1
      };
    });
  }

  // حساب ميزانية المكافآت وعمولة المنصة والإجمالي
  function updateBudget() {
    const participants = Number($("participants").value || 0);
    const reward = Number($("reward").value || 0);

    const rewardBudget = participants * reward;
    const platformFee = rewardBudget * PLATFORM_FEE_RATE;
    const totalBudget = rewardBudget + platformFee;

    const rewardElement = $("rewardBudget");
    const feeElement = $("platformFee");
    const totalElement = $("totalBudget");

    if (rewardElement) {
      rewardElement.textContent =
        participants > 0 && reward > 0
          ? money(rewardBudget)
          : "—";
    }

    if (feeElement) {
      feeElement.textContent =
        participants > 0 && reward > 0
          ? money(platformFee)
          : "—";
    }

    if (totalElement) {
      totalElement.textContent =
        participants > 0 && reward > 0
          ? money(totalBudget)
          : "—";
    }

    return {
      rewardBudget,
      platformFee,
      totalBudget
    };
  }

  async function createSurvey(event) {
    event.preventDefault();

    if (!currentCompany || !currentUser) {
      message(
        "surveyMsg",
        "يجب تسجيل بيانات الشركة أولًا.",
        true
      );
      return;
    }

    const title = $("surveyTitle").value.trim();
    const description = $("surveyDescription").value.trim();
    const audience = $("audience").value.trim();

    const participants = Number($("participants").value);
    const reward = Number($("reward").value);

    if (!title || !description || !audience) {
      message("surveyMsg", "أكمل بيانات الاستطلاع.", true);
      return;
    }

    if (!Number.isInteger(participants) || participants < 1) {
      message(
        "surveyMsg",
        "عدد المشاركين يجب أن يكون رقمًا صحيحًا أكبر من صفر.",
        true
      );
      return;
    }

    if (!Number.isFinite(reward) || reward <= 0) {
      message(
        "surveyMsg",
        "المكافأة يجب أن تكون أكبر من صفر.",
        true
      );
      return;
    }

    const budget = updateBudget();

    let questions;

    try {
      questions = collectQuestions();
    } catch (error) {
      message("surveyMsg", error.message, true);
      return;
    }

    const button =
      $("surveyForm").querySelector("button[type='submit']");

    button.disabled = true;
    message("surveyMsg", "جارٍ إرسال الاستطلاع...");

    try {
      const { data: survey, error: surveyError } = await db
        .from("surveys")
        .insert({
          company_id: currentCompany.id,
          title,
          description:
            description +
            "\n\nالفئة المستهدفة: " +
            audience,
          reward,
          target_participants: participants,
          completed_participants: 0,
          status: "pending"
        })
        .select()
        .single();

      if (surveyError) throw surveyError;

      const questionRows = questions.map(question => ({
        ...question,
        survey_id: survey.id
      }));

      const { error: questionsError } = await db
        .from("survey_questions")
        .insert(questionRows);

      if (questionsError) {
        message(
          "surveyMsg",
          "تم إنشاء الطلب لكن تعذرت إضافة الأسئلة. احتفظ برقم الطلب: " +
          survey.id +
          " — " +
          questionsError.message,
          true
        );
        return;
      }

      $("surveyForm").reset();
      $("questions").innerHTML = "";

      addQuestion();
      updateBudget();

      message(
        "surveyMsg",
        "تم إرسال طلب الاستطلاع بنجاح. ميزانية المكافآت التقديرية: " +
        money(budget.rewardBudget) +
        "، عمولة المنصة 20%: " +
        money(budget.platformFee) +
        "، الإجمالي التقديري: " +
        money(budget.totalBudget) +
        ". الطلب قيد مراجعة الإدارة ولم يتم نشره بعد."
      );

      await loadSurveys();

    } catch (error) {
      message("surveyMsg", translateError(error), true);

    } finally {
      button.disabled = false;
    }
  }

  async function loadSurveys() {
    if (!currentCompany) return;

    const container = $("surveyList");
    container.textContent = "جارٍ تحميل الاستطلاعات...";

    const { data, error } = await db
      .from("surveys")
      .select(
        "id, title, reward, target_participants, completed_participants, status, created_at"
      )
      .eq("company_id", currentCompany.id)
      .order("created_at", { ascending: false });

    if (error) {
      container.textContent =
        "تعذر تحميل الاستطلاعات: " + error.message;
      return;
    }

    if (!data || data.length === 0) {
      container.textContent = "لا توجد استطلاعات حتى الآن.";
      return;
    }

    const labels = {
      draft: "مسودة",
      pending: "قيد مراجعة الإدارة",
      published: "منشور",
      paused: "متوقف",
      completed: "مكتمل",
      cancelled: "ملغي"
    };

    container.innerHTML = data.map(survey => `
      <div class="survey-row">

        <strong>${escapeHTML(survey.title)}</strong>

        <div class="muted">
          المكافأة المقترحة: ${money(survey.reward)}
          — المشاركون:
          ${Number(survey.completed_participants || 0)}
          من
          ${Number(survey.target_participants || 0)}
        </div>

        <span class="status">
          ${escapeHTML(labels[survey.status] || survey.status)}
        </span>

      </div>
    `).join("");
  }

  function translateError(error) {
    const text =
      error?.message || "حدث خطأ غير متوقع.";

    if (text.includes("Invalid login credentials")) {
      return "البريد الإلكتروني أو كلمة المرور غير صحيحة.";
    }

    if (text.includes("User already registered")) {
      return "هذا البريد مسجل بالفعل. استخدم بريدًا مستقلًا للشركة أو سجل الدخول.";
    }

    if (text.includes("row-level security")) {
      return "صلاحيات قاعدة البيانات لا تسمح بهذه العملية. راجع إعدادات Supabase.";
    }

    if (text.includes("duplicate key")) {
      return "هذه البيانات مسجلة بالفعل.";
    }

    return text;
  }

  document.addEventListener(
    "DOMContentLoaded",
    initialize
  );

})();
