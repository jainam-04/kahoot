import API from './api';

export const getPlans = async () => {
  try {
    const response = await API.get('/plans');
    return response.data?.data || response.data || [];
  } catch (error) {
    console.warn('API error fetching plans, using fallback data:', error.message);
    return [
      {
        _id: 'free',
        slug: 'free',
        name: 'Free',
        subtitle: 'Starter',
        price: 0,
        monthlyPrice: 0,
        yearlyPrice: 0,
        billingCycle: 'monthly',
        description: 'Essential tools for casual quiz hosting, students, and small trivia sessions.',
        limits: {
          maxQuizzes: 5,
          maxPlayersPerGame: 20,
          aiGenerationEnabled: false,
          advancedExportsEnabled: false,
          customBrandingEnabled: false,
          questionBankEnabled: false,
          apiAccessEnabled: false,
        },
        features: [
          'Up to 5 active quizzes',
          'Up to 20 live participants',
          'Real-time leaderboard',
          'Basic accuracy summary'
        ],
        highlighted: false,
        buttonText: 'Get Started Free',
        buttonColor: 'secondary',
        displayOrder: 1,
      },
      {
        _id: 'pro',
        slug: 'pro',
        name: 'Gubbi Pro',
        subtitle: 'Educator & Host',
        price: 499,
        monthlyPrice: 499,
        yearlyPrice: 4790,
        billingCycle: 'monthly',
        description: 'Ideal for teachers, coaching institutes, trainers, and high-frequency quizmasters.',
        limits: {
          maxQuizzes: null,
          maxPlayersPerGame: null,
          aiGenerationEnabled: true,
          advancedExportsEnabled: true,
          customBrandingEnabled: true,
          questionBankEnabled: true,
          apiAccessEnabled: false,
        },
        features: [
          'Unlimited quiz creation',
          'Unlimited live participants',
          'Advanced PDF, Excel, Word & CSV exports',
          'AI Quiz Generator & Question Bank',
          'Custom branding & quiz backgrounds',
          'Priority email support'
        ],
        highlighted: true,
        buttonText: 'Upgrade to Pro',
        buttonColor: 'primary',
        displayOrder: 2,
      },
      {
        _id: 'enterprise',
        slug: 'enterprise',
        name: 'Enterprise',
        subtitle: 'Organization',
        price: 0,
        monthlyPrice: null,
        yearlyPrice: null,
        billingCycle: 'custom',
        description: 'Tailored infrastructure for universities, institutions, and large-scale organizations.',
        limits: {
          maxQuizzes: null,
          maxPlayersPerGame: null,
          aiGenerationEnabled: true,
          advancedExportsEnabled: true,
          customBrandingEnabled: true,
          questionBankEnabled: true,
          apiAccessEnabled: true,
        },
        features: [
          'Everything in Pro Plan',
          'Multi-teacher account management',
          'REST API access & custom webhooks',
          'Dedicated success manager & SLA'
        ],
        highlighted: false,
        buttonText: 'Contact Sales',
        buttonColor: 'accent',
        displayOrder: 3,
      }
    ];
  }
};

export const getFaqs = async () => {
  try {
    const response = await API.get('/faqs');
    return response.data?.data || response.data || [];
  } catch (error) {
    console.warn('API error fetching FAQs, using fallback data:', error.message);
    return [
      {
        _id: '1',
        question: 'How do I host a live quiz battle?',
        answer: 'Sign up or log in to your Gubbi account, create a custom quiz or select an existing one from "My Quizzes", and click "Launch Lobby". A 6-digit Game PIN and QR code will be generated instantly for your players.',
        category: 'Gameplay',
      },
      {
        _id: '2',
        question: 'How do players join an active quiz session?',
        answer: 'Players visit the "Join Game" page, enter the Game PIN provided by the host, enter their nickname, and tap "Join Game". Alternatively, they can scan the host\'s on-screen QR code.',
        category: 'Gameplay',
      },
      {
        _id: '3',
        question: 'Is Gubbi free for teachers and students?',
        answer: 'Yes! Gubbi offers a feature-packed Starter Explorer plan that is completely free forever. It allows up to 50 concurrent live players per battle session with full access to leaderboards and quiz creation.',
        category: 'Billing',
      },
      {
        _id: '4',
        question: 'Can I export game analytics and performance reports?',
        answer: 'Yes, after every multiplayer quiz session, hosts can view detailed player performance reports and download them as CSV or PDF documents from their dashboard or the Results page.',
        category: 'Features',
      },
      {
        _id: '5',
        question: 'Can I upgrade or downgrade my plan at any time?',
        answer: 'Absolutely. You can upgrade, downgrade, or cancel your subscription whenever you wish directly from your account settings with zero hidden cancellation fees.',
        category: 'Billing',
      },
      {
        _id: '6',
        question: 'Is my data secure on Gubbi?',
        answer: 'Gubbi protects user data using enterprise-grade JWT authentication, SSL/TLS encryption for socket and HTTP connections, and strict database security protocols.',
        category: 'Security',
      }
    ];
  }
};

export const getPlatformStats = async () => {
  try {
    const response = await API.get('/stats');
    return response.data?.stats || response.data || null;
  } catch (error) {
    console.warn('API error fetching platform stats, using fallback:', error.message);
    return null;
  }
};

