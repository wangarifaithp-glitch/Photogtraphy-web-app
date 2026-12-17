const menuToggle = document.querySelector(".menu-toggle");
const primaryNav = document.querySelector("#primary-nav");
const picTimeLinks = [...document.querySelectorAll("#pic-time-link, .pic-time-link")];
const copyrightYear = document.querySelector("#copyright-year");

if (copyrightYear) copyrightYear.textContent = String(new Date().getFullYear());

const homeHeroSlides = [...document.querySelectorAll(".home-hero-slideshow img")];
if (homeHeroSlides.length > 1) {
  let activeHeroSlide = homeHeroSlides.findIndex((slide) => slide.classList.contains("is-active"));
  if (activeHeroSlide < 0) activeHeroSlide = 0;
  window.setInterval(() => {
    homeHeroSlides[activeHeroSlide].classList.remove("is-active");
    activeHeroSlide = (activeHeroSlide + 1) % homeHeroSlides.length;
    homeHeroSlides[activeHeroSlide].classList.add("is-active");
  }, 1000);
}

if (picTimeLinks.length && window.STUDIO_CONFIG?.picTimeGalleryUrl) {
  try {
    const galleryUrl = new URL(window.STUDIO_CONFIG.picTimeGalleryUrl);
    if (galleryUrl.protocol !== "https:") throw new Error("The Pic-Time gallery URL must use HTTPS.");
    picTimeLinks.forEach((link) => {
      link.href = galleryUrl.href;
      link.hidden = false;
    });
  } catch (error) {
    console.error("Could not configure the Pic-Time gallery link.", error);
  }
}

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
const dialogCounter = imageDialog?.querySelector(".image-counter");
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
  if (dialogCounter) dialogCounter.textContent = `${activeImageIndex + 1} of ${cards.length}`;
}
function openDialog(dialog) {
  if (!dialog || dialog.open) return;
  dialog.showModal();
  document.body.classList.add("dialog-open");
}
function closeDialog(dialog) {
  if (!dialog?.open) return;
  dialog.close();
  if (dialog === imageDialog) document.body.classList.remove("dialog-open");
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
imageDialog?.querySelector(".dialog-close")?.addEventListener("click", () => closeDialog(imageDialog));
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
let touchStartX = null;
imageDialog?.addEventListener("touchstart", (event) => {
  if (event.target === dialogImage && event.touches.length === 1) touchStartX = event.touches[0].clientX;
}, { passive: true });
imageDialog?.addEventListener("touchend", (event) => {
  if (touchStartX === null || !event.changedTouches.length) return;
  const distance = event.changedTouches[0].clientX - touchStartX;
  touchStartX = null;
  if (Math.abs(distance) < 48) return;
  showGalleryImage(activeImageIndex + (distance < 0 ? 1 : -1));
}, { passive: true });

function categoryKey(category) {
  const key = String(category || "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
  if (key.includes("wedding")) return "weddings";
  if (key.includes("birthday")) return "birthdays";
  if (key.includes("graduat")) return "graduation";
  if (key.includes("personal") || key.includes("portrait") || key.includes("family") || key.includes("lifestyle")) return "personal";
  if (key.includes("corporat") || key.includes("commercial") || key.includes("business") || key.includes("organization") || key.includes("organisation") || key.includes("event")) return "corporate";
  return "";
}
const portfolioCategories = [
  { slug: "weddings", title: "Weddings", description: "Honest, attentive coverage of the people and moments that make the day yours." },
  { slug: "birthdays", title: "Birthday Shoots", description: "Personal, joyful images that hold on to the energy of a special gathering." },
  { slug: "corporate", title: "Corporate Photography", description: "People, places and ideas presented with clarity and a professional eye." },
  { slug: "graduation", title: "Graduation", description: "Warm portraits to celebrate the work, the people and what comes next." },
  { slug: "personal", title: "Personal Photography", description: "Relaxed, thoughtful portraits that feel like the person in front of the lens." }
];
const suppliedWeddingPhotos = [
  { url: "/assets/wedding-01.jpg", alt: "Bride in her wedding dress outdoors", title: "The bride" },
  { url: "/assets/wedding-02.jpg", alt: "Bride and groom signing their wedding papers", title: "Signing the wedding papers" },
  { url: "/assets/wedding-03.jpg", alt: "Floral welcome mirror at the wedding venue", title: "Wedding welcome mirror" },
  { url: "/assets/wedding-04.jpg", alt: "Bride having her makeup done before the ceremony", title: "Getting ready" },
  { url: "/assets/wedding-05.jpg", alt: "Bridesmaids gathered in matching robes", title: "The bridesmaids" },
  { url: "/assets/wedding-06.jpg", alt: "Bride smiling during wedding preparations", title: "A quiet moment before the ceremony" },
  { url: "/assets/wedding-07.jpg", alt: "Newlyweds cutting their wedding cake", title: "Cutting the wedding cake" },
  { url: "/assets/wedding-08.jpg", alt: "Wedding cake decorated with flowers", title: "The wedding cake" },
  { url: "/assets/wedding-09.jpg", alt: "The couple holding hands, showing their wedding rings", title: "A detail from the day" },
  { url: "/assets/wedding-10.jpg", alt: "Decorated wedding reception table", title: "The reception" },
  { url: "/assets/wedding-11.jpg", alt: "Newlyweds celebrating with their wedding party", title: "Celebrating together" },
  { url: "/assets/wedding-12.jpg", alt: "Groom and friends in suits outdoors", title: "The groom and friends" },
  { url: "/assets/wedding-13.jpg", alt: "Bride in a robe before getting dressed", title: "Before the ceremony" },
  { url: "/assets/wedding-14.jpg", alt: "Bride and groom signing their wedding papers", title: "A moment at the signing table" },
  { url: "/assets/wedding-15.jpg", alt: "Bride in a red gown by a window", title: "A portrait of the bride" }
].map((photo) => ({ ...photo, category: "weddings" }));
const suppliedPersonalPhotos = [
  { url: "/assets/personal-01.png", alt: "Woman smiling in a denim jacket and floral dress", title: "A joyful portrait" },
  { url: "/assets/personal-02.png", alt: "Woman smiling with her hands under her chin outdoors", title: "A playful portrait" },
  { url: "/assets/personal-03.png", alt: "Couple sharing a quiet moment at sunset", title: "Together at sunset" },
  { url: "/assets/personal-04.png", alt: "Two women posing for a portrait outdoors", title: "Portraits together" },
  { url: "/assets/personal-05.png", alt: "Friends getting ready to cycle together in the forest", title: "A day out together" },
  { url: "/assets/personal-06.png", alt: "Friends playing bubble soccer outdoors", title: "A playful afternoon" },
  { url: "/assets/personal-07.png", alt: "Two colleagues posing outdoors in branded shirts", title: "People at work" },
  { url: "/assets/personal-08.png", alt: "Man posing outdoors overlooking a landscape", title: "A portrait in the landscape" }
].map((photo) => ({ ...photo, category: "personal" }));
const suppliedCorporatePhotos = [
  { url: "/assets/corporate-01.png", alt: "Corporate photography", title: "Corporate photograph 1" },
  { url: "/assets/corporate-02.png", alt: "Corporate photography", title: "Corporate photograph 2" },
  { url: "/assets/corporate-03.png", alt: "Corporate photography", title: "Corporate photograph 3" },
  { url: "/assets/corporate-04.png", alt: "Corporate photography", title: "Corporate photograph 4" },
  { url: "/assets/corporate-05.png", alt: "Corporate photography", title: "Corporate photograph 5" },
  { url: "/assets/corporate-06.png", alt: "Corporate photography", title: "Corporate photograph 6" },
  { url: "/assets/corporate-07.png", alt: "Corporate photography", title: "Corporate photograph 7" }
].map((photo) => ({ ...photo, category: "corporate" }));
const suppliedGraduationPhotos = [
  { url: "/assets/graduation-01.png", alt: "Graduate smiling in her graduation gown", title: "The graduate" },
  { url: "/assets/graduation-02.png", alt: "Graduates celebrating together as caps are thrown", title: "Celebrating the milestone" },
  { url: "/assets/graduation-03.png", alt: "Graduate posing at a graduation event", title: "Graduation portrait" },
  { url: "/assets/graduation-04.png", alt: "Graduates gathered for a memorable moment", title: "Class celebration" },
  { url: "/assets/graduation-05.png", alt: "Graduate in academic dress", title: "Graduation day" },
  { url: "/assets/graduation-06.png", alt: "Graduation portrait with a joyful smile", title: "A proud moment" },
  { url: "/assets/graduation-07.png", alt: "Graduate celebrating with family and friends", title: "Together at the finish" },
  { url: "/assets/graduation-08.png", alt: "Graduate posing with graduation details", title: "The next chapter" },
  { url: "/assets/graduation-09.png", alt: "Graduate in a formal graduation portrait", title: "A moment of achievement" },
  { url: "/assets/graduation-10.png", alt: "Group of graduates celebrating", title: "Friends and classmates" },
  { url: "/assets/graduation-11.png", alt: "Graduate smiling after the ceremony", title: "The achievement" },
  { url: "/assets/graduation-12.png", alt: "Graduation celebration photograph", title: "After the ceremony" },
  { url: "/assets/graduation-13.png", alt: "Graduate posing for a graduation portrait", title: "Proudly graduated" }
].map((photo) => ({ ...photo, category: "graduation" }));
const portfolioLanding = document.querySelector("[data-portfolio-landing]");
const portfolioGalleryView = document.querySelector("[data-portfolio-gallery]");
const portfolioGrid = document.querySelector("#portfolio-gallery-grid");
const portfolioStatus = document.querySelector("#gallery-status");
const portfolioEmptyState = document.querySelector("#gallery-empty");
const portfolioLandingStatus = document.querySelector("#portfolio-landing-status");
const requestedCategory = new URLSearchParams(window.location.search).get("category");
const activePortfolioCategory = portfolioCategories.find((category) => category.slug === requestedCategory);

if (portfolioLanding && portfolioGalleryView) {
  if (activePortfolioCategory) {
    portfolioLanding.hidden = true;
    portfolioGalleryView.hidden = false;
    document.querySelector("#gallery-title").textContent = activePortfolioCategory.title;
    document.querySelector("#gallery-description").textContent = activePortfolioCategory.description;
    document.title = `${activePortfolioCategory.title} Gallery — UNDERSCORE CREATIVE LTD`;
  } else {
    portfolioLanding.hidden = false;
    portfolioGalleryView.hidden = true;
    if (requestedCategory && portfolioLandingStatus) portfolioLandingStatus.textContent = "That gallery category isn’t available.";
  }
}

function portfolioPhotosFor(photos, category) {
  return photos.filter((photo) => categoryKey(photo.category) === category.slug);
}
function updatePortfolioCategoryCards(photos) {
  portfolioCategories.forEach((category) => {
    const categoryCard = document.querySelector(`[data-category-card="${category.slug}"]`);
    if (!categoryCard) return;
    const categoryPhotos = portfolioPhotosFor(photos, category);
    const count = categoryCard.querySelector("[data-photo-count]");
    if (count) {
      count.textContent = categoryPhotos.length
        ? `${categoryPhotos.length} photograph${categoryPhotos.length === 1 ? "" : "s"}`
        : "No published photographs yet";
    }
    const cover = categoryCard.querySelector("[data-cover-image]");
    const placeholderBadge = categoryCard.querySelector("[data-cover-badge]");
    if (categoryPhotos.length && cover && !cover.hasAttribute("data-static-cover")) {
      cover.src = categoryPhotos[0].url;
      cover.alt = categoryPhotos[0].alt || `${category.title} cover photograph`;
      if (placeholderBadge) placeholderBadge.hidden = true;
    }
  });
}
function makeManagedPhotoCard(photo, category, index, total) {
  const card = document.createElement("a");
  card.className = "gallery-card gallery-photo-card";
  card.href = `portfolio.html?category=${encodeURIComponent(category.slug)}`;
  const title = String(photo.title || photo.alt || `${category.title} photograph ${index + 1}`);
  const alt = String(photo.alt || `${category.title} photograph ${index + 1}`);
  card.dataset.category = category.slug;
  card.dataset.full = photo.url;
  card.dataset.title = title;
  card.setAttribute("aria-label", `Open ${category.title} gallery: ${title}`);
  const image = document.createElement("img");
  image.src = photo.url;
  image.alt = alt;
  image.loading = "lazy";
  image.decoding = "async";
  image.addEventListener("error", () => {
    card.classList.add("photo-unavailable");
    image.hidden = true;
  }, { once: true });
  const overlay = document.createElement("span");
  overlay.className = "card-overlay";
  const categoryLabel = document.createElement("span");
  categoryLabel.textContent = category.title.toUpperCase();
  const cardTitle = document.createElement("span");
  cardTitle.className = "card-title";
  cardTitle.textContent = title;
  const open = document.createElement("span");
  open.className = "card-open";
  open.setAttribute("aria-hidden", "true");
  open.textContent = "↗";
  const unavailable = document.createElement("span");
  unavailable.className = "photo-unavailable-label";
  unavailable.textContent = "Photograph temporarily unavailable";
  unavailable.hidden = true;
  overlay.append(categoryLabel, cardTitle, open);
  card.append(image, unavailable, overlay);
  card.classList.add("category-clickable");
  return card;
}
async function loadManagedPhotos() {
  const homeGrid = document.querySelector("#work .gallery-grid");
  if ((!portfolioGrid && !homeGrid) || window.location.protocol === "file:") return;
  let managedPhotos = [];
  let managedPhotosAvailable = true;
  try {
    const response = await fetch("/api/public/photos", { cache: "no-store" });
    if (!response.ok) throw new Error(`Portfolio photographs could not be loaded (${response.status}).`);
    managedPhotos = await response.json();
    if (!Array.isArray(managedPhotos)) throw new TypeError("The photograph response is not a list.");
  } catch (error) {
    console.error("Could not load studio gallery photographs.", error);
    managedPhotosAvailable = false;
  }
  const photos = [...suppliedWeddingPhotos, ...suppliedPersonalPhotos, ...suppliedCorporatePhotos, ...suppliedGraduationPhotos, ...managedPhotos];
  updatePortfolioCategoryCards(photos);
  if (portfolioLandingStatus) portfolioLandingStatus.textContent = "";
  if (activePortfolioCategory && portfolioGrid) {
    const categoryPhotos = portfolioPhotosFor(photos, activePortfolioCategory);
    categoryPhotos.forEach((photo, index) => portfolioGrid.append(makeManagedPhotoCard(photo, activePortfolioCategory, index, categoryPhotos.length)));
    if (portfolioStatus) {
      portfolioStatus.textContent = managedPhotosAvailable
        ? `${categoryPhotos.length} photograph${categoryPhotos.length === 1 ? "" : "s"}.`
        : `Showing ${categoryPhotos.length} selected photographs. Published gallery photos are unavailable.`;
    }
    if (portfolioEmptyState) portfolioEmptyState.hidden = categoryPhotos.length > 0;
  }
  if (homeGrid) managedPhotos.filter((photo) => photo.featured).forEach((photo) => {
    const photoCategory = portfolioCategories.find((category) => category.slug === categoryKey(photo.category));
    if (photoCategory) homeGrid.prepend(makeManagedPhotoCard(photo, photoCategory, 0, 1));
  });
}
loadManagedPhotos();

document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.addEventListener("close", () => {
    if (!imageDialog?.open) document.body.classList.remove("dialog-open");
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeDialog(dialog);
  });
});

