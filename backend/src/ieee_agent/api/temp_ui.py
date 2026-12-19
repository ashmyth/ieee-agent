"""Temporary HTML/JS Backend Verification Harness served at /temp-ui."""

TEMP_UI_HTML = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>IEEE Agent — Backend Test Harness (/temp-ui)</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background:#f8fafc; color:#0f172a; max-width:960px; margin:24px auto; padding:0 16px; }
    .card { background:#fff; border:1px solid #e2e8f0; border-radius:10px; padding:16px; margin-bottom:16px; }
    h1 { color:#00629B; font-size:20px; margin-bottom:4px; }
    button { background:#00629B; color:#fff; border:none; padding:8px 14px; border-radius:6px; cursor:pointer; font-weight:600; margin-right:8px; }
    button.secondary { background:#334155; }
    button.amber { background:#d97706; }
    pre { background:#0f172a; color:#e2e8f0; padding:12px; border-radius:8px; overflow:auto; max-height:320px; font-size:12px; }
    input, select { padding:6px 10px; border:1px solid #cbd5e1; border-radius:6px; margin-right:8px; }
  </style>
</head>
<body>
  <h1>IEEE Agent — Temporary Backend Test Harness</h1>
  <p>For backend &amp; SSE verification while the production React frontend is built separately. Open <a href="/docs">/docs</a> for full OpenAPI.</p>

  <div class="card">
    <h3>1. Baseline vTools Sync &amp; Red-Team Security Shield</h3>
    <select id="preset">
      <option value="mec_sb_cs">Mode 1: MEC SB + CS SBC (STB35681 + SBC35681)</option>
      <option value="cs_kerala_chapter">Mode 2: IEEE CS Kerala Chapter (CH10014)</option>
      <option value="kerala_section">Mode 3: IEEE Kerala Section (R00145)</option>
    </select>
    <button onclick="loadBaseline()">Sync vTools Baseline</button>
    <button class="amber" onclick="runRedTeam()">Run 4 Security Red-Team Tests</button>
    <pre id="sysOut">Click a button above...</pre>
  </div>

  <div class="card">
    <h3>2. Start Demo Run (Poster + CSV + WhatsApp) &amp; Stream SSE</h3>
    <button onclick="startDemoRun()">Start Demo Workflow</button>
    <span id="threadBadge"></span>
    <pre id="sseLog"></pre>
  </div>

  <div class="card" id="hitlCard" style="display:none;">
    <h3 id="hitlTitle">Human Verification Checkpoint</h3>
    <pre id="hitlPayload"></pre>
    <div id="cp1Actions" style="display:none;">
      <input id="spkEmail" placeholder="Speaker Email" value="arjun.menon@ibssoftware.example.com" style="width:240px;" />
      <input id="spkBio" placeholder="Speaker Bio (30+ chars)" value="Dr. Arjun Menon is Senior Staff AI Architect at IBS Software Kochi specializing in Edge AI." style="width:360px;" />
      <button onclick="resumeCp1()">Approve (18 IEEE + Bio)</button>
    </div>
    <div id="cp2Actions" style="display:none;">
      <input id="offName" value="Ashmyth S" />
      <input id="offId" value="94827163" />
      <button onclick="resumeCp2()">Sign Off &amp; Seal SHA-256</button>
    </div>
  </div>

<script>
let currentThread = null;
async function loadBaseline() {
  const p = document.getElementById('preset').value;
  const r = await fetch(`/api/v1/vtools/baseline?ou_preset=${p}`);
  document.getElementById('sysOut').textContent = JSON.stringify(await r.json(), null, 2);
}
async function runRedTeam() {
  const r = await fetch('/api/v1/security/redteam-selftest', { method: 'POST' });
  document.getElementById('sysOut').textContent = JSON.stringify(await r.json(), null, 2);
}
async function startDemoRun() {
  const p = document.getElementById('preset').value;
  const r = await fetch('/api/v1/runs/demo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ou_preset: p, force_offline_vtools: true })
  });
  const data = await r.json();
  currentThread = data.thread_id;
  document.getElementById('threadBadge').textContent = 'Thread: ' + currentThread;
  document.getElementById('sseLog').textContent = '';
  listenSSE(currentThread);
}
function listenSSE(threadId) {
  const es = new EventSource(`/api/v1/runs/${threadId}/stream`);
  const log = document.getElementById('sseLog');
  ['run.started','node.completed','hitl.interrupt','run.completed','run.error'].forEach(ev => {
    es.addEventListener(ev, e => {
      const d = JSON.parse(e.data);
      log.textContent += `[${ev}] ${d.node || ''} -> ${JSON.stringify(d.payload).slice(0,220)}\\n`;
      if (ev === 'hitl.interrupt') {
        es.close();
        showHitl(d.payload);
      }
      if (ev === 'run.completed' || ev === 'run.error') es.close();
    });
  });
}
function showHitl(payload) {
  document.getElementById('hitlCard').style.display = 'block';
  document.getElementById('hitlTitle').textContent = 'Paused at: ' + payload.checkpoint;
  document.getElementById('hitlPayload').textContent = JSON.stringify(payload, null, 2);
  document.getElementById('cp1Actions').style.display = payload.checkpoint === 'CHECKPOINT_1_EXTRACTION' ? 'block' : 'none';
  document.getElementById('cp2Actions').style.display = payload.checkpoint === 'CHECKPOINT_2_SIGNOFF' ? 'block' : 'none';
}
async function resumeCp1() {
  await fetch(`/api/v1/runs/${currentThread}/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      checkpoint: 'CHECKPOINT_1_EXTRACTION',
      decision: {
        action: 'APPROVE_OR_EDIT',
        reviewer_name: 'Ashmyth S',
        conflict_resolutions: { ieee_members_attended: 18 },
        field_overrides: {
          'speakers[0].email': document.getElementById('spkEmail').value,
          'speakers[0].biography': document.getElementById('spkBio').value
        }
      }
    })
  });
  listenSSE(currentThread);
}
async function resumeCp2() {
  await fetch(`/api/v1/runs/${currentThread}/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      checkpoint: 'CHECKPOINT_2_SIGNOFF',
      decision: {
        action: 'SIGN_OFF_AND_FINALIZE',
        approved_by_name: document.getElementById('offName').value,
        approved_by_ieee_member_id: document.getElementById('offId').value,
        officer_role: 'SB_CHAIR',
        attestation_checked: true
      }
    })
  });
  listenSSE(currentThread);
}
</script>
</body>
</html>
"""
