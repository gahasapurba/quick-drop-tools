// ==============================================================================
// QUICK DROP - SUPABASE REALTIME CLIENT (MULTI-FILE SUPPORT)
// ==============================================================================

let supabaseClient = null;
let currentUser = null;
let realtimeChannel = null;
let currentTab = 'text';
let selectedFiles = []; // Mendukung multi-file & multi-foto

// Project QuickDrop. Anon key memang publik (dikirim ke browser); keamanan data dijaga
// oleh RLS: hanya pemilik yang login yang bisa membaca, mengirim, dan menghapus drop.
const SUPABASE_URL = 'https://icwuoqzwrflpuvmfcglx.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imljd3VvcXp3cmZscHV2bWZjZ2x4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMwODg3ODUsImV4cCI6MjEwODY2NDc4NX0.ZevyUa5jviGXy9ALzL9GHvP-1smppmKzauACfFW9feo';
const BUCKET = 'drop-files';
const MAX_FILE_BYTES = 50 * 1024 * 1024; // batas bucket (Supabase Free Tier)
const SIGNED_URL_TTL = 60 * 60; // detik
const signedUrlCache = new Map(); // file_path -> { url, expiresAt }

// DOM Elements
const statusIndicator = document.getElementById('statusIndicator');
const statusText = document.getElementById('statusText');
const streamList = document.getElementById('streamList');
const emptyState = document.getElementById('emptyState');

// Inisialisasi
document.addEventListener('DOMContentLoaded', () => {
  setupEventListeners();
  setupGlobalPasteHandler();
  initSupabase();
});

// 1. Inisialisasi Supabase Client + sesi login
function initSupabase() {
  // Kredensial lama dari menu ⚙️ tidak dipakai lagi
  localStorage.removeItem('qd_supabase_url');
  localStorage.removeItem('qd_supabase_key');

  try {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true }
    });
  } catch (err) {
    console.error('Error init Supabase:', err);
    setStatus(false, 'Koneksi gagal');
    showToast('Gagal koneksi ke Supabase: ' + err.message, 'error');
    return;
  }

  let authResolved = false;
  supabaseClient.auth.onAuthStateChange((event, session) => {
    const user = session?.user || null;
    // Refresh token dengan pengguna yang sama: tidak perlu muat ulang
    if (authResolved && (user?.id || null) === (currentUser?.id || null)) return;
    authResolved = true;
    currentUser = user;
    // Callback onAuthStateChange tidak boleh menunggu panggilan Supabase lain
    setTimeout(() => (user ? onSignedIn() : onSignedOut()), 0);
  });
}

function setStatus(connected, text) {
  statusIndicator.classList.toggle('connected', connected);
  statusText.textContent = text;
}

function onSignedIn() {
  document.body.classList.remove('locked');
  document.getElementById('loginOverlay').classList.remove('open');
  document.getElementById('accountEmail').textContent = currentUser.email || '';
  setStatus(true, '⚡ Supabase Realtime Aktif');
  fetchDrops();
  subscribeRealtime();
}

function onSignedOut() {
  if (realtimeChannel) {
    supabaseClient.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }
  signedUrlCache.clear();
  allDropsCache = [];
  streamList.innerHTML = '';
  resetFileInput();
  document.getElementById('dropText').value = '';
  document.body.classList.add('locked');
  document.getElementById('loginOverlay').classList.add('open');
  setStatus(false, 'Masuk untuk mulai');
  setTimeout(() => document.getElementById('loginEmail').focus(), 50);
}

async function signIn(event) {
  event.preventDefault();
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;
  const errorEl = document.getElementById('loginError');
  const btn = document.getElementById('loginBtn');
  errorEl.textContent = '';
  if (!email || !password) {
    errorEl.textContent = 'Email dan password wajib diisi.';
    return;
  }
  btn.disabled = true;
  btn.textContent = 'Memeriksa...';
  const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
  btn.disabled = false;
  btn.textContent = 'Masuk';
  if (error) {
    errorEl.textContent = error.message === 'Invalid login credentials' ? 'Email atau password salah.' : error.message;
    return;
  }
  document.getElementById('loginPassword').value = '';
}

