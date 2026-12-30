const mongoose = require('mongoose');

const planSchema = new mongoose.Schema({
  slug: {
    type: String,
    enum: ['free', 'pro', 'enterprise'],
    lowercase: true,
    trim: true,
    unique: true,
    sparse: true,
  },
  name: {
    type: String,
    required: [true, 'Plan name is required'],
    trim: true,
  },
  subtitle: {
    type: String,
    trim: true,
    default: '',
  },
  price: {
    type: Number,
    required: [true, 'Plan price is required'],
    default: 0,
  },
  monthlyPrice: {
    type: Number,
    default: null,
  },
  yearlyPrice: {
    type: Number,
    default: null,
  },
  billingCycle: {
    type: String,
    default: 'monthly',
  },
  description: {
    type: String,
    trim: true,
  },
  limits: {
    maxQuizzes: {
      type: Number,
      default: null, // null explicitly represents unlimited
    },
    maxPlayersPerGame: {
      type: Number,
      default: null, // null explicitly represents unlimited
    },
    aiGenerationEnabled: {
      type: Boolean,
      default: false,
    },
    advancedExportsEnabled: {
      type: Boolean,
      default: false,
    },
    customBrandingEnabled: {
      type: Boolean,
      default: false,
    },
    questionBankEnabled: {
      type: Boolean,
      default: false,
    },
    apiAccessEnabled: {
      type: Boolean,
      default: false,
    },
  },
  features: [{
    type: String,
    trim: true,
  }],
  highlighted: {
    type: Boolean,
    default: false,
  },
  buttonText: {
    type: String,
    default: 'Get Started',
  },
  buttonColor: {
    type: String,
    default: 'primary',
  },
  displayOrder: {
    type: Number,
    default: 0,
  },
  isActive: {
    type: Boolean,
    default: true,
  },
}, {
  timestamps: true,
});

module.exports = mongoose.model('Plan', planSchema);
