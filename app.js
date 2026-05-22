/* -------------------------------------------------------------
 * GLACEGARDE - APPLICATION PRINCIPALE
 * Logique Frontend : Mode Démo (localStorage + BroadcastChannel)
 * & Mode Connecté (Firebase Dynamic Imports)
 * ------------------------------------------------------------- */

import { DEFAULT_FIREBASE_CONFIG } from './config.js';

// Configuration des catégories
const CATEGORIES = {
  meat: { label: 'Viandes', icon: '🥩', rgb: '239, 68, 68', hex: '#ef4444' },
  fish: { label: 'Poissons', icon: '🐟', rgb: '14, 165, 233', hex: '#0ea5e9' },
  vegetables: { label: 'Légumes', icon: '🥦', rgb: '16, 185, 129', hex: '#10b981' },
  meals: { label: 'Plats cuisinés', icon: '🍲', rgb: '245, 158, 11', hex: '#f59e0b' },
  bakery: { label: 'Boulangerie', icon: '🥖', rgb: '217, 119, 6', hex: '#d97706' },
  desserts: { label: 'Desserts / Fruits', icon: '🍦', rgb: '236, 72, 153', hex: '#ec4899' },
  other: { label: 'Autres', icon: '📦', rgb: '148, 163, 184', hex: '#94a3b8' }
};

// --- VARIABLES D'ÉTAT DE L'APPLICATION ---
let state = {
  isFirebase: false,
  firebaseApp: null,
  db: null,
  auth: null,
  user: null,
  activeFreezerId: null,
  freezerName: 'Congélateur Local',
  inviteCode: '',
  items: [],
  members: [],
  filters: {
    search: '',
    category: 'all'
  },
  currentScreen: 'stock', // stock, share, settings
  unsubscribeItems: null,
  unsubscribeFreezer: null
};

// Canal BroadcastChannel pour synchroniser les onglets en mode Démo
const demoChannel = new BroadcastChannel('glacegarde_demo_sync');

// Initialisation au chargement du document
document.addEventListener('DOMContentLoaded', () => {
  initApp();
});

// --- INITIALISATION GENERALE ---
async function initApp() {
  // 1. Initialisation des composants UI de base
  setupCategorySelectors();
  setupNavigation();
  setupEventListeners();
  
  // Rendre les icônes Lucide disponibles
  lucide.createIcons();
  
  // 2. Charger la configuration Firebase si elle existe (priorité locale, puis config.js)
  const savedFirebaseConfig = localStorage.getItem('firebase_config');
  let config = null;
  if (savedFirebaseConfig) {
    try {
      config = JSON.parse(savedFirebaseConfig);
    } catch (e) {
      console.error("Erreur de parsing de la configuration Firebase stockée localement:", e);
    }
  } else if (typeof DEFAULT_FIREBASE_CONFIG === 'object' && DEFAULT_FIREBASE_CONFIG !== null) {
    config = DEFAULT_FIREBASE_CONFIG;
  }

  if (config) {
    try {
      document.getElementById('firebase-config-json').value = JSON.stringify(config, null, 2);
      await initFirebase(config);
    } catch (e) {
      console.error("Erreur d'initialisation Firebase:", e);
      showToast("Erreur d'initialisation Firebase. Retour au Mode Démo.", "danger");
      activateDemoMode();
    }
  } else {
    activateDemoMode();
  }

  // 3. Charger le dernier congélateur actif
  const lastFreezerId = localStorage.getItem('active_freezer_id');
  if (lastFreezerId) {
    state.activeFreezerId = lastFreezerId;
    loadFreezerData(lastFreezerId);
  } else {
    if (!state.isFirebase) {
      // En mode démo, on crée un congélateur par défaut s'il n'existe pas
      const defaultId = 'demo-freezer';
      localStorage.setItem('active_freezer_id', defaultId);
      state.activeFreezerId = defaultId;
      createDemoFreezerIfMissing();
      loadFreezerData(defaultId);
    } else {
      showScreen('setup');
    }
  }

  // 4. Demander permission notifications si cochée précédemment
  const pushEnabled = localStorage.getItem('push_notifications_enabled') === 'true';
  document.getElementById('toggle-push-notifications').checked = pushEnabled;
  if (pushEnabled) {
    requestNotificationPermission(false);
  }

  // 5. Enregistrer le Service Worker PWA
  registerServiceWorker();
}

// --- CONFIGURATION DU MODE DEMO (Local) ---
function activateDemoMode() {
  state.isFirebase = false;
  state.db = null;
  state.auth = null;
  state.user = {
    uid: 'demo-user',
    displayName: 'Chef Congélo (Démo)',
    email: 'demo@glacegarde.local',
    photoURL: 'https://api.dicebear.com/7.x/bottts/svg?seed=GlaceGarde'
  };
  
  document.getElementById('demo-badge').classList.remove('hide');
  updateAuthUI();
  
  // Écouter les changements des autres onglets en mode démo
  demoChannel.onmessage = (event) => {
    if (event.data.type === 'SYNC_DATA') {
      if (state.activeFreezerId === event.data.freezerId) {
        loadFreezerData(state.activeFreezerId);
      }
    }
  };
}

