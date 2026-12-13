import { currentGoogleSession } from '../auth/session.js';
import { getMyProfile, saveProfile } from '../services/profile-service.js';
import { uploadPhotos, authorizedPhotos } from '../services/photo-service.js';

const form = document.querySelector('#onboarding-form');
const feedback = document.querySelector('#onboarding-feedback');
const photoInput = document.querySelector('#profile-photos');
const photoPreviews = document.querySelector('#photo-previews');
let existingProfile = null;
let previewUrls = [];

function report(message, kind = '') {
  feedback.textContent = message;
  feedback.className = `form-feedback ${kind}`.trim();
}

function fillProfile(profile) {
  for (const name of ['first_name', 'date_of_birth', 'gender', 'profession', 'education', 'bio']) {
    const input = form.elements.namedItem(name);
    if (input && profile[name] != null) input.value = profile[name];
  }
  for (const box of form.querySelectorAll('input[name="gender_preferences"]')) box.checked = profile.gender_preferences?.includes(box.value) ?? false;
  for (const radio of form.querySelectorAll('input[name="relationship_goal"]')) radio.checked = radio.value === profile.relationship_goal;
  for (const box of form.querySelectorAll('input[name="interests"]')) box.checked = profile.interests?.includes(box.value) ?? false;
}

function showSelectedPhotos(files) {
  for (const url of previewUrls) URL.revokeObjectURL(url);
  previewUrls = [];
  photoPreviews.replaceChildren();
  const chosen = Array.from(files || []);
  if (chosen.length > 3) {
    report('Choose no more than three photos.');
    photoInput.value = '';
    return;
  }
  for (const file of chosen) {
    const img = document.createElement('img');
    img.className = 'photo-preview';
    img.alt = 'Selected profile photo preview';
    const url = URL.createObjectURL(file);
    previewUrls.push(url);
    img.src = url;
    photoPreviews.append(img);
  }
}

photoInput.addEventListener('change', () => showSelectedPhotos(photoInput.files));

for (const box of form.querySelectorAll('input[name="interests"]')) {
  box.addEventListener('change', () => {
    if (form.querySelectorAll('input[name="interests"]:checked').length > 10) {
      box.checked = false;
      report('Choose up to ten interests.');
    }
  });
}

async function initialize() {
  try {
    const session = await currentGoogleSession();
    if (!session) {
      window.location.replace('/');
      return;
    }
    existingProfile = await getMyProfile();
    if (existingProfile?.account_status === 'active' && new URLSearchParams(location.search).get('edit') !== '1') {
      window.location.replace('/app.html');
      return;
    }
    if (existingProfile) fillProfile(existingProfile);
    const photos = await authorizedPhotos(existingProfile?.photo_paths || []);
    photoInput.required = photos.length === 0;
    photos.forEach((url, index) => {
      const img = document.createElement('img');
      img.className = 'photo-preview';
      img.alt = `Saved profile photo ${index + 1}`;
      img.src = url;
      photoPreviews.append(img);
    });
    photoInput.addEventListener('change', () => {
      const room = 3 - photos.length;
      if (photoInput.files.length > room) {
        photoInput.value = '';
        showSelectedPhotos([]);
        report(`You have ${photos.length} saved photo(s). You can add ${room} more.`);
      }
    });
    if (existingProfile) report('You can update your profile details here. At least one approved photo is needed before discovery.', 'success');
  } catch (error) {
    report(error instanceof Error ? error.message : 'Could not load your profile. Please try again.', 'error');
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  const files = Array.from(photoInput.files || []);
  const existingPhotoCount = existingProfile?.photo_paths?.length || 0;
  if (!existingPhotoCount && !files.length) {
    report('Add at least one profile photo before continuing.', 'error');
    return;
  }
  if (files.length + existingPhotoCount > 3) {
    report('You can have up to three photos. Remove an existing one before adding more.', 'error');
    return;
  }
  const values = new FormData(form);
  const profile = {
    first_name: values.get('first_name')?.trim(),
    date_of_birth: values.get('date_of_birth'),
    gender: values.get('gender'),
    gender_preferences: values.getAll('gender_preferences'),
    profession: values.get('profession'),
    education: values.get('education'),
    relationship_goal: values.get('relationship_goal'),
    bio: values.get('bio')?.trim() || '',
    interests: values.getAll('interests')
  };
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    report('Saving your profile…');
    await saveProfile({
      profile,
      ageConfirmed: form.elements.namedItem('age_confirmed').checked,
      residencyConfirmed: form.elements.namedItem('residency_confirmed').checked,
      termsAccepted: form.elements.namedItem('terms_accepted').checked,
      privacyAccepted: form.elements.namedItem('privacy_accepted').checked
    });
    if (files.length) {
      await uploadPhotos(files, (done, total) => report(`Uploading and preparing photo ${done} of ${total}…`));
    }
    const updated = await getMyProfile();
    if (updated?.account_status !== 'active') {
      throw new Error('Your profile details were saved. Add an approved primary photo before entering discovery.');
    }
    report('Your NashDate profile is ready.', 'success');
    window.location.assign('/app.html');
  } catch (error) {
    report(error instanceof Error ? error.message : 'Could not save your profile. Please try again.', 'error');
    submit.disabled = false;
  }
});

initialize();
