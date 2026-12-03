const NativeFileSaver = {
  getTimestampSuffix() {
    const now = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return (
      now.getFullYear() +
      "-" +
      p(now.getMonth() + 1) +
      "-" +
      p(now.getDate()) +
      "_" +
      p(now.getHours()) +
      p(now.getMinutes()) +
      p(now.getSeconds())
    );
  },

  utf8ToBase64(str) {
    const utf8Bytes = new TextEncoder().encode(str);
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < utf8Bytes.length; i += chunkSize) {
      const chunk = utf8Bytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode.apply(null, chunk);
    }
    return btoa(binary);
  },

  showBackupModal(fileName, content, savedLocation, shareUri) {
    const existing = document.getElementById("backup-result-overlay");
    if (existing) existing.remove();

    const isJson = fileName.endsWith(".json");
    const overlay = document.createElement("div");
    overlay.id = "backup-result-overlay";
    overlay.style.cssText =
      "position:fixed; inset:0; background:rgba(15,23,42,0.82); z-index:9999; " +
      "display:flex; align-items:center; justify-content:center; padding:16px;";

    overlay.innerHTML =
      '<div style="background:#ffffff; width:100%; max-width:380px; border-radius:16px; padding:18px; box-shadow:0 12px 32px rgba(0,0,0,0.35);">' +
      '<div style="font-size:16px; font-weight:800; color:#0f172a; margin-bottom:4px;">✅ File Backup / Laporan Siap</div>' +
      '<div style="font-size:12px; color:#475569; margin-bottom:10px;">Nama file: <strong>' + fileName + '</strong><br/>Status: <strong>' + savedLocation + '</strong></div>' +
      (isJson
        ? '<textarea id="backup-raw-text" readonly style="width:100%; height:105px; font-size:11px; font-family:monospace; padding:8px; border:1px solid #cbd5e1; border-radius:8px; box-sizing:border-box; margin-bottom:10px;"></textarea>'
        : '<div style="font-size:12px; background:#f0fdf4; color:#166534; padding:10px; border-radius:8px; border:1px solid #bbf7d0; margin-bottom:10px;">Gunakan tombol <strong>Bagikan / Simpan</strong> di bawah untuk menyimpan ke File Manager, Google Drive, atau WhatsApp.</div>') +
      '<div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:8px;">' +
      '<button type="button" id="btn-share-again-modal" class="btn btn-primary">📤 Bagikan / Simpan</button>' +
      (isJson
        ? '<button type="button" id="btn-copy-backup-text" class="btn btn-secondary">📋 Salin Teks</button>'
        : '<button type="button" id="btn-close-backup-modal" class="btn btn-secondary">Tutup</button>') +
      '</div>' +
      (isJson
        ? '<button type="button" id="btn-close-backup-modal" class="btn btn-secondary" style="width:100%;">Tutup</button>'
        : '') +
      '</div>';

    document.body.appendChild(overlay);

    const shareBtn = document.getElementById("btn-share-again-modal");
    if (shareBtn) {
      shareBtn.addEventListener("click", async () => {
        const cap = window.Capacitor;
        const Share = cap && cap.Plugins && cap.Plugins.Share;
        if (Share && shareUri) {
          try {
            await Share.share({
              title: fileName,
              text: "File " + fileName,
              url: shareUri,
              dialogTitle: "Simpan atau Bagikan File"
            });
            return;
          } catch (e) {}
        }
        if (typeof Utils !== "undefined") {
          Utils.showToast("Gunakan tombol Salin Teks jika menu share tidak tersedia.");
        }
      });
    }

    if (isJson) {
      const ta = document.getElementById("backup-raw-text");
      if (ta) ta.value = content;
      const copyBtn = document.getElementById("btn-copy-backup-text");
      if (copyBtn) {
        copyBtn.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(content);
            if (typeof Utils !== "undefined") Utils.showToast("Teks backup disalin! Tempel di Catatan / WhatsApp.");
          } catch (e) {
            ta.select();
            document.execCommand("copy");
            if (typeof Utils !== "undefined") Utils.showToast("Teks backup disalin!");
          }
        });
      }
    }

    document.getElementById("btn-close-backup-modal").addEventListener("click", () => overlay.remove());
  },

  async saveTextFile({ fileName, content, mimeType, title }) {
    const cap = window.Capacitor;
    const Filesystem = cap && cap.Plugins && cap.Plugins.Filesystem;
    const Share = cap && cap.Plugins && cap.Plugins.Share;

    if (Filesystem) {
      const base64Data = this.utf8ToBase64(content);
      let shareUri = "";
      let statusInfo = "";

      try {
        const docSaved = await Filesystem.writeFile({
          path: fileName,
          data: base64Data,
          directory: "DOCUMENTS",
          recursive: true
        });
        if (docSaved && docSaved.uri) {
          shareUri = docSaved.uri;
          statusInfo = "Tersimpan di Documents/" + fileName;
        }
      } catch (docErr) {
        console.warn("DOCUMENTS write skipped:", docErr);
      }

      try {
        const cacheSaved = await Filesystem.writeFile({
          path: fileName,
          data: base64Data,
          directory: "CACHE",
          recursive: true
        });
        if (cacheSaved && cacheSaved.uri) {
          shareUri = cacheSaved.uri;
          if (!statusInfo) {
            statusInfo = "Siap disimpan via Menu Bagikan";
          }
        }
      } catch (cacheErr) {
        console.warn("CACHE write error:", cacheErr);
      }

      if (shareUri) {
        this.showBackupModal(fileName, content, statusInfo, shareUri);
        if (Share) {
          try {
            await Share.share({
              title: title || fileName,
              text: "File " + fileName,
              url: shareUri,
              dialogTitle: "Simpan atau Bagikan File"
            });
          } catch (shareErr) {
            console.warn("Share cancelled/error:", shareErr);
          }
        }
        return statusInfo;
      }
    }

    const blob = new Blob([content], { type: mimeType });
    if (navigator.canShare && typeof File !== "undefined") {
      try {
        const fileObj = new File([blob], fileName, { type: mimeType });
        if (navigator.canShare({ files: [fileObj] })) {
          await navigator.share({
            title: title || fileName,
            files: [fileObj]
          });
          this.showBackupModal(fileName, content, "Dibagikan via Menu Share", "");
          return fileName;
        }
      } catch (e) {}
    }

    const reader = new FileReader();
    const dataUrl = await new Promise((resolve, reject) => {
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Gagal mengonversi file"));
      reader.readAsDataURL(blob);
    });

    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    this.showBackupModal(fileName, content, "Folder Download / Salin Teks", "");
    return "Folder Download/" + fileName;
  }
};

