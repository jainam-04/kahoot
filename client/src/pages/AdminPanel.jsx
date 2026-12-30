import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Users as FiUsers,
  Layers as FiLayers,
  PlayCircle as FiPlayCircle,
  Award as FiAward,
  DollarSign as FiDollarSign,
  HelpCircle as FiHelpCircle,
  TrendingUp as FiTrendingUp,
  Search as FiSearch,
  RefreshCw as FiRefreshCw,
  Plus as FiPlus,
  Edit2 as FiEdit2,
  Trash2 as FiTrash2,
  Check as FiCheck,
  X as FiX,
  Activity as FiActivity,
  Shield as FiShield,
  Calendar as FiCalendar,
  BookOpen as FiBookOpen,
  Grid as FiGrid,
  List as FiList,
  Clock as FiClock,
  Sun,
  Moon,
  ArrowLeft,
  Crown,
  CreditCard,
  Building2
} from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useTheme } from '../context/ThemeContext';
import { useScrollLock } from '../utils/scrollLock';

const API_BASE = '/api/admin';

const authFetch = (url, options = {}) => {
  const token = localStorage.getItem('token');
  const headers = {
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    ...(options.headers || {})
  };
  return fetch(url, { ...options, headers });
};

export default function AdminPanel() {
  const { themeMode, toggleThemeMode } = useTheme();
  const isLight = themeMode === 'light';

  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);

  // Data states directly from Mongo
  const [overviewStats, setOverviewStats] = useState(null);
  const [hostsData, setHostsData] = useState({ data: [], total: 0, page: 1, pages: 1 });
  const [quizzesData, setQuizzesData] = useState({ data: [], total: 0, page: 1, pages: 1 });
  const [sessionsData, setSessionsData] = useState({ data: [], total: 0, page: 1, pages: 1 });
  const [resultsData, setResultsData] = useState({ data: [], total: 0, page: 1, pages: 1 });
  const [paymentsData, setPaymentsData] = useState({ data: [], total: 0, page: 1, pages: 1, gatewayEnvironment: 'SANDBOX' });
  const [companyAccounts, setCompanyAccounts] = useState([]);
  const [companyLoading, setCompanyLoading] = useState(false);
  const [companySubmitting, setCompanySubmitting] = useState(false);
  const [companyMode, setCompanyMode] = useState('existing'); // 'existing' | 'create'
  const [companyForm, setCompanyForm] = useState({
    email: '',
    name: '',
    password: '',
    planTier: 'enterprise',
    companyNote: ''
  });
  const [plans, setPlans] = useState([]);
  const [faqs, setFaqs] = useState([]);

  // Filters & Search
  const [hostSearch, setHostSearch] = useState('');
  const [quizSearch, setQuizSearch] = useState('');
  const [sessionStatus, setSessionStatus] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('');
  const [paymentSearch, setPaymentSearch] = useState('');
  const [hostsPage, setHostsPage] = useState(1);
  const [quizzesPage, setQuizzesPage] = useState(1);
  const [sessionsPage, setSessionsPage] = useState(1);
  const [resultsPage, setResultsPage] = useState(1);
  const [paymentsPage, setPaymentsPage] = useState(1);

  // Modal states
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [planForm, setPlanForm] = useState({
    name: '', slug: 'pro', price: 0, monthlyPrice: 499, yearlyPrice: 4790, billingCycle: 'monthly',
    description: '', features: '', buttonText: 'Get Started',
    maxQuizzes: '', maxPlayersPerGame: '',
    aiGenerationEnabled: true, advancedExportsEnabled: true, customBrandingEnabled: true
  });

  const [subModalUser, setSubModalUser] = useState(null);
  const [subForm, setSubForm] = useState({ action: 'GRANT', planTier: 'pro', billingCycle: 'monthly', durationDays: '', reason: '' });
  const [subAuditLogs, setSubAuditLogs] = useState([]);
  const [subSaving, setSubSaving] = useState(false);

  const [faqModalOpen, setFaqModalOpen] = useState(false);
  const [editingFaq, setEditingFaq] = useState(null);
  const [faqForm, setFaqForm] = useState({
    question: '', answer: '', category: 'General'
  });

  // Lock background scroll when any admin modal is open
  useScrollLock(Boolean(planModalOpen || faqModalOpen || subModalUser));

  // Fetch Overview Stats
  const fetchOverview = async () => {
    setLoading(true);
    try {
      const res = await authFetch(`${API_BASE}/stats`);
      const json = await res.json();
      if (json.success) {
        setOverviewStats(json.data);
      } else {
        toast.error('Failed to load overview stats');
      }
    } catch (err) {
      console.error(err);
      toast.error('Network error connecting to MongoDB backend');
    } finally {
      setLoading(false);
    }
  };

  // Fetch Hosts
  const fetchHosts = async (page = 1, search = '') => {
    try {
      const res = await authFetch(`${API_BASE}/hosts?page=${page}&limit=15&search=${encodeURIComponent(search)}`);
      const json = await res.json();
      if (json.success) {
        setHostsData(json);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Fetch Quizzes
  const fetchQuizzes = async (page = 1, search = '') => {
    try {
      const res = await authFetch(`${API_BASE}/quizzes?page=${page}&limit=15&search=${encodeURIComponent(search)}`);
      const json = await res.json();
      if (json.success) {
        setQuizzesData(json);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Fetch Sessions
  const fetchSessions = async (page = 1, status = '') => {
    try {
      const res = await authFetch(`${API_BASE}/sessions?page=${page}&limit=15&status=${encodeURIComponent(status)}`);
      const json = await res.json();
      if (json.success) {
        setSessionsData(json);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Fetch Results
  const fetchResults = async (page = 1) => {
    try {
      const res = await authFetch(`${API_BASE}/results?page=${page}&limit=15`);
      const json = await res.json();
      if (json.success) {
        setResultsData(json);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Fetch Plans
  const fetchPlans = async () => {
    try {
      const res = await authFetch(`${API_BASE}/plans`);
      const json = await res.json();
      if (json.success) {
        setPlans(json.data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Fetch FAQs
  const fetchFaqs = async () => {
    try {
      const res = await authFetch(`${API_BASE}/faqs`);
      const json = await res.json();
      if (json.success) {
        setFaqs(json.data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchPayments = async (page = 1, status = '', search = '') => {
    try {
      const res = await authFetch(
        `${API_BASE}/payments?page=${page}&limit=15&status=${encodeURIComponent(status)}&search=${encodeURIComponent(search)}`
      );
      const json = await res.json();
      if (json.success) {
        setPaymentsData(json);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchCompanyAccounts = async () => {
    setCompanyLoading(true);
    try {
      const res = await authFetch(`${API_BASE}/company-accounts`);
      const json = await res.json();
      if (json.success) {
        setCompanyAccounts(json.data || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setCompanyLoading(false);
    }
  };

  const handleAddCompanyAccount = async (e) => {
    e.preventDefault();
    setCompanySubmitting(true);
    try {
      const payload = companyMode === 'existing'
        ? {
            email: companyForm.email,
            planTier: companyForm.planTier,
            companyNote: companyForm.companyNote
          }
        : {
            email: companyForm.email,
            name: companyForm.name,
            password: companyForm.password,
            planTier: companyForm.planTier,
            companyNote: companyForm.companyNote
          };

      const res = await authFetch(`${API_BASE}/company-accounts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || 'Company unlimited account saved!');
        setCompanyForm({ email: '', name: '', password: '', planTier: 'enterprise', companyNote: '' });
        fetchCompanyAccounts();
        if (activeTab === 'hosts') fetchHosts(hostsPage, hostSearch);
      } else {
        if (json.code === 'COMPANY_USER_DETAILS_REQUIRED') {
          setCompanyMode('create');
        }
        toast.error(json.message || 'Could not grant company unlimited access');
      }
    } catch {
      toast.error('Network error saving company account');
    } finally {
      setCompanySubmitting(false);
    }
  };

  const handleRevokeCompanyAccount = async (acc) => {
    if (!window.confirm(`Revoke unlimited company access from ${acc.email}? Their quizzes and reports will stay intact.`)) {
      return;
    }
    try {
      const res = await authFetch(`${API_BASE}/company-accounts/${acc._id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Revoked from SuperAdmin Company Unlimited section' })
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || 'Company unlimited access revoked');
        fetchCompanyAccounts();
      } else {
        toast.error(json.message || 'Failed to revoke access');
      }
    } catch {
      toast.error('Network error revoking access');
    }
  };

  const openManageSubscription = async (host) => {
    setSubModalUser(host);
    setSubForm({
      action: host.planTier === 'free' ? 'GRANT' : 'EXTEND',
      planTier: host.planTier === 'enterprise' ? 'enterprise' : 'pro',
      billingCycle: host.billingCycle || 'monthly',
      durationDays: '',
      reason: ''
    });
    setSubAuditLogs([]);
    try {
      const res = await authFetch(`${API_BASE}/subscriptions/${host._id}/audit`);
      const json = await res.json();
      if (json.success) setSubAuditLogs(json.data || []);
    } catch {
      // ignore
    }
  };

  const handleSaveSubscription = async (e) => {
    e.preventDefault();
    if (!subModalUser) return;
    setSubSaving(true);
    try {
      const res = await authFetch(`${API_BASE}/subscriptions/${subModalUser._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...subForm,
          durationDays: subForm.durationDays ? Number(subForm.durationDays) : null
        })
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || 'Subscription updated');
        setSubModalUser(null);
        fetchHosts(hostsPage, hostSearch);
      } else {
        toast.error(json.message || 'Failed to update subscription');
      }
    } catch {
      toast.error('Network error updating subscription');
    } finally {
      setSubSaving(false);
    }
  };

  const handleReconcilePayment = async (orderId) => {
    try {
      const res = await authFetch(`${API_BASE}/payments/${encodeURIComponent(orderId)}/reconcile`, {
        method: 'POST'
      });
      const json = await res.json();
      if (json.success) {
        toast.success(`Reconciled ${orderId}: ${json.payment?.status}`);
        fetchPayments(paymentsPage, paymentStatusFilter, paymentSearch);
      } else {
        toast.error(json.message || 'Reconciliation failed');
      }
    } catch {
      toast.error('Network error reconciling payment');
    }
  };

  useEffect(() => {
    fetchOverview();
    fetchCompanyAccounts();
  }, []);

  useEffect(() => {
    if (activeTab === 'hosts') fetchHosts(hostsPage, hostSearch);
    if (activeTab === 'company') fetchCompanyAccounts();
    if (activeTab === 'quizzes') fetchQuizzes(quizzesPage, quizSearch);
    if (activeTab === 'sessions') fetchSessions(sessionsPage, sessionStatus);
    if (activeTab === 'results') fetchResults(resultsPage);
    if (activeTab === 'payments') fetchPayments(paymentsPage, paymentStatusFilter, paymentSearch);
    if (activeTab === 'plans') fetchPlans();
    if (activeTab === 'faqs') fetchFaqs();
  }, [activeTab, hostsPage, hostSearch, quizzesPage, quizSearch, sessionsPage, sessionStatus, resultsPage, paymentsPage, paymentStatusFilter, paymentSearch]);

  // Plan Form Actions
  const handleSavePlan = async (e) => {
    e.preventDefault();
    try {
      const monthly = planForm.monthlyPrice === '' || planForm.monthlyPrice === null ? null : Number(planForm.monthlyPrice);
      const yearly = planForm.yearlyPrice === '' || planForm.yearlyPrice === null ? null : Number(planForm.yearlyPrice);
      const payload = {
        name: planForm.name,
        slug: planForm.slug || undefined,
        price: monthly ?? Number(planForm.price || 0),
        monthlyPrice: monthly,
        yearlyPrice: yearly,
        billingCycle: planForm.billingCycle || 'monthly',
        description: planForm.description,
        buttonText: planForm.buttonText || 'Get Started',
        limits: {
          maxQuizzes: planForm.maxQuizzes === '' || planForm.maxQuizzes === null ? null : Number(planForm.maxQuizzes),
          maxPlayersPerGame: planForm.maxPlayersPerGame === '' || planForm.maxPlayersPerGame === null ? null : Number(planForm.maxPlayersPerGame),
          aiGenerationEnabled: Boolean(planForm.aiGenerationEnabled),
          advancedExportsEnabled: Boolean(planForm.advancedExportsEnabled),
          customBrandingEnabled: Boolean(planForm.customBrandingEnabled),
          questionBankEnabled: Boolean(planForm.advancedExportsEnabled),
        },
        features: typeof planForm.features === 'string'
          ? planForm.features.split('\n').filter(f => f.trim() !== '')
          : planForm.features
      };

      const url = editingPlan ? `${API_BASE}/plans/${editingPlan._id}` : `${API_BASE}/plans`;
      const method = editingPlan ? 'PUT' : 'POST';

      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json();
      if (json.success) {
        toast.success(editingPlan ? 'Plan updated!' : 'Plan created successfully!');
        setPlanModalOpen(false);
        fetchPlans();
      } else {
        toast.error(json.message || 'Error saving plan');
      }
    } catch (err) {
      toast.error('Network error saving plan');
    }
  };

  const handleDeletePlan = async (id) => {
    if (!window.confirm('Are you sure you want to delete this plan?')) return;
    try {
      const res = await authFetch(`${API_BASE}/plans/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        toast.success('Plan deleted');
        fetchPlans();
      }
    } catch (err) {
      toast.error('Failed to delete plan');
    }
  };

  // FAQ Form Actions
  const handleSaveFaq = async (e) => {
    e.preventDefault();
    try {
      const url = editingFaq ? `${API_BASE}/faqs/${editingFaq._id}` : `${API_BASE}/faqs`;
      const method = editingFaq ? 'PUT' : 'POST';

      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(faqForm)
      });
      const json = await res.json();
      if (json.success) {
        toast.success(editingFaq ? 'FAQ updated!' : 'FAQ created!');
        setFaqModalOpen(false);
        fetchFaqs();
      } else {
        toast.error(json.message || 'Error saving FAQ');
      }
    } catch (err) {
      toast.error('Network error saving FAQ');
    }
  };

  const handleDeleteFaq = async (id) => {
    if (!window.confirm('Delete this FAQ?')) return;
    try {
      const res = await authFetch(`${API_BASE}/faqs/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        toast.success('FAQ deleted');
        fetchFaqs();
      }
    } catch (err) {
      toast.error('Failed to delete FAQ');
    }
  };

  const navItems = [
    { id: 'overview', label: 'Overview', icon: FiGrid },
    { id: 'company', label: 'Company Unlimited', icon: Building2, badge: companyAccounts.length || undefined },
    { id: 'hosts', label: 'Hosts & Users', icon: FiUsers, badge: overviewStats?.totalUsers },
    { id: 'quizzes', label: 'Quizzes', icon: FiLayers, badge: overviewStats?.totalQuizzes },
    { id: 'sessions', label: 'Game Sessions', icon: FiPlayCircle, badge: overviewStats?.totalSessions },
    { id: 'results', label: 'Results & History', icon: FiAward, badge: overviewStats?.totalResults },
    { id: 'payments', label: 'Payments & Cashfree', icon: CreditCard, badge: paymentsData?.total || undefined },
    { id: 'plans', label: 'Subscription Plans', icon: FiDollarSign, badge: plans.length },
    { id: 'faqs', label: 'FAQ Management', icon: FiHelpCircle, badge: faqs.length },
  ];

  return (
    <div className={`min-h-screen transition-colors duration-300 font-sans flex flex-col ${isLight ? 'bg-slate-50 text-slate-900' : 'bg-slate-950 text-slate-100'
      }`}>
      {/* Super Admin Top Header */}
      <header className={`px-6 py-4 border-b flex items-center justify-between sticky top-0 z-30 shadow-md backdrop-blur-xl transition-colors duration-300 ${isLight ? 'bg-white/90 border-slate-200 text-slate-900' : 'bg-slate-900/90 border-slate-800 text-slate-100'
        }`}>
        <div className="flex items-center gap-4">
          <Link
            to="/dashboard"
            className={`p-2 rounded-xl border transition-all ${isLight ? 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200' : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
              }`}
            title="Return to Main Dashboard"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>

          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-violet-600 to-indigo-500 flex items-center justify-center text-white shadow-md shadow-violet-500/20">
              <FiShield className="w-6 h-6" />
            </div>
            <div>
              <h1 className={`text-xl font-bold ${isLight ? 'text-slate-900' : 'bg-clip-text text-transparent bg-gradient-to-r from-white via-slate-200 to-violet-300'
                }`}>
                Gubbi Super Admin
              </h1>
              <p className={`text-xs flex items-center gap-1.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                Connected to MongoDB Atlas: <code className={`px-1.5 py-0.5 rounded ${isLight ? 'bg-violet-100 text-violet-800 font-semibold' : 'bg-slate-800 text-violet-400'
                  }`}>quizdb</code>
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Light / Dark Mode Toggle Button */}
          <button
            onClick={toggleThemeMode}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border font-medium text-xs transition-all active:scale-95 ${isLight
                ? 'bg-violet-50 border-violet-200 text-violet-700 hover:bg-violet-100 shadow-sm'
                : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
              }`}
            title={`Switch to ${isLight ? 'Dark' : 'Light'} Mode`}
          >
            {isLight ? (
              <>
                <Moon className="w-4 h-4 text-violet-600" />
                <span>Dark Mode</span>
              </>
            ) : (
              <>
                <Sun className="w-4 h-4 text-amber-400" />
                <span>Light Mode</span>
              </>
            )}
          </button>

          {/* Refresh Stats Button */}
          <button
            onClick={() => { fetchOverview(); toast.success('Refreshed real database stats!'); }}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition border ${isLight
                ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700/60'
              }`}
          >
            <FiRefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Stats
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col md:flex-row max-w-7xl w-full mx-auto p-4 md:p-6 gap-6">
        {/* Sidebar Navigation */}
        <aside className={`w-full md:w-64 border rounded-2xl p-3 flex flex-row md:flex-col gap-1.5 overflow-x-auto shrink-0 self-start shadow-sm transition-colors duration-300 ${isLight ? 'bg-white border-slate-200' : 'bg-slate-900/90 border-slate-800'
          }`}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center justify-between px-3.5 py-3 rounded-xl text-sm font-medium transition duration-200 whitespace-nowrap ${isActive
                    ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-lg shadow-violet-600/25 font-semibold'
                    : isLight
                      ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                  }`}
              >
                <div className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 ${isActive ? 'text-white' : isLight ? 'text-slate-500' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </div>
                {item.badge !== undefined && item.badge !== null && (
                  <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${isActive
                      ? 'bg-white/20 text-white'
                      : isLight
                        ? 'bg-slate-100 text-slate-600 border border-slate-200'
                        : 'bg-slate-800 text-slate-400'
                    }`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </aside>

        {/* Main Content Area */}
        <main className={`flex-1 min-w-0 border rounded-2xl p-6 shadow-xl transition-colors duration-300 ${isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-slate-900/60 border-slate-800 text-slate-100'
          }`}>
          {loading && !overviewStats ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <FiRefreshCw className="w-8 h-8 animate-spin text-violet-500" />
              <p className={`text-sm font-medium ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                Reading real database values from MongoDB Atlas...
              </p>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              {/* TAB 1: OVERVIEW */}
              {activeTab === 'overview' && overviewStats && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-6">
                  <div>
                    <h2 className={`text-2xl font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>System Overview</h2>
                    <p className={`text-sm ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      Live database metrics from MongoDB cluster0.lu9xsuj.mongodb.net (<code className="text-violet-500 font-semibold">quizdb</code>)
                    </p>
                  </div>

                  {/* Top Stats Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <StatCard isLight={isLight} title="Registered Hosts" value={overviewStats.totalUsers} subtitle="Users with accounts" icon={FiUsers} color="from-violet-500 to-purple-600" />
                    <StatCard isLight={isLight} title="Created Quizzes" value={overviewStats.totalQuizzes} subtitle="Across all categories" icon={FiLayers} color="from-blue-500 to-indigo-600" />
                    <StatCard isLight={isLight} title="Hosted Game Sessions" value={overviewStats.totalSessions} subtitle="Live & completed lobbies" icon={FiPlayCircle} color="from-emerald-500 to-teal-600" />
                    <StatCard isLight={isLight} title="Game Participants" value={overviewStats.totalParticipants} subtitle="Across 132 result records" icon={FiAward} color="from-amber-500 to-orange-600" />
                  </div>

                  {/* Secondary Insights Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                    {/* Category Breakdown */}
                    <div className={`border rounded-xl p-5 space-y-4 ${isLight ? 'bg-slate-50/70 border-slate-200' : 'bg-slate-900 border-slate-800'
                      }`}>
                      <h3 className={`text-base font-semibold flex items-center gap-2 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                        <FiBookOpen className="text-violet-500" /> Quiz Category Breakdown
                      </h3>
                      <div className="space-y-3">
                        {overviewStats.categoryStats.map((cat) => {
                          const percentage = Math.round((cat.count / overviewStats.totalQuizzes) * 100) || 0;
                          return (
                            <div key={cat._id} className="space-y-1">
                              <div className="flex justify-between text-xs font-medium">
                                <span className={`capitalize ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>{cat._id || 'general'}</span>
                                <span className={isLight ? 'text-slate-500' : 'text-slate-400'}>{cat.count} quizzes ({percentage}%)</span>
                              </div>
                              <div className={`w-full h-2 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-slate-800'}`}>
                                <div className="bg-violet-500 h-full rounded-full transition-all duration-500" style={{ width: `${percentage}%` }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Game Sessions Status */}
                    <div className={`border rounded-xl p-5 space-y-4 ${isLight ? 'bg-slate-50/70 border-slate-200' : 'bg-slate-900 border-slate-800'
                      }`}>
                      <h3 className={`text-base font-semibold flex items-center gap-2 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                        <FiActivity className="text-emerald-500" /> Game Session Status Distribution
                      </h3>
                      <div className="grid grid-cols-3 gap-3 pt-2">
                        {overviewStats.sessionStatusStats.map((st) => (
                          <div key={st._id} className={`border rounded-lg p-3 text-center ${isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-850 border-slate-800'
                            }`}>
                            <span className={`inline-block w-2.5 h-2.5 rounded-full mb-2 ${st._id === 'finished' ? 'bg-emerald-500' : st._id === 'active' ? 'bg-amber-500 animate-pulse' : 'bg-blue-500'
                              }`} />
                            <p className={`text-xl font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{st.count}</p>
                            <p className={`text-xs capitalize ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>{st._id}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Recent Activity Tables */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
                    {/* Recent Hosts */}
                    <div className={`border rounded-xl p-5 space-y-4 ${isLight ? 'bg-slate-50/70 border-slate-200' : 'bg-slate-900 border-slate-800'
                      }`}>
                      <h3 className={`text-base font-semibold flex items-center justify-between ${isLight ? 'text-slate-900' : 'text-white'}`}>
                        <span>Recent Registered Hosts</span>
                        <button onClick={() => setActiveTab('hosts')} className="text-xs text-violet-600 dark:text-violet-400 hover:underline">
                          View All ({overviewStats.totalUsers})
                        </button>
                      </h3>
                      <div className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
                        {overviewStats.recentHosts.map((h) => (
                          <div key={h._id} className="py-2.5 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className={`text-sm font-medium truncate ${isLight ? 'text-slate-800' : 'text-slate-200'}`} title={h.name}>{h.name}</p>
                              <p className={`text-xs truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`} title={h.email}>{h.email}</p>
                            </div>
                            <span className={`text-xs font-mono shrink-0 ${isLight ? 'text-slate-400' : 'text-slate-500'}`}>
                              {new Date(h.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Recent Sessions */}
                    <div className={`border rounded-xl p-5 space-y-4 ${isLight ? 'bg-slate-50/70 border-slate-200' : 'bg-slate-900 border-slate-800'
                      }`}>
                      <h3 className={`text-base font-semibold flex items-center justify-between ${isLight ? 'text-slate-900' : 'text-white'}`}>
                        <span>Recent Game Lobbies</span>
                        <button onClick={() => setActiveTab('sessions')} className="text-xs text-violet-600 dark:text-violet-400 hover:underline">
                          View All ({overviewStats.totalSessions})
                        </button>
                      </h3>
                      <div className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
                        {overviewStats.recentSessions.map((s) => (
                          <div key={s._id} className="py-2.5 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className={`font-mono text-xs font-bold px-1.5 py-0.5 rounded border shrink-0 ${isLight ? 'bg-violet-100 text-violet-700 border-violet-200' : 'bg-violet-950/60 text-violet-400 border-violet-800/40'
                                  }`}>PIN: {s.pin}</span>
                                <span className={`text-sm font-medium truncate ${isLight ? 'text-slate-800' : 'text-slate-200'}`} title={s.quizId?.title || 'Quiz'}>{s.quizId?.title || 'Quiz'}</span>
                              </div>
                              <p className={`text-xs mt-0.5 truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Host: {s.hostId?.name || 'Unknown'}</p>
                            </div>
                            <span className={`text-xs px-2 py-0.5 rounded-full capitalize font-medium shrink-0 ${s.status === 'finished'
                                ? isLight ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-emerald-950/80 text-emerald-300 border border-emerald-800/40'
                                : isLight ? 'bg-amber-100 text-amber-800 border border-amber-200' : 'bg-amber-950/80 text-amber-300 border border-amber-800/40'
                              }`}>
                              {s.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}

              {/* TAB 2: HOSTS & USERS */}
              {activeTab === 'hosts' && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className={`text-2xl font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Registered Hosts & Users</h2>
                      <p className={`text-sm ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        Total {hostsData.total} hosts registered in MongoDB <code className="text-violet-500 font-semibold">users</code> collection
                      </p>
                    </div>

                    <div className="relative w-full sm:w-72">
                      <FiSearch className={`absolute left-3 top-1/2 -translate-y-1/2 ${isLight ? 'text-slate-400' : 'text-slate-400'}`} />
                      <input
                        type="text"
                        placeholder="Search name or email..."
                        value={hostSearch}
                        onChange={(e) => { setHostSearch(e.target.value); setHostsPage(1); }}
                        className={`w-full border rounded-xl pl-9 pr-4 py-2 text-sm focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-100 border-slate-300 text-slate-900 placeholder-slate-400' : 'bg-slate-800 border-slate-700 text-white placeholder-slate-400'
                          }`}
                      />
                    </div>
                  </div>

                  <div className={`overflow-x-auto border rounded-xl ${isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900/80 border-slate-800'
                    }`}>
                    <table className="w-full text-left text-sm">
                      <thead className={`text-xs font-semibold uppercase border-b ${isLight ? 'bg-slate-100 text-slate-600 border-slate-200' : 'bg-slate-800/80 text-slate-400 border-slate-800'
                        }`}>
                        <tr>
                          <th className="px-4 py-3 whitespace-nowrap">Host Name</th>
                          <th className="px-4 py-3 whitespace-nowrap">Email Address</th>
                          <th className="px-4 py-3 whitespace-nowrap">Subscription</th>
                          <th className="px-4 py-3 whitespace-nowrap">Quizzes Created</th>
                          <th className="px-4 py-3 whitespace-nowrap">Sessions Hosted</th>
                          <th className="px-4 py-3 whitespace-nowrap">Registered Date</th>
                          <th className="px-4 py-3 whitespace-nowrap text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800/60'}`}>
                        {hostsData.data.map((user) => (
                          <tr key={user._id} className={`transition ${isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'}`}>
                            <td className={`px-4 py-3 font-medium ${isLight ? 'text-slate-900' : 'text-white'}`}>
                              <div className="flex items-center gap-2 max-w-[260px]">
                                <div className="w-7 h-7 rounded-full bg-violet-600/20 border border-violet-500/40 flex items-center justify-center text-xs text-violet-600 dark:text-violet-300 font-bold shrink-0">
                                  {user.name?.charAt(0).toUpperCase() || 'U'}
                                </div>
                                <span className="truncate" title={user.name}>{user.name}</span>
                              </div>
                            </td>
                            <td className={`px-4 py-3 font-mono text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                              <span className="truncate max-w-[220px] block" title={user.email}>{user.email}</span>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <div className="flex flex-col gap-0.5">
                                <span className={`inline-flex items-center gap-1 w-fit px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                                  user.planTier === 'pro' || user.planTier === 'enterprise'
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                }`}>
                                  {user.planTier || 'free'} · {user.subscriptionStatus || 'free'}
                                </span>
                                {user.isCompanyAccount && (
                                  <span className="text-[10px] font-bold text-violet-600 dark:text-violet-400">
                                    Company Unlimited · No Expiry
                                  </span>
                                )}
                                {user.subscriptionEndDate && user.planTier !== 'free' && (
                                  <span className="text-[10px] text-slate-400">
                                    Exp: {new Date(user.subscriptionEndDate).toLocaleDateString()}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className={`px-2 py-0.5 rounded text-xs font-semibold border ${isLight ? 'bg-violet-50 text-violet-700 border-violet-200' : 'bg-violet-950/60 text-violet-300 border-violet-800/40'
                                }`}>
                                {user.quizCount} quizzes
                              </span>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className={`px-2 py-0.5 rounded text-xs font-semibold border ${isLight ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-indigo-950/60 text-indigo-300 border-indigo-800/40'
                                }`}>
                                {user.sessionCount} sessions
                              </span>
                            </td>
                            <td className={`px-4 py-3 text-xs font-mono whitespace-nowrap ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                              {new Date(user.createdAt).toLocaleDateString()}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap text-right">
                              <button
                                type="button"
                                onClick={() => openManageSubscription(user)}
                                className="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Crown className="w-3 h-3" />
                                <span>Manage Plan</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                        {hostsData.data.length === 0 && (
                          <tr><td colSpan="7" className={`text-center py-8 ${isLight ? 'text-slate-500' : 'text-slate-500'}`}>No hosts found matching your search.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  <Pagination isLight={isLight} current={hostsPage} totalPages={hostsData.pages} onPageChange={setHostsPage} />
                </motion.div>
              )}

              {/* TAB: COMPANY UNLIMITED ACCOUNTS */}
              {activeTab === 'company' && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className={`text-2xl font-bold flex items-center gap-2.5 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                        <Building2 className="w-6 h-6 text-violet-500" />
                        <span>Company Unlimited Accounts</span>
                      </h2>
                      <p className={`text-sm mt-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        Internal Fourise accounts with permanent unlimited quiz creation &amp; full host privileges (no Cashfree checkout or expiry).
                      </p>
                    </div>
                  </div>

                  {/* Grant / Create Company Account Card */}
                  <div className={`border rounded-2xl p-5 space-y-4 ${isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900/80 border-slate-800'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                        Add / Promote Company Account
                      </h3>
                      <div className={`inline-flex rounded-xl p-1 border text-xs font-semibold ${isLight ? 'bg-slate-100 border-slate-200' : 'bg-slate-800 border-slate-700'}`}>
                        <button
                          type="button"
                          onClick={() => setCompanyMode('existing')}
                          className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                            companyMode === 'existing'
                              ? 'bg-violet-600 text-white shadow-sm'
                              : isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          Promote Existing User
                        </button>
                        <button
                          type="button"
                          onClick={() => setCompanyMode('create')}
                          className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                            companyMode === 'create'
                              ? 'bg-violet-600 text-white shadow-sm'
                              : isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          Create New Account
                        </button>
                      </div>
                    </div>

                    <form onSubmit={handleAddCompanyAccount} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                      <div>
                        <label className="block font-semibold mb-1">Account Email *</label>
                        <input
                          type="email"
                          required
                          value={companyForm.email}
                          onChange={(e) => setCompanyForm({ ...companyForm, email: e.target.value })}
                          placeholder="team@fouriseindia.com"
                          className={`w-full border rounded-xl px-3 py-2 focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-white'}`}
                        />
                      </div>

                      {companyMode === 'create' && (
                        <>
                          <div>
                            <label className="block font-semibold mb-1">Account Name *</label>
                            <input
                              type="text"
                              required
                              value={companyForm.name}
                              onChange={(e) => setCompanyForm({ ...companyForm, name: e.target.value })}
                              placeholder="Fourise Events Host"
                              className={`w-full border rounded-xl px-3 py-2 focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-white'}`}
                            />
                          </div>
                          <div>
                            <label className="block font-semibold mb-1">Initial Password * (min 6 chars)</label>
                            <input
                              type="password"
                              required
                              minLength={6}
                              value={companyForm.password}
                              onChange={(e) => setCompanyForm({ ...companyForm, password: e.target.value })}
                              placeholder="••••••••"
                              className={`w-full border rounded-xl px-3 py-2 focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-white'}`}
                            />
                          </div>
                        </>
                      )}

                      <div>
                        <label className="block font-semibold mb-1">Privilege Tier</label>
                        <select
                          value={companyForm.planTier}
                          onChange={(e) => setCompanyForm({ ...companyForm, planTier: e.target.value })}
                          className={`w-full border rounded-xl px-3 py-2 focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-white'}`}
                        >
                          <option value="enterprise">Enterprise (Unlimited Quizzes &amp; Players + API)</option>
                          <option value="pro">Pro (Unlimited Quizzes + Pro Features)</option>
                        </select>
                      </div>

                      <div className={companyMode === 'existing' ? 'sm:col-span-2 lg:col-span-1' : 'sm:col-span-2'}>
                        <label className="block font-semibold mb-1">Internal Team / Note</label>
                        <input
                          type="text"
                          value={companyForm.companyNote}
                          onChange={(e) => setCompanyForm({ ...companyForm, companyNote: e.target.value })}
                          placeholder="e.g. Fourise Placement Drive Team"
                          className={`w-full border rounded-xl px-3 py-2 focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-white'}`}
                        />
                      </div>

                      <div className="sm:col-span-2 lg:col-span-3 flex justify-end pt-1">
                        <button
                          type="submit"
                          disabled={companySubmitting}
                          className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:brightness-110 text-white font-semibold text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                        >
                          <FiPlus className="w-4 h-4" />
                          <span>
                            {companySubmitting
                              ? 'Saving...'
                              : companyMode === 'create'
                                ? 'Create Unlimited Company Account'
                                : 'Grant Unlimited Quizzes'}
                          </span>
                        </button>
                      </div>
                    </form>
                  </div>

                  {/* Active Company Unlimited Accounts Table */}
                  <div className={`overflow-x-auto border rounded-xl ${isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900/80 border-slate-800'}`}>
                    <table className="w-full text-left text-sm">
                      <thead className={`text-xs font-semibold uppercase border-b ${isLight ? 'bg-slate-100 text-slate-600 border-slate-200' : 'bg-slate-800/80 text-slate-400 border-slate-800'}`}>
                        <tr>
                          <th className="px-4 py-3 whitespace-nowrap">Account</th>
                          <th className="px-4 py-3 whitespace-nowrap">Team / Note</th>
                          <th className="px-4 py-3 whitespace-nowrap">Plan &amp; Quota</th>
                          <th className="px-4 py-3 whitespace-nowrap">Quizzes Created</th>
                          <th className="px-4 py-3 whitespace-nowrap">Sessions Hosted</th>
                          <th className="px-4 py-3 whitespace-nowrap">Expiry</th>
                          <th className="px-4 py-3 whitespace-nowrap text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800/60'}`}>
                        {companyAccounts.map((acc) => (
                          <tr key={acc._id} className={isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'}>
                            <td className="px-4 py-3">
                              <div className={`font-semibold ${isLight ? 'text-slate-900' : 'text-white'}`}>{acc.name}</div>
                              <div className="font-mono text-xs text-slate-400">{acc.email}</div>
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                              {acc.companyNote || 'Company Internal Account'}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300">
                                {acc.planTier || 'enterprise'} · Unlimited Quizzes
                              </span>
                            </td>
                            <td className="px-4 py-3 text-xs font-mono font-semibold text-violet-600 dark:text-violet-400">
                              {acc.quizCount} quizzes
                            </td>
                            <td className="px-4 py-3 text-xs font-mono text-slate-500 dark:text-slate-400">
                              {acc.sessionCount} sessions
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                                {acc.subscriptionEndDate ? new Date(acc.subscriptionEndDate).toLocaleDateString() : 'Never Expires'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleRevokeCompanyAccount(acc)}
                                className="px-2.5 py-1 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold cursor-pointer"
                              >
                                Revoke Unlimited
                              </button>
                            </td>
                          </tr>
                        ))}
                        {!companyLoading && companyAccounts.length === 0 && (
                          <tr>
                            <td colSpan="7" className="text-center py-8 text-sm text-slate-500">
                              No company unlimited accounts added yet. Use the form above to create or promote an internal account.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </motion.div>
              )}

              {/* TAB 3: QUIZZES */}
              {activeTab === 'quizzes' && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className={`text-2xl font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>All Quizzes</h2>
                      <p className={`text-sm ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        Total {quizzesData.total} quizzes stored in MongoDB <code className="text-violet-500 font-semibold">quizzes</code> collection
                      </p>
                    </div>

                    <div className="relative w-full sm:w-72">
                      <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search quiz title..."
                        value={quizSearch}
                        onChange={(e) => { setQuizSearch(e.target.value); setQuizzesPage(1); }}
                        className={`w-full border rounded-xl pl-9 pr-4 py-2 text-sm focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-100 border-slate-300 text-slate-900 placeholder-slate-400' : 'bg-slate-800 border-slate-700 text-white placeholder-slate-400'
                          }`}
                      />
                    </div>
                  </div>

                  <div className={`overflow-x-auto border rounded-xl ${isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900/80 border-slate-800'
                    }`}>
                    <table className="w-full text-left text-sm">
                      <thead className={`text-xs font-semibold uppercase border-b ${isLight ? 'bg-slate-100 text-slate-600 border-slate-200' : 'bg-slate-800/80 text-slate-400 border-slate-800'
                        }`}>
                        <tr>
                          <th className="px-4 py-3 whitespace-nowrap">Quiz Title</th>
                          <th className="px-4 py-3 whitespace-nowrap">Category</th>
                          <th className="px-4 py-3 whitespace-nowrap">Questions Count</th>
                          <th className="px-4 py-3 whitespace-nowrap">Created By (Host)</th>
                          <th className="px-4 py-3 whitespace-nowrap">Created Date</th>
                        </tr>
                      </thead>
                      <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800/60'}`}>
                        {quizzesData.data.map((quiz) => (
                          <tr key={quiz._id} className={`transition ${isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'}`}>
                            <td className={`px-4 py-3 font-medium ${isLight ? 'text-slate-900' : 'text-white'}`}>
                              <span className="truncate max-w-xs block" title={quiz.title}>{quiz.title}</span>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className={`capitalize text-xs border px-2 py-0.5 rounded ${isLight ? 'bg-slate-100 text-slate-700 border-slate-300' : 'bg-slate-800 text-slate-300 border-slate-700'
                                }`}>
                                {quiz.category || 'general'}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-mono text-xs whitespace-nowrap text-slate-700 dark:text-slate-300">
                              {quiz.questionsCount} questions
                            </td>
                            <td className="px-4 py-3">
                              <div className="text-xs min-w-0">
                                <p className={`font-medium truncate max-w-[180px] ${isLight ? 'text-slate-800' : 'text-slate-200'}`} title={quiz.createdBy?.name || 'Unknown'}>{quiz.createdBy?.name || 'Unknown'}</p>
                                <p className={`font-mono truncate max-w-[180px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`} title={quiz.createdBy?.email}>{quiz.createdBy?.email}</p>
                              </div>
                            </td>
                            <td className={`px-4 py-3 text-xs font-mono whitespace-nowrap ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                              {new Date(quiz.createdAt).toLocaleDateString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <Pagination isLight={isLight} current={quizzesPage} totalPages={quizzesData.pages} onPageChange={setQuizzesPage} />
                </motion.div>
              )}

              {/* TAB 4: GAME SESSIONS */}
              {activeTab === 'sessions' && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className={`text-2xl font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Game Sessions</h2>
                      <p className={`text-sm ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        Total {sessionsData.total} live & completed lobbies from MongoDB <code className="text-violet-500 font-semibold">gamesessions</code> collection
                      </p>
                    </div>

                    <select
                      value={sessionStatus}
                      onChange={(e) => { setSessionStatus(e.target.value); setSessionsPage(1); }}
                      className={`border rounded-xl px-4 py-2 text-sm focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-100 border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-white'
                        }`}
                    >
                      <option value="">All Statuses</option>
                      <option value="finished">Finished</option>
                      <option value="active">Active</option>
                      <option value="waiting">Waiting</option>
                    </select>
                  </div>

                  <div className={`overflow-x-auto border rounded-xl ${isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900/80 border-slate-800'
                    }`}>
                    <table className="w-full text-left text-sm">
                      <thead className={`text-xs font-semibold uppercase border-b ${isLight ? 'bg-slate-100 text-slate-600 border-slate-200' : 'bg-slate-800/80 text-slate-400 border-slate-800'
                        }`}>
                        <tr>
                          <th className="px-4 py-3 whitespace-nowrap">PIN Code</th>
                          <th className="px-4 py-3 whitespace-nowrap">Quiz Title</th>
                          <th className="px-4 py-3 whitespace-nowrap">Host</th>
                          <th className="px-4 py-3 whitespace-nowrap">Players Count</th>
                          <th className="px-4 py-3 whitespace-nowrap">Status</th>
                          <th className="px-4 py-3 whitespace-nowrap">Hosted At</th>
                        </tr>
                      </thead>
                      <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800/60'}`}>
                        {sessionsData.data.map((sess) => (
                          <tr key={sess._id} className={`transition ${isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'}`}>
                            <td className="px-4 py-3 font-mono font-bold whitespace-nowrap text-violet-600 dark:text-violet-400">{sess.pin}</td>
                            <td className={`px-4 py-3 font-medium ${isLight ? 'text-slate-900' : 'text-white'}`}>
                              <span className="truncate max-w-xs block" title={sess.quizTitle}>{sess.quizTitle}</span>
                            </td>
                            <td className="px-4 py-3 text-xs min-w-0">
                              <p className={`font-medium truncate max-w-[180px] ${isLight ? 'text-slate-800' : 'text-slate-200'}`} title={sess.hostName}>{sess.hostName}</p>
                              <p className={`font-mono truncate max-w-[180px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`} title={sess.hostEmail}>{sess.hostEmail}</p>
                            </td>
                            <td className={`px-4 py-3 font-mono text-xs whitespace-nowrap ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>{sess.playersCount} players</td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className={`text-xs px-2 py-0.5 rounded-full capitalize font-medium ${sess.status === 'finished'
                                  ? isLight ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-emerald-950/80 text-emerald-300 border border-emerald-800/40'
                                  : sess.status === 'active'
                                    ? isLight ? 'bg-amber-100 text-amber-800 border border-amber-200 animate-pulse' : 'bg-amber-950/80 text-amber-300 border border-amber-800/40 animate-pulse'
                                    : isLight ? 'bg-blue-100 text-blue-800 border border-blue-200' : 'bg-blue-950/80 text-blue-300 border border-blue-800/40'
                                }`}>
                                {sess.status}
                              </span>
                            </td>
                            <td className={`px-4 py-3 text-xs font-mono whitespace-nowrap ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                              {new Date(sess.createdAt).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <Pagination isLight={isLight} current={sessionsPage} totalPages={sessionsData.pages} onPageChange={setSessionsPage} />
                </motion.div>
              )}

              {/* TAB 5: RESULTS & HISTORY */}
              {activeTab === 'results' && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-6">
                  <div>
                    <h2 className={`text-2xl font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Game Results & Match History</h2>
                    <p className={`text-sm ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      Total {resultsData.total} finalized match results from MongoDB <code className="text-violet-500 font-semibold">results</code> collection
                    </p>
                  </div>

                  <div className={`overflow-x-auto border rounded-xl ${isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900/80 border-slate-800'
                    }`}>
                    <table className="w-full text-left text-sm">
                      <thead className={`text-xs font-semibold uppercase border-b ${isLight ? 'bg-slate-100 text-slate-600 border-slate-200' : 'bg-slate-800/80 text-slate-400 border-slate-800'
                        }`}>
                        <tr>
                          <th className="px-4 py-3 whitespace-nowrap">Quiz Title</th>
                          <th className="px-4 py-3 whitespace-nowrap">Host</th>
                          <th className="px-4 py-3 whitespace-nowrap">Winner</th>
                          <th className="px-4 py-3 whitespace-nowrap">Participants</th>
                          <th className="px-4 py-3 whitespace-nowrap">Questions</th>
                          <th className="px-4 py-3 whitespace-nowrap">Played Date</th>
                        </tr>
                      </thead>
                      <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800/60'}`}>
                        {resultsData.data.map((res) => (
                          <tr key={res._id} className={`transition ${isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'}`}>
                            <td className={`px-4 py-3 font-medium ${isLight ? 'text-slate-900' : 'text-white'}`}>
                              <span className="truncate max-w-xs block" title={res.quizTitle}>{res.quizTitle}</span>
                            </td>
                            <td className={`px-4 py-3 text-xs ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                              <span className="truncate max-w-[180px] block" title={res.hostName}>{res.hostName}</span>
                            </td>
                            <td className="px-4 py-3 font-semibold text-amber-500">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <FiAward className="w-4 h-4 text-amber-500 shrink-0" />
                                <span className="truncate max-w-[180px]" title={res.winner}>{res.winner}</span>
                              </div>
                            </td>
                            <td className={`px-4 py-3 font-mono text-xs whitespace-nowrap ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>{res.playersCount} players</td>
                            <td className={`px-4 py-3 text-xs font-mono whitespace-nowrap ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>{res.totalQuestions} Qs</td>
                            <td className={`px-4 py-3 text-xs font-mono whitespace-nowrap ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                              {new Date(res.playedAt).toLocaleDateString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <Pagination isLight={isLight} current={resultsPage} totalPages={resultsData.pages} onPageChange={setResultsPage} />
                </motion.div>
              )}

              {/* TAB: PAYMENTS & CASHFREE */}
              {activeTab === 'payments' && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className={`text-2xl font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                        Cashfree Payments ({paymentsData.gatewayEnvironment || 'SANDBOX'})
                      </h2>
                      <p className={`text-sm ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        Authoritative payment ledger &amp; reconciliation ({paymentsData.total} records)
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        placeholder="Search order ID or email..."
                        value={paymentSearch}
                        onChange={(e) => { setPaymentSearch(e.target.value); setPaymentsPage(1); }}
                        className={`border rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-100 border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-white'}`}
                      />
                      <select
                        value={paymentStatusFilter}
                        onChange={(e) => { setPaymentStatusFilter(e.target.value); setPaymentsPage(1); }}
                        className={`border rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-100 border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-white'}`}
                      >
                        <option value="">All Statuses</option>
                        <option value="COMPLETED">COMPLETED</option>
                        <option value="PENDING">PENDING</option>
                        <option value="FAILED">FAILED</option>
                        <option value="CANCELLED">CANCELLED</option>
                        <option value="EXPIRED">EXPIRED</option>
                      </select>
                    </div>
                  </div>

                  <div className={`overflow-x-auto border rounded-xl ${isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900/80 border-slate-800'}`}>
                    <table className="w-full text-left text-xs">
                      <thead className={`uppercase border-b ${isLight ? 'bg-slate-100 text-slate-600 border-slate-200' : 'bg-slate-800/80 text-slate-400 border-slate-800'}`}>
                        <tr>
                          <th className="px-4 py-3">Order ID</th>
                          <th className="px-4 py-3">Host</th>
                          <th className="px-4 py-3">Plan / Cycle</th>
                          <th className="px-4 py-3">Amount</th>
                          <th className="px-4 py-3">Payment / Fulfillment</th>
                          <th className="px-4 py-3">Date</th>
                          <th className="px-4 py-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800/60'}`}>
                        {paymentsData.data.map((pay) => (
                          <tr key={pay._id} className={isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'}>
                            <td className="px-4 py-3 font-mono">
                              <div className="font-semibold">{pay.orderId}</div>
                              {pay.cfPaymentId && <div className="text-[10px] text-slate-400">CF: {pay.cfPaymentId}</div>}
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-semibold">{pay.userId?.name || pay.customerName}</div>
                              <div className="text-[11px] text-slate-400">{pay.userId?.email || pay.customerEmail}</div>
                            </td>
                            <td className="px-4 py-3 capitalize">
                              {pay.planName || pay.planTier} ({pay.billingCycle})
                            </td>
                            <td className="px-4 py-3 font-bold">₹{pay.amount}</td>
                            <td className="px-4 py-3 space-y-1">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                pay.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-700' : pay.status === 'PENDING' ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'
                              }`}>
                                {pay.status}
                              </span>
                              <div className="text-[10px] text-slate-400">
                                Fulfill: {pay.fulfillmentStatus} · {pay.gatewayEnvironment}
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono text-[11px] text-slate-400">
                              {new Date(pay.paidAt || pay.createdAt).toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {pay.paymentGateway === 'CASHFREE' && (pay.status === 'PENDING' || pay.fulfillmentStatus !== 'COMPLETED') && (
                                <button
                                  type="button"
                                  onClick={() => handleReconcilePayment(pay.orderId)}
                                  className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  Reconcile
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                        {paymentsData.data.length === 0 && (
                          <tr><td colSpan="7" className="text-center py-8 text-slate-500">No payment transactions found.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  <Pagination isLight={isLight} current={paymentsPage} totalPages={paymentsData.pages} onPageChange={setPaymentsPage} />
                </motion.div>
              )}

              {/* TAB 6: SUBSCRIPTION PLANS */}
              {activeTab === 'plans' && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className={`text-2xl font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Subscription Plans</h2>
                      <p className={`text-sm ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        Manage real plan offerings stored directly in MongoDB <code className="text-violet-500 font-semibold">plans</code> collection
                      </p>
                    </div>

                    <button
                      onClick={() => {
                        setEditingPlan(null);
                        setPlanForm({
                          name: '', slug: 'pro', price: 0, monthlyPrice: 499, yearlyPrice: 4790, billingCycle: 'monthly',
                          description: '', features: '', buttonText: 'Get Started',
                          maxQuizzes: '', maxPlayersPerGame: '',
                          aiGenerationEnabled: true, advancedExportsEnabled: true, customBrandingEnabled: true
                        });
                        setPlanModalOpen(true);
                      }}
                      className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-violet-600 to-indigo-600 text-white rounded-xl font-medium text-sm hover:brightness-110 shadow-lg shadow-violet-600/20"
                    >
                      <FiPlus className="w-4 h-4" /> Add Plan
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {plans.map((p) => (
                      <div key={p._id} className={`border rounded-xl p-5 space-y-4 flex flex-col justify-between ${isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900 border-slate-800'
                        }`}>
                        <div>
                          <div className="flex justify-between items-start">
                            <div>
                              <h3 className={`font-bold text-lg ${isLight ? 'text-slate-900' : 'text-white'}`}>{p.name}</h3>
                              {p.slug && <span className="text-[10px] uppercase font-bold text-violet-500">slug: {p.slug}</span>}
                            </div>
                            <div className="flex items-center gap-1">
                              <button onClick={() => {
                                setEditingPlan(p);
                                setPlanForm({
                                  name: p.name,
                                  slug: p.slug || '',
                                  price: p.price,
                                  monthlyPrice: p.monthlyPrice ?? p.price ?? '',
                                  yearlyPrice: p.yearlyPrice ?? '',
                                  billingCycle: p.billingCycle || 'monthly',
                                  description: p.description || '',
                                  features: Array.isArray(p.features) ? p.features.join('\n') : p.features || '',
                                  buttonText: p.buttonText || 'Get Started',
                                  maxQuizzes: p.limits?.maxQuizzes ?? '',
                                  maxPlayersPerGame: p.limits?.maxPlayersPerGame ?? '',
                                  aiGenerationEnabled: Boolean(p.limits?.aiGenerationEnabled),
                                  advancedExportsEnabled: Boolean(p.limits?.advancedExportsEnabled),
                                  customBrandingEnabled: Boolean(p.limits?.customBrandingEnabled)
                                });
                                setPlanModalOpen(true);
                              }} className={`p-1.5 rounded-lg transition ${isLight ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-100' : 'text-slate-400 hover:text-white hover:bg-slate-800'
                                }`}><FiEdit2 className="w-4 h-4" /></button>
                              <button onClick={() => handleDeletePlan(p._id)} className="p-1.5 text-rose-500 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50"><FiTrash2 className="w-4 h-4" /></button>
                            </div>
                          </div>
                          <p className="text-2xl font-bold text-violet-600 dark:text-violet-400 mt-2">
                            {p.monthlyPrice === null && p.slug === 'enterprise' ? 'Custom' : `₹${p.monthlyPrice ?? p.price}`}
                            <span className={`text-xs font-normal ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                              {p.yearlyPrice ? ` / mo · ₹${p.yearlyPrice} / yr` : ` / ${p.billingCycle}`}
                            </span>
                          </p>
                          <p className={`text-xs mt-1 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>{p.description}</p>

                          <ul className={`mt-4 space-y-2 text-xs ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                            {p.features?.map((f, idx) => (
                              <li key={idx} className="flex items-center gap-2">
                                <FiCheck className="text-emerald-500 shrink-0" /> {f}
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className={`pt-3 border-t text-xs font-mono ${isLight ? 'border-slate-100 text-slate-400' : 'border-slate-800 text-slate-500'}`}>
                          ID: {p._id}
                        </div>
                      </div>
                    ))}
                    {plans.length === 0 && (
                      <div className={`col-span-3 text-center py-12 border rounded-xl ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-900/60 border-slate-800'
                        }`}>
                        <p className={`text-sm ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                          No custom plans configured yet. Click "Add Plan" to create your first pricing plan in <code className="text-violet-600 font-semibold">plans</code> collection!
                        </p>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}

              {/* TAB 7: FAQS MANAGEMENT */}
              {activeTab === 'faqs' && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className={`text-2xl font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>FAQ Management</h2>
                      <p className={`text-sm ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        Manage real FAQs stored directly in MongoDB <code className="text-violet-500 font-semibold">faqs</code> collection
                      </p>
                    </div>

                    <button
                      onClick={() => {
                        setEditingFaq(null);
                        setFaqForm({ question: '', answer: '', category: 'General' });
                        setFaqModalOpen(true);
                      }}
                      className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-violet-600 to-indigo-600 text-white rounded-xl font-medium text-sm hover:brightness-110 shadow-lg shadow-violet-600/20"
                    >
                      <FiPlus className="w-4 h-4" /> Add FAQ
                    </button>
                  </div>

                  <div className="space-y-3">
                    {faqs.map((f) => (
                      <div key={f._id} className={`border rounded-xl p-4 flex justify-between items-start gap-4 ${isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900 border-slate-800'
                        }`}>
                        <div className="space-y-1">
                          <span className={`text-xs border px-2 py-0.5 rounded font-medium ${isLight ? 'bg-violet-50 text-violet-700 border-violet-200' : 'bg-slate-800 text-violet-300 border-slate-700'
                            }`}>{f.category}</span>
                          <h3 className={`font-semibold text-base mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>{f.question}</h3>
                          <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>{f.answer}</p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button onClick={() => {
                            setEditingFaq(f);
                            setFaqForm({ question: f.question, answer: f.answer, category: f.category || 'General' });
                            setFaqModalOpen(true);
                          }} className={`p-1.5 rounded-lg transition ${isLight ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-100' : 'text-slate-400 hover:text-white hover:bg-slate-800'
                            }`}><FiEdit2 className="w-4 h-4" /></button>
                          <button onClick={() => handleDeleteFaq(f._id)} className="p-1.5 text-rose-500 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50"><FiTrash2 className="w-4 h-4" /></button>
                        </div>
                      </div>
                    ))}
                    {faqs.length === 0 && (
                      <div className={`text-center py-12 border rounded-xl ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-900/60 border-slate-800'
                        }`}>
                        <p className={`text-sm ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                          No FAQs stored in database yet. Click "Add FAQ" to publish your first FAQ into <code className="text-violet-600 font-semibold">faqs</code> collection!
                        </p>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </main>
      </div>

      {/* PLAN MODAL */}
      {planModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overscroll-contain">
          <div className={`border rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl ${isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-slate-900 border-slate-800 text-white'
            }`}>
            <div className="flex justify-between items-center">
              <h3 className={`font-bold text-lg ${isLight ? 'text-slate-900' : 'text-white'}`}>
                {editingPlan ? 'Edit Plan' : 'Create Subscription Plan'}
              </h3>
              <button onClick={() => setPlanModalOpen(false)} className={isLight ? 'text-slate-400 hover:text-slate-700' : 'text-slate-400 hover:text-white'}>
                <FiX className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePlan} className="space-y-3 text-sm">
              <div>
                <label className={`block text-xs font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>Plan Name</label>
                <input
                  type="text"
                  required
                  value={planForm.name}
                  onChange={e => setPlanForm({ ...planForm, name: e.target.value })}
                  className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-white'
                    }`}
                  placeholder="e.g. Pro Host"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={`block text-xs font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>Monthly Price (₹)</label>
                  <input
                    type="number"
                    value={planForm.monthlyPrice}
                    onChange={e => setPlanForm({ ...planForm, monthlyPrice: e.target.value, price: e.target.value })}
                    className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-white'
                      }`}
                    placeholder="Empty for Custom"
                  />
                </div>
                <div>
                  <label className={`block text-xs font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>Yearly Price (₹)</label>
                  <input
                    type="number"
                    value={planForm.yearlyPrice}
                    onChange={e => setPlanForm({ ...planForm, yearlyPrice: e.target.value })}
                    className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-white'
                      }`}
                    placeholder="Empty for Custom"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={`block text-xs font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>Max Quizzes (blank = unlimited)</label>
                  <input
                    type="number"
                    value={planForm.maxQuizzes}
                    onChange={e => setPlanForm({ ...planForm, maxQuizzes: e.target.value })}
                    className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-white'}`}
                    placeholder="Unlimited"
                  />
                </div>
                <div>
                  <label className={`block text-xs font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>Max Players/Room (blank = unlimited)</label>
                  <input
                    type="number"
                    value={planForm.maxPlayersPerGame}
                    onChange={e => setPlanForm({ ...planForm, maxPlayersPerGame: e.target.value })}
                    className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-white'}`}
                    placeholder="Unlimited"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-3 text-xs pt-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={Boolean(planForm.aiGenerationEnabled)} onChange={e => setPlanForm({ ...planForm, aiGenerationEnabled: e.target.checked })} />
                  <span>AI Generation</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={Boolean(planForm.advancedExportsEnabled)} onChange={e => setPlanForm({ ...planForm, advancedExportsEnabled: e.target.checked })} />
                  <span>PDF/Excel Exports</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={Boolean(planForm.customBrandingEnabled)} onChange={e => setPlanForm({ ...planForm, customBrandingEnabled: e.target.checked })} />
                  <span>Custom Branding</span>
                </label>
              </div>
              <div>
                <label className={`block text-xs font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>Description</label>
                <input
                  type="text"
                  value={planForm.description}
                  onChange={e => setPlanForm({ ...planForm, description: e.target.value })}
                  className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-white'
                    }`}
                  placeholder="Short description"
                />
              </div>
              <div>
                <label className={`block text-xs font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>Features (One per line)</label>
                <textarea
                  rows="3"
                  value={planForm.features}
                  onChange={e => setPlanForm({ ...planForm, features: e.target.value })}
                  className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-white'
                    }`}
                  placeholder="Unlimited quizzes&#10;Up to 500 live players&#10;Custom branding"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPlanModalOpen(false)}
                  className={`px-4 py-2 rounded-lg ${isLight ? 'bg-slate-200 text-slate-700 hover:bg-slate-300' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-500 font-medium">
                  Save Plan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MANAGE HOST SUBSCRIPTION MODAL */}
      {subModalUser && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overscroll-contain">
          <div className={`border rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto ${isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-slate-900 border-slate-800 text-white'}`}>
            <div className="flex justify-between items-center">
              <div>
                <h3 className="font-bold text-lg">Manage Subscription</h3>
                <p className="text-xs text-slate-400">{subModalUser.name} ({subModalUser.email})</p>
              </div>
              <button onClick={() => setSubModalUser(null)} className="text-slate-400 hover:text-slate-600">
                <FiX className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSubscription} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Action</label>
                  <select
                    value={subForm.action}
                    onChange={e => setSubForm({ ...subForm, action: e.target.value })}
                    className={`w-full border rounded-lg px-3 py-2 ${isLight ? 'bg-slate-50 border-slate-300' : 'bg-slate-800 border-slate-700'}`}
                  >
                    <option value="GRANT">Grant Plan (ADMIN_GRANTED)</option>
                    <option value="EXTEND">Extend Current Plan</option>
                    <option value="REVOKE">Revoke to Free</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Plan Tier</label>
                  <select
                    disabled={subForm.action === 'REVOKE'}
                    value={subForm.planTier}
                    onChange={e => setSubForm({ ...subForm, planTier: e.target.value })}
                    className={`w-full border rounded-lg px-3 py-2 disabled:opacity-50 ${isLight ? 'bg-slate-50 border-slate-300' : 'bg-slate-800 border-slate-700'}`}
                  >
                    <option value="pro">Pro</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Billing Cycle</label>
                  <select
                    disabled={subForm.action === 'REVOKE'}
                    value={subForm.billingCycle}
                    onChange={e => setSubForm({ ...subForm, billingCycle: e.target.value })}
                    className={`w-full border rounded-lg px-3 py-2 disabled:opacity-50 ${isLight ? 'bg-slate-50 border-slate-300' : 'bg-slate-800 border-slate-700'}`}
                  >
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Duration Override (days)</label>
                  <input
                    type="number"
                    min="1"
                    disabled={subForm.action === 'REVOKE'}
                    value={subForm.durationDays}
                    onChange={e => setSubForm({ ...subForm, durationDays: e.target.value })}
                    placeholder="Auto (1 mo / 1 yr)"
                    className={`w-full border rounded-lg px-3 py-2 disabled:opacity-50 ${isLight ? 'bg-slate-50 border-slate-300' : 'bg-slate-800 border-slate-700'}`}
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Audit Reason (recorded on SubscriptionAudit)</label>
                <input
                  type="text"
                  required
                  value={subForm.reason}
                  onChange={e => setSubForm({ ...subForm, reason: e.target.value })}
                  placeholder="e.g. Institutional offline NEFT payment / Enterprise trial"
                  className={`w-full border rounded-lg px-3 py-2 ${isLight ? 'bg-slate-50 border-slate-300' : 'bg-slate-800 border-slate-700'}`}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setSubModalUser(null)} className="px-4 py-2 rounded-lg border border-slate-300">Cancel</button>
                <button type="submit" disabled={subSaving} className="px-4 py-2 rounded-lg bg-violet-600 text-white font-semibold cursor-pointer disabled:opacity-50">
                  {subSaving ? 'Saving...' : 'Apply Subscription Change'}
                </button>
              </div>
            </form>

            {subAuditLogs.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <h4 className="font-bold text-xs uppercase text-slate-400">Audit Trail</h4>
                <div className="space-y-1.5 max-h-40 overflow-y-auto text-[11px]">
                  {subAuditLogs.map((log) => (
                    <div key={log._id} className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 flex justify-between gap-2">
                      <div>
                        <span className="font-bold">{log.action}</span> ({log.previousPlanTier} → {log.newPlanTier})
                        <div className="text-slate-400">{log.reason} · {log.source}</div>
                      </div>
                      <span className="text-slate-400 shrink-0">{new Date(log.createdAt).toLocaleDateString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* FAQ MODAL */}
      {faqModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overscroll-contain">
          <div className={`border rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl ${isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-slate-900 border-slate-800 text-white'
            }`}>
            <div className="flex justify-between items-center">
              <h3 className={`font-bold text-lg ${isLight ? 'text-slate-900' : 'text-white'}`}>
                {editingFaq ? 'Edit FAQ' : 'Add FAQ'}
              </h3>
              <button onClick={() => setFaqModalOpen(false)} className={isLight ? 'text-slate-400 hover:text-slate-700' : 'text-slate-400 hover:text-white'}>
                <FiX className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveFaq} className="space-y-3 text-sm">
              <div>
                <label className={`block text-xs font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>Category</label>
                <input
                  type="text"
                  value={faqForm.category}
                  onChange={e => setFaqForm({ ...faqForm, category: e.target.value })}
                  className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-white'
                    }`}
                  placeholder="e.g. Hosting, Pricing"
                />
              </div>
              <div>
                <label className={`block text-xs font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>Question</label>
                <input
                  type="text"
                  required
                  value={faqForm.question}
                  onChange={e => setFaqForm({ ...faqForm, question: e.target.value })}
                  className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-white'
                    }`}
                  placeholder="Enter FAQ question"
                />
              </div>
              <div>
                <label className={`block text-xs font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>Answer</label>
                <textarea
                  rows="3"
                  required
                  value={faqForm.answer}
                  onChange={e => setFaqForm({ ...faqForm, answer: e.target.value })}
                  className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-violet-500 ${isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-white'
                    }`}
                  placeholder="Enter detailed answer"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFaqModalOpen(false)}
                  className={`px-4 py-2 rounded-lg ${isLight ? 'bg-slate-200 text-slate-700 hover:bg-slate-300' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-500 font-medium">
                  Save FAQ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// Subcomponents
function StatCard({ isLight, title, value, subtitle, icon: Icon, color }) {
  return (
    <div className={`border rounded-2xl p-5 space-y-3 relative overflow-hidden group transition ${isLight
        ? 'bg-white border-slate-200 hover:border-slate-300 shadow-sm'
        : 'bg-slate-900 border-slate-800 hover:border-slate-700'
      }`}>
      <div className="flex items-center justify-between">
        <span className={`text-xs font-semibold uppercase tracking-wider ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>{title}</span>
        <div className={`w-9 h-9 rounded-xl bg-gradient-to-tr ${color} flex items-center justify-center text-white shadow-md`}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
      <div>
        <p className={`text-3xl font-extrabold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>{value}</p>
        <p className={`text-xs mt-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>{subtitle}</p>
      </div>
    </div>
  );
}

function Pagination({ isLight, current, totalPages, onPageChange }) {
  if (totalPages <= 1) return null;
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 pt-4 text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
      <span className="font-medium">
        Page <span className="font-bold text-violet-600 dark:text-violet-400">{current}</span> of <span className="font-bold">{totalPages}</span>
      </span>
      <div className="flex items-center gap-2">
        <button
          disabled={current === 1}
          onClick={() => onPageChange(current - 1)}
          className={`px-3 py-1.5 rounded-lg border font-medium transition disabled:opacity-40 disabled:cursor-not-allowed ${isLight
              ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
              : 'bg-slate-800 border-slate-700 text-white hover:bg-slate-700'
            }`}
        >
          Previous
        </button>
        <button
          disabled={current === totalPages}
          onClick={() => onPageChange(current + 1)}
          className={`px-3 py-1.5 rounded-lg border font-medium transition disabled:opacity-40 disabled:cursor-not-allowed ${isLight
              ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
              : 'bg-slate-800 border-slate-700 text-white hover:bg-slate-700'
            }`}
        >
          Next
        </button>
      </div>
    </div>
  );
}
