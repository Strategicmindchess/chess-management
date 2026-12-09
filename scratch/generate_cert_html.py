import base64
import os

seal_path = r'c:\Users\techs\prototype\public\images\smc-seal.png'
startup_up_path = r'c:\Users\techs\prototype\public\images\startup-up.png'
startup_india_path = r'c:\Users\techs\prototype\public\images\startup-india.svg'
basic_path = r'c:\Users\techs\prototype\public\images\basic-logo.svg'
msme_path = r'c:\Users\techs\prototype\public\images\msme-logo.svg'
signature_path = r'c:\Users\techs\prototype\public\images\signature.svg'

with open(seal_path, 'rb') as f:
    seal_b64 = "data:image/png;base64," + base64.b64encode(f.read()).decode('utf-8')

with open(startup_up_path, 'rb') as f:
    startup_up_b64 = "data:image/png;base64," + base64.b64encode(f.read()).decode('utf-8')

with open(startup_india_path, 'rb') as f:
    startup_india_b64 = "data:image/svg+xml;base64," + base64.b64encode(f.read()).decode('utf-8')

with open(basic_path, 'rb') as f:
    basic_b64 = "data:image/svg+xml;base64," + base64.b64encode(f.read()).decode('utf-8')

with open(msme_path, 'rb') as f:
    msme_b64 = "data:image/svg+xml;base64," + base64.b64encode(f.read()).decode('utf-8')

with open(signature_path, 'rb') as f:
    signature_b64 = "data:image/svg+xml;base64," + base64.b64encode(f.read()).decode('utf-8')