const PinGuard = {
  SESSION_MS: 5 * 60 * 1000,
  unlockedUntil: 0,

  async getPinConfig() {
    try {
      const cfg = await WarungDB.get("settings", "security_pin");
      return {
        enabled: Boolean(cfg && cfg.enabled && cfg.pin),
        pin: cfg && cfg.pin ? String(cfg.pin) : ""
      };
    } catch (e) {
      return { enabled: false, pin: "" };
    }
  },

  isSessionUnlocked() {
    return Date.now() < this.unlockedUntil;
  },

  lockNow() {
    this.unlockedUntil = 0;
  },

  promptModal(actionLabel) {
    return new Promise((resolve) => {
      const existing = document.getElementById("pin-guard-overlay");
      if (existing) existing.remove();

      const overlay = document.createElement("div");
      overlay.id = "pin-guard-overlay";
      overlay.style.cssText =
        "position:fixed; inset:0; background:rgba(15,23,42,0.78); z-index:9999; " +
        "display:flex; align-items:center; justify-content:center; padding:16px;";

      overlay.innerHTML =
        '<div style="background:#ffffff; width:100%; max-width:340px; border-radius:16px; padding:18px; box-shadow:0 12px 32px rgba(0,0,0,0.35);">' +
        '<div style="font-size:16px; font-weight:800; color:#0f172a; margin-bottom:4px;">🔐 Verifikasi PIN Pemilik</div>' +
        '<div style="font-size:12.5px; color:#475569; margin-bottom:12px;">Masukkan PIN untuk mengakses: <strong>' + actionLabel + '</strong></div>' +
        '<input type="password" id="pin-guard-input" inputmode="numeric" maxlength="6" placeholder="••••" ' +
        'style="width:100%; box-sizing:border-box; font-size:22px; letter-spacing:8px; text-align:center; font-weight:800; padding:10px; border:2px solid #cbd5e1; border-radius:10px; outline:none;" />' +
        '<div id="pin-guard-error" style="color:#dc2626; font-size:12px; min-height:18px; margin-top:6px;"></div>' +
        '<div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:8px;">' +
        '<button type="button" id="pin-guard-cancel" class="btn btn-secondary">Batal</button>' +
        '<button type="button" id="pin-guard-submit" class="btn btn-primary">Buka Kunci</button>' +
        '</div>' +
        '</div>';

      document.body.appendChild(overlay);
      const inp = document.getElementById("pin-guard-input");
      const errEl = document.getElementById("pin-guard-error");
      const cancelBtn = document.getElementById("pin-guard-cancel");
      const submitBtn = document.getElementById("pin-guard-submit");

      setTimeout(() => inp && inp.focus(), 50);

      const finish = (val) => {
        overlay.remove();
        resolve(val);
      };

      cancelBtn.addEventListener("click", () => finish(null));
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) finish(null);
      });

      const handleCheck = () => {
        const val = (inp.value || "").trim();
        if (!val) {
          errEl.textContent = "PIN wajib diisi.";
          inp.focus();
          return;
        }
        finish(val);
      };

      submitBtn.addEventListener("click", handleCheck);
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          handleCheck();
        }
      });
    });
  },

  async verify(actionLabel = "Menu Terproteksi") {
    const cfg = await this.getPinConfig();
    if (!cfg.enabled) return true;
    if (this.isSessionUnlocked()) return true;

    while (true) {
      const entered = await this.promptModal(actionLabel);
      if (entered === null) return false;
      if (entered === cfg.pin) {
        this.unlockedUntil = Date.now() + this.SESSION_MS;
        if (typeof Utils !== "undefined") {
          Utils.showToast("Akses pemilik dibuka (5 menit).");
        }
        return true;
      }
      if (typeof Utils !== "undefined") {
        Utils.showToast("PIN salah!", "danger");
      }
    }
  }
};

