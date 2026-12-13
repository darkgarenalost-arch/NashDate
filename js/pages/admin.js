import { supabase } from '../config/supabase.js';
import { currentGoogleSession } from '../auth/session.js';

const $ = (selector) => document.querySelector(selector);
const status = $('#admin-status');
const metrics = $('#admin-metrics');
const reports = $('#admin-reports');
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
  showStatus('Administrator access verified. Reported message/photo access is requested on demand and logged.');
}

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
