const SocialLogin =
  window.Capacitor?.Plugins?.SocialLogin ||
  window.Capacitor?.Plugins?.CapacitorSocialLogin || {
    initialize: async () => {},
    login: async () => {
      throw new Error("Google SocialLogin native plugin not ready. Please reopen the app or check Google Play Services.");
    },
    logout: async () => {}
  };
import { initializeApp } from "firebase/app";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, GoogleAuthProvider, signInWithCredential, signInWithPopup, onAuthStateChanged, signOut, getRedirectResult } from "firebase/auth";
import { getFirestore, doc, setDoc, getDoc, collection, addDoc, getDocs, query, where, orderBy, limit, serverTimestamp, updateDoc, deleteDoc, onSnapshot } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyDL3otcaTjCGQ0JQAieCHIpXHkf6fNggBU",
  authDomain: "quickgram-28049.firebaseapp.com",
  projectId: "quickgram-28049",
  storageBucket: "quickgram-28049.firebasestorage.app",
  messagingSenderId: "1093661213076",
  appId: "1:1093661213076:web:9b791ebd8134f116e24f81",
  measurementId: "G-2530N7MDBD"
};

const WEB_CLIENT_ID = "1093661213076-tamc8b00krg3eq1esrn2kavn1673iqmo.apps.googleusercontent.com";
const configured = !Object.values(firebaseConfig).some(v => String(v).includes("PASTE_"));

let app, auth, db, user = null, signup = false, commentPost = null;
let selectedImageData = '', selectedAvatarData = '', selectedStoryData = '';
let activeChatId = null, chatUnsub = null;
let activeStories = [], currentStoryIdx = 0, storyTimer = null;
let viewedUserId = null, viewedUserName = '', blockedSet = new Set(), savedSet = new Set();

if (configured) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);

  try { getRedirectResult(auth).then(function(res){}).catch(function(){}); } catch(e){}
  onAuthStateChanged(auth, async u => {
    user = u;
    if (u) {
      await ensureUser();
      await Promise.all([loadBlockedSet(), loadSavedSet()]);
      await loadProfile();
      go('feed');
      loadRequests();
      startIncomingCallListener();
      startLiveStreamsBannerListener();
      requestAllAppPermissions();
    } else {
      if (chatUnsub) { chatUnsub(); chatUnsub = null; }
      if (window._callListenerUnsub) { window._callListenerUnsub(); window._callListenerUnsub = null; }
      document.body.classList.remove('in-chat');
      document.getElementById('nav')?.classList.add('hidden');
      document.getElementById('mainHeader')?.classList.add('hidden');
      document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === 'auth'));
    }
  });
} else {
  document.getElementById('authMsg').textContent = "Setup needed: add your Firebase Web App config in app.js before using real accounts.";
}

const $ = id => document.getElementById(id);

window.openCreateAccountModal = function() {
  const m = document.getElementById('createAccountModal');
  if (m) {
    m.classList.remove('hidden');
    m.style.setProperty('display', 'flex', 'important');
  }
  const msg = document.getElementById('modalAuthMsg');
  if (msg) msg.textContent = '';
};

window.closeCreateAccountModal = function() {
  const m = document.getElementById('createAccountModal');
  if (m) {
    m.classList.add('hidden');
    m.style.setProperty('display', 'none', 'important');
  }
};

function bindAuthButtonsDirect() {
  const toggleBtn = document.getElementById('authToggle');
  if (toggleBtn && !toggleBtn.dataset.boundModal) {
    toggleBtn.dataset.boundModal = '1';
    toggleBtn.addEventListener('click', function(ev) {
      ev.preventDefault();
      window.openCreateAccountModal();
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bindAuthButtonsDirect);
} else {
  bindAuthButtonsDirect();
}
setTimeout(bindAuthButtonsDirect, 300);

window.$ = $;

function syncBottomNavVisibility(screenId) {
  const nav = $('nav');
  const isChat = screenId === 'chat';
  document.body.classList.toggle('in-chat', isChat);
  if (!nav) return;
  if (!user || isChat || screenId === 'auth') {
    nav.classList.add('hidden');
  } else {
    nav.classList.remove('hidden');
  }
}

if (window.visualViewport) {
  const onViewportChange = () => {
    if (!document.body.classList.contains('in-chat')) {
      const appEl = $('appRoot');
      if (appEl) { appEl.style.height = ''; appEl.style.transform = ''; }
      return;
    }
    const vv = window.visualViewport;
    const appEl = $('appRoot');
    if (appEl) {
      appEl.style.height = `${vv.height}px`;
      appEl.style.transform = `translateY(${Math.max(0, vv.offsetTop)}px)`;
    }
    const box = $('messages');
    if (box) box.scrollTop = box.scrollHeight;
  };
  window.visualViewport.addEventListener('resize', onViewportChange);
  window.visualViewport.addEventListener('scroll', onViewportChange);
}


window.openCreateAccountModal = () => {
  const m = document.getElementById('createAccountModal');
  if (m) {
    m.classList.remove('hidden');
    m.style.display = 'flex';
  }
  const msg = document.getElementById('modalAuthMsg');
  if (msg) msg.textContent = '';
};

window.closeCreateAccountModal = () => {
  const m = document.getElementById('createAccountModal');
  if (m) {
    m.classList.add('hidden');
    m.style.display = 'none';
  }
};

window.submitCreateAccountModal = async () => {
  const msgEl = document.getElementById('modalAuthMsg');
  if (!configured) {
    if (msgEl) msgEl.textContent = 'Firebase is not configured yet.';
    return;
  }
  const name = (document.getElementById('modalDisplayName')?.value || '').trim();
  const uname = (document.getElementById('modalUsernameInput')?.value || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
  const emailVal = (document.getElementById('modalEmail')?.value || '').trim();
  const passVal = document.getElementById('modalPassword')?.value || '';

  if (name.length < 2) {
    if (msgEl) msgEl.textContent = 'Enter a valid full name.';
    return;
  }
  if (uname.length < 3) {
    if (msgEl) msgEl.textContent = 'Username must be at least 3 characters (letters, numbers, underscores).';
    return;
  }
  if (!emailVal.includes('@')) {
    if (msgEl) msgEl.textContent = 'Enter a valid email address.';
    return;
  }
  if (passVal.length < 8) {
    if (msgEl) msgEl.textContent = 'Use a password with at least 8 characters.';
    return;
  }

  try {
    if (msgEl) msgEl.textContent = 'Creating account...';
    const cred = await createUserWithEmailAndPassword(auth, emailVal, passVal);
    try {
      const unameSnap = await getDocs(query(collection(db, 'users'), where('username', '==', uname), limit(1)));
      if (!unameSnap.empty && unameSnap.docs[0].id !== cred.user.uid) {
        if (msgEl) msgEl.textContent = 'Username @' + uname + ' is already taken. Choose another.';
        return;
      }
    } catch (_) {}
    await setDoc(doc(db, 'users', cred.user.uid), {
      displayName: name,
      username: uname,
      email: emailVal,
      bio: '',
      website: '',
      isPrivate: true,
      createdAt: serverTimestamp()
    });
    window.closeCreateAccountModal();
  } catch (e) {
    if (msgEl) msgEl.textContent = e.message || 'Could not create account.';
  }
};

window.toggleAuth = () => {
  signup = !signup;
  if ($('authSubtitle')) {
    $('authSubtitle').textContent = signup
      ? 'Create an account to see photos and stories from your friends.'
      : 'Log in to see photos and stories from your friends.';
  }
  $('nameField')?.classList.toggle('hidden', !signup);
  if ($('email')) {
    $('email').placeholder = signup ? 'Email address' : 'Email address or Username';
  }
  if ($('password')) {
    $('password').placeholder = signup ? 'Password (min 8 chars)' : 'Password';
  }
  if ($('authSubmitBtn')) {
    $('authSubmitBtn').textContent = signup ? 'Create an account' : 'Log in';
  }
  if ($('authToggle')) {
    $('authToggle').textContent = signup
      ? 'Already have an account? Log in.'
      : "Don't have an account? Create an account.";
  }
  if ($('authMsg')) $('authMsg').textContent = '';
};

window.authAction = async () => {
  const msgEl = $('authMsg');
  if (!configured) { if (msgEl) msgEl.textContent = 'Firebase is not configured yet.'; return; }
  let identifier = ($('email')?.value || '').trim();
  let password = $('password')?.value || '';
  if (!identifier) { if (msgEl) msgEl.textContent = 'Please enter your email address or username.'; return; }
  if (password.length < 8) { if (msgEl) msgEl.textContent = 'Use a password with at least 8 characters.'; return; }
  if (msgEl) msgEl.textContent = 'Logging in...';
  try {
    if (signup) {
      let name = $('displayName').value.trim();
      let uname = $('usernameInput').value.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
      if (name.length < 2) throw Error('Enter a valid full name.');
      if (uname.length < 3) throw Error('Username must be at least 3 characters (letters, numbers, underscores).');

      const unameSnap = await getDocs(query(collection(db, 'users'), where('username', '==', uname), limit(1)));
      if (!unameSnap.empty) throw Error('Username @' + uname + ' is already taken. Choose another.');

      let loginEmail = identifier;
      if (!loginEmail.includes('@')) throw Error('Enter a valid email address for registration.');

      let cred = await createUserWithEmailAndPassword(auth, loginEmail, password);
      await setDoc(doc(db, 'users', cred.user.uid), {
        displayName: name,
        username: uname,
        email: loginEmail,
        bio: '',
        website: '',
        isPrivate: true,
        createdAt: serverTimestamp()
      });
    } else {
      let loginEmail = identifier;
      if (!loginEmail.includes('@')) {
        const cleanUname = loginEmail.replace(/^@+/, '').toLowerCase();
        try {
          const qSnap = await getDocs(query(collection(db, 'users'), where('username', '==', cleanUname), limit(1)));
          if (qSnap.empty) throw Error('Username not found. Try logging in with your email address.');
          loginEmail = qSnap.docs[0].data().email;
          if (!loginEmail) throw Error('Please login using your registered email address.');
        } catch (lookupErr) {
          if (String(lookupErr?.code || lookupErr?.message || '').includes('permission')) {
            throw Error('Username lookup blocked by Firestore rules. Please enter your registered Email address to log in.');
          }
          throw lookupErr;
        }
      }
      await signInWithEmailAndPassword(auth, loginEmail, password);
    }
    $('authMsg').textContent = '';
  } catch (e) { $('authMsg').textContent = e.message; }
};

async function ensureUser() {
  let r = doc(db, 'users', user.uid), s = await getDoc(r);
  if (!s.exists()) {
    const fallbackName = user.displayName || (user.email ? user.email.split('@')[0] : 'Member');
    let baseUname = (user.email ? user.email.split('@')[0] : 'user').toLowerCase().replace(/[^a-z0-9_]/g, '') + Math.floor(Math.random() * 900 + 100);
    await setDoc(r, {
      displayName: fallbackName,
      username: baseUname,
      email: user.email || '',
      photoURL: user.photoURL || '',
      bio: '',
      website: '',
      isPrivate: true,
      createdAt: serverTimestamp()
    });
  } else if (user.email && !s.data().email) {
    await updateDoc(r, { email: user.email });
  }
}

async function loadBlockedSet() {
  if (!user) return;
  try {
    const snap = await getDocs(collection(db, 'users', user.uid, 'blocked'));
    blockedSet = new Set(snap.docs.map(d => d.id));
  } catch (_) { blockedSet = new Set(); }
}

async function loadSavedSet() {
  if (!user) return;
  try {
    const snap = await getDocs(collection(db, 'users', user.uid, 'saved'));
    savedSet = new Set(snap.docs.map(d => d.id));
  } catch (_) { savedSet = new Set(); }
}

let socialLoginInitialized = false;
window.googleLogin = async () => {
  const msgEl = document.getElementById('authMsg');
  if (msgEl) msgEl.textContent = 'Opening Google Sign-In...';
  try {
    const plugin =
      window.Capacitor?.Plugins?.SocialLogin ||
      window.Capacitor?.Plugins?.CapacitorSocialLogin ||
      null;

    if (plugin && typeof plugin.login === 'function') {
      try {
        if (!socialLoginInitialized && typeof plugin.initialize === 'function') {
          await plugin.initialize({ google: { webClientId: WEB_CLIENT_ID } });
          socialLoginInitialized = true;
        }
        const res = await plugin.login({ provider: 'google', options: {} });
        const idToken = res?.result?.idToken || res?.idToken || res?.data?.idToken;
        if (idToken) {
          const cred = GoogleAuthProvider.credential(idToken);
          await signInWithCredential(auth, cred);
          if (msgEl) msgEl.textContent = '';
          return;
        }
      } catch (nativeErr) {
        console.warn('Native SocialLogin attempt:', nativeErr);
      }
    }

    // QG LOGIN FIX (isi file me): Capacitor APP (dist) me popup/redirect kaam nahi karta - browser me le jata hai aur wapas nahi aata, isliye Login atka lagta tha.
    var isNative = false;
    try { isNative = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' ? window.Capacitor.isNativePlatform() : window.Capacitor); } catch(e) { isNative = !!window.Capacitor; }
    if (isNative) {
      if (msgEl) msgEl.textContent = 'Google Login native plugin nahi mila. Email + Password se login karo, ya build me SocialLogin plugin sync karo.';
      return;
    }
    const provider2 = new GoogleAuthProvider();
    provider2.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(auth, provider2);
    if (msgEl) msgEl.textContent = '';
  } catch (e) {
    if (msgEl) msgEl.textContent = 'Google Sign-In error: ' + (e?.message || JSON.stringify(e));
  }
};

window.stopAllReelsAudio = () => {
  document.querySelectorAll('#reelsList video').forEach(v => {
    try { v.pause(); v.muted = true; } catch (_) {}
  });
  document.querySelectorAll('#reelsList audio.reel-bg-audio').forEach(a => {
    try { a.pause(); } catch (_) {}
  });
};

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopAllReelsAudio();
});
window.addEventListener('pagehide', stopAllReelsAudio);
window.addEventListener('blur', stopAllReelsAudio);

let screenHistoryStack = ['feed'];
let lastHomeBackPressTs = 0;
let suppressNextHistoryPush = false;

function showBackToast(msg) {
  let toast = $('backExitToast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'backExitToast';
    toast.style.cssText = 'position:fixed;bottom:76px;left:50%;transform:translateX(-50%);background:rgba(24,24,24,0.92);color:#fff;padding:10px 18px;border-radius:999px;font-size:13px;font-weight:700;z-index:95;border:1px solid rgba(255,255,255,0.2);box-shadow:0 6px 20px rgba(0,0,0,0.5);pointer-events:none;transition:opacity .2s ease';
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.style.opacity = '1';
  toast.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.classList.add('hidden'), 200);
  }, 1800);
}

function getCurrentActiveScreenId() {
  const activeSec = document.querySelector('.screen.active');
  return activeSec ? activeSec.id : 'feed';
}

window.handleQuickgramBackButton = () => {
  const nowTs = Date.now();
  if (nowTs - (window._qgLastBackAt || 0) < 350) return;
  window._qgLastBackAt = nowTs;

  // 1. Close topmost open modal/overlay first
  if ($('qgIncomingFull')?.classList.contains('show')) {
    $('qgIncomingFull').classList.remove('show');
    return;
  }
  if ($('liveStudioModal')?.classList.contains('show')) {
    stopOrLeaveLiveStream();
    return;
  }
  if ($('callOverlay')?.classList.contains('show')) {
    $('callOverlay').classList.remove('show');
    const mini = $('qgMiniCall');
    if (mini) mini.classList.add('show');
    return;
  }
  if ($('storyViewer')?.classList.contains('show')) {
    closeStoryViewer();
    return;
  }
  if ($('storyEditorModal')?.classList.contains('show')) {
    $('storyEditorModal').classList.remove('show');
    return;
  }
  if ($('createStoryModal')?.classList.contains('show')) {
    closeStoryGallery();
    return;
  }

  const openModals = [...document.querySelectorAll('.modal.show')];
  if (openModals.length > 0) {
    const topModal = openModals[openModals.length - 1];
    topModal.classList.remove('show');
    return;
  }

  const currScreen = getCurrentActiveScreenId();
  if (currScreen === 'chat') {
    closeChat();
    return;
  }

  // 2. Any other screen -> back to feed
  if (currScreen !== 'feed') {
    screenHistoryStack = ['feed'];
    suppressNextHistoryPush = true;
    go('feed');
    return;
  }

  // 3. On home feed: require pressing Back twice within 2 seconds to exit/minimize app
  if (nowTs - lastHomeBackPressTs < 2000) {
    lastHomeBackPressTs = 0;
    try {
      if (window.Capacitor?.Plugins?.App && typeof window.Capacitor.Plugins.App.exitApp === 'function') {
        window.Capacitor.Plugins.App.exitApp();
      } else if (window.Capacitor?.Plugins?.App && typeof window.Capacitor.Plugins.App.minimizeApp === 'function') {
        window.Capacitor.Plugins.App.minimizeApp();
      }
    } catch (_) {}
  } else {
    lastHomeBackPressTs = nowTs;
    showBackToast('Press back again to exit Quickgram');
  }
};

window.go = id => {
  if (id !== 'reels') stopAllReelsAudio();
  if ($('storyViewer')?.classList.contains('show')) closeStoryViewer();
  if (id !== 'chat' && chatUnsub) { chatUnsub(); chatUnsub = null; }

  const prevActive = getCurrentActiveScreenId();
  if (!suppressNextHistoryPush && id !== 'auth') {
    if (id === 'feed') {
      screenHistoryStack = ['feed'];
    } else if (prevActive !== id) {
      if (screenHistoryStack[screenHistoryStack.length - 1] !== id) {
        screenHistoryStack.push(id);
      }
    }
  }
  suppressNextHistoryPush = false;

  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  const navOrder = ['feed', 'reels', 'inbox', 'discover', 'profile'];
  document.querySelectorAll('.tab').forEach((t, i) => t.classList.toggle('active', navOrder[i] === id));
  syncBottomNavVisibility(id);
  if ($('appRoot') && id !== 'chat') {
    $('appRoot').style.height = '';
    $('appRoot').style.transform = '';
  }
  $('mainHeader').classList.toggle('hidden', id !== 'feed');
  if (id === 'feed') { loadStories(); loadFeed(); }
  if (id === 'discover') { searchUsers(); loadExplore(); }
  if (id === 'inbox') loadChats();
  if (id === 'profile') loadProfile();
  if (id === 'notifications') { loadRequests(); loadActivity(); }
  if (id === 'reels') loadReels();
  if (typeof window.qgRefreshIncomingVisibility === 'function') window.qgRefreshIncomingVisibility();
};

window.logout = async () => {
  try { await SocialLogin.logout({ provider: 'google' }); } catch (_) {}
  await signOut(auth);
};

function compressImage(file, maxDim, quality, cb) {
  const reader = new FileReader();
  reader.onload = e => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let w = img.width, h = img.height;
      if (w > h && w > maxDim) { h = Math.round(h * maxDim / w); w = maxDim; }
      else if (h > maxDim) { w = Math.round(w * maxDim / h); h = maxDim; }
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      cb(canvas.toDataURL('image/jpeg', quality));
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

window.handlePhotoSelect = event => {
  const file = event.target.files?.[0];
  if (!file) return;
  $('postMsg').textContent = 'Preparing photo...';
  const reader = new FileReader();
  reader.onload = e => {
    $('postMsg').textContent = '';
    initCropper(e.target.result, 'post');
  };
  reader.readAsDataURL(file);
};

window.clearPhoto = () => {
  selectedImageData = ''; $('photoInput').value = ''; $('photoPreview').src = ''; $('photoPreviewWrap').classList.add('hidden');
};

window.openEditProfile = async () => {
  const s = await getDoc(doc(db, 'users', user.uid));
  const d = s.data() || {};
  $('editNameInput').value = d.displayName || user.displayName || '';
  $('editUsernameInput').value = d.username || '';
  $('editBioInput').value = d.bio || '';
  $('editLinkInput').value = d.website || '';
  selectedAvatarData = '';
  $('editProfileModal').classList.add('show');
};

window.handleAvatarSelect = event => {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    initCropper(e.target.result, 'avatar');
  };
  reader.readAsDataURL(file);
};

window.saveProfile = async () => {
  const newName = $('editNameInput').value.trim();
  const newUname = $('editUsernameInput').value.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
  const newBio = $('editBioInput').value.trim();
  const newLink = $('editLinkInput').value.trim();
  if (newName.length < 2) { alert('Name must be at least 2 characters.'); return; }
  if (newUname.length < 3) { alert('Username must be at least 3 characters.'); return; }
  $('saveProfileBtn').disabled = true;
  try {
    const curr = await getDoc(doc(db, 'users', user.uid));
    if (curr.data()?.username !== newUname) {
      const unameSnap = await getDocs(query(collection(db, 'users'), where('username', '==', newUname), limit(1)));
      if (!unameSnap.empty) throw Error('Username @' + newUname + ' is already taken.');
    }
    const updateData = { displayName: newName, username: newUname, bio: newBio, website: newLink };
    if (selectedAvatarData) updateData.photoURL = selectedAvatarData;
    await updateDoc(doc(db, 'users', user.uid), updateData);
    $('editProfileModal').classList.remove('show');
    await loadProfile();
  } catch (e) { alert(e.message); }
  finally { $('saveProfileBtn').disabled = false; }
};

window.shareOwnProfile = () => {
  const name = $('myName').textContent || 'Quickgram';
  if (navigator.share) navigator.share({ title: name + ' on Quickgram', text: 'Follow me on Quickgram!' });
  else alert('Profile: ' + name + ' on Quickgram');
};

function avatarHtml(photoURL, name, cls = 'avatar') {
  return photoURL
    ? `<div class="${cls}"><img src="${photoURL}" alt="Avatar"></div>`
    : `<div class="${cls}">${esc((name || 'Q')[0].toUpperCase())}</div>`;
}

let selectedStoryMediaType = 'image';
let selectedStoryVideoData = '';
let selectedStoryFilterCss = 'none';
let selectedStoryFilterName = 'Normal';
let selectedStoryMusic = '';
let selectedStoryMention = '';
let storyAiLabelEnabled = false;
let storyAudienceMode = 'followers';

function getCloseFriendsSet() {
  try {
    const arr = JSON.parse(localStorage.getItem('qg_close_friends') || '[]');
    return new Set((Array.isArray(arr) ? arr : []).map(x => typeof x === 'string' ? x : x?.uid).filter(Boolean));
  } catch (_) {
    return new Set();
  }
}

window.toggleStoryAudienceMode = () => {
  storyAudienceMode = (storyAudienceMode === 'close_friends') ? 'followers' : 'close_friends';
  const btn = $('seAudienceBtn');
  if (btn) {
    if (storyAudienceMode === 'close_friends') {
      btn.textContent = '💚 Close Friends';
      btn.classList.add('active');
    } else {
      btn.textContent = '🌍 Followers';
      btn.classList.remove('active');
    }
  }
  if (typeof window.qgToast === 'function') {
    window.qgToast(storyAudienceMode === 'close_friends' ? 'Audience: Close Friends 💚' : 'Audience: All Followers 🌍');
  }
};

const STORY_FILTERS = [
  { name: 'Normal', css: 'none' },
  { name: 'Bright', css: 'brightness(1.18) contrast(1.06)' },
  { name: 'Warm', css: 'sepia(0.28) saturate(1.3)' },
  { name: 'Vignette', css: 'contrast(1.16) brightness(0.92)' },
  { name: 'Bliss', css: 'saturate(1.45) brightness(1.06)' },
  { name: 'Prism', css: 'hue-rotate(25deg) contrast(1.12)' },
  { name: 'B&W', css: 'grayscale(1) contrast(1.15)' }
];

const STORY_TRACKS = [
  'Kesariya — Arijit Singh',
  'Perfect — Ed Sheeran',
  'Raataan Lambiyan — Jubin Nautiyal',
  'Night Changes — One Direction',
  'Tum Hi Ho — Arijit Singh',
  'Lofi Chill Beats — Quickgram Audio'
];

function renderStoryFilterStrip() {
  const strip = $('seFilterStrip');
  if (!strip) return;
  strip.innerHTML = STORY_FILTERS.map(f => `
    <div class="se-fitem ${selectedStoryFilterName === f.name ? 'active' : ''}" onclick="applyStoryFilter('${f.name}', '${f.css}')">
      <div class="se-fcircle" style="filter:${f.css === 'none' ? 'none' : f.css}">${esc(f.name.slice(0, 3))}</div>
      <div class="se-fname">${esc(f.name)}</div>
    </div>
  `).join('');
}

function renderStoryMusicList() {
  const box = $('storyMusicList');
  if (!box) return;
  box.innerHTML = STORY_TRACKS.map(track => {
    const active = selectedStoryMusic === track;
    return `<div class="se-music-row ${active ? 'selected' : ''}" onclick="selectStoryMusicTrack('${esc(track).replace(/'/g, "\'")}')">
      <span>🎵 <b>${esc(track)}</b></span>
      <span style="font-size:12px;color:#4da6ff">${active ? '✓ Added' : 'Add'}</span>
    </div>`;
  }).join('');
}

function refreshStoryEditorCanvas() {
  const box = $('seMediaBox');
  if (!box) return;
  const flt = selectedStoryFilterCss || 'none';
  if (selectedStoryMediaType === 'video' && selectedStoryVideoData) {
    box.innerHTML = `<video src="${selectedStoryVideoData}" autoplay loop playsinline class="se-media" style="filter:${flt}"></video>`;
  } else if (selectedStoryMediaType === 'image' && selectedStoryData) {
    box.innerHTML = `<img src="${selectedStoryData}" alt="Story Preview" class="se-media" style="filter:${flt}">`;
  } else {
    const txt = $('storyTextInput')?.value.trim() || 'Tap Aa to write your story';
    box.innerHTML = `<div class="textcard" style="width:100%;height:100%;display:grid;place-items:center;padding:24px;font-size:24px;filter:${flt}">${esc(txt)}</div>`;
  }
  syncStoryTextOverlay();
  syncStoryBadges();
}

function syncStoryTextOverlay() {
  const el = $('seTextOverlay');
  if (!el) return;
  const txt = $('storyTextInput')?.value.trim() || '';
  if (txt && selectedStoryMediaType !== 'text') {
    el.textContent = txt;
    el.classList.remove('hidden');
  } else {
    el.classList.add('hidden');
  }
}

function syncStoryBadges() {
  const mEl = $('seMusicOverlay');
  const mLbl = $('seMusicLabel');
  if (mEl && mLbl) {
    if (selectedStoryMusic) { mLbl.textContent = selectedStoryMusic; mEl.classList.remove('hidden'); }
    else { mEl.classList.add('hidden'); }
  }
  const uEl = $('seMentionOverlay');
  const uLbl = $('seMentionLabel');
  if (uEl && uLbl) {
    if (selectedStoryMention) { uLbl.textContent = selectedStoryMention.replace(/^@/, ''); uEl.classList.remove('hidden'); }
    else { uEl.classList.add('hidden'); }
  }
  const aiEl = $('seAiLabelBadge');
  if (aiEl) {
    aiEl.classList.toggle('hidden', !storyAiLabelEnabled);
  }
}

window.closeStoryGallery = () => {
  stopAllStoryMedia();
  $('createStoryModal')?.classList.remove('show');
};

window.closeStoryEditorSubPanels = () => {
  ['sePanelText', 'sePanelSticker', 'sePanelMention', 'sePanelMusic', 'sePanelMore'].forEach(id => {
    $(id)?.classList.add('hidden');
  });
};

window.toggleStoryEditorPanel = panelKey => {
  const map = {
    text: 'sePanelText',
    sticker: 'sePanelSticker',
    mention: 'sePanelMention',
    music: 'sePanelMusic',
    more: 'sePanelMore'
  };
  const targetId = map[panelKey];
  if (!targetId) return;
  const targetEl = $(targetId);
  const wasOpen = targetEl && !targetEl.classList.contains('hidden');
  closeStoryEditorSubPanels();
  if (!wasOpen && targetEl) {
    targetEl.classList.remove('hidden');
    if (panelKey === 'music') renderStoryMusicList();
    if (panelKey === 'mention') searchStoryMentionUsers($('storyMentionInput')?.value || '');
    if (panelKey === 'text') $('storyTextInput')?.focus();
  }
};