function createDemoFreezerIfMissing() {
  const freezersKey = 'demo_freezers';
  let freezers = JSON.parse(localStorage.getItem(freezersKey) || '{}');
  
  if (!freezers['demo-freezer']) {
    freezers['demo-freezer'] = {
      id: 'demo-freezer',
      name: 'Mon Congélateur Maison ❄️',
      inviteCode: 'DEMO12',
      ownerId: 'demo-user',
      members: ['demo-user']
    };
    localStorage.setItem(freezersKey, JSON.stringify(freezers));
    
    // Aliments démos initiaux
    const itemsKey = 'demo_items_demo-freezer';
    if (!localStorage.getItem(itemsKey)) {
      const demoItems = [
        {
          id: 'item-1',
          freezerId: 'demo-freezer',
          name: 'Steaks Hachés Pur Bœuf',
          category: 'meat',
          quantity: 4,
          unit: 'pcs',
          consumedPercentage: 100,
          expiryDate: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString(), // Dans 15 jours (alerte !)
          addedAt: new Date().toISOString(),
          addedBy: 'demo-user'
        },
        {
          id: 'item-2',
          freezerId: 'demo-freezer',
          name: 'Filets de Saumon',
          category: 'fish',
          quantity: 1,
          unit: 'kg',
          consumedPercentage: 50,
          expiryDate: new Date(Date.now() + 120 * 24 * 60 * 60 * 1000).toISOString(), // Dans 4 mois
          addedAt: new Date().toISOString(),
          addedBy: 'demo-user'
        },
        {
          id: 'item-3',
          freezerId: 'demo-freezer',
          name: 'Haricots Verts Extra Fins',
          category: 'vegetables',
          quantity: 2,
          unit: 'sacs',
          consumedPercentage: 75,
          expiryDate: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(), // Périmé depuis 5 jours (danger !)
          addedAt: new Date().toISOString(),
          addedBy: 'demo-user'
        }
      ];
      localStorage.setItem(itemsKey, JSON.stringify(demoItems));
    }
  }
}

// --- INITIALISATION DE FIREBASE (Mode Connecté) ---
async function initFirebase(config) {
  try {
    showToast("Connexion à Firebase...", "warning");
    
    // Importation dynamique des modules Firebase
    const { initializeApp } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js');
    const { getAuth, signInWithPopup, GoogleAuthProvider, signOut, onAuthStateChanged } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js');
    const { getFirestore } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
    
    state.firebaseApp = initializeApp(config);
    state.db = getFirestore(state.firebaseApp);
    state.auth = getAuth(state.firebaseApp);
    state.isFirebase = true;
    
    document.getElementById('demo-badge').classList.add('hide');
    
    // Configurer l'écouteur d'authentification
    onAuthStateChanged(state.auth, async (firebaseUser) => {
      if (firebaseUser) {
        state.user = {
          uid: firebaseUser.uid,
          displayName: firebaseUser.displayName,
          email: firebaseUser.email,
          photoURL: firebaseUser.photoURL || 'https://api.dicebear.com/7.x/bottts/svg?seed=' + firebaseUser.uid
        };
        
        // Enregistrer l'utilisateur dans Firestore
        await syncUserInFirestore(state.user);
        
        updateAuthUI();
        showToast(`Connecté en tant que ${state.user.displayName}`, "success");
        
        // Charger le congélateur
        const lastFreezerId = localStorage.getItem('active_freezer_id');
        if (lastFreezerId) {
          loadFreezerData(lastFreezerId);
        } else {
          checkUserFreezerOrCreate();
        }
      } else {
        state.user = null;
        state.activeFreezerId = null;
        state.items = [];
        updateAuthUI();
        showScreen('setup');
      }
    });
    
  } catch (error) {
    console.error("Erreur Firebase:", error);
    showToast("Échec de connexion Firebase. Mode Démo activé.", "danger");
    activateDemoMode();
  }
}

async function syncUserInFirestore(user) {
  const { doc, setDoc } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
  const userRef = doc(state.db, 'users', user.uid);
  await setDoc(userRef, {
    uid: user.uid,
    displayName: user.displayName,
    email: user.email,
    photoURL: user.photoURL,
    lastSeen: new Date()
  }, { merge: true });
}

// Vérifier si l'utilisateur connecté a déjà un congélateur existant
async function checkUserFreezerOrCreate() {
  const { collection, query, where, getDocs } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
  
  const q = query(collection(state.db, 'freezers'), where('members', 'array-contains', state.user.uid));
  const querySnapshot = await getDocs(q);
  
  if (!querySnapshot.empty) {
    // Prendre le premier congélateur trouvé
    const freezerDoc = querySnapshot.docs[0];
    state.activeFreezerId = freezerDoc.id;
    localStorage.setItem('active_freezer_id', freezerDoc.id);
    loadFreezerData(freezerDoc.id);
  } else {
    // Si aucun, montrer l'écran d'installation
    showScreen('setup');
  }
}