template = '''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Strategic Mind Chess — Certificate Generator</title>
<!-- html2pdf & html2canvas for instant high-DPI PDF & PNG export -->
<script src="https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js"></script>
<style>
  :root {
    --parchment:#EDE7D3;
    --ink:#20201b;
    --ink-soft:#4a463c;
    --gold:#a9822f;
    --gold-deep:#8a6a22;
    --wine:#6e1a24;
    --wine-deep:#54121a;
    --panel-bg:#fbfaf6;
    --panel-line:#ded6c2;
  }
  * { box-sizing:border-box; }
  html,body { margin:0; padding:0; }
  body {
    background:#e9e4d8;
    font-family:Arial, Helvetica, sans-serif;
    color:var(--ink);
    min-height:100vh;
  }
  .app {
    display:grid;
    grid-template-columns: 370px 1fr;
    gap:0;
    min-height:100vh;
    align-items:start;
  }
  .panel {
    background:var(--panel-bg);
    border-right:1px solid var(--panel-line);
    padding:32px 28px 40px;
    position:sticky;
    top:0;
    height:100vh;
    overflow-y:auto;
  }
  .panel-brand { display:flex; align-items:center; gap:12px; margin-bottom:6px; }
  .panel-brand img { width:40px; height:40px; border-radius:50%; background:#15150f; object-fit:contain; box-shadow:0 2px 6px rgba(0,0,0,0.2); }
  .panel-brand-text { font-family:Georgia, 'Times New Roman', serif; font-weight:700; font-size:16.5px; line-height:1.15; color:var(--ink); }
  .panel-brand-text span { display:block; font-family:Arial, Helvetica, sans-serif; font-weight:500; font-size:11px; letter-spacing:.03em; color:var(--ink-soft); margin-top:2px; }
  .panel h1 { font-family:Georgia, 'Times New Roman', serif; font-size:21px; font-weight:700; margin:24px 0 4px; color:var(--ink); }
  .panel p.sub { font-size:13px; color:var(--ink-soft); margin:0 0 22px; line-height:1.5; }
  .field { margin-bottom:18px; }
  .field label { display:block; font-size:12.5px; font-weight:600; color:var(--ink); margin-bottom:6px; }
  .field .hint { font-size:11px; color:#948d7c; font-weight:400; margin-left:6px; }
  .field input, .field select {
    width:100%; padding:10px 12px; font-size:14px; font-family:Arial, Helvetica, sans-serif;
    border:1.5px solid var(--panel-line); border-radius:7px; background:#fff; color:var(--ink); outline:none;
    transition:border-color .15s ease, box-shadow .15s ease;
  }
  .field input:focus, .field select:focus { border-color:var(--gold); box-shadow:0 0 0 3px rgba(169,130,47,0.15); }
  .field select {
    appearance:none; -webkit-appearance:none;
    background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='%236e1a24'><path d='M5.5 7.5l4.5 4.5 4.5-4.5' stroke='%236e1a24' stroke-width='1.6' fill='none' stroke-linecap='round' stroke-linejoin='round'/></svg>");
    background-repeat:no-repeat; background-position:right 12px center; padding-right:34px; cursor:pointer;
  }
  .mode-toggle { display:flex; gap:8px; }
  .mode-toggle button {
    flex:1; padding:9px 0; border-radius:7px; border:1.5px solid var(--panel-line); background:#fff;
    font-family:Arial, Helvetica, sans-serif; font-size:13px; font-weight:600; color:var(--ink-soft); cursor:pointer; transition:all .15s ease;
  }
  .mode-toggle button.active { background:var(--wine); border-color:var(--wine); color:#fff; box-shadow:0 2px 6px rgba(110,26,36,0.2); }
  .actions { margin-top:26px; display:flex; flex-direction:column; gap:10px; }
  .btn {
    display:flex; align-items:center; justify-content:center; gap:8px; padding:12px 16px; border-radius:8px;
    font-family:Arial, Helvetica, sans-serif; font-weight:600; font-size:13.5px; cursor:pointer; border:1.5px solid transparent;
    transition:transform .1s ease, box-shadow .15s ease, opacity .15s ease, background .15s ease;
  }
  .btn:active { transform:scale(0.98); }
  .btn-primary { background:var(--wine); color:#fff; box-shadow:0 3px 10px rgba(110,26,36,0.25); }
  .btn-primary:hover { background:var(--wine-deep); }
  .btn-secondary { background:#fff; color:var(--ink); border-color:var(--panel-line); }
  .btn-secondary:hover { border-color:var(--gold); background:#faf8f2; }
  .btn[disabled] { opacity:.55; cursor:wait; }
  .panel-foot { margin-top:26px; padding-top:16px; border-top:1px dashed var(--panel-line); font-size:11.5px; color:#9a927e; line-height:1.6; }
  .status-line { font-size:12px; color:var(--gold-deep); min-height:18px; margin-top:4px; font-weight:500; text-align:center; }

  .stage { padding:40px 32px; display:flex; justify-content:center; align-items:flex-start; min-height:100vh; }

  /* Responsive scaling frame: keeps a TRUE A4 (210x297mm @ 96dpi = 794x1123px) canvas,
     scaled down to fit the available width, never distorted, never overflowing. */
  .cert-frame {
    width:100%;
    max-width:560px;
    aspect-ratio:794/1123;
    position:relative;
    overflow:hidden;
    box-shadow:0 18px 50px rgba(30,25,10,0.22), 0 2px 8px rgba(30,25,10,0.12);
    border-radius:2px;
    background:var(--parchment);
  }
  #certificate {
    width:794px;
    height:1123px;
    position:absolute;
    top:0; left:0;
    transform-origin:top left;
    background:var(--parchment);
    background-image:
      repeating-linear-gradient(0deg, rgba(0,0,0,0.012) 0px, transparent 1px, transparent 2px),
      radial-gradient(circle at 20% 12%, rgba(255,255,255,0.4), transparent 45%),
      radial-gradient(circle at 80% 88%, rgba(255,255,255,0.25), transparent 40%);
  }

  .cert-border {
    position:relative;
    height:100%;
    width:100%;
    border:1.5px solid var(--gold-deep);
    outline:1px solid rgba(169,130,47,0.55);
    outline-offset:-8px;
    padding:28px 40px 24px;
    display:flex;
    flex-direction:column;
  }
  .cert-border::before {
    content:"";
    position:absolute;
    inset:12px;
    border:1px solid rgba(169,130,47,0.25);
    pointer-events:none;
  }
  .corner { position:absolute; width:26px; height:26px; border:1.5px solid var(--gold); opacity:.9; }
  .corner.tl { top:2px; left:2px; border-right:none; border-bottom:none; }
  .corner.tr { top:2px; right:2px; border-left:none; border-bottom:none; }
  .corner.bl { bottom:2px; left:2px; border-right:none; border-top:none; }
  .corner.br { bottom:2px; right:2px; border-left:none; border-top:none; }

  .cert-logo-row { display:grid; grid-template-columns:repeat(4,1fr); align-items:center; justify-items:center; gap:8px; padding:0 10px; }
  .cert-logo-row img { max-height:26px; max-width:88%; width:auto; object-fit:contain; opacity:.92; }
  .cert-logo-row img.basic-logo { max-height:22px; background:#fdfcf7; padding:3px 9px; border:1px solid rgba(169,130,47,0.3); border-radius:5px; }

  .meta-row {
    display:flex; justify-content:space-between; align-items:center;
    font-family:Arial, Helvetica, sans-serif; font-size:12.5px; color:var(--ink-soft);
    margin-top:14px; letter-spacing:.01em; padding:0 4px;
  }
  .meta-row b { color:var(--ink); font-weight:600; }
  .meta-row .mode-pill {
    display:inline-block; margin-left:8px; padding:2px 10px; border:1px solid var(--gold); border-radius:20px;
    font-size:11px; font-weight:600; color:var(--wine); letter-spacing:.03em; vertical-align:middle; background:rgba(169,130,47,0.08);
  }

  .cert-center {
    display:flex; flex-direction:column; align-items:center; justify-content:flex-start;
    text-align:center; margin-top:10px;
  }
  .smc-seal { width:116px; height:116px; object-fit:contain; margin-bottom:8px; filter:drop-shadow(0 3px 8px rgba(84,18,26,0.18)); }
  .academy-name { font-family:Georgia, 'Times New Roman', serif; font-weight:700; font-size:18px; color:var(--wine-deep); letter-spacing:.035em; margin-bottom:1px; }
  .company-line { font-family:Georgia, 'Times New Roman', serif; font-size:12px; font-style:italic; color:var(--ink-soft); letter-spacing:.01em; margin-bottom:2px; }
  .cert-title { font-family:Georgia, 'Times New Roman', serif; font-weight:700; font-size:31px; letter-spacing:.05em; color:var(--wine-deep); margin:8px 0 2px; text-transform:uppercase; }
  .cert-flourish { display:flex; align-items:center; gap:10px; margin:8px 0 16px; }
  .cert-flourish .line { width:64px; height:1px; background:linear-gradient(90deg, transparent, var(--gold), var(--gold)); }
  .cert-flourish .line.right { background:linear-gradient(90deg, var(--gold), var(--gold), transparent); }
  .cert-flourish .dot { width:6px; height:6px; background:var(--gold); transform:rotate(45deg); flex-shrink:0; }

  .cert-body { font-family:Georgia, 'Times New Roman', serif; font-size:17px; line-height:1.55; color:var(--ink); max-width:580px; margin:0 auto; text-align:center; }
  .cert-body .lead { font-size:15.5px; color:var(--ink-soft); margin-bottom:6px; font-style:italic; }
  .student-name {
    font-family:Georgia, 'Times New Roman', serif; font-weight:700; font-size:35px; color:var(--wine);
    letter-spacing:.015em;
    margin:8px 0 16px; position:relative; display:inline-block; max-width:100%;
    overflow-wrap:break-word;
  }
  .student-name::after { content:""; position:absolute; left:6%; right:6%; bottom:-8px; height:2px; background:var(--gold); }
  .cert-body .level-name { font-weight:700; color:var(--wine-deep); font-style:normal; font-size:20px; }
  .cert-body p { margin:0 0 12px; }
  .cert-tagline { font-style:italic; font-size:14.5px; color:var(--gold-deep); margin-top:8px !important; letter-spacing:.02em; }

  .cert-fill { flex:1; position:relative; min-height:24px; }
  .cert-fill .watermark {
    position:absolute; top:50%; left:50%; transform:translate(-50%,-50%);
    width:110px; height:110px; object-fit:contain;
    opacity:.06; filter:grayscale(1) contrast(0.85);
    pointer-events:none;
  }

  .cert-bottom { display:flex; align-items:flex-end; justify-content:center; padding-top:4px; }
  .sign-block { text-align:center; min-width:240px; }
  .sign-img { height:46px; max-width:200px; object-fit:contain; margin-bottom:1px; }
  .sign-line { border-top:1.3px solid var(--gold-deep); padding-top:6px; font-family:Arial, Helvetica, sans-serif; }
  .sign-name { font-weight:700; font-size:13px; color:var(--ink); letter-spacing:.02em; }
  .sign-role { font-size:11px; color:var(--ink-soft); margin-top:1px; }

  .letterhead-footer {
    margin-top:16px; background:var(--wine-deep); color:#f1e9d8; border-radius:3px; padding:11px 18px;
    text-align:center; font-family:Arial, Helvetica, sans-serif;
  }
  .letterhead-footer .lf-name { font-family:Georgia, 'Times New Roman', serif; font-weight:700; font-size:13.5px; color:#f1e9d8; margin-bottom:4px; letter-spacing:.02em; }
  .letterhead-footer .lf-details { font-size:10px; line-height:1.7; color:#d9c9a3; }
  .letterhead-footer .lf-details b { color:#f1e9d8; font-weight:600; }
  .lf-sep { color:#a9822f; margin:0 6px; }

  @media (max-width: 980px) {
    .app { grid-template-columns:1fr; }
    .panel { position:static; height:auto; border-right:none; border-bottom:1px solid var(--panel-line); }
    .stage { padding:24px 16px 48px; }
  }

  @media print {
    body * { visibility:hidden !important; }
    .cert-frame, .cert-frame * { visibility:visible !important; }
    .cert-frame {
      position:fixed !important; top:0 !important; left:0 !important; margin:0 !important;
      width:210mm !important; height:297mm !important; max-width:none !important; aspect-ratio:auto !important;
      box-shadow:none !important; overflow:visible !important; border:none !important;
    }}
    #certificate {
      position:absolute !important; top:0 !important; left:0 !important;
      width:210mm !important; height:297mm !important;
      transform:none !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    @page { size:210mm 297mm; margin:0; }
  }
</style>
</head>
<body>

<div class="app">
  <div class="panel">
    <div class="panel-brand">
      <img src="__SEAL_B64__" alt="SMC seal">
      <div class="panel-brand-text">
        Strategic Mind Chess
        <span>Certificate Generator</span>
      </div>
    </div>

    <h1>Course Completion Certificate</h1>
    <p class="sub">Fill in the student's details — the certificate updates instantly. Download it as a PDF or PNG image, or print directly.</p>

    <div class="field">
      <label for="studentName">Student's full name</label>
      <input type="text" id="studentName" placeholder="e.g. Aarav Sharma" value="Aarav Sharma">
    </div>

    <div class="field">
      <label for="level">Course level</label>
      <select id="level">
        <option value="Beginner" selected>Beginner</option>
        <option value="Core 1">Core 1</option>
        <option value="Core 2">Core 2</option>
        <option value="Core 3">Core 3</option>
        <option value="Core 4">Core 4</option>
        <option value="Intermediate 1">Intermediate 1</option>
        <option value="Intermediate 2">Intermediate 2</option>
        <option value="Intermediate 3">Intermediate 3</option>
        <option value="Advance 1">Advance 1</option>
        <option value="Advance 2">Advance 2</option>
        <option value="Elite">Elite</option>
        <option value="Master">Master</option>
      </select>
    </div>

    <div class="field">
      <label for="serialNo">Serial number <span class="hint">S.No.</span></label>
      <input type="text" id="serialNo" placeholder="SMC/2026/045" value="SMC/2026/045">
    </div>

    <div class="field">
      <label for="compDate">Completion date</label>
      <input type="date" id="compDate">
    </div>

    <div class="field">
      <label>Mode of learning</label>
      <div class="mode-toggle">
        <button type="button" id="modeOnline" class="active">Online</button>
        <button type="button" id="modeOffline">Offline</button>
      </div>
    </div>

    <div class="actions">
      <button class="btn btn-primary" id="btnPdf">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
        Download PDF
      </button>
      <button class="btn btn-secondary" id="btnPng">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
        Download Image (PNG)
      </button>
      <button class="btn btn-secondary" id="btnPrint">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>
        Print Certificate
      </button>
      <div class="status-line" id="statusLine"></div>
    </div>

    <div class="panel-foot">
      Strategic Mind Chess Pvt. Ltd. · CIN U85410UP2026PTC241611<br>
      BASIC, Gate No. 3, Bundelkhand University, Jhansi<br>
      +91 78395 74518 · strategicmindchess.in
    </div>
  </div>

  <div class="stage">
    <div class="cert-frame" id="certFrame">
      <div class="certificate" id="certificate">
        <div class="cert-border">
          <div class="corner tl"></div>
          <div class="corner tr"></div>
          <div class="corner bl"></div>
          <div class="corner br"></div>

          <div class="cert-logo-row">
            <img src="__STARTUP_UP_B64__" alt="Startup UP">
            <img src="__STARTUP_INDIA_B64__" alt="Startup India">
            <img class="basic-logo" src="__BASIC_B64__" alt="BASIC Incubator">
            <img src="__MSME_B64__" alt="MSME Govt of India">
          </div>

          <div class="meta-row">
            <div><b>S.No.:</b> <span id="dispSerial">SMC/2026/045</span></div>
            <div><b>Date:</b> <span id="dispDate">25 Nov 2026</span> <span class="mode-pill" id="dispMode">Online</span></div>
          </div>

          <div class="cert-center">
            <img class="smc-seal" src="__SEAL_B64__" alt="SMC Official Seal">
            <div class="academy-name">Strategic Mind Chess</div>
            <div class="company-line">Incubated at Bundelkhand Active Startup Incubation Council (BASIC)</div>
            <div class="cert-title">CERTIFICATE OF COMPLETION</div>
            <div class="cert-flourish">
              <span class="line"></span>
              <span class="dot"></span>
              <span class="line right"></span>
            </div>
          </div>

          <div class="cert-body">
            <p class="lead">This is to proudly certify that</p>
            <div class="student-name" id="dispStudentName">Aarav Sharma</div>
            <p>has successfully completed the structured chess coaching curriculum and practical playing mastery at the level of</p>
            <p class="level-name" id="dispLevel">Beginner Level</p>
            <p class="cert-tagline">“Where Strategic Thinkers Are Made”</p>
          </div>

          <div class="cert-fill">
            <img class="watermark" src="__SEAL_B64__" alt="SMC Watermark">
          </div>

          <div class="cert-bottom">
            <div class="sign-block">
              <img class="sign-img" src="__SIGNATURE_B64__" alt="Authorized Signature">
              <div class="sign-line">
                <div class="sign-name">Adhish Kesarwani</div>
                <div class="sign-role">Co-Founder &amp; Head Coach · Strategic Mind Chess</div>
              </div>
            </div>
          </div>

          <div class="letterhead-footer">
            <div class="lf-name">Strategic Mind Chess Pvt. Ltd.</div>
            <div class="lf-details">
              <b>CIN:</b> U85410UP2026PTC241611 <span class="lf-sep">·</span>
              <b>Incubated at:</b> BASIC, Gate No. 3, Bundelkhand University, Jhansi <span class="lf-sep">·</span>
              <b>Web:</b> strategicmindchess.in <span class="lf-sep">·</span>
              <b>Phone:</b> +91 78395 74518
            </div>
          </div>

        </div>
      </div>
    </div>
  </div>
</div>

<script>
  // DOM Elements
  const studentNameInput = document.getElementById('studentName');
  const levelSelect = document.getElementById('level');
  const serialNoInput = document.getElementById('serialNo');
  const compDateInput = document.getElementById('compDate');
  const modeOnlineBtn = document.getElementById('modeOnline');
  const modeOfflineBtn = document.getElementById('modeOffline');
  const statusLine = document.getElementById('statusLine');

  const dispStudentName = document.getElementById('dispStudentName');
  const dispLevel = document.getElementById('dispLevel');
  const dispSerial = document.getElementById('dispSerial');
  const dispDate = document.getElementById('dispDate');
  const dispMode = document.getElementById('dispMode');
  const certFrame = document.getElementById('certFrame');
  const certificate = document.getElementById('certificate');

  // Set default date to today
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  compDateInput.value = yyyy + '-' + mm + '-' + dd;

  function formatDate(isoStr) {
    if (!isoStr) return '';
    const parts = isoStr.split('-');
    if (parts.length !== 3) return isoStr;
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const d = parseInt(parts[2], 10);
    const m = months[parseInt(parts[1], 10) - 1];
    const y = parts[0];
    return d + ' ' + m + ' ' + y;
  }

  function updateCertificate() {
    dispStudentName.textContent = studentNameInput.value.trim() || 'Student Name';
    const lvl = levelSelect.value;
    dispLevel.textContent = lvl.includes('Level') ? lvl : (lvl + ' Level');
    dispSerial.textContent = serialNoInput.value.trim() || 'SMC/2026/001';
    dispDate.textContent = formatDate(compDateInput.value) || formatDate(yyyy + '-' + mm + '-' + dd);
  }

  // Event Listeners
  studentNameInput.addEventListener('input', updateCertificate);
  levelSelect.addEventListener('change', updateCertificate);
  serialNoInput.addEventListener('input', updateCertificate);
  compDateInput.addEventListener('input', updateCertificate);

  modeOnlineBtn.addEventListener('click', () => {
    modeOnlineBtn.classList.add('active');
    modeOfflineBtn.classList.remove('active');
    dispMode.textContent = 'Online';
  });

  modeOfflineBtn.addEventListener('click', () => {
    modeOfflineBtn.classList.add('active');
    modeOnlineBtn.classList.remove('active');
    dispMode.textContent = 'Offline';
  });

  // Responsive frame auto-scaling (794x1123 true A4)
  function scaleCert() {
    if (!certFrame || !certificate) return;
    const frameWidth = certFrame.clientWidth;
    const scale = frameWidth / 794;
    certificate.style.transform = 'scale(' + scale + ')';
    certFrame.style.height = (1123 * scale) + 'px';
  }

  window.addEventListener('resize', scaleCert);
  window.addEventListener('load', () => {
    updateCertificate();
    scaleCert();
  });

  function setStatus(msg, duration = 3500) {
    statusLine.textContent = msg;
    if (duration > 0) {
      setTimeout(() => {
        if (statusLine.textContent === msg) statusLine.textContent = '';
      }, duration);
    }
  }

  // Download PDF
  document.getElementById('btnPdf').addEventListener('click', async () => {
    setStatus('Generating high-resolution PDF...');
    const btn = document.getElementById('btnPdf');
    btn.disabled = true;

    const studentName = (studentNameInput.value.trim() || 'Student').replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = 'SMC_Certificate_' + studentName + '.pdf';

    try {
      const opt = {
        margin: 0,
        filename: filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: {
          scale: 2,
          useCORS: true,
          logging: false,
          width: 794,
          height: 1123,
          windowWidth: 794,
          windowHeight: 1123
        },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
      };

      if (window.html2pdf) {
        const prevTransform = certificate.style.transform;
        certificate.style.transform = 'none';

        await html2pdf().set(opt).from(certificate).save();

        certificate.style.transform = prevTransform;
        setStatus('PDF downloaded successfully!');
      } else {
        window.print();
        setStatus('Print dialog opened.');
      }
    } catch (err) {
      console.error('PDF error:', err);
      window.print();
      setStatus('Print fallback initiated.');
    } finally {
      btn.disabled = false;
    }
  });

  // Download PNG Image
  document.getElementById('btnPng').addEventListener('click', async () => {
    setStatus('Rendering ultra-crisp PNG image...');
    const btn = document.getElementById('btnPng');
    btn.disabled = true;

    const studentName = (studentNameInput.value.trim() || 'Student').replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = 'SMC_Certificate_' + studentName + '.png';

    try {
      if (window.html2canvas) {
        const prevTransform = certificate.style.transform;
        certificate.style.transform = 'none';

        const canvas = await html2canvas(certificate, {
          scale: 2, // 2x scale = 1588x2246 ultra-high resolution
          useCORS: true,
          backgroundColor: '#EDE7D3',
          logging: false,
          width: 794,
          height: 1123
        });

        certificate.style.transform = prevTransform;

        const link = document.createElement('a');
        link.download = filename;
        link.href = canvas.toDataURL('image/png');
        link.click();

        setStatus('Image downloaded successfully!');
      } else {
        alert('Canvas library loading. Please try again in a few seconds or use Print.');
      }
    } catch (err) {
      console.error('PNG export error:', err);
      setStatus('Error generating image. Try Print instead.');
    } finally {
      btn.disabled = false;
    }}
  );

  // Direct Print
  document.getElementById('btnPrint').addEventListener('click', () => {
    window.print();
  });

  // Read URL search params to auto-populate if opened from dashboard
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.has('name')) studentNameInput.value = urlParams.get('name');
  if (urlParams.has('level')) levelSelect.value = urlParams.get('level');
  if (urlParams.has('serial')) serialNoInput.value = urlParams.get('serial');
  if (urlParams.has('date')) compDateInput.value = urlParams.get('date');
  if (urlParams.has('mode')) {
    const m = urlParams.get('mode').toLowerCase();
    if (m === 'offline') modeOfflineBtn.click();
    else modeOnlineBtn.click();
  }
  updateCertificate();
  scaleCert();
</script>
</body>
</html>
'''

html_content = template.replace('__SEAL_B64__', seal_b64)
html_content = html_content.replace('__STARTUP_UP_B64__', startup_up_b64)
html_content = html_content.replace('__STARTUP_INDIA_B64__', startup_india_b64)
html_content = html_content.replace('__BASIC_B64__', basic_b64)
html_content = html_content.replace('__MSME_B64__', msme_b64)
html_content = html_content.replace('__SIGNATURE_B64__', signature_b64)

output_path = r'c:\Users\techs\prototype\public\certificate-generator.html'
with open(output_path, 'w', encoding='utf-8') as f:
    f.write(html_content)

print(f"Generated {output_path}, size: {len(html_content)} bytes")