window.applyStoryFilter = (name, css) => {
  selectedStoryFilterName = name;
  selectedStoryFilterCss = css;
  renderStoryFilterStrip();
  refreshStoryEditorCanvas();
};

window.selectStoryMusicTrack = track => {
  selectedStoryMusic = (selectedStoryMusic === track) ? '' : track;
  renderStoryMusicList();
  syncStoryBadges();
};

window.setCustomStoryMusic = val => {
  selectedStoryMusic = val.trim();
  syncStoryBadges();
};

window.insertStorySticker = stickerTxt => {
  const inp = $('storyTextInput');
  if (inp) {
    inp.value = (inp.value ? inp.value + ' ' : '') + stickerTxt;
  }
  closeStoryEditorSubPanels();
  refreshStoryEditorCanvas();
};

window.searchStoryMentionUsers = async q => {
  const clean = (q || '').trim().replace(/^@/, '').toLowerCase();
  const box = $('storyMentionResults');
  if (!box) return;
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(25)));
    const matches = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(u => u.id !== user?.uid && (!clean || (u.username || '').toLowerCase().includes(clean) || (u.displayName || '').toLowerCase().includes(clean)))
      .slice(0, 8);
    if (!matches.length) {
      box.innerHTML = '<div class="muted small" style="padding:8px">No matching users.</div>';
      return;
    }
    box.innerHTML = matches.map(u => {
      const handle = u.username || u.displayName || 'user';
      return `<div class="se-music-row" onclick="pickStoryMention('@${esc(handle).replace(/'/g, "\'")}')">
        <span><b>@${esc(handle)}</b> <span class="muted small">${esc(u.displayName || '')}</span></span>
        <span style="color:#4da6ff;font-size:12px">Mention</span>
      </div>`;
    }).join('');
  } catch (_) {}
};

window.pickStoryMention = handle => {
  selectedStoryMention = handle.replace(/^@/, '');
  closeStoryEditorSubPanels();
  syncStoryBadges();
};

window.toggleStoryAiLabel = () => {
  storyAiLabelEnabled = !storyAiLabelEnabled;
  const st = $('seAiLabelStatus');
  if (st) st.textContent = storyAiLabelEnabled ? 'ON' : 'OFF';
  syncStoryBadges();
};

window.openStoryEditor = (mode, payloadData = '') => {
  selectedStoryMediaType = mode;
  selectedStoryData = mode === 'image' ? payloadData : '';
  selectedStoryVideoData = mode === 'video' ? payloadData : '';
  selectedStoryFilterCss = 'none';
  selectedStoryFilterName = 'Normal';
  selectedStoryMusic = '';
  selectedStoryMention = '';
  storyAiLabelEnabled = false;
  storyAudienceMode = 'followers';
  if ($('seAudienceBtn')) {
    $('seAudienceBtn').textContent = '🌍 Followers';
    $('seAudienceBtn').classList.remove('active');
  }
  if ($('seAiLabelStatus')) $('seAiLabelStatus').textContent = 'OFF';
  if ($('storyCustomMusicInput')) $('storyCustomMusicInput').value = '';
  if ($('storyMentionInput')) $('storyMentionInput').value = '';
  closeStoryGallery();
  closeStoryEditorSubPanels();
  renderStoryFilterStrip();
  refreshStoryEditorCanvas();
  $('storyEditorModal').classList.add('show');
};

window.backToStoryGallery = () => {
  stopAllStoryMedia();
  $('storyEditorModal')?.classList.remove('show');
  $('createStoryModal')?.classList.add('show');
  setTimeout(() => { try { $('storyMediaInput')?.click(); } catch (_) {} }, 60);
};

window.openTextOnlyStoryEditor = () => {
  $('storyTextInput').value = '';
  openStoryEditor('text', '');
  toggleStoryEditorPanel('text');
};

function stopAllStoryMedia() {
  document.querySelectorAll('#seMediaBox video, #svMedia video').forEach(v => {
    try { v.pause(); v.muted = true; v.currentTime = 0; v.removeAttribute('src'); v.load(); } catch (_) {}
  });
  const seBox = $('seMediaBox');
  if (seBox) seBox.innerHTML = '';
  const svBox = $('svMedia');
  if (svBox) svBox.innerHTML = '';
}

window.openCreateStory = () => {
  stopAllStoryMedia();
  if (typeof stopAllReelsAudio === 'function') stopAllReelsAudio();
  selectedStoryData = '';
  selectedStoryVideoData = '';
  selectedStoryMediaType = 'image';
  if ($('storyMediaInput')) $('storyMediaInput').value = '';
  if ($('storyTextInput')) $('storyTextInput').value = '';
  $('createStoryModal').classList.add('show');
  setTimeout(() => {
    try { $('storyMediaInput')?.click(); } catch (_) {}
  }, 60);
};

window.handleStoryMediaSelect = async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  if (file.type.startsWith('video/')) {
    try {
      const vidUrl = await compressVideoToDataUrl(file, 30);
      openStoryEditor('video', vidUrl);
    } catch (e) {
      alert('Video error: ' + e.message);
    }
  } else {
    compressImage(file, 900, 0.78, dataUrl => {
      openStoryEditor('image', dataUrl);
    });
  }
};

window.buildCurrentStoryDraft = () => {
  const baseText = $('storyTextInput')?.value.trim() || '';
  const parts = [];
  if (baseText) parts.push(baseText);
  if (selectedStoryMention) parts.push(`@${selectedStoryMention}`);
  if (selectedStoryMusic) parts.push(`🎵 ${selectedStoryMusic}`);
  if (storyAiLabelEnabled) parts.push('✨ AI label');
  return {
    id: 'draft_' + Date.now(),
    imageData: selectedStoryMediaType === 'image' ? selectedStoryData : (selectedStoryMediaType === 'video' ? selectedStoryVideoData : ''),
    videoData: selectedStoryMediaType === 'video' ? selectedStoryVideoData : '',
    mediaType: selectedStoryMediaType,
    filterCss: selectedStoryFilterCss,
    text: parts.join(' • ')
  };
};

window.publishStory = async () => {
  const baseText = $('storyTextInput')?.value.trim() || '';
  const extraParts = [];
  if (selectedStoryMention) extraParts.push(`@${selectedStoryMention}`);
  if (selectedStoryMusic) extraParts.push(`🎵 ${selectedStoryMusic}`);
  if (storyAiLabelEnabled) extraParts.push('✨ AI label');
  const combinedText = [baseText, ...extraParts].filter(Boolean).join(' • ');

  const hasMedia = (selectedStoryMediaType === 'image' && !!selectedStoryData) || (selectedStoryMediaType === 'video' && !!selectedStoryVideoData);
  if (!hasMedia && !combinedText) {
    alert('Choose a photo/video or write text for your story.');
    return;
  }

  stopAllStoryMedia();
  const btn = $('publishStoryBtn');
  if (btn) btn.disabled = true;
  const toast = $('storyUploadToast');
  const prog = $('storyUploadProg');
  if (toast) toast.classList.remove('hidden');
  if (prog) prog.textContent = '20%';
  try {
    if (prog) prog.textContent = '55%';
    const me = await getDoc(doc(db, 'users', user.uid));
    const md = me.data() || {};
    if (prog) prog.textContent = '80%';
    await addDoc(collection(db, 'stories'), {
      authorId: user.uid,
      authorName: md.displayName || user.displayName || 'Member',
      authorPhoto: md.photoURL || user.photoURL || '',
      mediaType: selectedStoryMediaType,
      imageData: selectedStoryMediaType === 'image' ? (selectedStoryData || '') : '',
      videoData: selectedStoryMediaType === 'video' ? (selectedStoryVideoData || '') : '',
      filterCss: selectedStoryFilterCss || 'none',
      music: selectedStoryMusic || '',
      mention: selectedStoryMention || '',
      aiLabeled: !!storyAiLabelEnabled,
      audience: storyAudienceMode || 'followers',
      text: combinedText,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      createdAt: serverTimestamp()
    });
    if (prog) prog.textContent = '100%';
    setTimeout(() => { if (toast) toast.classList.add('hidden'); }, 700);
    $('storyEditorModal')?.classList.remove('show');
    closeStoryGallery();
    loadStories();
  } catch (e) {
    alert(e.message);
    if (toast) toast.classList.add('hidden');
  } finally {
    if (btn) btn.disabled = false;
  }
};

let groupedStoryUsers = [], currentUserGroupIdx = 0;

async function loadStories() {
  if (!user) return;
  try {
    let myProfilePhoto = user.photoURL || '';
    let myProfileName = user.displayName || 'Your story';
    try {
      const meDoc = await getDoc(doc(db, 'users', user.uid));
      if (meDoc.exists()) {
        const md = meDoc.data() || {};
        myProfilePhoto = md.photoURL || myProfilePhoto;
        myProfileName = md.displayName || myProfileName;
      }
    } catch (_) {}

    const following = await getDocs(collection(db, 'users', user.uid, 'following'));
    const ids = [user.uid, ...following.docs.map(x => x.id)].filter(id => !blockedSet.has(id));
    const now = Date.now();
    let list = [];
    for (let i = 0; i < ids.length; i += 10) {
      const batch = ids.slice(i, i + 10);
      const snap = await getDocs(query(collection(db, 'stories'), where('authorId', 'in', batch), limit(50)));
      const cfSet = getCloseFriendsSet();
      snap.docs.forEach(d => {
        const data = d.data();
        if ((data.expiresAt || 0) <= now) return;
        const isClose = data.audience === 'close_friends';
        const isAuthor = data.authorId === user.uid;
        // Author always sees their own story; others see it if not restricted to close_friends, or if in close friends list
        if (isClose && !isAuthor && !cfSet.has(data.authorId)) return;
        list.push({ id: d.id, ...data });
      });
    }
    list.sort((a, b) => (a.expiresAt || 0) - (b.expiresAt || 0));
    const map = new Map();
    list.forEach(st => {
      if (!map.has(st.authorId)) {
        map.set(st.authorId, {
          authorId: st.authorId,
          authorName: st.authorName,
          authorPhoto: st.authorPhoto,
          stories: []
        });
      }
      const grp = map.get(st.authorId);
      grp.authorName = st.authorName || grp.authorName;
      grp.authorPhoto = st.authorPhoto || grp.authorPhoto;
      grp.stories.push(st);
    });

    const groups = [...map.values()];
    let myGrpIdx = groups.findIndex(g => g.authorId === user.uid);
    let myGrp;
    if (myGrpIdx !== -1) {
      myGrp = groups.splice(myGrpIdx, 1)[0];
      if (!myGrp.authorPhoto && myProfilePhoto) myGrp.authorPhoto = myProfilePhoto;
      groups.unshift(myGrp);
    } else {
      myGrp = {
        authorId: user.uid,
        authorName: myProfileName,
        authorPhoto: myProfilePhoto,
        stories: []
      };
      groups.unshift(myGrp);
    }

    groupedStoryUsers = groups;

    const seenKey = 'qg_seen_stories_' + user.uid;
    let seenStoryIds = new Set();
    try { seenStoryIds = new Set(JSON.parse(localStorage.getItem(seenKey) || '[]')); } catch (_) {}

    const items = groups.map((grp, gIdx) => {
      const isMe = grp.authorId === user.uid;
      const storiesArr = grp.stories || [];
      const hasStories = storiesArr.length > 0;
      const hasUnseen = hasStories && storiesArr.some(s => !seenStoryIds.has(s.id));
      const ringClass = hasUnseen ? 'story-ring-neon' : 'story-ring-seen';
      let clickAction = hasStories ? `viewUserStories(${gIdx})` : (isMe ? 'openCreateStory()' : `viewUserStories(${gIdx})`);
      let plusBadge = '';
      if (isMe) {
        plusBadge = `<div onclick="event.stopPropagation();openCreateStory()" style="position:absolute;bottom:1px;right:1px;z-index:2;width:21px;height:21px;border-radius:50%;background:#0095f6;color:#fff;border:2px solid #ffffff;display:grid;place-items:center;font-weight:900;font-size:13px;line-height:1">+</div>`;
      }
      return `
      <div class="story" onclick="${clickAction}">
        <div class="story-ring-wrap">
          <div class="${ringClass}">
            <div class="story-inner-white">${avatarHtml(grp.authorPhoto, grp.authorName, 'bubble')}</div>
          </div>
          ${plusBadge}
        </div>
        <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(isMe ? 'Your story' : grp.authorName)}</div>
      </div>`;
    }).join('');

    $('storiesBar').innerHTML = items;
  } catch (_) {}
}

window.viewUserStories = gIdx => {
  currentUserGroupIdx = gIdx;
  activeStories = groupedStoryUsers[gIdx]?.stories || [];
  currentStoryIdx = 0;
  renderStoryViewer();
  $('storyViewer').classList.add('show');
};

function formatStoryAge(createdAt) {
  const sec = createdAt?.seconds ? Math.max(1, Math.floor(Date.now() / 1000 - createdAt.seconds)) : 44;
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  return `${hr}h`;
}

async function recordAndCountStoryView(st, isMine) {
  if (!st || !user) return;
  try {
    if (!isMine) {
      const meSnap = await getDoc(doc(db, 'users', user.uid));
      const md = meSnap.data() || {};
      await setDoc(doc(db, 'stories', st.id, 'views', user.uid), {
        uid: user.uid,
        displayName: md.displayName || user.displayName || 'Member',
        username: md.username || '',
        photoURL: md.photoURL || user.photoURL || '',
        viewedAt: serverTimestamp()
      }, { merge: true });
    } else {
      const vSnap = await getDocs(collection(db, 'stories', st.id, 'views'));
      const lbl = $('svActivityLabel');
      if (lbl) lbl.textContent = vSnap.size > 0 ? `Activity (${vSnap.size})` : 'Activity';
    }
  } catch (_) {}
}

function startStoryProgressAnimation(durationMs) {
  const fill = document.getElementById('activeStoryProgFill');
  if (!fill) return;
  fill.style.transition = 'none';
  fill.style.width = '0%';
  void fill.offsetWidth;
  requestAnimationFrame(() => {
    fill.style.transition = `width ${Math.max(1000, durationMs)}ms linear`;
    fill.style.width = '100%';
  });
}

function renderStoryViewer() {
  if (storyTimer) { clearTimeout(storyTimer); storyTimer = null; }
  document.querySelectorAll('#svMedia video').forEach(v => {
    try { v.pause(); v.muted = true; } catch (_) {}
  });

  const st = activeStories[currentStoryIdx];
  if (!st) { closeStoryViewer(); return; }
  if (st.id && user) {
    try {
      const seenKey = 'qg_seen_stories_' + user.uid;
      const curSeen = new Set(JSON.parse(localStorage.getItem(seenKey) || '[]'));
      curSeen.add(st.id);
      localStorage.setItem(seenKey, JSON.stringify([...curSeen]));
    } catch (_) {}
  }

  $('storyProgRow').innerHTML = activeStories.map((_, i) => {
    const initWidth = i < currentStoryIdx ? '100%' : '0%';
    const fillId = i === currentStoryIdx ? 'id="activeStoryProgFill"' : '';
    return `<div class="story-prog-seg"><div ${fillId} class="story-prog-fill" style="width:${initWidth};transition:none"></div></div>`;
  }).join('');

  const cfTag = st.audience === 'close_friends' ? ' <span style="color:#25D366;font-size:12px">💚</span>' : '';
  $('svName').innerHTML = `${esc(st.authorName || 'Member')}${cfTag}`;
  $('svTime').textContent = formatStoryAge(st.createdAt);
  $('svAvatar').innerHTML = st.authorPhoto ? `<img src="${st.authorPhoto}" alt="Avatar">` : esc((st.authorName || 'Q')[0].toUpperCase());

  const flt = st.filterCss || 'none';
  const isVideoStory = !!(st.videoData || st.mediaType === 'video');

  if (isVideoStory) {
    const vSrc = st.videoData || st.imageData || '';
    $('svMedia').innerHTML = `<video id="activeStoryVideo" src="${vSrc}" autoplay playsinline style="width:100%;height:100%;object-fit:cover;filter:${flt}"></video>`;
    const vidEl = $('activeStoryVideo');
    if (vidEl) {
      let started = false;
      const beginVideoSync = () => {
        if (started) return;
        started = true;
        const durMs = (vidEl.duration && isFinite(vidEl.duration) && vidEl.duration > 0.5)
          ? Math.min(vidEl.duration * 1000, 30000)
          : 15000;
        startStoryProgressAnimation(durMs);
        if (storyTimer) clearTimeout(storyTimer);
        storyTimer = setTimeout(() => nextStory(), durMs + 150);
      };
      vidEl.onloadedmetadata = beginVideoSync;
      vidEl.onplaying = beginVideoSync;
      vidEl.onended = () => {
        if (storyTimer) clearTimeout(storyTimer);
        nextStory();
      };
      vidEl.play().catch(() => {
        vidEl.muted = true;
        vidEl.play().catch(() => {});
        beginVideoSync();
      });
    }
  } else if (st.imageData) {
    $('svMedia').innerHTML = `<img src="${st.imageData}" alt="Story" style="filter:${flt}">`;
    startStoryProgressAnimation(5000);
    storyTimer = setTimeout(() => nextStory(), 5000);
  } else {
    $('svMedia').innerHTML = `<div class="textcard" style="font-size:24px;width:100%;height:100%;display:grid;place-items:center;padding:24px;filter:${flt}">${esc(st.text || '')}</div>`;
    startStoryProgressAnimation(5000);
    storyTimer = setTimeout(() => nextStory(), 5000);
  }

  $('svCaption').textContent = (st.imageData || isVideoStory) ? (st.text || '') : '';
  const isMine = st.authorId === user.uid;
  $('svReplyBar').classList.toggle('hidden', isMine);
  const ownerAct = $('svOwnerActions');
  if (ownerAct) ownerAct.classList.toggle('hidden', !isMine);
  const lbl = $('svActivityLabel');
  if (lbl) lbl.textContent = 'Activity';
  recordAndCountStoryView(st, isMine);
}

window.nextStory = () => {
  if (currentStoryIdx + 1 < activeStories.length) {
    currentStoryIdx++;
    renderStoryViewer();
  } else if (currentUserGroupIdx + 1 < groupedStoryUsers.length) {
    viewUserStories(currentUserGroupIdx + 1);
  } else {
    closeStoryViewer();
  }
};

window.deleteCurrentStory = async () => {
  const st = activeStories[currentStoryIdx];
  if (!st || !confirm('Delete this story?')) return;
  await deleteDoc(doc(db, 'stories', st.id));
  activeStories.splice(currentStoryIdx, 1);
  if (activeStories.length > 0) {
    if (currentStoryIdx >= activeStories.length) currentStoryIdx = activeStories.length - 1;
    renderStoryViewer();
  } else {
    closeStoryViewer();
  }
  loadStories();
};

window.sendStoryReply = async () => {
  const st = activeStories[currentStoryIdx];
  const txt = $('storyReplyInput').value.trim();
  if (!st || !txt || st.authorId === user.uid) return;
  $('storyReplyInput').value = '';
  const chatId = [user.uid, st.authorId].sort().join('_');
  await addDoc(collection(db, 'chats', chatId, 'messages'), {
    senderId: user.uid,
    text: `Replied to story: "${txt}"`,
    seen: false,
    hiddenFor: [],
    createdAt: serverTimestamp()
  });
  alert('Reply sent to ' + st.authorName + '!');
};

window.closeStoryViewer = () => {
  if (storyTimer) { clearTimeout(storyTimer); storyTimer = null; }
  stopAllStoryMedia();
  $('storyViewer')?.classList.remove('show');
};

window.switchProfileTab = tab => {
  const isPosts = tab === 'posts';
  $('tabMyPosts').classList.toggle('active', isPosts);
  $('tabSavedPosts').classList.toggle('active', !isPosts);
  $('myPosts').classList.toggle('hidden', !isPosts);
  $('savedPostsGrid').classList.toggle('hidden', isPosts);
  if (!isPosts) loadSavedPostsGrid();
};

async function loadSavedPostsGrid() {
  const grid = $('savedPostsGrid');
  grid.innerHTML = '<div class="muted small" style="padding:16px;grid-column:1/-1;text-align:center">Loading saved...</div>';
  await loadSavedSet();
  if (!savedSet.size) { grid.innerHTML = '<div class="muted small" style="padding:24px;grid-column:1/-1;text-align:center">No saved posts yet.</div>'; return; }
  const postSnaps = await Promise.all([...savedSet].map(pid => getDoc(doc(db, 'posts', pid))));
  const valid = postSnaps.filter(s => s.exists());
  grid.innerHTML = valid.map(x => {
    const data = x.data();
    return data.imageData
      ? `<div class="tile" onclick="openSinglePost('${x.id}')"><img src="${data.imageData}" alt="Post"></div>`
      : `<div class="tile" onclick="openSinglePost('${x.id}')">${esc((data.caption || 'Post').slice(0, 35))}</div>`;
  }).join('') || '<div class="muted small" style="padding:24px;grid-column:1/-1;text-align:center">No saved posts available.</div>';
}

async function loadProfile() {
  let s = await getDoc(doc(db, 'users', user.uid)), d = s.data() || {};
  const name = d.displayName || user.displayName || 'Member';
  const photo = d.photoURL || user.photoURL || '';
  const isPrivate = d.isPrivate !== false;
  const uname = d.username ? '@' + d.username : '';
  $('profTopUsername').textContent = uname || (name + (isPrivate ? ' 🔒' : ''));
  const pBtn = $('privacyToggleBtn');
  if (pBtn) { pBtn.textContent = isPrivate ? 'Private 🔒' : 'Public 🌐'; pBtn.classList.toggle('active-state', isPrivate); }
  syncAdminControlsVisibility();
  const selfVerActive = isAccountBadgeActive(d);
  verifiedUsersCache.set(user.uid, selfVerActive);
  $('myName').innerHTML = `${esc(name)}${verifiedBadgeHtml(selfVerActive)}`;
  $('myBio').textContent = d.bio || '';
  const linkEl = $('myLink');
  if (d.website) { linkEl.textContent = '🔗 ' + d.website; linkEl.href = d.website.startsWith('http') ? d.website : 'https://' + d.website; }
  else { linkEl.textContent = ''; }
  if (photo) $('myAvatar').innerHTML = `<img src="${photo}" alt="Avatar">`;
  else $('myAvatar').textContent = (name || 'Q')[0].toUpperCase();
  const navPic = $('navProfilePic');
  if (navPic) {
    if (photo) navPic.innerHTML = `<img src="${photo}" alt="Profile" style="width:100%;height:100%;object-fit:cover;display:block">`;
    else navPic.textContent = (name || 'Q')[0].toUpperCase();
  }

  let p = await getDocs(query(collection(db, 'posts'), where('authorId', '==', user.uid), limit(30)));
  const sortedPosts = p.docs.sort((a, b) => (b.data().createdAt?.seconds || 0) - (a.data().createdAt?.seconds || 0));
  $('postCount').textContent = sortedPosts.length;
  $('myPosts').innerHTML = sortedPosts.map(x => {
    const data = x.data();
    return data.imageData
      ? `<div class="tile" onclick="openSinglePost('${x.id}')"><img src="${data.imageData}" alt="Post"></div>`
      : `<div class="tile" onclick="openSinglePost('${x.id}')">${esc((data.caption || 'Post').slice(0, 35))}</div>`;
  }).join('');
  let f = await getDocs(collection(db, 'users', user.uid, 'followers'));
  let g = await getDocs(collection(db, 'users', user.uid, 'following'));
  $('followerCount').textContent = f.size;
  $('followingCount').textContent = g.size;
  await loadUserHighlights(user.uid, 'myHighlightsBar', true);
}

window.openUserProfile = async uid => {
  if (!uid || uid === user.uid) { go('profile'); return; }
  viewedUserId = uid;
  go('userProfile');
  $('upPosts').innerHTML = '<div class="muted small" style="padding:16px;text-align:center">Loading profile...</div>';
  try {
    const [uSnap, pSnap, fSnap, gSnap, isFollowingSnap, isFollowerSnap, reqSnap] = await Promise.all([
      getDoc(doc(db, 'users', uid)),
      getDocs(query(collection(db, 'posts'), where('authorId', '==', uid), limit(30))).catch(() => ({ docs: [] })),
      getDocs(collection(db, 'users', uid, 'followers')).catch(() => ({ size: 0 })),
      getDocs(collection(db, 'users', uid, 'following')).catch(() => ({ size: 0 })),
      getDoc(doc(db, 'users', user.uid, 'following', uid)).catch(() => ({ exists: () => false })),
      getDoc(doc(db, 'users', user.uid, 'followers', uid)).catch(() => ({ exists: () => false })),
      getDoc(doc(db, 'followRequests', uid + '_' + user.uid)).catch(() => ({ exists: () => false }))
    ]);
    const ud = uSnap.exists() ? uSnap.data() : {};
    const name = ud.displayName || 'Member';
    const topUname = ud.username ? '@' + ud.username : name;
    viewedUserName = name;
    const targetIsPrivate = ud.isPrivate !== false;
    $('upHeaderName').textContent = topUname + (targetIsPrivate ? ' 🔒' : '');
    const viewedVerActive = isAccountBadgeActive(ud);
    verifiedUsersCache.set(uid, viewedVerActive);
    $('upName').innerHTML = `${esc(name)}${verifiedBadgeHtml(viewedVerActive)}`;
    $('upBio').textContent = ud.bio || '';
    const upLinkEl = $('upLink');
    if (upLinkEl) {
      if (ud.website) {
        upLinkEl.textContent = '🔗 ' + ud.website;
        upLinkEl.href = ud.website.startsWith('http') ? ud.website : 'https://' + ud.website;
      } else {
        upLinkEl.textContent = '';
      }
    }
    if (ud.photoURL) $('upAvatar').innerHTML = `<img src="${ud.photoURL}" alt="Avatar">`;
    else $('upAvatar').textContent = (name || 'Q')[0].toUpperCase();
    $('upFollowerCount').textContent = fSnap?.size || 0;
    $('upFollowingCount').textContent = gSnap?.size || 0;
    const isFollowing = isFollowingSnap?.exists() || false;
    const isMutual = isFollowing && (isFollowerSnap?.exists() || false);
    const canMsgViewedUser = isMutual || (!targetIsPrivate && !blockedSet.has(uid));
    $('upMsgBtn').classList.toggle('hidden', !canMsgViewedUser);
    const isRequested = reqSnap?.exists() || false;
    const isBlocked = blockedSet.has(uid);
    $('upBlockBtn').textContent = isBlocked ? 'Unblock' : 'Block';
    if (isFollowing) {
      $('upFollowWrap').innerHTML = `<button class="btn2 active-state" style="width:100%" onclick="unfollowUser('${uid}').then(()=>openUserProfile('${uid}'))">Following</button>`;
    } else if (isRequested) {
      $('upFollowWrap').innerHTML = `<button class="btn2 active-state" style="width:100%" onclick="cancelRequest('${uid}').then(()=>openUserProfile('${uid}'))">Requested</button>`;
    } else {
      $('upFollowWrap').innerHTML = `<button class="btn" style="padding:8px" onclick="followUser('${uid}').then(()=>openUserProfile('${uid}'))">Follow</button>`;
    }
    const docs = pSnap?.docs || [];
    const sorted = docs.sort((a, b) => (b.data().createdAt?.seconds || 0) - (a.data().createdAt?.seconds || 0));
    $('upPostCount').textContent = sorted.length;
    if (!isFollowing && targetIsPrivate) {
      $('upPosts').innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:32px 16px"><div style="font-size:28px;margin-bottom:8px">🔒</div><b>This Account is Private</b><div class="muted small">Follow this account to see their photos and posts.</div></div>';
    } else {
      $('upPosts').innerHTML = sorted.map(x => {
        const data = x.data();
        return data.imageData
          ? `<div class="tile" onclick="openSinglePost('${x.id}')"><img src="${data.imageData}" alt="Post"></div>`
          : `<div class="tile" onclick="openSinglePost('${x.id}')">${esc((data.caption || 'Post').slice(0, 35))}</div>`;
      }).join('') || '<div class="muted small" style="padding:20px;grid-column:1/-1;text-align:center">No posts yet.</div>';
    }
  } catch (e) {
    $('upPosts').innerHTML = `<div class="card muted">Error loading profile: ${esc(e.message)}</div>`;
  }
};

window.messageViewedUser = () => {
  if (viewedUserId) openChat(viewedUserId, viewedUserName || 'Chat');
};

