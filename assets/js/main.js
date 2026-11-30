/**
 * Lucky Tours Unawatuna - Main Scripts
 * Inspired by Zeyora Tours (Customized & Enhanced)
 */

(function () {
  "use strict";

  // Preloader
  window.addEventListener("load", function () {
    const spinner = document.getElementById("spinner");
    if (spinner) {
      spinner.classList.add("hide");
      setTimeout(() => {
        spinner.style.display = "none";
      }, 500);
    }
  });

  // Sticky Scrolled Header
  function toggleScrolled() {
    const header = document.querySelector("#header");
    if (!header) return;
    if (window.scrollY > 80) {
      header.classList.add("scrolled");
    } else {
      header.classList.remove("scrolled");
    }
  }
  document.addEventListener("scroll", toggleScrolled);
  window.addEventListener("load", toggleScrolled);

  // Mobile Navigation Toggle
  const mobileNavToggleBtn = document.querySelector(".mobile-nav-toggle");
  if (mobileNavToggleBtn) {
    mobileNavToggleBtn.addEventListener("click", function () {
      document.body.classList.toggle("mobile-nav-active");
      this.classList.toggle("bi-list");
      this.classList.toggle("bi-x");
    });
  }

  // Mobile dropdown toggle
  document.querySelectorAll(".navmenu .dropdown > a").forEach((dropdownToggle) => {
    dropdownToggle.addEventListener("click", function (e) {
      if (window.innerWidth < 1200) {
        e.preventDefault();
        this.parentNode.classList.toggle("active");
      }
    });
  });

  // Close mobile nav when clicking a link
  document.querySelectorAll(".navmenu a").forEach((navLink) => {
    navLink.addEventListener("click", () => {
      if (document.body.classList.contains("mobile-nav-active") && !navLink.parentElement.classList.contains("dropdown")) {
        document.body.classList.remove("mobile-nav-active");
        if (mobileNavToggleBtn) {
          mobileNavToggleBtn.classList.add("bi-list");
          mobileNavToggleBtn.classList.remove("bi-x");
        }
      }
    });
  });

  // Gallery category filters
  const galleryFilters = document.querySelectorAll(".gallery-filter");
  const galleryPhotos = document.querySelectorAll(".gallery-photo");
  if (galleryFilters.length && galleryPhotos.length) {
    galleryFilters.forEach((filterButton) => {
      filterButton.addEventListener("click", () => {
        const selectedFilter = filterButton.dataset.filter;

        galleryFilters.forEach((button) => {
          const isActive = button === filterButton;
          button.classList.toggle("active", isActive);
          button.setAttribute("aria-pressed", String(isActive));
        });

        galleryPhotos.forEach((photo) => {
          const shouldShow = selectedFilter === "all" || photo.dataset.category === selectedFilter;
          photo.classList.toggle("is-hidden", !shouldShow);
        });
      });
    });
  }

  // Scroll to top button
  const scrollTop = document.querySelector("#scroll-top");
  if (scrollTop) {
    const toggleScrollTop = function () {
      if (window.scrollY > 300) {
        scrollTop.classList.add("active");
      } else {
        scrollTop.classList.remove("active");
      }
    };
    window.addEventListener("scroll", toggleScrollTop);
    window.addEventListener("load", toggleScrollTop);
    scrollTop.addEventListener("click", function (e) {
      e.preventDefault();
      window.scrollTo({
        top: 0,
        behavior: "smooth"
      });
    });
  }

})();

// WhatsApp Modal Controls
function openWhatsAppModal() {
  const modal = document.getElementById("whatsAppModal");
  if (modal) {
    modal.classList.add("show");
  }
}

function closeWhatsAppModal() {
  const modal = document.getElementById("whatsAppModal");
  if (modal) {
    modal.classList.remove("show");
  }
}

window.addEventListener("click", function (event) {
  const modal = document.getElementById("whatsAppModal");
  if (event.target === modal) {
    closeWhatsAppModal();
  }
});

// Google Translate helpers & Language Management
function googleTranslateElementInit() {
  if (window.google && window.google.translate) {
    new window.google.translate.TranslateElement(
      {
        pageLanguage: "en",
        includedLanguages: "en,si,ta,ar,ru,fr,de,it,es,zh-CN,ja,ko,hi,pt,nl,pl,tr,sv,cs,he,uk,da,no,el",
        autoDisplay: false
      },
      "google_translate_element"
    );
  }
}

function changeLanguage(lang) {
  // Store user preference in localStorage & cookies for cross-page persistence
  try {
    localStorage.setItem("lucky_tours_lang", lang);
    document.cookie = "googtrans=/en/" + lang + "; path=/; domain=" + window.location.hostname;
    document.cookie = "googtrans=/en/" + lang + "; path=/;";
  } catch (e) {
    console.warn("Could not save language cookie:", e);
  }

  const selectField = document.querySelector("select.goog-te-combo");
  if (selectField) {
    selectField.value = lang;
    selectField.dispatchEvent(new Event("change"));
  } else {
    // If widget combo is not directly accessible yet, reload so the cookie takes effect
    window.location.reload();
  }

  // Update active state if on languages.html
  if (typeof updateActiveLanguageCard === "function") {
    updateActiveLanguageCard(lang);
  }
}

// Quick Booking via WhatsApp
function bookItemWhatsApp(itemName, itemType) {
  const phone = "94779499284"; // Lucky Tours Unawatuna Primary WhatsApp
  const msg = encodeURIComponent(`Hello Lucky Tours Unawatuna! I am interested in booking: ${itemName} (${itemType}). Please let me know the availability and rates.`);
  window.open(`https://wa.me/${phone}?text=${msg}`, "_blank");
}

// Specialized WhatsApp Contact for Arabic & Russian
function bookWhatsAppArabic() {
  const phone = "94779499284";
  const msg = encodeURIComponent("مرحباً لاكي تورز أوناوتونا! أود الاستفسار عن برامج الرحلات السياحية في سريلانكا والخدمات الخاصة مع السائق الخاص.");
  window.open(`https://wa.me/${phone}?text=${msg}`, "_blank");
}

function bookWhatsAppRussian() {
  const phone = "94779499284";
  const msg = encodeURIComponent("Здравствуйте, Lucky Tours Unawatuna! Я хочу узнать подробнее об экскурсиях по Шри-Ланке и трансферах на русском языке.");
  window.open(`https://wa.me/${phone}?text=${msg}`, "_blank");
}
