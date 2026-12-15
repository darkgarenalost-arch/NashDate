import { currentGoogleSession } from '../auth/session.js';
import { supabase } from '../config/supabase.js';
import { getMyProfile } from '../services/profile-service.js';
import { discoverProfiles, profileDetails } from '../services/discovery-service.js';
import { getLikes, getMatches, likeProfile, passProfile, undoLastPass, blockUser, unmatch } from '../services/social-service.js';
import { loadMessage, loadMessages, markRead, recentMessages, sendMessage, subscribeToMessages } from '../services/chat-service.js';
import { submitReport } from '../services/report-service.js';
import { removePhoto, reorderPhotos, setPrimaryPhoto, authorizedPhotos, uploadPhotos } from '../services/photo-service.js';

const $ = (selector, root = document) => root.querySelector(selector);
const appStatus = $('#app-status');
const views = ['discover', 'likes', 'matches', 'chats', 'profile'];
const INTERESTS = ['Hiking','Music','Food','Fitness','Books','Travel','Movies','Photography','Cafes','Art','Gaming','Nature','Volunteering','Running','Cooking','Cricket','Yoga','Pets','Theatre','Spirituality'];
let me;
let currentView = 'discover';
let discovery = [];
let discoveryPage = 0;
let hasMoreDiscovery = true;
let currentPhotoIndex = 0;
let canUndoPass = false;
let conversationCleanup = null;
let activeMatch = null;
let currentFilters = { minAge: 18, maxAge: 99, profession: '', education: '', goal: '', interest: '', gender: '' };

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}
function setStatus(message = '', type = '') {
  appStatus.textContent = message;
  appStatus.className = `app-status ${type}`.trim();
}
function errorMessage(error) {
  if (error instanceof Error && error.message) return error.message;
  if (error && typeof error.message === 'string' && error.message.trim()) return error.message;
  return 'Something went wrong. Please try again.';
}
function noResults(title, message, icon = '✳') {
  return `<div class="empty-state"><div class="empty-icon">${icon}</div><h2>${escapeHtml(title)}</h2><p>${escapeHtml(message)}</p></div>`;
}
function photoUrl(url) {
  return url ? escapeHtml(url) : '';
}

async function switchView(name) {
  if (!views.includes(name)) return;
  currentView = name;
  document.querySelectorAll('.nav-item').forEach((button) => button.classList.toggle('active', button.dataset.view === name));
  for (const view of views) $(`#view-${view}`).hidden = view !== name;
  setStatus('');
  try {
    if (name === 'discover') await renderDiscover();
    else if (name === 'likes') await renderLikes();
    else if (name === 'matches') await renderMatches();
    else if (name === 'chats') await renderChats();
    else await renderMyProfile();
  } catch (error) {
    setStatus(errorMessage(error), 'error');
  }
}

function discoveryFiltersMarkup() {
  return `<form class="filter-panel" id="discovery-filters" hidden>
    <label>Age from<input name="minAge" type="number" min="18" max="99" value="${currentFilters.minAge}"></label>
    <label>Age to<input name="maxAge" type="number" min="18" max="99" value="${currentFilters.maxAge}"></label>
    <label>Gender<select name="gender"><option value="">Any gender</option>${['Woman','Man','Non-binary','Other'].map((x)=>`<option ${currentFilters.gender===x?'selected':''}>${escapeHtml(x)}</option>`).join('')}</select></label>
    <label>Profession<select name="profession"><option value="">Any profession</option>${['Student','Business owner','Working professional','IT / Software','Healthcare','Education','Government employee','Freelancer','Other'].map((x)=>`<option ${currentFilters.profession===x?'selected':''}>${escapeHtml(x)}</option>`).join('')}</select></label>
    <label>Education<select name="education"><option value="">Any education</option>${['High school','Diploma','Undergraduate','Postgraduate','Other'].map((x)=>`<option ${currentFilters.education===x?'selected':''}>${escapeHtml(x)}</option>`).join('')}</select></label>
    <label>Intention<select name="goal"><option value="">Any intention</option>${['Casual','Long-term','Intimacy, no commitment'].map((x)=>`<option ${currentFilters.goal===x?'selected':''}>${escapeHtml(x)}</option>`).join('')}</select></label>
    <label>Interest<select name="interest"><option value="">Any interest</option>${INTERESTS.map((x)=>`<option ${currentFilters.interest===x?'selected':''}>${escapeHtml(x)}</option>`).join('')}</select></label>
    <button class="primary-button" type="submit">Apply filters</button>
  </form>`;
}