const bookingService = document.querySelector("#booking-service");
if (bookingService) {
  const selectedService = new URLSearchParams(window.location.search).get("service");
  const setSelectedService = () => {
    if (!selectedService) return;
    const option = [...bookingService.options].find((item) => item.value === selectedService || item.dataset.serviceId === selectedService || item.textContent.toLowerCase().startsWith(selectedService.toLowerCase()));
    if (option) bookingService.value = option.value;
  };
  setSelectedService();
  if (!bookingService.hasAttribute("data-static-options") && window.location.protocol !== "file:") {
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
  if (!reviews && !homeReviews) return;
  const curatedTestimonials = [
    {
      id: "testimonial-emmanuel-mwanik",
      author: "Emmanuel Mwanik",
      context: "A friend of UNDERSCORE MNG Creatives",
      quote: "Working with the photographers was an amazing experience. Every moment was captured so beautifully and naturally. The final photos exceeded my expectations and truly told my story. Highly recommended!",
      rating: 5,
      image: "/media/emmanuel-mwanik.png"
    },
    {
      id: "testimonial-george-watetu",
      author: "George Watetu",
      context: "The Manager, Ridor Plaza",
      quote: "Professional, creative and very easy to work with. The final images were stunning and delivered right on time.",
      rating: 5,
      image: "/media/george-watetu.png"
    },
    {
      id: "testimonial-vee-wanjiru",
      author: "Vee Wanjiru",
      context: "The CEO, Vee Consultancy",
      quote: "You have a true talent for storytelling through photography. Every picture feels alive and full of emotion.",
      rating: 5,
      image: "/media/vee-wanjiru.png"
    },
    {
      id: "testimonial-benjamin",
      author: "Benjamin",
      context: "The CEO, Mwewe Enterprises",
      quote: "The attention to detail was incredible. You captured moments we didn't even realize were happening.",
      rating: 5
    },
    {
      id: "testimonial-gladys-jepps",
      author: "Gladys Jepps",
      context: "The Bible Study Director, Quiet Time",
      quote: "I love how comfortable you made us feel during the shoot. It really shows in the natural and beautiful photos we received.",
      rating: 5,
      image: "/media/gladys-jepps.png"
    },
    {
      id: "testimonial-raymond-masobu",
      author: "Raymond Masobu",
      context: "The Marketing Manager, Blessed Cosmetics",
      quote: "Absolutely outstanding work. The quality, creativity and professionalism exceeded all expectations.",
      rating: 5,
      image: "/media/raymond-masobu.png"
    }
  ];
  function renderTestimonials(testimonials) {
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
        if (item.image) {
          const person = document.createElement("div");
          person.className = "review-person";
          const portrait = document.createElement("img");
          portrait.className = "review-person-image";
          portrait.src = item.image;
          portrait.alt = `Portrait of ${item.author}`;
          portrait.loading = "lazy";
          const portraitLink = document.createElement("a");
          portraitLink.className = "review-person-link";
          portraitLink.href = "portfolio.html?category=personal";
          portraitLink.setAttribute("aria-label", "View personal photography");
          portraitLink.append(portrait);
          const identity = document.createElement("div");
          identity.className = "review-person-details";
          const author = document.createElement("strong");
          author.textContent = item.author;
          const context = document.createElement("span");
          context.textContent = item.context;
          identity.append(author, context);
          person.append(portraitLink, identity);
          details.append(person);
        } else {
          const author = document.createElement("strong");
          author.textContent = item.author;
          const context = document.createElement("span");
          context.textContent = item.context;
          details.append(author, context);
        }
        card.append(stars, quote, details);
        reviews.append(card);
      });
      if (!testimonials.length) {
        const empty = document.createElement("p");
        empty.className = "body-large";
        empty.textContent = "We’re gathering a few kind words. Check back soon.";
        reviews.append(empty);
      }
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
      if (!testimonials.length) {
        const empty = document.createElement("p");
        empty.className = "body-large";
        empty.textContent = "We’re gathering a few kind words. Check back soon.";
        homeReviews.append(empty);
      }
    }
  }
  renderTestimonials(curatedTestimonials);
  if (window.location.protocol === "file:") return;
  try {
    const response = await fetch("/api/public/testimonials", { cache: "no-store" });
    if (!response.ok) throw new Error(`Testimonials could not be loaded (${response.status}).`);
    const responseTestimonials = await response.json();
    if (!Array.isArray(responseTestimonials)) throw new TypeError("The testimonial response is not a list.");
    const publishedTestimonials = responseTestimonials.filter((item) => !String(item.id || "").startsWith("seed-"));
    const testimonials = [
      ...curatedTestimonials,
      ...publishedTestimonials.filter((item) => !curatedTestimonials.some((curated) => curated.author.toLowerCase() === String(item.author || "").toLowerCase()))
    ];
    renderTestimonials(testimonials);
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
    const brandName = settings.brandName === "Your Studio"
      ? (window.STUDIO_CONFIG?.brandName || settings.brandName)
      : settings.brandName;
    const businessEmail = !settings.businessEmail || settings.businessEmail === "hello@yourstudio.com"
      ? (window.STUDIO_CONFIG?.contactEmail || settings.businessEmail)
      : settings.businessEmail;
    const businessPhone = settings.businessPhone || window.STUDIO_CONFIG?.businessPhone || "";
    const businessLocation = settings.businessLocation === "Brooklyn, New York"
      ? (window.STUDIO_CONFIG?.businessLocation || settings.businessLocation)
      : settings.businessLocation;
    const instagramUrl = !settings.instagramUrl || settings.instagramUrl === "https://instagram.com/"
      ? (window.STUDIO_CONFIG?.instagramUrl || settings.instagramUrl)
      : settings.instagramUrl;
    const facebookUrl = settings.facebookUrl || window.STUDIO_CONFIG?.facebookUrl || "";
    const whatsappUrl = !settings.whatsappUrl || settings.whatsappUrl === "https://wa.me/"
      ? (window.STUDIO_CONFIG?.whatsappUrl || settings.whatsappUrl)
      : settings.whatsappUrl;
    document.querySelectorAll(".wordmark").forEach((wordmark) => { wordmark.textContent = brandName; });
    const announcementText = settings.announcement === "Now booking a limited number of 2026 celebrations"
      ? window.STUDIO_CONFIG?.announcement
      : settings.announcement;
    if (announcementText) {
      document.querySelectorAll(".announcement > span").forEach((announcement) => { announcement.textContent = announcementText; });
    }
    const headline = document.querySelector(".hero h1");
    if (headline) headline.textContent = settings.heroHeadline;
    const subheading = document.querySelector(".hero-copy");
    if (subheading) subheading.textContent = settings.heroSubheading;
    const emailComposeUrl = new URL("https://mail.google.com/mail/");
    emailComposeUrl.searchParams.set("view", "cm");
    emailComposeUrl.searchParams.set("fs", "1");
    emailComposeUrl.searchParams.set("to", businessEmail);
    document.querySelectorAll('a[href^="mailto:"], a[data-contact-email]').forEach((link) => {
      link.href = emailComposeUrl.toString();
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      if (link.textContent.includes("@")) {
        const textNode = [...link.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent.includes("@"));
        if (textNode) textNode.textContent = textNode.textContent.replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/, businessEmail);
      }
      if (!link.querySelector(".email-link-icon")) {
        const icon = document.createElement("img");
        icon.className = "email-link-icon";
        icon.src = "assets/gmail-icon.png";
        icon.alt = "";
        icon.setAttribute("aria-hidden", "true");
        link.prepend(icon);
      }
    });
    document.querySelectorAll('a[data-social="instagram"]').forEach((link) => { link.href = instagramUrl; });
    document.querySelectorAll('a[data-social="facebook"]').forEach((link) => { link.href = facebookUrl; });
    document.querySelectorAll('a[data-social="whatsapp"]').forEach((link) => { link.href = whatsappUrl; });
    document.querySelectorAll(".inquiry-aside span:first-child").forEach((location) => { location.textContent = `Based in ${businessLocation}`; });
    document.querySelectorAll(".contact-fact").forEach((fact) => {
      if (fact.querySelector("span")?.textContent === "LOCATION") {
        const location = fact.querySelector("p");
        if (location) location.textContent = businessLocation;
      }
    });
    document.querySelectorAll(".studio-location").forEach((location) => { location.textContent = businessLocation; });
    const phone = document.querySelector("#business-phone");
    if (phone) {
      phone.hidden = !businessPhone;
      phone.href = `tel:${businessPhone.replace(/[^\d+]/g, "")}`;
      phone.textContent = businessPhone;
    }
    document.querySelectorAll('a[href^="tel:"]').forEach((link) => {
      link.href = `tel:${businessPhone.replace(/[^\d+]/g, "")}`;
      if (link.textContent.includes("+254")) link.textContent = businessPhone;
    });
    const mapLink = document.querySelector('a[href*="maps.google.com"]');
    if (mapLink) mapLink.href = `https://maps.google.com/?q=${encodeURIComponent(businessLocation)}`;
    document.title = document.title.replace(/Your Photography Studio|Your Studio|UNDERSCORE CREATIVE LTD/g, brandName);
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
const projectPhone = document.querySelector("#enquiry-phone");
projectPhone?.addEventListener("input", () => {
  const phone = projectPhone.value.trim();
  const normalizedPhone = phone.replace(/[\s().-]/g, "");
  const valid = !phone || /^\+?[1-9]\d{7,14}$/.test(normalizedPhone);
  projectPhone.setCustomValidity(valid ? "" : "Enter a valid phone number with country code, for example +254 7XX XXX XXX.");
  if (valid) projectPhone.removeAttribute("aria-invalid");
  else projectPhone.setAttribute("aria-invalid", "true");
});