window.openSinglePost = async postId => {
  const [pSnap, likeSnap] = await Promise.all([
    getDoc(doc(db, 'posts', postId)),
    getDoc(doc(db, 'posts', postId, 'likes', user.uid))
  ]);
  if (!pSnap.exists()) return;
  $('singlePostContainer').innerHTML = postHtml(postId, pSnap.data(), likeSnap.exists());
  $('postModal').classList.add('show');
};

async function loadFeed() {
  if (!user) return;
  try {
    let following = await getDocs(collection(db, 'users', user.uid, 'following'));
    let ids = [user.uid, ...following.docs.map(x => x.id)].filter(id => !blockedSet.has(id));
    let docs = [];
    for (let i = 0; i < ids.length; i += 10) {
      let batch = ids.slice(i, i + 10);
      let snap = await getDocs(query(collection(db, 'posts'), where('authorId', 'in', batch), limit(30)));
      docs.push(...snap.docs);
    }
    docs = docs.filter(d => !hiddenPostsSet.has(d.id));
    docs.sort((a, b) => (b.data().createdAt?.seconds || 0) - (a.data().createdAt?.seconds || 0));
    const authorIds = [...new Set(docs.map(d => d.data().authorId).filter(Boolean))];
    await Promise.all(authorIds.map(aid => checkUserVerifiedById(aid)));
    const htmlList = await Promise.all(docs.map(async s => {
      const likeSnap = await getDoc(doc(db, 'posts', s.id, 'likes', user.uid));
      return postHtml(s.id, s.data(), likeSnap.exists());
    }));
    $('feedList').innerHTML = htmlList.join('') || '<div style="text-align:center;padding:40px 20px"><h3>Welcome to Quickgram</h3><p class="muted small">Tap ＋ below to share your first photo or ⌕ to discover people!</p></div>';
  } catch (e) { $('feedList').innerHTML = `<div class="card muted">Feed error: ${esc(e.message)}</div>`; }
}

async function loadExplore() {
  if (!user) return;
  const grid = $('exploreGrid');
  try {
    const [usersSnap, postsSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(60))),
      getDocs(query(collection(db, 'posts'), limit(60)))
    ]);
    const publicUids = new Set(usersSnap.docs.filter(u => u.data().isPrivate === false && !blockedSet.has(u.id)).map(u => u.id));
    const explorePosts = postsSnap.docs
      .filter(p => publicUids.has(p.data().authorId))
      .sort((a, b) => (b.data().createdAt?.seconds || 0) - (a.data().createdAt?.seconds || 0))
      .slice(0, 30);

    grid.innerHTML = explorePosts.map(x => {
      const data = x.data();
      return data.imageData
        ? `<div class="tile" onclick="openSinglePost('${x.id}')"><img src="${data.imageData}" alt="Explore"></div>`
        : `<div class="tile" onclick="openSinglePost('${x.id}')">${esc((data.caption || 'Post').slice(0, 35))}</div>`;
    }).join('') || '<div class="muted small" style="grid-column:1/-1;text-align:center;padding:24px">No public posts yet.</div>';
  } catch (_) {}
}

window.toggleSavePost = async id => {
  if (!user) return;
  const ref = doc(db, 'users', user.uid, 'saved', id);
  const btns = document.querySelectorAll(`[data-save="${id}"]`);
  if (savedSet.has(id)) {
    await deleteDoc(ref);
    savedSet.delete(id);
    btns.forEach(b => b.style.opacity = '0.45');
  } else {
    await setDoc(ref, { postId: id, savedAt: serverTimestamp() });
    savedSet.add(id);
    btns.forEach(b => b.style.opacity = '1');
  }
};

function postHtml(id, p, isLiked) {
  const isSaved = savedSet.has(id);
  const mediaHtml = p.imageData
    ? `<img src="${p.imageData}" alt="Post photo">`
    : `<div class="textcard">${esc(p.caption || '')}</div>`;
  const captionBlock = p.imageData && p.caption
    ? `<div class="caption"><b>${esc(p.authorName || 'Member')}</b> ${esc(p.caption)}</div>`
    : '';
  const locHtml = p.location ? `<div class="xs muted">${esc(p.location)}</div>` : '';
  return `<article class="post" id="post-${id}">
    <div class="posthead">
      <div style="display:flex;align-items:center;gap:10px;cursor:pointer" class="grow" onclick="$('postModal').classList.remove('show');openUserProfile('${p.authorId}')">
        ${avatarHtml(p.authorPhoto, p.authorName)}
        <div class="grow"><b style="font-size:13px">${esc(p.authorName || 'Member')}${verifiedBadgeHtml(!!verifiedUsersCache.get(p.authorId), true)}</b>${locHtml}</div>
      </div>
      <button class="h-btn" style="font-size:20px;font-weight:700" onclick="openPostOptions('${id}')">⋮</button>
    </div>
    <div class="postimg" ondblclick="triggerHeartBurst(this);likePost('${id}', true)">${mediaHtml}</div>
    <div class="actions">
      <button data-like="${id}" onclick="likePost('${id}')">${isLiked ? '❤️' : '♡'}</button>
      <button onclick="openComments('${id}')">💬</button>
      <button onclick="sharePost('${id}')">↗</button>
      <button data-save="${id}" style="margin-left:auto;opacity:${isSaved ? '1' : '0.45'}" onclick="toggleSavePost('${id}')">🔖</button>
    </div>
    <div class="caption" style="font-weight:700;font-size:13px" data-likecnt="${id}">${p.likeCount || 0} likes</div>
    ${captionBlock}
  </article>`;
}


let isCreatePostScheduled = false;

window.toggleCreatePostSchedule = () => {
  isCreatePostScheduled = !isCreatePostScheduled;
  const btn = $('schedulePostToggleBtn');
  const box = $('schedulePostFields');
  if (btn) {
    btn.textContent = isCreatePostScheduled ? 'Schedule: ON' : 'Schedule: OFF';
    btn.classList.toggle('active-state', isCreatePostScheduled);
  }
  if (box) {
    box.classList.toggle('hidden', !isCreatePostScheduled);
  }
  if (isCreatePostScheduled && $('schedulePostTimeInput') && !$('schedulePostTimeInput').value) {
    const dt = new Date(Date.now() + 3600 * 1000);
    const pad = n => String(n).padStart(2, '0');
    $('schedulePostTimeInput').value = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  }
};

window.createPost = async () => {
  if (!user) return;
  let caption = $('caption').value.trim();
  let loc = $('postLocation').value.trim();
  if (!caption && !selectedImageData) { $('postMsg').textContent = 'Select a photo or write a caption.'; return; }

  if (isCreatePostScheduled) {
    const whenVal = $('schedulePostTimeInput')?.value || '';
    if (!whenVal) { $('postMsg').textContent = 'Select date and time to schedule the post.'; return; }
    $('publishBtn').disabled = true;
    $('postMsg').textContent = 'Scheduling post...';
    try {
      const me = await getDoc(doc(db, 'users', user.uid));
      const md = me.data() || {};
      const item = {
        id: 'sched_' + Date.now(),
        authorId: user.uid,
        authorName: md.displayName || user.displayName || 'Member',
        authorPhoto: md.photoURL || user.photoURL || '',
        caption,
        location: loc,
        imageData: selectedImageData || '',
        when: whenVal.replace('T', ' '),
        scheduledAt: new Date(whenVal).getTime() || (Date.now() + 3600 * 1000),
        createdAt: Date.now()
      };
      let existing = [];
      try { existing = JSON.parse(localStorage.getItem('qg_scheduled') || '[]'); } catch (_) {}
      existing.unshift(item);
      localStorage.setItem('qg_scheduled', JSON.stringify(existing));

      $('caption').value = '';
      $('postLocation').value = '';
      clearPhoto();
      if (isCreatePostScheduled) window.toggleCreatePostSchedule();
      $('postMsg').textContent = '';
      if (typeof window.qgToast === 'function') window.qgToast('Post scheduled for ' + item.when);
      go('feed');
    } catch (e) {
      $('postMsg').textContent = e.message;
    } finally {
      $('publishBtn').disabled = false;
    }
    return;
  }

  if (!caption && !selectedImageData) { $('postMsg').textContent = 'Select a photo or write a caption.'; return; }
  $('publishBtn').disabled = true;
  $('postMsg').textContent = 'Sharing...';
  try {
    let me = await getDoc(doc(db, 'users', user.uid));
    const md = me.data() || {};
    await addDoc(collection(db, 'posts'), {
      authorId: user.uid,
      authorName: md.displayName || user.displayName || 'Member',
      authorPhoto: md.photoURL || user.photoURL || '',
      caption,
      location: loc,
      imageData: selectedImageData || '',
      likeCount: 0,
      createdAt: serverTimestamp()
    });
    $('caption').value = ''; $('postLocation').value = ''; clearPhoto(); $('postMsg').textContent = '';
    go('feed');
  } catch (e) { $('postMsg').textContent = e.message; }
  finally { $('publishBtn').disabled = false; }
};

window.deletePost = async id => {
  if (!confirm('Delete this post?')) return;
  try { await deleteDoc(doc(db, 'posts', id)); $('postModal').classList.remove('show'); loadFeed(); loadProfile(); }
  catch (e) { alert(e.message); }
};

window.likePost = async (id, onlyAdd = false) => {
  try {
    let l = doc(db, 'posts', id, 'likes', user.uid), s = await getDoc(l);
    if (s.exists()) { if (onlyAdd) return; await deleteDoc(l); }
    else { await setDoc(l, { userId: user.uid, createdAt: serverTimestamp() }); }
    let all = await getDocs(collection(db, 'posts', id, 'likes'));
    await updateDoc(doc(db, 'posts', id), { likeCount: all.size });
    document.querySelectorAll(`[data-like="${id}"]`).forEach(b => b.textContent = !s.exists() ? '❤️' : '♡');
    document.querySelectorAll(`[data-likecnt="${id}"]`).forEach(c => c.textContent = `${all.size} likes`);
  } catch (e) { alert(e.message); }
};

window.openComments = async id => {
  commentPost = id;
  let s = await getDocs(query(collection(db, 'posts', id, 'comments'), orderBy('createdAt', 'asc'), limit(50)));
  $('commentList').innerHTML = s.docs.map(x => `<p style="margin:8px 0"><b>${esc(x.data().authorName)}</b> ${esc(x.data().text)}</p>`).join('') || '<p class="muted small">No comments yet.</p>';
  $('commentModal').classList.add('show');
};

window.sendComment = async () => {
  let text = $('commentText').value.trim();
  if (!text) return;
  const btn = $('sendCommentBtn');
  if (btn) btn.disabled = true;
  try {
    let me = await getDoc(doc(db, 'users', user.uid));
    await addDoc(collection(db, 'posts', commentPost, 'comments'), { authorId: user.uid, authorName: me.data()?.displayName || 'Member', text, createdAt: serverTimestamp() });
    $('commentText').value = '';
    await openComments(commentPost);
  } finally {
    if (btn) btn.disabled = false;
  }
};

window.searchUsers = async () => {
  if (!user) return;
  let qtext = ($('searchBox').value || '').trim().toLowerCase();
  let cleanQuery = qtext.startsWith('@') ? qtext.slice(1) : qtext;
  const [usersSnap, followingSnap, sentReqSnap] = await Promise.all([
    getDocs(query(collection(db, 'users'), limit(100))),
    getDocs(collection(db, 'users', user.uid, 'following')),
    getDocs(query(collection(db, 'followRequests'), where('from', '==', user.uid)))
  ]);
  const followingSet = new Set(followingSnap.docs.map(d => d.id));
  const requestedSet = new Set(sentReqSnap.docs.map(d => d.data().to));
  const filtered = usersSnap.docs.filter(x => {
    if (x.id === user.uid || blockedSet.has(x.id)) return false;
    const ud = x.data();
    const dName = (ud.displayName || '').toLowerCase();
    const uName = (ud.username || '').toLowerCase();
    return dName.includes(qtext) || uName.includes(qtext) || (cleanQuery && uName.includes(cleanQuery));
  });
  $('usersList').innerHTML = filtered.map(x => {
    const ud = x.data();
    const isFollowing = followingSet.has(x.id);
    const isRequested = requestedSet.has(x.id);
    let btnHtml = `<button class="btn" style="width:auto;padding:7px 16px" onclick="followUser('${x.id}')">Follow</button>`;
    if (isFollowing) btnHtml = `<button class="btn2 active-state" onclick="unfollowUser('${x.id}')">Following</button>`;
    else if (isRequested) btnHtml = `<button class="btn2 active-state" onclick="cancelRequest('${x.id}')">Requested</button>`;
    const subText = ud.username ? '@' + ud.username + (ud.bio ? ' • ' + ud.bio : '') : (ud.bio || 'Quickgram');
    return `<div class="row">
      <div style="display:flex;align-items:center;gap:10px;min-width:0;cursor:pointer" class="grow" onclick="openUserProfile('${x.id}')">
        ${avatarHtml(ud.photoURL, ud.displayName)}
        <div class="grow">
          <b>${esc(ud.displayName || 'Member')}</b>
          <div class="muted small" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(subText)}</div>
        </div>
      </div>
      ${btnHtml}
    </div>`;
  }).join('') || '<div class="muted small" style="padding:14px">No users found.</div>';
};

window.togglePrivacy = async () => {
  if (!user) return;
  try {
    const uRef = doc(db, 'users', user.uid);
    const snap = await getDoc(uRef);
    const currentPrivate = snap.data()?.isPrivate !== false;
    await updateDoc(uRef, { isPrivate: !currentPrivate });
    await loadProfile();
  } catch (e) { alert(e.message); }
};

window.followUser = async uid => {
  try {
    const [meSnap, targetSnap] = await Promise.all([getDoc(doc(db, 'users', user.uid)), getDoc(doc(db, 'users', uid))]);
    const targetIsPrivate = targetSnap.data()?.isPrivate !== false;
    if (!targetIsPrivate) {
      await setDoc(doc(db, 'users', uid, 'followers', user.uid), { uid: user.uid, createdAt: serverTimestamp() });
      await setDoc(doc(db, 'users', user.uid, 'following', uid), { uid, createdAt: serverTimestamp() });
    } else {
      const md = meSnap.data() || {};
      await setDoc(doc(db, 'followRequests', uid + '_' + user.uid), {
        from: user.uid,
        fromName: md.displayName || user.displayName || 'Member',
        fromPhoto: md.photoURL || user.photoURL || '',
        to: uid,
        createdAt: serverTimestamp()
      });
    }
    searchUsers(); loadProfile();
  } catch (e) { alert(e.message); }
};

window.cancelRequest = async uid => {
  try { await deleteDoc(doc(db, 'followRequests', uid + '_' + user.uid)); searchUsers(); }
  catch (e) { alert(e.message); }
};

window.unfollowUser = async uid => {
  if (!confirm('Unfollow this user?')) return;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'following', uid));
    await deleteDoc(doc(db, 'users', uid, 'followers', user.uid));
    searchUsers(); loadProfile();
  } catch (e) { alert(e.message); }
};

window.toggleBlockViewedUser = async () => {
  if (!viewedUserId) return;
  const isBlocked = blockedSet.has(viewedUserId);
  if (isBlocked) {
    await deleteDoc(doc(db, 'users', user.uid, 'blocked', viewedUserId));
    blockedSet.delete(viewedUserId);
    alert('User unblocked.');
  } else {
    if (!confirm('Block this account?')) return;
    const uSnap = await getDoc(doc(db, 'users', viewedUserId));
    await setDoc(doc(db, 'users', user.uid, 'blocked', viewedUserId), { uid: viewedUserId, displayName: uSnap.data()?.displayName || 'Member', createdAt: serverTimestamp() });
    await deleteDoc(doc(db, 'users', user.uid, 'following', viewedUserId)).catch(() => {});
    await deleteDoc(doc(db, 'users', viewedUserId, 'followers', user.uid)).catch(() => {});
    blockedSet.add(viewedUserId);
    alert('User blocked.');
  }
  openUserProfile(viewedUserId);
};

window.showBlocked = async () => {
  const snap = await getDocs(collection(db, 'users', user.uid, 'blocked'));
  $('blockedList').innerHTML = snap.docs.map(d => `<div class="row"><span>${esc(d.data().displayName || 'Member')}</span><button class="btn2" onclick="unblockFromList('${d.id}')">Unblock</button></div>`).join('') || '<p class="muted small">No blocked accounts.</p>';
  $('blockedModal').classList.add('show');
};

window.unblockFromList = async uid => {
  await deleteDoc(doc(db, 'users', user.uid, 'blocked', uid));
  blockedSet.delete(uid);
  showBlocked();
};

async function loadRequests() {
  if (!user) return;
  let s = await getDocs(query(collection(db, 'followRequests'), where('to', '==', user.uid)));
  $('notifBadge')?.classList.toggle('hidden', s.empty);

  const items = await Promise.all(s.docs.map(async x => {
    const d = x.data();
    let senderName = d.fromName, senderPhoto = d.fromPhoto || '';
    if (!senderName) {
      const uSnap = await getDoc(doc(db, 'users', d.from));
      senderName = uSnap.data()?.displayName || 'Member';
      senderPhoto = uSnap.data()?.photoURL || '';
    }
    return `<div class="row">
      <div style="display:flex;align-items:center;gap:10px;cursor:pointer" onclick="openUserProfile('${d.from}')">
        ${avatarHtml(senderPhoto, senderName)}
        <div><b>${esc(senderName)}</b><div class="muted small">requested to follow you</div></div>
      </div>
      <div style="display:flex;gap:6px">
        <button class="btn" style="width:auto;padding:7px 14px" onclick="acceptRequest('${x.id}','${d.from}')">Confirm</button>
        <button class="btn2" onclick="declineRequest('${x.id}')">Delete</button>
      </div>
    </div>`;
  }));
  $('requests').innerHTML = items.join('') || '<div class="muted small" style="padding:12px 16px">No pending follow requests.</div>';
}

async function loadActivity() {
  if (!user) return;
  const fSnap = await getDocs(collection(db, 'users', user.uid, 'followers'));
  const recent = fSnap.docs.slice(0, 15);
  const html = await Promise.all(recent.map(async d => {
    const uSnap = await getDoc(doc(db, 'users', d.id));
    const ud = uSnap.data() || {};
    return `<div class="row" style="cursor:pointer" onclick="openUserProfile('${d.id}')">
      <div style="display:flex;align-items:center;gap:10px">${avatarHtml(ud.photoURL, ud.displayName)}<div><b>${esc(ud.displayName || 'Member')}</b> <span class="muted">started following you.</span></div></div>
    </div>`;
  }));
  $('activityFeed').innerHTML = html.join('') || '<div class="muted small" style="padding:12px 16px">No recent activity.</div>';
}

window.acceptRequest = async (id, from) => {
  await setDoc(doc(db, 'users', user.uid, 'followers', from), { uid: from, createdAt: serverTimestamp() });
  await setDoc(doc(db, 'users', from, 'following', user.uid), { uid: user.uid, createdAt: serverTimestamp() });
  await deleteDoc(doc(db, 'followRequests', id));
  loadRequests(); loadProfile();
};

window.declineRequest = async id => {
  await deleteDoc(doc(db, 'followRequests', id));
  loadRequests();
};

window.reportPost = async id => {
  let reason = prompt('Why are you reporting this post?');
  if (!reason) return;
  await addDoc(collection(db, 'reports'), { reporterId: user.uid, postId: id, reason: reason.slice(0, 300), createdAt: serverTimestamp(), status: 'open' });
  alert('Thanks for letting us know.');
};

window.reportPrompt = async () => {
  let reason = prompt('Describe the problem:');
  if (reason) await addDoc(collection(db, 'reports'), { reporterId: user.uid, reason: reason.slice(0, 300), createdAt: serverTimestamp(), status: 'open' });
};

window.sharePost = id => {
  let url = location.href + '#post-' + id;
  if (navigator.share) navigator.share({ title: 'Quickgram post', url });
  else alert('Post link: ' + url);
};

let currentInboxTab = 'primary';
let inboxSelectMode = false;
let selectedChatIds = new Set();
let allInboxThreads = [];
let messageRequestThreads = [];
let mutualFriendsCache = [];
let activeChatMeta = { isGroup: false, otherUid: '', name: '', members: [], theme: 'default', nickname: '' };
let activeCallDocId = null;
let activeCallUnsub = null;
let localCallStream = null;
let callMicEnabled = true;
let callCamEnabled = true;
let callTimerInterval = null;
let callSeconds = 0;

function getLocalChatPrefsMap() {
  try {
    return JSON.parse(localStorage.getItem('qg_chat_prefs_' + (user?.uid || 'anon')) || '{}');
  } catch (_) { return {}; }
}

function saveLocalChatPrefsMap(mapObj) {
  try {
    localStorage.setItem('qg_chat_prefs_' + (user?.uid || 'anon'), JSON.stringify(mapObj || {}));
  } catch (_) {}
}

async function loadChatPrefsMap() {
  const localMap = getLocalChatPrefsMap();
  if (!user) return localMap;
  try {
    const snap = await getDocs(collection(db, 'users', user.uid, 'chatFolders'));
    const merged = { ...localMap };
    snap.docs.forEach(d => {
      merged[d.id] = { ...(merged[d.id] || {}), ...d.data() };
    });
    saveLocalChatPrefsMap(merged);
    return merged;
  } catch (_) {
    return localMap;
  }
}

async function setChatPref(chatId, patchObj) {
  if (!chatId) return;
  const localMap = getLocalChatPrefsMap();
  localMap[chatId] = { ...(localMap[chatId] || {}), ...patchObj };
  saveLocalChatPrefsMap(localMap);
  if (user) {
    try {
      await setDoc(doc(db, 'users', user.uid, 'chatFolders', chatId), {
        ...patchObj,
        updatedAt: serverTimestamp()
      }, { merge: true });
    } catch (_) {}
  }
}

let activeHoldChatThread = null;

window.closeChatRowActionModal = () => {
  activeHoldChatThread = null;
  $('chatRowActionModal')?.classList.remove('show');
};

window.openChatRowActionMenu = thread => {
  if (!thread || !thread.chatId) return;
  activeHoldChatThread = thread;
  const currentFolder = thread.folder || 'primary';
  let html = '';
  if (currentFolder !== 'general') {
    html += `<div class="ig-mitem" onclick="moveActiveHoldChatTo('general')"><span>📥</span><span><b>Move to General</b></span></div>`;
  }
  if (currentFolder !== 'primary') {
    html += `<div class="ig-mitem" onclick="moveActiveHoldChatTo('primary')"><span>💬</span><span><b>Move to Primary</b></span></div>`;
  }
  html += `<div class="ig-mitem danger" onclick="deleteActiveHoldChatRow()"><span>🗑</span><span><b>Delete Chat</b></span></div>`;

  $('chatRowActionTitle').textContent = thread.name || 'Chat options';
  $('chatRowActionBody').innerHTML = html;
  $('chatRowActionModal')?.classList.add('show');
};

window.moveActiveHoldChatTo = async targetFolder => {
  const t = activeHoldChatThread;
  closeChatRowActionModal();
  if (!t || !t.chatId) return;
  await setChatPref(t.chatId, { folder: targetFolder, deleted: false });
  allInboxThreads = allInboxThreads.map(item =>
    item.chatId === t.chatId ? { ...item, folder: targetFolder } : item
  );
  renderInboxThreads();
};

window.deleteActiveHoldChatRow = async () => {
  const t = activeHoldChatThread;
  closeChatRowActionModal();
  if (!t || !t.chatId) return;
  await setChatPref(t.chatId, { deleted: true });
  allInboxThreads = allInboxThreads.filter(item => item.chatId !== t.chatId);
  renderInboxThreads();
};

function attachHoldToChatRow(rowEl, thread) {
  let pressTimer = null;
  let moved = false;

  const startPress = () => {
    moved = false;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => {
      if (!moved) openChatRowActionMenu(thread);
    }, 450);
  };

  const cancelPress = () => {
    clearTimeout(pressTimer);
  };

  rowEl.addEventListener('pointerdown', startPress);
  rowEl.addEventListener('pointermove', () => { moved = true; cancelPress(); });
  rowEl.addEventListener('pointerup', cancelPress);
  rowEl.addEventListener('pointercancel', cancelPress);
  rowEl.addEventListener('contextmenu', e => {
    e.preventDefault();
    cancelPress();
    openChatRowActionMenu(thread);
  });
}

async function getMutualFriendsList() {
  if (!user) return [];
  const [followingSnap, followersSnap] = await Promise.all([
    getDocs(collection(db, 'users', user.uid, 'following')),
    getDocs(collection(db, 'users', user.uid, 'followers'))
  ]);
  const followerIds = new Set(followersSnap.docs.map(d => d.id));
  const mutualIds = followingSnap.docs.map(d => d.id).filter(id => followerIds.has(id) && !blockedSet.has(id));
  const friends = await Promise.all(mutualIds.map(async uid => {
    const uSnap = await getDoc(doc(db, 'users', uid));
    const ud = uSnap.data() || {};
    return {
      uid,
      name: ud.displayName || 'Member',
      username: ud.username || '',
      photoURL: ud.photoURL || ''
    };
  }));
  mutualFriendsCache = friends;
  return friends;
}

async function loadFriendsNotesBar(friends) {
  const bar = $('friendsNotesBar');
  if (!bar || !user) return;
  try {
    const meSnap = await getDoc(doc(db, 'users', user.uid));
    const md = meSnap.data() || {};
    const myPhoto = md.photoURL || user.photoURL || '';
    const myName = md.displayName || user.displayName || 'You';

    const now = Date.now();
    const myNoteSnap = await getDoc(doc(db, 'notes', user.uid));
    const myNoteData = (myNoteSnap.exists() && (myNoteSnap.data().expiresAt || 0) > now) ? myNoteSnap.data() : null;

    let html = `
      <div class="note-item ${myNoteData ? 'has-note' : ''}" onclick="openMyNoteEditor()">
        <div class="note-bubble">${esc(myNoteData?.text || 'Note...')}</div>
        <div class="note-av">${myPhoto ? `<img src="${myPhoto}" alt="You">` : esc(myName[0].toUpperCase())}</div>
        <div class="note-name">Your note</div>
      </div>`;

    const friendNotes = await Promise.all((friends || []).map(async f => {
      try {
        const nSnap = await getDoc(doc(db, 'notes', f.uid));
        if (nSnap.exists() && (nSnap.data().expiresAt || 0) > now) {
          return { friend: f, note: nSnap.data() };
        }
      } catch (_) {}
      return null;
    }));

    friendNotes.filter(Boolean).forEach(({ friend, note }) => {
      html += `
        <div class="note-item has-note" onclick="viewFriendNote('${friend.uid}', '${esc(friend.name).replace(/'/g, "\'")}', '${esc(note.text || '').replace(/'/g, "\'")}')">
          <div class="note-bubble">${esc(note.text || '')}</div>
          <div class="note-av">${friend.photoURL ? `<img src="${friend.photoURL}" alt="${esc(friend.name)}">` : esc(friend.name[0].toUpperCase())}</div>
          <div class="note-name">${esc(friend.name)}</div>
        </div>`;
    });

    bar.innerHTML = html;
  } catch (_) {}
}

window.openMyNoteEditor = async () => {
  const snap = await getDoc(doc(db, 'notes', user.uid));
  const existing = (snap.exists() && (snap.data().expiresAt || 0) > Date.now()) ? (snap.data().text || '') : '';
  $('noteModalTitle').textContent = 'Share a 24h Note (Friends only)';
  $('noteModalBody').innerHTML = `
    <input id="myNoteInput" class="field" maxlength="60" value="${esc(existing)}" placeholder="Share what's on your mind (up to 60 chars)...">
    <div style="display:flex;gap:8px;margin-top:8px">
      ${existing ? `<button class="btn2 btn-danger" style="flex:1" onclick="deleteMyNote()">Delete Note</button>` : ''}
      <button class="btn" style="flex:2" onclick="saveMyNote()">Share Note</button>
    </div>`;
  $('noteModal').classList.add('show');
};

window.saveMyNote = async () => {
  const text = $('myNoteInput')?.value.trim() || '';
  if (!text) { alert('Write a short note first.'); return; }
  await setDoc(doc(db, 'notes', user.uid), {
    uid: user.uid,
    text,
    expiresAt: Date.now() + 24 * 60 * 60 * 1000,
    createdAt: serverTimestamp()
  });
  $('noteModal').classList.remove('show');
  await loadFriendsNotesBar(mutualFriendsCache);
};

