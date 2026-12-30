/**
 * Safe, idempotent cleanup script to remove duplicate Result documents that
 * share the same `sessionId` (preserving backfilled mobile numbers), and then
 * create the unique `uniq_result_session_id` index.
 *
 * Usage:
 *   node scripts/deduplicateResults.js          # dry-run report only
 *   node scripts/deduplicateResults.js --apply  # deletes duplicates + syncs unique index
 */
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const path = require('path');

dotenv.config({ path: path.join(__dirname, '../.env') });

const Result = require('../models/Result');
const { deduplicateSessionResults } = require('../controllers/resultController');

async function deduplicateStoredResults({ apply = false } = {}) {
    const allResults = await Result.find({}).sort({ createdAt: 1, _id: 1 });
    const bySession = new Map();

    for (const doc of allResults) {
        const key = doc.sessionId ? String(doc.sessionId) : '';
        if (!key) continue;
        if (!bySession.has(key)) bySession.set(key, []);
        bySession.get(key).push(doc);
    }

    let duplicateGroups = 0;
    let duplicatesRemoved = 0;

    for (const [, docs] of bySession.entries()) {
        if (docs.length <= 1) continue;
        duplicateGroups += 1;

        const [keeper] = deduplicateSessionResults(docs);
        const dupes = docs.filter((d) => String(d._id) !== String(keeper._id));

        // Merge any mobileNumber backfills from duplicate copies onto the keeper
        let keeperModified = false;
        if (Array.isArray(keeper.players)) {
            for (const kp of keeper.players) {
                if (kp.mobileNumber && String(kp.mobileNumber).trim()) continue;
                const kpName = String(kp.name || '').trim().toLowerCase();
                for (const d of dupes) {
                    const match = (d.players || []).find(
                        (dp) => String(dp.name || '').trim().toLowerCase() === kpName && dp.mobileNumber && String(dp.mobileNumber).trim()
                    );
                    if (match) {
                        kp.mobileNumber = String(match.mobileNumber).trim();
                        keeperModified = true;
                        break;
                    }
                }
            }
        }

        if (apply) {
            if (keeperModified) {
                await Result.updateOne({ _id: keeper._id }, { $set: { players: keeper.players } });
            }
            const delRes = await Result.deleteMany({ _id: { $in: dupes.map((d) => d._id) } });
            duplicatesRemoved += delRes.deletedCount || 0;
        } else {
            duplicatesRemoved += dupes.length;
        }
    }

    if (apply) {
        await Result.syncIndexes();
    }

    return {
        totalScanned: allResults.length,
        duplicateGroups,
        duplicatesRemoved,
        applied: apply
    };
}

if (require.main === module) {
    const apply = process.argv.includes('--apply');
    if (!process.env.MONGO_URI) {
        console.error('❌ MONGO_URI is required.');
        process.exit(1);
    }

    mongoose.connect(process.env.MONGO_URI)
        .then(async () => {
            const summary = await deduplicateStoredResults({ apply });
            console.log(apply ? '✅ Result deduplication applied:' : 'ℹ️ Result deduplication dry-run:', summary);
            await mongoose.disconnect();
        })
        .catch((err) => {
            console.error('❌ Deduplication failed:', err.message);
            process.exit(1);
        });
}

module.exports = { deduplicateStoredResults };