// --- GESTION DES FLUX DE DONNÉES DU CONGÉLATEUR ---
async function loadFreezerData(freezerId) {
  if (state.unsubscribeItems) state.unsubscribeItems();
  if (state.unsubscribeFreezer) state.unsubscribeFreezer();
  
  if (state.isFirebase) {
    const { doc, onSnapshot, collection, query, where } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
    
    // 1. Écouter les métadonnées du congélateur
    state.unsubscribeFreezer = onSnapshot(doc(state.db, 'freezers', freezerId), async (docSnapshot) => {
      if (docSnapshot.exists()) {
        const data = docSnapshot.data();
        state.freezerName = data.name;
        state.inviteCode = data.inviteCode;
        document.getElementById('current-freezer-name').textContent = data.name;
        document.getElementById('share-code-value').textContent = data.inviteCode;
        
        // Charger les informations des membres
        loadMembersData(data.members);

        // Rediriger vers l'écran de stock si nécessaire
        if (state.currentScreen === 'setup' || state.currentScreen === 'stock') {
          showScreen('stock');
        }
      } else {
        showToast("Congélateur introuvable.", "danger");
        localStorage.removeItem('active_freezer_id');
        state.activeFreezerId = null;
        showScreen('setup');
      }
    });
    
    // 2. Écouter les ingrédients en temps réel
    const itemsQuery = query(collection(state.db, 'items'), where('freezerId', '==', freezerId));
    state.unsubscribeItems = onSnapshot(itemsQuery, (querySnapshot) => {
      const itemsList = [];
      querySnapshot.forEach((doc) => {
        itemsList.push({ id: doc.id, ...doc.data() });
      });
      state.items = itemsList;
      renderStock();
      checkUpcomingExpirations();
    });
    
  } else {
    // Mode Démo
    const freezers = JSON.parse(localStorage.getItem('demo_freezers') || '{}');
    const freezer = freezers[freezerId];
    
    if (freezer) {
      state.freezerName = freezer.name;
      state.inviteCode = freezer.inviteCode;
      document.getElementById('current-freezer-name').textContent = freezer.name;
      document.getElementById('share-code-value').textContent = freezer.inviteCode;
      
      // Membres statiques démo
      state.members = [
        {
          uid: 'demo-user',
          displayName: 'Vous (Démo)',
          photoURL: 'https://api.dicebear.com/7.x/bottts/svg?seed=GlaceGarde'
        },
        {
          uid: 'other-user',
          displayName: 'Julie (Démo)',
          photoURL: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Julie'
        }
      ];
      renderMembers();
      
      // Charger les ingrédients
      const itemsList = JSON.parse(localStorage.getItem(`demo_items_${freezerId}`) || '[]');
      state.items = itemsList;
      renderStock();
      checkUpcomingExpirations();
      
      document.getElementById('current-freezer-members').textContent = `${state.members.length} membres connectés`;
      if (state.currentScreen === 'setup' || state.currentScreen === 'stock') {
        showScreen('stock');
      }
    } else {
      localStorage.removeItem('active_freezer_id');
      state.activeFreezerId = null;
      showScreen('setup');
    }
  }
}

async function loadMembersData(memberUids) {
  if (!state.isFirebase) return;
  const { doc, getDoc } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
  
  const memberList = [];
  for (const uid of memberUids) {
    const userDoc = await getDoc(doc(state.db, 'users', uid));
    if (userDoc.exists()) {
      memberList.push(userDoc.data());
    } else {
      memberList.push({ uid, displayName: 'Utilisateur inconnu', photoURL: 'https://api.dicebear.com/7.x/bottts/svg?seed=' + uid });
    }
  }
  
  state.members = memberList;
  renderMembers();
  document.getElementById('current-freezer-members').textContent = `${memberList.length} membre(s) connecté(s)`;
}

// --- CREER / REJOINDRE UN CONGÉLATEUR ---
async function createFreezer(name) {
  if (!name.trim()) return;
  
  const code = Math.random().toString(36).substring(2, 8).toUpperCase();
  
  if (state.isFirebase) {
    try {
      const { collection, addDoc } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
      
      const newFreezer = {
        name: name,
        inviteCode: code,
        ownerId: state.user.uid,
        members: [state.user.uid],
        createdAt: new Date()
      };
      
      const docRef = await addDoc(collection(state.db, 'freezers'), newFreezer);
      state.activeFreezerId = docRef.id;
      localStorage.setItem('active_freezer_id', docRef.id);
      
      showToast(`Congélateur "${name}" créé avec succès !`, "success");
      loadFreezerData(docRef.id);
    } catch (e) {
      console.error("Erreur lors de la création :", e);
      showToast("Erreur lors de la création du congélateur.", "danger");
    }
  } else {
    // Mode Démo
    const freezerId = 'demo-' + Date.now();
    const freezers = JSON.parse(localStorage.getItem('demo_freezers') || '{}');
    freezers[freezerId] = {
      id: freezerId,
      name: name,
      inviteCode: code,
      ownerId: state.user.uid,
      members: [state.user.uid]
    };
    localStorage.setItem('demo_freezers', JSON.stringify(freezers));
    
    state.activeFreezerId = freezerId;
    localStorage.setItem('active_freezer_id', freezerId);
    
    showToast(`Congélateur Démo "${name}" créé !`, "success");
    loadFreezerData(freezerId);
  }
}

async function joinFreezer(code) {
  code = code.trim().toUpperCase();
  if (code.length !== 6) {
    showToast("Le code doit faire exactement 6 caractères.", "warning");
    return;
  }
  
  if (state.isFirebase) {
    try {
      const { collection, query, where, getDocs, doc, updateDoc, arrayUnion } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
      
      const q = query(collection(state.db, 'freezers'), where('inviteCode', '==', code));
      const querySnapshot = await getDocs(q);
      
      if (querySnapshot.empty) {
        showToast("Aucun congélateur trouvé pour ce code.", "danger");
        return;
      }
      
      const freezerDoc = querySnapshot.docs[0];
      const freezerId = freezerDoc.id;
      
      // Ajouter l'utilisateur aux membres
      await updateDoc(doc(state.db, 'freezers', freezerId), {
        members: arrayUnion(state.user.uid)
      });
      
      state.activeFreezerId = freezerId;
      localStorage.setItem('active_freezer_id', freezerId);
      
      showToast(`Vous avez rejoint le congélateur : ${freezerDoc.data().name}`, "success");
      loadFreezerData(freezerId);
    } catch (e) {
      console.error("Erreur lors de la connexion :", e);
      showToast("Erreur lors de la tentative de rejoindre.", "danger");
    }
  } else {
    // Mode Démo
    const freezers = JSON.parse(localStorage.getItem('demo_freezers') || '{}');
    let foundId = null;
    
    for (const id in freezers) {
      if (freezers[id].inviteCode === code) {
        foundId = id;
        break;
      }
    }
    
    if (foundId) {
      state.activeFreezerId = foundId;
      localStorage.setItem('active_freezer_id', foundId);
      showToast(`Espace Démo rejoint !`, "success");
      loadFreezerData(foundId);
    } else {
      showToast("Code démo invalide (essayez DEMO12).", "danger");
    }
  }
}

