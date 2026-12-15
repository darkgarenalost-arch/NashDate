import { supabase } from '../config/supabase.js';
import { currentGoogleSession } from '../auth/session.js';

const $ = (selector) => document.querySelector(selector);
const status = $('#admin-status');
const metrics = $('#admin-metrics');
const analytics = $('#admin-analytics');
const suspicious = $('#admin-suspicious');
const reports = $('#admin-reports');
const users = $('#admin-users');
const audit = $('#admin-audit');
const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function showStatus(message, error = false) {
  status.textContent = message;
  status.className = `app-status${error ? ' error' : ''}`;
}

async function loadDashboard() {
  showStatus('Loading moderation dashboard…');
  const { data: overview, error: overviewError } = await supabase.rpc('admin_overview');
  if (overviewError) throw overviewError;
  metrics.innerHTML = Object.entries({
    Registrations: overview.registrations, 'Active profiles': overview.active_profiles,
    Suspended: overview.suspended_profiles, Banned: overview.banned_profiles,
    Matches: overview.matches, Likes: overview.likes, Messages: overview.messages,
    'Open reports': overview.open_reports
  }).map(([label, value]) => `<div class="admin-metric"><strong>${Number(value).toLocaleString()}</strong><span>${escapeHtml(label)}</span></div>`).join('');
  metrics.hidden = false;

  const { data, error } = await supabase.rpc('admin_list_reports');
  if (error) throw error;
  const rows = data || [];
  reports.innerHTML = rows.length ? rows.map((report) => `<article class="admin-report" data-report="${escapeHtml(report.report_id)}">
    <h3>${escapeHtml(report.reason.replaceAll('_', ' '))} · ${escapeHtml(report.report_type)}</h3>
    <p>Reported ${escapeHtml(report.reported_first_name)} (${escapeHtml(report.reported_public_user_id)})<br>By ${escapeHtml(report.reporter_public_user_id)}<br>${new Date(report.created_at).toLocaleString()} · ${escapeHtml(report.status)}</p>
    ${report.description ? `<p>${escapeHtml(report.description)}</p>` : ''}
    <p>${report.photo_reported ? 'Includes a photo report. ' : ''}${report.message_reported ? 'Includes a reported message.' : ''}</p>
    ${report.photo_reported ? '<div class="admin-report-actions"><button class="secondary-button" type="button" data-view-photo>View photo (audited)</button><button class="danger-button" type="button" data-hide-photo>Hide photo</button><button class="secondary-button" type="button" data-restore-photo>Restore photo</button></div>' : ''}
    ${report.message_reported ? '<button class="secondary-button" type="button" data-read-message>View reported message (audited)</button>' : ''}
    <label>Report status<select data-status><option value="reviewing" ${report.status === 'reviewing' ? 'selected' : ''}>Reviewing</option><option value="resolved" ${report.status === 'resolved' ? 'selected' : ''}>Resolved</option><option value="dismissed" ${report.status === 'dismissed' ? 'selected' : ''}>Dismissed</option></select></label>
    <label>Account action<select data-account-action><option value="none">No account change</option><option value="suspend">Suspend account</option><option value="ban">Permanently ban</option><option value="reinstate">Reinstate account</option></select></label>
    <label>Admin note<textarea data-note maxlength="1000" rows="2" placeholder="Optional audit note"></textarea></label>
    <div class="admin-report-actions"><button class="primary-button" type="button" data-save-report>Save review</button></div>
    </article>`).join('') : '<p class="empty-state">No reports have been filed.</p>';
  await Promise.all([loadUsers(), loadAudit(), loadAnalytics(), loadSuspiciousAccounts()]);
  showStatus('Administrator access verified. Reported message/photo access is requested on demand and logged.');
}

async function loadSuspiciousAccounts() {
  const { data, error } = await supabase.rpc('admin_list_suspicious_accounts', { p_page: 0 });
  if (error) throw error;
  const rows = data || [];
  suspicious.innerHTML = rows.length ? rows.map((user) => `<article class="admin-report" data-suspicious-user="${escapeHtml(user.public_user_id)}">
    <h3>${escapeHtml(user.first_name)} · ${escapeHtml(user.public_user_id)}</h3>
    <p>Joined ${new Date(user.created_at).toLocaleDateString()} · ${Number(user.open_reports)} open reports · ${Number(user.likes_last_24h)} likes in 24 hours · ${Number(user.matching_long_bios)} matching long biographies</p>
    <ul>${(user.reasons || []).map((reason) => `<li>${escapeHtml(reason)}</li>`).join('')}</ul>
    <button class="secondary-button" type="button" data-open-member-review>Review account</button>
  </article>`).join('') : '<p class="empty-state">No accounts currently meet the review signals.</p>';
}

