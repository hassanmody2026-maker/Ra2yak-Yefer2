"use strict";

const SUPABASE_URL = "https://igfbzkuvfeqjrmnyocoe.supabase.co";
const SUPABASE_KEY = "sb_publishable_DVsAAvZ5DQsjMJfTfI3WdQ_zWH8d5c5";

let supabaseClient = null;

document.addEventListener("DOMContentLoaded", async function () {

  const copyright = document.querySelector(".copyright");

  if (copyright) {
    copyright.textContent =
      "جميع الحقوق محفوظة © رأيك يفرق " + new Date().getFullYear();
  }

  const sections = document.querySelectorAll("main section[id]");

  sections.forEach(function (section) {
    section.style.scrollMarginTop = "110px";
  });

  document.querySelectorAll('a[href^="#"]').forEach(function (link) {
    link.addEventListener("click", function (event) {
      const targetId = link.getAttribute("href");

      if (!targetId || targetId === "#") {
        event.preventDefault();
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      const target = document.querySelector(targetId);

      if (target) {
        event.preventDefault();
        target.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });
      }
    });
  });

  addAuthStyles();
  createAuthInterface();

  try {
    await loadSupabase();

    const { data: { session }, error } =
      await supabaseClient.auth.getSession();

    if (error) throw error;

    if (session) {
      await showAccount(session.user);
    }

    supabaseClient.auth.onAuthStateChange(function (event, session) {
      if (event === "SIGNED_IN" && session) {
        showAccount(session.user);
      }

      if (event === "SIGNED_OUT") {
        showLoggedOut();
      }
    });

    console.log("تم الاتصال بـ Supabase بنجاح.");

  } catch (error) {
    console.error("خطأ في الاتصال:", error);
    showMessage("تعذر الاتصال بالخدمة. حاول تحديث الصفحة.", "error");
  }

});

function loadSupabase() {
  return new Promise(function (resolve, reject) {

    const script = document.createElement("script");

    script.src =
      "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";

    script.onload = function () {
      try {
        supabaseClient = window.supabase.createClient(
          SUPABASE_URL,
          SUPABASE_KEY
        );

        resolve();
      } catch (error) {
        reject(error);
      }
    };

    script.onerror = function () {
      reject(new Error("تعذر تحميل مكتبة Supabase"));
    };

    document.head.appendChild(script);
  });
}

function addAuthStyles() {
  const style = document.createElement("style");

  style.textContent = `
    .auth-overlay {
      position: fixed;
      inset: 0;
      background: rgba(20, 12, 30, .72);
      z-index: 9999;
      display: none;
      align-items: center;
      justify-content: center;
      padding: 15px;
      overflow-y: auto;
    }

    .auth-overlay.active {
      display: flex;
    }

    .auth-box {
      background: #fff;
      width: 100%;
      max-width: 440px;
      border-radius: 22px;
      padding: 25px;
      position: relative;
      box-shadow: 0 20px 70px rgba(0,0,0,.25);
      margin: auto;
    }

    .auth-close {
      position: absolute;
      left: 17px;
      top: 12px;
      border: 0;
      background: transparent;
      font-size: 28px;
      cursor: pointer;
      color: #777;
    }

    .auth-box h2 {
      color: #542b78;
      margin-bottom: 5px;
      font-size: 25px;
    }

    .auth-description {
      color: #777181;
      font-size: 13px;
      margin-bottom: 20px;
    }

    .auth-box label {
      display: block;
      font-weight: 700;
      font-size: 13px;
      margin: 12px 0 5px;
      color: #392052;
    }

    .auth-box input {
      width: 100%;
      padding: 12px;
      border: 1px solid #e5ddea;
      border-radius: 10px;
      font-family: inherit;
      font-size: 14px;
      outline: none;
    }

    .auth-box input:focus {
      border-color: #dc5595;
    }

    .auth-submit {
      width: 100%;
      border: 0;
      padding: 13px;
      border-radius: 11px;
      margin-top: 20px;
      color: white;
      background: linear-gradient(135deg,#542b78,#dc5595);
      font-family: inherit;
      font-size: 15px;
      font-weight: 800;
      cursor: pointer;
    }

    .auth-submit:disabled {
      opacity: .6;
      cursor: wait;
    }

    .auth-switch {
      text-align: center;
      margin-top: 17px;
      font-size: 13px;
      color: #777181;
    }

    .auth-switch button {
      border: 0;
      background: none;
      color: #dc5595;
      font-family: inherit;
      font-weight: 800;
      cursor: pointer;
    }

    .auth-message {
      padding: 10px;
      border-radius: 9px;
      margin-top: 13px;
      font-size: 13px;
      display: none;
    }

    .auth-message.error {
      display: block;
      background: #fff0f0;
      color: #b42318;
    }

    .auth-message.success {
      display: block;
      background: #eafaf2;
      color: #087443;
    }

    .account-card {
      background: #f8f6fb;
      padding: 15px;
      border-radius: 13px;
      margin-top: 15px;
      color: #392052;
      font-size: 14px;
    }

    .account-card p {
      margin: 5px 0;
    }

    .auth-secondary {
      width: 100%;
      padding: 11px;
      border-radius: 10px;
      margin-top: 10px;
      border: 1px solid #e5ddea;
      background: white;
      color: #542b78;
      font-family: inherit;
      font-weight: 700;
      cursor: pointer;
    }

    @media(max-width:480px) {
      .auth-box {
        padding: 22px 18px;
      }
    }
  `;

  document.head.appendChild(style);
}