async function leaveFreezer() {
  if (!confirm("Voulez-vous vraiment quitter cet espace ?")) return;
  
  if (state.isFirebase) {
    try {
      const { doc, updateDoc, arrayRemove } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
      
      await updateDoc(doc(state.db, 'freezers', state.activeFreezerId), {
        members: arrayRemove(state.user.uid)
      });
      
      showToast("Vous avez quitté le congélateur.", "success");
      localStorage.removeItem('active_freezer_id');
      state.activeFreezerId = null;
      showScreen('setup');
    } catch (e) {
      console.error(e);
      showToast("Erreur en quittant l'espace.", "danger");
    }
  } else {
    // Démo
    showToast("Espace quitté.", "success");
    localStorage.removeItem('active_freezer_id');
    state.activeFreezerId = null;
    showScreen('setup');
  }
}

// --- AJOUTER / MODIFIER / SUPPRIMER ALIMENT ---
async function saveItem(itemData) {
  if (state.isFirebase) {
    try {
      const { collection, addDoc, doc, setDoc } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
      
      const payload = {
        freezerId: state.activeFreezerId,
        name: itemData.name,
        category: itemData.category,
        quantity: parseFloat(itemData.quantity),
        unit: itemData.unit,
        consumedPercentage: parseInt(itemData.consumedPercentage),
        expiryDate: new Date(itemData.expiryDate),
        addedBy: state.user.uid,
        updatedAt: new Date()
      };
      
      if (itemData.id) {
        // Mode modification
        await setDoc(doc(state.db, 'items', itemData.id), payload, { merge: true });
        showToast("Aliment modifié !", "success");
      } else {
        // Nouveau produit
        payload.addedAt = new Date();
        await addDoc(collection(state.db, 'items'), payload);
        showToast("Aliment ajouté !", "success");
      }
    } catch (e) {
      console.error(e);
      showToast("Erreur lors de la sauvegarde.", "danger");
    }
  } else {
    // Mode Démo
    const itemsKey = `demo_items_${state.activeFreezerId}`;
    let items = JSON.parse(localStorage.getItem(itemsKey) || '[]');
    
    const payload = {
      freezerId: state.activeFreezerId,
      name: itemData.name,
      category: itemData.category,
      quantity: parseFloat(itemData.quantity),
      unit: itemData.unit,
      consumedPercentage: parseInt(itemData.consumedPercentage),
      expiryDate: new Date(itemData.expiryDate).toISOString(),
      addedBy: state.user.uid
    };
    
    if (itemData.id) {
      items = items.map(item => {
        if (item.id === itemData.id) {
          return { ...item, ...payload };
        }
        return item;
      });
      showToast("Aliment modifié (Démo) !", "success");
    } else {
      payload.id = 'item-' + Date.now();
      payload.addedAt = new Date().toISOString();
      items.push(payload);
      showToast("Aliment ajouté (Démo) !", "success");
    }
    
    localStorage.setItem(itemsKey, JSON.stringify(items));
    demoChannel.postMessage({ type: 'SYNC_DATA', freezerId: state.activeFreezerId });
    loadFreezerData(state.activeFreezerId);
  }
}

async function quickConsumeItem(itemId) {
  const item = state.items.find(i => i.id === itemId);
  if (!item) return;
  
  let newPercentage = item.consumedPercentage - 25;
  if (newPercentage < 0) newPercentage = 0;
  
  if (newPercentage === 0) {
    if (confirm(`Consommer complètement "${item.name}" et le retirer du congélateur ?`)) {
      deleteItem(itemId);
      return;
    } else {
      newPercentage = 25; // Annuler la mise à zéro
    }
  }
  
  if (state.isFirebase) {
    try {
      const { doc, updateDoc } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
      await updateDoc(doc(state.db, 'items', itemId), {
        consumedPercentage: newPercentage
      });
      showToast(`Quantité restante : ${newPercentage}%`, "success");
    } catch (e) {
      console.error(e);
    }
  } else {
    // Mode Démo
    const itemsKey = `demo_items_${state.activeFreezerId}`;
    let items = JSON.parse(localStorage.getItem(itemsKey) || '[]');
    items = items.map(i => {
      if (i.id === itemId) {
        return { ...i, consumedPercentage: newPercentage };
      }
      return i;
    });
    localStorage.setItem(itemsKey, JSON.stringify(items));
    demoChannel.postMessage({ type: 'SYNC_DATA', freezerId: state.activeFreezerId });
    loadFreezerData(state.activeFreezerId);
    showToast(`Quantité restante (Démo) : ${newPercentage}%`, "success");
  }
}