window.deleteMyNote = async () => {
  await deleteDoc(doc(db, 'notes', user.uid));
  $('noteModal').classList.remove('show');
  await loadFriendsNotesBar(mutualFriendsCache);
};

window.viewFriendNote = (uid, name, text) => {
  $('noteModalTitle').textContent = `${name}'s Note`;
  $('noteModalBody').innerHTML = `
    <div style="padding:14px;border-radius:14px;background:#242424;color:#fff;font-size:15px;margin-bottom:12px">"${esc(text)}"</div>
    <div style="display:flex;gap:8px">
      <input id="noteQuickReplyInp" class="field" style="margin:0;flex:1" maxlength="200" placeholder="Reply to ${esc(name)}'s note...">
      <button class="btn" style="width:auto;padding:0 16px" onclick="replyToFriendNote('${uid}', '${esc(name).replace(/'/g, "\'")}', '${esc(text).replace(/'/g, "\'")}')">Send</button>
    </div>`;
  $('noteModal').classList.add('show');
};

window.replyToFriendNote = async (uid, name, noteText) => {
  const rep = $('noteQuickReplyInp')?.value.trim();
  if (!rep) return;
  const cid = [user.uid, uid].sort().join('_');
  await addDoc(collection(db, 'chats', cid, 'messages'), {
    senderId: user.uid,
    text: `Replied to note "${noteText}": ${rep}`,
    seen: false,
    hiddenFor: [],
    createdAt: serverTimestamp()
  });
  $('noteModal').classList.remove('show');
  openChat(uid, name);
};

window.switchInboxTab = tab => {
  currentInboxTab = tab;
  ['primary', 'groups', 'requests', 'general'].forEach(t => {
    $('itab-' + t)?.classList.toggle('active', t === tab);
  });
  renderInboxThreads();
};

window.toggleInboxSelectMode = () => {
  inboxSelectMode = !inboxSelectMode;
  selectedChatIds.clear();
  const bar = $('inboxSelectBar');
  if (bar) bar.classList.toggle('hidden', !inboxSelectMode);
  if ($('inboxSelectedCount')) $('inboxSelectedCount').textContent = '0 selected';
  renderInboxThreads();
};

window.toggleSelectChatRow = chatId => {
  if (selectedChatIds.has(chatId)) selectedChatIds.delete(chatId);
  else selectedChatIds.add(chatId);
  if ($('inboxSelectedCount')) $('inboxSelectedCount').textContent = `${selectedChatIds.size} selected`;
  renderInboxThreads();
};

window.bulkDeleteSelectedChats = async () => {
  if (!selectedChatIds.size) return;
  const ids = [...selectedChatIds];
  for (const cid of ids) {
    await setChatPref(cid, { deleted: true });
  }
  allInboxThreads = allInboxThreads.filter(t => !selectedChatIds.has(t.chatId));
  toggleInboxSelectMode();
};

window.filterInboxChats = () => renderInboxThreads();

window.acceptMessageRequest = async (chatId, otherUid, otherName, otherPhoto = '') => {
  await setChatPref(chatId, { folder: 'primary', deleted: false, requestAccepted: true });
  const reqItem = messageRequestThreads.find(r => r.chatId === chatId);
  messageRequestThreads = messageRequestThreads.filter(r => r.chatId !== chatId);
  allInboxThreads.unshift({
    chatId,
    isGroup: false,
    isRequest: false,
    folder: 'primary',
    otherUid,
    name: otherName || reqItem?.name || 'Member',
    photoURL: otherPhoto || reqItem?.photoURL || '',
    members: [user.uid, otherUid]
  });
  switchInboxTab('primary');
  openChat(otherUid, otherName || reqItem?.name || 'Member', otherPhoto || reqItem?.photoURL || '');
};

window.deleteMessageRequest = async chatId => {
  await setChatPref(chatId, { deleted: true });
  messageRequestThreads = messageRequestThreads.filter(r => r.chatId !== chatId);
  renderInboxThreads();
};