async function fetchNextDiscovery(reset = false) {
  if (reset) { discovery = []; discoveryPage = 0; hasMoreDiscovery = true; }
  if (!hasMoreDiscovery) return;
  const professions = currentFilters.profession ? [currentFilters.profession] : [];
  const education = currentFilters.education ? [currentFilters.education] : [];
  const goals = currentFilters.goal ? [currentFilters.goal] : [];
  const interests = currentFilters.interest ? [currentFilters.interest] : [];
  const genders = currentFilters.gender ? [currentFilters.gender] : [];
  const page = await discoverProfiles({
    minAge: Number(currentFilters.minAge), maxAge: Number(currentFilters.maxAge),
    professions, education, goals, interests, genders
  }, discoveryPage);
  discovery.push(...page);
  discoveryPage += 1;
  hasMoreDiscovery = page.length === 20;
}

function renderDiscoveryCard(profile) {
  currentPhotoIndex = 0;
  const view = $('#view-discover');
  const photo = profile.photos?.[0];
  view.innerHTML = `<div class="view-heading"><div><p class="eyebrow">Your Nashik, your pace</p><h1>Discover</h1><p>See an initial, age, relationship intention and photos. Other profile details follow a mutual match.</p></div><button class="filter-button" id="toggle-filters" type="button">☷ Filters</button></div>
    ${discoveryFiltersMarkup()}
    <div class="profile-stage"><article class="profile-card" id="active-profile-card" data-public-id="${escapeHtml(profile.public_user_id)}">
      <div class="profile-photo-wrap" id="swipe-area">
        ${photo ? `<img class="profile-photo" id="active-photo" src="${photoUrl(photo)}" alt="Profile photo" loading="eager">` : '<div class="profile-photo" aria-label="No photo available"></div>'}
        ${photo ? '<button class="zoom-photo" id="zoom-photo" type="button" aria-label="Enlarge profile photo">⛶</button>' : ''}
        <div class="photo-overlay"></div>
        <div class="photo-topline">${(profile.photos || []).map((_, i) => `<span class="${i===0?'current':''}"></span>`).join('')}</div>
        ${photo ? `<span class="photo-counter" id="photo-counter">1/${profile.photos.length}</span>` : ''}
        ${profile.photos?.length > 1 ? '<button class="photo-arrow left" id="photo-prev" aria-label="Previous photo">‹</button><button class="photo-arrow right" id="photo-next" aria-label="Next photo">›</button>' : ''}
        <div class="card-bottom"><h2>${escapeHtml(profile.name_initial)} · ${Number(profile.age)}</h2><p>${escapeHtml(profile.relationship_goal)}</p></div>
      </div><div class="card-details"><p>Relationship intention<br><strong>${escapeHtml(profile.relationship_goal)}</strong><br>Other details follow a mutual match.</p><div class="card-report-actions"><button class="secondary-button" id="card-report-photo" type="button">Report photo</button><button class="secondary-button" id="card-report" type="button">Report profile</button></div></div>
    </article><div class="card-actions"><button class="round-action pass" id="pass-profile" type="button" aria-label="Pass">×</button><button class="round-action like" id="like-profile" type="button" aria-label="Like">♡</button></div>${canUndoPass ? '<button class="undo-pass-button" id="undo-pass" type="button">↶ Undo last pass</button>' : ''}</div>`;

  $('#pass-profile').addEventListener('click', () => actOnProfile('pass', profile));
  $('#like-profile').addEventListener('click', () => actOnProfile('like', profile));
  $('#undo-pass')?.addEventListener('click', undoPassAction);
  $('#card-report').addEventListener('click', () => openReport(profile.public_user_id, 'profile'));
  $('#card-report-photo').addEventListener('click', () => openReport(profile.public_user_id, 'photo', null, profile.photo_paths?.[currentPhotoIndex]));
  const photos = profile.photos || [];
  for (const [selector, offset] of [['#photo-prev', -1], ['#photo-next', 1]]) {
    const button = $(selector);
    if (!button) continue;
    button.addEventListener('click', () => {
      currentPhotoIndex = (currentPhotoIndex + offset + photos.length) % photos.length;
      $('#active-photo').src = photos[currentPhotoIndex];
      $('#active-photo').alt = `Profile photo ${currentPhotoIndex + 1}`;
      $('#photo-counter').textContent = `${currentPhotoIndex + 1}/${photos.length}`;
      document.querySelectorAll('.photo-topline span').forEach((item, index) => item.classList.toggle('current', index === currentPhotoIndex));
    });
  }
  const swipeArea = $('#swipe-area');
  $('#zoom-photo')?.addEventListener('click', (event) => {
    event.stopPropagation();
    $('#photo-viewer-image').src = $('#active-photo').src;
    $('#photo-viewer-image').alt = `Profile photo ${currentPhotoIndex + 1}`;
    $('#photo-viewer').showModal();
  });
  let startX = 0;
  swipeArea.addEventListener('pointerdown', (event) => { startX = event.clientX; });
  swipeArea.addEventListener('pointerup', (event) => {
    const distance = event.clientX - startX;
    if (Math.abs(distance) < 85) return;
    if (distance > 0) actOnProfile('like', profile); else actOnProfile('pass', profile);
  });
}