async function signOut() {
  await supabaseClient.auth.signOut();
}

// 2. Fetch drops list dari Supabase
async function fetchDrops() {
  if (!supabaseClient || !currentUser) return;

  try {
    const { data, error } = await supabaseClient
      .from('drops')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(40);

    if (error) {
      console.warn('Fetch warning:', error.message);
      showToast('Gagal mengambil data drops: ' + error.message, 'error');
      return;
    }

    await ensureSignedUrls(data);
    renderDrops(data);
  } catch (err) {
    console.error('Fetch error:', err);
  }
}

// 3. Supabase Realtime Subscription (WebSocket 0.1s instant sync)
function subscribeRealtime() {
  if (!supabaseClient || realtimeChannel) return;

  realtimeChannel = supabaseClient
    .channel('drops-' + currentUser.id)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'drops' }, async payload => {
      if (document.getElementById(`drop-${payload.new.id}`)) return; // sudah tampil
      await ensureSignedUrls([payload.new]);
      prependDropItem(payload.new);
      showToast('⚡ Drop baru diterima!', 'success');
    })
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'drops' }, payload => {
      const el = document.getElementById(`drop-${payload.old.id}`);
      if (el) el.remove();
      allDropsCache = allDropsCache.filter(i => i.id !== payload.old.id);
      updateStorageUsage(allDropsCache);
      checkEmptyState();
    })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') setStatus(true, '⚡ Realtime Terhubung');
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setStatus(false, 'Realtime terputus — klik Sync');
    });
}

// Bucket privat: berkas dibuka lewat signed URL (berlaku 1 jam)
function storagePathOf(item) {
  if (item.file_path) return item.file_path;
  if (item.file_url && item.file_url.includes('/drop-files/')) return decodeURIComponent(item.file_url.split('/drop-files/')[1]);
  return null;
}

async function ensureSignedUrls(items) {
  const now = Date.now();
  const missing = [...new Set((items || []).map(storagePathOf).filter(Boolean))]
    .filter(path => !(signedUrlCache.get(path)?.expiresAt > now + 60_000));
  if (missing.length === 0) return;
  const { data, error } = await supabaseClient.storage.from(BUCKET).createSignedUrls(missing, SIGNED_URL_TTL);
  if (error) {
    console.warn('Signed URL error:', error.message);
    return;
  }
  for (const entry of data || []) {
    if (entry.signedUrl) signedUrlCache.set(entry.path, { url: entry.signedUrl, expiresAt: now + SIGNED_URL_TTL * 1000 });
  }
}

function fileUrlOf(item) {
  const path = storagePathOf(item);
  return (path && signedUrlCache.get(path)?.url) || '';
}

async function openDropFile(id, download) {
  const item = allDropsCache.find(i => i.id === id);
  const path = item && storagePathOf(item);
  if (!path) return;

  if (download) {
    // Unduh sebagai blob: tanpa popup (Safari iOS memblokir window.open setelah await)
    try {
      const { data: blob, error } = await supabaseClient.storage.from(BUCKET).download(path);
      if (error) throw error;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.file_name || path.split('/').pop();
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      showToast('Gagal mengunduh: ' + (err?.message || 'tidak ditemukan'), 'error');
    }
    return;
  }

  // Lihat di tab baru: window.open harus terjadi langsung di klik, jadi pakai signed URL yang masih berlaku
  const cached = signedUrlCache.get(path);
  if (cached && cached.expiresAt > Date.now() + 30_000) {
    window.open(cached.url, '_blank', 'noopener');
    return;
  }
  const tab = window.open('', '_blank');
  await ensureSignedUrls([item]);
  const url = signedUrlCache.get(path)?.url;
  if (tab && url) tab.location.href = url;
  else {
    if (tab) tab.close();
    showToast('Gagal membuka berkas', 'error');
  }
}

