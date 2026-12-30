import React, { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, BookOpen, PlusCircle, HelpCircle, BarChart2,
  Settings, LogOut, Crown, ArrowRight, ArrowLeft, Search, Bell,
  ChevronDown, Plus, Play, Pencil, Trash2, Copy, RotateCw,
  Layers, FileEdit, Send, Clock, Users, X, MoreVertical,
  Rocket, Globe, Code, Calculator, FileText, Check, ShieldCheck,
  Menu
} from 'lucide-react';
import toast from 'react-hot-toast';
import AnimatedPage from '../components/AnimatedPage';
import Logo from '../components/Logo';
import HostProfileModal from '../components/HostProfileModal';
import UpgradeModal from '../components/UpgradeModal';
import AppSidebar from '../components/AppSidebar';
import TopHeader from '../components/TopHeader';
import ReportsModal from '../components/ReportsModal';
import { getMyQuizzes, deleteQuiz, updateQuizStatus, createQuiz } from '../services/quizService';
import { getMyResults } from '../services/resultService';
import { createGame } from '../services/gameService';
import { clearAuthSession, getStoredUser } from '../utils/auth';
import { useScrollLock } from '../utils/scrollLock';

export default function MyQuizzes() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [user, setUser] = useState(() => getStoredUser());
  const [activeModal, setActiveModal] = useState(null); // 'profile' | 'upgrade' | null
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'drafts' | 'published'
  const [searchQuery, setSearchQuery] = useState('');
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isProfileDropdownOpen, setIsProfileDropdownOpen] = useState(false);
  const [openCardMenuId, setOpenCardMenuId] = useState(null);
  const [isReportsModalOpen, setIsReportsModalOpen] = useState(false);
  const [selectedQuizForReports, setSelectedQuizForReports] = useState(null);

  const profileDropdownRef = useRef(null);
  const notifDropdownRef = useRef(null);

  // Lock background scroll when any quiz modal is open
  useScrollLock(Boolean(activeModal));

  // Sync stored user profile across storage and custom events
  useEffect(() => {
    const handleProfileSync = (e) => {
      if (e && 'detail' in e) {
        setUser(e.detail);
      } else {
        setUser(getStoredUser());
      }
    };
    window.addEventListener('user-profile-updated', handleProfileSync);
    window.addEventListener('storage', handleProfileSync);
    return () => {
      window.removeEventListener('user-profile-updated', handleProfileSync);
      window.removeEventListener('storage', handleProfileSync);
    };
  }, []);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (profileDropdownRef.current && !profileDropdownRef.current.contains(event.target)) {
        setIsProfileDropdownOpen(false);
      }
      if (notifDropdownRef.current && !notifDropdownRef.current.contains(event.target)) {
        setIsNotificationsOpen(false);
      }
      if (!event.target.closest('.card-options-menu')) {
        setOpenCardMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, []);

  // Dismiss dropdowns when mobile sidebar is open
  useEffect(() => {
    if (isMobileNavOpen) {
      setIsProfileDropdownOpen(false);
      setIsNotificationsOpen(false);
      setOpenCardMenuId(null);
    }
  }, [isMobileNavOpen]);

  const handleLogout = () => {
    clearAuthSession();
    setUser(null);
    toast.success('Logged out successfully');
    navigate('/login');
  };

  // Fetch Quizzes Query
  const {
    data: quizzesData,
    isLoading: isQuizzesLoading,
    isRefetching,
    refetch: refetchQuizzes
  } = useQuery({
    queryKey: ['my-quizzes-full'],
    queryFn: getMyQuizzes,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: 15000,
  });

  // Fetch Game Session Results (for real-time plays count)
  const {
    data: resultsData
  } = useQuery({
    queryKey: ['my-results'],
    queryFn: getMyResults,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: 15000,
  });

  // Host Game Mutation
  const hostGameMutation = useMutation({
    mutationFn: createGame,
    onSuccess: (data) => {
      if (data.success) {
        toast.success('Lobby initialized! PIN is live.');
        navigate(`/host/lobby/${data.game.pin}`);
      } else {
        toast.error(data.message || 'Lobby creation failed');
      }
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || 'Error creating lobby session');
    }
  });

  // Delete Quiz Mutation
  const deleteQuizMutation = useMutation({
    mutationFn: deleteQuiz,
    onSuccess: () => {
      toast.success('Quiz deleted successfully');
      queryClient.invalidateQueries({ queryKey: ['my-quizzes'] });
      queryClient.invalidateQueries({ queryKey: ['my-quizzes-full'] });
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || 'Error deleting quiz');
    }
  });

  // Publish / Status Toggle Mutation
  const statusMutation = useMutation({
    mutationFn: ({ id, status }) => updateQuizStatus(id, status),
    onSuccess: (res, vars) => {
      const isPublished = vars.status === 'published';
      toast.success(isPublished ? 'Quiz published! Ready to host live. 🚀' : 'Moved to drafts. 📝');
      queryClient.invalidateQueries({ queryKey: ['my-quizzes'] });
      queryClient.invalidateQueries({ queryKey: ['my-quizzes-full'] });
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || 'Failed to update quiz status');
    }
  });

  const handleHostGame = (quiz) => {
    if (quiz.status === 'draft' || quiz.isDraft) {
      toast.error('This quiz is currently a Draft. Please publish it before hosting!', { icon: '⚠️' });
      return;
    }
    toast.loading('Initializing lobby...', { id: 'lobby-init' });
    hostGameMutation.mutate(quiz._id, {
      onSettled: () => toast.dismiss('lobby-init')
    });
  };

  const handlePublish = (quiz) => {
    statusMutation.mutate({ id: quiz._id, status: 'published' });
  };

  const handleUnpublish = (quiz) => {
    statusMutation.mutate({ id: quiz._id, status: 'draft' });
  };

  const handleDeleteQuiz = (quiz) => {
    if (window.confirm(`Are you sure you want to delete "${quiz.title}"? This cannot be undone.`)) {
      toast.loading('Deleting quiz...', { id: 'quiz-del' });
      deleteQuizMutation.mutate(quiz._id, {
        onSettled: () => toast.dismiss('quiz-del')
      });
    }
  };

  const handleDuplicateQuiz = async (quiz) => {
    toast.loading('Duplicating quiz...', { id: 'dup-quiz' });
    try {
      const res = await createQuiz({
        title: `${quiz.title} (Copy)`,
        category: quiz.category || 'general knowledge',
        description: quiz.description || '',
        organizationName: quiz.organizationName || '',
        questions: quiz.questions || [],
        backgroundImage: quiz.backgroundImage || '',
        status: 'draft',
        isDraft: true
      });
      if (res.success) {
        toast.success('Duplicated as a new draft! 📝', { id: 'dup-quiz' });
        queryClient.invalidateQueries({ queryKey: ['my-quizzes'] });
        queryClient.invalidateQueries({ queryKey: ['my-quizzes-full'] });
      } else {
        toast.error(res.message || 'Failed to duplicate quiz', { id: 'dup-quiz' });
      }
    } catch (err) {
      const code = err?.response?.data?.code;
      const msg = err?.response?.data?.message;
      if (code === 'PLAN_LIMIT_REACHED' || code === 'PLAN_FEATURE_RESTRICTED') {
        toast.error(msg || 'Quiz limit reached. Upgrade to Gubbi Pro.', { id: 'dup-quiz' });
        setActiveModal('upgrade');
      } else {
        toast.error(msg || 'Error duplicating quiz', { id: 'dup-quiz' });
      }
    }
  };

  // Map play counts by quiz ID and title from live results
  const playCountMap = {};
  const sessionsByQuizMap = {};
  (resultsData?.results || []).forEach(res => {
    const rawId = res.quizId?._id || res.quizId || res.quiz?._id;
    const idStr = rawId ? String(rawId) : null;
    const titleKey = res.quizTitle ? `title:${String(res.quizTitle).trim().toLowerCase()}` : null;
    const count = (Array.isArray(res.players) && res.players.length > 0) ? res.players.length : 1;
    if (idStr) {
      playCountMap[idStr] = (playCountMap[idStr] || 0) + count;
      if (!sessionsByQuizMap[idStr]) sessionsByQuizMap[idStr] = [];
      sessionsByQuizMap[idStr].push(res);
    }
    if (titleKey) {
      playCountMap[titleKey] = (playCountMap[titleKey] || 0) + count;
      if (!sessionsByQuizMap[titleKey]) sessionsByQuizMap[titleKey] = [];
      sessionsByQuizMap[titleKey].push(res);
    }
  });

  const rawQuizzes = quizzesData?.quizzes || [];
  // Sort newest first
  const allQuizzes = [...rawQuizzes].sort((a, b) => {
    const timeA = new Date(a.updatedAt || a.createdAt || 0).getTime() || 0;
    const timeB = new Date(b.updatedAt || b.createdAt || 0).getTime() || 0;
    return timeB - timeA;
  });

  // Calculate Draft vs Published counts
  const draftsCount = allQuizzes.filter(q => q.status === 'draft' || q.isDraft === true).length;
  const publishedCount = allQuizzes.filter(q => q.status !== 'draft' && q.isDraft !== true).length;
  const totalCount = allQuizzes.length;

  // Filter based on active tab and search query
  const filteredQuizzes = allQuizzes.filter(quiz => {
    const isDraft = quiz.status === 'draft' || quiz.isDraft === true;
    if (activeTab === 'drafts' && !isDraft) return false;
    if (activeTab === 'published' && isDraft) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchTitle = quiz.title?.toLowerCase().includes(q);
      const matchCat = quiz.category?.toLowerCase().includes(q);
      const matchDesc = quiz.description?.toLowerCase().includes(q);
      return matchTitle || matchCat || matchDesc;
    }
    return true;
  });

  const userName = user?.name || user?.username || 'User';
  const userInitial = (userName.charAt(0) || 'U').toUpperCase();

  // Pick category icon based on name
  const getSubjectIcon = (category = '', title = '') => {
    const txt = `${category} ${title}`.toLowerCase();
    if (txt.includes('space') || txt.includes('rocket') || txt.includes('solar') || txt.includes('sci')) {
      return Rocket;
    }
    if (txt.includes('geo') || txt.includes('world') || txt.includes('capital') || txt.includes('flag') || txt.includes('country')) {
      return Globe;
    }
    if (txt.includes('code') || txt.includes('prog') || txt.includes('web') || txt.includes('js') || txt.includes('react')) {
      return Code;
    }
    if (txt.includes('math') || txt.includes('num') || txt.includes('calc')) {
      return Calculator;
    }
    return BookOpen;
  };

  // Helper for friendly edited time ago
  const formatTimeAgo = (dateStr) => {
    if (!dateStr) return 'recently';
    const diffMs = Date.now() - new Date(dateStr).getTime();
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    if (diffHours < 1) return 'just now';
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}d ago`;
  };

  return (
    <AnimatedPage>
      <div className="relative min-h-screen bg-[#FDFDFE] text-[#1E293B] font-['Inter',sans-serif] selection:bg-[#6222F5]/20 selection:text-[#6222F5] overflow-x-clip">

        {/* ─── 1. LEFT SIDEBAR (230px, Fixed Desktop, Drawer Mobile) ─── */}
        <AppSidebar
          isOpen={isMobileNavOpen}
          onClose={() => {
            setIsMobileNavOpen(false);
            setIsProfileDropdownOpen(false);
            setIsNotificationsOpen(false);
            setOpenCardMenuId(null);
          }}
          onOpenProfile={() => setActiveModal('profile')}
          onOpenUpgrade={() => setActiveModal('upgrade')}
          onOpenSessions={() => navigate('/dashboard')}
          activeNav="my-quizzes"
        />

        {/* ========================================================================= */}
        {/* MAIN CONTENT WRAPPER (TopHeader + My Quizzes Body) */}
        {/* ========================================================================= */}
        <div className="lg:pl-[230px] flex flex-col min-h-screen">

          {/* TOP HEADER (Exact Figma CSS specifications, Fixed/Sticky on Scroll) */}
          <TopHeader
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onOpenMobileNav={() => setIsMobileNavOpen(true)}
            onOpenProfile={() => setActiveModal('profile')}
            onOpenUpgrade={() => setActiveModal('upgrade')}
            user={user}
          />

          {/* ========================================================================= */}
          {/* MAIN CONTENT BODY (Matching Figma: Title & Action, Overview Banner, Tabs & Cards) */}
          {/* ========================================================================= */}
          <main className="flex-1 p-3 sm:p-6 lg:p-8 space-y-4 sm:space-y-6 max-w-[1121px] w-full mx-auto">

            {/* Title & Action Bar */}
            <div className="flex items-center justify-between gap-3 text-left">
              {/* Left: Back Button & Page Heading */}
              <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                <button
                  type="button"
                  onClick={() => navigate('/dashboard')}
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white border border-[#E6E4EE] shadow-2xs flex items-center justify-center hover:bg-slate-50 transition-all cursor-pointer shrink-0"
                  title="Back to Dashboard"
                >
                  <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5 text-[#374151] stroke-[2]" />
                </button>
                <div className="min-w-0">
                  <h1 className="font-extrabold text-xl sm:text-[30px] sm:leading-[36px] text-[#161427] tracking-tight truncate">
                    My Quizzes
                  </h1>
                  <p className="font-medium text-xs sm:text-[14px] leading-tight sm:leading-[20px] text-[#6B7280] mt-0.5 truncate">
                    Manage and launch your multiplayer rooms.
                  </p>
                </div>
              </div>
            </div>

            {/* Section - Overview Banner (Exact Figma Specs & Artwork) */}
            <section className="w-full rounded-[24px] sm:rounded-[32px] bg-[linear-gradient(102.5deg,#F3F0FE_0%,#EDE7FE_45%,#F4EEFD_100%)] border border-[#E8E1FB] p-4 sm:p-6 lg:px-8 lg:py-6 min-h-[170px] relative overflow-hidden flex flex-col md:flex-row items-start md:items-center justify-between gap-5 sm:gap-6 text-left">

              {/* Decorative Subtle Wave Graphic along bottom */}
              <img
                src="/my-quizzes-wave.png"
                alt=""
                aria-hidden="true"
                className="absolute bottom-0 left-0 right-0 w-full h-[60px] sm:h-[78px] object-fill pointer-events-none select-none z-0 opacity-40"
              />

              {/* Left Container: Document Icon, Collection Count & Primary Action Button */}
              <div className="flex flex-wrap items-center gap-4 sm:gap-6 md:gap-[35px] z-10 min-w-0">
                {/* Document Icon Container */}
                <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-xl sm:rounded-2xl bg-[#DFD6FB] shadow-[inset_0px_2px_4px_rgba(0,0,0,0.05)] flex items-center justify-center shrink-0">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" className="w-6 h-6 sm:w-8 sm:h-8 stroke-[#6222F5] stroke-[2.2]">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" strokeLinecap="round" strokeLinejoin="round" />
                    <polyline points="14 2 14 8 20 8" strokeLinecap="round" strokeLinejoin="round" />
                    <line x1="16" y1="13" x2="8" y2="13" strokeLinecap="round" />
                    <line x1="16" y1="17" x2="8" y2="17" strokeLinecap="round" />
                    <polyline points="10 9 9 9 8 9" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>

                {/* Text: Label & Quiz Count */}
                <div className="flex flex-col items-start gap-0.5 sm:gap-1 min-w-0">
                  <span className="font-['Inter'] font-medium text-xs sm:text-[14px] leading-5 text-[#6B7280] block truncate">
                    Your quiz collection
                  </span>
                  <span className="font-['Inter'] font-extrabold text-2xl sm:text-[30px] leading-9 text-[#161427] tracking-[-0.75px] block truncate">
                    {totalCount} {totalCount === 1 ? 'quiz' : 'quizzes'}
                  </span>
                </div>

                {/* Button - Right: Primary Action (+ Create a Quiz) */}
                <Link
                  to="/quiz/create"
                  className="h-10 sm:h-[44px] px-4 sm:px-5 rounded-xl sm:rounded-2xl bg-[#6222F5] hover:bg-[#5015E0] text-white font-['Inter'] font-bold text-xs sm:text-[14px] leading-5 shadow-[0px_10px_15px_-3px_rgba(98,34,245,0.3),0px_4px_6px_-4px_rgba(98,34,245,0.3)] flex items-center gap-2 transition-all active:scale-95 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>Create a Quiz</span>
                </Link>
              </div>

              {/* Right Side: Decorative 3D Checklist & Game Controller Vector Graphics */}
              <div className="relative w-28 h-20 sm:w-44 sm:h-28 md:w-[246px] md:h-[144px] flex items-center justify-end shrink-0 z-10 self-end md:self-center">
                <svg
                  viewBox="0 0 256 144"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="w-full h-full overflow-visible select-none drop-shadow-[0px_1px_2px_rgba(0,0,0,0.05)]"
                >
                  {/* Floating Ray Accents (Top-Left of Clipboard) */}
                  <g>
                    <path d="M 44 32 L 52 38" stroke="#8B5CF6" strokeWidth="2.8" strokeLinecap="round" />
                    <path d="M 36 46 L 47 48" stroke="#8B5CF6" strokeWidth="2.8" strokeLinecap="round" />
                    <path d="M 42 61 L 51 56" stroke="#8B5CF6" strokeWidth="2.8" strokeLinecap="round" />
                  </g>

                  {/* Clipboard Group (Rotated 20deg) */}
                  <g transform="translate(68, 20) rotate(20)">
                    {/* White Board Card */}
                    <rect x="0" y="0" width="76" height="102" rx="14" fill="#FFFFFF" stroke="#DFD6FB" strokeWidth="2.2" />

                    {/* Top Clip */}
                    <rect x="23" y="-5.5" width="30" height="11.5" rx="5" fill="#6222F5" />
                    <rect x="27.5" y="-2" width="21" height="5.5" rx="2.75" fill="#EDE9FE" />

                    {/* Checklist Item 1 */}
                    <g transform="translate(11, 20)">
                      <path d="M 2 8 L 6 12 L 14 3" fill="none" stroke="#6222F5" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
                      <rect x="18" y="5" width="38" height="6" rx="3" fill="#E2DCFD" />
                    </g>

                    {/* Checklist Item 2 */}
                    <g transform="translate(11, 43)">
                      <path d="M 2 8 L 6 12 L 14 3" fill="none" stroke="#6222F5" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
                      <rect x="18" y="5" width="38" height="6" rx="3" fill="#E2DCFD" />
                    </g>

                    {/* Checklist Item 3 */}
                    <g transform="translate(11, 66)">
                      <path d="M 2 8 L 6 12 L 14 3" fill="none" stroke="#6222F5" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
                      <rect x="18" y="5" width="32" height="6" rx="3" fill="#E2DCFD" />
                    </g>
                  </g>

                  {/* Game Controller Group (Rotated 10deg) */}
                  <g transform="translate(136, 66) rotate(10)">
                    {/* 3D Bottom Edge / Shadow Bevel */}
                    <path
                      d="M 12 16 C 12 8 20 4 34 4 L 62 4 C 76 4 84 8 84 16 C 84 23 81 32 78 40 C 75 49 65 51 58 44 L 52 38 C 49 35 47 35 44 38 L 38 44 C 31 51 21 49 18 40 C 15 32 12 23 12 16 Z"
                      fill="#5015E0"
                      transform="translate(0, 3.5)"
                    />

                    {/* Main Controller Face Body */}
                    <path
                      d="M 12 16 C 12 8 20 4 34 4 L 62 4 C 76 4 84 8 84 16 C 84 23 81 32 78 40 C 75 49 65 51 58 44 L 52 38 C 49 35 47 35 44 38 L 38 44 C 31 51 21 49 18 40 C 15 32 12 23 12 16 Z"
                      fill="#6222F5"
                    />

                    {/* Left Directional D-Pad (+) */}
                    <g transform="translate(23, 17)">
                      <rect x="3.5" y="0" width="4" height="12" rx="1.5" fill="#EDE9FE" />
                      <rect x="-0.5" y="4" width="12" height="4" rx="1.5" fill="#EDE9FE" />
                    </g>

                    {/* Center Indicator Dots */}
                    <circle cx="46" cy="21" r="1.3" fill="#C4B5FD" />
                    <circle cx="50" cy="21" r="1.3" fill="#C4B5FD" />

                    {/* Right Diamond Buttons (A, B, X, Y) */}
                    <g transform="translate(68, 21)">
                      <circle cx="0" cy="-5" r="2.2" fill="#C4B5FD" />
                      <circle cx="-5" cy="0" r="2.2" fill="#C4B5FD" />
                      <circle cx="5" cy="0" r="2.2" fill="#C4B5FD" />
                      <circle cx="0" cy="5" r="2.2" fill="#C4B5FD" />
                    </g>
                  </g>
                </svg>
              </div>
            </section>

            {/* Filter, Search & Status Bar */}
            <div className="flex flex-col md:flex-row justify-between items-stretch md:items-center gap-3 sm:gap-4 pt-1">

              {/* Search within quizzes */}
              <div className="relative w-full md:max-w-[384px] h-[40px] sm:h-[42px]">
                <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 sm:left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search my quizzes..."
                  className="w-full h-full bg-white border border-[#E6E4EE] rounded-full shadow-[0px_1px_2px_rgba(0,0,0,0.05)] pl-10 sm:pl-11 pr-4 text-xs sm:text-[14px] text-[#1E293B] placeholder-[#9CA3AF] focus:outline-none focus:border-[#6222F5] transition-all"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Filter Pill Tabs & Refresh */}
              <div className="flex items-center gap-2 sm:gap-2.5 overflow-x-auto pb-1 scrollbar-none w-full md:w-auto">

                {/* Button - All */}
                <button
                  type="button"
                  onClick={() => setActiveTab('all')}
                  className={`
                    px-3.5 py-2 sm:px-5 sm:py-2.5 rounded-full text-xs sm:text-[14px] flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer
                    ${activeTab === 'all'
                      ? 'bg-[#6222F5] text-white font-bold shadow-[0px_4px_6px_-1px_rgba(98,34,245,0.25)]'
                      : 'bg-white border border-[#E6E4EE] text-[#374151] font-semibold hover:bg-slate-50 shadow-2xs'
                    }
                  `}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>All ({totalCount})</span>
                </button>

                {/* Button - Drafts */}
                <button
                  type="button"
                  onClick={() => setActiveTab('drafts')}
                  className={`
                    px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-full text-xs sm:text-[14px] flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer
                    ${activeTab === 'drafts'
                      ? 'bg-[#6222F5] text-white font-bold shadow-[0px_4px_6px_-1px_rgba(98,34,245,0.25)]'
                      : 'bg-white border border-[#E6E4EE] text-[#374151] font-semibold hover:bg-slate-50 shadow-2xs'
                    }
                  `}
                >
                  <FileEdit className="w-3.5 h-3.5" />
                  <span>Drafts ({draftsCount})</span>
                </button>

                {/* Button - Published */}
                <button
                  type="button"
                  onClick={() => setActiveTab('published')}
                  className={`
                    px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-full text-xs sm:text-[14px] flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer
                    ${activeTab === 'published'
                      ? 'bg-[#6222F5] text-white font-bold shadow-[0px_4px_6px_-1px_rgba(98,34,245,0.25)]'
                      : 'bg-white border border-[#E6E4EE] text-[#374151] font-semibold hover:bg-slate-50 shadow-2xs'
                    }
                  `}
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Published ({publishedCount})</span>
                </button>

                {/* Refresh Button */}
                <button
                  type="button"
                  onClick={() => refetchQuizzes()}
                  className="w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rounded-xl sm:rounded-2xl bg-white border border-[#E6E4EE] shadow-2xs flex items-center justify-center text-[#4B5563] hover:bg-slate-50 transition-colors cursor-pointer shrink-0"
                  title="Refresh quiz list"
                >
                  <RotateCw className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isRefetching ? 'animate-spin text-[#6222F5]' : ''}`} />
                </button>

              </div>
            </div>

            {/* ========================================================================= */}
            {/* QUIZ CARDS LIST (Horizontal Card Items matching Figma 1:1) */}
            {/* ========================================================================= */}
            <div className="flex flex-col gap-4 text-left">
              {filteredQuizzes.length === 0 ? (
                <div className="rounded-[28px] bg-white border border-[#ECEAF3] p-12 text-center space-y-4 shadow-sm">
                  <FileText className="w-12 h-12 text-slate-300 mx-auto" />
                  <div>
                    <h3 className="font-bold text-lg text-slate-900">
                      {activeTab === 'drafts' ? 'No draft quizzes found' :
                        activeTab === 'published' ? 'No published quizzes found' : 'No quizzes found'}
                    </h3>
                    <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
                      {searchQuery
                        ? `No quizzes matched "${searchQuery}". Clear your search to view all.`
                        : activeTab === 'drafts'
                          ? 'Create a new quiz and click "Save as Draft" to work on it later.'
                          : 'Create your first multiplayer battle set to host live.'
                      }
                    </p>
                  </div>
                  <div>
                    <Link
                      to="/quiz/create"
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#6222F5] hover:bg-[#5015E0] text-white font-semibold text-sm shadow-md transition-all"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Create a Quiz</span>
                    </Link>
                  </div>
                </div>
              ) : (
                filteredQuizzes.map((quiz) => {
                  const isDraft = quiz.status === 'draft' || quiz.isDraft === true;
                  const IconComp = getSubjectIcon(quiz.category, quiz.title);
                  const questionsCount = quiz.questions?.length || 0;
                  const estimatedMinutes = Math.max(3, Math.ceil(questionsCount * 0.8));
                  const idStr = String(quiz._id || '');
                  const titleKey = `title:${String(quiz.title || '').trim().toLowerCase()}`;
                  const plays = (typeof quiz.playsCount === 'number' && quiz.playsCount > 0)
                    ? quiz.playsCount
                    : (playCountMap[idStr] || playCountMap[titleKey] || 0);
                  const quizSessions = sessionsByQuizMap[idStr] || sessionsByQuizMap[titleKey] || [];
                  const isMenuOpen = openCardMenuId === quiz._id;

                  const renderOptionsMenu = () => (
                    <div className="relative card-options-menu shrink-0">
                      <button
                        type="button"
                        onClick={() => setOpenCardMenuId(isMenuOpen ? null : quiz._id)}
                        className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                        title="Quiz options"
                      >
                        <MoreVertical className="w-4 h-4 sm:w-5 sm:h-5" />
                      </button>

                      {isMenuOpen && (
                        <div className="absolute right-0 mt-1 w-44 rounded-2xl bg-white border border-slate-200 shadow-xl p-1.5 z-40 animate-in fade-in zoom-in-95 duration-100">
                          {isDraft ? (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenCardMenuId(null);
                                handlePublish(quiz);
                              }}
                              className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-emerald-600 hover:bg-emerald-50 flex items-center gap-2"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>Publish Quiz</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenCardMenuId(null);
                                handleUnpublish(quiz);
                              }}
                              className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-amber-600 hover:bg-amber-50 flex items-center gap-2"
                            >
                              <FileEdit className="w-3.5 h-3.5" />
                              <span>Move to Drafts</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setOpenCardMenuId(null);
                              handleDuplicateQuiz(quiz);
                            }}
                            className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-purple-50 hover:text-purple-600 flex items-center gap-2"
                          >
                            <Copy className="w-3.5 h-3.5 text-slate-400" />
                            <span>Duplicate Quiz</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setOpenCardMenuId(null);
                              navigate(`/quiz/edit/${quiz._id}`);
                            }}
                            className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-purple-50 hover:text-purple-600 flex items-center gap-2"
                          >
                            <Pencil className="w-3.5 h-3.5 text-slate-400" />
                            <span>Edit Questions</span>
                          </button>

                          <div className="my-1 border-t border-slate-100" />

                          <button
                            type="button"
                            onClick={() => {
                              setOpenCardMenuId(null);
                              handleDeleteQuiz(quiz);
                            }}
                            className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium text-red-600 hover:bg-red-50 flex items-center gap-2"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-red-500" />
                            <span>Delete Quiz</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );

                  const renderStatusBadge = (isMobile = false) => (
                    isDraft ? (
                      <span className={`bg-[#FEF6E8] text-[#F59E0B] font-bold text-[10.5px] sm:text-[12px] rounded-full ${isMobile ? 'px-2.5 py-0.5' : 'px-3 py-1'} tracking-wide whitespace-nowrap shrink-0`}>
                        Draft
                      </span>
                    ) : (
                      <span className={`bg-[#EBFBF3] text-[#10B981] font-bold text-[10.5px] sm:text-[12px] rounded-full ${isMobile ? 'px-2.5 py-0.5' : 'px-3 py-1'} tracking-wide whitespace-nowrap shrink-0`}>
                        Published
                      </span>
                    )
                  );

                  return (
                    <article
                      key={quiz._id}
                      className="relative rounded-[22px] sm:rounded-[28px] bg-white border border-[#ECEAF3] p-3.5 sm:px-6 sm:py-5 shadow-[0px_4px_20px_-2px_rgba(99,58,240,0.05),0px_2px_6px_-1px_rgba(0,0,0,0.02)] flex flex-col md:flex-row items-start md:items-center justify-between gap-3 sm:gap-4 md:gap-5 transition-all hover:shadow-md hover:border-purple-200"
                    >
                      {/* Left: Subject Icon + Title & Meta Information */}
                      <div className="flex items-start sm:items-center gap-3 sm:gap-5 flex-1 min-w-0 w-full md:w-auto">
                        {/* Subject Icon Box */}
                        <div className="w-11 h-11 sm:w-16 sm:h-16 rounded-2xl bg-[#F4F0FF] flex items-center justify-center text-[#6222F5] shrink-0 mt-0.5 sm:mt-0">
                          <IconComp className="w-5 h-5 sm:w-8 sm:h-8 stroke-[2]" />
                        </div>

                        {/* Quiz Information & Status */}
                        <div className="space-y-1 sm:space-y-1.5 flex-1 min-w-0">
                          {/* Title Row (Mobile 3-dots on right, full wrapping title with NO truncation) */}
                          <div className="flex items-start justify-between gap-1.5 w-full">
                            <h3 className="font-extrabold text-[15px] sm:text-[18px] leading-snug sm:leading-[28px] text-[#161427] break-words flex-1 min-w-0">
                              {quiz.title}
                            </h3>
                            <div className="md:hidden shrink-0 mt-0.5">
                              {renderOptionsMenu()}
                            </div>
                          </div>

                          {/* Meta Row */}
                          <div className="flex items-center gap-1.5 sm:gap-3 text-[11px] sm:text-[12px] font-semibold text-[#6B7280] flex-wrap pt-0.5">
                            <span className="inline-flex items-center gap-1 shrink-0">
                              <BookOpen className="w-3.5 h-3.5 text-[#94A3B8]" />
                              <span className="hidden sm:inline">{questionsCount} Questions</span>
                              <span className="sm:hidden">{questionsCount} Qs</span>
                            </span>
                            <span className="text-[#D1D5DB]">•</span>
                            <span className="inline-flex items-center gap-1 shrink-0">
                              <Clock className="w-3.5 h-3.5 text-[#94A3B8]" />
                              <span>{estimatedMinutes} mins</span>
                            </span>
                            <span className="text-[#D1D5DB]">•</span>

                            {/* Published Shows Plays; Draft Shows Edited Time */}
                            {!isDraft ? (
                              <span className="inline-flex items-center gap-1 text-[#6222F5] font-bold shrink-0">
                                <Users className="w-3.5 h-3.5 stroke-[2]" />
                                <span>{plays} Plays</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[#6B7280] shrink-0">
                                <span>Edited {formatTimeAgo(quiz.updatedAt || quiz.createdAt)}</span>
                              </span>
                            )}
                          </div>

                          {/* State Tag & Mobile Status Badge ("keep that published draft somewhere else") */}
                          <div className="flex items-center gap-2 pt-0.5 flex-wrap">
                            <div className="md:hidden">
                              {renderStatusBadge(true)}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className={`w-2 h-2 rounded-full ${isDraft ? 'bg-[#FBBF24]' : 'bg-[#10B981]'}`} />
                              <span className={`text-[11.5px] sm:text-[12px] font-medium ${isDraft ? 'text-[#D97706]' : 'text-[#6B7280]'}`}>
                                {isDraft ? 'Draft in progress' : 'Ready to host'}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Right: Status Badge (Desktop) & Action Buttons */}
                      <div className="flex flex-col items-end gap-3 w-full md:w-auto shrink-0 pt-1 md:pt-0">
                        {/* Desktop Status Badge & 3-Dots More Options */}
                        <div className="hidden md:flex items-center gap-2.5 shrink-0">
                          {renderStatusBadge(false)}
                          {renderOptionsMenu()}
                        </div>

                        {/* Bottom Actions Row */}
                        <div className="w-full md:w-auto flex items-center justify-between sm:justify-end gap-2 pt-3 border-t border-slate-100/90 md:border-0 md:pt-0 shrink-0">
                          {/* If Published: Edit icon on left + Reports & Host on right */}
                          {!isDraft ? (
                            <>
                              <button
                                type="button"
                                onClick={() => navigate(`/quiz/edit/${quiz._id}`)}
                                className="w-[36px] h-[36px] sm:w-[38px] sm:h-[38px] rounded-xl border border-[#E6E4EE] bg-white flex items-center justify-center text-[#4B5563] hover:text-[#6222F5] hover:bg-purple-50 hover:border-purple-200 shadow-2xs transition-all active:scale-95 cursor-pointer shrink-0"
                                title="Edit Quiz"
                              >
                                <Pencil className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                              </button>

                              <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                                {quizSessions.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedQuizForReports({ title: quiz.title, _id: quiz._id, sessions: quizSessions });
                                      setIsReportsModalOpen(true);
                                    }}
                                    className="h-[36px] sm:h-[40px] px-2.5 sm:px-4 rounded-xl bg-[#FAF5FF] hover:bg-[#F3E8FF] border border-[#EDE9FE] text-[#6320EE] font-bold text-[11px] sm:text-[13px] shadow-2xs flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer whitespace-nowrap"
                                    title="View Battle Reports"
                                  >
                                    <BarChart2 className="w-3.5 h-3.5 text-[#6320EE]" />
                                    <span>REPORTS ({quizSessions.length})</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleHostGame(quiz)}
                                  className="h-[36px] sm:h-[40px] px-3.5 sm:px-5 rounded-xl bg-[#6222F5] hover:bg-[#5015E0] text-white font-bold text-xs sm:text-[14px] shadow-[0px_4px_6px_-1px_rgba(98,34,245,0.25),0px_2px_4px_-2px_rgba(98,34,245,0.25)] flex items-center justify-center gap-1.5 sm:gap-2 transition-all active:scale-95 cursor-pointer whitespace-nowrap"
                                >
                                  <Play className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-white" />
                                  <span>Host Room</span>
                                </button>
                              </div>
                            </>
                          ) : (
                            /* If Draft: "Publish" pill + "✏️ Edit Quiz" */
                            <div className="flex items-center justify-end gap-2 w-full sm:w-auto">
                              <button
                                type="button"
                                onClick={() => handlePublish(quiz)}
                                className="h-[36px] sm:h-[38px] px-4 sm:px-5 rounded-full border border-[#E6E4EE] bg-white hover:bg-purple-50 hover:border-purple-300 text-[#374151] hover:text-[#6222F5] font-bold text-xs sm:text-[14px] shadow-[0px_1px_2px_rgba(0,0,0,0.05)] transition-all cursor-pointer whitespace-nowrap flex-1 sm:flex-initial"
                              >
                                Publish
                              </button>

                              <button
                                type="button"
                                onClick={() => navigate(`/quiz/edit/${quiz._id}`)}
                                className="h-[36px] sm:h-[40px] px-4 sm:px-5 rounded-xl bg-[#F3EFFF] hover:bg-[#EAE4FF] border border-[#E5DBFD] text-[#6222F5] font-bold text-xs sm:text-[14px] flex items-center justify-center gap-1.5 sm:gap-2 shadow-[0px_1px_2px_rgba(0,0,0,0.05)] transition-all active:scale-95 cursor-pointer whitespace-nowrap flex-1 sm:flex-initial"
                              >
                                <Pencil className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                                <span>Edit Quiz</span>
                              </button>
                            </div>
                          )}
                        </div>

                      </div>
                    </article>
                  );
                })
              )}
            </div>

          </main>
        </div>

        {/* ========================================================================= */}
        {/* MODALS */}
        {/* ========================================================================= */}
        {activeModal === 'profile' && (
          <HostProfileModal
            isOpen={true}
            onClose={() => setActiveModal(null)}
            onUpdated={(updatedUser) => {
              setUser(updatedUser);
              setActiveModal(null);
            }}
          />
        )}

        {/* Upgrade Plan Modal */}
        <UpgradeModal
          isOpen={activeModal === 'upgrade'}
          onClose={() => setActiveModal(null)}
        />

        {/* Battle Reports Modal */}
        <ReportsModal
          isOpen={isReportsModalOpen}
          onClose={() => setIsReportsModalOpen(false)}
          quiz={selectedQuizForReports}
          results={selectedQuizForReports?.sessions || []}
        />

      </div>
    </AnimatedPage>
  );
}