function renderInboxThreads() {
  const q = ($('inboxSearchInput')?.value || '').trim().toLowerCase();

  if (currentInboxTab === 'requests') {
    const reqItems = q
      ? messageRequestThreads.filter(r => (r.name || '').toLowerCase().includes(q) || (r.lastMessage || '').toLowerCase().includes(q))
      : messageRequestThreads;

    if (!reqItems.length) {
      $('chatList').innerHTML = `<div style="text-align:center;padding:36px 20px"><b>No Message Requests</b><p class="muted small">When your account is Public and someone who does not follow you sends a message, their request appears here.</p></div>`;
      return;
    }

    $('chatList').innerHTML = reqItems.map(r => `
      <div class="msg-req-card">
        <div style="display:flex;align-items:center;gap:10px;cursor:pointer" onclick="openUserProfile('${r.otherUid}')">
          ${avatarHtml(r.photoURL, r.name)}
          <div style="min-width:0;flex:1">
            <b>${esc(r.name)}</b>
            <div class="xs muted">Wants to send you a message</div>
            <div class="small" style="margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">"${esc(r.lastMessage || 'Sent a message')}"</div>
          </div>
        </div>
        <div class="msg-req-actions">
          <button class="btn" style="flex:1;padding:8px" onclick="acceptMessageRequest('${r.chatId}', '${r.otherUid}', '${esc(r.name).replace(/'/g, "\'")}', '${esc(r.photoURL || '').replace(/'/g, "\'")}')">Accept</button>
          <button class="btn2 btn-danger" style="flex:1;padding:8px" onclick="deleteMessageRequest('${r.chatId}')">Delete</button>
        </div>
      </div>`).join('');
    return;
  }

  let items = allInboxThreads.filter(t => {
    if (t.deleted) return false;
    const f = t.folder || 'primary';
    if (currentInboxTab === 'groups') return t.isGroup;
    if (currentInboxTab === 'general') return !t.isGroup && f === 'general';
    return !t.isGroup && f === 'primary';
  });
  if (q) items = items.filter(t => (t.name || '').toLowerCase().includes(q));

  if (!items.length) {
    const emptyMsg = currentInboxTab === 'groups'
      ? 'Tap ✏️ at top-right to create a Group Chat & Group Video Call.'
      : (currentInboxTab === 'general'
          ? 'Press and hold any chat row to move it to General.'
          : 'Follow friends and have them follow you back to chat & video call.');
    $('chatList').innerHTML = `<div style="text-align:center;padding:36px 20px"><b>No ${currentInboxTab === 'groups' ? 'Groups' : (currentInboxTab === 'general' ? 'General Chats' : 'Messages')} Yet</b><p class="muted small">${emptyMsg}</p></div>`;
    return;
  }

  $('chatList').innerHTML = items.map((t, idx) => {
    const sel = selectedChatIds.has(t.chatId);
    const clickAction = inboxSelectMode
      ? `toggleSelectChatRow('${t.chatId}')`
      : (t.isGroup
          ? `openGroupChat('${t.chatId}', '${esc(t.name).replace(/'/g, "\'")}', ${JSON.stringify(t.members || []).replace(/"/g, '&quot;')})`
          : `openChat('${t.otherUid}', '${esc(t.name).replace(/'/g, "\'")}', '${esc(t.photoURL || '').replace(/'/g, "'")}')`);
    const badge = t.isGroup ? `<span style="font-size:10px;background:#0095f6;color:#fff;padding:1px 6px;border-radius:6px;margin-left:5px">GROUP (${(t.members || []).length})</span>` : '';
    const checkBox = inboxSelectMode ? `<span style="font-size:18px;margin-right:6px">${sel ? '☑️' : '⬜'}</span>` : '';
    return `<div class="row chat-thread-row" data-tidx="${idx}" style="cursor:pointer;${sel ? 'background:rgba(0,149,246,0.14)' : ''}" onclick="${clickAction}">
      <div style="display:flex;align-items:center;gap:12px;min-width:0">
        ${checkBox}
        ${avatarHtml(t.photoURL, t.name)}
        <div style="min-width:0">
          <div style="display:flex;align-items:center"><b>${esc(t.name)}</b>${badge}</div>
          <div class="muted small">${t.isGroup ? 'Group chat • Hold for options' : 'Hold for Primary/General/Delete'}</div>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:10px">
        <span style="font-size:18px" onclick="event.stopPropagation();${t.isGroup ? `openGroupChat('${t.chatId}', '${esc(t.name).replace(/'/g, "\'")}', ${JSON.stringify(t.members || []).replace(/"/g, '&quot;')});startCall('video')` : `openChat('${t.otherUid}', '${esc(t.name).replace(/'/g, "\'")}', '${esc(t.photoURL || '').replace(/'/g, "'")}');startCall('video')`}" title="Video Call">📹</span>
      </div>
    </div>`;
  }).join('');

  $('chatList').querySelectorAll('.chat-thread-row[data-tidx]').forEach(rowEl => {
    const idx = Number(rowEl.getAttribute('data-tidx'));
    const t = items[idx];
    if (t) attachHoldToChatRow(rowEl, t);
  });
}

async function loadChats() {
  if (!user) return;
  $('inboxBadge')?.classList.add('hidden');
  $('chatList').innerHTML = '<div class="muted small" style="padding:16px">Loading messages...</div>';
  try {
    const [meSnap, prefsMap, followingSnap, followersSnap] = await Promise.all([
      getDoc(doc(db, 'users', user.uid)),
      loadChatPrefsMap(),
      getDocs(collection(db, 'users', user.uid, 'following')),
      getDocs(collection(db, 'users', user.uid, 'followers'))
    ]);
    const md = meSnap.data() || {};
    const myIsPublic = md.isPrivate === false;
    if ($('inboxUsernameHdr')) $('inboxUsernameHdr').textContent = md.username ? `@${md.username}` : (md.displayName || 'Messages');

    const followingIds = new Set(followingSnap.docs.map(d => d.id));
    const followerIds = new Set(followersSnap.docs.map(d => d.id));
    const friends = await getMutualFriendsList();
    await loadFriendsNotesBar(friends);

    const directThreads = friends
      .map(f => {
        const cid = [user.uid, f.uid].sort().join('_');
        const pref = prefsMap[cid] || {};
        return {
          chatId: cid,
          isGroup: false,
          isRequest: false,
          folder: pref.folder || 'primary',
          deleted: !!pref.deleted,
          otherUid: f.uid,
          name: f.name,
          photoURL: f.photoURL,
          members: [user.uid, f.uid]
        };
      })
      .filter(t => !t.deleted);

    // Discover incoming message requests when my account is Public from non-mutual users
    const foundRequests = [];
    if (myIsPublic) {
      try {
        const usersSnap = await getDocs(query(collection(db, 'users'), limit(60)));
        const candidateUsers = usersSnap.docs
          .filter(d => d.id !== user.uid && !blockedSet.has(d.id) && !(followingIds.has(d.id) && followerIds.has(d.id)));

        for (const uDoc of candidateUsers) {
          const otherUid = uDoc.id;
          const cid = [user.uid, otherUid].sort().join('_');
          const pref = prefsMap[cid] || {};
          if (pref.deleted || pref.requestAccepted) continue;

          try {
            const mSnap = await getDocs(query(collection(db, 'chats', cid, 'messages'), orderBy('createdAt', 'desc'), limit(5)));
            const incomingMsg = mSnap.docs.map(x => x.data()).find(m => m.senderId === otherUid);
            if (incomingMsg) {
              const ud = uDoc.data() || {};
              foundRequests.push({
                chatId: cid,
                isGroup: false,
                isRequest: true,
                otherUid,
                name: ud.displayName || 'Member',
                photoURL: ud.photoURL || '',
                lastMessage: incomingMsg.text || (incomingMsg.imageData ? '📷 Sent a photo' : 'Sent a message')
              });
            }
          } catch (_) {}
        }
      } catch (_) {}
    }
    messageRequestThreads = foundRequests;

    let groupThreads = [];
    try {
      const gSnap = await getDocs(query(collection(db, 'groupChats'), where('members', 'array-contains', user.uid), limit(30)));
      groupThreads = gSnap.docs
        .map(d => {
          const gd = d.data();
          const pref = prefsMap[d.id] || {};
          return {
            chatId: d.id,
            isGroup: true,
            isRequest: false,
            folder: pref.folder || 'primary',
            deleted: !!pref.deleted,
            otherUid: '',
            name: gd.name || 'Friends Group',
            photoURL: '',
            members: gd.members || []
          };
        })
        .filter(t => !t.deleted);
    } catch (_) {}

    allInboxThreads = [...groupThreads, ...directThreads];
    renderInboxThreads();
  } catch (e) { $('chatList').innerHTML = `<div class="card muted">Error: ${esc(e.message)}</div>`; }
}

window.openNewChatComposer = async () => {
  const friends = mutualFriendsCache.length ? mutualFriendsCache : await getMutualFriendsList();
  window._composerPickedUids = new Set();
  $('groupNameInput').value = '';
  const list = $('newChatFriendsList');
  if (!friends.length) {
    list.innerHTML = '<div class="muted small" style="padding:14px;text-align:center">Follow friends and have them follow you back first.</div>';
  } else {
    list.innerHTML = friends.map(f => `
      <div class="row" style="cursor:pointer" id="cmp-row-${f.uid}" onclick="toggleComposerFriend('${f.uid}')">
        <div style="display:flex;align-items:center;gap:10px">
          ${avatarHtml(f.photoURL, f.name)}
          <div><b>${esc(f.name)}</b>${f.username ? `<div class="muted small">@${esc(f.username)}</div>` : ''}</div>
        </div>
        <span id="cmp-chk-${f.uid}" style="font-size:18px">⬜</span>
      </div>`).join('');
  }
  $('newChatModal').classList.add('show');
};

window.toggleComposerFriend = uid => {
  const s = window._composerPickedUids || new Set();
  if (s.has(uid)) s.delete(uid);
  else s.add(uid);
  window._composerPickedUids = s;
  const chk = $('cmp-chk-' + uid);
  if (chk) chk.textContent = s.has(uid) ? '☑️' : '⬜';
};

window.confirmNewChatOrGroup = async () => {
  const picked = Array.from(window._composerPickedUids || []);
  if (!picked.length) { alert('Select at least 1 friend.'); return; }
  $('newChatModal').classList.remove('show');
  if (picked.length === 1 && !$('groupNameInput').value.trim()) {
    const f = mutualFriendsCache.find(x => x.uid === picked[0]);
    openChat(picked[0], f?.name || 'Friend', f?.photoURL || '');
    return;
  }
  const gName = $('groupNameInput').value.trim() || 'Friends Group';
  const members = Array.from(new Set([user.uid, ...picked]));
  const ref = await addDoc(collection(db, 'groupChats'), {
    name: gName,
    members,
    createdBy: user.uid,
    createdAt: serverTimestamp()
  });
  openGroupChat(ref.id, gName, members);
};

// =========================================================================
// SINGLE-MESSAGE LONG-PRESS MENU (Unsend if Unseen, Delete for everyone, Delete for me)
// =========================================================================
let messagesCacheMap = new Map();
let activeHoldMsgId = null;

window.closeMsgActionModal = () => {
  activeHoldMsgId = null;
  $('msgActionModal')?.classList.remove('show');
};

window.openMessageActionMenu = msgId => {
  const m = messagesCacheMap.get(msgId);
  if (!m || !user) return;
  activeHoldMsgId = msgId;
  const isMe = m.senderId === user.uid;
  const isSeen = !!m.seen;

  let itemsHtml = '';
  if (isMe) {
    if (!isSeen) {
      itemsHtml += `<div class="ig-mitem danger" onclick="executeMessageAction('unsend','${msgId}')"><span>↩️</span><span><b>Unsend</b></span></div>`;
    }
    itemsHtml += `<div class="ig-mitem danger" onclick="executeMessageAction('delete_everyone','${msgId}')"><span>🗑</span><span><b>Delete for everyone</b></span></div>`;
    itemsHtml += `<div class="ig-mitem" onclick="executeMessageAction('delete_me','${msgId}')"><span>🙈</span><span>Delete for me</span></div>`;
  } else {
    itemsHtml += `<div class="ig-mitem" onclick="toggleChatHeart('${msgId}', ${!!m.liked});closeMsgActionModal()"><span>${m.liked ? '💔' : '❤️'}</span><span>${m.liked ? 'Remove heart' : 'Heart message'}</span></div>`;
    itemsHtml += `<div class="ig-mitem danger" onclick="executeMessageAction('delete_me','${msgId}')"><span>🗑</span><span>Delete for me</span></div>`;
  }

  $('msgActionTitle').textContent = isMe ? (isSeen ? 'Seen message options' : 'Unseen message options') : 'Message options';
  $('msgActionBody').innerHTML = itemsHtml;
  $('msgActionModal').classList.add('show');
};

window.executeMessageAction = async (action, msgId) => {
  closeMsgActionModal();
  if (!activeChatId || !msgId) return;
  const msgRef = doc(db, 'chats', activeChatId, 'messages', msgId);
  try {
    if (action === 'unsend' || action === 'delete_everyone') {
      await deleteDoc(msgRef);
    } else if (action === 'delete_me') {
      const m = messagesCacheMap.get(msgId) || {};
      const nextHidden = Array.from(new Set([...(m.hiddenFor || []), user.uid]));
      await updateDoc(msgRef, { hiddenFor: nextHidden });
    }
  } catch (e) {
    alert(e.message);
  }
};

function attachHoldToMessageEl(el, msgId, isMe, currentLiked) {
  let pressTimer = null;
  let moved = false;

  const startPress = () => {
    moved = false;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => {
      if (!moved) openMessageActionMenu(msgId);
    }, 450);
  };

  const cancelPress = () => {
    clearTimeout(pressTimer);
  };

  el.addEventListener('pointerdown', startPress);
  el.addEventListener('pointermove', () => { moved = true; cancelPress(); });
  el.addEventListener('pointerup', cancelPress);
  el.addEventListener('pointercancel', cancelPress);
  el.addEventListener('contextmenu', e => {
    e.preventDefault();
    cancelPress();
    openMessageActionMenu(msgId);
  });

  if (!isMe) {
    el.addEventListener('dblclick', () => toggleChatHeart(msgId, currentLiked));
  }
}


let chatVanishMode = false;
let vanishSeenMsgIds = new Set();

window.toggleChatVanishMode = (forceState = null) => {
  chatVanishMode = (typeof forceState === 'boolean') ? forceState : !chatVanishMode;
  const banner = $('vanishModeBanner');
  if (banner) banner.classList.toggle('hidden', !chatVanishMode);
  const msgInp = $('messageText');
  if (msgInp) {
    msgInp.placeholder = chatVanishMode ? '👻 Vanish message...' : 'Message...';
  }
  if (typeof window.qgToast === 'function') {
    window.qgToast(chatVanishMode ? '👻 Vanish Mode ON' : 'Vanish Mode OFF');
  }
};

async function cleanupVanishSeenMessages() {
  if (!chatVanishMode || !activeChatId || !vanishSeenMsgIds.size) {
    vanishSeenMsgIds.clear();
    return;
  }
  const ids = [...vanishSeenMsgIds];
  vanishSeenMsgIds.clear();
  for (const mid of ids) {
    try {
      await deleteDoc(doc(db, 'chats', activeChatId, 'messages', mid));
    } catch (_) {}
  }
}

(function attachChatSwipeUpForVanish() {
  let startY = 0;
  let startTime = 0;
  let tracking = false;

  document.addEventListener('touchstart', e => {
    const chatSec = $('chat');
    if (!chatSec || !chatSec.classList.contains('active')) return;
    if (!e.touches || e.touches.length !== 1) return;
    const t = e.touches[0];
    // Start near bottom area of chat screen
    if (t.clientY > window.innerHeight * 0.62) {
      startY = t.clientY;
      startTime = Date.now();
      tracking = true;
    } else {
      tracking = false;
    }
  }, { passive: true });

  document.addEventListener('touchend', e => {
    if (!tracking) return;
    tracking = false;
    const chatSec = $('chat');
    if (!chatSec || !chatSec.classList.contains('active')) return;
    const t = e.changedTouches?.[0];
    if (!t) return;
    const dy = startY - t.clientY;
    const dt = Date.now() - startTime;
    if (dy > 110 && dt < 700) {
      window.toggleChatVanishMode();
    }
  }, { passive: true });
})();

function bindMessagesStream(chatId) {
  if (chatUnsub) chatUnsub();
  messagesCacheMap.clear();
  const q = query(collection(db, 'chats', chatId, 'messages'), orderBy('createdAt', 'asc'), limit(120));
  chatUnsub = onSnapshot(q, snap => {
    const box = $('messages');
    if (!box) return;
    const visibleDocs = [];

    snap.docs.forEach(d => {
      const m = d.data();
      messagesCacheMap.set(d.id, m);

      if (m.senderId !== user.uid && !m.seen) {
        updateDoc(doc(db, 'chats', chatId, 'messages', d.id), { seen: true }).catch(() => {});
        if (chatVanishMode) vanishSeenMsgIds.add(d.id);
      } else if (chatVanishMode && m.seen) {
        vanishSeenMsgIds.add(d.id);
      }

      if (Array.isArray(m.hiddenFor) && m.hiddenFor.includes(user.uid)) return;
      visibleDocs.push({ id: d.id, ...m });
    });

    if (!visibleDocs.length) {
      box.innerHTML = '<div class="muted small" style="text-align:center;margin-top:20px">Say hi 👋 • Tap 📹 above for Video Call</div>';
      return;
    }

    box.innerHTML = visibleDocs.map(m => {
      const isMe = m.senderId === user.uid;
      const cls = isMe ? 'me' : 'them';
      const senderTag = (!isMe && activeChatMeta.isGroup && m.senderName) ? `<div class="xs" style="font-weight:700;opacity:0.75;margin-bottom:2px">${esc(m.senderName)}</div>` : '';
      const imgTag = m.imageData ? `<img src="${m.imageData}" alt="Chat photo">` : '';
      const heartTag = m.liked ? `<div class="msg-meta">❤️</div>` : '';
      return `<div class="msg ${cls}" data-msgid="${m.id}">${senderTag}${imgTag}${esc(m.text || '')}${heartTag}</div>`;
    }).join('');

    box.querySelectorAll('.msg[data-msgid]').forEach(el => {
      const mid = el.getAttribute('data-msgid');
      const m = messagesCacheMap.get(mid);
      if (m) attachHoldToMessageEl(el, mid, m.senderId === user.uid, !!m.liked);
    });

    box.scrollTop = box.scrollHeight;
  });
}

window.openChat = (otherUid, otherName, otherPhoto = '') => {
  activeChatId = [user.uid, otherUid].sort().join('_');
  activeChatMeta = { isGroup: false, otherUid, name: otherName, members: [user.uid, otherUid], theme: 'default', nickname: '' };
  $('chatTitle').textContent = otherName;
  checkUserVerifiedById(otherUid).then(isV => {
    if (activeChatMeta.otherUid === otherUid && $('chatTitle')) {
      $('chatTitle').innerHTML = `${esc(otherName)}${verifiedBadgeHtml(isV, true)}`;
    }
  });
  $('chatSubtitle').textContent = 'Active now • Tap for details';
  $('chatHeaderAvatar').innerHTML = otherPhoto ? `<img src="${otherPhoto}" alt="Avatar">` : esc((otherName || 'Q')[0].toUpperCase());
  $('messages').innerHTML = '<div class="muted small" style="text-align:center">Loading...</div>';
  go('chat');
  bindMessagesStream(activeChatId);
};

window.openGroupChat = (groupId, groupName, members = []) => {
  activeChatId = groupId;
  activeChatMeta = { isGroup: true, otherUid: '', name: groupName, members, theme: 'default', nickname: '' };
  $('chatTitle').textContent = groupName;
  $('chatSubtitle').textContent = `${members.length} members • Group Video Call ready`;
  $('chatHeaderAvatar').textContent = '👥';
  $('messages').innerHTML = '<div class="muted small" style="text-align:center">Loading group messages...</div>';
  go('chat');
  bindMessagesStream(activeChatId);
};

window.closeChat = () => {
  cleanupVanishSeenMessages();
  chatVanishMode = false;
  $('vanishModeBanner')?.classList.add('hidden');
  if ($('messageText')) $('messageText').placeholder = 'Message...';
  if (chatUnsub) { chatUnsub(); chatUnsub = null; }
  $('chatExtrasDrawer')?.classList.add('hidden');
  go('inbox');
};

window.toggleChatExtrasDrawer = () => {
  $('chatExtrasDrawer')?.classList.toggle('hidden');
  const box = $('messages');
  if (box) box.scrollTop = box.scrollHeight;
};

window.sendQuickHeart = async () => {
  if (!activeChatId || !user) return;
  await addDoc(collection(db, 'chats', activeChatId, 'messages'), {
    senderId: user.uid,
    senderName: user.displayName || 'Member',
    text: '❤️',
    seen: false,
    hiddenFor: [],
    createdAt: serverTimestamp()
  });
};

window.sendQuickChatLocation = async () => {
  $('chatExtrasDrawer')?.classList.add('hidden');
  if (!activeChatId || !user) return;
  let locText = '📍 Shared live location';
  if ('geolocation' in navigator) {
    try {
      const pos = await new Promise((res, rej) =>
        navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 6000 })
      );
      const lat = pos.coords.latitude.toFixed(5);
      const lng = pos.coords.longitude.toFixed(5);
      locText = `📍 Live Location (${lat}, ${lng})`;
    } catch (_) {}
  }
  await addDoc(collection(db, 'chats', activeChatId, 'messages'), {
    senderId: user.uid,
    senderName: user.displayName || 'Member',
    text: locText,
    seen: false,
    hiddenFor: [],
    createdAt: serverTimestamp()
  });
};

window.sendQuickSavedReply = async () => {
  $('chatExtrasDrawer')?.classList.add('hidden');
  if (!activeChatId || !user) return;
  await addDoc(collection(db, 'chats', activeChatId, 'messages'), {
    senderId: user.uid,
    senderName: user.displayName || 'Member',
    text: 'Hey! Join on Video Call? 📹',
    seen: false,
    hiddenFor: [],
    createdAt: serverTimestamp()
  });
};

window.openChatDetailsModal = () => {
  $('cdTitle').textContent = activeChatMeta.name || 'Chat Details';
  $('chatDetailsBody').innerHTML = `
    <div class="ig-sheet-top">
      <button class="ig-qcard" onclick="$('chatDetailsModal').classList.remove('show');startCall('audio')"><span class="ico">📞</span><span>Audio Call</span></button>
      <button class="ig-qcard" onclick="$('chatDetailsModal').classList.remove('show');startCall('video')"><span class="ico">📹</span><span>Video Call</span></button>
      <button class="ig-qcard" onclick="$('chatDetailsModal').classList.remove('show');openNewChatComposer()"><span class="ico">👥</span><span>New Group</span></button>
    </div>
    <div class="ig-mlist">
      <div class="ig-mitem" onclick="applyChatThemeColor('#1a1026')"><span>🎨</span><span>Theme: Midnight Purple</span></div>
      <div class="ig-mitem" onclick="applyChatThemeColor('#0e221b')"><span>🌿</span><span>Theme: Emerald Dark</span></div>
      <div class="ig-mitem" onclick="applyChatThemeColor('')"><span>🔄</span><span>Theme: Default</span></div>
      <div class="ig-mitem" onclick="setChatNickname()"><span>✏️</span><span>Set Nickname</span></div>
    </div>`;
  $('chatDetailsModal').classList.add('show');
};

window.applyChatThemeColor = bg => {
  const box = $('messages');
  if (box) box.style.background = bg || '';
  $('chatDetailsModal')?.classList.remove('show');
};

window.setChatNickname = () => {
  const nick = prompt('Enter nickname for this chat:', activeChatMeta.name || '');
  if (nick && nick.trim()) $('chatTitle').textContent = nick.trim();
  $('chatDetailsModal')?.classList.remove('show');
};

window.sendMessage = async () => {
  if (!activeChatId || !user) return;
  const input = $('messageText');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  try {
    await addDoc(collection(db, 'chats', activeChatId, 'messages'), {
      senderId: user.uid,
      senderName: user.displayName || 'Member',
      text,
      seen: false,
      hiddenFor: [],
      createdAt: serverTimestamp()
    });
  } catch (e) { alert(e.message); }
};

window.sendChatPhoto = event => {
  const file = event.target.files?.[0];
  if (!file || !activeChatId || !user) return;
  compressImage(file, 700, 0.68, async dataUrl => {
    try {
      await addDoc(collection(db, 'chats', activeChatId, 'messages'), {
        senderId: user.uid,
        senderName: user.displayName || 'Member',
        text: '',
        imageData: dataUrl,
        seen: false,
        hiddenFor: [],
        createdAt: serverTimestamp()
      });
    } catch (e) { alert(e.message); }
  });
  event.target.value = '';
};

// =========================================================================
// 1-ON-1 & GROUP AUDIO / VIDEO CALLING ENGINE (WebRTC + Firestore Signaling)
// =========================================================================
let callFacingMode = 'user';
let peerConnections = new Map();
let remoteStreams = new Map();
let iceCandidateSubs = [];
let sentCandidateKeys = new Set();
let answerAppliedForCall = null;
let callMediaNotice = '';
let callLocalMainView = false;
let callRingAudioCtx = null;
let callRingInterval = null;
let callNoAnswerTimer = null;
let latestActiveCallData = null;

function startCallRingbackTone() {
  stopCallRingbackTone();
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    callRingAudioCtx = new AudioCtx();
    if (callRingAudioCtx.state === 'suspended') {
      callRingAudioCtx.resume().catch(() => {});
    }
    const playBurst = () => {
      if (!callRingAudioCtx) return;
      try {
        const now = callRingAudioCtx.currentTime;
        const osc1 = callRingAudioCtx.createOscillator();
        const osc2 = callRingAudioCtx.createOscillator();
        const gain = callRingAudioCtx.createGain();
        osc1.type = 'sine';
        osc2.type = 'sine';
        osc1.frequency.setValueAtTime(440, now);
        osc2.frequency.setValueAtTime(480, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.09, now + 0.06);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(callRingAudioCtx.destination);
        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 1.2);
        osc2.stop(now + 1.2);
      } catch (_) {}
    };
    playBurst();
    callRingInterval = setInterval(playBurst, 2400);
  } catch (_) {}
}

function stopCallRingbackTone() {
  if (callRingInterval) {
    clearInterval(callRingInterval);
    callRingInterval = null;
  }
  if (callRingAudioCtx) {
    callRingAudioCtx.close().catch(() => {});
    callRingAudioCtx = null;
  }
}

function startCallNoAnswerTimeout(callId, timeoutMs = 30000) {
  clearCallNoAnswerTimeout();
  callNoAnswerTimer = setTimeout(async () => {
    stopCallRingbackTone();
    if (activeCallDocId === callId) {
      if ($('callStatusText')) $('callStatusText').textContent = 'No answer';
      await endActiveCall();
    }
  }, timeoutMs);
}

function clearCallNoAnswerTimeout() {
  if (callNoAnswerTimer) {
    clearTimeout(callNoAnswerTimer);
    callNoAnswerTimer = null;
  }
}

window.toggleCallPiPSwap = () => {
  callLocalMainView = !callLocalMainView;
  if (latestActiveCallData) {
    renderCallParticipantsGrid(latestActiveCallData);
  }
};

const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

let incomingRingActiveId = null;

function startIncomingCallListener() {
  if (!user) return;
  if (window._callListenerUnsub) window._callListenerUnsub();
  const q = query(collection(db, 'calls'), limit(25));
  window._callListenerUnsub = onSnapshot(q, snap => {
    const now = Date.now();
    const ringing = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(c => {
        if (!c || c.status !== 'ringing') return false;
        if (c.callerId === user.uid) return false;
        if (activeCallDocId === c.id) return false;
        if ((now - (c.startedAtMs || now)) >= 120000) return false;
        if (Array.isArray(c.participants) && c.participants.length > 0) {
          return c.participants.includes(user.uid);
        }
        return true;
      })
      .sort((a, b) => (b.startedAtMs || 0) - (a.startedAtMs || 0))[0];

    const banner = $('incomingCallBanner');
    if (ringing && banner) {
      const isNewRing = incomingRingActiveId !== ringing.id;
      incomingRingActiveId = ringing.id;
      window._pendingIncomingCall = ringing;
      $('incCallType').textContent = `${ringing.callType === 'video' ? '📹 INCOMING VIDEO CALL' : '📞 INCOMING AUDIO CALL'}${ringing.isGroup ? ' (GROUP)' : ''}`;
      $('incCallerName').textContent = ringing.isGroup ? `${ringing.chatName} • ${ringing.callerName}` : (ringing.callerName || 'Friend');
      banner.classList.add('show');
      if (isNewRing) {
        startCallRingbackTone();
      }
    } else {
      if (incomingRingActiveId) {
        incomingRingActiveId = null;
        stopCallRingbackTone();
      }
      if (banner) banner.classList.remove('show');
      window._pendingIncomingCall = null;
    }
  }, err => {
    console.warn('Incoming call listener error:', err);
  });
}

window.requestAllAppPermissions = async (forcePrompt = false) => {
  if (window._permsRequestedOnce && !forcePrompt) return;
  window._permsRequestedOnce = true;

  // 1. Notifications Permission (Android 13+ POST_NOTIFICATIONS & Web Notification)
  try {
    if ('Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission();
    }
  } catch (_) {}

  // 2. Native Android Bridge (if MainActivity exposes QuickgramPermissions)
  try {
    if (window.QuickgramPermissions && typeof window.QuickgramPermissions.requestAll === 'function') {
      window.QuickgramPermissions.requestAll();
    }
  } catch (_) {}

  // 3. Location Permission prompt
  try {
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(() => {}, () => {}, { timeout: 5000 });
    }
  } catch (_) {}

  // 4. Camera & Microphone initial check (on explicit prompt or first call)
  if (forcePrompt && navigator.mediaDevices?.getUserMedia) {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      s.getTracks().forEach(t => t.stop());
    } catch (_) {}
  }
};

async function setupLocalMediaForCall(isVideo) {
  callMediaNotice = '';
  try {
    if (window.QuickgramPermissions && typeof window.QuickgramPermissions.requestAll === 'function') {
      window.QuickgramPermissions.requestAll();
    }
    if (localCallStream) {
      localCallStream.getTracks().forEach(t => t.stop());
      localCallStream = null;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      callMediaNotice = 'Media devices unavailable in this browser context';
      return null;
    }
    const constraints = {
      audio: true,
      video: isVideo ? { facingMode: callFacingMode } : false
    };
    localCallStream = await navigator.mediaDevices.getUserMedia(constraints);
    localCallStream.getAudioTracks().forEach(t => { t.enabled = callMicEnabled; });
    if (isVideo) {
      localCallStream.getVideoTracks().forEach(t => { t.enabled = callCamEnabled; });
    }
    return localCallStream;
  } catch (err) {
    if (isVideo) {
      try {
        localCallStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        callCamEnabled = false;
        $('btnCallCam')?.classList.add('off');
        callMediaNotice = 'Camera unavailable • Audio connected';
        return localCallStream;
      } catch (_) {}
    }
    callMediaNotice = (err && err.name === 'NotAllowedError')
      ? 'Mic/Camera permission denied • Allow in browser/app settings'
      : 'Mic/Camera not accessible on this device';
    localCallStream = null;
    return null;
  }
}

async function createPeerConnectionFor(callId, remoteUid, isVideo) {
  if (peerConnections.has(remoteUid)) return peerConnections.get(remoteUid);
  const pc = new RTCPeerConnection(RTC_CONFIG);
  peerConnections.set(remoteUid, pc);

  if (localCallStream) {
    localCallStream.getTracks().forEach(track => {
      pc.addTrack(track, localCallStream);
    });
  }

  pc.ontrack = event => {
    const stream = event.streams?.[0] || new MediaStream([event.track]);
    remoteStreams.set(remoteUid, stream);
    attachRemoteStreamToDom(remoteUid, stream, isVideo);
  };

  pc.onicecandidate = async event => {
    if (!event.candidate || !user) return;
    const candObj = event.candidate.toJSON ? event.candidate.toJSON() : {
      candidate: event.candidate.candidate,
      sdpMid: event.candidate.sdpMid,
      sdpMLineIndex: event.candidate.sdpMLineIndex
    };
    const key = `${callId}_${remoteUid}_${candObj.candidate}`;
    if (sentCandidateKeys.has(key)) return;
    sentCandidateKeys.add(key);
    try {
      await addDoc(collection(db, 'calls', callId, 'candidates'), {
        fromUid: user.uid,
        toUid: remoteUid,
        candidate: candObj,
        createdAt: serverTimestamp()
      });
    } catch (_) {}
  };

  const candSub = onSnapshot(collection(db, 'calls', callId, 'candidates'), snap => {
    snap.docChanges().forEach(async change => {
      if (change.type !== 'added') return;
      const cd = change.doc.data();
      if (cd.fromUid === remoteUid && cd.toUid === user.uid && cd.candidate) {
        try {
          if (pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(cd.candidate));
          } else {
            pc._pendingCandidates = pc._pendingCandidates || [];
            pc._pendingCandidates.push(cd.candidate);
          }
        } catch (_) {}
      }
    });
  });
  iceCandidateSubs.push(candSub);

  return pc;
}

async function flushPendingCandidates(pc) {
  if (!pc || !pc.remoteDescription || !pc._pendingCandidates?.length) return;
  const list = [...pc._pendingCandidates];
  pc._pendingCandidates = [];
  for (const c of list) {
    try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch (_) {}
  }
}

function attachRemoteStreamToDom(remoteUid, stream, isVideo) {
  const tile = $('call-tile-' + remoteUid);
  if (!tile) return;
  let mediaEl = tile.querySelector('video, audio');
  if (isVideo) {
    if (!mediaEl || mediaEl.tagName !== 'VIDEO') {
      if (mediaEl) mediaEl.remove();
      mediaEl = document.createElement('video');
      mediaEl.autoplay = true;
      mediaEl.playsInline = true;
      mediaEl.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:1';
      tile.insertBefore(mediaEl, tile.firstChild);
    }
    mediaEl.srcObject = stream;
    mediaEl.play().catch(() => {});
  } else {
    if (!mediaEl || mediaEl.tagName !== 'AUDIO') {
      if (mediaEl) mediaEl.remove();
      mediaEl = document.createElement('audio');
      mediaEl.autoplay = true;
      mediaEl.playsInline = true;
      tile.appendChild(mediaEl);
    }
    mediaEl.srcObject = stream;
    mediaEl.play().catch(() => {});
  }
}

function renderCallParticipantsGrid(callData) {
  latestActiveCallData = callData;
  const grid = $('callParticipantsGrid');
  if (!grid) return;
  const isVideo = callData.callType === 'video';
  const joinedSet = new Set(callData.joinedUids || [callData.callerId]);
  const allP = callData.participants || [user.uid];
  const isGroupCall = !!callData.isGroup || allP.length > 2;

  grid.classList.toggle('group-mode', isGroupCall);

  grid.innerHTML = allP.map(uid => {
    const isSelf = uid === user.uid;
    const isJoined = joinedSet.has(uid);
    const label = isSelf ? 'You' : (callData.participantNames?.[uid] || (callData.isGroup ? 'Group Member' : callData.chatName || 'Friend'));
    const statusSub = isSelf
      ? (callMediaNotice || (isVideo && callCamEnabled ? 'Camera On' : 'Mic On'))
      : (isJoined ? 'Connected' : 'Ringing...');

    let slotCls = '';
    let tapAttr = '';
    if (!isGroupCall) {
      const isPip = callLocalMainView ? !isSelf : isSelf;
      slotCls = isPip ? 'pip-slot' : 'main-slot';
      if (isPip) {
        tapAttr = ' onclick="toggleCallPiPSwap()" title="Tap to swap view"';
      }
    }
    const mirrorCls = (isSelf && callFacingMode === 'user') ? ' mirror-video' : '';

    return `<div class="call-tile ${slotCls}${mirrorCls}" id="call-tile-${uid}"${tapAttr}>
      ${isSelf && isVideo && callCamEnabled ? `<video id="selfCallVideo" autoplay muted playsinline></video>` : `<div class="call-tile-avatar">${esc(label[0]?.toUpperCase() || 'U')}</div>`}
      <div class="call-tile-label">${esc(label)} • ${esc(statusSub)}</div>
    </div>`;
  }).join('');

  if (isVideo && callCamEnabled && localCallStream) {
    const vEl = $('selfCallVideo');
    if (vEl) {
      vEl.srcObject = localCallStream;
      vEl.play().catch(() => {});
    }
  }

  remoteStreams.forEach((stream, rUid) => {
    attachRemoteStreamToDom(rUid, stream, isVideo);
  });
}

window.startCall = async (callType = 'video') => {
  if (!activeChatId || !user) return;
  const isVideo = callType === 'video';
  callMicEnabled = true;
  callCamEnabled = isVideo;
  $('btnCallMic')?.classList.remove('off');
  $('btnCallCam')?.classList.toggle('off', !isVideo);

  const meSnap = await getDoc(doc(db, 'users', user.uid));
  const myName = meSnap.data()?.displayName || user.displayName || 'Member';
  const participants = activeChatMeta.isGroup
    ? Array.from(new Set([user.uid, ...(activeChatMeta.members || [])]))
    : [user.uid, activeChatMeta.otherUid].filter(Boolean);

  const participantNames = { [user.uid]: myName };
  if (!activeChatMeta.isGroup && activeChatMeta.otherUid) {
    participantNames[activeChatMeta.otherUid] = activeChatMeta.name;
  } else {
    mutualFriendsCache.forEach(f => { participantNames[f.uid] = f.name; });
  }

  await setupLocalMediaForCall(isVideo);

  const callPayload = {
    chatId: activeChatId,
    chatName: activeChatMeta.name || 'Chat',
    isGroup: !!activeChatMeta.isGroup,
    callType,
    callerId: user.uid,
    callerName: myName,
    participants,
    participantNames,
    joinedUids: [user.uid],
    offers: {},
    answers: {},
    status: 'ringing',
    startedAtMs: Date.now(),
    createdAt: serverTimestamp()
  };

  const cRef = await addDoc(collection(db, 'calls'), callPayload);
  activeCallDocId = cRef.id;

  const offers = {};
  for (const rUid of participants) {
    if (rUid === user.uid) continue;
    const pc = await createPeerConnectionFor(cRef.id, rUid, isVideo);
    const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: isVideo });
    await pc.setLocalDescription(offer);
    offers[rUid] = { type: offer.type, sdp: offer.sdp };
  }
  if (Object.keys(offers).length > 0) {
    await updateDoc(doc(db, 'calls', cRef.id), { offers });
  }

  try {
    await addDoc(collection(db, 'chats', activeChatId, 'messages'), {
      senderId: user.uid,
      senderName: myName,
      text: `${isVideo ? '📹 Started a video call' : '📞 Started an audio call'}${activeChatMeta.isGroup ? ' with the group' : ''}`,
      seen: false,
      hiddenFor: [],
      createdAt: serverTimestamp()
    });
  } catch (_) {}

  openCallOverlay(cRef.id, { ...callPayload, offers });
};

function openCallOverlay(callId, initialData) {
  callLocalMainView = false;
  $('callModeBadge').textContent = `${initialData.callType === 'video' ? '📹 VIDEO CALL' : '📞 AUDIO CALL'}${initialData.isGroup ? ' • GROUP' : ''}`;
  $('callTitleName').textContent = initialData.isGroup ? initialData.chatName : (initialData.callerId === user.uid ? initialData.chatName : initialData.callerName);
  $('callStatusText').textContent = callMediaNotice || (initialData.isGroup ? `Ringing ${initialData.participants.length} group members...` : 'Ringing...');
  $('callOverlay').classList.add('show');
  renderCallParticipantsGrid(initialData);

  if (initialData.callerId === user.uid && initialData.status === 'ringing') {
    startCallRingbackTone();
    startCallNoAnswerTimeout(callId, 30000);
  }

  if (callTimerInterval) clearInterval(callTimerInterval);
  callSeconds = 0;

  if (activeCallUnsub) activeCallUnsub();
  activeCallUnsub = onSnapshot(doc(db, 'calls', callId), async snap => {
    if (!snap.exists()) { cleanupCallUI(); return; }
    const data = snap.data();
    if (data.status === 'ended') {
      stopCallRingbackTone();
      clearCallNoAnswerTimeout();
      $('callStatusText').textContent = 'Call ended';
      setTimeout(() => cleanupCallUI(), 700);
      return;
    }
    renderCallParticipantsGrid(data);

    if (data.callerId === user.uid && data.answers) {
      for (const [peerUid, ans] of Object.entries(data.answers)) {
        const pc = peerConnections.get(peerUid);
        const ansKey = `${callId}_${peerUid}_${ans.sdp?.slice(0, 40)}`;
        if (pc && ans && !pc.currentRemoteDescription && answerAppliedForCall !== ansKey) {
          answerAppliedForCall = ansKey;
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(ans));
            await flushPendingCandidates(pc);
          } catch (_) {}
        }
      }
    }

    const joinedCount = (data.joinedUids || []).length;
    if (joinedCount >= 2) {
      stopCallRingbackTone();
      clearCallNoAnswerTimeout();
      if (!callTimerInterval) {
        callTimerInterval = setInterval(() => {
          callSeconds++;
          const m = String(Math.floor(callSeconds / 60)).padStart(2, '0');
          const s = String(callSeconds % 60).padStart(2, '0');
          $('callStatusText').textContent = data.isGroup ? `${joinedCount} in call • ${m}:${s}` : `Connected • ${m}:${s}`;
        }, 1000);
      }
    }
  });
}

window.acceptIncomingCall = async () => {
  stopCallRingbackTone();
  clearCallNoAnswerTimeout();
  const c = window._pendingIncomingCall;
  incomingRingActiveId = null;
  window._pendingIncomingCall = null;
  $('incomingCallBanner')?.classList.remove('show');
  if (!c || !c.id) return;

  activeCallDocId = c.id;
  callMicEnabled = true;
  callCamEnabled = c.callType === 'video';
  $('btnCallMic')?.classList.remove('off');
  $('btnCallCam')?.classList.toggle('off', !callCamEnabled);

  // Immediately open the call screen so receiver sees it right away
  openCallOverlay(c.id, { ...c, status: 'active' });
  if ($('callStatusText')) $('callStatusText').textContent = 'Connecting...';

  try {
    await setupLocalMediaForCall(callCamEnabled);
  } catch (_) {}

  try {
    const pc = await createPeerConnectionFor(c.id, c.callerId, c.callType === 'video');
    const myOffer = c.offers?.[user.uid];
    if (myOffer && myOffer.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(myOffer));
      await flushPendingCandidates(pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await updateDoc(doc(db, 'calls', c.id), {
        [`answers.${user.uid}`]: { type: answer.type, sdp: answer.sdp }
      });
    }
  } catch (err) {
    console.warn('WebRTC answer warning:', err);
  }

  try {
    const nextJoined = Array.from(new Set([...(c.joinedUids || []), user.uid]));
    await updateDoc(doc(db, 'calls', c.id), { status: 'active', joinedUids: nextJoined });
  } catch (_) {}

  renderCallParticipantsGrid({ ...c, status: 'active', joinedUids: Array.from(new Set([...(c.joinedUids || []), user.uid])) });
};

window.declineIncomingCall = async () => {
  stopCallRingbackTone();
  clearCallNoAnswerTimeout();
  const c = window._pendingIncomingCall;
  incomingRingActiveId = null;
  $('incomingCallBanner')?.classList.remove('show');
  if (!c) return;
  if (!c.isGroup) {
    try { await updateDoc(doc(db, 'calls', c.id), { status: 'ended' }); } catch (_) {}
  }
  window._pendingIncomingCall = null;
};

window.toggleCallMic = () => {
  callMicEnabled = !callMicEnabled;
  $('btnCallMic')?.classList.toggle('off', !callMicEnabled);
  if (localCallStream) localCallStream.getAudioTracks().forEach(t => { t.enabled = callMicEnabled; });
};

window.toggleCallCam = () => {
  callCamEnabled = !callCamEnabled;
  $('btnCallCam')?.classList.toggle('off', !callCamEnabled);
  if (localCallStream) localCallStream.getVideoTracks().forEach(t => { t.enabled = callCamEnabled; });
};

window.flipCallCamera = async () => {
  const targetMode = (callFacingMode === 'user') ? 'environment' : 'user';
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
  try {
    if (localCallStream) {
      localCallStream.getVideoTracks().forEach(t => {
        try { t.stop(); } catch (_) {}
      });
    }

    let newStream = null;
    try {
      newStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { exact: targetMode } }
      });
    } catch (_) {
      try {
        newStream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: targetMode } }
        });
      } catch (__) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = devices.filter(d => d.kind === 'videoinput');
        const currentLabel = localCallStream?.getVideoTracks()?.[0]?.label || '';
        const altDevice = videoInputs.find(d => d.label && d.label !== currentLabel) || videoInputs[videoInputs.length - 1];
        if (altDevice && altDevice.deviceId) {
          newStream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { deviceId: { exact: altDevice.deviceId } }
          });
        }
      }
    }

    if (!newStream) return;
    const newVideoTrack = newStream.getVideoTracks()[0];
    if (!newVideoTrack) return;

    callFacingMode = targetMode;
    callCamEnabled = true;
    $('btnCallCam')?.classList.remove('off');
    newVideoTrack.enabled = true;

    if (!localCallStream) {
      localCallStream = new MediaStream([newVideoTrack]);
    } else {
      localCallStream.getVideoTracks().forEach(t => {
        try { localCallStream.removeTrack(t); } catch (_) {}
      });
      localCallStream.addTrack(newVideoTrack);
    }

    peerConnections.forEach(pc => {
      const sender = pc.getSenders().find(s => !s.track || s.track.kind === 'video');
      if (sender) {
        sender.replaceTrack(newVideoTrack).catch(() => {});
      } else {
        try { pc.addTrack(newVideoTrack, localCallStream); } catch (_) {}
      }
    });

    if (latestActiveCallData) {
      renderCallParticipantsGrid(latestActiveCallData);
    } else {
      const vEl = $('selfCallVideo');
      if (vEl) {
        vEl.srcObject = localCallStream;
        vEl.play().catch(() => {});
      }
    }
  } catch (err) {
    console.warn('Camera flip failed:', err);
  }
};

window.toggleCallSpeaker = () => {
  $('btnCallSpeaker')?.classList.toggle('off');
  document.querySelectorAll('#callParticipantsGrid audio, #callParticipantsGrid video').forEach(el => {
    if (el.id !== 'selfCallVideo') {
      el.muted = $('btnCallSpeaker')?.classList.contains('off') || false;
    }
  });
};

function cleanupCallUI() {
  stopCallRingbackTone();
  clearCallNoAnswerTimeout();
  callLocalMainView = false;
  latestActiveCallData = null;
  if (activeCallUnsub) { activeCallUnsub(); activeCallUnsub = null; }
  iceCandidateSubs.forEach(u => { try { u(); } catch (_) {} });
  iceCandidateSubs = [];
  peerConnections.forEach(pc => { try { pc.close(); } catch (_) {} });
  peerConnections.clear();
  remoteStreams.clear();
  sentCandidateKeys.clear();
  answerAppliedForCall = null;
  callMediaNotice = '';
  if (callTimerInterval) { clearInterval(callTimerInterval); callTimerInterval = null; }
  if (localCallStream) { localCallStream.getTracks().forEach(t => t.stop()); localCallStream = null; }
  activeCallDocId = null;
  $('callOverlay')?.classList.remove('show');
}

window.endActiveCall = async () => {
  const cid = activeCallDocId;
  cleanupCallUI();
  if (cid) {
    try { await updateDoc(doc(db, 'calls', cid), { status: 'ended' }); } catch (_) {}
  }
};

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const QUICKGRAM_ADMIN_EMAIL = "dangerking0d@gmail.com";
let verifiedUsersCache = new Map();

function isCurrentUserAdmin() {
  const email = (user?.email || '').trim().toLowerCase();
  return !!user && email === QUICKGRAM_ADMIN_EMAIL.toLowerCase();
}

let verifiedTierCache = new Map();

function getAccountVerifiedTier(uData) {
  if (!uData || !uData.isVerified) return '';
  const exp = uData.verifiedUntil;
  if (exp && exp !== 0 && exp !== 'lifetime' && Number(exp) <= Date.now()) {
    return '';
  }
  if (uData.verifiedTier === 'creator_699' || String(uData.verifiedPlan || '').includes('699') || String(uData.verifiedPlan || '').includes('creator')) {
    return 'creator_699';
  }
  return 'starter_99';
}

function isAccountBadgeActive(uData) {
  return !!getAccountVerifiedTier(uData);
}

function verifiedBadgeHtml(activeOrTier, small = false) {
  let tier = '';
  if (typeof activeOrTier === 'string') {
    tier = activeOrTier;
  } else if (activeOrTier) {
    tier = 'starter_99';
  }
  if (!tier) return '';
  const extraCls = small ? 'qg-vbadge-sm' : '';
  const proTag = tier === 'creator_699' ? `<span class="qg-creator-tag">PRO</span>` : '';
  return `<span class="qg-vbadge ${extraCls}" title="${tier === 'creator_699' ? 'Creator Pro Verified' : 'Starter Verified'}">✓</span>${proTag}`;
}

async function cacheUserVerification(uid, uData) {
  if (!uid) return false;
  const active = isAccountBadgeActive(uData);
  verifiedUsersCache.set(uid, active);
  return active;
}

async function checkUserVerifiedById(uid) {
  if (!uid) return false;
  if (verifiedUsersCache.has(uid)) return verifiedUsersCache.get(uid);
  try {
    const s = await getDoc(doc(db, 'users', uid));
    const active = s.exists() ? isAccountBadgeActive(s.data()) : false;
    verifiedUsersCache.set(uid, active);
    return active;
  } catch (_) {
    return false;
  }
}

function syncAdminControlsVisibility() {
  const row = $('adminVerificationRow');
  if (!row) return;
  row.classList.toggle('hidden', !isCurrentUserAdmin());
}

window.openVerifiedPlansModal = async () => {
  let d = {};
  if (user) {
    try {
      const s = await getDoc(doc(db, 'users', user.uid));
      if (s.exists()) d = s.data() || {};
    } catch (_) {}
  }
  const activeTier = getAccountVerifiedTier(d);
  const introAlreadyUsed = !!d.starterIntroUsed;
  const starterPrice = introAlreadyUsed ? 300 : 99;
  const starterPlanKey = introAlreadyUsed ? 'starter_300_renewal' : 'starter_99_intro';

  const expText = activeTier
    ? ((d.verifiedUntil && d.verifiedUntil !== 'lifetime')
        ? `Active until ${new Date(Number(d.verifiedUntil)).toLocaleDateString()} (${activeTier === 'creator_699' ? 'Creator Pro ₹699' : (d.verifiedPlan === 'starter_300_renewal' ? 'Starter ₹300' : 'Starter ₹99 intro')})`
        : `Active (${activeTier === 'creator_699' ? 'Creator Pro ₹699' : 'Starter'})`)
    : 'Not verified yet';

  const dismantleBtnHtml = activeTier
    ? `<button type="button" class="btn btn-danger" style="margin-top:10px" onclick="dismantleVerifiedPlan()">Dismantle / Cancel Plan Anytime</button>`
    : '';

  $('verifiedPlansBody').innerHTML = `
    <div class="small muted" style="margin-bottom:12px">Current Status: <b>${esc(expText)}</b></div>

    <div class="qg-plan-card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
        <div>
          <span class="qg-plan-badge-starter">${introAlreadyUsed ? 'Renewal' : 'First 30 Days'}</span>
          <b style="font-size:15px;margin-left:6px">Starter Verified</b>
        </div>
        <b style="font-size:16px;color:#0095f6">₹${starterPrice} <span class="xs muted">/ 30 days</span></b>
      </div>
      <div class="xs muted" style="margin-top:4px">${introAlreadyUsed ? '30-day ₹99 intro completed • Continuation is ₹300 per 30 days • Cancel anytime' : '₹99 for first 30 days only • ₹300/30 days after 30 days if continued • Cancel anytime'}</div>
      <ul class="qg-plan-features">
        <li>✓ <b>Verified ✓ Badge</b> on Profile, Posts, Reels & Chat</li>
        <li>✓ <b>Account Trust & Identity Shield</b> against fake accounts</li>
        <li>✓ <b>Bio Link & Story Highlight Slot</b> for everyday creators</li>
        <li>✓ <b>Cancel / Dismantle Anytime</b> if you don't want to continue</li>
      </ul>
      <button type="button" class="btn" onclick="activateVerifiedPlan('${starterPlanKey}', 30, 'starter_99')">${activeTier === 'starter_99' ? `Continue / Renew — ₹${starterPrice} (30 Days)` : `Get Starter — ₹${starterPrice} (30 Days)`}</button>
    </div>

    <div class="qg-plan-card" style="border-color:#0095f6">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
        <div>
          <span class="qg-plan-badge-pro">Best for Creators</span>
          <b style="font-size:15px;margin-left:6px">Creator Pro Verified</b>
        </div>
        <b style="font-size:16px;color:#ff3040">₹699 <span class="xs muted">/ 365 days</span></b>
      </div>
      <div class="xs muted" style="margin-top:4px">Built for growing & big creators who want reach, tools & growth</div>
      <ul class="qg-plan-features">
        <li>🚀 <b>Verified ✓ + PRO Badge</b> across Feed, Reels & Search</li>
        <li>📈 <b>Reels & Explore Reach Boost</b> for higher views & discovery</li>
        <li>🗓️ <b>Unlimited Scheduled Posts & Drafts</b> for batch content</li>
        <li>📊 <b>Full Insights & Analytics</b> (reach, engagement & best posting times)</li>
        <li>📢 <b>Broadcast Channel & Pinned Highlights</b> for audience growth</li>
        <li>⚡ <b>Early Creator Features & Priority Support</b></li>
      </ul>
      <button type="button" class="btn" style="background:linear-gradient(90deg,#0095f6,#833ab4)" onclick="activateVerifiedPlan('creator_699', 365, 'creator_699')">${activeTier === 'creator_699' ? 'Renew Creator Pro — ₹699' : 'Get Creator Pro — ₹699'}</button>
    </div>
    ${dismantleBtnHtml}
  `;
  $('verifiedPlansModal')?.classList.add('show');
};

const DEFAULT_QUICKGRAM_UPI_ID = "vikram@upi";
let pendingUpiScreenshotData = "";

function getQuickgramUpiId() {
  try {
    return (localStorage.getItem("qg_upi_id") || DEFAULT_QUICKGRAM_UPI_ID).trim();
  } catch (_) {
    return DEFAULT_QUICKGRAM_UPI_ID;
  }
}

function getQuickgramUpiQr() {
  try {
    return localStorage.getItem("qg_upi_qr") || "";
  } catch (_) {
    return "";
  }
}

window.saveQuickgramUpiSettings = async () => {
  if (!isCurrentUserAdmin()) {
    alert(`Admin access is restricted to ${QUICKGRAM_ADMIN_EMAIL}.`);
    return;
  }
  const upiVal = ($('qgAdminUpiInput')?.value || '').trim();
  if (!upiVal || !upiVal.includes('@')) {
    alert('Please enter a valid UPI ID (example: name@upi).');
    return;
  }
  try {
    localStorage.setItem("qg_upi_id", upiVal);
    if (user) {
      await setDoc(doc(db, 'appConfig', 'upi'), {
        upiId: upiVal,
        qrData: getQuickgramUpiQr() || '',
        updatedAt: serverTimestamp()
      }, { merge: true });
    }
    alert('UPI settings saved: ' + upiVal);
  } catch (e) {
    alert(e.message);
  }
};

window.handleAdminQrUpload = event => {
  const file = event.target.files?.[0];
  if (!file) return;
  compressImage(file, 700, 0.8, async dataUrl => {
    try {
      localStorage.setItem("qg_upi_qr", dataUrl);
      const prev = $('qgAdminQrPreview');
      if (prev) prev.innerHTML = `<img src="${dataUrl}" alt="QR Code" style="width:120px;height:120px;object-fit:contain;border-radius:8px;background:#fff;padding:4px">`;
      if (user && isCurrentUserAdmin()) {
        await setDoc(doc(db, 'appConfig', 'upi'), {
          upiId: getQuickgramUpiId(),
          qrData: dataUrl,
          updatedAt: serverTimestamp()
        }, { merge: true });
      }
      alert('QR Code updated!');
    } catch (e) {
      alert(e.message);
    }
  });
};

window.handleUtrScreenshotSelect = event => {
  const file = event.target.files?.[0];
  if (!file) return;
  compressImage(file, 900, 0.78, dataUrl => {
    pendingUpiScreenshotData = dataUrl;
    const box = $('upiScreenshotPreview');
    if (box) {
      box.innerHTML = `<img src="${dataUrl}" alt="Payment Screenshot" style="max-width:100%;max-height:160px;border-radius:8px;border:1px solid var(--line)">`;
    }
  });
};

window.copyQuickgramUpiId = () => {
  const upiId = getQuickgramUpiId();
  navigator.clipboard?.writeText(upiId);
  alert('UPI ID copied: ' + upiId);
};

window.openUpiPaymentForm = (planKey, days, tierKey, amountRupees, planTitle) => {
  pendingUpiScreenshotData = "";
  let upiId = getQuickgramUpiId();
  let qrSrc = getQuickgramUpiQr();

  const upiIntentUrl = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent('Quickgram')}&am=${encodeURIComponent(String(amountRupees))}&cu=INR&tn=${encodeURIComponent(planTitle)}`;

  const qrBlockHtml = qrSrc
    ? `<img src="${qrSrc}" alt="Quickgram UPI QR" style="width:168px;height:168px;object-fit:contain;background:#fff;padding:8px;border-radius:12px;border:1px solid var(--line);display:block;margin:8px auto">`
    : `<div style="width:168px;height:168px;margin:8px auto;border-radius:12px;border:1px dashed var(--line);display:grid;place-items:center;text-align:center;padding:10px;background:#fff;color:#111" class="xs"><b>QR Code</b><br>Scan UPI ID:<br><b>${esc(upiId)}</b><br>Pay ₹${amountRupees}</div>`;

  $('verifiedPlansBody').innerHTML = `
    <div class="card" style="margin:0;padding:12px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <b>${esc(planTitle)}</b>
        <b style="color:#0095f6;font-size:16px">₹${amountRupees}</b>
      </div>
      <div class="small muted" style="margin-bottom:8px">1. Neeche diye gaye QR ya UPI ID par <b>₹${amountRupees}</b> pay karein.</div>
      ${qrBlockHtml}
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:rgba(0,149,246,0.08);padding:8px 10px;border-radius:10px;margin:8px 0">
        <div class="small">UPI ID: <b id="activeUpiIdText">${esc(upiId)}</b></div>
        <button type="button" class="btn2" style="padding:5px 10px;font-size:12px" onclick="copyQuickgramUpiId()">Copy UPI</button>
      </div>
      <a href="${esc(upiIntentUrl)}" class="btn2" style="display:block;text-align:center;text-decoration:none;margin-bottom:10px">Pay ₹${amountRupees} via UPI App</a>

      <div class="small muted" style="margin-bottom:4px">2. Payment ke baad <b>UTR / Reference Number</b> aur <b>Screenshot</b> submit karein:</div>
      <input id="upiUtrInput" class="field" placeholder="Enter 12-digit UTR / Ref Number *" style="margin-bottom:8px">
      <input id="upiRefNoteInput" class="field" placeholder="Optional: Sender Name / Bank Ref / Note" style="margin-bottom:8px">
      <label class="btn2" style="display:block;text-align:center;margin-bottom:8px;cursor:pointer">
        📷 Upload Payment Screenshot
        <input type="file" accept="image/*" class="hidden" onchange="handleUtrScreenshotSelect(event)">
      </label>
      <div id="upiScreenshotPreview" style="text-align:center;margin-bottom:8px"></div>

      <button type="button" id="submitUpiProofBtn" class="btn" onclick="submitUpiPaymentProof('${esc(planKey)}', ${Number(days)}, '${esc(tierKey)}', ${Number(amountRupees)}, '${esc(planTitle)}')">Submit UTR & Screenshot</button>
      <button type="button" class="btn2" style="width:100%;margin-top:8px" onclick="openVerifiedPlansModal()">← Back to Plans</button>
    </div>
  `;

  if (user) {
    getDoc(doc(db, 'appConfig', 'upi')).then(snap => {
      if (snap.exists()) {
        const cfg = snap.data() || {};
        if (cfg.upiId) {
          try { localStorage.setItem("qg_upi_id", cfg.upiId); } catch (_) {}
          const el = $('activeUpiIdText');
          if (el) el.textContent = cfg.upiId;
        }
        if (cfg.qrData) {
          try { localStorage.setItem("qg_upi_qr", cfg.qrData); } catch (_) {}
        }
      }
    }).catch(() => {});
  }
};

window.submitUpiPaymentProof = async (planKey, days, tierKey, amountRupees, planTitle) => {
  if (!user) return;
  const utrVal = ($('upiUtrInput')?.value || '').trim();
  const refNote = ($('upiRefNoteInput')?.value || '').trim();
  if (!utrVal || utrVal.length < 6) {
    alert('Please enter a valid UTR / Reference number.');
    return;
  }
  const btn = $('submitUpiProofBtn');
  if (btn) btn.disabled = true;

  try {
    const isCreatorPro = tierKey === 'creator_699';
    const isIntro99 = !isCreatorPro && planKey === 'starter_99_intro';

    await addDoc(collection(db, 'paymentSubmissions'), {
      uid: user.uid,
      userName: user.displayName || '',
      userEmail: user.email || '',
      upiIdUsed: getQuickgramUpiId(),
      planKey,
      days: Number(days),
      tierKey,
      amountRupees: Number(amountRupees),
      planTitle,
      utrNumber: utrVal,
      referenceNote: refNote,
      screenshotData: pendingUpiScreenshotData || '',
      status: 'pending',
      createdAt: serverTimestamp()
    });

    await updateDoc(doc(db, 'users', user.uid), {
      lastPaymentUtr: utrVal,
      lastPaymentRefNote: refNote,
      lastPaymentAmount: Number(amountRupees),
      lastPaymentStatus: 'pending_verification',
      starterIntroUsed: isIntro99 ? true : (planKey === 'starter_300_renewal' ? true : false)
    });

    pendingUpiScreenshotData = "";
    $('verifiedPlansModal')?.classList.remove('show');
    alert('✓ UTR & Screenshot submitted! Verification ke baad aapka plan activate ho jayega.');
  } catch (e) {
    alert(e.message);
  } finally {
    if (btn) btn.disabled = false;
  }
};

window.activateVerifiedPlan = async (planKey, days, tierKey = 'starter_99') => {
  if (!user) return;
  const isCreatorPro = tierKey === 'creator_699';
  const isIntro99 = !isCreatorPro && planKey === 'starter_99_intro';
  const amountRupees = isCreatorPro ? 699 : (isIntro99 ? 99 : 300);
  const planTitle = isCreatorPro ? 'Creator Pro Verified (365 Days)' : (isIntro99 ? 'Starter Verified — First 30 Days' : 'Starter Verified — 30 Days Renewal');

  if (isCurrentUserAdmin()) {
    try {
      const untilMs = Date.now() + Number(days) * 24 * 60 * 60 * 1000;
      await updateDoc(doc(db, 'users', user.uid), {
        isVerified: true,
        verifiedTier: tierKey,
        verifiedUntil: untilMs,
        verifiedPlan: planKey,
        starterIntroUsed: isIntro99 ? true : (planKey === 'starter_300_renewal' ? true : false),
        creatorReachBoost: isCreatorPro,
        unlimitedScheduling: isCreatorPro,
        proInsightsEnabled: isCreatorPro
      });
      verifiedUsersCache.set(user.uid, true);
      verifiedTierCache.set(user.uid, tierKey);
      $('verifiedPlansModal')?.classList.remove('show');
      await loadProfile();
      alert('✓ Admin plan activated!');
      return;
    } catch (e) {
      alert(e.message);
      return;
    }
  }

  openUpiPaymentForm(planKey, days, tierKey, amountRupees, planTitle);
};

window.dismantleVerifiedPlan = async () => {
  if (!user) return;
  if (!confirm('Dismantle / cancel your Verified plan now?')) return;
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      isVerified: false,
      verifiedTier: '',
      verifiedUntil: 0,
      verifiedPlan: '',
      creatorReachBoost: false,
      unlimitedScheduling: false,
      proInsightsEnabled: false
    });
    verifiedUsersCache.set(user.uid, false);
    verifiedTierCache.set(user.uid, '');
    $('verifiedPlansModal')?.classList.remove('show');
    await loadProfile();
    alert('Verified plan dismantled/cancelled.');
  } catch (e) {
    alert(e.message);
  }
};