function createAuthInterface() {

  const overlay = document.createElement("div");

  overlay.className = "auth-overlay";
  overlay.id = "authOverlay";

  overlay.innerHTML = `
    <div class="auth-box">

      <button class="auth-close" id="authClose" type="button">×</button>

      <div id="authFormArea">

        <h2 id="authTitle">أهلاً بك في رأيك يفرق</h2>

        <p class="auth-description" id="authDescription">
          سجل حسابك وابدأ رحلتك معنا.
        </p>

        <form id="authForm">

          <div id="nameField">
            <label for="authName">الاسم بالكامل</label>
            <input id="authName" type="text"
              autocomplete="name" required>
          </div>

          <label for="authEmail">البريد الإلكتروني</label>
          <input id="authEmail" type="email"
            autocomplete="email" required>

          <label for="authPassword">كلمة المرور</label>
          <input id="authPassword" type="password"
            autocomplete="new-password"
            minlength="8" required>

          <button class="auth-submit" id="authSubmit" type="submit">
            إنشاء حساب
          </button>

        </form>

        <div class="auth-message" id="authMessage"></div>

        <div class="auth-switch" id="authSwitch">
          لديك حساب بالفعل؟
          <button type="button" id="switchToLogin">تسجيل الدخول</button>
        </div>

      </div>

      <div id="accountArea" hidden>
        <h2>حسابك في رأيك يفرق</h2>
        <div class="account-card" id="accountDetails"></div>
        <button class="auth-secondary" id="logoutButton">
          تسجيل الخروج
        </button>
      </div>

    </div>
  `;

  document.body.appendChild(overlay);

  document.getElementById("authClose").onclick = closeAuth;

  overlay.addEventListener("click", function (event) {
    if (event.target === overlay) closeAuth();
  });

  document.getElementById("switchToLogin").onclick = function () {
    setAuthMode("login");
  };

  document.getElementById("authForm").onsubmit = handleAuthSubmit;

  document.getElementById("logoutButton").onclick = handleLogout;

  document.querySelectorAll(
    '.header-button, .primary-button, .join-content .launch-badge'
  ).forEach(function (button) {
    button.textContent = "تسجيل / دخول";

    if (button.tagName === "A") {
      button.href = "#";
    }

    button.addEventListener("click", function (event) {
      event.preventDefault();
      openAuth();
    });
  });

  const joinText = document.querySelector(".join-content p");

  if (joinText) {
    joinText.textContent =
      "أنشئ حسابك مجاناً. سيتم تفعيل الاستطلاعات والمكافآت بعد اكتمال التجهيز.";
  }

}

let authMode = "signup";

function openAuth() {
  document.getElementById("authOverlay").classList.add("active");

  if (supabaseClient) {
    showLoggedOut();
  }

  setAuthMode("signup");
}

function closeAuth() {
  document.getElementById("authOverlay").classList.remove("active");
}

