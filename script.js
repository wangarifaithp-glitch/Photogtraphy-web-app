const menuToggle = document.querySelector(".menu-toggle");
const primaryNav = document.querySelector("#primary-nav");

if (menuToggle && primaryNav) {
  menuToggle.addEventListener("click", () => {
    const isOpen = menuToggle.getAttribute("aria-expanded") === "true";
    menuToggle.setAttribute("aria-expanded", String(!isOpen));
    menuToggle.setAttribute("aria-label", isOpen ? "Open menu" : "Close menu");
    primaryNav.classList.toggle("is-open", !isOpen);
  });
  primaryNav.addEventListener("click", (event) => {
    if (event.target.closest("a")) {
      menuToggle.setAttribute("aria-expanded", "false");
      menuToggle.setAttribute("aria-label", "Open menu");
      primaryNav.classList.remove("is-open");
    }
  });
}

const galleryCards = [...document.querySelectorAll(".gallery-card")];
const filterButtons = [...document.querySelectorAll(".filter-button")];
filterButtons.forEach((button) => {
  button.addEventListener("click", () => {
    filterButtons.forEach((filter) => {
      const active = filter === button;
      filter.classList.toggle("is-active", active);
      filter.setAttribute("aria-pressed", String(active));
    });
    galleryCards.forEach((card) => {
      card.hidden = button.dataset.filter !== "all" && card.dataset.category !== button.dataset.filter;
    });
  });
});

const imageDialog = document.querySelector("#image-dialog");
const dialogImage = imageDialog?.querySelector("img");
const dialogCaption = imageDialog?.querySelector("p");
let activeImageIndex = 0;
const visibleCards = () => galleryCards.filter((card) => !card.hidden);
function showGalleryImage(index) {
  const cards = visibleCards();
  if (!cards.length || !dialogImage || !dialogCaption) return;
  activeImageIndex = (index + cards.length) % cards.length;
  const card = cards[activeImageIndex];
  dialogImage.src = card.dataset.full || card.querySelector("img").src;
  dialogImage.alt = card.querySelector("img").alt;
  dialogCaption.textContent = card.dataset.title;
}
function openDialog(dialog) {
  if (!dialog || dialog.open) return;
  dialog.showModal();
  document.body.classList.add("dialog-open");
}
function bindGalleryCard(card) {
  card.addEventListener("click", () => {
    if (!imageDialog) return;
    showGalleryImage(visibleCards().indexOf(card));
    openDialog(imageDialog);
  });
}
galleryCards.forEach(bindGalleryCard);
imageDialog?.querySelector(".image-prev")?.addEventListener("click", () => showGalleryImage(activeImageIndex - 1));
imageDialog?.querySelector(".image-next")?.addEventListener("click", () => showGalleryImage(activeImageIndex + 1));
imageDialog?.querySelector(".dialog-close")?.addEventListener("click", () => imageDialog.close());
imageDialog?.querySelector(".fullscreen-button")?.addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await (dialogImage || imageDialog).requestFullscreen();
  } catch (error) {
    console.error("Fullscreen viewing is unavailable in this browser.", error);
    const status = document.querySelector("#gallery-status");
    if (status) status.textContent = "Fullscreen is not available in this browser.";
  }
});