window.renderAdminPendingUtrSubmissions = async () => {
  if (!isCurrentUserAdmin()) return;
  const box = $('adminPendingUtrBox');
  if (!box) return;
  try {
    const snap = await getDocs(query(collection(db, 'paymentSubmissions'), where('status', '==', 'pending'), limit(20)));
    if (snap.empty) {
      box.innerHTML = '<div class="xs muted">No pending UTR submissions.</div>';
      return;
    }
    box.innerHTML = `<div class="small" style="margin-bottom:6px"><b>Pending UTR / Screenshot Submissions (${snap.size})</b></div>` + snap.docs.map(d => {
      const p = d.data() || {};
      const imgHtml = p.screenshotData ? `<div style="margin:6px 0"><img src="${p.screenshotData}" alt="Proof" style="max-width:100%;max-height:140px;border-radius:8px"></div>` : '';
      return `
        <div class="card" style="margin:0 0 8px;padding:10px">
          <div class="small"><b>${esc(p.userName || p.uid)}</b> • ₹${esc(p.amountRupees)} (${esc(p.planTitle || p.planKey)})</div>
          <div class="xs muted">UTR / Ref: <b>${esc(p.utrNumber)}</b> ${p.referenceNote ? '• Note: ' + esc(p.referenceNote) : ''}</div>
          ${imgHtml}
          <button type="button" class="btn" style="padding:7px 12px;font-size:12px" onclick="approveUtrSubmission('${d.id}', '${esc(p.uid)}', '${esc(p.planKey)}', ${Number(p.days || 30)}, '${esc(p.tierKey || 'starter_99')}')">Approve & Activate Plan</button>
        </div>
      `;
    }).join('');
  } catch (_) {}
};

window.approveUtrSubmission = async (subId, targetUid, planKey, days, tierKey) => {
  if (!isCurrentUserAdmin() || !targetUid) return;
  try {
    const isCreatorPro = tierKey === 'creator_699';
    const isIntro99 = !isCreatorPro && planKey === 'starter_99_intro';
    const untilMs = Date.now() + Number(days || 30) * 24 * 60 * 60 * 1000;
    await updateDoc(doc(db, 'users', targetUid), {
      isVerified: true,
      verifiedTier: tierKey,
      verifiedUntil: untilMs,
      verifiedPlan: planKey,
      starterIntroUsed: isIntro99 ? true : (planKey === 'starter_300_renewal' ? true : false),
      creatorReachBoost: isCreatorPro,
      unlimitedScheduling: isCreatorPro,
      proInsightsEnabled: isCreatorPro,
      lastPaymentStatus: 'approved'
    });
    await updateDoc(doc(db, 'paymentSubmissions', subId), { status: 'approved' });
    verifiedUsersCache.set(targetUid, true);
    verifiedTierCache.set(targetUid, tierKey);
    alert('✓ Plan approved & activated!');
    await renderAdminPendingUtrSubmissions();
    await renderAdminVerificationUsers();
  } catch (e) {
    alert(e.message);
  }
};

window.openAdminVerificationPanel = async (searchQ = '') => {
  if (!isCurrentUserAdmin()) {
    alert(`Admin access is restricted to ${QUICKGRAM_ADMIN_EMAIL}.`);
    return;
  }
  const curUpi = getQuickgramUpiId();
  const curQr = getQuickgramUpiQr();
  $('adminVerificationBody').innerHTML = `
    <div class="small muted" style="margin-bottom:8px">Admin: <b>${esc(QUICKGRAM_ADMIN_EMAIL)}</b></div>
    <div class="card" style="margin:0 0 10px;padding:10px">
      <b class="small">My UPI ID & QR Code</b>
      <div style="display:flex;gap:6px;margin-top:6px">
        <input id="qgAdminUpiInput" class="field" style="margin:0;flex:1" value="${esc(curUpi)}" placeholder="yourname@upi">
        <button type="button" class="btn" style="width:auto;padding:8px 12px" onclick="saveQuickgramUpiSettings()">Save UPI</button>
      </div>
      <label class="btn2" style="display:block;text-align:center;margin-top:8px;cursor:pointer">
        📷 Upload / Change QR Code Image
        <input type="file" accept="image/*" class="hidden" onchange="handleAdminQrUpload(event)">
      </label>
      <div id="qgAdminQrPreview" style="text-align:center;margin-top:6px">${curQr ? `<img src="${curQr}" alt="QR" style="width:110px;height:110px;object-fit:contain;background:#fff;padding:4px;border-radius:8px">` : ''}</div>
    </div>
    <div id="adminPendingUtrBox" style="margin-bottom:10px"></div>
    <input id="adminUserSearchInp" class="field" value="${esc(searchQ)}" placeholder="Search user by name, @username, or UID..." oninput="renderAdminVerificationUsers(this.value)">
    <div id="adminVerificationUsersList" style="max-height:42vh;overflow-y:auto"></div>
  `;
  renderAdminPendingUtrSubmissions();
  $('adminVerificationModal')?.classList.add('show');
  await renderAdminVerificationUsers(searchQ);
};

window.renderAdminVerificationUsers = async (filterTxt = '') => {
  if (!isCurrentUserAdmin()) return;
  const box = $('adminVerificationUsersList');
  if (!box) return;
  box.innerHTML = '<div class="muted small" style="padding:10px">Loading users...</div>';
  const qLower = (filterTxt || '').trim().toLowerCase().replace(/^@/, '');
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(60)));
    const rows = snap.docs
      .map(docSnap => ({ uid: docSnap.id, ...docSnap.data() }))
      .filter(u => {
        if (!qLower) return true;
        return (u.displayName || '').toLowerCase().includes(qLower)
          || (u.username || '').toLowerCase().includes(qLower)
          || (u.email || '').toLowerCase().includes(qLower)
          || u.uid.toLowerCase().includes(qLower);
      })
      .slice(0, 20);

    if (!rows.length) {
      box.innerHTML = '<div class="muted small" style="padding:12px;text-align:center">No matching users found.</div>';
      return;
    }

    box.innerHTML = rows.map(u => {
      const isV = isAccountBadgeActive(u);
      const badgeTag = isV ? `<span class="qg-vbadge">✓</span> <span class="xs" style="color:#0095f6;font-weight:700">Verified (${esc(u.verifiedPlan || 'Active')})</span>` : `<span class="xs muted">Not verified</span>`;
      const revokeBtn = isV ? `<button type="button" class="btn2 btn-danger" style="padding:7px 10px;font-size:12px" onclick="adminRevokeVerification('${u.uid}')">Remove ✓</button>` : '';
      return `<div class="qg-admin-box">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <div style="min-width:0">
            <b>${esc(u.displayName || 'Member')}</b> ${u.username ? `<span class="muted small">@${esc(u.username)}</span>` : ''}
            <div class="xs muted" style="word-break:break-all">UID: ${esc(u.uid)}</div>
            <div style="margin-top:3px">${badgeTag}</div>
          </div>
        </div>
        <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap">
          <button type="button" class="btn" style="flex:1;padding:7px 10px;font-size:12px" onclick="adminGrantFreeVerification('${u.uid}', 30, 'free_30d')">Free 30d ✓</button>
          <button type="button" class="btn2" style="flex:1;padding:7px 10px;font-size:12px;background:#184e2b;color:#6ef59d" onclick="adminGrantFreeVerification('${u.uid}', 0, 'free_lifetime')">Free Lifetime ✓</button>
          ${revokeBtn}
        </div>
      </div>`;
    }).join('');
  } catch (e) {
    box.innerHTML = `<div class="muted small" style="padding:10px">${esc(e.message)}</div>`;
  }
};

window.adminGrantFreeVerification = async (targetUid, days, planLabel) => {
  if (!isCurrentUserAdmin()) {
    alert(`Only admin (${QUICKGRAM_ADMIN_EMAIL}) can grant free verification.`);
    return;
  }
  try {
    const untilVal = (Number(days) > 0) ? (Date.now() + Number(days) * 24 * 60 * 60 * 1000) : 'lifetime';
    await updateDoc(doc(db, 'users', targetUid), {
      isVerified: true,
      verifiedUntil: untilVal,
      verifiedPlan: planLabel
    });
    verifiedUsersCache.set(targetUid, true);
    alert('✓ Free verification granted!');
    const curQ = $('adminUserSearchInp')?.value || '';
    await renderAdminVerificationUsers(curQ);
    if (targetUid === user?.uid) await loadProfile();
  } catch (e) {
    alert('Failed to update verification: ' + e.message);
  }
};

window.adminRevokeVerification = async targetUid => {
  if (!isCurrentUserAdmin()) return;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      isVerified: false,
      verifiedUntil: 0,
      verifiedPlan: ''
    });
    verifiedUsersCache.set(targetUid, false);
    alert('Verification badge removed.');
    const curQ = $('adminUserSearchInp')?.value || '';
    await renderAdminVerificationUsers(curQ);
    if (targetUid === user?.uid) await loadProfile();
  } catch (e) {
    alert('Failed to revoke verification: ' + e.message);
  }
};


window.triggerHeartBurst = el => {
  const h = document.createElement('div');
  h.className = 'heart-burst';
  h.textContent = '❤️';
  el.appendChild(h);
  setTimeout(() => h.remove(), 700);
};

window.toggleChatHeart = async (msgId, currentLiked) => {
  if (!activeChatId) return;
  try {
    await updateDoc(doc(db, 'chats', activeChatId, 'messages', msgId), { liked: !currentLiked });
  } catch (_) {}
};

// Reels / Short Videos + Creator Audio System
let selectedReelData = '', selectedReelType = '';
let selectedReelAudioId = '', selectedReelAudioUrl = '', selectedReelAudioCreator = '';
window.reelsGlobalUnmuted = true;
let activeAudioPreviewEl = null;

function stopAudioPreviewEl() {
  if (activeAudioPreviewEl) {
    try { activeAudioPreviewEl.pause(); activeAudioPreviewEl.currentTime = 0; } catch (_) {}
    activeAudioPreviewEl = null;
  }
}

window.closeAudioTrackModal = () => {
  stopAudioPreviewEl();
  $('audioTrackModal')?.classList.remove('show');
};

window.syncManualReelAudioTitle = val => {
  const clean = (val || '').trim() || 'Original Audio';
  if (!selectedReelAudioUrl) {
    selectedReelAudioId = '';
    selectedReelAudioCreator = '';
  }
  const badge = $('reelPickedAudioBadge');
  if (badge) badge.textContent = `Using: ${clean}`;
};