const toast = document.querySelector("#toast");
let toastTimeout;
function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => toast.classList.remove("is-visible"), 4500);
}

document.querySelectorAll('select[name="session"]').forEach((select) => {
  const field = select.closest("form")?.querySelector("[data-other-category-field]");
  if (!field) return;
  const input = field.querySelector("input, textarea");
  const updateOtherCategory = () => {
    const isOther = select.value === "Other" || select.value === "Other category";
    field.hidden = !isOther;
    if (input) input.required = isOther;
  };
  select.addEventListener("change", updateOtherCategory);
  select.closest("form")?.addEventListener("reset", () => window.requestAnimationFrame(updateOtherCategory));
  updateOtherCategory();
});

function showInquiryDeliveryLinks(form, inquiry) {
  form.querySelector(".inquiry-delivery-actions")?.remove();
  const actions = document.createElement("div");
  actions.className = "inquiry-delivery-actions";
  actions.setAttribute("aria-label", "Send your enquiry directly");

  const settingsEmail = "Underscorephotos@gmail.com";
  const subject = encodeURIComponent(`New enquiry: ${inquiry.session || inquiry.subject || "Project enquiry"}`);
  const details = [
    `Name: ${inquiry.name}`,
    `Email: ${inquiry.email}`,
    `Phone: ${inquiry.phone || "Not provided"}`,
    `Service: ${inquiry.session || "Not specified"}`,
    inquiry.session === "Other category" ? `Other service: ${inquiry.otherCategoryDescription}` : "",
    `Preferred date: ${inquiry.date || "Not specified"}`,
    `Message: ${inquiry.message}`
  ].filter(Boolean).join("\n");
  const emailLink = document.createElement("a");
  const emailComposeUrl = new URL("https://mail.google.com/mail/");
  emailComposeUrl.searchParams.set("view", "cm");
  emailComposeUrl.searchParams.set("fs", "1");
  emailComposeUrl.searchParams.set("to", settingsEmail);
  emailComposeUrl.searchParams.set("su", decodeURIComponent(subject));
  emailComposeUrl.searchParams.set("body", details);
  emailLink.href = emailComposeUrl.toString();
  emailLink.target = "_blank";
  emailLink.rel = "noopener noreferrer";
  emailLink.textContent = "Email this enquiry";

  const configuredWhatsAppLink = document.querySelector('a[data-social="whatsapp"]');
  const whatsappUrl = configuredWhatsAppLink?.href || window.STUDIO_CONFIG?.whatsappUrl || "https://wa.me/254726709449";
  const whatsappLink = document.createElement("a");
  const separator = whatsappUrl.includes("?") ? "&" : "?";
  whatsappLink.href = `${whatsappUrl}${separator}text=${encodeURIComponent(`Hello UNDERSCORE CREATIVE LTD,\n\n${details}`)}`;
  whatsappLink.target = "_blank";
  whatsappLink.rel = "noopener noreferrer";
  whatsappLink.textContent = "Send via WhatsApp";

  actions.append(emailLink, whatsappLink);
  form.querySelector(".form-status")?.after(actions);
}