function categoryKey(category) {
  const key = String(category).toLowerCase();
  if (key.includes("wedding")) return "weddings";
  if (key.includes("portrait")) return "portraits";
  if (key.includes("fashion") || key.includes("editorial")) return "fashion";
  if (key.includes("event")) return "events";
  if (key.includes("nature") || key.includes("landscape")) return "nature";
  if (key.includes("lifestyle") || key.includes("family")) return "lifestyle";
  if (key.includes("commercial") || key.includes("brand")) return "commercial";
  if (key.includes("graduat")) return "graduation";
  return key.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
function makeManagedPhotoCard(photo, featuredOnly) {
  const card = document.createElement("button");
  card.className = `gallery-card${featuredOnly ? " is-featured" : ""}`;
  card.type = "button";
  card.dataset.category = categoryKey(photo.category);
  card.dataset.full = photo.url;
  card.dataset.title = photo.title;
  card.setAttribute("aria-label", `View ${photo.title}, ${photo.category} photography`);
  const image = document.createElement("img");
  image.src = photo.url;
  image.alt = photo.alt;
  image.loading = "lazy";
  const overlay = document.createElement("span");
  overlay.className = "card-overlay";
  const category = document.createElement("span");
  category.textContent = `${featuredOnly ? "FEATURED / " : ""}${photo.category.toUpperCase()}`;
  const title = document.createElement("span");
  title.className = "card-title";
  title.textContent = photo.title;
  const open = document.createElement("span");
  open.className = "card-open";
  open.setAttribute("aria-hidden", "true");
  open.textContent = "↗";
  overlay.append(category, title, open);
  card.append(image, overlay);
  bindGalleryCard(card);
  galleryCards.push(card);
  return card;
}
async function loadManagedPhotos() {
  const portfolioGrid = document.querySelector(".page-portfolio .gallery-grid");
  const homeGrid = document.querySelector("#work .gallery-grid");
  if ((!portfolioGrid && !homeGrid) || window.location.protocol === "file:") return;
  try {
    const response = await fetch("/api/public/photos", { cache: "no-store" });
    if (!response.ok) throw new Error(`Portfolio photographs could not be loaded (${response.status}).`);
    const photos = await response.json();
    if (!Array.isArray(photos)) throw new TypeError("The photograph response is not a list.");
    photos.forEach((photo) => {
      if (portfolioGrid) portfolioGrid.append(makeManagedPhotoCard(photo, photo.featured));
      if (homeGrid && photo.featured) homeGrid.prepend(makeManagedPhotoCard(photo, true));
    });
  } catch (error) {
    console.error("Could not load studio gallery photographs.", error);
  }
}
loadManagedPhotos();

document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.addEventListener("close", () => {
    if (!imageDialog?.open) document.body.classList.remove("dialog-open");
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
});

const defaultPackages = [
  { id: "wedding", title: "The Wedding Story", price: 4800, description: "For the whole-hearted, happy-tears, dance-until-late kind of day.", deliverables: ["Up to 8 hours of coverage", "Two photographers", "600+ hand-edited images", "Private online gallery", "Planning & timeline call"], featured: true },
  { id: "portrait", title: "The Portrait Session", price: 650, description: "A relaxed hour for the people, the place, and the season you’re in.", deliverables: ["Up to 90 minutes together", "Location & outfit guidance", "60+ hand-edited images", "Private online gallery", "Personal print shop"], featured: false },
  { id: "commercial", title: "The Creative Commission", price: 1800, description: "Considered images for small businesses, thoughtful brands, and good ideas.", deliverables: ["Half-day creative direction", "Pre-session planning call", "Brand-ready edited images", "Commercial usage license", "Private online gallery"], featured: false }
];
function renderPackages(packages = defaultPackages) {
  const grid = document.querySelector("#package-grid");
  if (!grid) return;
  grid.replaceChildren();
  packages.forEach((item) => {
    const titleText = item.title || item.name;
    const card = document.createElement("article");
    card.className = `package-card${item.featured ? " is-featured" : ""}`;
    const eyebrow = document.createElement("p");
    eyebrow.className = "eyebrow";
    eyebrow.textContent = item.featured || item.id === "wedding" ? "MOST LOVED" : (item.category || "MADE FOR YOUR STORY").toUpperCase();
    const title = document.createElement("h3");
    title.textContent = titleText;
    const price = document.createElement("p");
    price.className = "package-price";
    price.textContent = `From $${Number(item.price).toLocaleString("en-US")} USD`;
    const description = document.createElement("p");
    description.className = "package-description";
    description.textContent = item.description;
    const list = document.createElement("ul");
    list.className = "package-deliverables";
    item.deliverables.forEach((deliverable) => {
      const li = document.createElement("li");
      li.textContent = deliverable;
      list.append(li);
    });
    const link = document.createElement("a");
    link.className = "button button-dark";
    link.href = `booking.html?service=${encodeURIComponent(item.id)}`;
    link.append(document.createTextNode("Ask about this collection "));
    const arrow = document.createElement("span");
    arrow.setAttribute("aria-hidden", "true");
    arrow.textContent = "↗";
    link.append(arrow);
    card.append(eyebrow, title, price, description, list, link);
    grid.append(card);
  });
}
renderPackages();
if (document.querySelector("#package-grid") && window.location.protocol !== "file:") {
  fetch("/api/public/services", { cache: "no-store" })
    .then(async (response) => {
      if (!response.ok) throw new Error(`Services could not be loaded (${response.status}).`);
      const data = await response.json();
      if (!Array.isArray(data)) throw new TypeError("The services response is not a list.");
      renderPackages(data);
    })
    .catch((error) => {
      console.error("Could not load studio services.", error);
      const status = document.querySelector("#services-status");
      if (status) status.textContent = "Live service details are temporarily unavailable. Please contact the studio for current pricing.";
    });
}

const bookingService = document.querySelector("#booking-service");
if (bookingService) {
  const selectedService = new URLSearchParams(window.location.search).get("service");
  const setSelectedService = () => {
    if (!selectedService) return;
    const option = [...bookingService.options].find((item) => item.value === selectedService || item.dataset.serviceId === selectedService || item.textContent.toLowerCase().startsWith(selectedService.toLowerCase()));
    if (option) bookingService.value = option.value;
  };
  setSelectedService();
  if (window.location.protocol !== "file:") {
    fetch("/api/public/services", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error(`Services could not be loaded (${response.status}).`);
      const services = await response.json();
      if (!Array.isArray(services)) throw new TypeError("The services response is not a list.");
      bookingService.replaceChildren(new Option("Choose your kind of story", "", true, true));
      services.forEach((service) => {
        const option = new Option(service.name, service.name);
        option.dataset.serviceId = service.id;
        bookingService.add(option);
      });
      setSelectedService();
    }).catch((error) => console.error("Could not load booking services.", error));
  }
}
async function loadPublishedTestimonials() {
  const reviews = document.querySelector("#public-review-list");
  const homeReviews = document.querySelector("#home-review-grid");
  if ((!reviews && !homeReviews) || window.location.protocol === "file:") return;
  try {
    const response = await fetch("/api/public/testimonials", { cache: "no-store" });
    if (!response.ok) throw new Error(`Testimonials could not be loaded (${response.status}).`);
    const testimonials = await response.json();
    if (!Array.isArray(testimonials)) throw new TypeError("The testimonial response is not a list.");
    if (reviews) {
      reviews.replaceChildren();
      testimonials.forEach((item) => {
        const card = document.createElement("article");
        card.className = "review-card";
        const stars = document.createElement("span");
        stars.className = "review-stars";
        stars.setAttribute("aria-label", `${item.rating} out of 5 stars`);
        stars.textContent = "★".repeat(item.rating);
        const quote = document.createElement("blockquote");
        quote.textContent = `“${item.quote}”`;
        const details = document.createElement("div");
        const author = document.createElement("strong");
        author.textContent = item.author;
        const context = document.createElement("span");
        context.textContent = item.context;
        details.append(author, context);
        card.append(stars, quote, details);
        reviews.append(card);
      });
    }
    if (homeReviews) {
      homeReviews.replaceChildren();
      testimonials.slice(0, 3).forEach((item) => {
        const card = document.createElement("blockquote");
        const stars = document.createElement("span");
        stars.setAttribute("aria-label", `${item.rating} out of 5 stars`);
        stars.textContent = "★".repeat(item.rating);
        const quote = document.createElement("p");
        quote.textContent = `“${item.quote}”`;
        const cite = document.createElement("cite");
        cite.textContent = `— ${item.author} · ${item.context}`;
        card.append(stars, quote, cite);
        homeReviews.append(card);
      });
    }
    if (!testimonials.length && reviews) {
      const empty = document.createElement("p");
      empty.className = "body-large";
      empty.textContent = "We’re gathering a few kind words. Check back soon.";
      reviews.append(empty);
    }
    if (!testimonials.length && homeReviews) {
      const empty = document.createElement("p");
      empty.className = "body-large";
      empty.textContent = "We’re gathering a few kind words. Check back soon.";
      homeReviews.append(empty);
    }
  } catch (error) {
    console.error("Could not load published testimonials.", error);
  }
}
loadPublishedTestimonials();