window.handleReelAudioFileSelect = event => {
  const file = event.target.files?.[0];
  if (!file) return;
  if (file.size > 1.5 * 1024 * 1024) {
    alert('Audio file must be under 1.5 MB (around 30 seconds MP3/M4A).');
    event.target.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = async e => {
    selectedReelAudioUrl = e.target.result;
    const trackTitle = file.name.replace(/\.[^.]+$/, '').slice(0, 48) || 'Original Song';
    $('reelAudioInput').value = trackTitle;
    selectedReelAudioId = 'track_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    selectedReelAudioCreator = user?.displayName || 'Creator';
    const badge = $('reelPickedAudioBadge');
    if (badge) badge.textContent = `✅ Uploaded Track: ${trackTitle}`;
    try {
      const me = await getDoc(doc(db, 'users', user.uid));
      const md = me.data() || {};
      await setDoc(doc(db, 'audioTracks', selectedReelAudioId), {
        title: trackTitle,
        creatorId: user.uid,
        creatorName: md.displayName || user.displayName || 'Creator',
        creatorPhoto: md.photoURL || user.photoURL || '',
        audioData: selectedReelAudioUrl,
        usesCount: 0,
        createdAt: serverTimestamp()
      });
    } catch (_) {}
  };
  reader.readAsDataURL(file);
};

window.openReelSoundLibraryPicker = async () => {
  $('reelAudioPickerModal').classList.add('show');
  await renderReelSoundLibraryList('');
};

window.renderReelSoundLibraryList = async (filterTxt = '') => {
  const box = $('reelSoundLibraryList');
  if (!box) return;
  box.innerHTML = '<div class="muted small" style="padding:12px">Loading audio library...</div>';
  const qLower = (filterTxt || '').trim().toLowerCase();
  try {
    const [tracksSnap, reelsSnap] = await Promise.all([
      getDocs(query(collection(db, 'audioTracks'), limit(40))),
      getDocs(query(collection(db, 'reels'), limit(40)))
    ]);
    const items = [];
    const seen = new Set();
    tracksSnap.docs.forEach(d => {
      const t = d.data();
      seen.add(d.id);
      items.push({
        audioId: d.id,
        title: t.title || 'Original Track',
        creatorName: t.creatorName || 'Creator',
        audioData: t.audioData || '',
        usesCount: t.usesCount || 1
      });
    });
    reelsSnap.docs.forEach(d => {
      const r = d.data();
      const aid = r.audioId || ('reel_audio_' + d.id);
      if (seen.has(aid)) return;
      seen.add(aid);
      items.push({
        audioId: aid,
        title: r.audio || 'Original Audio',
        creatorName: r.authorName || 'Creator',
        audioData: r.audioData || '',
        usesCount: 1
      });
    });

    const filtered = qLower
      ? items.filter(it => it.title.toLowerCase().includes(qLower) || it.creatorName.toLowerCase().includes(qLower))
      : items;

    if (!filtered.length) {
      box.innerHTML = '<div class="muted small" style="padding:16px;text-align:center">No songs found. Upload your own song or type a song name!</div>';
      return;
    }

    box.innerHTML = filtered.map(it => `
      <div class="row" style="cursor:pointer;border-bottom:1px solid var(--line)" onclick="pickLibraryAudioForReel('${esc(it.audioId).replace(/'/g, "\\'")}', '${esc(it.title).replace(/'/g, "\\'")}', '${esc(it.creatorName).replace(/'/g, "\\'")}')">
        <div style="min-width:0">
          <b>🎵 ${esc(it.title)}</b>
          <div class="muted small">By ${esc(it.creatorName)}</div>
        </div>
        <button type="button" class="btn2" style="padding:6px 12px">Use</button>
      </div>
    `).join('');
  } catch (e) {
    box.innerHTML = `<div class="muted small" style="padding:12px">${esc(e.message)}</div>`;
  }
};

window.pickLibraryAudioForReel = async (audioId, title, creatorName) => {
  selectedReelAudioId = audioId;
  selectedReelAudioCreator = creatorName;
  selectedReelAudioUrl = '';
  try {
    const tDoc = await getDoc(doc(db, 'audioTracks', audioId));
    if (tDoc.exists() && tDoc.data().audioData) {
      selectedReelAudioUrl = tDoc.data().audioData;
    }
  } catch (_) {}
  if ($('reelAudioInput')) $('reelAudioInput').value = title;
  const badge = $('reelPickedAudioBadge');
  if (badge) badge.textContent = `🎵 Selected: ${title} (${creatorName})`;
  $('reelAudioPickerModal')?.classList.remove('show');
};

window.openAudioTrackPage = async (audioId, audioTitle, authorName, authorPhoto = '', sourceReelId = '') => {
  stopAllReelsAudio();
  stopAudioPreviewEl();
  const modal = $('audioTrackModal');
  const body = $('audioTrackModalBody');
  if (!modal || !body) return;
  modal.classList.add('show');
  body.innerHTML = '<div class="muted small" style="padding:20px;text-align:center">Loading reels using this audio...</div>';

  try {
    let trackAudioData = '';
    if (audioId) {
      try {
        const tSnap = await getDoc(doc(db, 'audioTracks', audioId));
        if (tSnap.exists()) trackAudioData = tSnap.data().audioData || '';
      } catch (_) {}
    }

    const snap = await getDocs(query(collection(db, 'reels'), limit(60)));
    const matchingReels = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(r => !blockedSet.has(r.authorId))
      .filter(r => {
        if (audioId && r.audioId === audioId) return true;
        if (sourceReelId && r.id === sourceReelId) return true;
        return (r.audio || '').trim().toLowerCase() === (audioTitle || '').trim().toLowerCase();
      })
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

    if (!trackAudioData) {
      const withData = matchingReels.find(r => r.audioData);
      if (withData) trackAudioData = withData.audioData;
    }

    const artHtml = authorPhoto ? `<img src="${authorPhoto}" alt="Audio">` : '🎵';
    const previewBtnHtml = trackAudioData
      ? `<button type="button" class="btn2" id="audioModalPlayBtn" onclick="toggleAudioModalPreview()">▶ Preview Track</button>`
      : '';

    const gridHtml = matchingReels.length
      ? matchingReels.map(r => {
          const media = r.mediaType === 'video'
            ? `<video src="${r.mediaData}" muted playsinline preload="metadata"></video>`
            : `<img src="${r.mediaData}" alt="Reel">`;
          return `<div class="audio-reel-thumb" onclick="closeAudioTrackModal();jumpToReelCard('${r.id}')">
            ${media}
            <div class="audio-reel-views">▶ ${r.likeCount || 0}</div>
          </div>`;
        }).join('')
      : '<div class="muted small" style="grid-column:1/-1;text-align:center;padding:18px">No reels yet on this audio. Be the first!</div>';

    body.innerHTML = `
      <div class="audio-track-hdr">
        <div class="audio-track-art">${artHtml}</div>
        <div style="flex:1;min-width:0">
          <b style="font-size:16px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(audioTitle || 'Original Audio')}</b>
          <div class="muted small" style="margin:3px 0">Original audio by <b>${esc(authorName || 'Creator')}</b></div>
          <div class="xs muted">${matchingReels.length} ${matchingReels.length === 1 ? 'reel' : 'reels'}</div>
        </div>
      </div>
      <div style="display:flex;gap:8px;margin-top:12px">
        ${previewBtnHtml}
        <button type="button" class="btn" style="flex:1" onclick="useAudioForNewReel('${esc(audioId || ('reel_audio_' + sourceReelId)).replace(/'/g, "\\'")}', '${esc(audioTitle || 'Original Audio').replace(/'/g, "\\'")}', '${esc(authorName || 'Creator').replace(/'/g, "\\'")}')">🎵 Use Audio</button>
      </div>
      <div class="audio-reels-grid">${gridHtml}</div>
    `;

    if (trackAudioData) {
      activeAudioPreviewEl = new Audio(trackAudioData);
      activeAudioPreviewEl.loop = true;
    }
  } catch (e) {
    body.innerHTML = `<div class="muted small" style="padding:16px">Error: ${esc(e.message)}</div>`;
  }
};

window.toggleAudioModalPreview = () => {
  if (!activeAudioPreviewEl) return;
  const btn = $('audioModalPlayBtn');
  if (activeAudioPreviewEl.paused) {
    activeAudioPreviewEl.play().catch(() => {});
    if (btn) btn.textContent = '⏸ Pause';
  } else {
    activeAudioPreviewEl.pause();
    if (btn) btn.textContent = '▶ Preview Track';
  }
};

window.useAudioForNewReel = async (audioId, title, creatorName) => {
  closeAudioTrackModal();
  openCreateReel();
  await pickLibraryAudioForReel(audioId, title, creatorName);
};

window.jumpToReelCard = reelId => {
  const card = document.querySelector(`.reel-card[data-reelid="${reelId}"]`);
  if (card) {
    card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
};

window.handleReelTap = (event, vid) => {
  if (event) event.stopPropagation();
  if (!vid) return;
  clearTimeout(vid._tapTimer);
  vid._tapTimer = setTimeout(() => {
    const card = vid.closest('.reel-card');
    const toast = card?.querySelector('.mute-toast');
    if (!vid.paused) {
      vid.pause();
      vid.muted = true;
      if (toast) {
        toast.textContent = '🔇 Muted • Paused';
        toast.classList.add('show');
        clearTimeout(toast._t);
      }
    } else {
      vid.muted = false;
      vid.volume = 1.0;
      window.reelsGlobalUnmuted = true;
      vid.play().catch(() => { vid.muted = true; vid.play().catch(() => {}); });
      if (toast) {
        toast.textContent = '🔊 Sound On';
        toast.classList.add('show');
        clearTimeout(toast._t);
        toast._t = setTimeout(() => toast.classList.remove('show'), 950);
      }
    }
  }, 220);
};
window.toggleReelMute = vid => window.handleReelTap(null, vid);

window.openCreateReel = () => {
  stopAllReelsAudio();
  selectedReelData = ''; selectedReelType = '';
  selectedReelAudioId = ''; selectedReelAudioUrl = ''; selectedReelAudioCreator = '';
  $('reelMediaInput').value = '';
  if ($('reelCustomAudioFile')) $('reelCustomAudioFile').value = '';
  $('reelCaptionInput').value = '';
  $('reelAudioInput').value = '';
  if ($('reelPickedAudioBadge')) $('reelPickedAudioBadge').textContent = 'Using: Original Audio';
  $('reelMediaStatus').textContent = 'Max duration: 30 seconds • Max size: 20 MB (100% Free).';
  $('createReelModal').classList.add('show');
};

function compressVideoToDataUrl(file, maxDurSec = 30) {
  return new Promise((resolve, reject) => {
    if (file.size <= 700 * 1024) {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(file);
      return;
    }
    const url = URL.createObjectURL(file);
    const vid = document.createElement('video');
    vid.src = url;
    vid.playsInline = true;
    vid.muted = false;
    vid.onloadedmetadata = () => {
      const dur = Math.min(vid.duration || 10, maxDurSec);
      const scale = Math.min(1, 360 / Math.max(vid.videoWidth || 360, 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round((vid.videoWidth || 360) * scale);
      canvas.height = Math.round((vid.videoHeight || 640) * scale);
      const ctx = canvas.getContext('2d');

      const stream = canvas.captureStream(20);
      try {
        const vidStream = vid.captureStream ? vid.captureStream() : (vid.mozCaptureStream ? vid.mozCaptureStream() : null);
        if (vidStream && vidStream.getAudioTracks().length > 0) {
          vidStream.getAudioTracks().forEach(t => stream.addTrack(t));
        } else {
          const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
          const srcNode = audioCtx.createMediaElementSource(vid);
          const dest = audioCtx.createMediaStreamDestination();
          srcNode.connect(dest);
          dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
        }
      } catch (_) {}

      const targetBits = Math.min(260000, Math.floor((640 * 1024 * 8) / Math.max(dur, 1)));
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus') ? 'video/webm;codecs=vp8,opus' : 'video/webm';
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: targetBits });
      const chunks = [];
      rec.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data); };
      rec.onstop = () => {
        URL.revokeObjectURL(url);
        const blob = new Blob(chunks, { type: 'video/webm' });
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      };

      let raf;
      const drawFrame = () => {
        if (vid.paused || vid.ended) return;
        ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
        $('reelMediaStatus').textContent = `Compressing video: ${Math.min(100, Math.round((vid.currentTime / dur) * 100))}%...`;
        raf = requestAnimationFrame(drawFrame);
      };

      vid.onended = () => { cancelAnimationFrame(raf); if (rec.state !== 'inactive') rec.stop(); };
      rec.start(250);
      vid.play().then(drawFrame).catch(err => { URL.revokeObjectURL(url); reject(err); });
      setTimeout(() => {
        if (!vid.paused) vid.pause();
        cancelAnimationFrame(raf);
        if (rec.state !== 'inactive') rec.stop();
      }, dur * 1000 + 300);
    };
    vid.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read video file.')); };
  });
}

window.handleReelMediaSelect = async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  const maxBytes = 20 * 1024 * 1024;
  if (file.size > maxBytes) {
    alert('File size must be 20 MB or less.');
    event.target.value = '';
    return;
  }
  if (file.type.startsWith('video/')) {
    $('reelMediaStatus').textContent = 'Checking video duration...';
    const tempVid = document.createElement('video');
    tempVid.preload = 'metadata';
    tempVid.onloadedmetadata = async () => {
      const dur = tempVid.duration || 0;
      URL.revokeObjectURL(tempVid.src);
      if (dur > 30.5) {
        alert('Video must be 30 seconds or shorter (selected: ' + Math.round(dur) + 's).');
        event.target.value = '';
        $('reelMediaStatus').textContent = 'Max duration: 30 seconds • Max size: 20 MB.';
        return;
      }
      try {
        $('publishReelBtn').disabled = true;
        selectedReelData = await compressVideoToDataUrl(file, 30);
        selectedReelType = 'video';
        $('reelMediaStatus').textContent = `✅ Video compressed & ready (${Math.round(dur)}s)!`;
      } catch (err) {
        alert('Video optimization failed: ' + err.message);
        $('reelMediaStatus').textContent = 'Try another short clip or photo.';
      } finally {
        $('publishReelBtn').disabled = false;
      }
    };
    tempVid.src = URL.createObjectURL(file);
  } else {
    $('reelMediaStatus').textContent = 'Optimizing photo...';
    compressImage(file, 900, 0.74, dataUrl => {
      selectedReelData = dataUrl;
      selectedReelType = 'image';
      $('reelMediaStatus').textContent = '✅ Reel photo ready!';
    });
  }
};

window.publishReel = async () => {
  if (!user) return;
  const caption = $('reelCaptionInput').value.trim();
  const audio = $('reelAudioInput').value.trim() || 'Original Audio';
  if (!selectedReelData) { alert('Please select a video or photo for your Reel.'); return; }
  const btn = $('publishReelBtn');
  btn.disabled = true;
  btn.textContent = 'Sharing...';
  try {
    const me = await getDoc(doc(db, 'users', user.uid));
    const md = me.data() || {};
    const finalAudioId = selectedReelAudioId || ('audio_' + audio.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 32));
    await addDoc(collection(db, 'reels'), {
      authorId: user.uid,
      authorName: md.displayName || user.displayName || 'Member',
      authorPhoto: md.photoURL || user.photoURL || '',
      mediaData: selectedReelData,
      mediaType: selectedReelType,
      caption,
      audio,
      audioId: finalAudioId,
      audioData: selectedReelAudioUrl || '',
      audioCreatorName: selectedReelAudioCreator || md.displayName || user.displayName || 'Member',
      likeCount: 0,
      createdAt: serverTimestamp()
    });
    $('createReelModal').classList.remove('show');
    go('reels');
  } catch (e) {
    alert('Upload error: ' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Share Reel';
  }
};

let currentReelFilter = 'all', activeCommentReelId = null;

window.switchReelFilter = mode => {
  currentReelFilter = mode;
  $('reelTabAll')?.classList.toggle('active', mode === 'all');
  $('reelTabFriends')?.classList.toggle('active', mode === 'friends');
  loadReels();
};

async function loadReels() {
  if (!user) return;
  const list = $('reelsList');
  list.innerHTML = '<div style="height:75vh;display:grid;place-items:center" class="muted">Loading Reels...</div>';
  try {
    const [snap, followingSnap] = await Promise.all([
      getDocs(query(collection(db, 'reels'), limit(40))),
      getDocs(collection(db, 'users', user.uid, 'following'))
    ]);
    const followingSet = new Set(followingSnap.docs.map(d => d.id));

    let docs = snap.docs
      .filter(d => !blockedSet.has(d.data().authorId))
      .sort((a, b) => (b.data().createdAt?.seconds || 0) - (a.data().createdAt?.seconds || 0));

    if (currentReelFilter === 'friends') {
      docs = docs.filter(d => followingSet.has(d.data().authorId) || d.data().authorId === user.uid);
    }

    if (!docs.length) {
      list.innerHTML = `<div style="height:75vh;display:grid;place-items:center;text-align:center;padding:24px"><div><div style="font-size:42px;margin-bottom:10px">🎬</div><b>${currentReelFilter === 'friends' ? 'No Friends Reels Yet' : 'No Reels Yet'}</b><p class="muted small">Tap ＋ at the top-left to share a Reel!</p></div></div>`;
      return;
    }

    const reelAuthorIds = [...new Set(docs.map(d => d.data().authorId).filter(Boolean))];
    await Promise.all(reelAuthorIds.map(aid => checkUserVerifiedById(aid)));
    const html = await Promise.all(docs.map(async d => {
      const r = d.data();
      const [likeSnap, commSnap] = await Promise.all([
        getDoc(doc(db, 'reels', d.id, 'likes', user.uid)),
        getDocs(query(collection(db, 'reels', d.id, 'comments'), limit(100)))
      ]);
      const isLiked = likeSnap.exists();
      const isSaved = savedSet.has('reel_' + d.id);
      const isMine = r.authorId === user.uid;
      const isFollowing = followingSet.has(r.authorId);

      const mediaTag = r.mediaType === 'video'
        ? `<video src="${r.mediaData}" autoplay loop playsinline onclick="handleReelTap(event, this)"></video><div class="mute-toast">🔇 Muted & Paused</div>`
        : `<img src="${r.mediaData}" alt="Reel">`;

      const followPill = isMine ? '' : `<button class="reel-follow-btn ${isFollowing ? 'following' : ''}" onclick="toggleReelFollow('${r.authorId}', this)">${isFollowing ? 'Following' : 'Follow'}</button>`;
      const discThumb = r.authorPhoto ? `<img src="${r.authorPhoto}" alt="Audio">` : `🎵`;
      const safeAudioId = esc(r.audioId || ('reel_audio_' + d.id)).replace(/'/g, "\\'");
      const safeAudioTitle = esc(r.audio || 'Original Audio').replace(/'/g, "\\'");
      const safeAudioCreator = esc(r.audioCreatorName || r.authorName || 'Member').replace(/'/g, "\\'");
      const safeAudioPhoto = esc(r.authorPhoto || '').replace(/'/g, "\\'");
      const openAudioCall = `event.stopPropagation();openAudioTrackPage('${safeAudioId}', '${safeAudioTitle}', '${safeAudioCreator}', '${safeAudioPhoto}', '${d.id}')`;
      const bgAudioTag = r.audioData ? `<audio class="reel-bg-audio" src="${r.audioData}" loop preload="auto"></audio>` : '';

      return `<div class="reel-card" data-reelid="${d.id}" ondblclick="clearTimeout(this.querySelector('video')?._tapTimer);triggerHeartBurst(this);likeReel('${d.id}', true)">
        ${mediaTag}
        ${bgAudioTag}
        <div class="reel-overlay">
          <div></div>
          <div class="reel-bottom">
            <div style="flex:1;min-width:0;padding-right:8px">
              <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
                <div style="display:flex;align-items:center;gap:8px;cursor:pointer" onclick="openUserProfile('${r.authorId}')">
                  ${avatarHtml(r.authorPhoto, r.authorName)}
                  <div>
                    <b style="font-size:14px">${esc(r.authorName || 'Member')}${verifiedBadgeHtml(!!verifiedUsersCache.get(r.authorId), true)}</b>
                    <div class="xs reel-audio-link" style="opacity:.92" onclick="${openAudioCall}">🎵 ${esc(r.audio || 'Original Audio')}</div>
                  </div>
                </div>
                ${followPill}
              </div>
              <div style="font-size:13px;line-height:1.35;max-height:38px;overflow:hidden">${esc(r.caption || '')}</div>
            </div>
            <div class="reel-side">
              <button class="reel-act ${isLiked ? 'liked' : ''}" id="reellike-${d.id}" onclick="likeReel('${d.id}')">
                <svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
                <span id="reelcnt-${d.id}">${r.likeCount || 'Likes'}</span>
              </button>
              <button class="reel-act" onclick="openReelComments('${d.id}')">
                <svg viewBox="0 0 24 24"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
                <span id="reelcommcnt-${d.id}">${commSnap.size}</span>
              </button>
              <button class="reel-act" onclick="repostReel('${d.id}', this)">
                <svg viewBox="0 0 24 24"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
                <span>${r.repostCount || 0}</span>
              </button>
              <button class="reel-act" onclick="shareReel('${d.id}')">
                <svg viewBox="0 0 24 24"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
              </button>
              <button class="reel-act ${isSaved ? 'saved' : ''}" id="reelsave-${d.id}" onclick="toggleSaveReel('${d.id}')">
                <svg viewBox="0 0 24 24"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
              </button>
              <button class="reel-act" onclick="openReelOptions('${d.id}', ${isMine})">
                <svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.5" fill="#fff"/><circle cx="12" cy="12" r="1.5" fill="#fff"/><circle cx="12" cy="19" r="1.5" fill="#fff"/></svg>
              </button>
              <div class="reel-disc" onclick="${openAudioCall}" title="View Audio & Reels">${discThumb}</div>
            </div>
          </div>
        </div>
      </div>`;
    }));
    list.innerHTML = html.join('');
    setupReelAutoPause();
  } catch (e) { list.innerHTML = `<div class="card muted">Reels error: ${esc(e.message)}</div>`; }
}

window.toggleReelFollow = async (authorId, btn) => {
  if (btn.classList.contains('following')) {
    await unfollowUser(authorId);
    btn.classList.remove('following');
    btn.textContent = 'Follow';
  } else {
    await followUser(authorId);
    btn.classList.add('following');
    btn.textContent = 'Following';
  }
};

window.openReelComments = async id => {
  activeCommentReelId = id;
  const s = await getDocs(query(collection(db, 'reels', id, 'comments'), orderBy('createdAt', 'asc'), limit(50)));
  $('reelCommentList').innerHTML = s.docs.map(x => `<p style="margin:8px 0"><b>${esc(x.data().authorName)}</b> ${esc(x.data().text)}</p>`).join('') || '<p class="muted small">No comments yet.</p>';
  const cnt = $('reelcommcnt-' + id);
  if (cnt) cnt.textContent = s.size;
  $('reelCommentModal').classList.add('show');
};

window.sendReelComment = async () => {
  const text = $('reelCommentText').value.trim();
  if (!text || !activeCommentReelId) return;
  const btn = $('sendReelCommentBtn');
  if (btn) btn.disabled = true;
  try {
    const me = await getDoc(doc(db, 'users', user.uid));
    await addDoc(collection(db, 'reels', activeCommentReelId, 'comments'), {
      authorId: user.uid,
      authorName: me.data()?.displayName || 'Member',
      text,
      createdAt: serverTimestamp()
    });
    $('reelCommentText').value = '';
    await openReelComments(activeCommentReelId);
  } finally {
    if (btn) btn.disabled = false;
  }
};

window.repostReel = async (id, btn) => {
  try {
    const rRef = doc(db, 'reels', id);
    const snap = await getDoc(rRef);
    const next = (snap.data()?.repostCount || 0) + 1;
    await updateDoc(rRef, { repostCount: next });
    const span = btn.querySelector('span');
    if (span) span.textContent = next;
  } catch (_) {}
};

window.shareReel = id => {
  const url = location.href + '#reel-' + id;
  if (navigator.share) navigator.share({ title: 'Quickgram Reel', url });
  else alert('Reel link: ' + url);
};

window.toggleSaveReel = async id => {
  const key = 'reel_' + id;
  const ref = doc(db, 'users', user.uid, 'saved', key);
  const btn = $('reelsave-' + id);
  if (savedSet.has(key)) {
    await deleteDoc(ref);
    savedSet.delete(key);
    btn?.classList.remove('saved');
  } else {
    await setDoc(ref, { reelId: id, savedAt: serverTimestamp() });
    savedSet.add(key);
    btn?.classList.add('saved');
  }
};

window.openReelOptions = (id, isMine) => {
  $('reelOptionsBody').innerHTML = isMine
    ? `<div class="row" style="color:#ff6b7a;font-weight:700;cursor:pointer" onclick="$('reelOptionsModal').classList.remove('show');deleteReel('${id}')"><span>🗑 Delete Reel</span></div>`
    : `<div class="row" style="color:#ff6b7a;font-weight:700;cursor:pointer" onclick="$('reelOptionsModal').classList.remove('show');reportPost('${id}')"><span>⚠️ Report Reel</span></div>`;
  $('reelOptionsModal').classList.add('show');
};

function setupReelAutoPause() {
  const observer = new IntersectionObserver(entries => {
    const isReelsActive = $('reels')?.classList.contains('active');
    entries.forEach(entry => {
      const vid = entry.target.querySelector('video');
      const bgAud = entry.target.querySelector('audio.reel-bg-audio');
      if (isReelsActive && entry.isIntersecting && entry.intersectionRatio >= 0.6) {
        if (vid) {
          vid.muted = !!bgAud;
          vid.volume = 1.0;
          window.reelsGlobalUnmuted = true;
          const toast = entry.target.querySelector('.mute-toast');
          if (toast) toast.classList.remove('show');
          vid.play().catch(() => { vid.muted = true; vid.play().catch(() => {}); });
        }
        if (bgAud) {
          bgAud.currentTime = 0;
          bgAud.play().catch(() => {});
        }
      } else {
        if (vid) {
          vid.pause();
          vid.muted = true;
        }
        if (bgAud) {
          bgAud.pause();
        }
      }
    });
  }, { root: $('reelsList'), threshold: [0.2, 0.6] });

  document.querySelectorAll('#reelsList .reel-card').forEach(card => observer.observe(card));
}

window.likeReel = async (id, onlyAdd = false) => {
  try {
    const l = doc(db, 'reels', id, 'likes', user.uid), s = await getDoc(l);
    if (s.exists()) { if (onlyAdd) return; await deleteDoc(l); }
    else { await setDoc(l, { userId: user.uid, createdAt: serverTimestamp() }); }
    const all = await getDocs(collection(db, 'reels', id, 'likes'));
    await updateDoc(doc(db, 'reels', id), { likeCount: all.size });
    const btn = $('reellike-' + id), cnt = $('reelcnt-' + id);
    if (btn) btn.classList.toggle('liked', !s.exists());
    if (cnt) cnt.textContent = all.size || 'Likes';
  } catch (e) { alert(e.message); }
};

window.deleteReel = async id => {
  if (!confirm('Delete this Reel?')) return;
  await deleteDoc(doc(db, 'reels', id));
  loadReels();
};

let hiddenPostsSet = new Set(JSON.parse(localStorage.getItem('qg_hidden_posts') || '[]'));
let editingPostId = null;

window.openPostOptions = async id => {
  const snap = await getDoc(doc(db, 'posts', id));
  if (!snap.exists()) return;
  const p = snap.data();
  const isMine = p.authorId === user.uid;
  const isSaved = savedSet.has(id);

  const topCards = `
    <div class="ig-sheet-top">
      <button class="ig-qcard" onclick="toggleSavePost('${id}');$('postOptionsModal').classList.remove('show')">
        <span class="ico">🔖</span><span>${isSaved ? 'Saved' : 'Save'}</span>
      </button>
      <button class="ig-qcard" onclick="$('postOptionsModal').classList.remove('show');sharePost('${id}')">
        <span class="ico">↗</span><span>Share</span>
      </button>
      <button class="ig-qcard" onclick="$('postOptionsModal').classList.remove('show');showPostQR('${id}', '${esc(p.authorName || 'Member').replace(/'/g, "\'")}')">
        <span class="ico">📱</span><span>QR code</span>
      </button>
    </div>`;

  const ownerItems = isMine ? `
    <div class="ig-mlist">
      <div class="ig-mitem" onclick="$('postOptionsModal').classList.remove('show');openEditPost('${id}')"><span>✏️</span><span>Edit</span></div>
      <div class="ig-mitem danger" onclick="$('postOptionsModal').classList.remove('show');deletePost('${id}')"><span>🗑</span><span>Delete</span></div>
    </div>` : '';

  const generalItems = `
    <div class="ig-mlist">
      <div class="ig-mitem" onclick="$('postOptionsModal').classList.remove('show');showWhySeeingPost('${esc(p.authorName || 'Member').replace(/'/g, "\'")}', ${isMine})"><span>ⓘ</span><span>Why you're seeing this post</span></div>
      ${!isMine ? `<div class="ig-mitem" onclick="$('postOptionsModal').classList.remove('show');markNotInterested('${id}')"><span>👁‍🗨</span><span>Not interested</span></div>` : ''}
      <div class="ig-mitem" onclick="$('postOptionsModal').classList.remove('show');showAboutAccount('${p.authorId}')"><span>👤</span><span>About this account</span></div>
      ${!isMine ? `<div class="ig-mitem danger" onclick="$('postOptionsModal').classList.remove('show');reportPost('${id}')"><span>⚠️</span><span>Report</span></div>` : ''}
    </div>
    <div class="ig-mlist">
      <div class="ig-mitem" onclick="$('postOptionsModal').classList.remove('show');showContentPrefs()"><span>⚙️</span><span>Manage content preferences</span></div>
    </div>`;

  $('postOptionsBody').innerHTML = topCards + ownerItems + generalItems;
  $('postOptionsModal').classList.add('show');
};

window.showPostQR = (id, authorName) => {
  const url = `${location.origin}/#post-${id}`;
  $('postInfoBody').innerHTML = `
    <div style="text-align:center;font-weight:700;margin-bottom:8px">Post QR Code</div>
    <div class="qr-box">
      <img src="https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(url)}" alt="QR Code" style="width:180px;height:180px;margin:auto;display:block">
      <div style="font-weight:800;margin-top:10px;font-size:15px">@${esc(authorName)}</div>
      <div style="font-size:11px;color:#555;margin-top:4px;word-break:break-all">${esc(url)}</div>
    </div>
    <button class="btn" onclick="sharePost('${id}')">Share Link</button>`;
  $('postInfoModal').classList.add('show');
};

window.showWhySeeingPost = (authorName, isMine) => {
  $('postInfoBody').innerHTML = `
    <div style="text-align:center;font-weight:700;padding-bottom:10px;border-bottom:1px solid var(--line)">Why you're seeing this post</div>
    <div style="padding:14px 4px;line-height:1.5">
      ${isMine
        ? 'You are seeing this post because <b>you shared it</b> on Quickgram.'
        : `You are seeing this post because you follow <b>${esc(authorName)}</b> on Quickgram.`}
    </div>`;
  $('postInfoModal').classList.add('show');
};

window.markNotInterested = id => {
  hiddenPostsSet.add(id);
  localStorage.setItem('qg_hidden_posts', JSON.stringify([...hiddenPostsSet]));
  const el = $('post-' + id);
  if (el) el.innerHTML = `<div class="card" style="text-align:center"><div style="font-weight:700;margin-bottom:4px">Post hidden</div><div class="muted small" style="margin-bottom:10px">We'll show fewer posts like this.</div><button class="btn2" onclick="undoNotInterested('${id}')">Undo</button></div>`;
};

window.undoNotInterested = id => {
  hiddenPostsSet.delete(id);
  localStorage.setItem('qg_hidden_posts', JSON.stringify([...hiddenPostsSet]));
  loadFeed();
};

window.showAboutAccount = async uid => {
  const snap = await getDoc(doc(db, 'users', uid));
  const d = snap.data() || {};
  const joined = d.createdAt?.seconds ? new Date(d.createdAt.seconds * 1000).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : '2026';
  $('postInfoBody').innerHTML = `
    <div style="text-align:center;font-weight:700;padding-bottom:10px;border-bottom:1px solid var(--line)">About this account</div>
    <div style="text-align:center;padding:16px 0">
      <div style="display:inline-block">${avatarHtml(d.photoURL, d.displayName)}</div>
      <div style="font-weight:700;font-size:16px;margin-top:8px">${esc(d.displayName || 'Member')}</div>
      <div class="muted small">${esc(d.bio || '')}</div>
    </div>
    <div class="row"><span>📅 Date joined</span><b>${joined}</b></div>
    <div class="row"><span>🔒 Account status</span><b>${d.isPrivate !== false ? 'Private' : 'Public'}</b></div>`;
  $('postInfoModal').classList.add('show');
};

window.showContentPrefs = () => {
  $('postInfoBody').innerHTML = `
    <div style="text-align:center;font-weight:700;padding-bottom:10px;border-bottom:1px solid var(--line)">Content preferences</div>
    <div class="row"><span>Hidden ("Not interested") posts</span><b>${hiddenPostsSet.size}</b></div>
    <button class="btn2" style="width:100%;margin-top:10px" onclick="hiddenPostsSet.clear();localStorage.removeItem('qg_hidden_posts');$('postInfoModal').classList.remove('show');loadFeed()">Reset hidden posts</button>`;
  $('postInfoModal').classList.add('show');
};

window.openEditPost = async id => {
  editingPostId = id;
  const snap = await getDoc(doc(db, 'posts', id));
  const d = snap.data() || {};
  $('editPostCaptionInput').value = d.caption || '';
  $('editPostLocInput').value = d.location || '';
  $('editPostModal').classList.add('show');
};

window.saveEditedPost = async () => {
  if (!editingPostId) return;
  const btn = $('saveEditPostBtn');
  btn.disabled = true;
  try {
    await updateDoc(doc(db, 'posts', editingPostId), {
      caption: $('editPostCaptionInput').value.trim(),
      location: $('editPostLocInput').value.trim()
    });
    $('editPostModal').classList.remove('show');
    loadFeed();
    loadProfile();
  } catch (e) { alert(e.message); }
  finally { btn.disabled = false; }
};

let activeLiveStreamId = null;
let activeLiveIsHost = false;
let activeLiveStreamObj = null;
let liveFacingMode = 'user';
let liveMicOn = true;
let liveCamOn = true;
let liveDocUnsub = null;
let liveCommentsUnsub = null;
let liveStreamsFeedUnsub = null;
let lastLiveHeartTs = 0;

function spawnFloatingLiveHeart(emoji = '❤️') {
  const studio = $('liveStudioModal');
  if (!studio || !studio.classList.contains('show')) return;
  const h = document.createElement('div');
  h.className = 'live-floating-heart';
  h.textContent = emoji;
  h.style.right = `${18 + Math.floor(Math.random() * 42)}px`;
  studio.appendChild(h);
  setTimeout(() => { try { h.remove(); } catch (_) {} }, 1250);
}

async function attachLiveCameraStream(mode = 'user') {
  try {
    if (activeLiveStreamObj) {
      activeLiveStreamObj.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
      activeLiveStreamObj = null;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return false;

    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: { facingMode: { exact: mode } }
      });
    } catch (_) {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: { facingMode: { ideal: mode } }
      });
    }

    activeLiveStreamObj = stream;
    stream.getAudioTracks().forEach(t => { t.enabled = liveMicOn; });
    stream.getVideoTracks().forEach(t => { t.enabled = liveCamOn; });

    const vidEl = $('liveCameraVideo');
    const fbEl = $('liveVideoFallback');
    if (vidEl) {
      vidEl.srcObject = stream;
      vidEl.muted = true;
      vidEl.classList.toggle('mirrored', mode === 'user');
      vidEl.play().catch(() => {});
    }
    if (fbEl) fbEl.classList.add('hidden');
    return true;
  } catch (err) {
    console.warn('Live camera error:', err);
    return false;
  }
}