async function loadAnalytics() {
  const { data, error } = await supabase.rpc('admin_activity_analytics', { p_days: 30 });
  if (error) throw error;
  const rows = data || [];
  if (!rows.length) { analytics.innerHTML = '<p class="empty-state">No activity data available.</p>'; return; }
  const series = [
    ['registrations', 'Registrations', '#e7a87e'], ['likes', 'Likes', '#d17c86'],
    ['matches', 'Matches', '#b69adc'], ['messages', 'Messages', '#81b5aa'], ['reports', 'Reports', '#d6c786']
  ];
  const maxima = Object.fromEntries(series.map(([key]) => [key, Math.max(1, ...rows.map((row) => Number(row[key])))]));
  analytics.innerHTML = `<div class="analytics-legend">${series.map(([, label, color]) => `<span><i style="--series:${color}"></i>${label}</span>`).join('')}</div>
    <div class="analytics-chart" role="img" aria-label="Daily registrations, likes, matches, messages and reports for the last 30 days">${rows.map((row) => `<div class="analytics-day" title="${escapeHtml(row.day)}">${series.map(([key, , color]) => `<i style="--series:${color};--height:${Math.round(Number(row[key]) / maxima[key] * 100)}%"></i>`).join('')}</div>`).join('')}</div>
    <details class="analytics-details"><summary>View daily counts</summary><div class="analytics-table-wrap"><table><thead><tr><th>Date</th>${series.map(([, label]) => `<th>${label}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr><th scope="row">${escapeHtml(row.day)}</th>${series.map(([key]) => `<td>${Number(row[key]).toLocaleString()}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
}

async function loadUsers() {
  const { data, error } = await supabase.rpc('admin_list_users', { p_query: $('#admin-user-query').value.trim(), p_page: 0 });
  if (error) throw error;
  const rows = data || [];
  users.innerHTML = rows.length ? rows.map((user) => `<article class="admin-report" data-user="${escapeHtml(user.public_user_id)}">
    <h3>${escapeHtml(user.first_name)} · ${escapeHtml(user.public_user_id)}</h3>
    <p>${escapeHtml(user.account_status)}${user.is_paused ? ' · paused' : ''} · joined ${new Date(user.created_at).toLocaleDateString()}</p>
    <label>Account status<select data-user-status><option value="suspended" ${user.account_status === 'suspended' ? 'selected' : ''}>Suspend</option><option value="banned" ${user.account_status === 'banned' ? 'selected' : ''}>Permanently ban</option><option value="active" ${user.account_status === 'active' ? 'selected' : ''}>Reinstate</option></select></label>
    <label>Audit note<textarea data-user-note maxlength="1000" rows="2" placeholder="Reason for this moderation action"></textarea></label>
    <button class="danger-button" data-save-user type="button">Save account action</button>
    <p class="member-reshow-note">Re-show this profile to members who passed it. Blocks, preferences, and eligibility rules still apply.</p>
    <button class="secondary-button member-reshow-button" data-reset-passes type="button">Re-show to people who passed</button>
  </article>`).join('') : '<p class="empty-state">No accounts match that search.</p>';
}

async function loadAudit() {
  const { data, error } = await supabase.rpc('admin_list_audit_logs', { p_page: 0 });
  if (error) throw error;
  const rows = data || [];
  audit.innerHTML = rows.length ? rows.map((row) => `<article class="audit-row"><strong>${escapeHtml(row.action.replaceAll('_', ' '))}</strong><span>${new Date(row.created_at).toLocaleString()}</span><p>Admin ${escapeHtml(row.admin_public_user_id || 'deleted account')} · target ${escapeHtml(row.target_public_user_id || 'deleted account')}</p><pre>${escapeHtml(JSON.stringify(row.details || {}))}</pre></article>`).join('') : '<p class="empty-state">No administrative actions recorded.</p>';
}

$('#admin-user-search').addEventListener('submit', (event) => {
  event.preventDefault();
  loadUsers().catch((error) => showStatus(error.message || 'Could not search accounts.', true));
});

users.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-save-user], [data-reset-passes]');
  if (!button) return;
  const card = button.closest('[data-user]');
  const resetPasses = button.hasAttribute('data-reset-passes');
  if (resetPasses && !window.confirm('Re-show this profile to every eligible member who previously passed it? Existing blocks and discovery preferences will remain in effect.')) return;
  button.disabled = true;
  try {
    if (resetPasses) {
      const { data, error } = await supabase.rpc('admin_reset_passes_for_user', {
        p_public_user_id: card.dataset.user,
        p_note: card.querySelector('[data-user-note]').value
      });
      if (error) throw error;
      await loadAudit();
      showStatus(`Cleared ${Number(data) || 0} saved pass decision${Number(data) === 1 ? '' : 's'}. Members may see this profile again when otherwise eligible; blocks and preferences still apply. The action was audited.`);
    } else {
      const { error } = await supabase.rpc('admin_set_account_status', {
        p_public_user_id: card.dataset.user,
        p_account_status: card.querySelector('[data-user-status]').value,
        p_note: card.querySelector('[data-user-note]').value
      });
      if (error) throw error;
      await Promise.all([loadUsers(), loadAudit()]);
      showStatus('Account action saved and recorded in the audit log.');
    }
  } catch (error) {
    button.disabled = false;
    showStatus(error.message || 'Account action failed.', true);
  }
});

suspicious.addEventListener('click', (event) => {
  const card = event.target.closest('[data-suspicious-user]');
  if (!card || !event.target.closest('[data-open-member-review]')) return;
  $('#admin-user-query').value = card.dataset.suspiciousUser;
  loadUsers().catch((error) => showStatus(error.message || 'Could not load that member.', true));
  $('#admin-user-query').focus();
});

reports.addEventListener('click', async (event) => {
  const card = event.target.closest('[data-report]');
  if (!card) return;
  const reportId = card.dataset.report;
  try {
    if (event.target.closest('[data-read-message]')) {
      const { data, error } = await supabase.rpc('admin_reported_message', { p_report_id: reportId });
      if (error) throw error;
      $('#reported-message-meta').textContent = `${data.sender_public_user_id} · ${new Date(data.created_at).toLocaleString()} · report for ${data.reported_public_user_id}`;
      $('#reported-message-text').textContent = data.message_text;
      $('#reported-message').showModal();
    }
    if (event.target.closest('[data-view-photo]')) {
      const { data, error } = await supabase.functions.invoke('admin-reported-photo', { body: { reportId } });
      if (error) throw error;
      $('#reported-photo-image').src = data.signedUrl;
      $('#reported-photo').showModal();
      setTimeout(() => { if ($('#reported-photo').open) $('#reported-photo').close(); }, 60000);
    }
    if (event.target.closest('[data-hide-photo]') || event.target.closest('[data-restore-photo]')) {
      const action = event.target.closest('[data-hide-photo]') ? 'hide' : 'restore';
      const { error } = await supabase.rpc('admin_moderate_reported_photo', { p_report_id: reportId, p_action: action });
      if (error) throw error;
      await loadDashboard();
    }
    if (event.target.closest('[data-save-report]')) {
      const button = event.target.closest('[data-save-report]'); button.disabled = true;
      const { error } = await supabase.rpc('admin_resolve_report', {
        p_report_id: reportId,
        p_status: card.querySelector('[data-status]').value,
        p_account_action: card.querySelector('[data-account-action]').value,
        p_note: card.querySelector('[data-note]').value
      });
      if (error) throw error;
      await loadDashboard();
    }
  } catch (error) { showStatus(error.message || 'The moderation action failed.', true); }
});

$('#reload-admin').addEventListener('click', () => loadDashboard().catch((error) => showStatus(error.message, true)));
$('#admin-sign-out').addEventListener('click', async () => { await supabase.auth.signOut(); window.location.assign('/'); });
document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => $(`#${button.dataset.close}`).close()));

async function boot() {
  try {
    if (!await currentGoogleSession()) { window.location.replace('/'); return; }
    await loadDashboard();
  } catch (error) {
    showStatus(error.message || 'Administrator access could not be verified.', true);
  }
}
boot();