async function deleteItem(itemId) {
  if (state.isFirebase) {
    try {
      const { doc, deleteDoc } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
      await deleteDoc(doc(state.db, 'items', itemId));
      showToast("Aliment supprimé du stock.", "success");
    } catch (e) {
      console.error(e);
      showToast("Erreur lors de la suppression.", "danger");
    }
  } else {
    // Démo
    const itemsKey = `demo_items_${state.activeFreezerId}`;
    let items = JSON.parse(localStorage.getItem(itemsKey) || '[]');
    items = items.filter(i => i.id !== itemId);
    localStorage.setItem(itemsKey, JSON.stringify(items));
    
    demoChannel.postMessage({ type: 'SYNC_DATA', freezerId: state.activeFreezerId });
    loadFreezerData(state.activeFreezerId);
    showToast("Aliment supprimé (Démo).", "success");
  }
}

// --- INTERFACE RENDERING / AFFICHAGE DES PAGES ---

function renderStock() {
  const container = document.getElementById('stock-container');
  container.innerHTML = '';
  
  // Filtrer les aliments
  let filteredItems = state.items.filter(item => {
    // Recherche par texte
    const matchesSearch = item.name.toLowerCase().includes(state.filters.search.toLowerCase());
    // Recherche par catégorie
    const matchesCategory = state.filters.category === 'all' || item.category === state.filters.category;
    
    return matchesSearch && matchesCategory;
  });
  
  // Trier : Périme en premier
  filteredItems.sort((a, b) => new Date(a.expiryDate) - new Date(b.expiryDate));
  
  if (filteredItems.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🔍</div>
        <h3>Aucun ingrédient trouvé</h3>
        <p>Ajustez vos filtres ou ajoutez un nouvel aliment.</p>
      </div>
    `;
    return;
  }
  
  filteredItems.forEach(item => {
    const card = document.createElement('div');
    card.className = 'item-card glass-panel';
    
    const cat = CATEGORIES[item.category] || CATEGORIES.other;
    card.style.setProperty('--card-theme', `rgb(${cat.rgb})`);
    
    // Calcul des jours restants avant péremption
    const expDate = new Date(item.expiryDate);
    const today = new Date();
    today.setHours(0,0,0,0);
    expDate.setHours(0,0,0,0);
    const diffTime = expDate - today;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    let expiryClass = 'expiry-fresh';
    let expiryText = `Périme dans ${diffDays} j.`;
    
    if (diffDays < 0) {
      expiryClass = 'expiry-danger';
      expiryText = `Périmé (${Math.abs(diffDays)} j.!)`;
    } else if (diffDays === 0) {
      expiryClass = 'expiry-warning';
      expiryText = "Périme aujourd'hui !";
    } else if (diffDays <= 30) {
      expiryClass = 'expiry-warning';
      expiryText = `Périme dans ${diffDays} j. (Rappel)`;
    }
    
    card.innerHTML = `
      <div class="item-header-row">
        <div class="item-title-group">
          <div class="item-cat-icon">${cat.icon}</div>
          <div>
            <div class="item-name-text">${escapeHTML(item.name)}</div>
            <div class="item-quantity-text">${item.quantity} ${item.unit}</div>
          </div>
        </div>
      </div>
      
      <div class="item-gauge-container">
        <div class="item-progress-bar-bg">
          <div class="item-progress-bar-fill" style="width: ${item.consumedPercentage}%"></div>
        </div>
        <span class="item-pct-label">${item.consumedPercentage}%</span>
      </div>
      
      <div class="item-footer-row">
        <span class="expiry-indicator ${expiryClass}">
          <i data-lucide="clock" style="width: 13px; height: 13px;"></i>
          ${expiryText}
        </span>
        <div class="card-actions">
          <button class="btn-consume-action" data-id="${item.id}" title="Consommer 25%">
            <i data-lucide="minus" style="width: 14px; height: 14px;"></i>
          </button>
          <button class="btn-edit-action" data-id="${item.id}" title="Modifier">
            <i data-lucide="edit-2" style="width: 14px; height: 14px;"></i>
          </button>
          <button class="btn-delete-action" data-id="${item.id}" title="Retirer">
            <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
          </button>
        </div>
      </div>
    `;
    
    // Attacher les écouteurs d'événements de cartes
    card.querySelector('.btn-consume-action').addEventListener('click', (e) => {
      e.stopPropagation();
      quickConsumeItem(item.id);
    });
    
    card.querySelector('.btn-edit-action').addEventListener('click', (e) => {
      e.stopPropagation();
      openModal(item.id);
    });
    
    card.querySelector('.btn-delete-action').addEventListener('click', (e) => {
      e.stopPropagation();
      if (confirm(`Voulez-vous supprimer "${item.name}" du congélateur ?`)) {
        deleteItem(item.id);
      }
    });
    
    container.appendChild(card);
  });
  
  lucide.createIcons();
}

function renderMembers() {
  const container = document.getElementById('members-list');
  container.innerHTML = '';
  
  state.members.forEach(member => {
    const li = document.createElement('li');
    li.className = 'member-item';
    
    const isOwner = state.isFirebase && member.uid === state.user.uid; // Simple tag
    
    li.innerHTML = `
      <img src="${member.photoURL}" alt="${member.displayName}" class="member-avatar" referrerpolicy="no-referrer">
      <div class="member-info">
        <span class="member-name">${escapeHTML(member.displayName)}</span>
        <span class="member-role">${member.email} ${isOwner ? '(Propriétaire)' : ''}</span>
      </div>
    `;
    container.appendChild(li);
  });
}

function updateAuthUI() {
  const btnLogin = document.getElementById('btn-login');
  const userProfile = document.getElementById('user-profile');
  const userAvatar = document.getElementById('user-avatar');
  const userName = document.getElementById('user-name');
  const userEmail = document.getElementById('user-email');
  
  if (state.user && state.user.uid !== 'demo-user') {
    btnLogin.classList.add('hide');
    userProfile.classList.remove('hide');
    userAvatar.src = state.user.photoURL;
    userName.textContent = state.user.displayName;
    userEmail.textContent = state.user.email;
  } else {
    btnLogin.classList.remove('hide');
    userProfile.classList.add('hide');
  }
}

// --- VERIFICATION DES ALERTES DE PEREMPTION (Rappel 1 mois / 30 jours) ---
function checkUpcomingExpirations() {
  const today = new Date();
  today.setHours(0,0,0,0);
  
  const upcomingItems = state.items.filter(item => {
    const expDate = new Date(item.expiryDate);
    expDate.setHours(0,0,0,0);
    const diffTime = expDate - today;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    // Moins de 30 jours restants et n'est pas encore consommé à 0%
    return diffDays <= 30 && item.consumedPercentage > 0;
  });
  
  const notifButton = document.getElementById('btn-notification');
  const dot = notifButton.querySelector('.notification-dot');
  
  if (upcomingItems.length > 0) {
    dot.classList.remove('hide');
    // Notification système locale si autorisée
    if (Notification.permission === 'granted') {
      const lastNotified = localStorage.getItem('last_expiration_notified');
      const todayStr = today.toDateString();
      
      // On notifie une seule fois par jour pour éviter d'inonder
      if (lastNotified !== todayStr) {
        localStorage.setItem('last_expiration_notified', todayStr);
        
        const count = upcomingItems.length;
        const msg = count === 1 
          ? `L'aliment "${upcomingItems[0].name}" arrive à péremption d'ici 1 mois !` 
          : `${count} aliments arrivent à péremption d'ici 1 mois. Pensez à les consommer.`;
          
        new Notification("GlaceGarde ❄️ - Rappel de stock", {
          body: msg,
          icon: 'icons/icon-192.png'
        });
      }
    }
  } else {
    dot.classList.add('hide');
  }
}