// 4. Render drops & Storage Meter
const MAX_STORAGE_BYTES = 1024 * 1024 * 1024; // 1 GB Supabase Free Tier limit
let allDropsCache = [];

function updateStorageUsage(items) {
  allDropsCache = items || [];
  let totalBytes = 0;

  allDropsCache.forEach(item => {
    if (item.file_size) totalBytes += Number(item.file_size);
  });

  const percent = Math.min(100, (totalBytes / MAX_STORAGE_BYTES) * 100);
  const formattedUsed = formatBytes(totalBytes);
  const percentRounded = percent.toFixed(1);

  // Update text & bar
  const storageValText = document.getElementById('storageValText');
  const storageProgressBar = document.getElementById('storageProgressBar');
  const warningBanner = document.getElementById('storageWarningBanner');
  const warningText = document.getElementById('warningText');

  if (storageValText) {
    storageValText.textContent = `${formattedUsed} / 1 GB (${percentRounded}%)`;
  }

  if (storageProgressBar) {
    storageProgressBar.style.width = `${Math.max(1, percent)}%`;
    storageProgressBar.classList.toggle('warning', percent >= 80 && percent < 95);
    storageProgressBar.classList.toggle('danger', percent >= 95);
  }

  // Warning Banner (80% & 95%)
  if (warningBanner) {
    if (percent >= 95) {
      warningBanner.style.display = 'flex';
      warningBanner.className = 'storage-warning-banner critical';
      warningText.innerHTML = `
        <strong>⚠️ Storage Kritis! (${percentRounded}% Terpakai)</strong>
        <p>Kapasitas hampir habis (${formattedUsed} dari 1 GB). Hapus file/foto lama agar bisa kirim file baru.</p>
      `;
    } else if (percent >= 80) {
      warningBanner.style.display = 'flex';
      warningBanner.className = 'storage-warning-banner';
      warningText.innerHTML = `
        <strong>⚠️ Storage Mendekati Batas (${percentRounded}% Terpakai)</strong>
        <p>Kamu sudah menggunakan ${formattedUsed} dari 1 GB kuota Supabase.</p>
      `;
    } else {
      warningBanner.style.display = 'none';
    }
  }
}

function renderDrops(items) {
  streamList.innerHTML = '';
  updateStorageUsage(items);

  if (!items || items.length === 0) {
    emptyState.style.display = 'flex';
    return;
  }
  emptyState.style.display = 'none';
  items.forEach(item => {
    streamList.appendChild(createDropElement(item));
  });
}

function prependDropItem(item) {
  emptyState.style.display = 'none';
  const el = createDropElement(item);
  streamList.prepend(el);

  allDropsCache.unshift(item);
  updateStorageUsage(allDropsCache);
}

// Drop yang baru dikirim dari perangkat ini langsung tampil, tanpa menunggu realtime
function showOwnDrop(item) {
  if (item && !document.getElementById(`drop-${item.id}`)) prependDropItem(item);
}

function checkEmptyState() {
  if (streamList.children.length === 0) {
    emptyState.style.display = 'flex';
  }
  updateStorageUsage(allDropsCache);
}

