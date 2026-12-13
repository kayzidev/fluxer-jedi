// SPDX-License-Identifier: AGPL-3.0-or-later

import {SettingsSection} from '@app/features/app/components/dialogs/shared/SettingsSection';
import {Endpoints} from '@app/features/app/constants/Endpoints';
import {http} from '@app/features/platform/transport/RestTransport';
import styles from '@app/features/quests/QuestPanel.module.css';
import {Switch} from '@app/features/ui/components/form/FormSwitch';
import type {QuestResponse} from '@fluxer/schema/src/domains/quests/QuestSchemas';
import {msg} from '@lingui/core/macro';
import {Trans, useLingui} from '@lingui/react/macro';
import {useEffect, useRef, useState} from 'react';

const ranks = [
	{level: 100, title: msg`Grand Master`},
	{level: 75, title: msg`Council Master`},
	{level: 50, title: msg`Jedi Master`},
	{level: 25, title: msg`Jedi Knight`},
	{level: 10, title: msg`Padawan`},
	{level: 1, title: msg`Initiate`},
];

export function QuestPanel() {
	const {i18n} = useLingui();
	const [data, setData] = useState<QuestResponse>();
	const [failed, setFailed] = useState(false);
	const [saving, setSaving] = useState(false);
	const generation = useRef(0);
	useEffect(() => {
		if (saving) return;
		const token = ++generation.current;
		let timer: ReturnType<typeof setTimeout>;
		async function refresh() {
			try {
				const response = await http.get<QuestResponse>(Endpoints.QUESTS);
				if (token !== generation.current) return;
				setData(response.body);
				setFailed(false);
			} catch {
				if (token === generation.current) setFailed(true);
			}
			if (token === generation.current) timer = setTimeout(refresh, 20000);
		}
		void refresh();
		return () => {
			++generation.current;
			clearTimeout(timer);
		};
	}, [saving]);
	async function toggle(enabled: boolean) {
		++generation.current;
		setSaving(true);
		try {
			const response = await http.patch<QuestResponse>(Endpoints.QUESTS, {body: {enabled}});
			setData(response.body);
			setFailed(false);
		} catch {
			setFailed(true);
		} finally {
			setSaving(false);
		}
	}
	const level = Math.min(100, 1 + Math.floor((data?.xp ?? 0) / 500));
	const rank = ranks.find((item) => level >= item.level)!;
	return (
		<SettingsSection
			id="quests"
			linkable={false}
			title={<Trans>Temple trials</Trans>}
			data-flx="quests.quest-panel.quests"
			description={
				<Trans>
					Link Steam and display your activity. While online, save progress for your last 50 games. Another person in
					your voice channel advances both quests. Pausing keeps your XP.
				</Trans>
			}
		>
			{failed && (
				<p role="alert" data-flx="quests.quest-panel.alert">
					<Trans>Quest sync failed. Retrying automatically.</Trans>
				</p>
			)}
			{data && (
				<>
					<Switch
						compact
						label={<Trans>Track my quests</Trans>}
						value={data.enabled}
						disabled={saving}
						onChange={(value) => void toggle(value)}
						data-flx="quests.quest-panel.switch"
					/>
					<div className={styles.summary} data-flx="quests.quest-panel.summary">
						<strong data-flx="quests.quest-panel.strong">{i18n._(rank.title)}</strong>
						<span data-flx="quests.quest-panel.span">
							<Trans>Level {level}</Trans>
						</span>
						<span data-flx="quests.quest-panel.span--2">{data.xp} XP</span>
					</div>
					{data.enabled && (
						<>
							<p data-flx="quests.quest-panel.p">
								<Trans>Each completed bar earns {data.reward_xp} XP and starts again.</Trans>
							</p>
							{!data.active && (
								<p data-flx="quests.quest-panel.p--2">
									<Trans>Waiting for a Steam game</Trans>
								</p>
							)}
							{data.games.map((game, index) => (
								<div className={styles.card} key={game.name + index} data-flx="quests.quest-panel.card">
									<strong data-flx="quests.quest-panel.strong--2">{game.name}</strong>
									<QuestBar
										label={i18n._(msg`Play time`)}
										seconds={game.play_seconds}
										goal={data.goal_seconds}
										active={index === 0 && data.active}
										data-flx="quests.quest-panel.quest-bar"
									/>
									<QuestBar
										label={i18n._(msg`Together in voice`)}
										seconds={game.voice_seconds}
										goal={data.goal_seconds}
										active={index === 0 && data.together}
										data-flx="quests.quest-panel.quest-bar--2"
									/>
								</div>
							))}
						</>
					)}
				</>
			)}
		</SettingsSection>
	);
}

function QuestBar({label, seconds, goal, active}: {label: string; seconds: number; goal: number; active: boolean}) {
	return (
		<label className={styles.bar} data-flx="quests.quest-panel.quest-bar.bar">
			<span data-flx="quests.quest-panel.quest-bar.span">{label}</span>
			{active && (
				<strong data-flx="quests.quest-panel.quest-bar.strong">
					<Trans>In progress</Trans>
				</strong>
			)}
			<span data-flx="quests.quest-panel.quest-bar.span--2">
				{Math.floor(seconds / 60)} / {goal / 60} min
			</span>
			<progress value={seconds} max={goal} data-flx="quests.quest-panel.quest-bar.progress" />
		</label>
	);
}
