(() => {
  'use strict';
  const grid = document.querySelector('#movies-grid');
  const search = document.querySelector('#movies-search');
  const count = document.querySelector('#movies-count');
  let movies = [];
  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
  const render = () => {
    const query = search.value.trim().toLowerCase();
    const filtered = movies.filter((movie) => !query || [movie.title, ...(movie.genre || []), movie.year, movie.rating].join(' ').toLowerCase().includes(query));
    count.textContent = `${filtered.length} of ${movies.length} films`;
    if (!filtered.length) { grid.innerHTML = '<p class="movies-empty">No films matched your search.</p>'; return; }
    grid.innerHTML = filtered.map((movie) => {
      const source = movie.video_url ? `<video class="movie-player" controls preload="metadata" src="${escapeHTML(movie.video_url)}"></video>` : (movie.embed_url ? `<iframe class="movie-player" loading="lazy" title="${escapeHTML(movie.title)}" src="${escapeHTML(movie.embed_url)}" allowfullscreen></iframe>` : '');
      return `<article class="movie-card"><img class="movie-poster" src="${escapeHTML(movie.image_url || movie.image || movie.big_image_url || movie.big_image)}" alt="${escapeHTML(movie.title)} poster" loading="lazy" /><div class="movie-copy"><h2>${escapeHTML(movie.title)}</h2><div class="movie-meta"><span>${escapeHTML(movie.year)}</span><span>★ ${escapeHTML(movie.rating ?? '')}</span></div><div class="movie-genres">${(movie.genre || []).map((genre) => `<span class="movie-genre">${escapeHTML(genre)}</span>`).join('')}</div><p class="movie-description">${escapeHTML(movie.description)}</p>${source}<div class="movie-actions"><button type="button" data-expand>Details</button>${movie.imdb_link ? `<a href="${escapeHTML(movie.imdb_link)}" target="_blank" rel="noopener noreferrer">IMDb ↗</a>` : ''}</div></div></article>`;
    }).join('');
  };
  const fallback = () => fetch('./data/movies.json', { cache: 'no-store' }).then((response) => { if (!response.ok) throw new Error('movies_unavailable'); return response.json(); });
  const load = async () => {
    try {
      if (!window.IQZodiacSupabase?.ready) throw new Error('supabase_not_ready');
      const client = await window.IQZodiacSupabase.ready;
      const { data, error } = await client.from('movies').select('id,title,description,image_url,big_image_url,year,rating,genre,imdb_link,embed_url,storage_path').eq('status', 'published').order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      movies = (data || []).map((movie) => ({ ...movie, video_url: movie.storage_path ? client.storage.from('iqzodiac-movies').getPublicUrl(movie.storage_path).data.publicUrl : '' }));
      if (!movies.length) movies = await fallback();
    } catch (_) { movies = await fallback(); }
    render();
  };
  search.addEventListener('input', render);
  grid.addEventListener('click', (event) => { const button = event.target.closest('[data-expand]'); if (button) button.closest('.movie-card').classList.toggle('is-expanded'); });
  window.addEventListener('load', () => void load(), { once: true });
})();
