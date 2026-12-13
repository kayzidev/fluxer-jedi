// SPDX-License-Identifier: AGPL-3.0-or-later

import type {UserID} from '@app/api/BrandedTypes';
import {deleteOneOrMany, executeConditional, fetchOne} from '@app/api/database/CassandraQueryExecution';
import {defineTable} from '@app/api/database/CassandraTableDsl';
import {Db} from '@app/api/database/CassandraTypes';
import {Progress, setEnabled} from '@app/api/quests/QuestProgress';

interface Row {
	user_id: UserID;
	progress: string;
}
const table = defineTable<Row, 'user_id'>({
	name: 'user_quests',
	columns: ['user_id', 'progress'],
	primaryKey: ['user_id'],
});
const select = table.selectCql({where: table.where.eq('user_id')});

export async function readProgress(userId: UserID) {
	const row = await fetchOne<Row>(select, {user_id: userId});
	return {raw: row?.progress, state: Progress.parse(row ? JSON.parse(row.progress) : {})};
}

export async function saveProgress(userId: UserID, raw: string | undefined, state: Progress) {
	const progress = JSON.stringify(state);
	if (raw === progress) return true;
	const query =
		raw === undefined
			? table.insertIfNotExists({user_id: userId, progress})
			: table.conditionalPatchByPk({user_id: userId}, {progress: Db.set(progress)}, {progress: raw});
	return executeConditional(query);
}

export async function changePreference(userId: UserID, enabled: boolean) {
	for (let attempt = 0; attempt < 4; attempt++) {
		const {raw, state} = await readProgress(userId);
		const next = setEnabled(state, enabled);
		if (await saveProgress(userId, raw, next)) return next;
	}
	throw new Error('Concurrent quest preference changes');
}

export async function deleteProgress(userId: UserID) {
	await deleteOneOrMany(table.deleteByPk({user_id: userId}));
}
