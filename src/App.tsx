import React, { useState, useEffect, createContext, useContext, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ShoppingBag, ChevronRight, Plus, Minus, X, Phone, Home, User, MapPin,
  UtensilsCrossed, Star, RefreshCw, ShoppingCart, MoreVertical, 
  LogOut, LayoutDashboard, Settings, Trash2, ChefHat, CheckCircle2, 
  Clock, AlertCircle, TrendingUp, Package, Search, ShieldCheck, Cpu, Lock, Navigation, ChevronUp, ChevronDown, ClipboardList
} from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, User as FirebaseUser, signInWithPopup, GoogleAuthProvider, signOut as firebaseSignOut } from 'firebase/auth';
import { 
  getFirestore, collection, query, onSnapshot, orderBy, addDoc, 
  serverTimestamp, doc, updateDoc, where, deleteDoc, setDoc 
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** 
 * AMMA FOODS - MONOLITHIC EDITION
 * All-in-one code as requested.
 */

// --- UTILS ---
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  console.error(`Firestore Error [${operationType}] on ${path}:`, error);
}

// --- TYPES ---
type OrderStatus = 'pending' | 'preparing' | 'ready' | 'delivered' | 'cancelled';
type UserRole = 'customer' | 'staff' | 'admin';

interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number;
  image: string;
  category: string;
  available: boolean;
}

interface CartItem extends MenuItem {
  quantity: number;
}

interface Order {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  gpsLocation?: string;
  items: CartItem[];
  total: number;
  status: OrderStatus;
  createdAt: any;
  updatedAt: any;
}

interface UserProfile {
  uid: string;
  email: string;
  role: UserRole;
  displayName: string;
  phone?: string;
  address?: string;
}