function createDropElement(item) {
  const card = document.createElement('div');
  card.className = 'stream-item';
  card.id = `drop-${item.id}`;

  const timeAgo = formatTime(item.created_at);

  let typeBadge = '';
  let contentHtml = '';
  let copyActionBtn = '';

  if (item.type === 'text') {
    typeBadge = `<span>📝 Teks</span>`;
    contentHtml = `<div class="item-text-body" id="text-val-${item.id}">${escapeHtml(item.content)}</div>`;
    copyActionBtn = `
      <button class="action-btn" onclick="copyTextToClipboard('${item.id}')" title="Copy teks ke clipboard">
        📋 <span>Copy Teks</span>
      </button>
    `;
  } else if (item.type === 'image') {
    typeBadge = `<span>🖼️ Gambar</span>`;
    contentHtml = `
      <div class="item-image-wrapper">
        <img src="${escapeHtml(fileUrlOf(item))}" id="img-${item.id}" alt="${escapeHtml(item.file_name || 'Gambar')}" loading="lazy" onclick="openDropFile('${item.id}', false)">
      </div>
      ${item.content ? `<div class="item-text-body" style="border-left-color: var(--success);">${escapeHtml(item.content)}</div>` : ''}
    `;
    copyActionBtn = `
      <button class="action-btn" onclick="copyImageToClipboard('${item.id}', this)" title="Copy image langsung ke clipboard">
        📸 <span>Copy Image</span>
      </button>
      <button class="action-btn" onclick="openDropFile('${item.id}', true)" title="Download">
        💾 <span>Download</span>
      </button>
    `;
  } else if (item.type === 'file') {
    typeBadge = `<span>📁 File</span>`;
    const sizeStr = item.file_size ? formatBytes(item.file_size) : '';
    contentHtml = `
      <div class="item-file-wrapper">
        <div class="file-icon">📄</div>
        <div class="file-info">
          <div class="file-name" title="${escapeHtml(item.file_name)}">${escapeHtml(item.file_name)}</div>
          <div class="file-size">${sizeStr}</div>
        </div>
      </div>
    `;
    copyActionBtn = `
      <button class="action-btn" onclick="openDropFile('${item.id}', true)" title="Download">
        ⬇️ <span>Download</span>
      </button>
    `;
  }

  card.innerHTML = `
    <div class="item-meta">
      <div class="item-badge">${typeBadge} • ${timeAgo}</div>
      <div class="item-actions">
        ${copyActionBtn}
        <button class="action-btn btn-delete" onclick="deleteDrop('${item.id}')" title="Hapus">
          🗑️
        </button>
      </div>
    </div>
    ${contentHtml}
  `;

  return card;
}

// 5. 1-Click Copy Teks
async function copyTextToClipboard(id) {
  const textEl = document.getElementById(`text-val-${id}`);
  if (!textEl) return;

  const text = textEl.innerText;
  try {
    await navigator.clipboard.writeText(text);
    showToast('✅ Teks berhasil di-copy ke clipboard!', 'success');
  } catch (err) {
    const textArea = document.createElement("textarea");
    textArea.value = text;
    document.body.appendChild(textArea);
    textArea.select();
    document.execCommand('copy');
    document.body.removeChild(textArea);
    showToast('✅ Teks berhasil di-copy!', 'success');
  }
}

// 6. 1-Click Copy Image langsung ke OS Clipboard
async function copyImageToClipboard(id, btnElement) {
  const originalText = btnElement ? btnElement.innerHTML : '';
  if (btnElement) btnElement.innerHTML = '⏳ <span>Copying...</span>';

  try {
    const item = allDropsCache.find(i => i.id === id);
    const path = item && storagePathOf(item);
    if (!path) throw new Error('Gambar tidak ditemukan');
    const { data: blob, error } = await supabaseClient.storage.from(BUCKET).download(path);
    if (error) throw error;
    if (!blob) throw new Error('Gambar kosong');

    let pngBlob = blob;
    if (blob.type !== 'image/png') {
      pngBlob = await convertImageToPngBlob(blob);
    }

    await navigator.clipboard.write([
      new ClipboardItem({ 'image/png': pngBlob })
    ]);

    showToast('✨ Gambar berhasil di-copy! Siap di-paste (Cmd+V)', 'success');
  } catch (err) {
    console.error('Error copy image:', err);
    showToast('Gunakan klik kanan > Copy Image', 'error');
  } finally {
    if (btnElement) btnElement.innerHTML = originalText;
  }
}