async function submitInquiry(form, event) {
  event.preventDefault();
  if (!form.reportValidity()) return;
  const status = form.querySelector(".form-status");
  const submitButton = form.querySelector('button[type="submit"]');
  const submitLabel = submitButton?.querySelector("[data-submit-label]");
  const originalLabel = submitLabel?.textContent;
  status?.classList.remove("is-success");
  const formData = new FormData(form);
  const projectEnquiry = form.dataset.submissionMode === "project-enquiry";
  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "").trim();
  const phone = String(formData.get("phone") || "").trim();
  const organization = String(formData.get("organization") || "").trim();
  const session = String(formData.get("session") || "").trim();
  const date = String(formData.get("date") || "");
  const location = String(formData.get("location") || "").trim();
  const additionalRequirements = String(formData.get("additionalRequirements") || "").trim();
  const preferredContact = String(formData.get("preferredContact") || "").trim();
  const projectDescription = String(formData.get("message") || "").trim();
  const otherCategoryDescription = String(formData.get("otherCategoryDescription") || "").trim();
  const message = [
    projectDescription,
    session === "Other category" ? `Other service description: ${otherCategoryDescription}` : "",
    projectEnquiry ? `Organization or company: ${organization || "Not provided"}` : "",
    projectEnquiry ? `Service required: ${session}` : "",
    projectEnquiry ? `Preferred date: ${date}` : "",
    projectEnquiry ? `Event or shoot location: ${location}` : "",
    projectEnquiry ? `Additional requirements: ${additionalRequirements || "None provided"}` : "",
    projectEnquiry ? `Preferred contact method: ${preferredContact}` : ""
  ].filter(Boolean).join("\n\n");
  const inquiry = {
    type: form.dataset.inquiryType || (form.id === "contact-form" ? "contact" : "booking"),
    name,
    email,
    phone,
    organization,
    session,
    subject: String(formData.get("subject") || "").trim(),
    date,
    time: String(formData.get("time") || ""),
    location,
    additionalRequirements,
    preferredContact,
    otherCategoryDescription,
    message,
    createdAt: new Date().toISOString()
  };
  if (projectEnquiry) inquiry.subject = `Project enquiry: ${session}`;
  const endpoint = window.STUDIO_CONFIG?.bookingEndpoint;
  if (submitButton) {
    submitButton.disabled = true;
    submitButton.setAttribute("aria-busy", "true");
  }
  if (submitLabel) submitLabel.textContent = "Sending enquiry…";
  if (status) status.textContent = endpoint ? "Sending your note securely…" : "The secure request form is unavailable. Please contact the studio.";
  try {
    if (!endpoint) throw new Error("The secure booking service is not configured.");
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(inquiry)
    });
    const result = await response.json();
    if (!result || typeof result !== "object" || Array.isArray(result)) throw new TypeError("The booking service returned an invalid response.");
    if (!response.ok) {
      const errorMessage = typeof result.error === "string" ? result.error : `The request service responded with ${response.status}.`;
      throw new Error(errorMessage);
    }
    if (result.received !== true) throw new TypeError("The request service did not confirm receipt of the enquiry.");
    form.reset();
    showInquiryDeliveryLinks(form, inquiry);
    const confirmed = result.confirmationEmailSent === true;
    const confirmationMessage = projectEnquiry
      ? "Enquiry received. This is a request for availability and a quotation, not a confirmed booking. The studio will follow up using your preferred contact method."
      : confirmed
        ? "Your request is in, and a confirmation email is on its way."
        : "Your enquiry has been received. Use Email or WhatsApp below to send it directly to UNDERSCORE CREATIVE LTD.";
    if (status) {
      status.textContent = confirmationMessage;
      status.classList.add("is-success");
    }
    const toastMessage = projectEnquiry
      ? "Enquiry received. No booking has been confirmed."
      : confirmed
        ? "Request received. Check your inbox for confirmation."
        : result.confirmationEmailFailed === true
          ? "Request received, but confirmation email delivery failed."
          : "Your request has reached the studio.";
    showToast(toastMessage);
  } catch (error) {
    console.error("Could not submit the photography inquiry.", error);
    if (status) {
      status.classList.remove("is-success");
      const message = error instanceof TypeError
        ? "The request service is unavailable or returned an unexpected response. Please try again or email the studio."
        : error instanceof SyntaxError
          ? "The request service returned an unexpected response. Please try again or email the studio."
          : error instanceof Error
            ? `We couldn’t send your enquiry: ${error.message}`
            : "We couldn’t send your enquiry. Please try again or email the studio.";
      status.textContent = `${message} You can also contact ${window.STUDIO_CONFIG?.contactEmail || "the studio"}.`;
    }
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.removeAttribute("aria-busy");
    }
    if (submitLabel && originalLabel) submitLabel.textContent = originalLabel;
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
  if (event.key === "Escape") {
    event.preventDefault();
    closeDialog(imageDialog);
    return;
  }
  if (event.key === "ArrowLeft") {
    event.preventDefault();
    showGalleryImage(activeImageIndex - 1);
  }
  if (event.key === "ArrowRight") {
    event.preventDefault();
    showGalleryImage(activeImageIndex + 1);
  }
});