// --- DEFAULT DATA ---
const DEFAULT_MENU_FOR_SEED = [
  { name: 'Ghee Karam Podi Idly', price: 60, category: 'Morning Tiffins', description: 'Soft steamed rice cakes tossed in pure ghee and spicy lentil powder.', available: true, image: 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=800&q=80' },
  { name: 'Medhu Vada (2 Sets)', price: 70, category: 'Morning Tiffins', description: 'Crispy deep-fried lentil donuts served with coconut chutney and hot sambar.', available: true, image: 'https://images.unsplash.com/photo-1606491956689-2ea866880c84?w=800&q=80' },
  { name: 'Mysore Bajji', price: 50, category: 'Morning Tiffins', description: 'Fluffy round fritters made with maida and yogurt, a famous street snack.', available: true, image: 'https://images.unsplash.com/photo-1630302781498-38f32c395420?w=800&q=80' },
  { name: 'Onion Ravva Dosa', price: 90, category: 'Morning Tiffins', description: 'Crispy semolina crepe with chopped onions, green chilies, and ginger.', available: true, image: 'https://images.unsplash.com/photo-1630406184470-7fd48f0452e2?w=800&q=80' },
  { name: 'Hyderabadi Dum Biryani', price: 320, category: 'Royal Biryanis', description: 'Authentic Hyderabadi basmati rice cooked with succulent chicken and secret nizami spices.', available: true, image: 'https://images.unsplash.com/photo-1563379091339-03b21bc4a6f8?w=800&q=80' },
  { name: 'Andhra Pappu Sambar Meal', price: 180, category: 'Traditional Meals', description: 'Traditional South Indian meal featuring spicy dal (Pappu), tangy Sambar, and steamed rice.', available: true, image: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=800&q=80' },
  { name: 'Special Curd Rice', price: 120, category: 'Traditional Meals', description: 'Creamy yogurt rice tempered with mustard seeds, curry leaves, and pomegranate.', available: true, image: 'https://images.unsplash.com/photo-1604052309199-52e850bdf626?w=800&q=80' },
  { name: 'Sathibabu Special Pulao', price: 350, category: 'Signature Pulaos', description: 'Authentic village-style chicken pulao made with freshly ground spices and aromatic Basmati rice.', available: true, image: 'https://images.unsplash.com/photo-1589302168068-964664d93dc0?w=800&q=80' },
  { name: 'Nellore Fish Curry', price: 420, category: 'Coastal Specialties', description: 'Tangy and spicy Nellore style fish curry made with raw mango and traditional tamarind base.', available: true, image: 'https://images.unsplash.com/photo-1565553642973-efadee7f376a?w=800&q=80' },
  { name: 'Mutton Gongura', price: 480, category: 'Andhra Classics', description: 'Bone-in mutton cooked to perfection with sour sorrel leaves (Gongura) and Guntur chilies.', available: true, image: 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?w=800&q=80' },
  { name: 'Apricot Delight', price: 150, category: 'Desserts', description: 'Rich apricot compote served with fresh cream, inspired by Qubani ka Meetha.', available: true, image: 'https://images.unsplash.com/photo-1589119634773-8408d039113e?w=800&q=80' }
];

// --- FIREBASE ---
const app = initializeApp(firebaseConfig);
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
const auth = getAuth(app);

// --- AUTH CONTEXT ---
interface AuthContextType {
  user: FirebaseUser | null;
  profile: UserProfile | null;
  loading: boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
}
const AuthContext = createContext<AuthContextType | undefined>(undefined);
const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let unsubscribeProfile: (() => void) | undefined;
    const unsubscribeAuth = onAuthStateChanged(auth, async (authUser) => {
      setUser(authUser);
      if (unsubscribeProfile) unsubscribeProfile();
      if (authUser) {
        const profileRef = doc(db, 'profiles', authUser.uid);
        unsubscribeProfile = onSnapshot(profileRef, async (snap) => {
          if (snap.exists()) {
            setProfile(snap.data() as UserProfile);
            setLoading(false);
          } else {
            const newProfile: UserProfile = {
              uid: authUser.uid,
              email: authUser.email || '',
              role: 'customer',
              displayName: authUser.displayName || 'Guest',
              phone: '',
              address: ''
            };
            await setDoc(profileRef, newProfile);
            setProfile(newProfile);
            setLoading(false);
          }
        });
      } else {
        setProfile(null);
        setLoading(false);
      }
    });
    return () => {
      unsubscribeAuth();
      if (unsubscribeProfile) unsubscribeProfile();
    };
  }, []);

  const signIn = async () => {
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
  };
  const signOut = async () => {
    await firebaseSignOut(auth);
    // Force clear local storage and refresh to ensure clean state
    localStorage.clear();
    sessionStorage.clear();
    window.location.reload();
  };

  return (
    <AuthContext.Provider value={{ user, profile, loading, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};
const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};

// --- SERVICES (Integrated) ---
const services = {
  getMenu: (callback: (items: MenuItem[]) => void) => {
    return onSnapshot(query(collection(db, 'menu')), (snap) => {
      callback(snap.docs.map(d => ({ id: d.id, ...d.data() } as MenuItem)));
    });
  },
  seedMenu: async () => {
    for (const item of DEFAULT_MENU_FOR_SEED) {
      await addDoc(collection(db, 'menu'), item);
    }
  },
  placeOrder: async (order: any) => {
    const orderNumber = Math.floor(1000 + Math.random() * 9000).toString();
    return await addDoc(collection(db, 'orders'), {
      ...order,
      orderNumber,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  },
  getOrders: (role: string, uid: string, callback: (orders: Order[]) => void) => {
    // Remove server-side ordering to ensure documents with pending server timestamps are not excluded
    let q = (role === 'staff' || role === 'admin') 
      ? query(collection(db, 'orders'))
      : query(collection(db, 'orders'), where('customerId', '==', uid));
    
    return onSnapshot(q, (snap) => {
      const orders = snap.docs.map(d => ({ id: d.id, ...d.data() } as Order));
      // Sort client-side instead
      callback(orders.sort((a, b) => {
        const timeA = a.createdAt?.seconds || Date.now() / 1000;
        const timeB = b.createdAt?.seconds || Date.now() / 1000;
        return timeB - timeA;
      }));
    });
  },
  updateOrderStatus: async (id: string, status: OrderStatus) => {
    await updateDoc(doc(db, 'orders', id), { status, updatedAt: serverTimestamp() });
  },
  deleteOrder: async (id: string) => {
    await deleteDoc(doc(db, 'orders', id));
  }
};

// --- SUB-COMPONENTS ---

function Intro({ onComplete }: { onComplete: () => void }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timers = [
      setTimeout(() => setStep(1), 1000),
      setTimeout(() => setStep(2), 2500),
      setTimeout(() => onComplete(), 4000)
    ];
    return () => timers.forEach(clearTimeout);
  }, [onComplete]);

  return (
    <div className="fixed inset-0 z-[100] bg-white flex items-center justify-center overflow-hidden">
      <AnimatePresence mode="wait">
        {step === 0 && (
          <motion.div key="logo" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 1.2, filter: 'blur(10px)' }} className="flex flex-col items-center gap-6">
            <div className="w-24 h-24 bg-primary rounded-[2rem] flex items-center justify-center text-white shadow-2xl shadow-primary/30"><UtensilsCrossed size={48} /></div>
            <h1 className="text-4xl font-black tracking-tighter text-slate-900">AMMA<span className="text-primary">FOODS</span></h1>
          </motion.div>
        )}
        {step === 1 && (
          <motion.div key="tagline" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="text-center">
            <p className="text-sm font-black uppercase tracking-[0.4em] text-slate-300 mb-4">Crafted by</p>
            <h2 className="text-5xl font-black text-slate-900 tracking-tight">Sathibabu Annaya</h2>
          </motion.div>
        )}
        {step === 2 && (
          <motion.div key="final" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center">
             <motion.div animate={{ scale: [1, 1.05, 1] }} transition={{ repeat: Infinity, duration: 2 }} className="text-2xl font-bold text-primary italic">Tradition Refined.</motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Navbar({ onCartClick, onStaffLogin, onAdminLogin, onHistoryClick, cartCount, activeRole, activeName, onLogout }: any) {
  const { user, profile, signOut, signIn } = useAuth();
  const [showMenu, setShowMenu] = useState(false);

  return (
    <nav className="fixed top-0 left-0 right-0 z-[60] px-6 py-6 pointer-events-none">
      <div className="max-w-7xl mx-auto flex justify-between items-center">
        <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} className={cn("backdrop-blur-xl border p-3 rounded-2xl shadow-xl flex items-center gap-3 pointer-events-auto transition-all", 
          activeRole ? "bg-slate-900 border-white/20" : "bg-white/80 border-white/20"
        )}>
          <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center text-white font-bold">A</div>
          <span className={cn("font-bold text-xl tracking-tight", activeRole ? "text-white" : "text-slate-800")}>AMMA<span className="text-primary font-medium">FOODS</span></span>
          {activeRole && (
            <>
              <div className="h-4 w-px bg-white/10 mx-1" />
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                <span className="text-[10px] font-black uppercase tracking-widest text-white/40">{activeRole} mode</span>
              </div>
            </>
          )}
        </motion.div>
        <div className="flex gap-3 pointer-events-auto">
          <motion.button whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} onClick={onCartClick} className="relative bg-white/80 backdrop-blur-xl border border-white/20 p-4 rounded-[1.5rem] shadow-xl text-slate-600 hover:text-primary transition-colors">
            <ShoppingCart size={20} />
            {cartCount > 0 && <span className="absolute -top-1 -right-1 w-5 h-5 bg-primary text-white text-[10px] font-black rounded-full flex items-center justify-center ring-4 ring-white">{cartCount}</span>}
          </motion.button>
          <div className="relative">
            <motion.button 
              whileTap={{ scale: 0.9 }} 
              onClick={() => setShowMenu(!showMenu)} 
              className={cn("backdrop-blur-xl border p-4 rounded-[1.5rem] shadow-xl transition-all pointer-events-auto",
                activeRole ? "bg-slate-900 border-white/20 text-white" : "bg-white/80 border-white/20 text-slate-600"
              )}
            >
              <MoreVertical size={20} />
            </motion.button>
            <AnimatePresence>
              {showMenu && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} className="absolute right-0 mt-4 w-64 bg-white rounded-3xl shadow-2xl border border-slate-100 p-3 overflow-hidden pointer-events-auto">
                  {activeRole ? (
                    <div className="p-4 bg-slate-900 rounded-2xl mb-2 text-white shadow-xl shadow-slate-900/10">
                      <p className="text-[10px] font-black uppercase text-white/40 tracking-widest leading-none mb-1">Session Identity</p>
                      <p className="font-black truncate text-lg">{activeName}</p>
                      <div className="flex items-center gap-2 mt-2">
                        <span className="px-2 py-0.5 bg-white text-slate-900 text-[8px] font-black uppercase rounded tracking-tighter">{activeRole}</span>
                        <div className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" />
                      </div>
                    </div>
                  ) : user ? (
                    <div className="p-4 border-b border-slate-50 mb-2">
                      <p className="text-[10px] font-black uppercase text-slate-300">Signed in as</p>
                      <p className="font-bold text-slate-900 truncate">{profile?.displayName}</p>
                      <p className="text-[10px] text-primary font-bold uppercase">Customer</p>
                    </div>
                  ) : (
                    <motion.button 
                      whileHover={{ x: 5 }} 
                      whileTap={{ scale: 0.95 }}
                      onClick={() => { setShowMenu(false); signIn(); }} 
                      className="w-full text-left p-4 bg-primary/5 hover:bg-primary/10 rounded-2xl flex items-center gap-3 text-primary font-black uppercase tracking-widest text-[11px] mb-2"
                    >
                      <User size={18} /> Customer Login
                    </motion.button>
                  )}

                  {user && !activeRole && (
                    <motion.button 
                      whileTap={{ scale: 0.98 }} 
                      onClick={() => { setShowMenu(false); onHistoryClick?.(); }} 
                      className="w-full text-left p-4 hover:bg-slate-50 rounded-2xl flex items-center gap-3 text-slate-600 font-bold"
                    >
                      <ClipboardList size={18} /> Order History
                    </motion.button>
                  )}

                  <motion.button whileTap={{ scale: 0.98 }} onClick={() => { setShowMenu(false); onStaffLogin(); }} className="w-full text-left p-4 hover:bg-slate-50 rounded-2xl flex items-center gap-3 text-slate-600 font-bold"><ChefHat size={18} /> Staff Portal</motion.button>
                  <motion.button whileTap={{ scale: 0.98 }} onClick={() => { setShowMenu(false); onAdminLogin(); }} className="w-full text-left p-4 hover:bg-slate-50 rounded-2xl flex items-center gap-3 text-slate-600 font-bold"><Settings size={18} /> Admin Panel</motion.button>
                  
                  {(user || activeRole) && (
                    <motion.button 
                      whileTap={{ scale: 0.98 }} 
                      onClick={() => {
                        if (activeRole) onLogout();
                        if (user) {
                          signOut();
                          // Force navigation reset if needed
                          window.scrollTo(0, 0);
                        }
                        setShowMenu(false);
                      }} 
                      className="w-full text-left p-4 bg-red-50 hover:bg-red-500 hover:text-white rounded-2xl flex items-center gap-3 text-red-500 font-black text-[10px] uppercase tracking-widest mt-2 transition-all"
                    >
                      <LogOut size={18} /> {activeRole && user ? 'Logout Everything' : activeRole ? 'End Session' : 'Logout Gmail'}
                    </motion.button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </nav>
  );
}

function SecretLogin({ isOpen, onClose, type, onSuccess }: any) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const expected = type === 'staff' ? '1111' : '2222';

  const handleSubmit = (e: any) => {
    e.preventDefault();
    if (password === expected && name.trim().length > 0) {
      setIsVerifying(true);
      // Strictly session-based, no database update for roles as per user request
      setTimeout(() => {
        onSuccess(type, name);
        onClose();
        setPassword('');
        setName('');
        setIsVerifying(false);
      }, 500);
    } else {
      setError(true);
      setTimeout(() => setError(false), 500);
    }
  };

  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-6 bg-black/60 backdrop-blur-md">
      <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="bg-white w-full max-w-sm rounded-[3rem] overflow-hidden shadow-2xl relative border border-slate-100">
        <button onClick={onClose} className="absolute top-6 right-6 text-slate-300 hover:text-slate-900"><X size={24} /></button>
        <div className={cn("h-32 flex items-center justify-center", type === 'staff' ? "bg-slate-900" : "bg-primary")}>
           <div className="w-16 h-16 bg-white/20 rounded-2xl flex items-center justify-center text-white backdrop-blur-xl">{type === 'staff' ? <ChefHat size={32} /> : <Settings size={32} />}</div>
        </div>
        <form onSubmit={handleSubmit} className="p-8">
          <h2 className="text-2xl font-bold text-slate-900 mb-2">{type === 'staff' ? 'Staff Entrance' : 'Admin Nexus'}</h2>
          <p className="text-slate-400 text-sm mb-6">Enter session credentials.</p>
          
          <div className="space-y-4 mb-6">
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase tracking-widest text-slate-300 ml-2">Display Name</label>
              <input 
                required
                type="text" 
                placeholder="Ex: Chef Rajesh" 
                value={name}
                onChange={e => setName(e.target.value)}
                className="w-full bg-slate-50 border-2 border-transparent rounded-2xl py-4 px-6 font-bold focus:outline-none focus:border-primary transition-all shadow-inner"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase tracking-widest text-slate-300 ml-2">Access Code</label>
              <input 
                required
                type="password" 
                placeholder="••••" 
                value={password} 
                onChange={e => setPassword(e.target.value)} 
                className={cn("w-full bg-slate-50 border-2 rounded-2xl py-4 px-6 font-black tracking-[0.5em] focus:outline-none focus:border-primary transition-all text-center shadow-inner", error && "border-red-500 animate-shake")} 
              />
            </div>
          </div>

          <motion.button 
            whileTap={{ scale: 0.95 }}
            type="submit" 
            disabled={isVerifying}
            className="w-full bg-slate-900 text-white rounded-2xl py-4 font-bold uppercase tracking-widest shadow-xl flex items-center justify-center gap-2 active:bg-black transition-colors"
          >
            {isVerifying ? <RefreshCw size={18} className="animate-spin" /> : 'Enter Dashboard'}
          </motion.button>
          <p className="mt-4 text-[9px] text-center text-slate-300 font-bold uppercase tracking-widest leading-relaxed">Identity remains local to this browser.<br />Codes: Staff 1111 | Admin 2222</p>
        </form>
      </motion.div>
    </div>
  );
}

function StaffDashboard({ onLogout }: { onLogout: () => void }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const { profile } = useAuth();
  useEffect(() => { return services.getOrders('staff', 'staff', setOrders); }, []);
  
  const activeOrders = orders.filter(o => o.status !== 'delivered' && o.status !== 'cancelled');
  const stats = {
    pending: activeOrders.filter(o => o.status === 'pending').length,
    preparing: activeOrders.filter(o => o.status === 'preparing').length,
    ready: activeOrders.filter(o => o.status === 'ready').length,
  };

  return (
    <div className="pt-32 pb-20 px-6 max-w-7xl mx-auto">
      <header className="mb-12 flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
        <div className="flex items-center gap-6">
          <div className="w-16 h-16 bg-blue-600 rounded-3xl flex items-center justify-center text-white shadow-xl shadow-blue-200">
            <ChefHat size={32} />
          </div>
          <div>
            <h1 className="text-4xl font-black tracking-tight text-slate-900 leading-none mb-2">Kitchen Display</h1>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
              <p className="text-blue-500 font-black uppercase text-[10px] tracking-[0.4em]">Active Staff Terminal</p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex gap-4">
            <div className="bg-blue-50 border border-blue-100 px-6 py-3 rounded-2xl">
              <p className="text-[10px] font-black uppercase text-blue-400 mb-1">Pending</p>
              <p className="text-xl font-black text-blue-600">{stats.pending}</p>
            </div>
            <div className="bg-orange-50 border border-orange-100 px-6 py-3 rounded-2xl">
              <p className="text-[10px] font-black uppercase text-orange-400 mb-1">Cooking</p>
              <p className="text-xl font-black text-orange-600">{stats.preparing}</p>
            </div>
          </div>
          <motion.button 
            whileTap={{ scale: 0.95 }}
            onClick={onLogout}
            className="bg-red-50 text-red-500 px-6 py-4 rounded-2xl font-black text-[10px] uppercase tracking-widest border border-red-100 flex items-center gap-2 hover:bg-red-500 hover:text-white transition-all shadow-sm"
          >
            <LogOut size={16} /> Exit Terminal
          </motion.button>
        </div>
      </header>
      
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {activeOrders.length === 0 ? (
          <div className="col-span-full py-40 bg-white rounded-[3rem] border-2 border-dashed border-slate-100 flex flex-col items-center justify-center text-slate-300">
             <ChefHat size={64} className="mb-4 opacity-10" />
             <p className="font-bold text-xl uppercase tracking-widest">No Active Orders</p>
          </div>
        ) : activeOrders.map(order => (
          <motion.div layout key={order.id} className="bg-white p-8 rounded-[3rem] border border-slate-100 shadow-sm hover:shadow-xl transition-all relative overflow-hidden group">
            <div className={cn("absolute top-0 left-0 w-2 h-full", 
              order.status === 'pending' ? 'bg-blue-400' : 
              order.status === 'preparing' ? 'bg-orange-400' : 'bg-green-400'
            )} />
            
            <div className="flex justify-between items-start mb-8">
              <div>
                <p className="text-[10px] font-black uppercase text-slate-300 mb-1 tracking-widest">Order ID: #{order.orderNumber || '....'}</p>
                <h3 className="text-2xl font-black text-slate-900">{order.customerName}</h3>
              </div>
              <div className={cn("px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest", 
                order.status === 'pending' ? 'bg-blue-50 text-blue-600' : 
                order.status === 'preparing' ? 'bg-orange-50 text-orange-600' : 'bg-green-50 text-green-600'
              )}>
                {order.status}
              </div>
            </div>

            <div className="space-y-4 mb-8">
              {order.items.map(item => (
                <div key={item.id} className="flex justify-between items-center bg-slate-50 p-4 rounded-2xl">
                   <div className="flex items-center gap-4">
                     <div className="w-10 h-10 bg-white border border-slate-100 rounded-xl flex items-center justify-center font-black text-primary">{item.quantity}x</div>
                     <span className="font-bold text-slate-800">{item.name}</span>
                   </div>
                </div>
              ))}
            </div>

            <div className="space-y-3 mb-8">
               <div className="flex items-start gap-2 text-slate-500 bg-slate-50/50 p-4 rounded-2xl border border-slate-100">
                  <MapPin size={18} className="shrink-0 mt-0.5 text-slate-400" />
                  <p className="text-sm font-bold leading-relaxed">{order.customerAddress}</p>
               </div>
               {order.gpsLocation && (
                 <div className="flex items-center gap-2 text-blue-600 bg-blue-50 px-4 py-3 rounded-2xl border border-blue-100 w-full">
                    <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse" />
                    <span className="text-[10px] font-black uppercase tracking-widest flex-1">Satellite Coordinates Locked</span>
                 </div>
               )}
            </div>

            <div className="flex gap-4 pt-6 border-t border-slate-50">
              <motion.button 
                whileTap={{ scale: 0.95 }}
                onClick={() => {
                  const url = order.gpsLocation 
                    ? `https://www.google.com/maps/search/?api=1&query=${order.gpsLocation}`
                    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.customerAddress)}`;
                  window.open(url, '_blank');
                }}
                className="flex-[0.6] bg-primary text-white p-5 rounded-[2rem] font-black text-xs uppercase tracking-widest shadow-xl shadow-primary/20 flex items-center justify-center gap-3 transition-all hover:brightness-110 active:brightness-90"
              >
                <Navigation size={18} className="fill-white" /> NAVIGATE
              </motion.button>
              {order.status === 'pending' && (
                <motion.button whileTap={{ scale: 0.95 }} onClick={() => services.updateOrderStatus(order.id, 'preparing')} className="flex-1 bg-blue-600 text-white p-5 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-blue-200 transition-all active:brightness-90">Start Cooking</motion.button>
              )}
              {order.status === 'preparing' && (
                <motion.button whileTap={{ scale: 0.95 }} onClick={() => services.updateOrderStatus(order.id, 'ready')} className="flex-1 bg-orange-600 text-white p-5 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-orange-200 transition-all active:brightness-90">Mark Ready</motion.button>
              )}
              {order.status === 'ready' && (
                <motion.button whileTap={{ scale: 0.95 }} onClick={() => services.updateOrderStatus(order.id, 'delivered')} className="flex-1 bg-green-600 text-white p-5 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-green-200 transition-all active:brightness-90">Deliver Now</motion.button>
              )}
              <button onClick={() => services.updateOrderStatus(order.id, 'cancelled')} className="w-16 h-16 flex items-center justify-center text-slate-300 hover:text-red-500 border border-slate-50 rounded-2xl transition-colors"><X size={24} /></button>
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function AdminDashboard({ onLogout }: { onLogout: () => void }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [isWiping, setIsWiping] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [newItem, setNewItem] = useState({
    name: '',
    description: '',
    price: '',
    image: '',
    category: '',
    available: true
  });

  useEffect(() => { return services.getOrders('admin', 'admin', setOrders); }, []);
  useEffect(() => { return services.getMenu(setMenu); }, []);

  const totalSales = orders.filter(o => o.status === 'delivered').reduce((sum, o) => sum + o.total, 0);

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItem.name || !newItem.price || !newItem.category) return;
    
    setIsAdding(true);
    try {
      await addDoc(collection(db, 'menu'), {
        ...newItem,
        price: Number(newItem.price),
        createdAt: serverTimestamp()
      });
      setNewItem({
        name: '',
        description: '',
        price: '',
        image: '',
        category: '',
        available: true
      });
      alert("Nexus Database: New aroma added to the menu.");
    } catch (err) {
      console.error(err);
      alert("Forge Error: Could not add menu item.");
    } finally {
      setIsAdding(false);
    }
  };

  const wipeEverything = async () => {
    if (!confirm("MASTER RESET: This will delete ALL orders and ALL menu items. This cannot be undone. Proceed?")) return;
    setIsWiping(true);
    try {
      const orderPromises = orders.map(o => services.deleteOrder(o.id));
      const menuPromises = menu.map(m => deleteDoc(doc(db, 'menu', m.id)));
      await Promise.all([...orderPromises, ...menuPromises]);
      alert("Nexus Database: Total Purge Complete. All data erased.");
    } catch (e) {
      console.error(e);
      alert("Reset failed. Database or network issues.");
    } finally {
      setIsWiping(false);
    }
  };

  return (
    <div className="pt-32 pb-20 px-6 max-w-7xl mx-auto">
      <header className="mb-16 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-8 bg-white p-8 rounded-[3rem] shadow-sm border border-slate-100">
        <div className="flex items-center gap-6">
          <div className="w-20 h-20 bg-slate-900 rounded-[2rem] flex items-center justify-center text-white shadow-2xl">
            <Settings size={40} />
          </div>
          <div>
            <h1 className="text-5xl font-black tracking-tighter text-slate-900 leading-none mb-2">Nexus Admin</h1>
            <p className="text-slate-400 font-bold uppercase text-[10px] tracking-[0.4em] flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-slate-900 animate-pulse" /> Authorized Control Center
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4">
           <div className="bg-green-50 border border-green-100 px-8 py-4 rounded-[2rem]">
              <p className="text-[10px] font-black uppercase text-green-600 mb-1 tracking-widest text-center">Gross Revenue</p>
              <p className="text-3xl font-black text-green-700">₹{totalSales.toLocaleString()}</p>
           </div>
           <div className="flex flex-wrap gap-3">
             <button onClick={() => { if(confirm("Are you sure you want to seed default menu?")) services.seedMenu() }} className="px-6 py-5 bg-slate-100 text-slate-500 rounded-[1.5rem] font-black text-[10px] uppercase tracking-widest hover:bg-primary hover:text-white transition-all">Seed Data</button>
             <button onClick={wipeEverything} disabled={isWiping} className="px-6 py-5 bg-red-600 text-white rounded-[1.5rem] font-black text-[10px] uppercase tracking-widest hover:bg-black transition-all shadow-xl shadow-red-200">
               {isWiping ? 'Purging...' : 'Master Reset'}
             </button>
             <motion.button 
               whileTap={{ scale: 0.95 }}
               onClick={onLogout}
               className="px-10 py-5 bg-slate-900 text-white rounded-[1.5rem] font-black text-[10px] uppercase tracking-widest shadow-xl shadow-red-200 flex items-center gap-2 hover:bg-black transition-all"
             >
               <LogOut size={16} /> Exit Admin
             </motion.button>
           </div>
        </div>
      </header>

      <div className="mb-16">
        <h2 className="text-2xl font-black mb-8 flex items-center gap-4">Draft New Flavor <div className="h-px bg-slate-100 flex-1" /></h2>
        <form onSubmit={handleAddItem} className="bg-white p-8 rounded-[3rem] border border-slate-100 shadow-sm grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <div className="space-y-1">
            <label className="text-[10px] font-black uppercase tracking-widest text-slate-300 ml-2">Item Name</label>
            <input 
              required
              type="text" 
              placeholder="Ex: Spicy Guntur Chicken" 
              value={newItem.name}
              onChange={e => setNewItem({...newItem, name: e.target.value})}
              className="w-full bg-slate-50 border-2 border-transparent rounded-2xl py-4 px-6 font-bold focus:outline-none focus:border-primary transition-all"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-black uppercase tracking-widest text-slate-300 ml-2">Category</label>
            <input 
              required
              type="text" 
              placeholder="Ex: Main Course" 
              value={newItem.category}
              onChange={e => setNewItem({...newItem, category: e.target.value})}
              className="w-full bg-slate-50 border-2 border-transparent rounded-2xl py-4 px-6 font-bold focus:outline-none focus:border-primary transition-all"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-black uppercase tracking-widest text-slate-300 ml-2">Price (₹)</label>
            <input 
              required
              type="number" 
              placeholder="0.00" 
              value={newItem.price}
              onChange={e => setNewItem({...newItem, price: e.target.value})}
              className="w-full bg-slate-50 border-2 border-transparent rounded-2xl py-4 px-6 font-bold focus:outline-none focus:border-primary transition-all"
            />
          </div>
          <div className="md:col-span-2 space-y-1">
            <label className="text-[10px] font-black uppercase tracking-widest text-slate-300 ml-2">Description</label>
            <input 
              required
              type="text" 
              placeholder="Describe the taste, ingredients, and soul of this dish..." 
              value={newItem.description}
              onChange={e => setNewItem({...newItem, description: e.target.value})}
              className="w-full bg-slate-50 border-2 border-transparent rounded-2xl py-4 px-6 font-bold focus:outline-none focus:border-primary transition-all"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-black uppercase tracking-widest text-slate-300 ml-2">Image URL</label>
            <input 
              required
              type="url" 
              placeholder="https://images.unsplash.com/..." 
              value={newItem.image}
              onChange={e => setNewItem({...newItem, image: e.target.value})}
              className="w-full bg-slate-50 border-2 border-transparent rounded-2xl py-4 px-6 font-bold focus:outline-none focus:border-primary transition-all text-xs"
            />
          </div>
          <div className="lg:col-span-3 flex justify-between items-center bg-slate-50 p-4 rounded-3xl">
            <div className="flex items-center gap-3 ml-4">
              <label className="flex items-center cursor-pointer gap-3">
                <input 
                  type="checkbox" 
                  checked={newItem.available} 
                  onChange={e => setNewItem({...newItem, available: e.target.checked})}
                  className="w-5 h-5 rounded-lg border-2 border-slate-200 text-primary focus:ring-primary"
                />
                <span className="text-xs font-black uppercase tracking-widest text-slate-500">Available Immediately</span>
              </label>
            </div>
            <button 
              type="submit" 
              disabled={isAdding}
              className="bg-slate-900 text-white px-12 py-4 rounded-[1.5rem] font-black text-[10px] uppercase tracking-widest shadow-xl shadow-slate-200 hover:bg-black transition-all flex items-center gap-2"
            >
              {isAdding ? <RefreshCw size={14} className="animate-spin" /> : <Plus size={14} />} Add to Menu
            </button>
          </div>
        </form>
      </div>
      
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
        <div className="space-y-8">
           <h2 className="text-2xl font-black flex items-center gap-4">Menu Vault <div className="h-px bg-slate-100 flex-1" /></h2>
           <div className="grid grid-cols-1 gap-4 overflow-y-auto max-h-[600px] scrollbar-hide pr-2">
            {menu.length === 0 ? <p className="text-slate-300 font-bold italic py-20 text-center">No items in vault</p> : menu.map(item => (
              <div key={item.id} className="bg-white p-4 rounded-3xl border border-slate-100 flex gap-4 items-center shadow-sm hover:shadow-md transition-all">
                <img src={item.image} className="w-20 h-20 rounded-2xl object-cover shrink-0" />
                <div className="flex-1">
                  <p className="font-black text-slate-800">{item.name}</p>
                  <p className="text-xs font-black text-primary uppercase tracking-widest">₹{item.price} • {item.category}</p>
                </div>
                <button onClick={() => deleteDoc(doc(db, 'menu', item.id))} className="w-12 h-12 flex items-center justify-center text-slate-200 hover:text-red-500 transition-colors"><Trash2 size={20} /></button>
              </div>
            ))}
           </div>
        </div>

        <div className="space-y-8">
           <h2 className="text-2xl font-black flex items-center gap-4">Order History <div className="h-px bg-slate-100 flex-1" /></h2>
           <div className="space-y-4">
            {orders.length === 0 ? <p className="text-slate-300 font-bold italic py-20 text-center">No orders history</p> : orders.slice(0, 10).map(order => (
              <div key={order.id} className="bg-white p-6 rounded-3xl border border-slate-100 flex justify-between items-center shadow-sm">
                 <div>
                   <p className="font-black text-slate-800">{order.customerName}</p>
                   <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{new Date(order.createdAt?.seconds * 1000).toLocaleString()} • ID: #{order.orderNumber || '....'}</p>
                   <div className="flex items-center gap-2 mt-1">
                      <p className="text-[9px] text-slate-300 truncate max-w-[150px]">{order.customerAddress}</p>
                      {order.gpsLocation && <Navigation size={8} className="text-green-500" />}
                   </div>
                 </div>
                 <div className="text-right">
                   <p className="font-black text-primary">₹{order.total}</p>
                   <p className={cn("text-[9px] font-black uppercase tracking-widest mt-1", 
                     order.status === 'delivered' ? 'text-green-500' : 'text-slate-300'
                   )}>{order.status}</p>
                 </div>
              </div>
            ))}
           </div>
        </div>
      </div>
    </div>
  );
}

function CustomerView({ isCartOpen, setIsCartOpen, onCartUpdate, showHistoryOverride, onResetHistoryOverride }: any) {
  const [menu, setMenu] = useState<MenuItem[]>(DEFAULT_MENU_FOR_SEED.map((m, i) => ({ ...m, id: `temp-${i}` })));
  const [cart, setCart] = useState<CartItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authData, setAuthData] = useState({ phone: '', address: '', name: '', gpsLocation: '' });
  const [isLocating, setIsLocating] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [orderSuccessId, setOrderSuccessId] = useState<string | null>(null);
  const { user, profile, signIn } = useAuth();
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    if (showHistoryOverride) {
      setShowHistory(true);
      const historyElement = document.getElementById('order-history-section');
      if (historyElement) {
        historyElement.scrollIntoView({ behavior: 'smooth' });
      }
      onResetHistoryOverride();
    }
  }, [showHistoryOverride, onResetHistoryOverride]);

  useEffect(() => {
    return services.getMenu((items) => {
      if (items.length > 0) setMenu(items);
    });
  }, []);

  useEffect(() => {
    if (user?.uid) {
      return services.getOrders('customer', user.uid, (data) => {
        setOrders(data.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)));
      });
    }
  }, [user]);

  useEffect(() => { onCartUpdate(cart.reduce((sum, i) => sum + i.quantity, 0)); }, [cart, onCartUpdate]);

  useEffect(() => {
    if (profile && !authData.name) {
      setAuthData({
        name: profile.displayName || '',
        phone: profile.phone || '',
        address: profile.address || '',
        gpsLocation: ''
      });
    }
  }, [profile, showAuthModal]);

  const addToCart = (item: MenuItem) => {
    setCart(prev => {
      const ex = prev.find(i => i.id === item.id);
      return ex ? prev.map(i => i.id === item.id ? { ...i, quantity: i.quantity + 1 } : i) : [...prev, { ...item, quantity: 1 }];
    });
  };
  const removeFromCart = (id: string, full = false) => {
    setCart(prev => prev.reduce((acc, i) => {
      if (i.id === id) { 
        if (!full && i.quantity > 1) acc.push({ ...i, quantity: i.quantity - 1 }); 
      }
      else acc.push(i);
      return acc;
    }, [] as CartItem[]));
  };
  const totalValue = cart.reduce((s, i) => s + i.price * i.quantity, 0);
  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);

  const fetchLocation = () => {
    if (!navigator.geolocation) return alert("Geolocation not supported");
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        setAuthData(prev => ({ ...prev, gpsLocation: `${latitude},${longitude}` }));
        setIsLocating(false);
        alert("GPS Location Pinned!");
      },
      () => {
        alert("Unable to fetch location. Please ensure GPS is enabled.");
        setIsLocating(false);
      }
    );
  };

  const handlePlaceOrder = async (e: any) => {
    e.preventDefault();
    if (!user) return;
    try {
      if (user.uid) {
        await updateDoc(doc(db, 'profiles', user.uid), { phone: authData.phone, address: authData.address, displayName: authData.name });
      }
      const docRef = await services.placeOrder({ 
        customerId: user.uid, 
        customerName: authData.name, 
        customerPhone: authData.phone, 
        customerAddress: authData.address,
        gpsLocation: authData.gpsLocation,
        items: cart,
        total: totalValue,
        status: 'pending'
      });
      setOrderSuccessId(docRef.id);
      setCart([]);
      setShowAuthModal(false);
      setIsCartOpen(false);
    } catch (err) {
      console.error(err);
      alert("System Overload: Order failed. Please check your connectivity.");
    }
  };

  const categories = useMemo(() => Array.from(new Set(menu.map(i => i.category))), [menu]);

  const filteredMenu = useMemo(() => {
    if (!searchQuery) return menu;
    const lower = searchQuery.toLowerCase();
    return menu.filter(item => 
      item.name.toLowerCase().includes(lower) || 
      item.category.toLowerCase().includes(lower) ||
      item.description.toLowerCase().includes(lower)
    );
  }, [menu, searchQuery]);

  return (
    <>
    <div className="pt-32 pb-40 px-6 max-w-7xl mx-auto">
      {/* Order Success Overlay */}
      <AnimatePresence>
        {orderSuccessId && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[150] flex items-center justify-center p-6 bg-slate-900">
            <div className="text-center max-w-md">
              <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', damping: 12, delay: 0.2 }} className="w-24 h-24 bg-green-500 rounded-[2rem] flex items-center justify-center text-white mx-auto mb-8 shadow-2xl shadow-green-500/20">
                <CheckCircle2 size={48} />
              </motion.div>
              <h2 className="text-4xl md:text-5xl font-black text-white mb-4 tracking-tighter">ORDER PLACED!</h2>
              <p className="text-slate-400 font-medium mb-10">Your order #{orders.find(o => o.id === orderSuccessId)?.orderNumber || '....'} is now being tracked by our kitchen staff.</p>
              <button 
                onClick={() => {
                  setOrderSuccessId(null);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="w-full bg-white text-slate-900 py-5 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-primary hover:text-white transition-all shadow-xl"
              >
                Track Now
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Live Order Tracking section */}
      <AnimatePresence>
        {(orders.some(o => o.status !== 'delivered' && o.status !== 'cancelled') || showHistory) && (
          <motion.div id="order-history-section" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="mb-16 scroll-mt-32 overflow-hidden">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3 bg-slate-900 w-fit px-6 py-2 rounded-full border border-white/10 shadow-2xl">
                <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-white">Orders & History</span>
              </div>
              {orders.length > 0 && (
                <motion.button 
                  whileTap={{ scale: 0.9 }}
                  onClick={() => setShowHistory(!showHistory)}
                  className="text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-primary transition-colors flex items-center gap-2"
                >
                  {showHistory ? 'Hide History' : 'View Past Orders'} {showHistory ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </motion.button>
              )}
            </div>
            
            {orders.length === 0 ? (
              <div className="bg-slate-50 border-2 border-dashed border-slate-100 p-12 rounded-[3rem] text-center">
                <div className="w-16 h-16 bg-white rounded-2xl flex items-center justify-center text-slate-200 mx-auto mb-6 shadow-sm">
                  <ClipboardList size={32} />
                </div>
                <h3 className="text-xl font-black text-slate-800 mb-2">No flavors in your history.</h3>
                <p className="text-slate-400 font-medium max-w-xs mx-auto">You haven't placed any orders with Amma Foods yet. Start exploring our menu to place your first order!</p>
                <button 
                  onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                  className="mt-8 text-primary font-black uppercase tracking-widest text-[10px] hover:underline"
                >
                  Explore Menu
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {orders.filter(o => o.status !== 'delivered' && o.status !== 'cancelled').map(order => (
                    <motion.div layout key={order.id} className="bg-white border border-slate-100 p-8 rounded-[3rem] shadow-xl relative overflow-hidden group">
                      <div className="flex items-center gap-4 mb-8">
                        <div className={cn("w-14 h-14 rounded-2xl flex items-center justify-center transition-all", 
                          order.status === 'pending' ? "bg-blue-100 text-blue-500" :
                          order.status === 'preparing' ? "bg-orange-100 text-orange-500 animate-pulse" : "bg-green-100 text-green-500"
                        )}>
                          {order.status === 'pending' && <Clock size={24} />}
                          {order.status === 'preparing' && <ChefHat size={24} />}
                          {order.status === 'ready' && <Package size={24} />}
                        </div>
                        <div>
                          <p className="text-[10px] font-black uppercase tracking-widest text-slate-300">Order #{order.orderNumber}</p>
                          <h4 className="text-xl font-black text-slate-900 capitalize">
                            {order.status === 'pending' ? 'Received' : order.status === 'preparing' ? 'In Kitchen' : 'Out for Delivery'}
                          </h4>
                        </div>
                      </div>
                      
                      <div className="space-y-3 mb-8 border-t border-slate-50 pt-4">
                        {order.items.map((item, idx) => (
                          <div key={idx} className="flex justify-between text-[11px] font-bold text-slate-600">
                            <span>{item.name}</span>
                            <span className="text-slate-400">x{item.quantity}</span>
                          </div>
                        ))}
                      </div>

                      {/* Visual Stepper */}
                      <div className="relative mb-2">
                        <div className="absolute top-1/2 left-0 w-full h-0.5 bg-slate-50 -translate-y-1/2" />
                        <div className="relative flex justify-between">
                          {['pending', 'preparing', 'ready'].map((s, idx) => {
                            const states = ['pending', 'preparing', 'ready'];
                            const currentIdx = states.indexOf(order.status);
                            const isPast = idx < currentIdx;
                            const isCurrent = idx === currentIdx;
                            
                            return (
                              <div key={s} className="flex flex-col items-center gap-2 relative z-10">
                                <div className={cn("w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all duration-500", 
                                  isPast ? "bg-green-500 border-green-500 text-white" :
                                  isCurrent ? "bg-white border-primary animate-pulse w-7 h-7 -mt-1" : "bg-white border-slate-100"
                                )}>
                                  {isPast && <CheckCircle2 size={10} />}
                                  {isCurrent && <div className="w-2 h-2 bg-primary rounded-full" />}
                                </div>
                                <span className={cn("text-[8px] font-black uppercase tracking-tighter", 
                                  isCurrent ? "text-primary" : "text-slate-300"
                                )}>{s === 'pending' ? 'Ordered' : s === 'preparing' ? 'Cooking' : 'Ready'}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </div>

                <AnimatePresence>
                  {showHistory && (
                    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} className="mt-12 grid grid-cols-1 md:grid-cols-2 gap-4">
                      {orders.filter(o => o.status === 'delivered' || o.status === 'cancelled').length === 0 ? (
                        <div className="md:col-span-2 py-12 text-center bg-slate-50/50 rounded-[2.5rem] border border-slate-100">
                          <p className="text-[10px] font-black uppercase tracking-widest text-slate-300">No delivered orders yet</p>
                        </div>
                      ) : (
                        orders.filter(o => o.status === 'delivered' || o.status === 'cancelled').map(order => (
                          <div key={order.id} className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-sm flex flex-col gap-6">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-4">
                                <div className={cn("w-12 h-12 rounded-2xl flex items-center justify-center transition-all", 
                                  order.status === 'delivered' ? "bg-green-50 text-green-500" : "bg-red-50 text-red-500"
                                )}>
                                  {order.status === 'delivered' ? <CheckCircle2 size={24} /> : <X size={24} />}
                                </div>
                                <div>
                                  <p className="font-bold text-slate-800">Order #{order.orderNumber}</p>
                                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none mt-1">
                                    {new Date(order.createdAt?.seconds * 1000).toLocaleDateString()} • <span className={cn(order.status === 'delivered' ? "text-green-500" : "text-red-500")}>{order.status}</span>
                                  </p>
                                </div>
                              </div>
                              <div className="text-right">
                                <p className="font-black text-slate-900 tracking-tight">₹{order.total}</p>
                              </div>
                            </div>
                            
                            <div className="space-y-2 py-4 border-y border-slate-50">
                              {order.items.map((item, idx) => (
                                <div key={idx} className="flex justify-between text-[11px] font-bold text-slate-500">
                                  <span>{item.name}</span>
                                  <span className="text-slate-300">x{item.quantity}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <header id="menu-sections" className="mb-20 text-center lg:text-left flex flex-col lg:flex-row items-center gap-12">
        <div className="flex-1 w-full overflow-hidden">
          <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="inline-flex items-center gap-2 px-4 py-1.5 bg-primary/10 rounded-full mb-8">
            <span className="w-2 h-2 rounded-full bg-primary animate-ping" />
            <span className="text-[10px] uppercase font-black tracking-[0.3em] text-primary">Traditional Heritage Kitchen</span>
          </motion.div>
          
          {/* Refined heading for mobile - balanced size and spacing */}
          <h1 className="text-4xl md:text-7xl lg:text-8xl font-black mb-4 tracking-tighter leading-[0.95] text-slate-900 break-words px-4 lg:px-0">
            Taste of <br />
            <span className="text-primary italic">Generations.</span>
          </h1>
          
          <p className="text-slate-400 text-sm md:text-xl max-w-xl font-medium mb-10 leading-relaxed px-5 lg:px-0">
            Sathibabu's curated recipes, delivered village-fresh to your modern doorstep.
          </p>

          <div className="flex items-center gap-2 mb-8 px-5 lg:px-0">
              <div className="relative group flex-1">
                <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none text-slate-300 group-focus-within:text-primary transition-colors">
                  <Search size={16} />
                </div>
                <input 
                  type="text" 
                  placeholder="Search flavors..." 
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-white border-2 border-slate-100 rounded-2xl py-3.5 pl-12 pr-4 font-bold text-slate-900 focus:outline-none focus:border-primary transition-all shadow-sm text-xs" 
                />
              </div>
              
              {/* Menu shortcut button - ensured correct scrolling */}
              <button 
                onClick={() => {
                  const firstCategory = categories[0];
                  if (firstCategory) {
                    const el = document.getElementById(`section-${firstCategory}`);
                    if (el) {
                      const offset = 120;
                      const bodyRect = document.body.getBoundingClientRect().top;
                      const elementRect = el.getBoundingClientRect().top;
                      const elementPosition = elementRect - bodyRect;
                      const offsetPosition = elementPosition - offset;
                      window.scrollTo({
                        top: offsetPosition,
                        behavior: 'smooth'
                      });
                    }
                  }
                }}
                className="p-3.5 bg-primary text-white rounded-2xl shadow-lg shadow-primary/20 hover:bg-primary/90 transition-all flex items-center justify-center shrink-0"
              >
                <UtensilsCrossed size={16} />
              </button>
            </div>
            
            {/* Optimized categories list - fixed padding and mobile scrolling */}
            <div id="categories-list" className="flex gap-2 overflow-x-auto pb-4 no-scrollbar px-4 lg:px-0 scroll-smooth mb-10 border-b border-slate-50">
              {categories.map(cat => (
                <button 
                  key={cat} 
                  onClick={() => {
                    const el = document.getElementById(`section-${cat}`);
                    if (el) {
                      const offset = 120;
                      const bodyRect = document.body.getBoundingClientRect().top;
                      const elementRect = el.getBoundingClientRect().top;
                      const elementPosition = elementRect - bodyRect;
                      const offsetPosition = elementPosition - offset;
                      window.scrollTo({
                        top: offsetPosition,
                        behavior: 'smooth'
                      });
                    }
                  }}
                  className={cn("px-4 py-2.5 rounded-xl font-black text-[9px] uppercase tracking-widest whitespace-nowrap transition-all border border-slate-100 bg-white text-slate-400 hover:bg-slate-50 active:scale-95")}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        <div className="w-full lg:w-1/3 grid grid-cols-2 gap-4">
           {DEFAULT_MENU_FOR_SEED.slice(0, 4).map((m, i) => (
             <motion.img key={i} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.1 }} src={m.image} className="w-full h-32 object-cover rounded-3xl shadow-lg border-2 border-white" />
           ))}
        </div>
      </header>

      {categories.map(cat => {
        const categoryItems = filteredMenu.filter(i => i.category === cat);
        if (categoryItems.length === 0) return null;

        return (
          <section key={cat} id={`section-${cat}`} className="mb-20 scroll-mt-32">
            <div className="flex items-center gap-6 mb-12">
              <h2 className="text-2xl font-black text-slate-900 tracking-tight">{cat}</h2>
              <div className="h-px bg-slate-100 flex-1" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10">
              {categoryItems.map(item => (
                <div key={item.id} className="group cursor-pointer">
                <div className="mb-6 aspect-[4/5] rounded-[2.5rem] overflow-hidden shadow-sm hover:shadow-2xl transition-all duration-500 relative bg-white">
                  <img src={item.image} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                  
                  <div className="absolute bottom-6 left-6 right-6 flex items-center justify-between pointer-events-none">
                    <div className="bg-white/90 backdrop-blur-md px-4 py-2 rounded-2xl shadow-xl transform translate-y-4 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 transition-all">
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Freshly Prepared</p>
                    </div>
                  </div>

                  <div className="absolute inset-x-0 bottom-0 p-6 flex justify-end">
                    <button 
                      onClick={(e) => { e.stopPropagation(); addToCart(item); }}
                      className="w-14 h-14 bg-white text-slate-900 rounded-2xl flex items-center justify-center shadow-2xl hover:bg-primary hover:text-white transition-all transform active:scale-90"
                    >
                      <Plus size={24} />
                    </button>
                  </div>
                </div>
                <div className="flex justify-between items-start mb-2"><h3 className="text-xl font-bold text-slate-800 leading-tight">{item.name}</h3><span className="text-xl font-black text-primary">₹{item.price}</span></div>
                <p className="text-slate-400 text-sm line-clamp-2 font-medium">{item.description}</p>
              </div>
            ))}
          </div>
        </section>
      );
    })}
      
      {searchQuery && filteredMenu.length === 0 && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="py-40 text-center">
          <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-6 text-slate-200">
            <Search size={40} />
          </div>
          <h3 className="text-2xl font-black text-slate-800 mb-2">No flavors found.</h3>
          <p className="text-slate-400 font-medium">Try searching for something else or explore our menu.</p>
          <button 
            onClick={() => setSearchQuery('')}
            className="mt-8 text-primary font-black uppercase tracking-widest text-[10px] hover:underline"
          >
            Clear Search
          </button>
        </motion.div>
      )}

      {/* Floating Cart Summary Bar (Zomato Style) */}
      <AnimatePresence>
        {cartCount > 0 && (
          <motion.div 
            initial={{ y: 100, opacity: 0 }} 
            animate={{ y: 0, opacity: 1 }} 
            exit={{ y: 100, opacity: 0 }}
            className="fixed bottom-8 left-1/2 -translate-x-1/2 w-[90%] max-w-lg z-50 pointer-events-none"
          >
            <div className="bg-primary shadow-2xl shadow-primary/40 rounded-3xl p-4 flex items-center justify-between text-white border border-white/20 backdrop-blur-md pointer-events-auto">
              <div className="flex items-center gap-4 pl-4 border-l-4 border-white/30">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-white/70">{cartCount} Items Added</p>
                  <p className="text-lg font-black tracking-tight">₹{totalValue}</p>
                </div>
              </div>
              <button 
                onClick={() => setIsCartOpen(true)}
                className="bg-white text-primary px-8 py-3 rounded-2xl font-black uppercase tracking-widest text-xs flex items-center gap-2 hover:bg-slate-50 transition-all active:scale-95"
              >
                View Cart <ChevronRight size={16} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isCartOpen && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setIsCartOpen(false)} className="fixed inset-0 bg-black/60 backdrop-blur-md z-[60]" />
            <motion.div initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', damping: 25 }} className="fixed top-0 right-0 h-full w-full max-w-md bg-[#fafbfc] z-[70] shadow-2xl p-8 flex flex-col">
              <div className="flex justify-between items-center mb-10"><h2 className="text-4xl font-black tracking-tighter text-slate-900 underline decoration-primary decoration-4">Your Bag</h2><button onClick={() => setIsCartOpen(false)} className="w-12 h-12 flex items-center justify-center text-slate-300 hover:text-slate-900 border border-slate-100 rounded-2xl transition-all"><X size={24} /></button></div>
              <div className="flex-1 overflow-y-auto space-y-8 pr-2 custom-scrollbar">
                {cart.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full text-slate-300">
                    <ShoppingBag size={80} className="mb-4 opacity-10" />
                    <p className="font-bold">Your bag is empty. <br />Add some heritage.</p>
                  </div>
                ) : cart.map(item => (
                  <div key={item.id} className="flex gap-6 items-center bg-white p-4 rounded-3xl border border-slate-100 shadow-sm">
                    <img src={item.image} className="w-20 h-20 rounded-2xl object-cover shrink-0" />
                    <div className="flex-1 min-w-0"><p className="font-bold text-slate-800 truncate">{item.name}</p><p className="text-primary font-black text-sm">₹{item.price}</p></div>
                    <div className="flex items-center gap-3 bg-slate-50 p-1 rounded-2xl border border-slate-100">
                      <button onClick={() => removeFromCart(item.id)} className="w-8 h-8 flex items-center justify-center hover:text-primary"><Minus size={14} /></button>
                      <span className="font-black text-slate-900 w-4 text-center">{item.quantity}</span>
                      <button onClick={() => addToCart(item)} className="w-8 h-8 flex items-center justify-center hover:text-primary"><Plus size={14} /></button>
                    </div>
                  </div>
                ))}
              </div>
              {cart.length > 0 && (
                <div className="pt-8 border-t border-slate-200 mt-auto bg-white p-6 -mx-8 rounded-t-[3rem] shadow-[0_-20px_50px_rgba(0,0,0,0.05)]">
                  <div className="flex justify-between items-end mb-8"><div><p className="text-[10px] font-black uppercase text-slate-300 mb-1 tracking-widest">Grand Total</p><p className="text-4xl font-black text-slate-900 tracking-tighter">₹{totalValue}</p></div></div>
                  <button onClick={() => { if (!user) signIn(); else setShowAuthModal(true); }} className="w-full bg-slate-900 text-white rounded-[2rem] py-6 font-black uppercase tracking-widest text-xs flex items-center justify-center gap-3 shadow-2xl hover:bg-black transition-all active:scale-95">Proceed to Checkout <ChevronRight size={18} /></button>
                </div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showAuthModal && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/70 backdrop-blur-xl">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 30 }} 
              animate={{ opacity: 1, scale: 1, y: 0 }} 
              className="bg-white w-full max-w-md rounded-[2.5rem] shadow-2xl relative border border-slate-100 max-h-[90vh] flex flex-col overflow-hidden"
            >
              <button 
                onClick={() => setShowAuthModal(false)} 
                className="absolute top-6 right-6 text-slate-300 hover:text-slate-900 z-10 p-2"
              >
                <X size={20} />
              </button>
              
              <div className="overflow-y-auto p-8 md:p-10 custom-scrollbar">
                <div className="w-12 h-12 bg-primary/10 rounded-2xl flex items-center justify-center text-primary mb-4"><MapPin size={24} /></div>
                <h2 className="text-2xl font-black text-slate-900 mb-1 tracking-tight">Delivery Info</h2>
                <p className="text-slate-400 font-medium mb-6 uppercase text-[9px] tracking-widest">Final Step to Your Meal</p>

                <form onSubmit={handlePlaceOrder} className="space-y-4">
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase tracking-widest text-slate-300 ml-2">Your Name</label>
                      <input required placeholder="Full Name" value={authData.name} onChange={e => setAuthData({...authData, name: e.target.value})} className="w-full bg-slate-50 p-4 rounded-xl font-bold border-2 border-transparent focus:border-primary transition-all text-sm" />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase tracking-widest text-slate-300 ml-2">Phone</label>
                      <input required type="tel" placeholder="+91 XXXXX XXXXX" value={authData.phone} onChange={e => setAuthData({...authData, phone: e.target.value})} className="w-full bg-slate-50 p-4 rounded-xl font-bold border-2 border-transparent focus:border-primary transition-all text-sm" />
                    </div>

                    <div className="space-y-1 p-4 bg-slate-50 rounded-[2rem] border border-slate-100">
                      <div className="flex items-center gap-2 mb-2">
                        <MapPin size={12} className="text-slate-400" />
                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-900">Physical Address</label>
                      </div>
                      <textarea required placeholder="House No, Street Name..." value={authData.address} onChange={e => setAuthData({...authData, address: e.target.value})} className="w-full bg-white p-4 rounded-xl font-bold border-2 border-slate-100 focus:border-primary transition-all resize-none min-h-[80px] shadow-sm text-sm" />
                    </div>

                    <div className="p-4 bg-blue-50/50 rounded-[2rem] border border-blue-100 border-dashed">
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <Navigation size={12} className={authData.gpsLocation ? "text-blue-600 fill-blue-600" : "text-blue-300"} />
                          <label className="text-[10px] font-black uppercase tracking-widest text-blue-900">GPS Precise Pin</label>
                        </div>
                      </div>
                      <motion.button 
                        whileTap={{ scale: 0.98 }}
                        type="button" 
                        onClick={fetchLocation}
                        disabled={isLocating}
                        className={cn("w-full flex items-center justify-center gap-2 p-4 rounded-xl font-black uppercase tracking-widest text-[9px] transition-all shadow-md", 
                          authData.gpsLocation ? "bg-blue-600 text-white shadow-blue-100" : "bg-white text-blue-600 border border-blue-100"
                        )}
                      >
                        {isLocating ? <RefreshCw size={12} className="animate-spin" /> : <Navigation size={12} />} 
                        {isLocating ? 'Locating...' : authData.gpsLocation ? 'GPS Location Locked' : 'Pin My Exact Location'}
                      </motion.button>
                    </div>
                  </div>
                  <motion.button 
                    whileTap={{ scale: 0.98 }} 
                    type="submit" 
                    className="w-full bg-slate-900 text-white py-5 rounded-[1.5rem] font-black uppercase tracking-widest text-xs shadow-2xl mt-2 flex items-center justify-center gap-2 hover:bg-black transition-all"
                  >
                    Place My Order <ChevronRight size={16} />
                  </motion.button>
                </form>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
    </>
  );
}

// --- MAIN CONTENT ---

function AppContent() {
  const [showIntro, setShowIntro] = useState(true);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const [secretLogin, setSecretLogin] = useState<'staff' | 'admin' | null>(null);
  const [overrideRole, setOverrideRole] = useState<'staff' | 'admin' | null>(null);
  const [overrideName, setOverrideName] = useState<string>('');
  const [historyTrigger, setHistoryTrigger] = useState(false);
  const { profile, loading } = useAuth();

  // Reset local override when global auth state changes
  useEffect(() => {
    if (!profile) {
      setOverrideRole(null);
      setOverrideName('');
    }
  }, [profile]);

  if (showIntro) return <Intro onComplete={() => setShowIntro(false)} />;
  if (loading) return <div className="h-screen w-screen flex items-center justify-center bg-[#fafbfc]"><div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin" /></div>;

  const activeRole = overrideRole;

  const renderContent = () => {
    if (activeRole === 'admin') return <AdminDashboard onLogout={() => setOverrideRole(null)} />;
    if (activeRole === 'staff') return <StaffDashboard onLogout={() => setOverrideRole(null)} />;
    return <CustomerView isCartOpen={isCartOpen} setIsCartOpen={setIsCartOpen} onCartUpdate={setCartCount} showHistoryOverride={historyTrigger} onResetHistoryOverride={() => setHistoryTrigger(false)} />;
  };

  return (
    <div className="min-h-screen bg-[#fafbfc] text-slate-900 font-sans selection:bg-primary/20 relative isolate">
      {/* Subtle Grain Texture */}
      <div className="fixed inset-0 pointer-events-none opacity-[0.03] z-[100] mix-blend-overlay bg-[url('https://grainy-gradients.vercel.app/noise.svg')]" />
      
      <Navbar 
        onCartClick={() => setIsCartOpen(true)} 
        onStaffLogin={() => setSecretLogin('staff')} 
        onAdminLogin={() => setSecretLogin('admin')} 
        onHistoryClick={() => setHistoryTrigger(true)}
        onLogout={() => { setOverrideRole(null); setOverrideName(''); }}
        cartCount={cartCount} 
        activeRole={activeRole}
        activeName={overrideName}
      />
      <main>
        <AnimatePresence mode="wait">
          <motion.div key={activeRole || 'customer'} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.5 }}>
            {renderContent()}
          </motion.div>
        </AnimatePresence>
      </main>
      <SecretLogin 
        isOpen={!!secretLogin} 
        onClose={() => setSecretLogin(null)} 
        type={secretLogin || 'staff'} 
        onSuccess={(role: any, name: string) => {
          setOverrideRole(role);
          setOverrideName(name);
        }} 
      />
      <footer className="py-12 border-t border-slate-100 bg-white text-center">
        <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row justify-between items-center gap-8">
          <div className="flex items-center gap-3"><div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center text-white font-bold">A</div><span className="font-bold text-xl tracking-tight">AMMA<span className="text-primary font-medium">FOODS</span></span></div>
          <p className="text-[10px] text-slate-400 uppercase tracking-widest font-bold">© 2026 Amma Foods. Traditional Flavors.</p>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