async function applyPublicSettings() {
  if (window.location.protocol === "file:") return;
  try {
    const response = await fetch("/api/public/settings", { cache: "no-store" });
    if (!response.ok) throw new Error(`Website settings could not be loaded (${response.status}).`);
    const settings = await response.json();
    document.querySelectorAll(".wordmark").forEach((wordmark) => { wordmark.textContent = settings.brandName; });
    document.querySelectorAll(".announcement > span").forEach((announcement) => { announcement.textContent = settings.announcement; });
    const headline = document.querySelector(".hero h1");
    if (headline) headline.textContent = settings.heroHeadline;
    const subheading = document.querySelector(".hero-copy");
    if (subheading) subheading.textContent = settings.heroSubheading;
    document.querySelectorAll('a[href^="mailto:"]').forEach((link) => {
      link.href = `mailto:${settings.businessEmail}`;
      if (link.textContent.includes("@")) link.textContent = settings.businessEmail;
    });
    document.querySelectorAll('a[href^="https://instagram.com/"]').forEach((link) => { link.href = settings.instagramUrl; });
    document.querySelectorAll('a[href^="https://wa.me/"]').forEach((link) => { link.href = settings.whatsappUrl; });
    document.querySelectorAll(".inquiry-aside span:first-child").forEach((location) => { location.textContent = `Based in ${settings.businessLocation}`; });
    document.querySelectorAll(".contact-fact").forEach((fact) => {
      if (fact.querySelector("span")?.textContent === "LOCATION") {
        const location = fact.querySelector("p");
        if (location) location.textContent = `${settings.businessLocation}\nBy appointment · Available worldwide`;
      }
    });
    document.querySelectorAll(".studio-location").forEach((location) => { location.textContent = `${settings.businessLocation}\nBy appointment · Available worldwide`; });
    const phone = document.querySelector("#business-phone");
    if (phone) {
      phone.hidden = !settings.businessPhone;
      phone.href = `tel:${settings.businessPhone.replace(/[^\d+]/g, "")}`;
      phone.textContent = settings.businessPhone;
    }
    const mapLink = document.querySelector('a[href*="maps.google.com"]');
    if (mapLink) mapLink.href = `https://maps.google.com/?q=${encodeURIComponent(settings.businessLocation)}`;
    document.title = document.title.replace(/Your Photography Studio|Your Studio/g, settings.brandName);
  } catch (error) {
    console.error("Could not apply published website settings.", error);
  }
}
applyPublicSettings();