// --- NAVIGATION ET EVENTS ---

function setupNavigation() {
  const navItems = document.querySelectorAll('.app-nav .nav-item');
  navItems.forEach(item => {
    item.addEventListener('click', () => {
      navItems.forEach(i => i.classList.remove('active'));
      item.classList.add('active');
      
      const navTarget = item.getAttribute('data-nav');
      showScreen(navTarget);
    });
  });
}

function showScreen(screenId) {
  state.currentScreen = screenId;
  
  // Masquer tous les écrans
  document.getElementById('screen-setup').classList.add('hide');
  document.getElementById('screen-stock').classList.add('hide');
  document.getElementById('screen-share').classList.add('hide');
  document.getElementById('screen-settings').classList.add('hide');
  
  // Cacher ou afficher le bouton flottant "+" selon la page
  const fab = document.getElementById('fab-add-item');
  if (screenId === 'stock' && state.activeFreezerId) {
    fab.classList.remove('hide');
  } else {
    fab.classList.add('hide');
  }
  
  // Afficher l'écran demandé
  if (!state.activeFreezerId && (screenId === 'stock' || screenId === 'share')) {
    document.getElementById('screen-setup').classList.remove('hide');
  } else {
    document.getElementById(`screen-${screenId}`).classList.remove('hide');
  }
}

function setupCategorySelectors() {
  const selectGrid = document.getElementById('modal-category-select');
  selectGrid.innerHTML = '';
  
  Object.entries(CATEGORIES).forEach(([key, value]) => {
    const card = document.createElement('div');
    card.className = 'category-select-card';
    card.setAttribute('data-cat-key', key);
    card.style.setProperty('--cat-rgb', value.rgb);
    
    card.innerHTML = `
      <span class="cat-icon">${value.icon}</span>
      <span class="cat-label">${value.label}</span>
    `;
    
    card.addEventListener('click', () => {
      document.querySelectorAll('.category-select-card').forEach(c => c.classList.remove('active'));
      card.classList.add('active');
    });
    
    selectGrid.appendChild(card);
  });
  
  // Filtres de recherche
  const filterBar = document.getElementById('categories-filter-bar');
  const filterChips = filterBar.querySelectorAll('.category-chip');
  filterChips.forEach(chip => {
    chip.addEventListener('click', () => {
      filterChips.forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      state.filters.category = chip.getAttribute('data-cat');
      renderStock();
    });
  });
}