const ExcelExporter = {
  esc(val) {
    if (val === null || val === undefined) return "";
    return String(val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  },

  num(val) {
    return Math.round(Number(val) || 0);
  },

  pad2(n) {
    return String(n).padStart(2, "0");
  },

  getMonthBounds(year, month1to12) {
    const start = year + "-" + this.pad2(month1to12) + "-01";
    const lastDay = new Date(year, month1to12, 0).getDate();
    const end = year + "-" + this.pad2(month1to12) + "-" + this.pad2(lastDay);
    return { start, end, ym: year + "-" + this.pad2(month1to12) };
  },

  openExportDialog() {
    const existing = document.getElementById("excel-export-overlay");
    if (existing) existing.remove();

    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth() + 1;
    const todayStr = curYear + "-" + this.pad2(curMonth) + "-" + this.pad2(now.getDate());
    const thisMonth = this.getMonthBounds(curYear, curMonth);

    const prevDate = new Date(curYear, curMonth - 2, 1);
    const prevMonth = this.getMonthBounds(prevDate.getFullYear(), prevDate.getMonth() + 1);

    const overlay = document.createElement("div");
    overlay.id = "excel-export-overlay";
    overlay.style.cssText =
      "position:fixed; inset:0; background:rgba(15,23,42,0.78); z-index:9999; " +
      "display:flex; align-items:center; justify-content:center; padding:16px;";

    overlay.innerHTML =
      '<div style="background:#ffffff; width:100%; max-width:380px; border-radius:16px; padding:18px; box-shadow:0 12px 32px rgba(0,0,0,0.35);">' +
      '<div style="font-size:16px; font-weight:800; color:#0f172a; margin-bottom:4px;">📗 Pilih Periode Ekspor Excel</div>' +
      '<div style="font-size:12px; color:#475569; margin-bottom:12px;">Default terpilih <strong>Bulan Ini</strong> agar file ringkas &amp; rapi.</div>' +

      '<div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:12px;">' +
      '<button type="button" class="chip-btn active" id="xls-preset-thismonth">Bulan Ini</button>' +
      '<button type="button" class="chip-btn" id="xls-preset-prevmonth">Bulan Lalu</button>' +
      '<button type="button" class="chip-btn" id="xls-preset-today">Hari Ini</button>' +
      '<button type="button" class="chip-btn" id="xls-preset-all">Semua Data</button>' +
      '</div>' +

      '<div class="form-group" style="margin-bottom:10px;">' +
      '<label style="font-size:12px; font-weight:700; color:#334155;">Pilih Bulan Tertentu</label>' +
      '<input type="month" id="xls-month-picker" class="form-control" value="' + thisMonth.ym + '" />' +
      '</div>' +

      '<div class="form-row" style="margin-bottom:10px;">' +
      '<div class="form-group">' +
      '<label style="font-size:12px; font-weight:700; color:#334155;">Dari Tanggal</label>' +
      '<input type="date" id="xls-start-date" class="form-control" value="' + thisMonth.start + '" />' +
      '</div>' +
      '<div class="form-group">' +
      '<label style="font-size:12px; font-weight:700; color:#334155;">Sampai Tanggal</label>' +
      '<input type="date" id="xls-end-date" class="form-control" value="' + thisMonth.end + '" />' +
      '</div>' +
      '</div>' +

      '<div id="xls-period-info" style="font-size:11.5px; color:#15803d; background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:8px; margin-bottom:12px;">' +
      'Periode: <strong>' + thisMonth.start + ' s/d ' + thisMonth.end + '</strong>' +
      '</div>' +

      '<div style="display:grid; grid-template-columns:1fr 1.3fr; gap:8px;">' +
      '<button type="button" id="xls-cancel-btn" class="btn btn-secondary">Batal</button>' +
      '<button type="button" id="xls-confirm-btn" class="btn btn-primary">⬇️ Simpan / Bagikan</button>' +
      '</div>' +
      '</div>';

    document.body.appendChild(overlay);

    const monthInp = document.getElementById("xls-month-picker");
    const startInp = document.getElementById("xls-start-date");
    const endInp = document.getElementById("xls-end-date");
    const infoBox = document.getElementById("xls-period-info");
    const presetBtns = ["xls-preset-thismonth", "xls-preset-prevmonth", "xls-preset-today", "xls-preset-all"];

    const setActivePreset = (activeId) => {
      presetBtns.forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle("active", id === activeId);
      });
    };

    const refreshLabel = () => {
      const s = startInp.value;
      const e = endInp.value;
      if (!s && !e) {
        infoBox.innerHTML = "Periode: <strong>Semua Data (Dari Awal s/d Sekarang)</strong>";
      } else {
        infoBox.innerHTML = "Periode: <strong>" + (s || "Awal") + " s/d " + (e || "Sekarang") + "</strong>";
      }
    };

    document.getElementById("xls-preset-thismonth").addEventListener("click", () => {
      monthInp.value = thisMonth.ym;
      startInp.value = thisMonth.start;
      endInp.value = thisMonth.end;
      setActivePreset("xls-preset-thismonth");
      refreshLabel();
    });

    document.getElementById("xls-preset-prevmonth").addEventListener("click", () => {
      monthInp.value = prevMonth.ym;
      startInp.value = prevMonth.start;
      endInp.value = prevMonth.end;
      setActivePreset("xls-preset-prevmonth");
      refreshLabel();
    });

    document.getElementById("xls-preset-today").addEventListener("click", () => {
      monthInp.value = thisMonth.ym;
      startInp.value = todayStr;
      endInp.value = todayStr;
      setActivePreset("xls-preset-today");
      refreshLabel();
    });

    document.getElementById("xls-preset-all").addEventListener("click", () => {
      monthInp.value = "";
      startInp.value = "";
      endInp.value = "";
      setActivePreset("xls-preset-all");
      refreshLabel();
    });

    monthInp.addEventListener("change", () => {
      if (!monthInp.value) return;
      const parts = monthInp.value.split("-");
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const b = this.getMonthBounds(y, m);
      startInp.value = b.start;
      endInp.value = b.end;
      setActivePreset("");
      refreshLabel();
    });

    startInp.addEventListener("change", () => {
      setActivePreset("");
      refreshLabel();
    });
    endInp.addEventListener("change", () => {
      setActivePreset("");
      refreshLabel();
    });

    document.getElementById("xls-cancel-btn").addEventListener("click", () => overlay.remove());
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) overlay.remove();
    });

    document.getElementById("xls-confirm-btn").addEventListener("click", async () => {
      const startDate = startInp.value || "";
      const endDate = endInp.value || "";
      if (startDate && endDate && startDate > endDate) {
        if (typeof Utils !== "undefined") {
          Utils.showToast("Tanggal mulai tidak boleh melebihi tanggal akhir!", "danger");
        }
        return;
      }
      overlay.remove();
      try {
        const savedInfo = await this.exportFullWorkbook({ startDate, endDate });
        if (typeof Utils !== "undefined") {
          Utils.showToast("Excel: " + savedInfo);
        }
      } catch (err) {
        if (typeof Utils !== "undefined") {
          Utils.showToast("Gagal ekspor Excel: " + err.message, "danger");
        }
      }
    });
  },

  isDateInRange(dateStr, startDate, endDate) {
    if (!startDate && !endDate) return true;
    const d = String(dateStr || "").slice(0, 10);
    if (!d) return false;
    if (startDate && d < startDate) return false;
    if (endDate && d > endDate) return false;
    return true;
  },

  async exportFullWorkbook({ startDate = "", endDate = "" } = {}) {
    const [storeCfg, products, allTransactions, allDebts, allStockLogs] = await Promise.all([
      WarungDB.get("settings", "store_config"),
      WarungDB.getAll("products"),
      WarungDB.getAll("transactions"),
      WarungDB.getAll("debts"),
      WarungDB.getAll("stock_logs")
    ]);

    const storeName = (storeCfg && storeCfg.storeName) || "WARUNG MADURA";
    const today = typeof Utils !== "undefined" ? Utils.getTodayISO() : new Date().toISOString().slice(0, 10);

    const transactions = allTransactions.filter((t) => this.isDateInRange(t.date, startDate, endDate));
    const debts = allDebts.filter((d) => this.isDateInRange(d.date, startDate, endDate));
    const stockLogs = allStockLogs.filter((l) => this.isDateInRange(l.date, startDate, endDate));

    products.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    transactions.sort((a, b) => (b.date + " " + (b.time || "")).localeCompare(a.date + " " + (a.time || "")));
    debts.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    stockLogs.sort((a, b) => (b.date + " " + (b.time || "")).localeCompare(a.date + " " + (a.time || "")));

    const periodLabel = !startDate && !endDate
      ? "Semua Periode (Dari Awal s/d " + today + ")"
      : (startDate || "Awal") + " s/d " + (endDate || "Sekarang");

    const totalNota = transactions.length;
    const totalGrossSales = transactions.reduce((s, t) => s + this.num(t.totalAmount), 0);
    const totalRealizedRev = transactions.reduce((s, t) => s + this.num(t.realizedRevenue), 0);
    const totalRealizedProfit = transactions.reduce((s, t) => s + this.num(t.realizedProfit), 0);
    const totalPiutangPeriode = debts
      .filter((d) => d.status !== "LUNAS")
      .reduce((s, d) => s + this.num(d.remainingAmount), 0);

    let totalAssetModal = 0;
    let totalAssetJual = 0;
    products.forEach((p) => {
      const sz = Math.max(1, Number(p.packSize) || 1);
      const units = Number(p.totalSmallestUnits) || 0;
      const buyUnit = sz > 1 ? (Number(p.buyPriceRetail) || (Number(p.buyPricePack) || 0) / sz) : (Number(p.buyPricePack) || 0);
      const sellUnit = sz > 1 ? (Number(p.sellPriceRetail) || (Number(p.sellPricePack) || 0) / sz) : (Number(p.sellPricePack) || 0);
      totalAssetModal += units * buyUnit;
      totalAssetJual += units * sellUnit;
    });

    const thStyle = 'style="background:#0f172a; color:#ffffff; font-weight:bold; border:1px solid #334155; padding:6px;"';
    const tdStyle = 'style="border:1px solid #cbd5e1; padding:5px;"';
    const numStyle = 'style="border:1px solid #cbd5e1; padding:5px; text-align:right;"';

    let html =
      '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">' +
      '<head><meta charset="UTF-8" /></head><body>' +
      '<h2>PEMBUKUAN TOKO: ' + this.esc(storeName.toUpperCase()) + '</h2>' +
      '<p><strong>Periode Laporan:</strong> ' + this.esc(periodLabel) + ' &nbsp;|&nbsp; <strong>Dicetak:</strong> ' + this.esc(today) + '</p>';

    html +=
      '<h3>1. RINGKASAN KEUANGAN (' + this.esc(periodLabel) + ')</h3>' +
      '<table>' +
      '<tr><th ' + thStyle + '>Keterangan</th><th ' + thStyle + '>Nilai</th></tr>' +
      '<tr><td ' + tdStyle + '>Jumlah Nota Transaksi (Periode Terpilih)</td><td ' + numStyle + '>' + totalNota + '</td></tr>' +
      '<tr><td ' + tdStyle + '>Nilai Penjualan Kotor + Piutang (Periode Terpilih)</td><td ' + numStyle + '>' + totalGrossSales + '</td></tr>' +
      '<tr><td ' + tdStyle + '>Omzet Masuk / Terealisasi (Periode Terpilih)</td><td ' + numStyle + '>' + totalRealizedRev + '</td></tr>' +
      '<tr><td ' + tdStyle + '>Laba Bersih Terealisasi (Periode Terpilih)</td><td ' + numStyle + '>' + totalRealizedProfit + '</td></tr>' +
      '<tr><td ' + tdStyle + '>Sisa Piutang Belum Lunas (Periode Terpilih)</td><td ' + numStyle + '>' + totalPiutangPeriode + '</td></tr>' +
      '<tr><td ' + tdStyle + '>Nilai Modal Stok di Rak Saat Ini (Posisi Terkini)</td><td ' + numStyle + '>' + this.num(totalAssetModal) + '</td></tr>' +
      '<tr><td ' + tdStyle + '>Estimasi Nilai Jual Stok di Rak Saat Ini (Posisi Terkini)</td><td ' + numStyle + '>' + this.num(totalAssetJual) + '</td></tr>' +
      '</table><br/>';

    html +=
      '<h3>2. RIWAYAT TRANSAKSI PENJUALAN (' + transactions.length + ' Nota)</h3>' +
      '<table><tr>' +
      '<th ' + thStyle + '>No Nota</th>' +
      '<th ' + thStyle + '>Tanggal</th>' +
      '<th ' + thStyle + '>Jam</th>' +
      '<th ' + thStyle + '>Pelanggan</th>' +
      '<th ' + thStyle + '>Metode</th>' +
      '<th ' + thStyle + '>Status</th>' +
      '<th ' + thStyle + '>Rincian Barang</th>' +
      '<th ' + thStyle + '>Total Nota</th>' +
      '<th ' + thStyle + '>Omzet Masuk</th>' +
      '<th ' + thStyle + '>Laba Masuk</th>' +
      '</tr>';

    if (transactions.length === 0) {
      html += '<tr><td colspan="10" ' + tdStyle + '>Tidak ada transaksi pada periode ini.</td></tr>';
    } else {
      transactions.forEach((t) => {
        const itemSummary = Array.isArray(t.items)
          ? t.items.map((it) => it.name + " (" + it.qty + " " + (it.saleMode === "ECERAN" ? "ecer" : "bks") + ")").join(", ")
          : "-";
        const method = t.paymentMethod === "NON_TUNAI"
          ? "NON-TUNAI (" + (t.nonCashChannel || "QRIS") + ")"
          : (t.paymentMethod || "-");

        html +=
          '<tr>' +
          '<td ' + tdStyle + '>' + this.esc(t.invoiceNo) + '</td>' +
          '<td ' + tdStyle + '>' + this.esc(t.date) + '</td>' +
          '<td ' + tdStyle + '>' + this.esc(t.time || "") + '</td>' +
          '<td ' + tdStyle + '>' + this.esc(t.customerName || "Umum") + '</td>' +
          '<td ' + tdStyle + '>' + this.esc(method) + '</td>' +
          '<td ' + tdStyle + '>' + this.esc(t.status || "-") + '</td>' +
          '<td ' + tdStyle + '>' + this.esc(itemSummary) + '</td>' +
          '<td ' + numStyle + '>' + this.num(t.totalAmount) + '</td>' +
          '<td ' + numStyle + '>' + this.num(t.realizedRevenue) + '</td>' +
          '<td ' + numStyle + '>' + this.num(t.realizedProfit) + '</td>' +
          '</tr>';
      });
    }
    html += '</table><br/>';

    html +=
      '<h3>3. BUKU PIUTANG PELANGGAN (' + debts.length + ' Catatan)</h3>' +
      '<table><tr>' +
      '<th ' + thStyle + '>Tanggal</th>' +
      '<th ' + thStyle + '>No Nota</th>' +
      '<th ' + thStyle + '>Nama Pelanggan</th>' +
      '<th ' + thStyle + '>No HP</th>' +
      '<th ' + thStyle + '>Total Hutang</th>' +
      '<th ' + thStyle + '>Sudah Dibayar</th>' +
      '<th ' + thStyle + '>Sisa Hutang</th>' +
      '<th ' + thStyle + '>Status</th>' +
      '</tr>';

    if (debts.length === 0) {
      html += '<tr><td colspan="8" ' + tdStyle + '>Tidak ada catatan piutang pada periode ini.</td></tr>';
    } else {
      debts.forEach((d) => {
        html +=
          '<tr>' +
          '<td ' + tdStyle + '>' + this.esc(d.date || "-") + '</td>' +
          '<td ' + tdStyle + '>' + this.esc(d.invoiceNo || "-") + '</td>' +
          '<td ' + tdStyle + '>' + this.esc(d.customerName || "-") + '</td>' +
          '<td ' + tdStyle + '>' + this.esc(d.customerPhone || "-") + '</td>' +
          '<td ' + numStyle + '>' + this.num(d.totalAmount) + '</td>' +
          '<td ' + numStyle + '>' + this.num(d.paidAmount) + '</td>' +
          '<td ' + numStyle + '>' + this.num(d.remainingAmount) + '</td>' +
          '<td ' + tdStyle + '>' + this.esc(d.status || "-") + '</td>' +
          '</tr>';
      });
    }
    html += '</table><br/>';

    html +=
      '<h3>4. RIWAYAT PERGERAKAN STOK (' + stockLogs.length + ' Log)</h3>' +
      '<table><tr>' +
      '<th ' + thStyle + '>Tanggal</th>' +
      '<th ' + thStyle + '>Jam</th>' +
      '<th ' + thStyle + '>Nama Barang</th>' +
      '<th ' + thStyle + '>Jenis</th>' +
      '<th ' + thStyle + '>Perubahan (Unit)</th>' +
      '<th ' + thStyle + '>Sisa Akhir (Unit)</th>' +
      '<th ' + thStyle + '>Keterangan</th>' +
      '</tr>';

    if (stockLogs.length === 0) {
      html += '<tr><td colspan="7" ' + tdStyle + '>Tidak ada pergerakan stok pada periode ini.</td></tr>';
    } else {
      stockLogs.forEach((l) => {
        html +=
          '<tr>' +
          '<td ' + tdStyle + '>' + this.esc(l.date || "-") + '</td>' +
          '<td ' + tdStyle + '>' + this.esc(l.time || "") + '</td>' +
          '<td ' + tdStyle + '>' + this.esc(l.productName || "-") + '</td>' +
          '<td ' + tdStyle + '>' + this.esc(l.type || "-") + '</td>' +
          '<td ' + numStyle + '>' + this.num(l.changeSmallestUnits) + '</td>' +
          '<td ' + numStyle + '>' + this.num(l.balanceSmallestUnits) + '</td>' +
          '<td ' + tdStyle + '>' + this.esc(l.note || "-") + '</td>' +
          '</tr>';
      });
    }
    html += '</table><br/>';

    html +=
      '<h3>5. DAFTAR HARGA &amp; POSISI STOK BARANG SAAT INI (' + products.length + ' Item)</h3>' +
      '<table><tr>' +
      '<th ' + thStyle + '>No</th>' +
      '<th ' + thStyle + '>Nama Barang</th>' +
      '<th ' + thStyle + '>Kategori</th>' +
      '<th ' + thStyle + '>Barcode</th>' +
      '<th ' + thStyle + '>Isi/Bks</th>' +
      '<th ' + thStyle + '>Harga Beli/Bks</th>' +
      '<th ' + thStyle + '>Harga Jual/Bks</th>' +
      '<th ' + thStyle + '>Harga Jual Ecer</th>' +
      '<th ' + thStyle + '>Stok Bungkus</th>' +
      '<th ' + thStyle + '>Sisa Eceran</th>' +
      '<th ' + thStyle + '>Total Unit Terkecil</th>' +
      '<th ' + thStyle + '>Nilai Modal Stok</th>' +
      '</tr>';

    products.forEach((p, idx) => {
      const sz = Math.max(1, Number(p.packSize) || 1);
      const tot = Number(p.totalSmallestUnits) || 0;
      const packs = Math.floor(tot / sz);
      const loose = tot % sz;
      const buyUnit = sz > 1 ? (Number(p.buyPriceRetail) || (Number(p.buyPricePack) || 0) / sz) : (Number(p.buyPricePack) || 0);

      html +=
        '<tr>' +
        '<td ' + tdStyle + '>' + (idx + 1) + '</td>' +
        '<td ' + tdStyle + '>' + this.esc(p.name) + '</td>' +
        '<td ' + tdStyle + '>' + this.esc(p.category || "Umum") + '</td>' +
        '<td ' + tdStyle + '>' + this.esc(p.barcode || "-") + '</td>' +
        '<td ' + numStyle + '>' + sz + '</td>' +
        '<td ' + numStyle + '>' + this.num(p.buyPricePack) + '</td>' +
        '<td ' + numStyle + '>' + this.num(p.sellPricePack) + '</td>' +
        '<td ' + numStyle + '>' + this.num(p.sellPriceRetail) + '</td>' +
        '<td ' + numStyle + '>' + packs + '</td>' +
        '<td ' + numStyle + '>' + loose + '</td>' +
        '<td ' + numStyle + '>' + tot + '</td>' +
        '<td ' + numStyle + '>' + this.num(tot * buyUnit) + '</td>' +
        '</tr>';
    });
    html += '</table></body></html>';

    let suffix = "Semua_" + today;
    if (startDate && endDate) {
      suffix = startDate.slice(0, 7) === endDate.slice(0, 7) && startDate.endsWith("-01")
        ? startDate.slice(0, 7)
        : startDate + "_sd_" + endDate;
    } else if (startDate) {
      suffix = "Mulai_" + startDate;
    } else if (endDate) {
      suffix = "Sampai_" + endDate;
    }

    const fileName = "Pembukuan_" + storeName.replace(/[^a-zA-Z0-9]/g, "_") + "_" + suffix + ".xls";
    return await NativeFileSaver.saveTextFile({
      fileName,
      content: "\ufeff" + html,
      mimeType: "application/vnd.ms-excel;charset=utf-8",
      title: "Pembukuan Excel " + storeName
    });
  }
};