async function renderDiscover() {
  if (!discovery.length) await fetchNextDiscovery(true);
  if (discovery.length) renderDiscoveryCard(discovery[0]);
  else $('#view-discover').innerHTML = `<div class="view-heading"><div><p class="eyebrow">Your Nashik, your pace</p><h1>Discover</h1></div><button class="filter-button" id="toggle-filters" type="button">☷ Filters</button></div>${discoveryFiltersMarkup()}${noResults('You’re all caught up', 'No more profiles match these filters right now. Try widening your age range or checking back later.')}${canUndoPass ? '<button class="undo-pass-button" id="undo-pass" type="button">↶ Undo last pass</button>' : ''}`;
  $('#undo-pass')?.addEventListener('click', undoPassAction);
  const toggle = $('#toggle-filters');
  if (toggle) toggle.addEventListener('click', () => { $('#discovery-filters').hidden = !$('#discovery-filters').hidden; });
  const filterForm = $('#discovery-filters');
  if (filterForm) {
    filterForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      currentFilters = { minAge: Number(values.get('minAge') || 18), maxAge: Number(values.get('maxAge') || 99), profession: values.get('profession') || '', education: values.get('education') || '', goal: values.get('goal') || '', interest: values.get('interest') || '', gender: values.get('gender') || '' };
      try { await fetchNextDiscovery(true); await renderDiscover(); }
      catch (error) { setStatus(errorMessage(error), 'error'); }
    });
  }
}

async function actOnProfile(action, profile) {
  const buttons = document.querySelectorAll('#pass-profile,#like-profile');
  buttons.forEach((button) => { button.disabled = true; });
  try {
    if (action === 'like') {
      const result = await likeProfile(profile.public_user_id);
      if (result.matched) {
        const modal = $('#profile-modal');
        $('#profile-modal-content').innerHTML = `<div class="empty-state"><div class="empty-icon">✦</div><h2>It’s a match</h2><p>You both liked each other. Their full profile is now available in Matches.</p><button class="primary-button" id="open-match-list" type="button">See your matches</button></div>`;
        $('#open-match-list').addEventListener('click', () => { modal.close(); switchView('matches'); });
        modal.showModal();
      }
    } else {
      await passProfile(profile.public_user_id);
      canUndoPass = true;
    }
    discovery.shift();
    if (!discovery.length && hasMoreDiscovery) await fetchNextDiscovery();
    await renderDiscover(true);
  } catch (error) {
    setStatus(errorMessage(error), 'error');
    buttons.forEach((button) => { button.disabled = false; });
  }
}

async function undoPassAction(event) {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const profile = await undoLastPass();
    if (!profile) {
      canUndoPass = false;
      setStatus('There is no eligible recent pass to undo.', 'error');
      await renderDiscover();
      return;
    }
    discovery = discovery.filter((item) => item.public_user_id !== profile.public_user_id);
    discovery.unshift(profile);
    canUndoPass = false;
    setStatus('Your last pass was undone.', 'success');
    renderDiscoveryCard(profile);
  } catch (error) {
    setStatus(errorMessage(error), 'error');
    button.disabled = false;
  }
}

function miniCard(profile, actions = '') {
  const image = profile.photos?.[0] || '';
  const age = Number(profile.age) || 0;
  const heading = profile.first_name ? `${profile.first_name} · ${age}` : `${profile.name_initial || '?'} · ${age}`;
  return `<article class="mini-card" data-public-id="${escapeHtml(profile.public_user_id)}" tabindex="0" role="button" aria-label="View ${escapeHtml(heading)}">${image ? `<img src="${photoUrl(image)}" alt="Profile photo" loading="lazy">` : ''}<div class="mini-card-copy"><h3>${escapeHtml(heading)}</h3><p>${profile.relationship_goal ? escapeHtml(profile.relationship_goal) : 'Nashik'}</p></div>${actions}</article>`;
}

