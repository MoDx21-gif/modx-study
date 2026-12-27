// MoDx Study - Main Application Logic
// Handles RTL, Theme, Accordion, Search, and Performance

document.addEventListener('DOMContentLoaded', () => {
  // --- 1. Initialize Direction & Theme ---
  const htmlEl = document.documentElement;
  const lang = htmlEl.getAttribute('lang') || 'ar';
  
  // Set RTL/LTR based on lang
  htmlEl.dir = (lang === 'ar' || lang === 'ar-AE' || lang === 'ar-SA') ? 'rtl' : 'ltr';
  htmlEl.textAlign = (lang === 'ar' || lang === 'ar-AE' || lang === 'ar-SA') ? 'right' : 'left';

  // Theme toggle (simple)
  const themeToggle = document.getElementById('theme-toggle');
  if (themeToggle) {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const savedTheme = localStorage.getItem('modx-theme');
    const systemIsDark = prefersDark && !savedTheme;
    const userSavedDark = savedTheme === 'dark';
    const isDark = systemIsDark || userSavedDark;
    
    document.body.classList.toggle('dark-mode', isDark);
    themeToggle.innerHTML = isDark ? '☀️' : '🌙';
    
    themeToggle.addEventListener('click', () => {
      document.body.classList.toggle('dark-mode');
      const newDark = document.body.classList.contains('dark-mode');
      localStorage.setItem('modx-theme', newDark ? 'dark' : 'light');
      themeToggle.innerHTML = newDark ? '☀️' : '🌙';
    });
  }

  // --- 2. Initialize Accordion Component ---
  // Select all accordions
  const accordions = document.querySelectorAll('.accordion');
  
  accordions.forEach(accordion => {
    const title = accordion.querySelector('.accordion-title');
    const content = accordion.querySelector('.accordion-content');
    
    if (!title || !content) return;

    // Click handler
    title.addEventListener('click', () => {
      // Toggle active class on the accordion button
      accordion.classList.toggle('active');
      
      // Toggle content visibility
      if (accordion.classList.contains('active')) {
        // Open: set max-height to content's natural height
        content.style.maxHeight = content.scrollHeight + 'px';
      } else {
        // Close: reset maxHeight
        content.style.maxHeight = '0';
      }
    });
  });

  // --- 3. Accessible Focus Management for Accordions ---
  // Ensure keyboard accessibility (Enter/Space to toggle)
  const focusableAccordions = document.querySelectorAll('.accordion');
  focusableAccordions.forEach(acc => {
    const title = acc.querySelector('.accordion-title');
    if (!title) return;
    
    title.setAttribute('role', 'button');
    title.setAttribute('aria-expanded', 'false');
    title.setAttribute('aria-controls', `accordion-content-${acc.id}`);
    
    title.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        acc.classList.toggle('active');
        const isOpen = acc.classList.contains('active');
        title.setAttribute('aria-expanded', isOpen);
        
        // Announce state change
        const announce = document.querySelector('.aria-live') || (() => {
          const el = document.createElement('div');
          el.className = 'aria-live';
          el.setAttribute('role', 'status');
          el.setAttribute('aria-live', 'polite');
          el.style.cssText = 'position:absolute; left:-9999px; top:-9999px;';
          document.body.appendChild(el);
          return el;
        })();
        announce.textContent = isOpen ? 'فتح العنصر' : 'إغلاق العنصر';
      }
    });
  });

  // --- 4. Simple Search Functionality (Unobtrusive) ---
  const setupSearch = () => {
    // Only initialize if we have search-relevant elements
    const searchContainer = document.querySelector('.search-container');
    if (!searchContainer) return;
    
    const input = searchContainer.querySelector('input');
    if (!input) return;
    
    input.addEventListener('input', (e) => {
      const query = e.target.value.toLowerCase().trim();
      if (query.length < 2) {
        // Show all
        document.querySelectorAll('.accordion, .card').forEach(el => {
          el.style.display = 'block';
        });
        return;
      }
      
      document.querySelectorAll('.accordion, .card').forEach(el => {
        const text = el.textContent.toLowerCase();
        el.style.display = text.includes(query) ? 'block' : 'none';
      });
    });
  };

  setupSearch();

  // --- 5. Announce to Screen Readers ---
  const announce = (message) => {
    const ariaLive = document.querySelector('.aria-live');
    if (!ariaLive) {
      const el = document.createElement('div');
      el.className = 'aria-live';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      el.style.cssText = 'position:absolute; left:-9999px; top:-9999px;';
      document.body.appendChild(el);
    }
    // Avoid spamming the live region
    const lastAnnounce = ariaLastAnnounce;
    if (lastAnnounce !== message) {
      ariaLive.textContent = message;
    }
  };

  // Initial welcome announcement (only once per session)
  sessionStorage.setItem('modxWelcomeed', '1');
  announce('مرحباً بك في منصة مودكس ستدي');

  // --- 5. Performance: Lazy Load Images (if any added later) ---
  // Intersection Observer for images if added later
  if ('IntersectionObserver' in window) {
    const lazyImages = document.querySelectorAll('img[data-src]');
    const imageObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const img = entry.target;
          img.src = img.dataset.src;
          img.removeAttribute('data-src');
          observer.unobserve(img);
        }
      });
    });
    lazyImages.forEach(img => imageObserver.observe(img));
  }
});