function setAuthMode(mode) {

  authMode = mode;

  const isSignup = mode === "signup";

  document.getElementById("authTitle").textContent =
    isSignup ? "إنشاء حساب جديد" : "تسجيل الدخول";

  document.getElementById("authDescription").textContent =
    isSignup
      ? "أنشئ حسابك مجاناً في رأيك يفرق."
      : "أدخل بيانات حسابك للمتابعة.";

  document.getElementById("nameField").hidden = !isSignup;

  document.getElementById("authName").required = isSignup;

  document.getElementById("authPassword").autocomplete =
    isSignup ? "new-password" : "current-password";

  document.getElementById("authSubmit").textContent =
    isSignup ? "إنشاء حساب" : "دخول";

  document.getElementById("authSwitch").innerHTML =
    isSignup
      ? 'لديك حساب بالفعل؟ <button type="button" id="switchToLogin">تسجيل الدخول</button>'
      : 'ليس لديك حساب؟ <button type="button" id="switchToSignup">إنشاء حساب</button>';

  const signupButton = document.getElementById("switchToSignup");
  const loginButton = document.getElementById("switchToLogin");

  if (signupButton) {
    signupButton.onclick = function () {
      setAuthMode("signup");
    };
  }

  if (loginButton) {
    loginButton.onclick = function () {
      setAuthMode("login");
    };
  }

  clearAuthMessage();
}

async function handleAuthSubmit(event) {

  event.preventDefault();

  if (!supabaseClient) {
    showMessage("الاتصال بالخدمة لم يكتمل بعد.", "error");
    return;
  }

  const name = document.getElementById("authName").value.trim();
  const email = document.getElementById("authEmail").value.trim();
  const password = document.getElementById("authPassword").value;

  const button = document.getElementById("authSubmit");

  button.disabled = true;
  button.textContent = "يرجى الانتظار...";

  clearAuthMessage();

  try {

    if (authMode === "signup") {

      if (name.length < 3) {
        throw new Error("اكتب اسمك بالكامل.");
      }

      const { data, error } = await supabaseClient.auth.signUp({
        email: email,
        password: password,
        options: {
          data: {
            full_name: name
          }
        }
      });

      if (error) throw error;

      if (data.session) {
        showMessage("تم إنشاء حسابك بنجاح.", "success");
        await showAccount(data.user);
      } else {
        showMessage(
          "تم تسجيل بياناتك. راجع بريدك الإلكتروني لتأكيد الحساب قبل تسجيل الدخول.",
          "success"
        );
      }

    } else {

      const { data, error } =
        await supabaseClient.auth.signInWithPassword({
          email: email,
          password: password
        });

      if (error) throw error;

      showMessage("تم تسجيل الدخول بنجاح.", "success");
      await showAccount(data.user);

    }

  } catch (error) {

    showMessage(
      translateAuthError(error.message),
      "error"
    );

  } finally {

    button.disabled = false;
    button.textContent =
      authMode === "signup" ? "إنشاء حساب" : "دخول";

  }

}

async function showAccount(user) {

  document.getElementById("authFormArea").hidden = true;
  document.getElementById("accountArea").hidden = false;

  const name =
    user.user_metadata?.full_name || "مستخدم رأيك يفرق";

  document.getElementById("accountDetails").innerHTML = `
    <p><strong>الاسم:</strong> ${escapeHTML(name)}</p>
    <p><strong>البريد:</strong> ${escapeHTML(user.email || "")}</p>
    <p><strong>حالة الحساب:</strong> مسجل</p>
    <p><strong>المحفظة:</strong> سيتم تفعيلها لاحقاً</p>
  `;

  document.querySelectorAll(
    ".header-button, .primary-button"
  ).forEach(function (button) {
    button.textContent = "حسابي";
  });

}

function showLoggedOut() {
  document.getElementById("authFormArea").hidden = false;
  document.getElementById("accountArea").hidden = true;
}

async function handleLogout() {

  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    showMessage("تعذر تسجيل الخروج. حاول مرة أخرى.", "error");
    return;
  }

  showLoggedOut();
  setAuthMode("login");
  showMessage("تم تسجيل الخروج.", "success");

}

function showMessage(message, type) {

  const box = document.getElementById("authMessage");

  if (!box) return;

  box.textContent = message;
  box.className = "auth-message " + type;

}

function clearAuthMessage() {

  const box = document.getElementById("authMessage");

  if (!box) return;

  box.textContent = "";
  box.className = "auth-message";

}

function translateAuthError(message) {

  const errors = {
    "Invalid login credentials": "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    "Email not confirmed": "يجب تأكيد بريدك الإلكتروني أولاً.",
    "User already registered": "هذا البريد مسجل بالفعل. سجل الدخول بدلاً من ذلك.",
    "Password should be at least 6 characters": "كلمة المرور قصيرة جداً."
  };

  return errors[message] || message || "حدث خطأ. حاول مرة أخرى.";

}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, function (char) {
    return {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    }[char];
  });
}