function bindCardOpen(container, profiles, needsMatchedDetail = false) {
  container.querySelectorAll('.mini-card').forEach((card) => {
    const open = async () => {
      const publicId = card.dataset.publicId;
      try {
        const details = needsMatchedDetail ? await profileDetails(publicId) : profiles.find((item) => item.public_user_id === publicId);
        if (details) await showProfileModal(details, needsMatchedDetail);
      } catch (error) { setStatus(errorMessage(error), 'error'); }
    };
    card.addEventListener('click', (event) => { if (event.target.closest('button')) return; open(); });
    card.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); } });
  });
}

async function renderLikes() {
  const view = $('#view-likes');
  view.innerHTML = `<div class="view-heading"><div><p class="eyebrow">All free, always</p><h1>Likes</h1><p>See people who liked you. Photos stay clear.</p></div></div><div class="likes-tabs"><button class="secondary-button selected" data-likes="incoming">Incoming</button><button class="secondary-button" data-likes="outgoing">Sent</button></div><div id="likes-grid" class="card-grid"></div>`;
  const grid = $('#likes-grid');
  async function load(incoming) {
    grid.innerHTML = '<p class="app-status">Loading likes…</p>';
    const profiles = await getLikes(incoming);
    grid.innerHTML = profiles.length ? profiles.map((profile) => {
      const actions = incoming ? `<div class="list-actions"><button class="small-action" data-like="${escapeHtml(profile.public_user_id)}" aria-label="Like back">♡</button><button class="small-action" data-report="${escapeHtml(profile.public_user_id)}" aria-label="Report profile">!</button></div>` : '';
      return miniCard(profile, actions);
    }).join('') : noResults(incoming ? 'No incoming likes yet' : 'No likes sent yet', incoming ? 'When someone likes your profile, they will appear here.' : 'Profiles you like will show up here.');
    bindCardOpen(grid, profiles, false);
    grid.querySelectorAll('[data-like]').forEach((button) => button.addEventListener('click', async (event) => {
      event.stopPropagation();
      try { const result = await likeProfile(button.dataset.like); if (result.matched) { await switchView('matches'); } else await load(true); }
      catch (error) { setStatus(errorMessage(error), 'error'); }
    }));
    grid.querySelectorAll('[data-report]').forEach((button) => button.addEventListener('click', (event) => { event.stopPropagation(); openReport(button.dataset.report, 'profile'); }));
  }
  view.querySelectorAll('[data-likes]').forEach((button) => button.addEventListener('click', async () => {
    view.querySelectorAll('[data-likes]').forEach((other) => other.classList.toggle('selected', other === button));
    try { await load(button.dataset.likes === 'incoming'); } catch (error) { setStatus(errorMessage(error), 'error'); }
  }));
  await load(true);
}

async function renderMatches() {
  const view = $('#view-matches');
  const matches = await getMatches();
  view.innerHTML = `<div class="view-heading"><div><p class="eyebrow">A mutual yes</p><h1>Matches</h1><p>Relationship intentions are visible after matching.</p></div></div>${matches.length ? `<div class="card-grid">${matches.map((profile) => miniCard(profile, `<div class="list-actions"><button class="small-action" data-chat="${escapeHtml(profile.match_id)}" aria-label="Open chat">↗</button></div>`)).join('')}</div>` : noResults('Your next match is out there', 'When two people like each other, you’ll find the match here.', '♡')}`;
  bindCardOpen(view, matches, true);
  view.querySelectorAll('[data-chat]').forEach((button) => button.addEventListener('click', (event) => {
    event.stopPropagation(); const match = matches.find((item) => item.match_id === button.dataset.chat); if (match) openChat(match);
  }));
}

async function renderChats() {
  const view = $('#view-chats');
  const matches = await getMatches();
  if (!matches.length) { view.innerHTML = `<div class="view-heading"><div><p class="eyebrow">Conversations</p><h1>Chats</h1></div></div>${noResults('Your chats start with a match', 'Message only people you have mutually matched with.')}`; return; }
  const messages = await recentMessages(matches.map((match) => match.match_id));
  const lastByMatch = new Map();
  const unreadByMatch = new Map();
  for (const message of messages) {
    if (!lastByMatch.has(message.public_match_id)) lastByMatch.set(message.public_match_id, message);
    if (message.sender_public_user_id !== me.public_user_id && !message.read_at) unreadByMatch.set(message.public_match_id, (unreadByMatch.get(message.public_match_id) || 0) + 1);
  }
  view.innerHTML = `<div class="view-heading"><div><p class="eyebrow">Conversations</p><h1>Chats</h1><p>Private conversations with your matches.</p></div></div><div class="chat-list">${matches.map((match) => {
    const last = lastByMatch.get(match.match_id);
    const img = match.photos?.[0] || '';
    return `<button type="button" class="chat-row" data-chat="${escapeHtml(match.match_id)}">${img ? `<img class="avatar" src="${photoUrl(img)}" alt="">` : '<span class="avatar"></span>'}<span class="chat-row-copy"><strong>${escapeHtml(match.first_name)}</strong><p>${last ? escapeHtml(last.message_text) : 'Say hello and start a conversation.'}</p></span>${unreadByMatch.get(match.match_id) ? `<span class="unread-count">${unreadByMatch.get(match.match_id)}</span>` : ''}</button>`;
  }).join('')}</div>`;
  view.querySelectorAll('[data-chat]').forEach((button) => button.addEventListener('click', () => { const match = matches.find((item) => item.match_id === button.dataset.chat); if (match) openChat(match); }));
}