function convertImageToPngBlob(blob) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      canvas.toBlob(png => {
        if (png) resolve(png);
        else reject(new Error('Canvas to PNG failed'));
      }, 'image/png');
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(blob);
  });
}

// 7. Send Drop (Text / Multi-Files / Multi-Images)
async function sendDrop() {
  if (!supabaseClient || !currentUser) {
    showToast('Masuk dulu untuk mengirim', 'error');
    return;
  }

  const sendBtn = document.getElementById('sendDropBtn');
  sendBtn.disabled = true;

  try {
    if (currentTab === 'text') {
      sendBtn.innerHTML = '⏳ Mengirim...';
      const textInput = document.getElementById('dropText');
      const text = textInput.value.trim();
      if (!text) {
        showToast('Teks tidak boleh kosong', 'error');
        return;
      }

      const { data: inserted, error } = await supabaseClient.from('drops')
        .insert([{ type: 'text', content: text }])
        .select()
        .single();

      if (error) throw error;
      showOwnDrop(inserted);
      textInput.value = '';
      showToast('🚀 Teks terkirim!', 'success');
    } else {
      if (!selectedFiles || selectedFiles.length === 0) {
        showToast('Pilih foto / file terlebih dahulu', 'error');
        return;
      }

      const tooBig = selectedFiles.filter(f => f.size > MAX_FILE_BYTES);
      if (tooBig.length > 0) {
        showToast(`Maks 50 MB per berkas: ${tooBig.map(f => f.name).join(', ')}`, 'error');
        return;
      }

      const totalFiles = selectedFiles.length;
      let successCount = 0;

      // Upload satu per satu secara berurutan
      for (let i = 0; i < totalFiles; i++) {
        const file = selectedFiles[i];
        sendBtn.innerHTML = `⏳ Mengunggah (${i + 1}/${totalFiles})...`;

        const isImg = file.type.startsWith('image/');
        const fileExt = file.name.split('.').pop() || 'dat';
        const fileName = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${fileExt}`;
        // Folder pertama = id pemilik (diwajibkan policy storage)
        const filePath = `${currentUser.id}/${fileName}`;

        const { error: uploadErr } = await supabaseClient.storage
          .from(BUCKET)
          .upload(filePath, file, {
            cacheControl: '3600',
            contentType: file.type || 'application/octet-stream',
            upsert: false
          });

        if (uploadErr) {
          console.error('Upload item error:', uploadErr);
          throw uploadErr;
        }

        // Simpan metadata ke tabel drops (owner_id diisi otomatis = auth.uid())
        const { data: inserted, error: insertErr } = await supabaseClient.from('drops').insert([
          {
            type: isImg ? 'image' : 'file',
            file_path: filePath,
            file_name: file.name,
            file_size: file.size,
            content: ''
          }
        ]).select().single();

        if (insertErr) {
          // Jangan tinggalkan berkas yatim di storage
          await supabaseClient.storage.from(BUCKET).remove([filePath]);
          throw insertErr;
        }
        await ensureSignedUrls([inserted]);
        showOwnDrop(inserted);
        successCount++;
      }

      resetFileInput();
      showToast(`🎉 Berhasil mengirim ${successCount} item!`, 'success');
    }
  } catch (err) {
    console.error('Send error:', err);
    showToast('Gagal mengirim: ' + err.message, 'error');
  } finally {
    sendBtn.disabled = false;
    sendBtn.innerHTML = '🚀 Kirim Drop';
  }
}

// 8. Hapus Drop (dengan Delay & Tombol Undo/Batal)
let pendingDeletions = new Map(); // id -> { timeoutId, item, element }
let pendingClearAll = null; // { timeoutId, items }

function deleteDrop(id) {
  if (!supabaseClient) return;

  // Cari item di cache
  const item = allDropsCache.find(i => i.id === id);
  const el = document.getElementById(`drop-${id}`);

  if (!item) return;

  // Sembunyikan item sementara dari layar (optimistic remove)
  if (el) el.style.display = 'none';

  // Hapus dari cache sementara dan update storage counter
  const prevDrops = [...allDropsCache];
  allDropsCache = allDropsCache.filter(i => i.id !== id);
  updateStorageUsage(allDropsCache);
  checkEmptyState();

  // Pasang timer 5 detik untuk eksekusi penghapusan permanen
  const timeoutId = setTimeout(async () => {
    pendingDeletions.delete(id);
    try {
      const { error } = await supabaseClient.from('drops').delete().eq('id', id);
      if (error) throw error;

      const path = storagePathOf(item);
      if (path) await supabaseClient.storage.from(BUCKET).remove([path]);
    } catch (err) {
      console.error('Permanent delete error:', err);
      if (el) el.style.display = 'flex';
      fetchDrops();
      showToast('Gagal menghapus: ' + err.message, 'error');
    }
  }, 5000);

  pendingDeletions.set(id, { timeoutId, item, element: el });

  // Tampilkan toast dengan tombol Batal / Undo
  showToastWithAction('🗑️ Drop akan dihapus dalam 5s...', 'Batal ↩️', () => {
    // Batalkan penghapusan
    if (pendingDeletions.has(id)) {
      clearTimeout(pendingDeletions.get(id).timeoutId);
      pendingDeletions.delete(id);

      if (el) el.style.display = 'flex';
      allDropsCache = prevDrops;
      updateStorageUsage(allDropsCache);
      checkEmptyState();
      showToast('✅ Penghapusan dibatalkan!', 'info');
    }
  }, 5000);
}

function clearAllDrops() {
  if (!supabaseClient) return;
  if (allDropsCache.length === 0) {
    showToast('Tidak ada data untuk dibersihkan', 'info');
    return;
  }

  // Simpan data lama untuk kemungkinan di-undo
  const savedDrops = [...allDropsCache];

  // Sembunyikan semua item sementara
  streamList.innerHTML = '';
  allDropsCache = [];
  updateStorageUsage([]);
  checkEmptyState();

  // Pasang timer 5 detik untuk eksekusi permanen
  const timeoutId = setTimeout(async () => {
    pendingClearAll = null;
    try {
      // Hapus tepat item yang tadi tampil — bukan "semua baris", agar drop yang baru
      // masuk dari perangkat lain selama 5 detik itu tidak ikut terhapus
      const ids = savedDrops.map(item => item.id);
      const { error } = await supabaseClient.from('drops').delete().in('id', ids);
      if (error) throw error;

      const filePaths = savedDrops.map(storagePathOf).filter(Boolean);
      if (filePaths.length > 0) {
        await supabaseClient.storage.from(BUCKET).remove(filePaths);
      }
    } catch (err) {
      console.error('Permanent clear error:', err);
      fetchDrops();
      showToast('Gagal membersihkan: ' + err.message, 'error');
    }
  }, 5000);

  pendingClearAll = { timeoutId, items: savedDrops };

  // Tampilkan toast dengan tombol Batal / Undo
  showToastWithAction(`🗑️ Menghapus semua (${savedDrops.length} item) dalam 5s...`, 'Batal ↩️', () => {
    if (pendingClearAll) {
      clearTimeout(pendingClearAll.timeoutId);
      const restored = pendingClearAll.items;
      pendingClearAll = null;

      renderDrops(restored);
      showToast('✅ Pembersihan dibatalkan!', 'info');
    }
  }, 5000);
}

// 9. Global Paste Event (Bisa langsung Cmd+V di web)
function setupGlobalPasteHandler() {
  window.addEventListener('paste', async (e) => {
    if (!currentUser) return;
    if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') return;

    const items = e.clipboardData.items;
    let foundImages = [];

    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const file = items[i].getAsFile();
        if (file) foundImages.push(file);
      }
    }

    if (foundImages.length > 0) {
      switchTab('file');
      appendSelectedFiles(foundImages);
      showToast(`📸 ${foundImages.length} gambar terdeteksi dari clipboard!`, 'success');
      e.preventDefault();
      return;
    }

    const pastedText = e.clipboardData.getData('text');
    if (pastedText) {
      switchTab('text');
      const textArea = document.getElementById('dropText');
      textArea.value = pastedText;
      textArea.focus();
      showToast('📋 Teks di-paste ke box input', 'success');
    }
  });
}

// 10. Multi-File Selection & Preview Grid
function appendSelectedFiles(files) {
  if (!files || files.length === 0) return;
  selectedFiles = selectedFiles.concat(Array.from(files));
  renderFilesPreview();
}

function removeSelectedFile(index) {
  selectedFiles.splice(index, 1);
  renderFilesPreview();
}

function renderFilesPreview() {
  const container = document.getElementById('filesPreviewContainer');
  const grid = document.getElementById('filesPreviewGrid');
  const countText = document.getElementById('previewCountText');

  if (selectedFiles.length === 0) {
    container.style.display = 'none';
    grid.innerHTML = '';
    return;
  }

  container.style.display = 'flex';
  countText.textContent = `${selectedFiles.length} file dipilih`;
  grid.innerHTML = '';

  selectedFiles.forEach((file, index) => {
    const card = document.createElement('div');
    card.className = 'preview-card';

    const isImg = file.type.startsWith('image/');
    let mediaHtml = isImg ? `<img src="${URL.createObjectURL(file)}" alt="Thumb">` : `<div style="font-size: 2rem; text-align: center; padding: 0.5rem 0;">📄</div>`;

    card.innerHTML = `
      <button class="card-remove" onclick="removeSelectedFile(${index})">✕</button>
      ${mediaHtml}
      <span class="card-name" title="${escapeHtml(file.name)}">${escapeHtml(file.name)}</span>
      <span style="font-size: 0.7rem; color: var(--text-dim);">${formatBytes(file.size)}</span>
    `;

    grid.appendChild(card);
  });
}

function resetFileInput() {
  selectedFiles = [];
  document.getElementById('fileInput').value = '';
  renderFilesPreview();
}

// 11. UI Events
function setupEventListeners() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  const dropzone = document.getElementById('dropzone');
  const fileInput = document.getElementById('fileInput');

  dropzone.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) appendSelectedFiles(e.target.files);
  });

  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });

  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    if (e.dataTransfer.files.length > 0) appendSelectedFiles(e.dataTransfer.files);
  });

  document.getElementById('dropText').addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') sendDrop();
  });
}

function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.tab-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  document.querySelectorAll('.tab-content').forEach(c => {
    c.classList.toggle('active', c.id === `${tab}Tab`);
  });
}

// Utilities
function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

function showToastWithAction(message, actionLabel, actionCallback, durationMs = 5000) {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = 'toast warning';

  const textSpan = document.createElement('span');
  textSpan.textContent = message;
  toast.appendChild(textSpan);

  const actionBtn = document.createElement('button');
  actionBtn.className = 'toast-undo-btn';
  actionBtn.textContent = actionLabel;
  actionBtn.onclick = () => {
    toast.remove();
    actionCallback();
  };
  toast.appendChild(actionBtn);

  container.appendChild(toast);
  setTimeout(() => toast.remove(), durationMs);
}

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function formatTime(isoString) {
  if (!isoString) return 'Baru saja';
  const date = new Date(isoString);
  const now = new Date();
  const diffSec = Math.floor((now - date) / 1000);

  if (diffSec < 10) return 'Baru saja';
  if (diffSec < 60) return `${diffSec}d lalu`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m lalu`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}j lalu`;
  return date.toLocaleDateString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/[&<>"']/g, function(m) {
    return {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;'
    }[m];
  });
}