const App = {
  currentView: "dashboard",

  async init() {
    const dateEl = document.getElementById("header-date");
    if (dateEl && typeof Utils !== "undefined") {
      dateEl.textContent = Utils.formatDateIndonesian(new Date());
    }

    this.updateNetworkStatus();
    window.addEventListener("online", () => this.updateNetworkStatus());
    window.addEventListener("offline", () => this.updateNetworkStatus());

    this.bindPinGuards();
    this.bindNavigation();
    this.bindStokSubTabs();
    this.bindPinSettings();
    this.bindExcelExport();
    this.bindSettingsForm();
    this.bindBackupActions();

    try {
      await WarungDB.init();
      await this.applyStoreSettings();
      this.updateDbStatusDisplay(true);
      await DashboardModule.render();
    } catch (err) {
      console.error("Init Error:", err);
      this.updateDbStatusDisplay(false, err.message);
    }

    window.addEventListener("resize", () => {
      if (this.currentView === "dashboard" && typeof DashboardModule !== "undefined") {
        DashboardModule.render();
      }
    });
  },

  bindPinGuards() {
    document.addEventListener("click", async (e) => {
      if (e.__pinVerified) return;

      const editProdBtn = e.target.closest("[data-edit-product]");
      const delProdBtn = e.target.closest("[data-delete-product]");
      const voidTrxBtn = e.target.closest("[data-void-trx]");
      const stokTabBtn = e.target.closest("[data-stok-tab]");
      const isOpnameTab = stokTabBtn && stokTabBtn.getAttribute("data-stok-tab") === "opname";

      let label = "";
      if (editProdBtn) label = "Edit Harga & Info Barang";
      else if (delProdBtn) label = "Hapus Barang Permanen";
      else if (isOpnameTab) label = "Stok Opname & Mutasi Stok";
      else if (voidTrxBtn) label = "Batalkan / Retur Nota";

      if (!label) return;

      const cfg = await PinGuard.getPinConfig();
      if (!cfg.enabled || PinGuard.isSessionUnlocked()) return;

      e.stopImmediatePropagation();
      e.preventDefault();

      const targetBtn = editProdBtn || delProdBtn || stokTabBtn || voidTrxBtn;
      const ok = await PinGuard.verify(label);
      if (ok && targetBtn) {
        const replayEvent = new MouseEvent("click", { bubbles: true, cancelable: true });
        replayEvent.__pinVerified = true;
        targetBtn.dispatchEvent(replayEvent);
      }
    }, true);
  },

  updateNetworkStatus() {
    const badge = document.getElementById("network-badge");
    if (!badge) return;
    if (navigator.onLine) {
      badge.textContent = "Offline Ready";
      badge.classList.remove("offline");
    } else {
      badge.textContent = "Mode Offline";
      badge.classList.add("offline");
    }
  },

  bindNavigation() {
    document.addEventListener("click", (e) => {
      const navTrigger = e.target.closest("[data-nav]");
      if (!navTrigger) return;
      this.navigateTo(navTrigger.getAttribute("data-nav"));
    });
  },

  bindStokSubTabs() {
    document.addEventListener("click", async (e) => {
      const subTabBtn = e.target.closest("[data-stok-tab]");
      if (!subTabBtn) return;

      const tabName = subTabBtn.getAttribute("data-stok-tab");
      if (typeof StokModule === "undefined") {
        this.showMissingModuleWarning("stok-dynamic-container", "stok-ui.js");
        return;
      }

      try {
        StokModule.currentSubTab = tabName;
        await StokModule.render();
      } catch (err) {
        alert("Error di stok-ui.js: " + err.message);
      }
    });
  },

  showMissingModuleWarning(containerId, fileName) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const currentFolder = decodeURIComponent(window.location.href).replace(/\/[^/]*$/, "/");
    const errs = (window.__JS_ERRORS__ || []).join("<br/>") || ("Modul pada " + fileName + " belum terbaca.");

    container.innerHTML =
      '<div class="card empty-module-card" style="border-color:#ef4444; text-align:left;">' +
      '<h3 style="color:#f87171;">Modul Belum Terbaca (' + fileName + ')</h3>' +
      '<p style="font-size:12px; color:#cbd5e1; margin-bottom:8px;"><strong>Detail:</strong><br/>' + errs + '</p>' +
      '<p style="font-size:11px; color:#94a3b8; word-break:break-all;"><strong>Folder aktif:</strong><br/>' + currentFolder + '</p>' +
      '</div>';
  },

  async navigateTo(viewName) {
    const targetSection = document.getElementById("view-" + viewName);
    if (!targetSection) return;

    if (this.currentView === "kasir" && viewName !== "kasir" && typeof KasirModule !== "undefined") {
      KasirModule.stopScanner();
    }

    this.currentView = viewName;

    document.querySelectorAll(".view-section").forEach((sec) => {
      sec.classList.remove("active");
    });
    targetSection.classList.add("active");

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-nav") === viewName);
    });

    window.scrollTo({ top: 0, behavior: "smooth" });

    if (viewName === "dashboard") {
      await DashboardModule.render();
    } else if (viewName === "kasir") {
      if (typeof KasirModule === "undefined") {
        targetSection.innerHTML = '<div id="kasir-missing-box"></div>';
        this.showMissingModuleWarning("kasir-missing-box", "kasir-ui.js");
      } else {
        await KasirModule.render();
      }
    } else if (viewName === "stok") {
      if (typeof StokModule === "undefined") {
        this.showMissingModuleWarning("stok-dynamic-container", "stok-ui.js");
      } else {
        await StokModule.render();
      }
    } else if (viewName === "hutang") {
      if (typeof HutangModule === "undefined") {
        targetSection.innerHTML = '<div id="hutang-missing-box"></div>';
        this.showMissingModuleWarning("hutang-missing-box", "hutang-ui.js");
      } else {
        await HutangModule.render();
      }
    } else if (viewName === "riwayat") {
      if (typeof RiwayatModule === "undefined") {
        targetSection.innerHTML = '<div id="riwayat-missing-box"></div>';
        this.showMissingModuleWarning("riwayat-missing-box", "riwayat-ui.js");
      } else {
        await RiwayatModule.render();
      }
    } else if (viewName === "laporan") {
      if (typeof LaporanModule === "undefined") {
        targetSection.innerHTML = '<div id="laporan-missing-box"></div>';
        this.showMissingModuleWarning("laporan-missing-box", "laporan-ui.js");
      } else {
        await LaporanModule.render();
        this.injectExcelBannerInLaporan();
      }
    } else if (viewName === "pengaturan") {
      await this.loadSettingsToForm();
      await this.loadPinSettingsToForm();
    }
  },

  injectExcelBannerInLaporan() {
    const viewLap = document.getElementById("view-laporan");
    if (!viewLap || document.getElementById("laporan-excel-export-bar")) return;
    const bar = document.createElement("div");
    bar.id = "laporan-excel-export-bar";
    bar.className = "card";
    bar.style.marginBottom = "12px";
    bar.innerHTML =
      '<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">' +
      '<div><strong style="font-size:14px;">📊 Rekap Pembukuan Excel</strong>' +
      '<div style="font-size:12px; color:#64748b;">Unduh laporan per bulan atau tanggal pilihan (.xls)</div></div>' +
      '<button type="button" id="btn-export-excel-laporan" class="btn btn-primary btn-sm">📗 Ekspor Excel</button>' +
      '</div>';
    viewLap.insertBefore(bar, viewLap.firstChild);

    const btn = document.getElementById("btn-export-excel-laporan");
    if (btn) {
      btn.addEventListener("click", () => ExcelExporter.openExportDialog());
    }
  },

  async loadPinSettingsToForm() {
    const cfg = await PinGuard.getPinConfig();
    const chk = document.getElementById("set-pin-enabled");
    const fields = document.getElementById("pin-setup-fields");
    const badge = document.getElementById("pin-status-badge");
    const lockNowBtn = document.getElementById("btn-lock-pin-now");
    const pinInp = document.getElementById("set-pin-code");
    const confInp = document.getElementById("set-pin-confirm");

    if (chk) chk.checked = cfg.enabled;
    if (fields) fields.classList.toggle("hidden", !cfg.enabled);
    if (pinInp) pinInp.value = cfg.pin || "";
    if (confInp) confInp.value = cfg.pin || "";

    if (badge) {
      badge.textContent = cfg.enabled ? "Aktif" : "Nonaktif";
      badge.className = "tag-badge " + (cfg.enabled ? "safe" : "");
    }
    if (lockNowBtn) {
      lockNowBtn.classList.toggle("hidden", !cfg.enabled || !PinGuard.isSessionUnlocked());
    }
  },

  bindPinSettings() {
    const chk = document.getElementById("set-pin-enabled");
    const fields = document.getElementById("pin-setup-fields");
    const saveBtn = document.getElementById("btn-save-pin");
    const lockNowBtn = document.getElementById("btn-lock-pin-now");

    if (chk) {
      chk.addEventListener("change", async () => {
        const current = await PinGuard.getPinConfig();
        if (!chk.checked && current.enabled) {
          const ok = await PinGuard.verify("Matikan Kunci PIN");
          if (!ok) {
            chk.checked = true;
            return;
          }
          await WarungDB.put("settings", {
            key: "security_pin",
            enabled: false,
            pin: current.pin
          });
          PinGuard.lockNow();
          await this.loadPinSettingsToForm();
          Utils.showToast("Kunci PIN dinonaktifkan (Mode 1 Pengguna).");
          return;
        }
        if (fields) fields.classList.toggle("hidden", !chk.checked);
      });
    }

    if (saveBtn) {
      saveBtn.addEventListener("click", async () => {
        const current = await PinGuard.getPinConfig();
        if (current.enabled) {
          const ok = await PinGuard.verify("Ubah PIN Pemilik");
          if (!ok) return;
        }

        const p1 = (document.getElementById("set-pin-code").value || "").trim();
        const p2 = (document.getElementById("set-pin-confirm").value || "").trim();

        if (!/^\d{4,6}$/.test(p1)) {
          Utils.showToast("PIN harus 4 sampai 6 digit angka!", "danger");
          return;
        }
        if (p1 !== p2) {
          Utils.showToast("Konfirmasi PIN tidak cocok!", "danger");
          return;
        }

        await WarungDB.put("settings", {
          key: "security_pin",
          enabled: true,
          pin: p1
        });
        PinGuard.lockNow();
        await this.loadPinSettingsToForm();
        Utils.showToast("PIN Pemilik berhasil disimpan & diaktifkan!");
      });
    }

    if (lockNowBtn) {
      lockNowBtn.addEventListener("click", async () => {
        PinGuard.lockNow();
        await this.loadPinSettingsToForm();
        Utils.showToast("Akses pemilik dikunci kembali.");
      });
    }
  },

  bindExcelExport() {
    const btn = document.getElementById("btn-export-excel");
    if (!btn) return;
    btn.addEventListener("click", () => ExcelExporter.openExportDialog());
  },

  async applyStoreSettings() {
    const config = await WarungDB.get("settings", "store_config");
    if (!config) return;
    const titleEl = document.getElementById("header-store-name");
    if (titleEl) titleEl.textContent = config.storeName || "WARUNG MADURA";
    const showAds = true;
    const adSlot = document.getElementById("ad-banner-slot");
    if (adSlot) adSlot.classList.toggle("hidden", !showAds);
    if (typeof AdMobBridge !== "undefined") {
      await AdMobBridge.syncWithSettings(showAds);
    }
  },

  async loadSettingsToForm() {
    const config = await WarungDB.get("settings", "store_config");
    if (!config) return;
    document.getElementById("set-store-name").value = config.storeName || "";
    document.getElementById("set-store-address").value = config.storeAddress || "";
    document.getElementById("set-low-stock").value = config.lowStockThreshold || 5;
    document.getElementById("set-exp-days").value = config.expiryWarningDays || 30;
    document.getElementById("set-enable-photos").checked = config.enablePhotos !== false;
  },

  bindSettingsForm() {
    const form = document.getElementById("form-settings");
    if (!form) return;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const updatedConfig = {
        key: "store_config",
        storeName: document.getElementById("set-store-name").value.trim() || "WARUNG MADURA",
        storeAddress: document.getElementById("set-store-address").value.trim(),
        lowStockThreshold: Math.max(1, parseInt(document.getElementById("set-low-stock").value, 10) || 5),
        expiryWarningDays: Math.max(1, parseInt(document.getElementById("set-exp-days").value, 10) || 30),
        showAds: true,
        enablePhotos: document.getElementById("set-enable-photos").checked
      };
      await WarungDB.put("settings", updatedConfig);
      await this.applyStoreSettings();
      Utils.showToast("Pengaturan warung berhasil disimpan!");
    });
  },

  bindBackupActions() {
    const exportBtn = document.getElementById("btn-export-backup");
    if (exportBtn) {
      exportBtn.addEventListener("click", async () => {
        try {
          const storeNames = Array.from(WarungDB.db.objectStoreNames);
          const dump = {
            app: "WarungMaduraPOS",
            exportedAt: new Date().toISOString(),
            stores: {}
          };
          for (const sName of storeNames) {
            dump.stores[sName] = await WarungDB.getAll(sName);
          }
          const stamp = NativeFileSaver.getTimestampSuffix();
          const fileName = "Backup_Fuzamart_" + stamp + ".json";
          const savedInfo = await NativeFileSaver.saveTextFile({
            fileName,
            content: JSON.stringify(dump, null, 2),
            mimeType: "application/json;charset=utf-8",
            title: "Backup Database Fuzamart"
          });
          Utils.showToast("Backup: " + savedInfo);
        } catch (err) {
          Utils.showToast("Gagal membuat backup: " + err.message, "danger");
        }
      });
    }

    const importInput = document.getElementById("input-import-backup");
    if (importInput) {
      importInput.addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        if (!confirm("Pulihkan data dari file backup ini? Semua data barang, batch stok, transaksi & hutang akan dipulihkan.")) {
          importInput.value = "";
          return;
        }
        try {
          const rawText = await file.text();
          const parsed = JSON.parse(rawText);

          if (!parsed || !parsed.stores || typeof parsed.stores !== "object") {
            throw new Error("Format file JSON bukan backup WarungMaduraPOS yang valid.");
          }

          const availableStores = Array.from(WarungDB.db.objectStoreNames);
          let totalRestored = 0;
          let productRestored = 0;

          for (const storeName of availableStores) {
            const records = parsed.stores[storeName];
            if (!Array.isArray(records)) continue;

            for (const item of records) {
              try {
                await WarungDB.put(storeName, item);
                totalRestored++;
                if (storeName === "products") productRestored++;
              } catch (itemErr) {
                console.warn("Lewati record bermasalah di " + storeName + ":", itemErr);
              }
            }
          }

          await this.applyStoreSettings();
          await DashboardModule.render();
          Utils.showToast(
            "Restore tuntas! " + productRestored + " barang & total " + totalRestored + " data dipulihkan."
          );
        } catch (err) {
          Utils.showToast("Gagal restore: " + err.message, "danger");
        } finally {
          importInput.value = "";
        }
      });
    }
  },

  updateDbStatusDisplay(isConnected, errorMsg = "") {
    const box = document.getElementById("db-status-info");
    if (!box) return;
    if (isConnected) {
      const stores = Array.from(WarungDB.db.objectStoreNames).join(", ");
      box.textContent = "STATUS: TERHUBUNG (" + WarungDB.DB_NAME + " v" + WarungDB.DB_VERSION + ")\nTabel Aktif: " + stores;
    } else {
      box.style.color = "#ef4444";
      box.textContent = "STATUS: GAGAL (" + errorMsg + ")";
    }
  }
};

document.addEventListener("DOMContentLoaded", () => {
  App.init();
});