function messageBubble(message) {
  const mine = message.sender_public_user_id === me.public_user_id;
  const time = new Date(message.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const bubble = document.createElement('div');
  bubble.className = `message-bubble${mine ? ' mine' : ''}`;
  bubble.dataset.messageId = message.id;
  bubble.dataset.readAt = message.read_at || '';
  const text = document.createElement('span'); text.textContent = message.message_text;
  const stamp = document.createElement('time'); stamp.dateTime = message.created_at; stamp.textContent = time;
  bubble.append(text, stamp);
  if (mine && message.read_at) { const state = document.createElement('small'); state.className = 'read-state'; state.textContent = 'Seen'; bubble.append(state); }
  if (!mine && activeMatch?.public_user_id) {
    const report = document.createElement('button');
    report.type = 'button'; report.className = 'message-report'; report.textContent = 'Report message';
    report.addEventListener('click', (event) => { event.stopPropagation(); openReport(activeMatch.public_user_id, 'message', message.id); });
    bubble.append(report);
  }
  return bubble;
}

function renderChatMessage(list, message, { prepend = false, scroll = true } = {}) {
  const existing = list.querySelector(`[data-message-id="${CSS.escape(message.id)}"]`);
  const bubble = messageBubble(message);
  if (existing) {
    if ((existing.dataset.readAt || '') !== (message.read_at || '')) existing.replaceWith(bubble);
    return false;
  }
  $('.chat-empty', list)?.remove();
  if (prepend) list.prepend(bubble); else list.append(bubble);
  if (scroll && !prepend) list.scrollTop = list.scrollHeight;
  return true;
}

async function openChat(match) {
  activeMatch = match;
  if (conversationCleanup) conversationCleanup();
  const dialog = $('#chat-modal');
  const content = $('#chat-modal-content');
  content.innerHTML = `<div class="chat-window"><header class="chat-title"><h2>${escapeHtml(match.first_name)}</h2><p>${escapeHtml(match.relationship_goal)} · visible after matching</p><div class="settings-actions"><button class="secondary-button" id="report-conversation" type="button">Report conversation</button><button class="danger-button" id="block-conversation" type="button">Block</button><button class="danger-button" id="unmatch-conversation" type="button">Unmatch</button></div></header><button class="secondary-button" id="load-older" type="button">Load older messages</button><div class="message-list" id="message-list" aria-live="polite"></div><form class="message-compose" id="message-form"><textarea id="message-text" rows="2" maxlength="2000" placeholder="Write a message…" required></textarea><button type="submit">Send</button></form><p class="form-feedback" id="chat-feedback"></p></div>`;
  dialog.showModal();
  const list = $('#message-list');
  let offset = 0;
  async function appendPage(prepend = false) {
    const data = await loadMessages(match.match_id, offset);
    offset += data.length;
    if (!data.length && !prepend) list.innerHTML = '<p class="chat-empty">Say hello and start the conversation.</p>';
    if (prepend) {
      const previousHeight = list.scrollHeight;
      data.forEach((message) => renderChatMessage(list, message, { prepend: true, scroll: false }));
      list.scrollTop += list.scrollHeight - previousHeight;
    } else {
      data.forEach((message) => renderChatMessage(list, message, { scroll: false }));
      list.scrollTop = list.scrollHeight;
    }
    // Reading history must not make the conversation appear unavailable if a
    // read receipt is temporarily rejected; message loading is still successful.
    try { await markRead(match.match_id); } catch (error) {
      console.warn('Chat read receipt update failed', error?.code || error?.message || 'unknown error');
    }
  }
  try { await appendPage(); } catch (error) { $('#chat-feedback').textContent = errorMessage(error); }
  $('#load-older').addEventListener('click', async () => { try { await appendPage(true); } catch (error) { $('#chat-feedback').textContent = errorMessage(error); } });
  $('#report-conversation').addEventListener('click', () => openReport(match.public_user_id, 'harassment'));
  $('#block-conversation').addEventListener('click', async () => {
    try { await blockUser(match.public_user_id); dialog.close(); await renderChats(); setStatus('This member is blocked from discovery and messaging.', 'success'); }
    catch (error) { $('#chat-feedback').textContent = errorMessage(error); }
  });
  $('#unmatch-conversation').addEventListener('click', async () => {
    try { await unmatch(match.match_id); dialog.close(); await renderChats(); setStatus('The match and conversation are now closed.', 'success'); }
    catch (error) { $('#chat-feedback').textContent = errorMessage(error); }
  });
  $('#message-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const textarea = $('#message-text'); const button = event.currentTarget.querySelector('button');
    const value = textarea.value.trim(); if (!value) return;
    button.disabled = true; $('#chat-feedback').textContent = '';
    try {
      const messageId = await sendMessage(match.match_id, value);
      let sent = {
        id: messageId, public_match_id: match.match_id,
        sender_public_user_id: me.public_user_id, message_text: value,
        created_at: new Date().toISOString(), read_at: null
      };
      try { sent = await loadMessage(messageId); } catch { /* The successful RPC response is enough to show the sent message. */ }
      renderChatMessage(list, sent);
      textarea.value = '';
    }
    catch (error) { $('#chat-feedback').textContent = errorMessage(error); }
    finally { button.disabled = false; textarea.focus(); }
  });
  conversationCleanup = subscribeToMessages(match.match_id, async (event) => {
    if (event.eventType === 'INSERT') {
      renderChatMessage(list, event.new);
      if (event.new.sender_public_user_id !== me.public_user_id) await markRead(match.match_id);
    } else if (event.eventType === 'UPDATE') {
      renderChatMessage(list, event.new, { scroll: false });
    }
  });
  let polling = false;
  const pollTimer = window.setInterval(async () => {
    if (polling || !dialog.open) return;
    polling = true;
    try {
      const latest = await loadMessages(match.match_id, 0, 40);
      let hasIncoming = false;
      let hasNewMessage = false;
      for (const message of latest) {
        const isNew = renderChatMessage(list, message, { scroll: false });
        if (isNew) {
          hasNewMessage = true;
          if (message.sender_public_user_id !== me.public_user_id) hasIncoming = true;
        }
      }
      if (hasNewMessage) list.scrollTop = list.scrollHeight;
      if (hasIncoming) {
        try { await markRead(match.match_id); } catch (error) {
          console.warn('Chat read receipt update failed', error?.code || error?.message || 'unknown error');
        }
      }
    } catch (error) {
      $('#chat-feedback').textContent = errorMessage(error);
    } finally {
      polling = false;
    }
  }, 4000);
  dialog.addEventListener('close', () => {
    window.clearInterval(pollTimer);
    if (conversationCleanup) conversationCleanup();
    conversationCleanup = null;
    activeMatch = null;
  }, { once: true });
}