const bookingDate = document.querySelector("#booking-date");
if (bookingDate) {
  const today = new Date();
  bookingDate.min = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}

const toast = document.querySelector("#toast");
let toastTimeout;
function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => toast.classList.remove("is-visible"), 4500);
}
async function submitInquiry(form, event) {
  event.preventDefault();
  if (!form.reportValidity()) return;
  const status = form.querySelector(".form-status");
  const submitButton = form.querySelector('button[type="submit"]');
  const originalLabel = submitButton?.textContent;
  const formData = new FormData(form);
  const inquiry = {
    type: form.id === "contact-form" || !form.classList.contains("booking-form") ? "contact" : "booking",
    name: String(formData.get("name") || "").trim(),
    email: String(formData.get("email") || "").trim(),
    phone: String(formData.get("phone") || "").trim(),
    session: String(formData.get("session") || "").trim(),
    subject: String(formData.get("subject") || "").trim(),
    date: String(formData.get("date") || ""),
    time: String(formData.get("time") || ""),
    location: String(formData.get("location") || "").trim(),
    message: String(formData.get("message") || "").trim(),
    createdAt: new Date().toISOString()
  };
  const endpoint = window.STUDIO_CONFIG?.bookingEndpoint;
  if (submitButton) {
    submitButton.disabled = true;
    submitButton.setAttribute("aria-busy", "true");
  }
  if (status) status.textContent = endpoint ? "Sending your note securely…" : "The secure request form is unavailable. Please contact the studio.";
  try {
    if (!endpoint) throw new Error("The secure booking service is not configured.");
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(inquiry)
    });
    if (!response.ok) throw new Error(`The booking service responded with ${response.status}.`);
    const result = await response.json();
    if (!result || typeof result !== "object" || Array.isArray(result)) throw new TypeError("The booking service returned an invalid response.");
    form.reset();
    const confirmed = result.confirmationEmailSent === true;
    const confirmationMessage = confirmed
      ? "Your request is in, and a confirmation email is on its way."
      : result.confirmationEmailFailed === true
        ? "Your request has reached the studio, but we couldn’t send the confirmation email. Please contact the studio if you need a receipt."
        : "Your request has reached the studio. Email confirmation is not configured for this endpoint yet.";
    if (status) status.textContent = confirmationMessage;
    const toastMessage = confirmed
      ? "Request received. Check your inbox for confirmation."
      : result.confirmationEmailFailed === true
        ? "Request received, but confirmation email delivery failed."
        : "Your request has reached the studio.";
    showToast(toastMessage);
  } catch (error) {
    console.error("Could not submit the photography inquiry.", error);
    if (status) status.textContent = "We couldn’t send your request just now. Please try again or email hello@yourstudio.com.";
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.removeAttribute("aria-busy");
      if (originalLabel) submitButton.textContent = originalLabel;
    }
  }
}
document.querySelectorAll("#booking-form, #contact-form").forEach((form) => form.addEventListener("submit", (event) => submitInquiry(form, event)));

if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const revealObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });
  document.querySelectorAll(".intro-main, .intro-image-wrap, .section-heading, .gallery-card, .experience-step, .details-copy, .inquiry-form, .page-hero-content, .about-copy, .about-photo, .package-card, .review-card").forEach((item) => {
    item.classList.add("reveal");
    revealObserver.observe(item);
  });
}

document.addEventListener("keydown", (event) => {
  if (!imageDialog?.open) return;
  if (event.key === "ArrowLeft") showGalleryImage(activeImageIndex - 1);
  if (event.key === "ArrowRight") showGalleryImage(activeImageIndex + 1);
});
