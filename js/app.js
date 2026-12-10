/**
 * CinéScope — App
 * External data: TVmaze API (https://www.tvmaze.com/api)
 * Persistence:   localStorage (favorites) + Nodemailer (contact)
 */
(() => {
  'use strict';

  // --------------------------------------------------
  // Config
  // --------------------------------------------------
  const TVMAZE = 'https://api.tvmaze.com';
  const CONTACT_API = '/api/contact';
  const LS_KEY = 'cinescope_favorites_v1';
  const THEME_KEY = 'cinescope_theme';

  // --------------------------------------------------
  // State
  // --------------------------------------------------
  const state = {
    allShows: [],        // catalog (from browse pages)
    viewShows: [],       // currently displayed list (after filter/sort)
    searchResults: null, // null = not searching; [] = search active
    query: '',
    genre: 'all',
    sort: 'rating',
    page: 0,             // TVmaze browse page index
    loading: false,
    favorites: loadLocalFavs(), // { favorite: {id: show}, watchlist: {id: show} }
    activeFavTab: 'favorite',
    modalShow: null,
    _observed: new WeakSet(),
  };

  // --------------------------------------------------
  // DOM
  // --------------------------------------------------
  const $ = (id) => document.getElementById(id);
  const dom = {
    header: $('site-header'),
    searchForm: $('search-form'),
    searchInput: $('search-input'),
    grid: $('shows-grid'),
    statusBar: $('status-bar'),
    resultCount: $('result-count'),
    resultPill: $('result-pill'),
    statResults: $('stat-results'),
    browseHeading: $('browse-heading'),
    browseSubtitle: $('browse-subtitle'),
    loadMore: $('load-more'),
    sortSelect: $('sort-select'),
    filters: $('genre-filters'),
    heroBackdrop: $('hero-backdrop-image'),
    featuredPoster: $('featured-poster'),
    featuredGenre: $('featured-genre'),
    featuredTitle: $('featured-title'),
    featuredRating: $('featured-rating'),
    featuredSummary: $('featured-summary'),
    featuredMore: $('featured-more'),
    favGrid: $('favorites-grid'),
    favEmpty: $('favorites-empty'),
    favCount: $('fav-count'),
    modal: $('detail-modal'),
    modalBackdrop: $('modal-backdrop'),
    modalClose: $('modal-close'),
    modalPoster: $('modal-poster'),
    modalPosterFallback: $('modal-poster-fallback'),
    modalGenres: $('modal-genres'),
    modalTitle: $('modal-title'),
    modalMeta: $('modal-meta'),
    modalRating: $('modal-rating'),
    modalSummary: $('modal-summary'),
    modalFavBtn: $('modal-fav-btn'),
    modalFavLabel: $('modal-fav-label'),
    modalWatchBtn: $('modal-watch-btn'),
    modalWatchLabel: $('modal-watch-label'),
    modalOfficial: $('modal-official'),
    modalDbNote: $('modal-db-note'),
    toastWrap: $('toast-wrap'),
    themeToggle: $('theme-toggle'),
    themeIconMoon: $('theme-icon-moon'),
    themeIconSun: $('theme-icon-sun'),
    randomBtn: $('random-btn'),
    contactForm: $('contact-form'),
    contactStatus: $('contact-status'),
    contactSubmit: $('contact-submit'),
    searchKbd: $('search-kbd'),
    clearFilters: $('clear-filters'),
    backToTop: $('back-to-top'),
    navIndicator: $('nav-indicator'),
    modalCinemaBg: $('modal-cinema-bg'),
  };

  // --------------------------------------------------
  // Utilities
  // --------------------------------------------------
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function stripHtml(html) {
    const tmp = document.createElement('div');
    tmp.innerHTML = html || '';
    return (tmp.textContent || tmp.innerText || '').trim();
  }

  function truncate(str, n) {
    const s = String(str || '').trim();
    if (s.length <= n) return s;
    return s.slice(0, n - 1).trimEnd() + '…';
  }

  function yearOf(dateStr) {
    if (!dateStr) return '—';
    const y = String(dateStr).slice(0, 4);
    return /^\d{4}$/.test(y) ? y : '—';
  }

  function ratingOf(show) {
    const r = show && show.rating && typeof show.rating.average === 'number' ? show.rating.average : null;
    return r;
  }

  function ratingLabel(show) {
    const r = ratingOf(show);
    return r ? r.toFixed(1) : 'N/A';
  }

  function posterOf(show) {
    if (!show) return null;
    if (show.image) return show.image.original || show.image.medium || null;
    if (show.image_url) return show.image_url;
    return null;
  }

  function thumbOf(show) {
    if (!show) return null;
    if (show.image) return show.image.medium || show.image.original || null;
    if (show.image_url) return show.image_url;
    return null;
  }

  function genresOf(show) {
    if (Array.isArray(show.genres)) return show.genres;
    if (typeof show.genres === 'string' && show.genres.trim()) {
      return show.genres.split(',').map(s => s.trim()).filter(Boolean);
    }
    return [];
  }

  function primaryGenre(show) {
    const g = genresOf(show);
    return g[0] || 'Série';
  }

  function debounce(fn, delay) {
    let t = null;
    return (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), delay);
    };
  }

  function isSaved(showId, status) {
    return !!(state.favorites[status] && state.favorites[status][showId]);
  }

  function favCount() {
    return Object.keys(state.favorites.favorite || {}).length;
  }

  function showToPayload(show, status) {
    return {
      show_id: show.id,
      name: show.name || 'Sans titre',
      image_url: thumbOf(show),
      genres: genresOf(show).join(', '),
      rating: ratingOf(show),
      premiered: show.premiered || null,
      summary: stripHtml(show.summary || ''),
      status: status,
    };
  }

  function storedToShow(item) {
    return {
      id: Number(item.show_id),
      name: item.name,
      image: item.image_url ? { medium: item.image_url, original: item.image_url } : null,
      genres: typeof item.genres === 'string' ? item.genres.split(',').map(s => s.trim()).filter(Boolean) : [],
      rating: { average: item.rating !== null && item.rating !== undefined && item.rating !== '' ? Number(item.rating) : null },
      premiered: item.premiered || null,
      summary: item.summary || '',
      _fromDb: true,
    };
  }

  // --------------------------------------------------
  // Local storage fallback
  // --------------------------------------------------
  function loadLocalFavs() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return { favorite: {}, watchlist: {} };
      const parsed = JSON.parse(raw);
      return {
        favorite: parsed.favorite && typeof parsed.favorite === 'object' ? parsed.favorite : {},
        watchlist: parsed.watchlist && typeof parsed.watchlist === 'object' ? parsed.watchlist : {},
      };
    } catch (_) {
      return { favorite: {}, watchlist: {} };
    }
  }

  function persistLocalFavs() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(state.favorites));
    } catch (_) { /* ignore quota */ }
  }

  // --------------------------------------------------
  // TVmaze
  // --------------------------------------------------
  async function fetchShowsPage(page) {
    const res = await fetch(`${TVMAZE}/shows?page=${encodeURIComponent(page)}`);
    if (!res.ok) throw new Error('TVmaze HTTP ' + res.status);
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  }

  async function searchShows(query) {
    const res = await fetch(`${TVMAZE}/search/shows?q=${encodeURIComponent(query)}`);
    if (!res.ok) throw new Error('TVmaze HTTP ' + res.status);
    const data = await res.json();
    // search returns [{score, show}]
    return Array.isArray(data) ? data.map(x => x.show).filter(Boolean) : [];
  }

  // --------------------------------------------------
  // Rendering: status / toasts
  // --------------------------------------------------
  function setStatus(kind, message) {
    if (!message) {
      dom.statusBar.innerHTML = '';
      return;
    }
    const iconMap = {
      info: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
      error: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
      warn: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    };
    dom.statusBar.innerHTML =
      `<div class="status-msg status-msg--${kind}">
        <span class="status-msg__icon">${iconMap[kind] || iconMap.info}</span>
        <span>${message}</span>
      </div>`;
  }

  function showToast(message, type) {
    const t = document.createElement('div');
    t.className = `toast toast--${type || 'info'}`;
    const iconOk = '<svg class="toast__icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#22C55E" stroke-width="1.8" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';
    const iconErr = '<svg class="toast__icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#EF4444" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>';
    t.innerHTML = (type === 'error' ? iconErr : iconOk) + `<span>${escapeHtml(message)}</span>`;
    dom.toastWrap.appendChild(t);
    setTimeout(() => { t.remove(); }, 3000);
  }

  function setLoading(isLoading) {
    state.loading = isLoading;
    dom.resultPill.classList.toggle('is-loading', isLoading);
    dom.loadMore.disabled = isLoading;
  }

  // --------------------------------------------------
  // Rendering: hero
  // --------------------------------------------------
  function renderHero(show) {
    if (!show) return;
    const bg = posterOf(show);
    if (bg) {
      dom.heroBackdrop.style.backgroundImage = `url('${bg.replace(/'/g, "%27")}')`;
      // mark loaded after a tick so transition applies
      requestAnimationFrame(() => dom.heroBackdrop.classList.add('is-loaded'));
    }

    // Featured card
    dom.featuredPoster.innerHTML = '';
    dom.featuredPoster.classList.remove('skeleton');
    const thumb = thumbOf(show);
    if (thumb) {
      const img = document.createElement('img');
      img.src = thumb;
      img.alt = `Affiche de ${show.name || 'la série'}`;
      img.loading = 'eager';
      img.decoding = 'async';
      dom.featuredPoster.appendChild(img);
    } else {
      dom.featuredPoster.innerHTML = fallbackPosterMarkup(show.name);
    }

    dom.featuredGenre.textContent = genresOf(show).slice(0, 2).join(' · ') || 'Série';
    dom.featuredTitle.textContent = show.name || '—';
    dom.featuredRating.innerHTML = ratingStarsHtml(ratingOf(show), true);
    dom.featuredSummary.textContent = truncate(stripHtml(show.summary) || 'Aucun résumé disponible.', 180);
    dom.featuredMore.disabled = false;
    dom.featuredMore.onclick = () => openModal(show);
  }

  function fallbackPosterMarkup(name) {
    const label = escapeHtml(truncate(name || 'Sans titre', 28));
    return `<div class="featured-card__poster" style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:10px;color:#52525B;background:linear-gradient(180deg,#1C1C22,#111114);padding:16px;text-align:center;">
      <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/></svg>
      <span style="font-size:10px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#71717A;">${label}</span>
    </div>`;
  }

  function ratingStarsHtml(rating, showLabel) {
    if (rating === null || rating === undefined) {
      return `<span class="rating-badge__label" style="color:#A1A1AA;font-size:13px;">Non noté</span>`;
    }
    const full = Math.round((rating / 10) * 5); // 0-5
    let stars = '';
    for (let i = 1; i <= 5; i++) {
      stars += `<span style="color:${i <= full ? '#FBBF24' : '#3F3F46'}">★</span>`;
    }
    const label = showLabel
      ? `<span style="font-size:13px;font-weight:700;color:#F8FAFC;margin-left:6px;">${rating.toFixed(1)}</span><span style="font-size:12px;color:#A1A1AA;">/ 10</span>`
      : '';
    return `<span aria-label="Note ${rating.toFixed(1)} sur 10" style="display:inline-flex;align-items:center;gap:2px;">${stars}${label}</span>`;
  }
  // --------------------------------------------------
  // Rendering: grid
  // --------------------------------------------------
  function skeletonCards(count) {
    let html = '';
    for (let i = 0; i < count; i++) {
      html += `
        <article class="movie-card movie-card--skeleton" aria-hidden="true">
          <div class="movie-card__poster-wrap"></div>
          <div class="movie-card__body">
            <div class="skel-line skel-line--sm"></div>
            <div class="skel-line skel-line--lg"></div>
            <div class="skel-line skel-line--md"></div>
          </div>
        </article>`;
    }
    return html;
  }

  function cardHtml(show) {
    const id = show.id;
    const name = escapeHtml(show.name || 'Sans titre');
    const genre = escapeHtml(primaryGenre(show));
    const year = escapeHtml(yearOf(show.premiered));
    const rating = ratingOf(show);
    const ratingText = rating ? rating.toFixed(1) : '—';
    const thumb = thumbOf(show);
    const saved = isSaved(id, 'favorite');
    const poster = thumb
      ? `<img class="movie-card__poster" src="${escapeHtml(thumb)}" alt="Affiche de ${name}" loading="lazy" decoding="async">`
      : `<div class="movie-card__poster-fallback" aria-hidden="true">
           <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="2" y="2" width="20" height="20" rx="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/></svg>
           <span>${name}</span>
         </div>`;

    return `
      <article class="movie-card" data-id="${id}" tabindex="0" role="button" aria-label="Voir la fiche de ${name}">
        <div class="movie-card__poster-wrap">
          ${poster}
          <div class="movie-card__top">
            <span class="badge-rating" aria-label="Note ${escapeHtml(ratingText)} sur 10">
              <svg class="badge-rating__star" width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
              ${escapeHtml(ratingText)}
            </span>
            <button class="card-fav-btn ${saved ? 'is-saved' : ''}" data-fav-id="${id}" aria-label="${saved ? 'Retirer des favoris' : 'Ajouter aux favoris'}" aria-pressed="${saved ? 'true' : 'false'}" title="${saved ? 'Retirer des favoris' : 'Ajouter aux favoris'}">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
              </svg>
            </button>
          </div>
          <div class="movie-card__overlay" aria-hidden="true">
            <span class="movie-card__overlay-hint">Voir la fiche
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
            </span>
          </div>
        </div>
        <div class="movie-card__body">
          <p class="movie-card__genre" title="${genre}">${genre}</p>
          <h3 class="movie-card__title" title="${name}">${name}</h3>
          <div class="movie-card__meta">
            <span>${year}</span>
            <span class="movie-card__dot" aria-hidden="true"></span>
            <span>${rating ? '★ ' + rating.toFixed(1) : 'Non noté'}</span>
          </div>
        </div>
      </article>`;
  }

  function renderGrid(shows) {
    if (!shows || shows.length === 0) {
      dom.grid.innerHTML = ''
        + '<div class="empty-state is-visible" style="grid-column:1/-1; display:flex;">'
        + '  <div class="empty-state__icon" aria-hidden="true">'
        + '    <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>'
        + '  </div>'
        + '  <h3 class="empty-state__title">Aucun résultat</h3>'
        + '  <p class="empty-state__text">Essayez un autre titre, un autre genre ou réinitialisez les filtres.</p>'
        + '  <button class="btn btn--outline" type="button" id="reset-filters-btn">Réinitialiser</button>'
        + '</div>';
      const reset = document.getElementById('reset-filters-btn');
      if (reset) reset.addEventListener('click', resetBrowse);
      syncClearFilters();
      return;
    }
    dom.grid.innerHTML = shows.map(cardHtml).join('');
    revealCards(dom.grid);
    syncClearFilters();
  }

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function revealCards(container) {
    if (!container) return;
    const cards = Array.from(container.querySelectorAll('.movie-card'));
    if (!cards.length) return;
    if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
      cards.forEach((c) => {
        c.classList.add('is-visible');
        c.style.transitionDelay = '';
      });
      return;
    }
    cards.forEach((card, i) => {
      if (!card.classList.contains('card-reveal') && !card.classList.contains('is-visible')) {
        card.classList.add('card-reveal');
        card.style.transitionDelay = Math.min(i, 12) * 35 + 'ms';
      }
    });
    if (!revealCards._io) {
      revealCards._io = new IntersectionObserver((entries, obs) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const el = entry.target;
            el.classList.add('is-visible');
            // clear stagger delay after reveal so hover stays snappy
            window.setTimeout(() => { el.style.transitionDelay = ''; }, 450);
            obs.unobserve(el);
          }
        });
      }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });
    }
    cards.forEach((card) => {
      if (!card.classList.contains('is-visible')) revealCards._io.observe(card);
    });
  }

  function syncClearFilters() {
    const btn = dom.clearFilters || document.getElementById('clear-filters');
    if (!btn) return;
    const hasQuery = !!(dom.searchInput && dom.searchInput.value.trim());
    const active = hasQuery || state.searchResults !== null || state.genre !== 'all' || state.sort !== 'rating';
    btn.classList.toggle('is-visible', active);
  }

  function getSourceShows() {
    return state.searchResults !== null ? state.searchResults : state.allShows;
  }

  function applyFiltersAndRender() {
    if (dom.grid && !prefersReducedMotion()) {
      dom.grid.classList.add('is-filtering');
      requestAnimationFrame(() => dom.grid.classList.remove('is-filtering'));
    }
    let list = getSourceShows().slice();

    // genre
    if (state.genre !== 'all') {
      list = list.filter(show => genresOf(show).some(g => g.toLowerCase() === state.genre.toLowerCase()));
    }

    // sort
    if (state.sort === 'rating') {
      list.sort((a, b) => (ratingOf(b) ?? -1) - (ratingOf(a) ?? -1));
    } else if (state.sort === 'date') {
      list.sort((a, b) => String(b.premiered || '').localeCompare(String(a.premiered || '')));
    } else if (state.sort === 'name') {
      list.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'fr'));
    }

    state.viewShows = list;
    renderGrid(list);
    dom.resultCount.textContent = String(list.length);
    dom.statResults.textContent = String(getSourceShows().length);

    // Load-more visibility: only in browse mode (no search) and when not filtering down to nothing
    const inSearch = state.searchResults !== null;
    dom.loadMore.hidden = inSearch;
  }
  // --------------------------------------------------
  // Browse / search flows
  // --------------------------------------------------
  async function loadInitialShows() {
    setLoading(true);
    dom.grid.innerHTML = skeletonCards(10);
    setStatus('info', 'Chargement des tendances depuis TVmaze…');
    try {
      const shows = await fetchShowsPage(0);
      state.allShows = shows;
      state.page = 0;
      setStatus('', '');
      dom.browseSubtitle.textContent = 'Les séries les mieux notées, sélectionnées pour vous.';
      applyFiltersAndRender();
      // pick featured: highest rated with image
      const featured = pickFeatured(shows);
      renderHero(featured);
    } catch (err) {
      console.error(err);
      dom.grid.innerHTML = '';
      setStatus('error', "Impossible de charger les données depuis TVmaze. Vérifiez votre connexion puis réessayez.");
      dom.resultCount.textContent = '0';
      dom.statResults.textContent = '—';
      showToast('Erreur de chargement des données.', 'error');
    } finally {
      setLoading(false);
    }
  }

  function pickFeatured(shows) {
    const withImage = shows.filter(s => posterOf(s) && ratingOf(s));
    withImage.sort((a, b) => (ratingOf(b) || 0) - (ratingOf(a) || 0));
    return withImage[0] || shows[0] || null;
  }

  async function loadMoreShows() {
    if (state.loading || state.searchResults !== null) return;
    setLoading(true);
    const nextPage = state.page + 1;
    dom.loadMore.querySelector('span').textContent = 'Chargement…';
    try {
      const shows = await fetchShowsPage(nextPage);
      if (shows.length === 0) {
        dom.loadMore.hidden = true;
        showToast('Vous avez atteint la fin du catalogue.', 'info');
        return;
      }
      // merge by id
      const known = new Set(state.allShows.map(s => s.id));
      const fresh = shows.filter(s => !known.has(s.id));
      state.allShows = state.allShows.concat(fresh);
      state.page = nextPage;
      applyFiltersAndRender();
      showToast(`${fresh.length} titres ajoutés.`, 'success');
    } catch (err) {
      console.error(err);
      showToast('Impossible de charger plus de titres.', 'error');
    } finally {
      setLoading(false);
      dom.loadMore.querySelector('span').textContent = 'Charger plus';
    }
  }

  async function runSearch(query) {
    const q = String(query || '').trim();
    state.query = q;

    if (!q) {
      clearSearch();
      return;
    }

    setLoading(true);
    dom.grid.innerHTML = skeletonCards(10);
    setStatus('info', `Recherche de « ${escapeHtml(q)} » sur TVmaze…`);
    dom.browseHeading.innerHTML = `Résultats pour <span class="text-muted">« ${escapeHtml(q)} »</span>`;
    dom.browseSubtitle.textContent = `Titres correspondant à votre recherche.`;
    try {
      const results = await searchShows(q);
      state.searchResults = results;
      setStatus('', '');
      applyFiltersAndRender();
      if (results.length === 0) {
        setStatus('warn', `Aucun titre trouvé pour « ${escapeHtml(q)} ». Essayez un autre mot-clé.`);
      }
    } catch (err) {
      console.error(err);
      state.searchResults = [];
      dom.grid.innerHTML = '';
      setStatus('error', "La recherche a échoué. Vérifiez votre connexion et réessayez.");
      dom.resultCount.textContent = '0';
    } finally {
      setLoading(false);
    }
  }

  function clearSearch() {
    state.query = '';
    state.searchResults = null;
    dom.searchInput.value = '';
    dom.browseHeading.innerHTML = `Tendances <span class="text-muted">&amp; découvertes</span>`;
    dom.browseSubtitle.textContent = 'Les séries les mieux notées, sélectionnées pour vous.';
    setStatus('', '');
    applyFiltersAndRender();
  }

  function resetBrowse() {
    state.genre = 'all';
    state.sort = 'rating';
    dom.sortSelect.value = 'rating';
    dom.filters.querySelectorAll('.filter-chip').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.genre === 'all');
    });
    clearSearch();
  }
  // --------------------------------------------------
  // Modal
  // --------------------------------------------------
  function openModal(show) {
    if (!show) return;
    state.modalShow = show;
    const name = show.name || 'Sans titre';
    const genres = genresOf(show);
    const year = yearOf(show.premiered);
    const rating = ratingOf(show);
    const summary = stripHtml(show.summary) || 'Aucun résumé disponible pour ce titre.';
    const official = show.officialSite || show.url || null;
    const lang = show.language || null;
    const status = show.status || null;
    const network = (show.network && show.network.name) || (show.webChannel && show.webChannel.name) || null;

    // poster
    const posterUrl = posterOf(show);
    const bgUrl = (show.image && (show.image.original || show.image.medium)) || posterUrl;
    if (dom.modalCinemaBg) {
      dom.modalCinemaBg.style.backgroundImage = bgUrl ? "url('" + String(bgUrl).replace(/'/g, "\\'") + "')" : 'none';
    }
    if (posterUrl) {
      dom.modalPoster.src = posterUrl;
      dom.modalPoster.alt = 'Affiche de ' + name;
      dom.modalPoster.classList.remove('is-hidden');
      dom.modalPosterFallback.classList.remove('is-visible');
    } else {
      dom.modalPoster.removeAttribute('src');
      dom.modalPoster.alt = '';
      dom.modalPoster.classList.add('is-hidden');
      dom.modalPosterFallback.classList.add('is-visible');
    }

    dom.modalGenres.textContent = genres.length ? genres.join(' · ') : 'Série';
    dom.modalTitle.textContent = name;

    // meta
    const metaParts = [];
    if (year !== '—') metaParts.push(`<span class="modal__meta-item">${escapeHtml(year)}</span>`);
    if (lang) metaParts.push(`<span class="modal__meta-item">${escapeHtml(lang)}</span>`);
    if (network) metaParts.push(`<span class="modal__meta-item">${escapeHtml(network)}</span>`);
    if (status) metaParts.push(`<span class="modal__meta-item">${escapeHtml(status)}</span>`);
    dom.modalMeta.innerHTML = metaParts.join('<span aria-hidden="true" style="color:#52525B">•</span>');

    // rating
    if (rating !== null) {
      dom.modalRating.innerHTML = `
        <div class="rating-badge">
          <span class="rating-badge__stars" aria-hidden="true">${renderStarsInline(rating)}</span>
          <span class="rating-badge__score">${rating.toFixed(1)}</span>
          <span class="rating-badge__label">/ 10</span>
        </div>`;
    } else {
      dom.modalRating.innerHTML = `<span style="font-size:14px;color:#A1A1AA;">Non noté</span>`;
    }

    dom.modalSummary.textContent = summary;

    // actions
    syncModalFavButtons(show);

    if (official) {
      dom.modalOfficial.href = official;
      dom.modalOfficial.style.display = '';
    } else {
      dom.modalOfficial.href = '#';
      dom.modalOfficial.style.display = 'none';
    }

    dom.modalDbNote.textContent = '';
    dom.modalDbNote.className = 'modal__db-note';

    // animate content
    const body = dom.modal.querySelector('.modal__body');
    if (body && !prefersReducedMotion()) {
      body.classList.remove('modal__content-reveal');
      void body.offsetWidth;
      body.classList.add('modal__content-reveal');
    }

    // open
    dom.modal.classList.add('is-open');
    dom.modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    // focus close
    requestAnimationFrame(() => dom.modalClose.focus({ preventScroll: true }));
  }

  function closeModal() {
    dom.modal.classList.remove('is-open');
    dom.modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    state.modalShow = null;
  }

  function renderStarsInline(rating) {
    const full = Math.round((rating / 10) * 5);
    let out = '';
    for (let i = 1; i <= 5; i++) out += i <= full ? '★' : '☆';
    return out;
  }

  function syncModalFavButtons(show, animate) {
    const id = show.id;
    const savedFav = isSaved(id, 'favorite');
    const savedWatch = isSaved(id, 'watchlist');

    dom.modalFavBtn.classList.toggle('is-saved', savedFav);
    dom.modalFavLabel.textContent = savedFav ? 'Retirer des favoris' : 'Ajouter aux favoris';
    dom.modalFavBtn.setAttribute('aria-pressed', savedFav ? 'true' : 'false');

    dom.modalWatchBtn.classList.toggle('is-saved', savedWatch);
    dom.modalWatchLabel.textContent = savedWatch ? 'Retirer de la liste' : 'À voir plus tard';
    dom.modalWatchBtn.setAttribute('aria-pressed', savedWatch ? 'true' : 'false');

    if (animate) {
      [dom.modalFavBtn, dom.modalWatchBtn].forEach(btn => {
        btn.classList.remove('just-toggled');
        void btn.offsetWidth;
        btn.classList.add('just-toggled');
      });
    }
  }

  function setModalNote(msg, kind) {
    dom.modalDbNote.textContent = msg || '';
    dom.modalDbNote.className = 'modal__db-note' + (kind ? ' is-' + kind : '');
  }
  // --------------------------------------------------
  // Favorites
  // --------------------------------------------------
  function updateFavCount(bump) {
    const n = favCount();
    dom.favCount.textContent = String(n);
    dom.favCount.setAttribute('aria-label', n + ' favori' + (n > 1 ? 's' : ''));
    if (bump && dom.favCount) {
      dom.favCount.classList.remove('bump');
      // force reflow
      void dom.favCount.offsetWidth;
      dom.favCount.classList.add('bump');
    }
  }

  function toggleFavorite(show, status) {
    const id = show.id;
    const currentlySaved = isSaved(id, status);
    const bucket = state.favorites[status] || (state.favorites[status] = {});

    if (currentlySaved) {
      delete bucket[id];
      persistLocalFavs();
      updateFavCount(true);
      syncFavUiForShow(id, true);
      renderFavorites();
      showToast(status === 'watchlist' ? 'Retiré de la liste "À voir".' : 'Retiré des favoris.', 'info');
      setModalNote('Favori mis à jour.', 'ok');
      return;
    }

    const payload = showToPayload(show, status);
    bucket[id] = payload;
    persistLocalFavs();
    updateFavCount(true);
    syncFavUiForShow(id, true);
    renderFavorites();
    showToast(status === 'watchlist' ? 'Ajouté à "À voir plus tard".' : 'Ajouté aux favoris', 'success');
    setModalNote('Sauvegardé dans votre navigateur.', 'ok');
  }

  function syncFavUiForShow(showId, animate) {
    // card buttons
    dom.grid.querySelectorAll('[data-fav-id="' + CSS.escape(String(showId)) + '"]').forEach(btn => {
      const saved = isSaved(showId, 'favorite');
      btn.classList.toggle('is-saved', saved);
      btn.setAttribute('aria-pressed', saved ? 'true' : 'false');
      btn.setAttribute('aria-label', saved ? 'Retirer des favoris' : 'Ajouter aux favoris');
      btn.title = saved ? 'Retirer des favoris' : 'Ajouter aux favoris';
      if (animate) {
        btn.classList.remove('just-toggled');
        void btn.offsetWidth;
        btn.classList.add('just-toggled');
      }
    });
    // modal
    if (state.modalShow && state.modalShow.id === showId) {
      syncModalFavButtons(state.modalShow, animate);
    }
  }

  function renderFavorites() {
    const status = state.activeFavTab;
    const map = state.favorites[status] || {};
    const items = Object.values(map)
      .map(storedToShow)
      .sort((a, b) => String(b.name || '').localeCompare(String(a.name || '')) ? 0 : 0);

    // keep insertion order by created_at desc if present
    const rawItems = Object.values(map);
    rawItems.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    const shows = rawItems.map(storedToShow);

    if (shows.length === 0) {
      dom.favGrid.innerHTML = '';
      dom.favEmpty.classList.add('is-visible');
      dom.favEmpty.querySelector('.empty-state__title').textContent =
        status === 'watchlist' ? 'Aucun titre à voir plus tard' : "Aucun favori pour l'instant";
      dom.favEmpty.querySelector('.empty-state__text').textContent =
        status === 'watchlist'
          ? 'Ajoutez des titres à votre liste "À voir" depuis la fiche d\'un film ou d\'une série.'
          : 'Cliquez sur le cœur d\'un titre pour l\'ajouter ici. Vos favoris sont sauvegardés dans votre navigateur.';
      return;
    }

    dom.favEmpty.classList.remove('is-visible');
    // render with remove button overlay instead of fav heart
    dom.favGrid.innerHTML = shows.map(show => favCardHtml(show, status)).join('');
    revealCards(dom.favGrid);
  }

  function favCardHtml(show, status) {
    const id = show.id;
    const name = escapeHtml(show.name || 'Sans titre');
    const genre = escapeHtml(primaryGenre(show));
    const year = escapeHtml(yearOf(show.premiered));
    const rating = ratingOf(show);
    const ratingText = rating ? rating.toFixed(1) : '—';
    const thumb = thumbOf(show);
    const poster = thumb
      ? `<img class="movie-card__poster" src="${escapeHtml(thumb)}" alt="Affiche de ${name}" loading="lazy" decoding="async">`
      : `<div class="movie-card__poster-fallback" aria-hidden="true">
           <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="2" y="2" width="20" height="20" rx="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/></svg>
           <span>${name}</span>
         </div>`;

    return `
      <article class="movie-card" data-fav-card-id="${id}" data-fav-status="${escapeHtml(status)}" tabindex="0" role="button" aria-label="Voir la fiche de ${name}">
        <div class="movie-card__poster-wrap">
          ${poster}
          <div class="movie-card__top">
            <span class="badge-rating">
              <svg class="badge-rating__star" width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
              ${escapeHtml(ratingText)}
            </span>
            <button class="card-fav-btn is-saved" data-remove-fav-id="${id}" data-remove-status="${escapeHtml(status)}" aria-label="Retirer de la liste" title="Retirer">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>
        </div>
        <div class="movie-card__body">
          <p class="movie-card__genre" title="${genre}">${genre}</p>
          <h3 class="movie-card__title" title="${name}">${name}</h3>
          <div class="movie-card__meta">
            <span>${year}</span>
            <span class="movie-card__dot" aria-hidden="true"></span>
            <span>${rating ? '★ ' + rating.toFixed(1) : 'Non noté'}</span>
          </div>
        </div>
      </article>`;
  }
  // --------------------------------------------------
  // Theme (light/dark) with persistence
  // --------------------------------------------------
  function applyTheme(theme) {
    const t = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem(THEME_KEY, t); } catch (_) {}
    const isDark = t === 'dark';
    if (dom.themeToggle) {
      dom.themeToggle.setAttribute('aria-pressed', isDark ? 'true' : 'false');
      dom.themeToggle.setAttribute('aria-label', isDark ? 'Passer en mode clair' : 'Passer en mode sombre');
      dom.themeToggle.title = isDark ? 'Passer en mode clair' : 'Passer en mode sombre';
    }
    if (dom.themeIconMoon) dom.themeIconMoon.style.display = isDark ? '' : 'none';
    if (dom.themeIconSun) dom.themeIconSun.style.display = isDark ? 'none' : '';
  }

  function initTheme() {
    let saved = 'dark';
    try { saved = localStorage.getItem(THEME_KEY) || 'dark'; } catch (_) {}
    applyTheme(saved);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    applyTheme(current === 'dark' ? 'light' : 'dark');
  }

  // --------------------------------------------------
  // Random pick
  // --------------------------------------------------
  function pickRandom() {
    const pool = (state.allShows && state.allShows.length ? state.allShows : state.viewShows) || [];
    const withImg = pool.filter(s => s && s.id);
    if (!withImg.length) { showToast('Aucun titre chargé pour le moment.', 'error'); return; }
    const show = withImg[Math.floor(Math.random() * withImg.length)];
    openModal(show);
  }

  // --------------------------------------------------
  // Contact / Feedback form (Nodemailer via Node/Express)
  // --------------------------------------------------
  const FEEDBACK_CONFIG = {
    bug: {
      subjectPlaceholder: 'Ex. Le bouton favoris ne répond pas',
      messagePlaceholder: 'Décris le problème, les étapes pour le reproduire et ce que tu attendais...',
      messageHint: 'Précise ce qui se passe, où, et comment reproduire le bug.',
      extraLabel: 'Étapes pour reproduire (optionnel)',
      extraPlaceholder: 'Ex. 1) Ouvrir une fiche 2) Cliquer sur Favori 3) ...',
      showExtra: true,
    },
    suggestion: {
      subjectPlaceholder: 'Ex. Ajouter une recherche avancée',
      messagePlaceholder: 'Quelle amélioration souhaites-tu voir sur CinéScope ?',
      messageHint: 'Explique ton idée et pourquoi elle serait utile.',
      extraLabel: 'Quelle amélioration souhaites-tu voir ? (optionnel)',
      extraPlaceholder: 'Ex. Filtrer par année, langue, note minimale...',
      showExtra: true,
    },
    content_error: {
      subjectPlaceholder: 'Ex. Affiche manquante pour une série',
      messagePlaceholder: 'Indique le titre concerné et l’erreur constatée...',
      messageHint: 'Précise le nom du film/série et ce qui est incorrect.',
      extraLabel: 'Titre du film / série concerné',
      extraPlaceholder: 'Ex. Breaking Bad',
      showExtra: true,
    },
    question: {
      subjectPlaceholder: 'Ex. Comment fonctionne la liste À voir ?',
      messagePlaceholder: 'Pose ta question ici...',
      messageHint: 'Donne un maximum de contexte pour qu’on puisse t’aider.',
      extraLabel: null,
      extraPlaceholder: '',
      showExtra: false,
    },
    review: {
      subjectPlaceholder: 'Ex. Super expérience sur mobile',
      messagePlaceholder: 'Partage ton avis sur CinéScope...',
      messageHint: 'Qu’est-ce que tu as aimé ? Qu’est-ce qu’on peut améliorer ?',
      extraLabel: 'Note / ressenti global (optionnel)',
      extraPlaceholder: 'Ex. Très fluide, design agréable...',
      showExtra: true,
    },
    other: {
      subjectPlaceholder: 'Ex. Prise de contact',
      messagePlaceholder: 'Écris ton message ici...',
      messageHint: 'Décris ta demande avec le plus de détails possible.',
      extraLabel: 'Détail complémentaire (optionnel)',
      extraPlaceholder: 'Toute info utile...',
      showExtra: true,
    },
  };

  function getSelectedFeedbackType() {
    const checked = dom.contactForm ? dom.contactForm.querySelector('input[name="type"]:checked') : null;
    return checked ? checked.value : 'bug';
  }

  function updateFeedbackFormUI() {
    if (!dom.contactForm) return;
    const type = getSelectedFeedbackType();
    const cfg = FEEDBACK_CONFIG[type] || FEEDBACK_CONFIG.other;
    const subject = document.getElementById('contact-subject');
    const message = document.getElementById('contact-message');
    const hint = document.getElementById('message-hint');
    const extraWrap = document.getElementById('field-extra');
    const extraLabel = document.getElementById('contact-extra-label');
    const extraInput = document.getElementById('contact-extra');

    if (subject) subject.placeholder = cfg.subjectPlaceholder;
    if (message) message.placeholder = cfg.messagePlaceholder;
    if (hint) hint.textContent = cfg.messageHint;
    if (extraWrap && extraLabel && extraInput) {
      extraWrap.style.display = cfg.showExtra ? '' : 'none';
      extraLabel.textContent = cfg.extraLabel || 'Détail complémentaire';
      extraInput.placeholder = cfg.extraPlaceholder || '';
      if (!cfg.showExtra) extraInput.value = '';
    }
  }

  async function submitContact(e) {
    e.preventDefault();
    if (!dom.contactForm) return;
    const type = getSelectedFeedbackType();
    const subject = (document.getElementById('contact-subject')?.value || '').trim();
    const page = (document.getElementById('contact-page')?.value || '').trim();
    const extra = (document.getElementById('contact-extra')?.value || '').trim();
    const name = (document.getElementById('contact-name')?.value || '').trim();
    const email = (document.getElementById('contact-email')?.value || '').trim();
    const message = (document.getElementById('contact-message')?.value || '').trim();
    const status = dom.contactStatus;

    if (!name || !subject || !message) {
      status.textContent = 'Le nom, l’objet et la description sont requis.';
      status.className = 'form-status is-error';
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      status.textContent = 'Veuillez entrer un email valide.';
      status.className = 'form-status is-error';
      return;
    }

    dom.contactSubmit.disabled = true;
    status.textContent = 'Envoi en cours…';
    status.className = 'form-status';
    try {
      const res = await fetch(CONTACT_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ type, subject, page, extra, name, email, message }),
      });
      const data = await res.json().catch(() => ({}));
      if (data && data.ok) {
        status.textContent = data.message || 'Message envoyé avec succès. Merci !';
        status.className = 'form-status is-ok';
        dom.contactForm.reset();
        updateFeedbackFormUI();
        showToast('Merci, ton message a bien été envoyé.', 'success');
      } else if (data && data.saved) {
        status.textContent = data.message || 'Message enregistré.';
        status.className = 'form-status is-ok';
        dom.contactForm.reset();
        updateFeedbackFormUI();
        showToast('Message enregistré.', 'success');
      } else {
        throw new Error((data && data.message) || 'Erreur serveur');
      }
    } catch (err) {
      status.textContent = (err && err.message) ? err.message : "Erreur : envoi impossible. Vérifiez la config (.env) et le serveur.";
      status.className = 'form-status is-error';
      showToast('Envoi impossible.', 'error');
    } finally {
      dom.contactSubmit.disabled = false;
    }
  }

  // --------------------------------------------------
  // Events
  // --------------------------------------------------
  function bindEvents() {
    // Header scroll + back-to-top
    const onScroll = () => {
      dom.header.classList.toggle('is-scrolled', window.scrollY > 10);
      if (dom.backToTop) dom.backToTop.classList.toggle('is-visible', window.scrollY > 700);
      syncNavIndicator();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    if (dom.backToTop) {
      dom.backToTop.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      });
    }

    // Search
    dom.searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      runSearch(dom.searchInput.value);
      document.getElementById('tendances').scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    });

    // Live search (debounced) when user types >= 2 chars, reset when cleared
    const debounced = debounce((value) => {
      const q = value.trim();
      if (q.length === 0) { clearSearch(); return; }
      if (q.length < 2) return;
      runSearch(q);
    }, 450);
    dom.searchInput.addEventListener('input', (e) => {
      if (dom.searchForm) dom.searchForm.classList.toggle('has-value', e.target.value.trim().length > 0);
      syncClearFilters();
      debounced(e.target.value);
    });

    // Filters
    dom.filters.addEventListener('click', (e) => {
      const btn = e.target.closest('.filter-chip');
      if (!btn) return;
      state.genre = btn.dataset.genre || 'all';
      dom.filters.querySelectorAll('.filter-chip').forEach(b => b.classList.toggle('is-active', b === btn));
      applyFiltersAndRender();
    });

    // Sort
    dom.sortSelect.addEventListener('change', () => {
      state.sort = dom.sortSelect.value;
      applyFiltersAndRender();
    });

    // Clear filters
    const clearBtn = dom.clearFilters || document.getElementById('clear-filters');
    if (clearBtn) clearBtn.addEventListener('click', resetBrowse);

    // Load more
    dom.loadMore.addEventListener('click', loadMoreShows);

    // Grid click (delegate)
    dom.grid.addEventListener('click', onGridClick);
    dom.grid.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const card = e.target.closest('.movie-card');
        if (!card) return;
        if (e.target.closest('.card-fav-btn')) return;
        e.preventDefault();
        const id = Number(card.dataset.id);
        const show = getSourceShows().find(s => s.id === id);
        if (show) openModal(show);
      }
    });

    // Favorites grid
    dom.favGrid.addEventListener('click', onFavGridClick);
    dom.favGrid.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const card = e.target.closest('.movie-card');
        if (!card || e.target.closest('[data-remove-fav-id]')) return;
        e.preventDefault();
        const id = Number(card.dataset.favCardId);
        const status = card.dataset.favStatus;
        const item = state.favorites[status] && state.favorites[status][id];
        if (item) openModal(storedToShow(item));
      }
    });

    // Fav tabs
    document.querySelectorAll('.fav-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.fav-tab').forEach(t => {
          t.classList.toggle('is-active', t === tab);
          t.setAttribute('aria-selected', t === tab ? 'true' : 'false');
        });
        state.activeFavTab = tab.dataset.favtab || 'favorite';
        renderFavorites();
      });
    });

    // Keyboard shortcut: / focuses search (ignore when typing)
    document.addEventListener('keydown', (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (document.activeElement && document.activeElement.isContentEditable)) return;
      e.preventDefault();
      if (dom.searchInput) {
        dom.searchInput.focus({ preventScroll: false });
        dom.searchInput.select();
      }
    });

    // Modal
    dom.modalClose.addEventListener('click', closeModal);
    dom.modalBackdrop.addEventListener('click', closeModal);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && dom.modal.classList.contains('is-open')) closeModal();
    });

    dom.modalFavBtn.addEventListener('click', () => {
      if (state.modalShow) toggleFavorite(state.modalShow, 'favorite');
    });
    dom.modalWatchBtn.addEventListener('click', () => {
      if (state.modalShow) toggleFavorite(state.modalShow, 'watchlist');
    });

    // Theme toggle
    if (dom.themeToggle) dom.themeToggle.addEventListener('click', toggleTheme);

    // Mobile nav toggle
    const navToggle = document.getElementById('nav-toggle');
    const mainNav = document.getElementById('main-nav');
    const navBurgerIcon = document.getElementById('nav-icon-burger');
    const navCloseIcon = document.getElementById('nav-icon-close');
    const setNavOpen = (open) => {
      if (!mainNav || !navToggle) return;
      mainNav.classList.toggle('is-open', open);
      navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      navToggle.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
      if (navBurgerIcon) navBurgerIcon.style.display = open ? 'none' : '';
      if (navCloseIcon) navCloseIcon.style.display = open ? '' : 'none';
    };
    if (navToggle && mainNav) {
      navToggle.addEventListener('click', () => setNavOpen(!mainNav.classList.contains('is-open')));
      mainNav.querySelectorAll('a.nav__link').forEach((a) => {
        a.addEventListener('click', () => setNavOpen(false));
      });
      document.addEventListener('click', (e) => {
        if (!mainNav.classList.contains('is-open')) return;
        if (mainNav.contains(e.target) || navToggle.contains(e.target)) return;
        setNavOpen(false);
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') setNavOpen(false);
      });
      window.addEventListener('resize', () => {
        if (window.innerWidth > 768) setNavOpen(false);
      });
    }

    // Random
    if (dom.randomBtn) dom.randomBtn.addEventListener('click', pickRandom);

    // Contact
    if (dom.contactForm) {
      dom.contactForm.addEventListener('submit', submitContact);
      dom.contactForm.addEventListener('change', (e) => {
        if (e.target && e.target.name === 'type') updateFeedbackFormUI();
      });
      updateFeedbackFormUI();
    }

    // Nav active on scroll (simple)
    const navLinks = document.querySelectorAll('.nav__link[data-nav]');
    const setActiveNav = () => {
      let current = 'discover';
      const y = window.scrollY + 160;
      const contact = document.getElementById('contact');
      const fav = document.getElementById('favoris');
      const tend = document.getElementById('tendances');
      if (contact && contact.offsetTop <= y) current = 'contact';
      else if (fav && fav.offsetTop <= y) current = 'favorites';
      else if (tend && tend.offsetTop <= y) current = 'trending';
      else current = 'discover';
      navLinks.forEach(a => a.classList.toggle('is-active', a.dataset.nav === current));
    };
    window.addEventListener('scroll', setActiveNav, { passive: true });
    window.addEventListener('resize', () => syncNavIndicator());
    requestAnimationFrame(syncNavIndicator);
    syncClearFilters();
  }

  function syncNavIndicator() {
    const nav = document.getElementById('main-nav');
    const indicator = dom.navIndicator || document.getElementById('nav-indicator');
    if (!nav || !indicator) return;
    const active = nav.querySelector('.nav__link.is-active');
    if (!active) { indicator.style.opacity = '0'; return; }
    const navRect = nav.getBoundingClientRect();
    const rect = active.getBoundingClientRect();
    const left = rect.left - navRect.left + 10;
    const width = Math.max(0, rect.width - 20);
    indicator.style.transform = `translateX(${left}px)`;
    indicator.style.width = width + 'px';
    indicator.style.opacity = '1';
  }

  function onGridClick(e) {
    const favBtn = e.target.closest('[data-fav-id]');
    if (favBtn) {
      e.preventDefault();
      e.stopPropagation();
      const id = Number(favBtn.dataset.favId);
      const show = getSourceShows().find(s => s.id === id);
      if (show) toggleFavorite(show, 'favorite');
      return;
    }
    const card = e.target.closest('.movie-card[data-id]');
    if (!card) return;
    const id = Number(card.dataset.id);
    const show = getSourceShows().find(s => s.id === id);
    if (show) openModal(show);
  }

  function onFavGridClick(e) {
    const removeBtn = e.target.closest('[data-remove-fav-id]');
    if (removeBtn) {
      e.preventDefault();
      e.stopPropagation();
      const id = Number(removeBtn.dataset.removeFavId);
      const status = removeBtn.dataset.removeStatus || 'favorite';
      const item = state.favorites[status] && state.favorites[status][id];
      if (item) {
        const ok = window.confirm(status === 'watchlist' ? 'Retirer ce titre de votre liste "À voir" ?' : 'Retirer ce titre de vos favoris ?');
        if (!ok) return;
        toggleFavorite(storedToShow(item), status);
      }
      return;
    }
    const card = e.target.closest('.movie-card[data-fav-card-id]');
    if (!card) return;
    const id = Number(card.dataset.favCardId);
    const status = card.dataset.favStatus;
    const item = state.favorites[status] && state.favorites[status][id];
    if (item) openModal(storedToShow(item));
  }
  // --------------------------------------------------
  // GitHub stars (optional)
  // --------------------------------------------------
  function formatStars(n) {
    if (typeof n !== 'number' || !isFinite(n)) return '—';
    if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(n);
  }

  async function loadGithubStars() {
    const el = document.getElementById('github-star-count');
    const btn = document.getElementById('github-star-btn');
    if (!el || !btn) return;
    const href = btn.getAttribute('href') || '';
    const match = href.match(/github\.com\/([^\/]+)\/([^\/#?]+)/i);
    if (!match) return;
    const owner = match[1];
    const repo = match[2].replace(/\.git$/i, '');
    try {
      const res = await fetch('https://api.github.com/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo), {
        headers: { 'Accept': 'application/vnd.github+json' }
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (typeof data.stargazers_count === 'number') {
        el.textContent = formatStars(data.stargazers_count);
        el.setAttribute('aria-label', data.stargazers_count + ' stars sur GitHub');
        btn.title = data.stargazers_count + ' stars sur GitHub';
      }
    } catch (_) {
      // keep fallback
      el.textContent = 'GitHub';
    }
  }

  // --------------------------------------------------
  // Init
  // --------------------------------------------------
  async function init() {
    initTheme();
    bindEvents();
    updateFavCount();
    renderFavorites();
    loadGithubStars();
    await loadInitialShows();
    // Refresh grid heart states from local favorites
    if (state.viewShows.length) applyFiltersAndRender();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