async function showProfileModal(profile, matched) {
  const dialog = $('#profile-modal');
  const photos = profile.photos || [];
  $('#profile-modal-content').innerHTML = `<div class="matched-profile"><p class="eyebrow">${matched ? 'A mutual connection' : 'Your NashDate profile'}</p><h1>${escapeHtml(profile.first_name)} · ${Number(profile.age)}</h1>${matched && profile.relationship_goal ? `<p class="intention-callout">Relationship intention: <strong>${escapeHtml(profile.relationship_goal)}</strong></p>` : ''}<div class="app-photo-strip">${photos.map((url) => `<img src="${photoUrl(url)}" alt="Profile photo">`).join('')}</div>${matched ? `<div class="profile-info-list"><div class="profile-info-item"><span>Profession</span><strong>${escapeHtml(profile.profession)}</strong></div><div class="profile-info-item"><span>Education</span><strong>${escapeHtml(profile.education)}</strong></div></div><p class="profile-bio">${escapeHtml(profile.bio || '')}</p><div class="interest-tags">${(profile.interests || []).map((interest) => `<span class="interest-tag">${escapeHtml(interest)}</span>`).join('')}</div>` : ''}${matched ? `<div class="settings-actions"><button class="primary-button" id="modal-chat" type="button">Message</button><button class="danger-button" id="modal-unmatch" type="button">Unmatch</button><button class="danger-button" id="modal-block" type="button">Block</button><button class="secondary-button" id="modal-report" type="button">Report</button></div>` : ''}</div>`;
  dialog.showModal();
  if (matched) {
    const match = (await getMatches({ includePhotos: false })).find((item) => item.public_user_id === profile.public_user_id);
    $('#modal-chat')?.addEventListener('click', () => { dialog.close(); if (match) openChat(match); });
    $('#modal-unmatch')?.addEventListener('click', async () => { if (!match) return; try { await unmatch(match.match_id); dialog.close(); await renderMatches(); setStatus('The match and conversation are now closed.', 'success'); } catch (error) { setStatus(errorMessage(error), 'error'); } });
    $('#modal-block')?.addEventListener('click', async () => { try { await blockUser(profile.public_user_id); dialog.close(); await renderMatches(); setStatus('This member is blocked from discovery and messaging.', 'success'); } catch (error) { setStatus(errorMessage(error), 'error'); } });
    $('#modal-report')?.addEventListener('click', () => openReport(profile.public_user_id, 'profile'));
  }
}