function subscribeToLiveRoom(streamId, isHost, initialMeta = {}) {
  if (liveDocUnsub) { liveDocUnsub(); liveDocUnsub = null; }
  if (liveCommentsUnsub) { liveCommentsUnsub(); liveCommentsUnsub = null; }

  activeLiveStreamId = streamId;
  activeLiveIsHost = isHost;

  $('liveStudioModal')?.classList.add('show');
  $('liveHostNameHud').textContent = initialMeta.hostName || 'Live Host';
  $('liveTopicLabel').textContent = initialMeta.title ? `🎬 ${initialMeta.title}` : '';
  $('liveViewerCountBadge').textContent = `👁 ${Math.max(1, (initialMeta.viewers || []).length || 1)}`;
  if ($('liveEndOrLeaveBtn')) {
    $('liveEndOrLeaveBtn').textContent = isHost ? 'End Live' : 'Leave';
  }
  if ($('liveFlipBtn')) $('liveFlipBtn').classList.toggle('hidden', !isHost);
  if ($('liveMicBtn')) $('liveMicBtn').classList.toggle('hidden', !isHost);
  if ($('liveCamBtn')) $('liveCamBtn').classList.toggle('hidden', !isHost);

  if (!isHost) {
    const vidEl = $('liveCameraVideo');
    const fbEl = $('liveVideoFallback');
    if (vidEl) vidEl.srcObject = null;
    if (fbEl) {
      fbEl.classList.remove('hidden');
      $('liveFallbackHost').textContent = `🔴 ${initialMeta.hostName || 'Creator'} is LIVE`;
      $('liveFallbackSub').textContent = initialMeta.title || 'Live broadcast in progress';
    }
  }

  liveDocUnsub = onSnapshot(doc(db, 'liveStreams', streamId), snap => {
    if (!snap.exists()) {
      cleanupLiveStudioUI();
      return;
    }
    const d = snap.data();
    const vCount = Array.isArray(d.viewers) ? Math.max(1, d.viewers.length) : 1;
    if ($('liveViewerCountBadge')) $('liveViewerCountBadge').textContent = `👁 ${vCount}`;
    if ($('liveHostNameHud')) $('liveHostNameHud').textContent = d.hostName || 'Live Host';
    if ($('liveTopicLabel')) $('liveTopicLabel').textContent = d.title ? `🎬 ${d.title}` : '';

    if (d.lastHeartAt && d.lastHeartAt > lastLiveHeartTs) {
      lastLiveHeartTs = d.lastHeartAt;
      spawnFloatingLiveHeart('❤️');
    }

    if (d.status === 'ended') {
      alert((d.hostName || 'Host') + ' ended the live broadcast.');
      cleanupLiveStudioUI();
    }
  });

  const cQuery = query(collection(db, 'liveStreams', streamId, 'comments'), orderBy('createdAt', 'asc'), limit(60));
  liveCommentsUnsub = onSnapshot(cQuery, snap => {
    const box = $('liveChatMessagesList');
    if (!box) return;
    box.innerHTML = snap.docs.map(docSnap => {
      const cm = docSnap.data();
      return `<div class="live-chat-msg"><b>${esc(cm.senderName || 'Viewer')}:</b> ${esc(cm.text || '')}</div>`;
    }).join('');
    box.scrollTop = box.scrollHeight;
  });
}

function cleanupLiveStudioUI() {
  if (liveDocUnsub) { liveDocUnsub(); liveDocUnsub = null; }
  if (liveCommentsUnsub) { liveCommentsUnsub(); liveCommentsUnsub = null; }
  if (activeLiveStreamObj) {
    activeLiveStreamObj.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
    activeLiveStreamObj = null;
  }
  const vidEl = $('liveCameraVideo');
  if (vidEl) vidEl.srcObject = null;
  activeLiveStreamId = null;
  activeLiveIsHost = false;
  $('liveStudioModal')?.classList.remove('show');
}

window.openLiveModal = () => {
  if (typeof stopAllReelsAudio === 'function') stopAllReelsAudio();
  if ($('liveTitleInput')) $('liveTitleInput').value = '';
  $('liveModal')?.classList.add('show');
};

window.startLiveBroadcast = async () => {
  if (!user) return;
  const btn = $('goLiveStartBtn');
  if (btn) btn.disabled = true;
  try {
    const title = ($('liveTitleInput')?.value || '').trim();
    const me = await getDoc(doc(db, 'users', user.uid));
    const md = me.data() || {};
    const hostName = md.displayName || user.displayName || 'Member';
    const hostPhoto = md.photoURL || user.photoURL || '';

    liveFacingMode = 'user';
    liveMicOn = true;
    liveCamOn = true;
    $('liveMicBtn')?.classList.remove('off');
    $('liveCamBtn')?.classList.remove('off');

    $('liveModal')?.classList.remove('show');
    await attachLiveCameraStream('user');

    const sRef = await addDoc(collection(db, 'liveStreams'), {
      hostId: user.uid,
      hostName,
      hostPhoto,
      title,
      status: 'live',
      viewers: [user.uid],
      lastHeartAt: 0,
      startedAtMs: Date.now(),
      createdAt: serverTimestamp()
    });

    subscribeToLiveRoom(sRef.id, true, { hostName, title, viewers: [user.uid] });
  } catch (e) {
    alert('Could not start live: ' + e.message);
    cleanupLiveStudioUI();
  } finally {
    if (btn) btn.disabled = false;
  }
};

window.watchLiveBroadcast = async streamId => {
  if (!streamId || !user) return;
  if (typeof stopAllReelsAudio === 'function') stopAllReelsAudio();
  try {
    const snap = await getDoc(doc(db, 'liveStreams', streamId));
    if (!snap.exists() || snap.data().status !== 'live') {
      alert('This live stream has ended.');
      return;
    }
    const data = snap.data();
    const nextViewers = Array.from(new Set([...(data.viewers || []), user.uid]));
    await updateDoc(doc(db, 'liveStreams', streamId), { viewers: nextViewers }).catch(() => {});
    subscribeToLiveRoom(streamId, false, { ...data, viewers: nextViewers });
  } catch (e) {
    alert('Unable to join live: ' + e.message);
  }
};

window.flipLiveStreamCamera = async () => {
  if (!activeLiveIsHost) return;
  liveFacingMode = liveFacingMode === 'user' ? 'environment' : 'user';
  await attachLiveCameraStream(liveFacingMode);
};

window.toggleLiveStreamMic = () => {
  if (!activeLiveIsHost) return;
  liveMicOn = !liveMicOn;
  $('liveMicBtn')?.classList.toggle('off', !liveMicOn);
  if (activeLiveStreamObj) {
    activeLiveStreamObj.getAudioTracks().forEach(t => { t.enabled = liveMicOn; });
  }
};

window.toggleLiveStreamCam = () => {
  if (!activeLiveIsHost) return;
  liveCamOn = !liveCamOn;
  $('liveCamBtn')?.classList.toggle('off', !liveCamOn);
  if (activeLiveStreamObj) {
    activeLiveStreamObj.getVideoTracks().forEach(t => { t.enabled = liveCamOn; });
  }
};

window.sendLiveChatComment = async () => {
  if (!activeLiveStreamId || !user) return;
  const inp = $('liveChatInput');
  const txt = (inp?.value || '').trim();
  if (!txt) return;
  inp.value = '';
  try {
    await addDoc(collection(db, 'liveStreams', activeLiveStreamId, 'comments'), {
      senderId: user.uid,
      senderName: user.displayName || 'Member',
      text: txt,
      createdAt: serverTimestamp()
    });
  } catch (_) {}
};

window.sendLiveHeartReaction = async () => {
  spawnFloatingLiveHeart('❤️');
  if (!activeLiveStreamId) return;
  try {
    await updateDoc(doc(db, 'liveStreams', activeLiveStreamId), { lastHeartAt: Date.now() });
  } catch (_) {}
};

window.stopOrLeaveLiveStream = async () => {
  const sid = activeLiveStreamId;
  const isHost = activeLiveIsHost;
  cleanupLiveStudioUI();
  if (!sid) return;
  try {
    if (isHost) {
      await updateDoc(doc(db, 'liveStreams', sid), { status: 'ended' });
    } else if (user) {
      const snap = await getDoc(doc(db, 'liveStreams', sid));
      if (snap.exists()) {
        const filtered = (snap.data().viewers || []).filter(uid => uid !== user.uid);
        await updateDoc(doc(db, 'liveStreams', sid), { viewers: filtered });
      }
    }
  } catch (_) {}
};

function startLiveStreamsBannerListener() {
  if (liveStreamsFeedUnsub) { liveStreamsFeedUnsub(); liveStreamsFeedUnsub = null; }
  const q = query(collection(db, 'liveStreams'), limit(15));
  liveStreamsFeedUnsub = onSnapshot(q, snap => {
    const feedSec = $('feed');
    if (!feedSec) return;
    const now = Date.now();
    const activeStreams = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(s => s.status === 'live' && s.hostId !== user?.uid && (now - (s.startedAtMs || now)) < 6 * 3600 * 1000);

    let banner = $('liveFeedActiveBanner');
    if (!activeStreams.length) {
      if (banner) banner.remove();
      return;
    }
    const topStream = activeStreams[0];
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'liveFeedActiveBanner';
      banner.className = 'live-active-banner';
      feedSec.insertBefore(banner, feedSec.firstChild);
    }
    banner.onclick = () => watchLiveBroadcast(topStream.id);
    banner.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;min-width:0">
        <span class="live-pill-badge">LIVE</span>
        <div style="min-width:0">
          <b style="font-size:13.5px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(topStream.hostName || 'Creator')} is live</b>
          <span class="xs muted">${esc(topStream.title || 'Tap to join live broadcast')}</span>
        </div>
      </div>
      <span class="btn2" style="padding:6px 12px;font-size:12px">Watch</span>
    `;
  }, () => {});
}

window.openMyList = async type => {
  $('userListTitle').textContent = type === 'followers' ? 'Followers' : 'Following';
  $('userListContent').innerHTML = '<div class="muted small" style="text-align:center;padding:16px">Loading...</div>';
  $('userListModal').classList.add('show');
  try {
    const snap = await getDocs(collection(db, 'users', user.uid, type));
    if (snap.empty) {
      $('userListContent').innerHTML = `<div class="muted small" style="text-align:center;padding:20px">No ${type} yet.</div>`;
      return;
    }
    const list = await Promise.all(snap.docs.map(async d => {
      const uSnap = await getDoc(doc(db, 'users', d.id));
      const ud = uSnap.data() || {};
      return `<div class="row" style="cursor:pointer" onclick="$('userListModal').classList.remove('show');openUserProfile('${d.id}')">
        <div style="display:flex;align-items:center;gap:10px">${avatarHtml(ud.photoURL, ud.displayName)}<div><b>${esc(ud.displayName || 'Member')}</b><div class="muted small">@${esc(ud.username || 'user')}</div></div></div>
      </div>`;
    }));
    $('userListContent').innerHTML = list.join('');
  } catch (e) {
    $('userListContent').innerHTML = `<div class="muted small" style="text-align:center;padding:16px">Error: ${esc(e.message)}</div>`;
  }
};

// Photo Cropper Logic
let activeCropType = null;
let rawCropImage = null;
let cropCanvas, cropCtx;
let cropScale = 1, cropOffsetX = 0, cropOffsetY = 0;
let isDragging = false, startX = 0, startY = 0;

window.initCropper = (dataUrl, type) => {
  activeCropType = type;
  rawCropImage = new Image();
  rawCropImage.onload = () => {
    cropCanvas = document.getElementById('cropCanvas');
    cropCtx = cropCanvas.getContext('2d');
    cropCanvas.width = 300;
    cropCanvas.height = 300;
    cropScale = Math.max(300 / rawCropImage.width, 300 / rawCropImage.height);
    cropOffsetX = (300 - rawCropImage.width * cropScale) / 2;
    cropOffsetY = (300 - rawCropImage.height * cropScale) / 2;
    drawCrop();
    document.getElementById('cropModal').classList.add('show');
  };
  rawCropImage.src = dataUrl;
};

function drawCrop() {
  if (!cropCtx || !rawCropImage) return;
  cropCtx.clearRect(0, 0, 300, 300);
  cropCtx.save();
  cropCtx.translate(cropOffsetX, cropOffsetY);
  cropCtx.scale(cropScale, cropScale);
  cropCtx.drawImage(rawCropImage, 0, 0);
  cropCtx.restore();
  cropCtx.strokeStyle = '#0095f6';
  cropCtx.lineWidth = 2;
  cropCtx.strokeRect(10, 10, 280, 280);
}

window.cancelCrop = () => {
  document.getElementById('cropModal').classList.remove('show');
  rawCropImage = null;
};

window.applyCrop = () => {
  const croppedDataUrl = cropCanvas.toDataURL('image/jpeg', 0.85);
  document.getElementById('cropModal').classList.remove('show');
  if (activeCropType === 'post') {
    selectedImageData = croppedDataUrl;
    document.getElementById('photoPreview').src = selectedImageData;
    document.getElementById('photoPreviewWrap').classList.remove('hidden');
    document.getElementById('postMsg').textContent = '';
  } else if (activeCropType === 'avatar') {
    selectedAvatarData = croppedDataUrl;
    alert('Profile photo cropped & ready! Tap "Done" to save.');
  }
};

setTimeout(() => {
  const c = document.getElementById('cropCanvas');
  if (c) {
    c.onmousedown = e => { isDragging = true; startX = e.clientX - cropOffsetX; startY = e.clientY - cropOffsetY; };
    window.onmousemove = e => { if (!isDragging) return; cropOffsetX = e.clientX - startX; cropOffsetY = e.clientY - startY; drawCrop(); };
    window.onmouseup = () => { isDragging = false; };
    c.ontouchstart = e => { if(e.touches.length===1){ isDragging = true; startX = e.touches[0].clientX - cropOffsetX; startY = e.touches[0].clientY - cropOffsetY; } };
    c.ontouchmove = e => { if (!isDragging || e.touches.length!==1) return; cropOffsetX = e.touches[0].clientX - startX; cropOffsetY = e.touches[0].clientY - startY; drawCrop(); };
    c.ontouchend = () => { isDragging = false; };
  }
}, 1000);

window.closeStorySubModal = modalId => {
  $(modalId)?.classList.remove('show');
  if ($('storyViewer')?.classList.contains('show')) {
    if (storyTimer) clearTimeout(storyTimer);
    storyTimer = setTimeout(() => nextStory(), 4000);
  }
};

window.openStoryActivity = async () => {
  const st = activeStories[currentStoryIdx];
  if (!st) return;
  if (storyTimer) clearTimeout(storyTimer);
  $('storyViewersCountTitle').textContent = '👁 Loading viewers...';
  $('storyViewersList').innerHTML = '<div class="muted small" style="padding:14px;text-align:center">Checking views...</div>';
  $('storyActivityModal').classList.add('show');
  try {
    const snap = await getDocs(collection(db, 'stories', st.id, 'views'));
    const count = snap.size;
    $('storyViewersCountTitle').textContent = `👁 Seen by ${count} ${count === 1 ? 'person' : 'people'}`;
    if (count === 0) {
      $('storyViewersList').innerHTML = '<div class="muted small" style="padding:20px;text-align:center">No viewers yet. When followers view your story, their names will appear here.</div>';
    } else {
      $('storyViewersList').innerHTML = snap.docs.map(d => {
        const v = d.data();
        return `<div class="row" style="cursor:pointer" onclick="closeStorySubModal('storyActivityModal');closeStoryViewer();openUserProfile('${v.uid || d.id}')">
          <div style="display:flex;align-items:center;gap:10px">
            ${avatarHtml(v.photoURL, v.displayName)}
            <div>
              <b>${esc(v.displayName || 'Member')}</b>
              ${v.username ? `<div class="muted small">@${esc(v.username)}</div>` : ''}
            </div>
          </div>
          <span class="muted small">Viewed</span>
        </div>`;
      }).join('');
    }
  } catch (e) {
    $('storyViewersCountTitle').textContent = '👁 Story Views';
    $('storyViewersList').innerHTML = `<div class="muted small" style="padding:14px">${esc(e.message)}</div>`;
  }
};

window.openStoryShare = () => {
  if (storyTimer) clearTimeout(storyTimer);
  $('storyShareModal').classList.add('show');
};

window.shareStoryWhatsApp = () => {
  const st = activeStories[currentStoryIdx];
  const url = `${location.origin}/#story-${st?.id || ''}`;
  const msg = encodeURIComponent(`Check out ${st?.authorName || 'my'} story on Quickgram: ${url}`);
  window.open(`https://wa.me/?text=${msg}`, '_blank');
};

window.copyStoryLink = () => {
  const st = activeStories[currentStoryIdx];
  const url = `${location.origin}/#story-${st?.id || ''}`;
  navigator.clipboard?.writeText(url);
  alert('Story link copied!');
  closeStorySubModal('storyShareModal');
};

window.nativeShareStory = () => {
  const st = activeStories[currentStoryIdx];
  const url = `${location.origin}/#story-${st?.id || ''}`;
  if (navigator.share) {
    navigator.share({ title: `${st?.authorName || 'Quickgram'} Story`, text: st?.text || 'Watch story on Quickgram', url }).catch(() => {});
  } else {
    copyStoryLink();
  }
};

let userHighlightsCache = [];
let selectedHighlightStoryIds = new Set();
let candidateHighlightStories = [];

function renderHighlightsBar(containerId, highlights, includeNewBtn) {
  const bar = $(containerId);
  if (!bar) return;
  const newBtnHtml = includeNewBtn ? `
    <div class="hl-item" onclick="openHighlightCreator()">
      <div class="hl-ring new-btn">+</div>
      <div class="hl-label">New</div>
    </div>` : '';

  const hlHtml = (highlights || []).map((hl, idx) => {
    const firstItem = (hl.items && hl.items[0]) || {};
    const thumb = firstItem.imageData
      ? `<img src="${firstItem.imageData}" alt="${esc(hl.title || 'Highlight')}">`
      : `<div class="hl-thumb-text">${esc((firstItem.text || hl.title || '★').slice(0, 14))}</div>`;
    return `
      <div class="hl-item" onclick="openHighlightViewer('${containerId}', ${idx})">
        <div class="hl-ring">${thumb}</div>
        <div class="hl-label">${esc(hl.title || 'Highlight')}</div>
      </div>`;
  }).join('');

  bar.innerHTML = newBtnHtml + hlHtml;
  if (!includeNewBtn) {
    bar.classList.toggle('hidden', !highlights || highlights.length === 0);
  }
}

async function loadUserHighlights(uid, containerId, includeNewBtn) {
  if (!uid) return;
  try {
    const snap = await getDocs(collection(db, 'users', uid, 'highlights'));
    const list = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));
    if (includeNewBtn) userHighlightsCache = list;
    else window._visitedHighlightsCache = list;
    renderHighlightsBar(containerId, list, includeNewBtn);
  } catch (_) {
    if (includeNewBtn) renderHighlightsBar(containerId, [], true);
  }
}

window.openHighlightCreator = async (preselectedStory = null) => {
  if (storyTimer) clearTimeout(storyTimer);
  if (!user) return;
  selectedHighlightStoryIds = new Set();
  candidateHighlightStories = [];
  $('highlightTitleInput').value = preselectedStory?.text ? preselectedStory.text.slice(0, 20) : '';

  const seenIds = new Set();
  if (preselectedStory) {
    const pid = preselectedStory.id || ('current_' + Date.now());
    candidateHighlightStories.push({ ...preselectedStory, id: pid });
    selectedHighlightStoryIds.add(pid);
    seenIds.add(pid);
  }

  try {
    const stSnap = await getDocs(query(collection(db, 'stories'), where('authorId', '==', user.uid), limit(40)));
    stSnap.docs.forEach(d => {
      if (!seenIds.has(d.id)) {
        seenIds.add(d.id);
        candidateHighlightStories.push({ id: d.id, ...d.data() });
      }
    });
  } catch (_) {}

  userHighlightsCache.forEach(hl => {
    (hl.items || []).forEach(it => {
      const sid = it.id || ('hl_item_' + Math.random().toString(36).slice(2, 8));
      if (!seenIds.has(sid)) {
        seenIds.add(sid);
        candidateHighlightStories.push({ ...it, id: sid });
      }
    });
  });

  const grid = $('highlightStoryPicker');
  if (!candidateHighlightStories.length) {
    grid.innerHTML = '<div class="muted small" style="grid-column:1/-1;padding:16px;text-align:center">No stories found yet. Share a story first or enter a highlight name.</div>';
  } else {
    grid.innerHTML = candidateHighlightStories.map(st => {
      const sel = selectedHighlightStoryIds.has(st.id);
      const inner = st.imageData
        ? `<img src="${st.imageData}" alt="Story">`
        : `<div style="width:100%;height:100%;display:grid;place-items:center;padding:8px;font-size:11px;color:#fff;text-align:center">${esc(st.text || 'Story')}</div>`;
      return `
        <div class="hl-pick-card ${sel ? 'selected' : ''}" id="hlpick-${st.id}" onclick="toggleHighlightStoryPick('${st.id}')">
          ${inner}
          <div class="hl-pick-check">${sel ? '✓' : ''}</div>
        </div>`;
    }).join('');
  }

  $('createHighlightModal').classList.add('show');
};

window.toggleHighlightStoryPick = id => {
  const card = $('hlpick-' + id);
  if (!card) return;
  const check = card.querySelector('.hl-pick-check');
  if (selectedHighlightStoryIds.has(id)) {
    selectedHighlightStoryIds.delete(id);
    card.classList.remove('selected');
    if (check) check.textContent = '';
  } else {
    selectedHighlightStoryIds.add(id);
    card.classList.add('selected');
    if (check) check.textContent = '✓';
  }
};

window.saveStoryHighlight = async () => {
  if (!user) return;
  const title = $('highlightTitleInput').value.trim() || 'Highlight';
  const chosenItems = candidateHighlightStories
    .filter(st => selectedHighlightStoryIds.has(st.id))
    .map(st => ({
      id: st.id,
      imageData: st.imageData || '',
      text: st.text || '',
      authorId: user.uid,
      authorName: st.authorName || user.displayName || 'Member',
      authorPhoto: st.authorPhoto || user.photoURL || '',
      savedAt: Date.now()
    }));

  if (!chosenItems.length && !title) {
    alert('Please select at least one story or enter a highlight name.');
    return;
  }

  const btn = $('saveHighlightBtn');
  if (btn) btn.disabled = true;
  try {
    await addDoc(collection(db, 'users', user.uid, 'highlights'), {
      title,
      items: chosenItems,
      createdAt: serverTimestamp()
    });
    $('createHighlightModal').classList.remove('show');
    await loadUserHighlights(user.uid, 'myHighlightsBar', true);
    alert(`⭐ "${title}" added to Highlights! It stays permanently even after 24 hours.`);
  } catch (e) {
    alert(e.message);
  } finally {
    if (btn) btn.disabled = false;
  }
};

window.openStoryHighlight = () => {
  const st = activeStories[currentStoryIdx];
  if (!st) return;
  openHighlightCreator(st);
};

window.openHighlightViewer = (containerId, idx) => {
  const list = containerId === 'myHighlightsBar' ? userHighlightsCache : (window._visitedHighlightsCache || []);
  const hl = list[idx];
  if (!hl) return;
  const items = (hl.items && hl.items.length > 0)
    ? hl.items.map(it => ({
        id: it.id,
        authorId: it.authorId || user.uid,
        authorName: hl.title || 'Highlight',
        authorPhoto: it.imageData || it.authorPhoto || '',
        imageData: it.imageData || '',
        text: it.text || hl.title || '',
        createdAt: hl.createdAt
      }))
    : [{
        id: hl.id,
        authorId: user.uid,
        authorName: hl.title || 'Highlight',
        authorPhoto: '',
        imageData: '',
        text: hl.title || 'Highlight',
        createdAt: hl.createdAt
      }];

  groupedStoryUsers = [{
    authorId: user.uid,
    authorName: hl.title || 'Highlight',
    authorPhoto: items[0]?.authorPhoto || '',
    stories: items
  }];
  currentUserGroupIdx = 0;
  activeStories = items;
  currentStoryIdx = 0;
  renderStoryViewer();
  $('storyViewer').classList.add('show');
};

window.saveCurrentStoryMedia = () => {
  const st = activeStories[currentStoryIdx];
  if (!st?.imageData) { alert('No image available to save.'); return; }
  const a = document.createElement('a');
  a.href = st.imageData;
  a.download = `quickgram-story-${st.id || Date.now()}.jpg`;
  a.click();
  closeStorySubModal('storyMoreModal');
};

window.openStoryMore = () => {
  const st = activeStories[currentStoryIdx];
  if (!st) return;
  if (storyTimer) clearTimeout(storyTimer);
  const isMine = st.authorId === user.uid;
  $('storyMoreBody').innerHTML = isMine
    ? `<div class="ig-mlist">
        <div class="ig-mitem danger" onclick="closeStorySubModal('storyMoreModal');deleteCurrentStory()"><span>🗑</span><span>Delete Story</span></div>
        <div class="ig-mitem" onclick="saveCurrentStoryMedia()"><span>⬇️</span><span>Save Photo</span></div>
        <div class="ig-mitem" onclick="closeStorySubModal('storyMoreModal');shareStoryWhatsApp()"><span>💬</span><span>Share to WhatsApp</span></div>
        <div class="ig-mitem" onclick="closeStorySubModal('storyMoreModal');openStoryShare()"><span>↗️</span><span>Share to...</span></div>
      </div>`
    : `<div class="ig-mlist">
        <div class="ig-mitem" onclick="closeStorySubModal('storyMoreModal');shareStoryWhatsApp()"><span>💬</span><span>Share to WhatsApp</span></div>
        <div class="ig-mitem" onclick="closeStorySubModal('storyMoreModal');openStoryShare()"><span>↗️</span><span>Share to...</span></div>
        <div class="ig-mitem danger" onclick="closeStorySubModal('storyMoreModal');reportPost('${st.id}')"><span>⚠️</span><span>Report Story</span></div>
      </div>`;
  $('storyMoreModal').classList.add('show');
};


setTimeout(() => {
  const anyActive = document.querySelector('.screen.active');
  if (!anyActive && document.getElementById('auth')) {
    document.getElementById('auth').classList.add('active');
  }
}, 400);

setTimeout(() => {
  const m = document.getElementById('createAccountModal');
  if (m && m.classList.contains('hidden')) {
    m.style.display = 'none';
  }
}, 200);
