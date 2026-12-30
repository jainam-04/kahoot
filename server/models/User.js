const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const userSchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true, 'Please enter your name'],
        trim: true
    },
    email: {
        type: String,
        required: [true, 'Please enter your email'],
        unique: true,
        trim: true,
        lowercase: true
    },
    phone: {
        type: String,
        default: '',
        trim: true
    },
    password: {
        type: String,
        required: [true, 'Please enter your password'],
        minlength: [6, 'Password must be at least 6 characters']
    },
    role: {
        type: String,
        enum: ['user', 'superadmin'],
        default: 'user'
    },
    planTier: {
        type: String,
        enum: ['free', 'pro', 'enterprise'],
        default: 'free'
    },
    planId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Plan',
        default: null
    },
    subscriptionStatus: {
        type: String,
        enum: ['free', 'active', 'cancelled', 'expired', 'past_due'],
        default: 'free'
    },
    billingCycle: {
        type: String,
        enum: ['monthly', 'yearly', 'custom', null],
        default: null
    },
    subscriptionStartDate: {
        type: Date,
        default: null
    },
    subscriptionEndDate: {
        type: Date,
        default: null
    },
    cancelAtPeriodEnd: {
        type: Boolean,
        default: false
    },
    cancelledAt: {
        type: Date,
        default: null
    },
    lastPaymentId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Payment',
        default: null
    },
    isCompanyAccount: {
        type: Boolean,
        default: false
    },
    companyNote: {
        type: String,
        default: '',
        trim: true
    },
    resetPasswordToken: {
        type: String
    },
    resetPasswordExpire: {
        type: Date
    },
    securityQuestion: {
        type: String,
        default: 'What is your favourite colour?'
    },
    securityAnswer: {
        type: String,
        default: ''
    },
    securityAnswerAttempts: {
        type: Number,
        default: 0
    },
    securityAnswerLockedUntil: {
        type: Date
    }
}, {
    timestamps: true
});

userSchema.pre('save', async function() {
    if (this.isModified('password')) {
        const salt = await bcrypt.genSalt(10);
        this.password = await bcrypt.hash(this.password, salt);
    }
    if (this.isModified('securityAnswer') && this.securityAnswer) {
        const salt = await bcrypt.genSalt(10);
        this.securityAnswer = await bcrypt.hash(this.securityAnswer, salt);
    }
});

// Compare password
userSchema.methods.comparePassword = async function(enteredPassword) {
    return await bcrypt.compare(enteredPassword, this.password);
};

// Compare security answer
userSchema.methods.compareSecurityAnswer = async function(enteredAnswer) {
    return await bcrypt.compare(enteredAnswer, this.securityAnswer);
};

module.exports = mongoose.model('User', userSchema);