async function renderMyProfile() {
  const view = $('#view-profile');
  const photos = await authorizedPhotos(me.photo_paths || []);
  view.innerHTML = `<div class="view-heading"><div><p class="eyebrow">Your account</p><h1>Profile</h1><p>${escapeHtml(me.public_user_id)} · ${me.account_status === 'active' ? 'Active' : 'Incomplete'}</p></div></div><div class="profile-settings"><div class="settings-summary">${photos[0] ? `<img src="${photoUrl(photos[0])}" alt="Your primary profile photo">` : '<span class="avatar"></span>'}<div><h2>${escapeHtml(me.first_name)}</h2><p>${escapeHtml(me.profession)} · ${escapeHtml(me.relationship_goal)}</p><p>Your full details are shared only after a mutual match.</p></div></div><div class="settings-actions"><a class="secondary-button" href="/onboarding.html?edit=1">Edit profile</a><button class="secondary-button" id="pause-profile" type="button">${me.is_paused ? 'Resume discovery' : 'Pause discovery'}</button><button class="secondary-button" id="manage-photos" type="button">Manage photos</button><button class="danger-button" id="sign-out-profile" type="button">Sign out</button></div><div class="settings-actions"><a class="secondary-button" href="/privacy.html">Privacy policy</a><a class="secondary-button" href="/terms.html">Terms</a><button class="danger-button" id="delete-account" type="button">Delete account</button></div><div class="form-feedback" id="profile-feedback"></div></div>`;
  $('#pause-profile').addEventListener('click', async () => {
    const next = !me.is_paused;
    try { const { error } = await supabase.rpc('set_profile_paused', { p_paused: next }); if (error) throw error; me.is_paused = next; await renderMyProfile(); }
    catch (error) { $('#profile-feedback').textContent = errorMessage(error); }
  });
  $('#sign-out-profile').addEventListener('click', () => signOut());
  $('#manage-photos').addEventListener('click', () => showPhotoManager());
  $('#delete-account').addEventListener('click', () => {
    $('#delete-account-confirm').value = '';
    $('#delete-account-feedback').textContent = '';
    $('#delete-account-modal').showModal();
  });
}

