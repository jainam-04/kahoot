const mongoose = require('mongoose');

const systemMetadataSchema = new mongoose.Schema({
    _id: {
        type: String,
        required: true
    },
    environmentIdentity: {
        type: String,
        enum: ['local', 'staging', 'production', 'test'],
        required: true
    },
    notes: {
        type: String,
        default: ''
    }
}, {
    timestamps: true,
    collection: 'system_metadata'
});

module.exports = mongoose.model('SystemMetadata', systemMetadataSchema);
