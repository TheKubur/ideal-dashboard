/* ── EXECUTIVE PRESENTATION PDF REPORT BUILDER ── */

async function generateExecutivePresentationPDF(reportType = 'executive') {
  if (typeof html2pdf === 'undefined') {
    if (typeof showToast === 'function') showToast('PDF kütüphanesi yüklenmedi!', 'error');
    return;
  }

  if (typeof showToast === 'function') showToast('Kurumsal Sunum Raporu oluşturuluyor... ⏳', 'info');

  // İptal verisi yalnızca İptaller sekmesi açılınca yüklendiği için burada garantiye al
  try {
    if (typeof db !== 'undefined' && typeof allCancellations !== 'undefined' && !allCancellations.length) {
      const cs = await db.collection('cancellations').get();
      allCancellations = cs.docs.map(d => ({ id: d.id, ...d.data() }));
    }
  } catch (e) { console.error('Iptal verisi yuklenemedi:', e); }

  const period = typeof currentPeriod !== 'undefined' ? currentPeriod : 'AĞUSTOS 2026';
  const logoDataUrl = (typeof IDEAL_DATA_LOGO_B64 !== 'undefined') ? IDEAL_DATA_LOGO_B64 : null;
  const today = new Date().toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const preparedByName = (typeof currentUser !== 'undefined' && currentUser.name) ? currentUser.name : 'Ideal Data Yönetim';

  // Normalize & Extract Active Month
  const normalizeMonth = s => (s || '').toUpperCase().replace(/İ/g, 'I').replace(/Ğ/g, 'G').replace(/Ü/g, 'U').replace(/Ş/g, 'S').replace(/Ö/g, 'O').replace(/Ç/g, 'C');
  const activeMonthName = (period || '').split(' ')[0] || 'EYLÜL';
  const activeMonthNorm = normalizeMonth(activeMonthName);

  // Calculate Metrics (Current Active Month Only)
  const projectsList = (typeof allProjects !== 'undefined') ? allProjects : [];
  const activitiesList = (typeof allActivities !== 'undefined') ? allActivities : [];
  const wlList = (typeof allWhiteLabel !== 'undefined') ? allWhiteLabel : [];
  const proposalsList = (typeof allProposals !== 'undefined') ? allProposals.filter(p => p.docMode !== 'contract') : [];

  const currentMonthProjects = projectsList.filter(p => normalizeMonth(p.month) === activeMonthNorm);
  const newProjects = currentMonthProjects.filter(p => p.type === 'new');
  const onetimeProjects = currentMonthProjects.filter(p => p.type === 'onetime');
  const currentMonthWlList = wlList.filter(w => normalizeMonth(w.month) === activeMonthNorm);

  // Proposals filtering for active month
  const getProposalMonth = p => {
    if (p.month) return p.month;
    if (p.date) {
      const d = new Date(p.date);
      if (!isNaN(d.getTime())) {
        const monthNames = ['OCAK', 'ŞUBAT', 'MART', 'NİSAN', 'MAYIS', 'HAZİRAN', 'TEMMUZ', 'AĞUSTOS', 'EYLÜL', 'EKİM', 'KASIM', 'ARALIK'];
        return monthNames[d.getMonth()];
      }
    }
    return '';
  };

  const currentMonthProposals = proposalsList.filter(p => {
    const pm = getProposalMonth(p);
    return pm ? (normalizeMonth(pm) === activeMonthNorm) : true;
  });

  const newProjTotal = newProjects.reduce((sum, p) => sum + (parseFloat(p.value) || 0), 0);
  const onetimeProjTotal = onetimeProjects.reduce((sum, p) => sum + (parseFloat(p.value) || 0), 0);
  const wlTotal = currentMonthWlList.reduce((sum, w) => sum + (parseFloat(w.totalPrice || (parseFloat(w.qty || 0) * parseFloat(w.unitPrice || 0))) || 0), 0);
  const grandTotalHacim = newProjTotal + onetimeProjTotal + wlTotal;

  const proposalsTotal = currentMonthProposals.reduce((sum, p) => sum + ((p.currency === 'USD' ? 0 : (parseFloat(p.grandTotal || p.totalAmount || p.total) || 0))), 0);

  const totalCRMCount = activitiesList.length;
  const teamMembers = (typeof ACTIVE_TEAM !== 'undefined') ? ACTIVE_TEAM : [];

  // Teklif durum özeti & iptaller (sayfa 4)
  const stDefs = [['Gönderildi','#3b82f6'],['Kabul Edildi','#10b981'],['Reddedildi','#ef4444'],['Beklemede','#f59e0b']];
  const propAmt = p => (p.currency === 'USD' ? 0 : (parseFloat(p.grandTotal || p.totalAmount || p.total) || 0));
  const stStats = stDefs.map(([s, col]) => {
    const l = currentMonthProposals.filter(p => (p.status || 'Gönderildi') === s);
    return { s, col, n: l.length, amt: l.reduce((a, p) => a + propAmt(p), 0) };
  });
  const decided = stStats[1].n + stStats[2].n;
  const winRate = decided > 0 ? Math.round((stStats[1].n / decided) * 100) : null;
  const cancelsAll = (typeof allCancellations !== 'undefined') ? allCancellations : [];
  const periodYear = (period || '').split(' ')[1];
  const monthCancels = cancelsAll.filter(c => normalizeMonth(c.month) === activeMonthNorm && (!periodYear || !c.year || String(c.year) === periodYear));
  const cancelTotal = monthCancels.reduce((a, c) => a + (Number(c.amount) || 0), 0);
  const fmtTL = n => (Number(n) || 0).toLocaleString('tr-TR') + ' ₺';

  // Tüm teklifler: sayfalı liste (sayfa başına 20)
  const PROP_PER_PAGE = 20;
  const propChunks = [];
  for (let i = 0; i < currentMonthProposals.length; i += PROP_PER_PAGE) propChunks.push(currentMonthProposals.slice(i, i + PROP_PER_PAGE));
  if (!propChunks.length) propChunks.push([]);
  const totalPages = 4 + propChunks.length;
  const propStColor = { 'Gönderildi': '#3b82f6', 'Kabul Edildi': '#10b981', 'Reddedildi': '#ef4444', 'Beklemede': '#f59e0b' };
  const propPagesHtml = propChunks.map((chunk, ci) => `
    <div style="width:750px; min-height:1050px; height:1050px; padding:40px; box-sizing:border-box; position:relative; background:#ffffff; page-break-after:always; display:flex; flex-direction:column; justify-content:space-between;">
      <div>
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #0d1f61; padding-bottom:12px; margin-bottom:25px;">
          <div style="display:flex; align-items:center; gap:12px;">
            ${logoDataUrl ? `<img src="${logoDataUrl}" style="height:32px;" />` : '<strong style="color:#0d1f61; font-size:18px;">IDEAL DATA</strong>'}
            <span style="color:#cbd5e1;">|</span>
            <span style="font-size:13px; font-weight:700; color:#475569;">Hazırlanan & Gönderilen Teklifler</span>
          </div>
          <div style="font-size:11px; font-weight:700; color:#0d1f61;">${period}</div>
        </div>
        <div style="font-size:15px; font-weight:800; color:#6b21a8; margin-bottom:10px; border-bottom:1px solid #f3e8ff; padding-bottom:4px;">
          ${activeMonthName} — Toplam ${currentMonthProposals.length} Teklif · ${proposalsTotal.toLocaleString('tr-TR')} ₺ ${propChunks.length > 1 ? `(${ci + 1}/${propChunks.length})` : ''}
        </div>
        <table style="width:100%; border-collapse:collapse; font-size:10px;">
          <thead><tr style="background:#6b21a8; color:#ffffff;">
            <th style="padding:6px 8px; text-align:left; font-size:9px; text-transform:uppercase;">Teklif No</th>
            <th style="padding:6px 8px; text-align:left; font-size:9px; text-transform:uppercase;">Kurum Adı</th>
            <th style="padding:6px 8px; text-align:left; font-size:9px; text-transform:uppercase;">İlgili Kişi</th>
            <th style="padding:6px 8px; text-align:center; font-size:9px; text-transform:uppercase;">Tarih</th>
            <th style="padding:6px 8px; text-align:center; font-size:9px; text-transform:uppercase;">Durum</th>
            <th style="padding:6px 8px; text-align:right; font-size:9px; text-transform:uppercase;">Tutar (TL)</th>
          </tr></thead>
          <tbody>
            ${chunk.length ? chunk.map((pr, idx) => { const st = pr.status || 'Gönderildi'; return `<tr style="border-bottom:1px solid #f3e8ff; background:${idx%2===0?'#ffffff':'#faf5ff'};"><td style="padding:6px 8px; font-weight:700; color:#6b21a8;">${pr.proposalNo || pr.id || '—'}</td><td style="padding:6px 8px; font-weight:600;">${pr.company || '—'}</td><td style="padding:6px 8px;">${pr.contactPerson || '—'}</td><td style="padding:6px 8px; text-align:center;">${pr.date || '—'}</td><td style="padding:6px 8px; text-align:center; font-weight:700; color:${propStColor[st] || '#64748b'};">${st}</td><td style="padding:6px 8px; text-align:right; font-weight:700; color:#7c3aed;">${(parseFloat(pr.grandTotal || pr.totalAmount || pr.total) || 0).toLocaleString('tr-TR')} ${pr.currency === 'USD' ? '$' : '₺'}</td></tr>`; }).join('') : `<tr><td colspan="6" style="padding:10px; text-align:center; color:#94a3b8;">${activeMonthName} döneminde kayıtlı teklif bulunmuyor.</td></tr>`}
          </tbody>
        </table>
      </div>
      <div style="border-top:1px solid #cbd5e1; padding-top:12px; margin-top:auto; display:flex; justify-content:space-between; align-items:center; font-size:10px; color:#64748b; font-weight:500;">
        <span>Ideal Data CRM · Otomatik Oluşturulan Yönetici Raporu</span>
        <span>Sayfa ${3 + ci} / ${totalPages}</span>
      </div>
    </div>`).join('');

  // Create wrapper & target container
  const wrapper = document.createElement('div');
  wrapper.style.cssText = 'position:absolute; left:-9999px; top:0; background:#ffffff';

  const target = document.createElement('div');
  target.id = 'pdfPresentationReportTarget';
  target.style.cssText = 'width:750px; background:#ffffff; font-family:"Outfit", Arial, sans-serif; color:#0f172a; box-sizing:border-box;';

  target.innerHTML = `
    <!-- SAYFA 1: KAPAK SAYFASI (COVER PAGE) -->
    <div style="width:750px; min-height:1050px; height:1050px; padding:40px; box-sizing:border-box; position:relative; background:linear-gradient(135deg, #0d1f61 0%, #1e3a8a 100%); color:#ffffff; page-break-after:always; display:flex; flex-direction:column; justify-space-between;">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <div style="background:#ffffff; padding:8px 18px; border-radius:10px; display:inline-flex; align-items:center; box-shadow:0 4px 12px rgba(0,0,0,0.15);">
          ${logoDataUrl ? `<img src="${logoDataUrl}" style="height:36px; object-fit:contain;" />` : '<h2 style="font-size:20px; font-weight:900; letter-spacing:1px; margin:0; color:#0d1f61;">IDEAL DATA</h2>'}
        </div>
        <div style="background:rgba(255,255,255,0.15); padding:6px 16px; border-radius:20px; font-size:12px; font-weight:700; letter-spacing:0.05em; text-transform:uppercase; color:#ffffff;">
          ${period} PERFORMANS RAPORU
        </div>
      </div>

      <div style="margin-top:120px; margin-bottom:100px;">
        <div style="font-size:13px; text-transform:uppercase; letter-spacing:0.15em; color:#f24f00; font-weight:800; margin-bottom:12px;">
          KURUMSAL YÖNETİCİ SUNUMU
        </div>
        <h1 style="font-size:34px; font-weight:900; line-height:1.25; margin:0 0 20px 0; color:#ffffff;">
          Dönemsel Satış, Aktivite &<br/>Proje Performans Analizi
        </h1>
        <div style="width:80px; height:4px; background:#f24f00; border-radius:2px; margin-bottom:24px;"></div>
        <p style="font-size:14px; color:#cbd5e1; max-width:540px; line-height:1.6; margin:0;">
          Bu rapor Ideal Data CRM platformu üzerinden üretilmiş olup; ekibin müşteri görüşmelerini, yeni ve tek seferlik projeleri, hazırlanan teklifleri ve White Label satış hacimlerini içermektedir.
        </p>
      </div>

      <div style="background:rgba(255,255,255,0.08); border:1px solid rgba(255,255,255,0.15); border-radius:14px; padding:24px; display:flex; justify-content:space-between; margin-bottom:40px;">
        <div style="flex:1;">
          <div style="font-size:10px; text-transform:uppercase; color:#94a3b8; font-weight:700;">Hazırlayan</div>
          <div style="font-size:14px; font-weight:700; color:#ffffff; margin-top:4px;">${preparedByName}</div>
        </div>
        <div style="flex:1;">
          <div style="font-size:10px; text-transform:uppercase; color:#94a3b8; font-weight:700;">Rapor Tarihi</div>
          <div style="font-size:14px; font-weight:700; color:#ffffff; margin-top:4px;">${today}</div>
        </div>
        <div style="flex:1;">
          <div style="font-size:10px; text-transform:uppercase; color:#94a3b8; font-weight:700;">Proje Portföy Hacmi</div>
          <div style="font-size:14px; font-weight:800; color:#10b981; margin-top:4px;">${grandTotalHacim.toLocaleString('tr-TR')} ₺</div>
        </div>
      </div>

      <div style="border-top:1px solid rgba(255,255,255,0.15); padding-top:12px; margin-top:auto; display:flex; justify-content:space-between; align-items:center; font-size:10px; color:#94a3b8; font-weight:500;">
        <span>Gizli ve Özel · Ideal Data Finansal Teknolojiler A.Ş.</span>
        <span>Sayfa 1 / ${totalPages}</span>
      </div>
    </div>

    <!-- SAYFA 2: YÖNETİCİ ÖZETİ & KPI ÖZETİ -->
    <div style="width:750px; min-height:1050px; height:1050px; padding:40px; box-sizing:border-box; position:relative; background:#ffffff; page-break-after:always; display:flex; flex-direction:column; justify-content:space-between;">
      <div>
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #0d1f61; padding-bottom:12px; margin-bottom:25px;">
          <div style="display:flex; align-items:center; gap:12px;">
            ${logoDataUrl ? `<img src="${logoDataUrl}" style="height:32px;" />` : '<strong style="color:#0d1f61; font-size:18px;">IDEAL DATA</strong>'}
            <span style="color:#cbd5e1;">|</span>
            <span style="font-size:13px; font-weight:700; color:#475569;">Yönetici Özet Panosu</span>
          </div>
          <div style="font-size:11px; font-weight:700; color:#0d1f61;">${period}</div>
        </div>

        <div style="font-size:16px; font-weight:800; color:#0d1f61; margin-bottom:14px; border-bottom:1px solid #e2e8f0; padding-bottom:6px;">
          📊 Dönemsel Performans & KPI Göstergeleri
        </div>

        <div style="display:flex; flex-wrap:wrap; gap:14px; margin-bottom:24px;">
          <div style="flex:1; min-width:320px; background:#ecfdf5; border-left:5px solid #10b981; border-radius:10px; padding:16px 20px; box-sizing:border-box;">
            <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.05em; color:#047857; font-weight:700;">Toplam Proje & İş Hacmi</div>
            <div style="font-size:22px; font-weight:800; color:#0f172a; margin-top:4px;">${grandTotalHacim.toLocaleString('tr-TR')} ₺</div>
            <div style="font-size:10px; color:#047857; margin-top:4px; font-weight:600;">Yeni + Tek Seferlik + White Label</div>
          </div>
          <div style="flex:1; min-width:320px; background:#f3e8ff; border-left:5px solid #8b5cf6; border-radius:10px; padding:16px 20px; box-sizing:border-box;">
            <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.05em; color:#6b21a8; font-weight:700;">Gönderilen Teklif Hacmi</div>
            <div style="font-size:22px; font-weight:800; color:#0f172a; margin-top:4px;">${proposalsTotal.toLocaleString('tr-TR')} ₺</div>
            <div style="font-size:10px; color:#6b21a8; margin-top:4px; font-weight:600;">${currentMonthProposals.length} adet sunulan teklif</div>
          </div>
          <div style="flex:1; min-width:320px; background:#fff7ed; border-left:5px solid #f24f00; border-radius:10px; padding:16px 20px; box-sizing:border-box;">
            <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.05em; color:#c2410c; font-weight:700;">Yeni Eklenen Proje Hacmi</div>
            <div style="font-size:22px; font-weight:800; color:#0f172a; margin-top:4px;">${newProjTotal.toLocaleString('tr-TR')} ₺</div>
            <div style="font-size:10px; color:#c2410c; margin-top:4px; font-weight:600;">${newProjects.length} adet yeni proje kaydı</div>
          </div>
          <div style="flex:1; min-width:320px; background:#eff6ff; border-left:5px solid #3b82f6; border-radius:10px; padding:16px 20px; box-sizing:border-box;">
            <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.05em; color:#1d4ed8; font-weight:700;">Toplam CRM Aktivitesi</div>
            <div style="font-size:22px; font-weight:800; color:#0f172a; margin-top:4px;">${totalCRMCount} Kayıt</div>
            <div style="font-size:10px; color:#1d4ed8; margin-top:4px; font-weight:600;">Toplantı, randevu ve teklif süreçleri</div>
          </div>
        </div>

        <div style="font-size:16px; font-weight:800; color:#0d1f61; margin-bottom:14px; border-bottom:1px solid #e2e8f0; padding-bottom:6px;">
          👥 Ekip Aktivite & Performans Özeti
        </div>
        <table style="width:100%; border-collapse:collapse; margin-bottom:20px; font-size:11px;">
          <thead>
            <tr style="background:#0d1f61; color:#ffffff;">
              <th style="padding:8px 10px; text-align:left; font-weight:700; font-size:10px; text-transform:uppercase;">Ekip Üyesi</th>
              <th style="padding:8px 10px; text-align:left; font-weight:700; font-size:10px; text-transform:uppercase;">Departman</th>
              <th style="padding:8px 10px; text-align:center; font-weight:700; font-size:10px; text-transform:uppercase;">Aktivite Kaydı</th>
              <th style="padding:8px 10px; text-align:center; font-weight:700; font-size:10px; text-transform:uppercase;">Dönem Katkısı</th>
              <th style="padding:8px 10px; text-align:center; font-weight:700; font-size:10px; text-transform:uppercase;">Durum</th>
            </tr>
          </thead>
          <tbody>
            ${teamMembers.map((m, idx) => {
              const mActs = activitiesList.filter(a => a.memberId === m.id).length;
              return `
                <tr style="border-bottom:1px solid #e2e8f0; background:${idx%2===0?'#ffffff':'#f8fafc'};">
                  <td style="padding:8px 10px; font-weight:700; color:#0f172a;">${m.name}</td>
                  <td style="padding:8px 10px;"><span style="display:inline-block; padding:2px 8px; border-radius:10px; background:#f1f5f9; font-size:10px; font-weight:600; color:#475569;">${m.dept}</span></td>
                  <td style="padding:8px 10px; text-align:center; font-weight:700; color:#0f172a;">${mActs}</td>
                  <td style="padding:8px 10px; text-align:center; color:#0f172a;">${totalCRMCount > 0 ? Math.round((mActs / totalCRMCount) * 100) : 0}%</td>
                  <td style="padding:8px 10px; text-align:center;"><span style="color:#10b981; font-weight:700;">Aktif</span></td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>

      <div style="border-top:1px solid #cbd5e1; padding-top:12px; margin-top:auto; display:flex; justify-content:space-between; align-items:center; font-size:10px; color:#64748b; font-weight:500;">
        <span>Ideal Data CRM · Kurumsal Raporlama Sistemi</span>
        <span>Sayfa 2 / ${totalPages}</span>
      </div>
    </div>

    ${propPagesHtml}

    <!-- SAYFA: PROJE & FİNANSAL TABLOLAR -->
    <div style="width:750px; min-height:1050px; height:1050px; padding:40px; box-sizing:border-box; position:relative; background:#ffffff; page-break-after:always; display:flex; flex-direction:column; justify-content:space-between;">
      <div>
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #0d1f61; padding-bottom:12px; margin-bottom:25px;">
          <div style="display:flex; align-items:center; gap:12px;">
            ${logoDataUrl ? `<img src="${logoDataUrl}" style="height:32px;" />` : '<strong style="color:#0d1f61; font-size:18px;">IDEAL DATA</strong>'}
            <span style="color:#cbd5e1;">|</span>
            <span style="font-size:13px; font-weight:700; color:#475569;">Finansal Proje & Teklif Detay Raporu</span>
          </div>
          <div style="font-size:11px; font-weight:700; color:#0d1f61;">${period}</div>
        </div>


        <div style="font-size:15px; font-weight:800; color:#0d1f61; margin:16px 0 10px 0; border-bottom:1px solid #e2e8f0; padding-bottom:4px;">
          💼 Yeni Eklenen Projeler — ${activeMonthName} (${newProjects.length} Kayıt)
        </div>
        <table style="width:100%; border-collapse:collapse; margin-bottom:18px; font-size:10px;">
          <thead>
            <tr style="background:#0d1f61; color:#ffffff;">
              <th style="padding:6px 8px; text-align:left; font-weight:700; font-size:9px; text-transform:uppercase;">Dönem</th>
              <th style="padding:6px 8px; text-align:left; font-weight:700; font-size:9px; text-transform:uppercase;">Kurum Adı</th>
              <th style="padding:6px 8px; text-align:left; font-weight:700; font-size:9px; text-transform:uppercase;">Proje / İş Adı</th>
              <th style="padding:6px 8px; text-align:center; font-weight:700; font-size:9px; text-transform:uppercase;">PRO</th>
              <th style="padding:6px 8px; text-align:center; font-weight:700; font-size:9px; text-transform:uppercase;">CEP</th>
              <th style="padding:6px 8px; text-align:right; font-weight:700; font-size:9px; text-transform:uppercase;">Tutar (TL)</th>
            </tr>
          </thead>
          <tbody>
            ${newProjects.length ? newProjects.slice(0, 5).map((p, idx) => `
              <tr style="border-bottom:1px solid #e2e8f0; background:${idx%2===0?'#ffffff':'#f8fafc'};">
                <td style="padding:6px 8px; font-weight:700;">${p.month || '—'}</td>
                <td style="padding:6px 8px; font-weight:600;">${p.company || '—'}</td>
                <td style="padding:6px 8px;">${p.name || '—'}</td>
                <td style="padding:6px 8px; text-align:center;">${p.pro || '—'}</td>
                <td style="padding:6px 8px; text-align:center;">${p.cep || '—'}</td>
                <td style="padding:6px 8px; text-align:right; font-weight:700; color:#059669;">${p.value ? Number(p.value).toLocaleString('tr-TR') + ' ₺' : '—'}</td>
              </tr>
            `).join('') : `<tr><td colspan="6" style="padding:10px; text-align:center; color:#94a3b8;">${activeMonthName} döneminde kayıtlı yeni proje bulunmuyor.</td></tr>`}
          </tbody>
        </table>

        <div style="font-size:15px; font-weight:800; color:#0d1f61; margin:16px 0 10px 0; border-bottom:1px solid #e2e8f0; padding-bottom:4px;">
          ⚡ Tek Seferlik Projeler — ${activeMonthName} (${onetimeProjects.length} Kayıt)
        </div>
        <table style="width:100%; border-collapse:collapse; margin-bottom:18px; font-size:10px;">
          <thead>
            <tr style="background:#0d1f61; color:#ffffff;">
              <th style="padding:6px 8px; text-align:left; font-weight:700; font-size:9px; text-transform:uppercase;">Dönem</th>
              <th style="padding:6px 8px; text-align:left; font-weight:700; font-size:9px; text-transform:uppercase;">Kurum Adı</th>
              <th style="padding:6px 8px; text-align:left; font-weight:700; font-size:9px; text-transform:uppercase;">Proje / İş Adı</th>
              <th style="padding:6px 8px; text-align:right; font-weight:700; font-size:9px; text-transform:uppercase;">Tutar (TL)</th>
            </tr>
          </thead>
          <tbody>
            ${onetimeProjects.length ? onetimeProjects.slice(0, 5).map((p, idx) => `
              <tr style="border-bottom:1px solid #e2e8f0; background:${idx%2===0?'#ffffff':'#f8fafc'};">
                <td style="padding:6px 8px; font-weight:700;">${p.month || '—'}</td>
                <td style="padding:6px 8px; font-weight:600;">${p.company || '—'}</td>
                <td style="padding:6px 8px;">${p.name || '—'}</td>
                <td style="padding:6px 8px; text-align:right; font-weight:700; color:#2563eb;">${p.value ? Number(p.value).toLocaleString('tr-TR') + ' ₺' : '—'}</td>
              </tr>
            `).join('') : `<tr><td colspan="4" style="padding:10px; text-align:center; color:#94a3b8;">${activeMonthName} döneminde kayıtlı tek seferlik proje bulunmuyor.</td></tr>`}
          </tbody>
        </table>

        <div style="background:#0d1f61; color:#ffffff; padding:12px 20px; border-radius:10px; display:flex; justify-content:space-between; align-items:center; margin-top:20px;">
          <div>
            <div style="font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:0.05em; color:#94a3b8;">PROJE PORTFÖY HACMİ (${activeMonthName.toUpperCase()})</div>
            <div style="font-size:16px; font-weight:900; color:#10b981; margin-top:2px;">${grandTotalHacim.toLocaleString('tr-TR')} ₺</div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:0.05em; color:#94a3b8;">GÖNDERİLEN TEKLİF HACMİ (${activeMonthName.toUpperCase()})</div>
            <div style="font-size:16px; font-weight:900; color:#c084fc; margin-top:2px;">${proposalsTotal.toLocaleString('tr-TR')} ₺</div>
          </div>
        </div>
      </div>

      <div style="border-top:1px solid #cbd5e1; padding-top:12px; margin-top:auto; display:flex; justify-content:space-between; align-items:center; font-size:10px; color:#64748b; font-weight:500;">
        <span>Ideal Data CRM · Otomatik Oluşturulan Yönetici Raporu</span>
        <span>Sayfa ${3 + propChunks.length} / ${totalPages}</span>
      </div>
    </div>

    <!-- SAYFA 4: TEKLİF DURUMLARI & İPTALLER -->
    <div style="width:750px; min-height:1050px; height:1050px; padding:40px; box-sizing:border-box; position:relative; background:#ffffff; display:flex; flex-direction:column; justify-content:space-between;">
      <div>
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #0d1f61; padding-bottom:12px; margin-bottom:25px;">
          <div style="display:flex; align-items:center; gap:12px;">
            ${logoDataUrl ? `<img src="${logoDataUrl}" style="height:32px;" />` : '<strong style="color:#0d1f61; font-size:18px;">IDEAL DATA</strong>'}
            <span style="color:#cbd5e1;">|</span>
            <span style="font-size:13px; font-weight:700; color:#475569;">Teklif Sonuçları & İptal Analizi</span>
          </div>
          <div style="font-size:11px; font-weight:700; color:#0d1f61;">${period}</div>
        </div>

        <div style="font-size:15px; font-weight:800; color:#0d1f61; margin-bottom:12px; border-bottom:1px solid #e2e8f0; padding-bottom:4px;">Teklif Durum Özeti — ${activeMonthName}</div>
        <div style="display:flex; gap:10px; margin-bottom:12px;">
          ${stStats.map(x => `<div style="flex:1; border-top:4px solid ${x.col}; background:#f8fafc; border-radius:8px; padding:12px; box-sizing:border-box;"><div style="font-size:10px; font-weight:700; text-transform:uppercase; color:#64748b;">${x.s}</div><div style="font-size:22px; font-weight:800; color:#0f172a; margin-top:2px;">${x.n}</div><div style="font-size:10px; font-weight:600; color:${x.col}; margin-top:2px;">${fmtTL(x.amt)}</div></div>`).join('')}
        </div>
        <div style="font-size:11px; color:#475569; margin-bottom:22px;">Kazanma oranı (karara bağlanan tekliflerde): <strong style="color:#0d1f61;">${winRate === null ? '—' : '%' + winRate}</strong></div>

        <div style="font-size:15px; font-weight:800; color:#e63946; margin-bottom:12px; border-bottom:1px solid #fee2e2; padding-bottom:4px;">Mevcut İptaller — ${activeMonthName} (${monthCancels.length} Kayıt · ${fmtTL(cancelTotal)})</div>
        <table style="width:100%; border-collapse:collapse; font-size:10px;">
          <thead><tr style="background:#e63946; color:#ffffff;">
            <th style="padding:6px 8px; text-align:left; font-size:9px; text-transform:uppercase;">Kurum</th>
            <th style="padding:6px 8px; text-align:left; font-size:9px; text-transform:uppercase;">Ürün</th>
            <th style="padding:6px 8px; text-align:left; font-size:9px; text-transform:uppercase;">Neden</th>
            <th style="padding:6px 8px; text-align:right; font-size:9px; text-transform:uppercase;">Tutar</th>
          </tr></thead>
          <tbody>
            ${monthCancels.length ? monthCancels.slice(0, 14).map((c, i) => `<tr style="border-bottom:1px solid #fee2e2; background:${i%2===0?'#ffffff':'#fef2f2'};"><td style="padding:6px 8px; font-weight:600;">${c.company || '—'}</td><td style="padding:6px 8px;">${c.product || '—'}</td><td style="padding:6px 8px;">${c.reason || 'Diğer'}</td><td style="padding:6px 8px; text-align:right; font-weight:700; color:#e63946;">${fmtTL(c.amount)}</td></tr>`).join('') : `<tr><td colspan="4" style="padding:10px; text-align:center; color:#94a3b8;">${activeMonthName} döneminde iptal kaydı bulunmuyor.</td></tr>`}
          </tbody>
        </table>
      </div>

      <div style="border-top:1px solid #cbd5e1; padding-top:12px; margin-top:auto; display:flex; justify-content:space-between; align-items:center; font-size:10px; color:#64748b; font-weight:500;">
        <span>Ideal Data CRM · Otomatik Oluşturulan Yönetici Raporu</span>
        <span>Sayfa ${totalPages} / ${totalPages}</span>
      </div>
    </div>
  `;

  wrapper.appendChild(target);
  document.body.appendChild(wrapper);

  const opt = {
    margin:      8,
    filename:    `IdealData_Kurumsal_Sunum_${period.replace(/\s+/g, '_')}.pdf`,
    image:       { type: 'jpeg', quality: 0.95 },
    html2canvas: { scale: 2, useCORS: true, allowTaint: true, logging: false, backgroundColor: '#ffffff' },
    jsPDF:       { unit: 'mm', format: 'a4', orientation: 'portrait' }
  };

  html2pdf().from(target).set(opt).save()
    .then(() => {
      if (document.body.contains(wrapper)) wrapper.remove();
      if (typeof showToast === 'function') showToast('Kurumsal Sunum Raporu PDF olarak indirildi! 🎉', 'success');
    })
    .catch(err => {
      if (document.body.contains(wrapper)) wrapper.remove();
      console.error('PDF sunum hatasi:', err);
      if (typeof showToast === 'function') showToast('PDF oluşturulurken hata oluştu: ' + err.message, 'error');
    });
}

window.generateExecutivePresentationPDF = generateExecutivePresentationPDF;