function setupEventListeners() {
  // --- AUTHENTIFICATION ---
  document.getElementById('btn-login').addEventListener('click', async () => {
    if (state.isFirebase) {
      try {
        const { signInWithPopup, GoogleAuthProvider } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js');
        const provider = new GoogleAuthProvider();
        await signInWithPopup(state.auth, provider);
      } catch (e) {
        console.error(e);
        showToast("Connexion échouée", "danger");
      }
    } else {
      showToast("Veuillez d'abord configurer Firebase dans les Paramètres.", "warning");
      showScreen('settings');
      // Activer l'onglet paramètres dans la barre nav
      document.querySelectorAll('.app-nav .nav-item').forEach(i => {
        if(i.getAttribute('data-nav') === 'settings') i.click();
      });
    }
  });

  document.getElementById('user-avatar').addEventListener('click', () => {
    document.querySelector('.profile-dropdown').classList.toggle('hide');
  });

  document.getElementById('btn-logout').addEventListener('click', async () => {
    document.querySelector('.profile-dropdown').classList.add('hide');
    if (state.isFirebase) {
      const { signOut } = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js');
      await signOut(state.auth);
      // Supprimer l'active freezer local pour forcer une reconnexion propre
      localStorage.removeItem('active_freezer_id');
      location.reload();
    } else {
      activateDemoMode();
    }
  });

  // Fermer le menu profil au clic extérieur
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#user-profile')) {
      const dropdown = document.querySelector('.profile-dropdown');
      if (dropdown) dropdown.classList.add('hide');
    }
  });

  // --- SETUP FREEZER ---
  const setupTabBtns = document.querySelectorAll('.setup-tabs .tab-btn');
  setupTabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      setupTabBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      
      const tab = btn.getAttribute('data-setup-tab');
      if (tab === 'join') {
        document.getElementById('setup-tab-join-content').classList.remove('hide');
        document.getElementById('setup-tab-create-content').classList.add('hide');
      } else {
        document.getElementById('setup-tab-join-content').classList.add('hide');
        document.getElementById('setup-tab-create-content').classList.remove('hide');
      }
    });
  });

  document.getElementById('btn-create-freezer').addEventListener('click', () => {
    const name = document.getElementById('create-name').value;
    createFreezer(name);
  });

  document.getElementById('btn-join-freezer').addEventListener('click', () => {
    const code = document.getElementById('join-code').value;
    joinFreezer(code);
  });

  document.getElementById('btn-leave-freezer').addEventListener('click', leaveFreezer);

  document.getElementById('btn-share-freezer').addEventListener('click', () => {
    // Rediriger vers l'écran partage
    document.querySelectorAll('.app-nav .nav-item').forEach(i => {
      if(i.getAttribute('data-nav') === 'share') i.click();
    });
  });

  // --- SEARCH BAR ---
  const searchInput = document.getElementById('search-input');
  const btnClearSearch = document.getElementById('btn-clear-search');
  
  searchInput.addEventListener('input', (e) => {
    state.filters.search = e.target.value;
    if (e.target.value.length > 0) {
      btnClearSearch.classList.remove('hide');
    } else {
      btnClearSearch.classList.add('hide');
    }
    renderStock();
  });

  btnClearSearch.addEventListener('click', () => {
    searchInput.value = '';
    state.filters.search = '';
    btnClearSearch.classList.add('hide');
    renderStock();
  });

  // --- SETTINGS CONFIG ---
  document.getElementById('btn-save-config').addEventListener('click', () => {
    const jsonStr = document.getElementById('firebase-config-json').value.trim();
    if (!jsonStr) {
      showToast("Veuillez saisir un JSON valide.", "warning");
      return;
    }
    
    try {
      const config = JSON.parse(jsonStr);
      localStorage.setItem('firebase_config', JSON.stringify(config));
      showToast("Configuration sauvegardée. Rechargement...", "success");
      setTimeout(() => {
        location.reload();
      }, 1000);
    } catch (e) {
      showToast("Format JSON invalide. Veuillez copier exactement le dictionnaire Firebase.", "danger");
    }
  });

  document.getElementById('btn-reset-demo').addEventListener('click', () => {
    if (confirm("Revenir en Mode Démo ? La configuration Firebase locale sera supprimée.")) {
      localStorage.removeItem('firebase_config');
      localStorage.removeItem('active_freezer_id');
      showToast("Retour au mode démo...", "success");
      setTimeout(() => {
        location.reload();
      }, 1000);
    }
  });

  // --- SHARING ACTIONS ---
  document.getElementById('btn-copy-code').addEventListener('click', () => {
    const code = document.getElementById('share-code-value').textContent;
    if (code && code !== '------') {
      navigator.clipboard.writeText(code).then(() => {
        showToast("Code copié dans le presse-papiers !", "success");
      }).catch(err => {
        console.error(err);
      });
    }
  });

  document.getElementById('btn-send-email-invite').addEventListener('click', async () => {
    const email = document.getElementById('invite-email').value.trim();
    if (!email) {
      showToast("Veuillez entrer une adresse e-mail.", "warning");
      return;
    }
    
    if (state.isFirebase) {
      showToast(`Invitation simulée pour ${email}. (En production: Nécessite Cloud Functions)`, "success");
      document.getElementById('invite-email').value = '';
    } else {
      showToast("Disponible uniquement en mode connecté Firebase.", "warning");
    }
  });

  // --- ADD / EDIT MODAL ---
  const modal = document.getElementById('modal-add-item');
  
  document.getElementById('fab-add-item').addEventListener('click', () => {
    openModal();
  });

  document.getElementById('btn-close-modal').addEventListener('click', closeModal);
  document.getElementById('btn-cancel-modal').addEventListener('click', closeModal);

  // Gérer la soumission du formulaire
  document.getElementById('form-add-item').addEventListener('submit', (e) => {
    e.preventDefault();
    
    const id = document.getElementById('edit-item-id').value;
    const name = document.getElementById('item-name').value;
    const quantity = document.getElementById('item-quantity').value;
    const unit = document.getElementById('item-unit').value;
    const expiryDate = document.getElementById('item-expiry').value;
    const consumedPercentage = document.getElementById('item-consumption').value;
    
    const activeCategoryCard = document.querySelector('.category-select-card.active');
    if (!activeCategoryCard) {
      showToast("Veuillez sélectionner une catégorie.", "warning");
      return;
    }
    const category = activeCategoryCard.getAttribute('data-cat-key');
    
    saveItem({
      id: id || null,
      name,
      category,
      quantity,
      unit,
      expiryDate,
      consumedPercentage
    });
    
    closeModal();
  });

  // Remplissage dynamique du badge de jauge lors du glissement
  const slider = document.getElementById('item-consumption');
  const badge = document.getElementById('consumption-value-badge');
  slider.addEventListener('input', (e) => {
    badge.textContent = `${e.target.value}%`;
  });

  // --- NOTIFICATION TOGGLE ---
  document.getElementById('toggle-push-notifications').addEventListener('change', (e) => {
    if (e.target.checked) {
      requestNotificationPermission(true);
    } else {
      localStorage.setItem('push_notifications_enabled', 'false');
      showToast("Notifications désactivées.", "info");
    }
  });

  document.getElementById('btn-notification').addEventListener('click', () => {
    requestNotificationPermission(true);
  });
}

