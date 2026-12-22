"use strict";

document.addEventListener("DOMContentLoaded", function () {

  // تحديث سنة حقوق النشر تلقائياً
  const copyright = document.querySelector(".copyright");

  if (copyright) {
    copyright.textContent =
      "جميع الحقوق محفوظة © رأيك يفرق " + new Date().getFullYear();
  }

  // التنقل السلس بين أقسام الموقع
  const internalLinks = document.querySelectorAll('a[href^="#"]');

  internalLinks.forEach(function (link) {

    link.addEventListener("click", function (event) {

      const targetId = link.getAttribute("href");

      if (!targetId || targetId === "#") {
        event.preventDefault();
        window.scrollTo({
          top: 0,
          behavior: "smooth"
        });
        return;
      }

      const target = document.querySelector(targetId);

      if (target) {
        event.preventDefault();

        target.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });

        history.replaceState(null, "", targetId);
      }

    });

  });

  // إضافة مسافة مناسبة عند الانتقال إلى الأقسام
  const sections = document.querySelectorAll("main section[id]");

  sections.forEach(function (section) {
    section.style.scrollMarginTop = "110px";
  });

  // منع ظهور أخطاء إذا لم يكن هناك اتصال بالإنترنت
  window.addEventListener("error", function (event) {
    console.warn("حدث خطأ في أحد عناصر الصفحة:", event.message);
  });

  console.log("رأيك يفرق - تم تحميل واجهة الموقع بنجاح.");

});
