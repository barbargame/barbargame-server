'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import * as XLSX from 'xlsx';

const MAX_PRODUCT_IMAGES = 8;

const EMPTY_PRODUCT_FORM = {
  id: null,
  sku: '',
  name: '',
  category: 'Game Voucher',
  description: '',
  delivery_type: 'voucher_code',
  price: '',
  wholesale_min_qty: 0,
  wholesale_price: '',
  thumbnail_url: '',
  image_urls: [],
  file_r2_key: '',
  stock_count: 0,
  is_active: true,
};

const QUICK_REPLIES = [
  'Halo Kak, stok produk ini ready dan langsung terkirim otomatis setelah pembayaran lunas.',
  'Silakan cek menu Riwayat Pesanan di aplikasi untuk menyalin kode voucher/link unduhannya ya Kak.',
  'Mohon kirimkan screenshot kendalanya di sini agar langsung admin bantu cek.',
  'Terima kasih sudah berbelanja di BarbarGame Store!',
];

function extractProductImages(prod) {
  const rawList = Array.isArray(prod?.image_urls) && prod.image_urls.length > 0
    ? prod.image_urls
    : Array.isArray(prod?.gallery_urls)
      ? prod.gallery_urls
      : [];

  const cleaned = rawList
    .filter((u) => typeof u === 'string' && u.trim().length > 0)
    .map((u) => u.trim());

  if (prod?.thumbnail_url && typeof prod.thumbnail_url === 'string' && prod.thumbnail_url.trim()) {
    const thumb = prod.thumbnail_url.trim();
    if (!cleaned.includes(thumb)) {
      cleaned.unshift(thumb);
    }
  }

  return Array.from(new Set(cleaned)).slice(0, MAX_PRODUCT_IMAGES);
}