function openModal(itemId = null) {
  const modal = document.getElementById('modal-add-item');
  const title = document.getElementById('modal-title');
  const form = document.getElementById('form-add-item');
  const sliderGroup = document.getElementById('consumption-slider-group');
  const submitBtn = document.getElementById('btn-submit-item');
  
  form.reset();
  document.querySelectorAll('.category-select-card').forEach(c => c.classList.remove('active'));
  
  // Par défaut, date dans 3 mois
  const threeMonthsFromNow = new Date();
  threeMonthsFromNow.setMonth(threeMonthsFromNow.getMonth() + 3);
  document.getElementById('item-expiry').value = threeMonthsFromNow.toISOString().split('T')[0];
  
  if (itemId) {
    // Mode Édition
    title.textContent = "Modifier l'aliment";
    submitBtn.textContent = "Enregistrer";
    sliderGroup.classList.remove('hide');
    
    const item = state.items.find(i => i.id === itemId);
    if (item) {
      document.getElementById('edit-item-id').value = item.id;
      document.getElementById('item-name').value = item.name;
      document.getElementById('item-quantity').value = item.quantity;
      document.getElementById('item-unit').value = item.unit;
      
      // Conversion de la date (soit Firebase Timestamp, soit ISO String démo)
      let dateVal = '';
      if (item.expiryDate && typeof item.expiryDate.toDate === 'function') {
        dateVal = item.expiryDate.toDate().toISOString().split('T')[0];
      } else if (item.expiryDate) {
        dateVal = new Date(item.expiryDate).toISOString().split('T')[0];
      }
      document.getElementById('item-expiry').value = dateVal;
      
      // Jauge
      document.getElementById('item-consumption').value = item.consumedPercentage;
      document.getElementById('consumption-value-badge').textContent = `${item.consumedPercentage}%`;
      
      // Sélectionner la catégorie
      const catCard = document.querySelector(`.category-select-card[data-cat-key="${item.category}"]`);
      if (catCard) catCard.classList.add('active');
    }
  } else {
    // Mode Ajout
    title.textContent = "Ajouter un aliment";
    submitBtn.textContent = "Ajouter";
    sliderGroup.classList.add('hide');
    document.getElementById('edit-item-id').value = '';
    document.getElementById('item-consumption').value = 100;
    
    // Sélectionner la première catégorie par défaut
    const firstCat = document.querySelector('.category-select-card');
    if (firstCat) firstCat.classList.add('active');
  }
  
  modal.classList.remove('hide');
}

function closeModal() {
  document.getElementById('modal-add-item').classList.add('hide');
}

// --- UTILS ---

function escapeHTML(str) {
  return str.replace(/[&<>'"]/g, 
    tag => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    }[tag] || tag)
  );
}

// Affichage de messages Toasts
function showToast(message, type = "info") {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  
  let icon = 'info';
  if (type === 'success') icon = 'check-circle';
  if (type === 'warning') icon = 'alert-triangle';
  if (type === 'danger') icon = 'alert-circle';
  
  toast.innerHTML = `
    <div style="display: flex; align-items: center; gap: 8px;">
      <i data-lucide="${icon}" style="width: 18px; height: 18px;"></i>
      <span>${message}</span>
    </div>
    <button class="toast-close">&times;</button>
  `;
  
  toast.querySelector('.toast-close').addEventListener('click', () => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    setTimeout(() => toast.remove(), 200);
  });
  
  container.appendChild(toast);
  lucide.createIcons();
  
  // Auto destruct après 4 secondes
  setTimeout(() => {
    if (toast.parentNode) {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      setTimeout(() => toast.remove(), 200);
    }
  }, 4000);
}

// --- PWA SERVICE WORKER REGISTRATION ---
function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js')
        .then(reg => {
          console.log('Service Worker enregistré !', reg.scope);
        })
        .catch(err => {
          console.warn('Échec de l\'enregistrement du Service Worker:', err);
        });
    });
  }
}

// Demander l'autorisation des notifications
function requestNotificationPermission(showFeedback = true) {
  if (!('Notification' in window)) {
    if (showFeedback) showToast("Ce navigateur ne supporte pas les notifications.", "warning");
    return;
  }
  
  Notification.requestPermission().then(permission => {
    const toggle = document.getElementById('toggle-push-notifications');
    if (permission === 'granted') {
      localStorage.setItem('push_notifications_enabled', 'true');
      toggle.checked = true;
      if (showFeedback) {
        showToast("Notifications activées avec succès !", "success");
        // Test de notification
        new Notification("GlaceGarde ❄️", {
          body: "Les rappels de péremption à 1 mois sont maintenant actifs.",
          icon: 'icons/icon-192.png'
        });
      }
    } else {
      localStorage.setItem('push_notifications_enabled', 'false');
      toggle.checked = false;
      if (showFeedback) showToast("Autorisation des notifications refusée.", "warning");
    }
  });
}
