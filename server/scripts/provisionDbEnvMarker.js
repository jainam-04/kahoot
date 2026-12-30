const dotenv = require('dotenv');
const mongoose = require('mongoose');
const path = require('path');

dotenv.config({ path: path.join(__dirname, '../.env') });

const SystemMetadata = require('../models/SystemMetadata');

async function provisionMarker() {
    const args = process.argv.slice(2);
    const envArgIndex = args.indexOf('--env');
    const targetEnv = (envArgIndex !== -1 ? args[envArgIndex + 1] : process.env.APP_ENV || 'local').toLowerCase();
    const confirmed = args.includes('--confirm');

    if (!['local', 'staging', 'production', 'test'].includes(targetEnv)) {
        throw new Error(`Invalid environment "${targetEnv}". Use local, staging, production, or test.`);
    }
    if (!confirmed) {
        throw new Error('Refusing to provision database environment marker without --confirm flag.');
    }
    if (!process.env.MONGO_URI) {
        throw new Error('MONGO_URI is required.');
    }

    await mongoose.connect(process.env.MONGO_URI);
    await SystemMetadata.findOneAndUpdate(
        { _id: 'environment_identity' },
        {
            $set: {
                environmentIdentity: targetEnv,
                notes: `Provisioned via CLI on ${new Date().toISOString()}`
            }
        },
        { upsert: true, new: true }
    );

    console.log(`✅ Provisioned system_metadata.environment_identity = "${targetEnv}"`);
    await mongoose.disconnect();
}

if (require.main === module) {
    provisionMarker().catch((err) => {
        console.error('❌ Provisioning failed:', err.message);
        process.exit(1);
    });
}

module.exports = { provisionMarker };