async function showPhotoManager() {
  const dialog = $('#profile-modal');
  const photos = await authorizedPhotos(me.photo_paths || []);
  const paths = me.photo_paths || [];
  $('#profile-modal-content').innerHTML = `<h2 class="modal-heading">Manage photos</h2><p class="modal-copy">Your primary photo is mandatory. Up to three photos are allowed.</p><div class="photo-manager">${photos.map((url, index) => `<div class="managed-photo">${`<img src="${photoUrl(url)}" alt="Photo ${index + 1}">`}<span>${index === 0 ? 'Primary' : `Photo ${index + 1}`}</span><div class="managed-photo-actions"><button type="button" class="secondary-button" data-primary="${index}">Make primary</button><button type="button" class="secondary-button" data-move="${index}" data-direction="-1" ${index === 0 ? 'disabled' : ''}>Move up</button><button type="button" class="secondary-button" data-move="${index}" data-direction="1" ${index === paths.length - 1 ? 'disabled' : ''}>Move down</button><button type="button" class="danger-button" data-remove="${index}">Remove</button></div></div>`).join('')}</div>${paths.length < 3 ? '<label class="upload-box" for="add-photos"><span class="upload-icon">＋</span><span><strong>Add photos</strong><small>JPEG, PNG or WebP. Up to 10 MB each.</small></span><input id="add-photos" type="file" accept="image/jpeg,image/png,image/webp" multiple></label>' : '<p class="form-feedback">You have reached the three-photo limit.</p>'}<p id="photo-manager-feedback" class="form-feedback"></p>`;
  dialog.showModal();
  dialog.querySelectorAll('[data-primary]').forEach((button) => button.addEventListener('click', async () => {
    try { dialog.close(); await setPrimaryPhoto(paths[Number(button.dataset.primary)]); me = await getMyProfile(); await showPhotoManager(); }
    catch (error) { $('#photo-manager-feedback').textContent = errorMessage(error); }
  }));
  dialog.querySelectorAll('[data-move]').forEach((button) => button.addEventListener('click', async () => {
    const index = Number(button.dataset.move);
    const nextIndex = index + Number(button.dataset.direction);
    if (nextIndex < 0 || nextIndex >= paths.length) return;
    const nextPaths = [...paths];
    [nextPaths[index], nextPaths[nextIndex]] = [nextPaths[nextIndex], nextPaths[index]];
    try { dialog.close(); await reorderPhotos(nextPaths); me = await getMyProfile(); await showPhotoManager(); }
    catch (error) { setStatus(errorMessage(error), 'error'); }
  }));
  dialog.querySelectorAll('[data-remove]').forEach((button) => button.addEventListener('click', async () => {
    try { dialog.close(); await removePhoto(paths[Number(button.dataset.remove)]); me = await getMyProfile(); await showPhotoManager(); }
    catch (error) { $('#photo-manager-feedback').textContent = errorMessage(error); }
  }));
  const add = $('#add-photos');
  add?.addEventListener('change', async () => {
    const files = Array.from(add.files || []);
    if (files.length + paths.length > 3) { $('#photo-manager-feedback').textContent = 'You can have up to three photos.'; return; }
    try { dialog.close(); await uploadPhotos(files); me = await getMyProfile(); await showPhotoManager(); }
    catch (error) { $('#photo-manager-feedback').textContent = errorMessage(error); }
  });
}

function openReport(publicUserId, type, messageId = null, photoPath = null) {
  $('#report-target').value = publicUserId;
  $('#report-type').value = type;
  $('#report-form').dataset.messageId = messageId || '';
  $('#report-form').dataset.photoPath = photoPath || '';
  $('#report-feedback').textContent = '';
  $('#report-modal').showModal();
}

$('#report-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button[type="submit"]'); button.disabled = true;
  try {
    await submitReport({
      publicUserId: $('#report-target').value,
      type: $('#report-type').value,
      reason: $('#report-reason').value,
      description: $('#report-description').value,
      photoPath: event.currentTarget.dataset.photoPath || null,
      messageId: event.currentTarget.dataset.messageId || null
    });
    $('#report-feedback').textContent = 'Report sent to the safety review queue.';
    $('#report-feedback').className = 'form-feedback success';
    setTimeout(() => $('#report-modal').close(), 900);
  } catch (error) { $('#report-feedback').textContent = errorMessage(error); $('#report-feedback').className = 'form-feedback error'; }
  finally { button.disabled = false; }
});

$('#delete-account-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const feedback = $('#delete-account-feedback');
  const button = event.currentTarget.querySelector('[type="submit"]');
  if ($('#delete-account-confirm').value !== 'DELETE') {
    feedback.textContent = 'Type DELETE exactly to confirm account removal.';
    feedback.className = 'form-feedback error';
    return;
  }
  button.disabled = true;
  feedback.textContent = 'Removing your profile and private photos…';
  try {
    const { error } = await supabase.functions.invoke('delete-account');
    if (error) throw error;
    if (conversationCleanup) conversationCleanup();
    await supabase.auth.signOut();
    window.location.assign('/?account=deleted');
  } catch (error) {
    feedback.textContent = error.message || 'Account deletion could not be completed. Please retry.';
    feedback.className = 'form-feedback error';
    button.disabled = false;
  }
});

async function signOut() {
  if (conversationCleanup) conversationCleanup();
  await supabase.auth.signOut();
  window.location.assign('/');
}

document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => $(`#${button.dataset.close}`).close()));
document.querySelectorAll('.nav-item').forEach((button) => button.addEventListener('click', () => switchView(button.dataset.view)));
$('#sign-out').addEventListener('click', signOut);

async function boot() {
  try {
    const session = await currentGoogleSession();
    if (!session) { window.location.replace('/'); return; }
    me = await getMyProfile();
    if (!me || me.account_status !== 'active') { window.location.replace('/onboarding.html'); return; }
    appStatus.textContent = '';
    await switchView('discover');
  } catch (error) { setStatus(errorMessage(error), 'error'); }
}
boot();