export default function AdminDashboardPage() {
  // Autentikasi Admin
  const [adminPassword, setAdminPassword] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  // Navigasi Tab
  const [activeTab, setActiveTab] = useState('products');
  const [toast, setToast] = useState(null);

  // State Produk
  const [products, setProducts] = useState([]);
  const [totalProducts, setTotalProducts] = useState(0);
  const [productPage, setProductPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [showProductModal, setShowProductModal] = useState(false);
  const [productForm, setProductForm] = useState(EMPTY_PRODUCT_FORM);
  const [savingProduct, setSavingProduct] = useState(false);
  const [uploadingField, setUploadingField] = useState('');
  const [bulkProgress, setBulkProgress] = useState('');

  // State Stok Voucher Modal
  const [stockModalProduct, setStockModalProduct] = useState(null);
  const [codesText, setCodesText] = useState('');
  const [savingStock, setSavingStock] = useState(false);

  // State Pesanan
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  // State Live Chat
  const [chatRooms, setChatRooms] = useState([]);
  const [selectedRoomUser, setSelectedRoomUser] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const chatBottomRef = useRef(null);

  // State Ulasan
  const [reviews, setReviews] = useState([]);
  const [loadingReviews, setLoadingReviews] = useState(false);

  // State Versi APK
  const [currentVersion, setCurrentVersion] = useState(null);
  const [versionForm, setVersionForm] = useState({
    version_code: '',
    version_name: '',
    apk_download_url: '',
    release_notes: '',
    is_force_update: false,
  });
  const [savingVersion, setSavingVersion] = useState(false);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4500);
  }, []);

  const adminFetch = useCallback(
    async (url, options = {}) => {
      const res = await fetch(url, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          'x-admin-password': adminPassword,
          ...(options.headers || {}),
        },
      });

      const rawText = await res.text();
      let data = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          throw new Error(`Respons server bukan JSON (HTTP ${res.status}) pada ${url}`);
        }
      }

      if (!res.ok) {
        const basePath = url.split('?')[0];
        throw new Error(
          data.error ||
            (res.status === 404
              ? `File src/app${basePath}/route.js belum dibuat atau salah folder.`
              : `Terjadi kesalahan pada server (HTTP ${res.status}).`)
        );
      }
      return data;
    },
    [adminPassword]
  );

  // Upload File langsung ke Cloudflare R2 via Presigned URL
  const uploadFileToR2 = async (file, folder) => {
    const presign = await adminFetch('/api/upload/presign', {
      method: 'POST',
      body: JSON.stringify({
        folder,
        file_name: file.name,
        content_type: file.type || 'application/octet-stream',
      }),
    });

    const uploadRes = await fetch(presign.uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
      },
      body: file,
    });

    if (!uploadRes.ok) {
      throw new Error('Gagal mengunggah file ke Cloudflare R2. Periksa pengaturan CORS bucket.');
    }

    return presign;
  };

  // Cek sesi login tersimpan melalui /api/admin/auth
  useEffect(() => {
    const saved = localStorage.getItem('barbargame_admin_pass');
    if (saved) {
      fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: saved }),
      })
        .then((res) => {
          if (res.ok) setAdminPassword(saved);
          else localStorage.removeItem('barbargame_admin_pass');
        })
        .finally(() => setIsCheckingAuth(false));
    } else {
      setIsCheckingAuth(false);
    }
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError('');
    try {
      const res = await fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });
      const rawText = await res.text();
      const data = rawText ? JSON.parse(rawText) : {};
      if (!res.ok) {
        setAuthError(data.error || 'Password Admin salah.');
        return;
      }
      localStorage.setItem('barbargame_admin_pass', passwordInput);
      setAdminPassword(passwordInput);
    } catch {
      setAuthError('Gagal terhubung ke server.');
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('barbargame_admin_pass');
    setAdminPassword('');
    setPasswordInput('');
  };

  // ============================================================================
  // 1. FUNGSI KELOLA PRODUK & IMPORT MASSAL
  // ============================================================================
  const loadProducts = useCallback(async () => {
    if (!adminPassword) return;
    setLoadingProducts(true);
    try {
      const params = new URLSearchParams({
        page: String(productPage),
        limit: '25',
        q: searchQuery,
      });
      const data = await adminFetch(`/api/products?${params.toString()}`);
      setProducts(data.items || []);
      setTotalProducts(data.total || 0);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoadingProducts(false);
    }
  }, [adminPassword, productPage, searchQuery, adminFetch, showToast]);

  useEffect(() => {
    if (adminPassword && activeTab === 'products') {
      loadProducts();
    }
  }, [adminPassword, activeTab, loadProducts]);

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    setSavingProduct(true);
    try {
      const currentImages = extractProductImages(productForm);
      const finalThumbnail =
        (productForm.thumbnail_url && productForm.thumbnail_url.trim()) ||
        currentImages[0] ||
        null;

      if (finalThumbnail && !currentImages.includes(finalThumbnail)) {
        currentImages.unshift(finalThumbnail);
      }
      const trimmedImages = currentImages.slice(0, MAX_PRODUCT_IMAGES);

      const payload = {
        sku: productForm.sku,
        name: productForm.name,
        category: productForm.category,
        description: productForm.description,
        delivery_type: productForm.delivery_type,
        price: Number(productForm.price || 0),
        wholesale_min_qty: Number(productForm.wholesale_min_qty || 0),
        wholesale_price: productForm.wholesale_price ? Number(productForm.wholesale_price) : null,
        thumbnail_url: finalThumbnail,
        image_urls: trimmedImages,
        gallery_urls: trimmedImages,
        file_r2_key: productForm.file_r2_key || null,
        stock_count: Number(productForm.stock_count || 0),
        is_active: Boolean(productForm.is_active),
      };

      if (productForm.id) {
        await adminFetch(`/api/products/${productForm.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast('Perubahan produk berhasil disimpan.');
      } else {
        await adminFetch('/api/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Produk baru berhasil ditambahkan.');
      }

      setShowProductModal(false);
      setProductForm(EMPTY_PRODUCT_FORM);
      loadProducts();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (prod) => {
    if (!window.confirm(`Hapus permanen produk "${prod.name}" (${prod.sku})?`)) return;
    try {
      await adminFetch(`/api/products/${prod.id}`, { method: 'DELETE' });
      showToast('Produk dihapus.');
      loadProducts();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Upload Banyak Foto Produk Sekaligus (Maks. 8 Foto)
  const handleProductImagesUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const existing = extractProductImages(productForm);
    const remainingSlots = MAX_PRODUCT_IMAGES - existing.length;
    if (remainingSlots <= 0) {
      showToast(`Maksimal ${MAX_PRODUCT_IMAGES} foto per produk sudah tercapai.`, 'error');
      return;
    }

    const batch = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      showToast(
        `Hanya ${remainingSlots} foto tambahan yang diunggah (maks. ${MAX_PRODUCT_IMAGES} foto per produk).`,
        'success'
      );
    }

    setUploadingField('thumbnail');
    try {
      const uploadedUrls = [];
      for (const file of batch) {
        const uploaded = await uploadFileToR2(file, 'products');
        if (uploaded?.publicUrl) {
          uploadedUrls.push(uploaded.publicUrl);
        }
      }

      const nextImages = Array.from(new Set([...existing, ...uploadedUrls])).slice(
        0,
        MAX_PRODUCT_IMAGES
      );

      setProductForm((prev) => ({
        ...prev,
        image_urls: nextImages,
        thumbnail_url: prev.thumbnail_url || nextImages[0] || '',
      }));

      showToast(`${uploadedUrls.length} foto berhasil diunggah ke Cloudflare R2.`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploadingField('');
    }
  };

  const handleRemoveProductImage = (urlToRemove) => {
    setProductForm((prev) => {
      const currentList = extractProductImages(prev);
      const nextList = currentList.filter((u) => u !== urlToRemove);
      const nextThumb =
        prev.thumbnail_url === urlToRemove ? nextList[0] || '' : prev.thumbnail_url || nextList[0] || '';
      return {
        ...prev,
        image_urls: nextList,
        thumbnail_url: nextThumb,
      };
    });
  };

  const handleSetMainProductImage = (url) => {
    setProductForm((prev) => ({
      ...prev,
      thumbnail_url: url,
    }));
  };

  const handleProductDigitalUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingField('digital');
    try {
      const uploaded = await uploadFileToR2(file, 'digital-files');
      setProductForm((prev) => ({ ...prev, file_r2_key: uploaded.key }));
      showToast('File digital berhasil diunggah ke Cloudflare R2.');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploadingField('');
    }
  };

  const handleDownloadTemplateExcel = () => {
    const sampleRows = [
      {
        SKU: 'MLBB-86',
        Nama_Produk: 'Mobile Legends 86 Diamonds',
        Kategori: 'Game Voucher',
        Harga: 22000,
        Harga_Grosir: 21000,
        Min_Grosir: 5,
        Deskripsi: 'Top up 86 Diamonds resmi proses instan 24 jam.',
        Tipe_Pengiriman: 'voucher_code',
        Stok: 0,
        URL_Foto: '',
      },
      {
        SKU: 'EBOOK-PRO-01',
        Nama_Produk: 'Paket Template Desain & Preset Lengkap',
        Kategori: 'File Digital',
        Harga: 45000,
        Harga_Grosir: 0,
        Min_Grosir: 0,
        Deskripsi: 'File ZIP siap unduh otomatis setelah pembayaran lunas.',
        Tipe_Pengiriman: 'download_file',
        Stok: 999,
        URL_Foto: '',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Produk_1000_SKU');
    XLSX.writeFile(wb, 'Template_Import_Produk_BarbarGame.xlsx');
  };

  const handleImportExcel = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    try {
      setBulkProgress('Membaca file Excel/CSV...');
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json(sheet);

      const mapped = rawRows
        .map((r) => {
          const thumb = r.URL_Foto || r.thumbnail_url || null;
          return {
            sku: r.SKU || r.sku,
            name: r.Nama_Produk || r.name || r.Nama,
            category: r.Kategori || r.category || 'Umum',
            price: Number(r.Harga || r.price || 0),
            wholesale_price: Number(r.Harga_Grosir || r.wholesale_price || 0) || null,
            wholesale_min_qty: Number(r.Min_Grosir || r.wholesale_min_qty || 0),
            description: r.Deskripsi || r.description || '',
            delivery_type: r.Tipe_Pengiriman || r.delivery_type || 'voucher_code',
            stock_count: Number(r.Stok || r.stock_count || 0),
            thumbnail_url: thumb,
            image_urls: thumb ? [thumb] : [],
            gallery_urls: thumb ? [thumb] : [],
            is_active: true,
          };
        })
        .filter((item) => item.sku && item.name);

      if (mapped.length === 0) {
        throw new Error('Tidak ditemukan baris valid. Pastikan kolom SKU dan Nama_Produk terisi.');
      }

      const chunkSize = 200;
      let importedTotal = 0;
      for (let i = 0; i < mapped.length; i += chunkSize) {
        const chunk = mapped.slice(i, i + chunkSize);
        setBulkProgress(`Mengunggah ${Math.min(i + chunkSize, mapped.length)} / ${mapped.length} produk...`);
        const res = await adminFetch('/api/products', {
          method: 'POST',
          body: JSON.stringify({ items: chunk }),
        });
        importedTotal += res.imported || chunk.length;
      }

      setBulkProgress('');
      showToast(`Berhasil mengimpor ${importedTotal} produk ke database.`);
      loadProducts();
    } catch (err) {
      setBulkProgress('');
      showToast(err.message, 'error');
    }
  };

  // Upload Ratusan Foto Sekaligus & Pasangkan Otomatis Berdasarkan Nama File = SKU
  const handleBulkPhotoUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    e.target.value = '';

    try {
      const itemsToUpdate = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const skuFromFile = file.name.replace(/\.[^/.]+$/, '').trim().toUpperCase();
        setBulkProgress(`Mengunggah foto ${i + 1}/${files.length} (${skuFromFile})...`);

        const uploaded = await uploadFileToR2(file, 'products');
        const matchedProd = products.find((p) => p.sku.toUpperCase() === skuFromFile);
        if (matchedProd) {
          const existingImgs = extractProductImages(matchedProd);
          const mergedImgs = Array.from(new Set([uploaded.publicUrl, ...existingImgs])).slice(
            0,
            MAX_PRODUCT_IMAGES
          );
          itemsToUpdate.push({
            sku: matchedProd.sku,
            name: matchedProd.name,
            category: matchedProd.category,
            price: matchedProd.price,
            description: matchedProd.description,
            delivery_type: matchedProd.delivery_type,
            stock_count: matchedProd.stock_count,
            thumbnail_url: uploaded.publicUrl,
            image_urls: mergedImgs,
            gallery_urls: mergedImgs,
          });
        }
      }

      if (itemsToUpdate.length > 0) {
        await adminFetch('/api/products', {
          method: 'POST',
          body: JSON.stringify({ items: itemsToUpdate }),
        });
      }

      setBulkProgress('');
      showToast(
        `${files.length} foto diunggah. ${itemsToUpdate.length} foto otomatis terpasang ke SKU yang cocok.`
      );
      loadProducts();
    } catch (err) {
      setBulkProgress('');
      showToast(err.message, 'error');
    }
  };

  const handleAddVoucherStock = async (e) => {
    e.preventDefault();
    if (!stockModalProduct || !codesText.trim()) return;
    setSavingStock(true);
    try {
      const res = await adminFetch('/api/admin/stocks', {
        method: 'POST',
        body: JSON.stringify({
          product_id: stockModalProduct.id,
          codes_text: codesText,
        }),
      });
      showToast(`${res.added} kode voucher ditambahkan ke stok ${stockModalProduct.name}.`);
      setStockModalProduct(null);
      setCodesText('');
      loadProducts();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingStock(false);
    }
  };

  // ============================================================================
  // 2. FUNGSI KELOLA PESANAN & AUTO-DELIVERY
  // ============================================================================
  const loadOrders = useCallback(async () => {
    if (!adminPassword) return;
    setLoadingOrders(true);
    try {
      const data = await adminFetch('/api/orders');
      setOrders(data.orders || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoadingOrders(false);
    }
  }, [adminPassword, adminFetch, showToast]);

  useEffect(() => {
    if (adminPassword && activeTab === 'orders') {
      loadOrders();
    }
  }, [adminPassword, activeTab, loadOrders]);

  const handleConfirmPayment = async (invoiceNumber) => {
    if (!window.confirm(`Konfirmasi lunas dan kirim otomatis kode/file untuk ${invoiceNumber}?`)) {
      return;
    }
    try {
      await adminFetch('/api/orders/confirm-payment', {
        method: 'POST',
        body: JSON.stringify({
          invoice_number: invoiceNumber,
          payment_reference: 'ADMIN-CONFIRMED',
        }),
      });
      showToast(`Pesanan ${invoiceNumber} lunas & produk digital telah dikirim ke pembeli!`);
      loadOrders();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // ============================================================================
  // 3. FUNGSI LIVE CHAT PEMBELI PER PRODUK
  // ============================================================================
  const loadChatRooms = useCallback(async () => {
    if (!adminPassword) return;
    try {
      const data = await adminFetch('/api/chat');
      setChatRooms(data.rooms || []);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }, [adminPassword, adminFetch, showToast]);

  const loadRoomMessages = useCallback(
    async (userId) => {
      if (!adminPassword || !userId) return;
      try {
        const data = await adminFetch(`/api/chat?room_user_id=${userId}`);
        setChatMessages(data.messages || []);
      } catch (err) {
        showToast(err.message, 'error');
      }
    },
    [adminPassword, adminFetch, showToast]
  );

  useEffect(() => {
    if (!adminPassword || activeTab !== 'chat') return;
    loadChatRooms();
    const timer = setInterval(() => {
      loadChatRooms();
      if (selectedRoomUser?.id) {
        loadRoomMessages(selectedRoomUser.id);
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [adminPassword, activeTab, selectedRoomUser, loadChatRooms, loadRoomMessages]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const handleSelectChatUser = (user) => {
    setSelectedRoomUser(user);
    loadRoomMessages(user.id);
  };

  const handleSendAdminChat = async (e, customText = null) => {
    if (e) e.preventDefault();
    const textToSend = customText !== null ? customText : chatInput;
    if (!selectedRoomUser || !textToSend.trim()) return;

    setSendingChat(true);
    try {
      await adminFetch('/api/chat', {
        method: 'POST',
        body: JSON.stringify({
          room_user_id: selectedRoomUser.id,
          message: textToSend,
        }),
      });
      if (customText === null) setChatInput('');
      await loadRoomMessages(selectedRoomUser.id);
      await loadChatRooms();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSendingChat(false);
    }
  };

  const handleSendChatImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !selectedRoomUser) return;
    e.target.value = '';
    setSendingChat(true);
    try {
      const uploaded = await uploadFileToR2(file, 'chats');
      await adminFetch('/api/chat', {
        method: 'POST',
        body: JSON.stringify({
          room_user_id: selectedRoomUser.id,
          image_url: uploaded.publicUrl,
        }),
      });
      await loadRoomMessages(selectedRoomUser.id);
      showToast('Gambar terkirim.');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSendingChat(false);
    }
  };

  // ============================================================================
  // 4. FUNGSI MODERASI ULASAN PEMBELI
  // ============================================================================
  const loadReviews = useCallback(async () => {
    if (!adminPassword) return;
    setLoadingReviews(true);
    try {
      const data = await adminFetch('/api/reviews');
      setReviews(data.reviews || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoadingReviews(false);
    }
  }, [adminPassword, adminFetch, showToast]);

  useEffect(() => {
    if (adminPassword && activeTab === 'reviews') {
      loadReviews();
    }
  }, [adminPassword, activeTab, loadReviews]);

  const handleToggleHideReview = async (rev) => {
    try {
      await adminFetch(`/api/reviews/${rev.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_hidden: !rev.is_hidden }),
      });
      showToast(rev.is_hidden ? 'Ulasan ditampilkan kembali.' : 'Ulasan disembunyikan.');
      loadReviews();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteReview = async (rev) => {
    if (!window.confirm('Hapus permanen ulasan dan fotonya? Rating produk otomatis diperbarui.')) {
      return;
    }
    try {
      await adminFetch(`/api/reviews/${rev.id}`, { method: 'DELETE' });
      showToast('Ulasan dan fotonya berhasil dihapus.');
      loadReviews();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // ============================================================================
  // 5. FUNGSI RILIS UPDATE APK (OTA)
  // ============================================================================
  const loadCurrentVersion = useCallback(async () => {
    try {
      const res = await fetch('/api/app/version');
      const rawText = await res.text();
      const data = rawText ? JSON.parse(rawText) : {};
      if (res.ok) {
        setCurrentVersion(data);
        setVersionForm((prev) => ({
          ...prev,
          version_code: String((data.version_code || 1) + 1),
          version_name: prev.version_name || '1.0.1',
        }));
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  }, [showToast]);

  useEffect(() => {
    if (adminPassword && activeTab === 'apk') {
      loadCurrentVersion();
    }
  }, [adminPassword, activeTab, loadCurrentVersion]);

  const handleUploadApkFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingField('apk');
    try {
      const uploaded = await uploadFileToR2(file, 'apk');
      setVersionForm((prev) => ({ ...prev, apk_download_url: uploaded.publicUrl }));
      showToast('File APK berhasil diunggah ke Cloudflare R2.');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploadingField('');
    }
  };

  const handlePublishVersion = async (e) => {
    e.preventDefault();
    setSavingVersion(true);
    try {
      await adminFetch('/api/admin/versions', {
        method: 'POST',
        body: JSON.stringify({
          version_code: Number(versionForm.version_code),
          version_name: versionForm.version_name,
          apk_download_url: versionForm.apk_download_url,
          release_notes: versionForm.release_notes,
          is_force_update: versionForm.is_force_update,
        }),
      });
      showToast(`Versi APK v${versionForm.version_name} berhasil dirilis ke semua HP pembeli!`);
      loadCurrentVersion();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingVersion(false);
    }
  };

  // ============================================================================
  // RENDER: HALAMAN LOGIN ADMIN
  // ============================================================================
  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center">
        Memuat dasbor admin...
      </div>
    );
  }

  if (!adminPassword) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4"
        >
          <div>
            <h1 className="text-xl font-bold text-emerald-400">BarbarGame Store — Web Admin</h1>
            <p className="text-sm text-slate-400 mt-1">
              Masukkan Password Admin dari file .env.local untuk mengelola toko.
            </p>
          </div>
          {authError && (
            <div className="bg-red-950/70 border border-red-700 text-red-200 text-sm p-3 rounded-lg">
              {authError}
            </div>
          )}
          <div>
            <label className="block text-xs uppercase tracking-wider text-slate-400 mb-1">
              Password Admin
            </label>
            <input
              type="password"
              required
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Masukkan ADMIN_PASSWORD..."
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>
          <button
            type="submit"
            className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-2.5 rounded-lg text-sm transition"
          >
            Masuk Dasbor Admin
          </button>
        </form>
      </div>
    );
  }

  // ============================================================================
  // RENDER: DASBOR UTAMA WEB ADMIN
  // ============================================================================
  const totalPages = Math.max(1, Math.ceil(totalProducts / 25));
  const formImages = extractProductImages(productForm);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Notifikasi Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium border ${
            toast.type === 'error'
              ? 'bg-red-950 border-red-700 text-red-100'
              : 'bg-emerald-950 border-emerald-600 text-emerald-100'
          }`}
        >
          {toast.message}
        </div>
      )}

      {/* Header & Navigasi */}
      <header className="bg-slate-900 border-b border-slate-800 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="font-bold text-lg text-emerald-400">BarbarGame Admin</span>
            <span className="ml-2 text-xs bg-slate-800 text-slate-300 px-2 py-0.5 rounded">
              {totalProducts} SKU
            </span>
          </div>

          <nav className="flex flex-wrap gap-1.5">
            {[
              { id: 'products', label: '1. Produk & Stok' },
              { id: 'orders', label: '2. Pesanan' },
              { id: 'chat', label: '3. Live Chat' },
              { id: 'reviews', label: '4. Moderasi Ulasan' },
              { id: 'apk', label: '5. Update APK' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  activeTab === tab.id
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
            <button
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 text-red-400 hover:bg-red-950"
            >
              Keluar
            </button>
          </nav>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 md:p-6">
        {/* ================================================================== */}
        {/* TAB 1: PRODUK & STOK (1.000 SKU)                                   */}
        {/* ================================================================== */}
        {activeTab === 'products' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 p-4 rounded-xl border border-slate-800">
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => {
                    setProductForm(EMPTY_PRODUCT_FORM);
                    setShowProductModal(true);
                  }}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-3.5 py-2 rounded-lg"
                >
                  + Tambah Produk
                </button>

                <button
                  onClick={handleDownloadTemplateExcel}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold px-3.5 py-2 rounded-lg border border-slate-700"
                >
                  Download Template Excel
                </button>

                <label className="bg-sky-700 hover:bg-sky-600 text-white text-xs font-semibold px-3.5 py-2 rounded-lg cursor-pointer">
                  Import Excel / CSV
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleImportExcel}
                    className="hidden"
                  />
                </label>

                <label className="bg-indigo-700 hover:bg-indigo-600 text-white text-xs font-semibold px-3.5 py-2 rounded-lg cursor-pointer">
                  Upload Foto Massal (Nama File = SKU)
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleBulkPhotoUpload}
                    className="hidden"
                  />
                </label>
              </div>

              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setProductPage(1);
                  setSearchQuery(e.target.value);
                }}
                placeholder="Cari SKU atau nama produk..."
                className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs w-full sm:w-64 focus:outline-none focus:border-emerald-500"
              />
            </div>

            {bulkProgress && (
              <div className="bg-sky-950/70 border border-sky-700 text-sky-200 text-xs px-4 py-2.5 rounded-lg">
                {bulkProgress}
              </div>
            )}

            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-800/80 text-slate-300 uppercase">
                  <tr>
                    <th className="p-3">Foto</th>
                    <th className="p-3">SKU & Nama Produk</th>
                    <th className="p-3">Kategori</th>
                    <th className="p-3">Harga</th>
                    <th className="p-3">Tipe Kirim</th>
                    <th className="p-3">Stok</th>
                    <th className="p-3">Rating</th>
                    <th className="p-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {loadingProducts ? (
                    <tr>
                      <td colSpan={8} className="p-6 text-center text-slate-400">
                        Memuat daftar produk...
                      </td>
                    </tr>
                  ) : products.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-6 text-center text-slate-400">
                        Belum ada produk. Klik &quot;+ Tambah Produk&quot; atau &quot;Import Excel / CSV&quot;.
                      </td>
                    </tr>
                  ) : (
                    products.map((prod) => {
                      const prodImgs = extractProductImages(prod);
                      return (
                        <tr key={prod.id} className="hover:bg-slate-800/40">
                          <td className="p-3">
                            {prod.thumbnail_url ? (
                              <div className="relative inline-block">
                                <img
                                  src={prod.thumbnail_url}
                                  alt={prod.name}
                                  className="w-12 h-12 rounded-lg object-contain bg-slate-800 border border-slate-700"
                                />
                                {prodImgs.length > 1 && (
                                  <span className="absolute -bottom-1 -right-1 bg-emerald-700 text-white text-[9px] font-bold px-1 rounded">
                                    {prodImgs.length}x
                                  </span>
                                )}
                              </div>
                            ) : (
                              <div className="w-12 h-12 rounded-lg bg-slate-800 flex items-center justify-center text-[10px] text-slate-500">
                                No Img
                              </div>
                            )}
                          </td>
                          <td className="p-3">
                            <div className="font-mono text-[11px] text-emerald-400">{prod.sku}</div>
                            <div className="font-semibold text-slate-100">{prod.name}</div>
                            {!prod.is_active && (
                              <span className="text-[10px] bg-red-950 text-red-300 px-1.5 py-0.5 rounded">
                                Nonaktif
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-slate-300">{prod.category}</td>
                          <td className="p-3 font-semibold text-slate-100">
                            Rp {Number(prod.price).toLocaleString('id-ID')}
                          </td>
                          <td className="p-3 text-slate-300">{prod.delivery_type}</td>
                          <td className="p-3">
                            <span
                              className={`font-bold px-2 py-0.5 rounded ${
                                prod.stock_count > 0
                                  ? 'bg-emerald-950 text-emerald-300'
                                  : 'bg-red-950 text-red-300'
                              }`}
                            >
                              {prod.stock_count}
                            </span>
                          </td>
                          <td className="p-3 text-amber-400">
                            ★ {Number(prod.rating_avg || 0).toFixed(1)} ({prod.review_count || 0})
                          </td>
                          <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                            {prod.delivery_type === 'voucher_code' && (
                              <button
                                onClick={() => {
                                  setStockModalProduct(prod);
                                  setCodesText('');
                                }}
                                className="bg-amber-600/20 border border-amber-600/50 text-amber-300 hover:bg-amber-600/30 px-2.5 py-1 rounded"
                              >
                                + Kode
                              </button>
                            )}
                            <button
                              onClick={() => {
                                const imgs = extractProductImages(prod);
                                setProductForm({
                                  id: prod.id,
                                  sku: prod.sku,
                                  name: prod.name,
                                  category: prod.category,
                                  description: prod.description || '',
                                  delivery_type: prod.delivery_type,
                                  price: prod.price,
                                  wholesale_min_qty: prod.wholesale_min_qty || 0,
                                  wholesale_price: prod.wholesale_price || '',
                                  thumbnail_url: prod.thumbnail_url || imgs[0] || '',
                                  image_urls: imgs,
                                  file_r2_key: prod.file_r2_key || '',
                                  stock_count: prod.stock_count,
                                  is_active: prod.is_active,
                                });
                                setShowProductModal(true);
                              }}
                              className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-2.5 py-1 rounded"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => handleDeleteProduct(prod)}
                              className="bg-red-950 hover:bg-red-900 text-red-300 px-2.5 py-1 rounded"
                            >
                              Hapus
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                Halaman {productPage} dari {totalPages} (Total {totalProducts} produk)
              </span>
              <div className="space-x-2">
                <button
                  disabled={productPage <= 1}
                  onClick={() => setProductPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 bg-slate-900 border border-slate-800 rounded disabled:opacity-40"
                >
                  Sebelumnya
                </button>
                <button
                  disabled={productPage >= totalPages}
                  onClick={() => setProductPage((p) => p + 1)}
                  className="px-3 py-1.5 bg-slate-900 border border-slate-800 rounded disabled:opacity-40"
                >
                  Berikutnya
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================== */}
        {/* TAB 2: PESANAN & AUTO-DELIVERY                                     */}
        {/* ================================================================== */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-base font-bold">Daftar Pesanan Masuk</h2>
              <button
                onClick={loadOrders}
                className="bg-slate-800 hover:bg-slate-700 text-xs px-3 py-1.5 rounded-lg"
              >
                Refresh Pesanan
              </button>
            </div>

            <div className="space-y-3">
              {loadingOrders ? (
                <div className="text-sm text-slate-400">Memuat pesanan...</div>
              ) : orders.length === 0 ? (
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center text-sm text-slate-400">
                  Belum ada transaksi pesanan.
                </div>
              ) : (
                orders.map((ord) => (
                  <div
                    key={ord.id}
                    className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                      <div>
                        <span className="font-mono text-xs font-bold text-emerald-400">
                          {ord.invoice_number}
                        </span>
                        <span className="ml-2 text-xs text-slate-400">
                          {new Date(ord.created_at).toLocaleString('id-ID')}
                        </span>
                        <div className="text-xs text-slate-300 mt-0.5">
                          Pembeli: <strong>{ord.users?.full_name}</strong> ({ord.delivery_email} /{' '}
                          {ord.users?.whatsapp})
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <div className="text-sm font-bold">
                            Rp {Number(ord.total_amount).toLocaleString('id-ID')}
                          </div>
                          <span
                            className={`text-[11px] px-2 py-0.5 rounded font-semibold ${
                              ord.status === 'completed'
                                ? 'bg-emerald-950 text-emerald-300'
                                : 'bg-amber-950 text-amber-300'
                            }`}
                          >
                            {ord.status.toUpperCase()}
                          </span>
                        </div>

                        {ord.status === 'pending' && (
                          <button
                            onClick={() => handleConfirmPayment(ord.invoice_number)}
                            className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-3 py-2 rounded-lg"
                          >
                            Konfirmasi Lunas & Kirim Otomatis
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      {(ord.order_items || []).map((item) => (
                        <div key={item.id} className="bg-slate-950 p-2.5 rounded-lg">
                          <div className="flex justify-between">
                            <span>
                              <strong>{item.product_name_snapshot}</strong> ({item.sku_snapshot}) ×{' '}
                              {item.quantity}
                            </span>
                            <span>
                              Rp {(Number(item.unit_price) * item.quantity).toLocaleString('id-ID')}
                            </span>
                          </div>
                          {Array.isArray(item.delivered_payload) &&
                            item.delivered_payload.length > 0 && (
                              <div className="mt-1.5 text-[11px] font-mono text-emerald-300 bg-emerald-950/40 p-2 rounded">
                                Terkirim: {item.delivered_payload.join(' | ')}
                              </div>
                            )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ================================================================== */}
        {/* TAB 3: LIVE CHAT PEMBELI PER PRODUK                                */}
        {/* ================================================================== */}
        {activeTab === 'chat' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 h-[75vh]">
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-y-auto">
              <div className="p-3 border-b border-slate-800 font-bold text-xs uppercase text-slate-400">
                Inbox Pesan Pembeli
              </div>
              {chatRooms.length === 0 ? (
                <div className="p-4 text-xs text-slate-500">Belum ada pesan masuk dari pembeli.</div>
              ) : (
                chatRooms.map((room) => (
                  <button
                    key={room.user.id}
                    onClick={() => handleSelectChatUser(room.user)}
                    className={`w-full text-left p-3 border-b border-slate-800/70 hover:bg-slate-800/50 transition ${
                      selectedRoomUser?.id === room.user.id ? 'bg-slate-800' : ''
                    }`}
                  >
                    <div className="flex justify-between items-center">
                      <span className="font-semibold text-xs text-slate-100">
                        {room.user.full_name}
                      </span>
                      {room.unread && (
                        <span className="bg-emerald-500 text-slate-950 text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                          Baru
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate mt-1">{room.last_message}</div>
                  </button>
                ))
              )}
            </div>

            <div className="md:col-span-2 bg-slate-900 border border-slate-800 rounded-xl flex flex-col overflow-hidden">
              {!selectedRoomUser ? (
                <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
                  Pilih salah satu pembeli di sebelah kiri untuk membalas chat.
                </div>
              ) : (
                <>
                  <div className="p-3 border-b border-slate-800 flex justify-between items-center bg-slate-900">
                    <div>
                      <div className="text-sm font-bold">{selectedRoomUser.full_name}</div>
                      <div className="text-[11px] text-slate-400">
                        {selectedRoomUser.email} • WA: {selectedRoomUser.whatsapp}
                      </div>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-950/60">
                    {chatMessages.map((msg) => {
                      const isAdminMsg = msg.sender_role === 'admin';
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col max-w-[80%] ${
                            isAdminMsg ? 'ml-auto items-end' : 'mr-auto items-start'
                          }`}
                        >
                          {msg.products && (
                            <div className="mb-1 bg-slate-800 border border-slate-700 rounded-lg p-2 flex items-center gap-2.5 text-xs">
                              {msg.products.thumbnail_url && (
                                <img
                                  src={msg.products.thumbnail_url}
                                  alt={msg.products.name}
                                  className="w-10 h-10 rounded object-contain bg-slate-900"
                                />
                              )}
                              <div>
                                <div className="text-[10px] text-emerald-400 font-mono">
                                  Tanya Produk: {msg.products.sku}
                                </div>
                                <div className="font-semibold text-slate-100">{msg.products.name}</div>
                                <div className="text-slate-300">
                                  Rp {Number(msg.products.price).toLocaleString('id-ID')}
                                </div>
                              </div>
                            </div>
                          )}

                          <div
                            className={`px-3.5 py-2 rounded-2xl text-xs space-y-1.5 ${
                              isAdminMsg
                                ? 'bg-emerald-600 text-white rounded-br-sm'
                                : 'bg-slate-800 text-slate-100 rounded-bl-sm'
                            }`}
                          >
                            {msg.image_url && (
                              <a href={msg.image_url} target="_blank" rel="noreferrer">
                                <img
                                  src={msg.image_url}
                                  alt="Lampiran"
                                  className="max-h-48 rounded-lg object-contain"
                                />
                              </a>
                            )}
                            {msg.message && <p className="whitespace-pre-wrap">{msg.message}</p>}
                          </div>
                          <span className="text-[10px] text-slate-500 mt-0.5">
                            {new Date(msg.created_at).toLocaleTimeString('id-ID', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      );
                    })}
                    <div ref={chatBottomRef} />
                  </div>

                  <div className="px-3 py-2 border-t border-slate-800 flex gap-1.5 overflow-x-auto bg-slate-900">
                    {QUICK_REPLIES.map((qr, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSendAdminChat(null, qr)}
                        className="shrink-0 text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-300 px-2.5 py-1 rounded-full"
                      >
                        {qr.slice(0, 38)}...
                      </button>
                    ))}
                  </div>

                  <form
                    onSubmit={(e) => handleSendAdminChat(e, null)}
                    className="p-3 border-t border-slate-800 flex items-center gap-2 bg-slate-900"
                  >
                    <label className="bg-slate-800 hover:bg-slate-700 text-xs px-3 py-2 rounded-lg cursor-pointer">
                      + Foto
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleSendChatImage}
                        className="hidden"
                      />
                    </label>
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Tulis balasan ke pembeli..."
                      className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="submit"
                      disabled={sendingChat}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-4 py-2 rounded-lg"
                    >
                      Kirim
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        )}

        {/* ================================================================== */}
        {/* TAB 4: MODERASI ULASAN PEMBELI                                     */}
        {/* ================================================================== */}
        {activeTab === 'reviews' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-base font-bold">Moderasi Ulasan & Foto Pembeli</h2>
              <button
                onClick={loadReviews}
                className="bg-slate-800 hover:bg-slate-700 text-xs px-3 py-1.5 rounded-lg"
              >
                Refresh Ulasan
              </button>
            </div>

            {loadingReviews ? (
              <div className="text-xs text-slate-400">Memuat ulasan...</div>
            ) : reviews.length === 0 ? (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center text-xs text-slate-400">
                Belum ada ulasan dari pembeli.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className={`bg-slate-900 border rounded-xl p-4 space-y-2.5 ${
                      rev.is_hidden ? 'border-amber-700/60 opacity-70' : 'border-slate-800'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <div className="text-xs font-bold text-emerald-400">
                          {rev.products?.name} ({rev.products?.sku})
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Oleh: {rev.users?.full_name} •{' '}
                          <span className="text-amber-400 font-bold">{'★'.repeat(rev.rating)}</span>
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => handleToggleHideReview(rev)}
                          className="text-[11px] bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded"
                        >
                          {rev.is_hidden ? 'Tampilkan' : 'Sembunyikan'}
                        </button>
                        <button
                          onClick={() => handleDeleteReview(rev)}
                          className="text-[11px] bg-red-950 hover:bg-red-900 text-red-300 px-2.5 py-1 rounded"
                        >
                          Hapus Permanen
                        </button>
                      </div>
                    </div>

                    {rev.comment && <p className="text-xs text-slate-200">{rev.comment}</p>}

                    {Array.isArray(rev.image_urls) && rev.image_urls.length > 0 && (
                      <div className="flex gap-2">
                        {rev.image_urls.map((img, i) => (
                          <a key={i} href={img} target="_blank" rel="noreferrer">
                            <img
                              src={img}
                              alt="Foto ulasan"
                              className="w-16 h-16 rounded-lg object-contain bg-slate-800 border border-slate-700"
                            />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ================================================================== */}
        {/* TAB 5: RILIS UPDATE APK (OTA)                                      */}
        {/* ================================================================== */}
        {activeTab === 'apk' && (
          <div className="max-w-2xl space-y-4">
            {currentVersion && (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-xs space-y-1">
                <div className="text-slate-400">Versi APK Aktif Saat Ini di HP Pembeli:</div>
                <div className="text-base font-bold text-emerald-400">
                  v{currentVersion.version_name} (Version Code: {currentVersion.version_code})
                </div>
                <div className="text-slate-300 break-all">{currentVersion.apk_download_url}</div>
              </div>
            )}

            <form
              onSubmit={handlePublishVersion}
              className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4 text-xs"
            >
              <h2 className="text-base font-bold">Rilis Versi Baru Aplikasi Android</h2>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Version Code (Angka Naik)</label>
                  <input
                    type="number"
                    required
                    value={versionForm.version_code}
                    onChange={(e) =>
                      setVersionForm({ ...versionForm, version_code: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Version Name (Contoh: 1.0.1)</label>
                  <input
                    type="text"
                    required
                    value={versionForm.version_name}
                    onChange={(e) =>
                      setVersionForm({ ...versionForm, version_name: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  Upload File .APK ke Cloudflare R2 atau Tempel Link Langsung
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    required
                    value={versionForm.apk_download_url}
                    onChange={(e) =>
                      setVersionForm({ ...versionForm, apk_download_url: e.target.value })
                    }
                    placeholder="https://pub-xxxx.r2.dev/apk/barbargame-v1.0.1.apk"
                    className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
                  />
                  <label className="bg-sky-700 hover:bg-sky-600 text-white font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap">
                    {uploadingField === 'apk' ? 'Mengunggah...' : 'Pilih File .APK'}
                    <input
                      type="file"
                      accept=".apk,application/vnd.android.package-archive"
                      onChange={handleUploadApkFile}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Catatan Pembaruan (Release Notes)</label>
                <textarea
                  rows={3}
                  value={versionForm.release_notes}
                  onChange={(e) =>
                    setVersionForm({ ...versionForm, release_notes: e.target.value })
                  }
                  placeholder="Perbaikan bug & peningkatan kecepatan chat..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
                />
              </div>

              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={versionForm.is_force_update}
                  onChange={(e) =>
                    setVersionForm({ ...versionForm, is_force_update: e.target.checked })
                  }
                />
                <span>Wajib Update (Pengguna tidak bisa menutup pop-up sebelum memperbarui)</span>
              </label>

              <button
                type="submit"
                disabled={savingVersion}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-2.5 rounded-lg"
              >
                {savingVersion ? 'Menyimpan...' : 'Publikasikan Update APK'}
              </button>
            </form>
          </div>
        )}
      </main>

      {/* ==================================================================== */}
      {/* MODAL TAMBAH / EDIT PRODUK (MAKS. 8 FOTO)                           */}
      {/* ==================================================================== */}
      {showProductModal && (
        <div className="fixed inset-0 z-40 bg-black/75 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveProduct}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-xl p-5 space-y-3 text-xs my-auto max-h-[90vh] overflow-y-auto"
          >
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <h3 className="text-sm font-bold">
                {productForm.id ? 'Edit Produk Digital' : 'Tambah Produk Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 mb-1">Kode SKU *</label>
                <input
                  type="text"
                  required
                  value={productForm.sku}
                  onChange={(e) => setProductForm({ ...productForm, sku: e.target.value })}
                  placeholder="Contoh: MLBB-86"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Kategori</label>
                <input
                  type="text"
                  value={productForm.category}
                  onChange={(e) => setProductForm({ ...productForm, category: e.target.value })}
                  placeholder="Game Voucher / Akun / File"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Nama Produk *</label>
              <input
                type="text"
                required
                value={productForm.name}
                onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                placeholder="Nama lengkap produk yang tampil di aplikasi..."
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-400 mb-1">Harga Jual (Rp) *</label>
                <input
                  type="number"
                  required
                  value={productForm.price}
                  onChange={(e) => setProductForm({ ...productForm, price: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Harga Grosir (Opsional)</label>
                <input
                  type="number"
                  value={productForm.wholesale_price}
                  onChange={(e) =>
                    setProductForm({ ...productForm, wholesale_price: e.target.value })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Min. Qty Grosir</label>
                <input
                  type="number"
                  value={productForm.wholesale_min_qty}
                  onChange={(e) =>
                    setProductForm({ ...productForm, wholesale_min_qty: e.target.value })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 mb-1">Tipe Pengiriman Otomatis</label>
                <select
                  value={productForm.delivery_type}
                  onChange={(e) =>
                    setProductForm({ ...productForm, delivery_type: e.target.value })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
                >
                  <option value="voucher_code">Kode Voucher / Akun (Otomatis)</option>
                  <option value="download_file">File Unduhan R2 (Otomatis)</option>
                  <option value="manual_process">Proses Manual Admin</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Jumlah Stok</label>
                <input
                  type="number"
                  value={productForm.stock_count}
                  onChange={(e) =>
                    setProductForm({ ...productForm, stock_count: e.target.value })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
                />
              </div>
            </div>

            {/* Multi-Foto Produk (Maks. 8 Gambar) */}
            <div className="space-y-2 bg-slate-950/60 border border-slate-800 rounded-xl p-3">
              <div className="flex items-center justify-between gap-2">
                <label className="text-slate-300 font-semibold">
                  Foto Produk ({formImages.length}/{MAX_PRODUCT_IMAGES} — maks. 8 gambar)
                </label>
                <label className="bg-sky-700 hover:bg-sky-600 disabled:opacity-50 text-white font-semibold px-3 py-1.5 rounded-lg cursor-pointer whitespace-nowrap">
                  {uploadingField === 'thumbnail'
                    ? 'Mengunggah...'
                    : formImages.length >= MAX_PRODUCT_IMAGES
                      ? 'Penuh (8/8)'
                      : '+ Upload Foto (Bisa Banyak)'}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={uploadingField === 'thumbnail' || formImages.length >= MAX_PRODUCT_IMAGES}
                    onChange={handleProductImagesUpload}
                    className="hidden"
                  />
                </label>
              </div>

              <input
                type="text"
                value={productForm.thumbnail_url}
                onChange={(e) =>
                  setProductForm({ ...productForm, thumbnail_url: e.target.value })
                }
                placeholder="URL foto utama (otomatis terisi dari foto pertama jika dikosongkan)"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
              />

              {formImages.length > 0 && (
                <div className="grid grid-cols-4 gap-2 pt-1">
                  {formImages.map((imgUrl, idx) => {
                    const isMain = (productForm.thumbnail_url || formImages[0]) === imgUrl;
                    return (
                      <div
                        key={`${imgUrl}-${idx}`}
                        className={`rounded-lg p-1.5 border bg-slate-900 flex flex-col justify-between ${
                          isMain ? 'border-emerald-500' : 'border-slate-700'
                        }`}
                      >
                        <img
                          src={imgUrl}
                          alt={`Foto ${idx + 1}`}
                          className="w-full h-20 object-contain bg-slate-800 rounded"
                        />
                        <div className="text-[10px] text-slate-300 mt-1 truncate">
                          #{idx + 1} {isMain ? '• Utama' : ''}
                        </div>
                        <div className="flex gap-1 mt-1">
                          {!isMain && (
                            <button
                              type="button"
                              onClick={() => handleSetMainProductImage(imgUrl)}
                              className="flex-1 bg-slate-800 hover:bg-slate-700 text-[10px] py-0.5 rounded text-emerald-300"
                            >
                              Utama
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveProductImage(imgUrl)}
                            className="flex-1 bg-red-950 hover:bg-red-900 text-[10px] py-0.5 rounded text-red-300"
                          >
                            Hapus
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {productForm.delivery_type === 'download_file' && (
              <div>
                <label className="block text-slate-400 mb-1">
                  File Digital Unduhan (ZIP / PDF / RAR di R2)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={productForm.file_r2_key}
                    onChange={(e) =>
                      setProductForm({ ...productForm, file_r2_key: e.target.value })
                    }
                    placeholder="digital-files/nama-file.zip"
                    className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
                  />
                  <label className="bg-indigo-700 hover:bg-indigo-600 text-white font-semibold px-3 py-2 rounded-lg cursor-pointer">
                    {uploadingField === 'digital' ? 'Uploading...' : 'Upload File'}
                    <input
                      type="file"
                      onChange={handleProductDigitalUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            )}

            <div>
              <label className="block text-slate-400 mb-1">Deskripsi Produk</label>
              <textarea
                rows={3}
                value={productForm.description}
                onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                placeholder="Jelaskan detail produk, cara klaim, dan garansi..."
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
              />
            </div>

            <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={productForm.is_active}
                onChange={(e) => setProductForm({ ...productForm, is_active: e.target.checked })}
              />
              <span>Tampilkan produk ini di aplikasi pembeli</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingProduct}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
              >
                {savingProduct ? 'Menyimpan...' : 'Simpan Produk'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL TAMBAH STOK KODE VOUCHER / AKUN                                */}
      {/* ==================================================================== */}
      {stockModalProduct && (
        <div className="fixed inset-0 z-40 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddVoucherStock}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg p-5 space-y-3 text-xs"
          >
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <h3 className="text-sm font-bold">
                Isi Stok Kode: {stockModalProduct.name} ({stockModalProduct.sku})
              </h3>
              <button
                type="button"
                onClick={() => setStockModalProduct(null)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <p className="text-slate-400">
              Tempel daftar kode voucher / lisensi / akun (<strong>1 baris = 1 stok</strong>). Jumlah
              stok produk otomatis bertambah sesuai jumlah baris.
            </p>

            <textarea
              rows={8}
              required
              value={codesText}
              onChange={(e) => setCodesText(e.target.value)}
              placeholder={'KODE-VOUCHER-001\nKODE-VOUCHER-002\nKODE-VOUCHER-003'}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 font-mono text-xs"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStockModalProduct(null)}
                className="px-4 py-2 rounded-lg bg-slate-800"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingStock}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
              >
                {savingStock ? 'Menyimpan...' : 'Simpan ke Brankas Stok'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}