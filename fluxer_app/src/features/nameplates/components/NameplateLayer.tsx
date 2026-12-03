// SPDX-License-Identifier: AGPL-3.0-or-later

import styles from '@app/features/nameplates/components/NameplateLayer.module.css';
import type {NameplateAnimation, NameplateDefinition} from '@fluxer/constants/src/NameplateConstants';
import {clsx} from 'clsx';
import type React from 'react';
import {useMemo} from 'react';

interface NameplateLayerProps {
	nameplate: NameplateDefinition;
	animated: boolean;
	className?: string;
}

type NameplateCssVars = React.CSSProperties & {
	'--nameplate-accent'?: string;
	'--nameplate-gradient'?: string;
};

function getAnimationClass(animation: NameplateAnimation | undefined, animated: boolean): string | undefined {
	if (!animated || !animation || animation === 'none') {
		return undefined;
	}
	switch (animation) {
		case 'shimmer':
			return styles.animShimmer;
		case 'aurora':
			return styles.animAurora;
		case 'pulse':
			return styles.animPulse;
		case 'wave':
			return styles.animWave;
		case 'cyber':
			return styles.animCyber;
	}
}

function buildCssGradient(nameplate: NameplateDefinition): string {
	const colors = nameplate.colors && nameplate.colors.length >= 2 ? nameplate.colors : ['#0f172a', '#38bdf8'];
	const angle = nameplate.angle ?? 115;
	if (nameplate.animation === 'wave') {
		const loopStops = [...colors, colors[0]];
		return `linear-gradient(${angle}deg, ${loopStops.join(', ')})`;
	}
	return `linear-gradient(${angle}deg, ${colors.join(', ')})`;
}

export const NameplateLayer: React.FC<NameplateLayerProps> = ({nameplate, animated, className}) => {
	const rootStyle = useMemo<NameplateCssVars>(() => {
		const style: NameplateCssVars = {};
		if (nameplate.accent_color) {
			style['--nameplate-accent'] = nameplate.accent_color;
		}
		if (nameplate.kind === 'css') {
			style['--nameplate-gradient'] = buildCssGradient(nameplate);
		}
		return style;
	}, [nameplate]);

	const animClass = getAnimationClass(nameplate.animation, animated);
	const showSheen = animated && nameplate.kind === 'css' && nameplate.animation === 'shimmer';
	const showCyberGrid = nameplate.kind === 'css' && nameplate.animation === 'cyber';

	return (
		<div
			className={clsx(styles.root, className)}
			style={rootStyle}
			aria-hidden="true"
			data-flx="nameplates.nameplate-layer.root"
		>
			{nameplate.accent_color && <div className={styles.tint} data-flx="nameplates.nameplate-layer.tint" />}
			{nameplate.kind === 'css' && (
				<div
					className={clsx(styles.cssFill, nameplate.fade_mask && styles.cssFillFade, animClass)}
					data-flx="nameplates.nameplate-layer.css-fill"
				>
					{showCyberGrid && <div className={styles.cyberOverlay} data-flx="nameplates.nameplate-layer.cyber-overlay" />}
					{showSheen && <div className={styles.shimmerSheen} data-flx="nameplates.nameplate-layer.shimmer-sheen" />}
				</div>
			)}
			{nameplate.kind === 'image' && nameplate.asset_url && (
				<div
					className={clsx(styles.mediaLayer, nameplate.fade_mask && styles.mediaFade)}
					data-flx="nameplates.nameplate-layer.media-layer"
				>
					<img
						src={nameplate.asset_url}
						alt=""
						className={styles.mediaAsset}
						loading="lazy"
						decoding="async"
						data-flx="nameplates.nameplate-layer.image"
					/>
				</div>
			)}
			{nameplate.kind === 'video' && nameplate.asset_url && (
				<div
					className={clsx(styles.mediaLayer, nameplate.fade_mask && styles.mediaFade)}
					data-flx="nameplates.nameplate-layer.video-layer"
				>
					{animated && (
						<video
							src={nameplate.asset_url}
							poster={nameplate.static_url ?? undefined}
							className={styles.mediaAsset}
							autoPlay
							loop
							muted
							playsInline
							preload="metadata"
							data-flx="nameplates.nameplate-layer.video"
						/>
					)}
					{!animated && nameplate.static_url && (
						<img
							src={nameplate.static_url}
							alt=""
							className={styles.mediaAsset}
							loading="lazy"
							decoding="async"
							data-flx="nameplates.nameplate-layer.video-fallback"
						/>
					)}
					{!animated && !nameplate.static_url && (
						<video
							src={nameplate.asset_url}
							className={styles.mediaAsset}
							muted
							playsInline
							preload="metadata"
							data-flx="nameplates.nameplate-layer.video-paused"
						/>
					)}
				</div>
			)}
			<div className={styles.readabilityScrim} data-flx="nameplates.nameplate-layer.readability-scrim" />
			{nameplate.accent_color && (
				<div className={styles.edgeAccent} data-flx="nameplates.nameplate-layer.edge-accent" />
			)}
		</div>
	);
};
